import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

// Entirely offline. Never log in, invite a real guest or publish test messages.
test("existing bridge reads and invites, guests send as themselves", async (t) => {
  const realRead = fs.readFileSync;
  const oldRoom = process.env.LOBBY_ID;
  const roomId = "!example";
  const account = "@tearoom:matrix.0dm.cn";
  const guest = "@chiba_0123456789abcdef01234567:matrix.0dm.cn";
  const native = "@heyuan:matrix.0dm.cn";
  let alias = "!unexpected",
    identity = "@different:matrix.0dm.cn";
  let invited = false;
  let attempts = 0;
  const actions = [];
  const signals = [];
  const sticker = {
    url: "mxc://test.example/happy",
    body: "开心",
    info: { w: 100, h: 100 },
  };
  let sentSticker;
  let history = [];
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    if (oldRoom === undefined) delete process.env.LOBBY_ID;
    else process.env.LOBBY_ID = oldRoom;
  });
  process.env.LOBBY_ID = roomId;
  t.mock.method(fs, "readFileSync", (path, ...args) => {
    if (path === "/run/chiba-as.yaml")
      return JSON.stringify({ as_token: "guests-test" });
    if (path === "/state/private/bridge-token") return "bridge-test";
    if (path instanceof URL && path.href.endsWith("/kirino-cheer.webp"))
      return realRead(
        new URL(
          "../public/images/home-stickers/kirino-cheer.webp",
          import.meta.url,
        ),
      );
    return realRead(path, ...args);
  });
  t.mock.method(fs, "writeFileSync", (path, data) => {
    assert.equal(path, "/state/kirino-cheer.mxc");
    assert.equal(data, sticker.url);
  });
  syncBuiltinESMExports();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = decodeURIComponent(url.pathname.split("/v3/")[1]);
    const user = url.searchParams.get("user_id");
    const guestRequest = user || path === "register";
    const json = (data, status = 200) => Response.json(data, { status });
    assert.equal(
      options.headers.Authorization,
      guestRequest ? "Bearer guests-test" : "Bearer bridge-test",
    );
    if (user) assert.ok(user === guest || user === native);
    if (path.includes("/receipt/") || path.includes("/typing/")) {
      signals.push([user, options.method, path, JSON.parse(options.body)]);
      return json({});
    }
    if (url.pathname === "/_matrix/media/v3/upload") {
      assert.equal(options.headers["Content-Type"], "image/webp");
      return json({ content_uri: sticker.url });
    }
    if (path.includes("/send/m.sticker/")) {
      sentSticker = JSON.parse(options.body);
      return json({ event_id: "$sticker" });
    }
    if (path === "account/whoami") return json({ user_id: identity });
    if (path === "joined_rooms")
      return json({
        joined_rooms: ["!SKwkPyDSYsvMsjJWCi:matrix.0dm.cn", roomId],
      });
    if (path.startsWith("directory/")) return json({ room_id: alias });
    if (path.endsWith("/messages")) {
      const { types } = JSON.parse(url.searchParams.get("filter"));
      for (const type of ["m.sticker", "m.room.member", "m.room.message", "m.room.topic", "m.room.pinned_events"])
        assert.ok(types.includes(type));
      return json({
        chunk: [
          ...history.toReversed(),
          { type: "m.sticker", event_id: "$removed", sender: account, content: {} },
          {
            type: "m.sticker",
            event_id: "$other",
            sender: account,
            content: sticker,
          },
        ],
      });
    }
    if (path.includes("/state/") && !path.endsWith("join_rules"))
      return json({});
    if (path.endsWith("/joined_members")) return json({ joined: {} });
    if (path === "join/" + roomId) {
      attempts++;
      assert.ok(user === guest || user === native);
      return invited
        ? json({ room_id: roomId })
        : json({ errcode: "M_FORBIDDEN" }, 403);
    }
    if (path.endsWith("/state/m.room.join_rules"))
      return json({ join_rule: "invite" });
    if (path === "rooms/" + roomId + "/invite") {
      assert.equal(user, null);
      assert.deepEqual(JSON.parse(options.body), { user_id: guest });
      invited = true;
      actions.push("invite");
      return json({});
    }
    if (path.includes("/send/m.room.message/")) {
      assert.ok(user === guest || user === native);
      actions.push("send");
      return json({ event_id: "$ok" });
    }
    throw Error("Unexpected Matrix operation: " + path);
  });
  const api = await import("./matrix.mjs?wrong");
  await assert.rejects(api.init(), /BRIDGE_MISMATCH/);
  identity = account;
  await api.init();
  await assert.rejects(api.room("lobby"), /LOBBY_CHANGED/);
  alias = roomId;
  const live = await import("./matrix.mjs?right");
  await live.init();
  const lobby = await live.room("lobby");
  const lines = await live.timeline(lobby);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].media, sticker.url);
  await assert.rejects(live.send(lobby, account, "a", "test"), /INVALID_GUEST/);
  await assert.rejects(
    live.send(lobby, guest, "b", "test", "$missing"),
    /OLD_REPLY/,
  );
  await assert.rejects(live.redact(lobby, guest, "$missing", "c"), /NOT_OWN/);
  assert.equal(await live.send(lobby, guest, "d", "hello"), "$ok");
  await live.send(lobby, guest, "e", "again");
  await live.send(lobby, guest, "f", "", "$other", { sticker: "kirino-cheer" });
  // The owner's native account joins the invite-only lobby and sends too.
  assert.equal(await live.send(lobby, native, "g", "native hello"), "$ok");
  assert.equal(sentSticker.url, sticker.url);
  assert.equal(sentSticker.info.w, 123);
  assert.equal(sentSticker.msgtype, undefined);
  assert.deepEqual(sentSticker["m.mentions"].user_ids, [account]);
  assert.equal(attempts, 3);
  assert.deepEqual(actions, ["invite", "send", "send", "send"]);

  await t.test("room activity stays in stream order and cannot expose redacted content", async () => {
    const joined = { membership: "join", displayname: "Alice" };
    const member = (id, content, prev, sender = guest) => ({
      event_id: id, type: "m.room.member", state_key: guest, sender,
      content, unsigned: { prev_content: prev },
    });
    const removed = (id, type, sender) => ({
      event_id: id, type, sender: guest,
      content: { msgtype: "m.text", body: "private" },
      unsigned: { redacted_because: { sender, type: "m.room.redaction" } },
    });
    history = [
      member("$invite", { membership: "invite" }, undefined, account),
      member("$join", joined, { membership: "invite" }),
      member("$noop", joined, joined),
      member("$name", { ...joined, displayname: "Bob" }, joined),
      member("$avatar", { ...joined, avatar_url: sticker.url }, joined),
      removed("$gone", "m.room.message", guest),
      { type: "m.room.message", sender: guest, event_id: "$normal",
        content: { msgtype: "m.text", body: "hello" } },
      removed("$moderated", "m.sticker", account),
      { type: "m.room.redaction", sender: account, content: { redacts: "$moderated" } },
      { type: "m.room.message", sender: guest, event_id: "$legacy", content: {} },
      { type: "m.room.redaction", sender: guest, redacts: "$legacy", content: {} },
      { type: "m.sticker", sender: guest, event_id: "$modern", content: {} },
      { type: "m.room.redaction", sender: guest, content: { redacts: "$modern" } },
      member("$kick", { membership: "leave" }, joined, account),
      member("$cancel", { membership: "leave" }, { membership: "invite" }),
      member("$leave", { membership: "leave" }, joined),
      { type: "m.room.topic", state_key: "", event_id: "$topic", sender: account,
        content: { topic: "hello" } },
    ];
    lobby.refreshed = 0;
    lobby.pinIds = ["$gone"];
    const messages = await live.timeline(lobby);
    assert.deepEqual(messages.map(m => m.id), ["$other", "$normal"]);
    assert.deepEqual(lobby.activity.map(a => [a.kind, a.index]), [
      ["join", 1], ["rename", 1], ["avatar", 1], ["redacted", 1],
      ["removed", 2], ["redacted", 2], ["redacted", 2],
      ["kick", 2], ["leave", 2], ["topic", 2],
    ]);
    assert.equal(lobby.activity[1].previous, "Alice");
    assert.equal(lobby.activity[7].sender, guest);
    assert.equal(lobby.sources.has("$gone"), false);
    assert.deepEqual(lobby.pins, []);
    assert.doesNotMatch(JSON.stringify(lobby.activity), /private/);
    await assert.rejects(live.send(lobby, guest, "h", "test", "$gone"), /OLD_REPLY/);
  });

  await t.test("only public room receipts reach joined members", async () => {
    const send = data => live.publishSignal(lobby, guest, data);
    await assert.rejects(send({ event: "$normal" }), /M_FORBIDDEN/);
    lobby.names = { [guest]: {}, [native]: {} };
    live.syncSignals(roomId, [
      { type: "m.receipt", content: {
        $normal: { "m.read": { [native]: { ts: 20 }, [guest]: { ts: 10, thread_id: "$root" } } },
        $other: { "m.read": { [native]: { ts: 5 } }, "m.read.private": { [guest]: { ts: 25 } } },
      } },
      { type: "m.typing", content: { user_ids: [native, guest, account] } },
    ]);
    assert.deepEqual(live.roomSignals(lobby, guest), {
      reads: [{ event: "$normal", user: native, ts: 20 }], typing: [native],
    });
    assert.deepEqual(live.roomSignals(lobby), { reads: [], typing: [] });
    assert.deepEqual(live.roomSignals(await live.room("local"), guest).reads, []);
    live.syncSignals(roomId, [{ type: "m.receipt", content: {
      $other: { "m.read": {
        [native]: { ts: 30, thread_id: "main" },
        [guest]: { ts: 31, thread_id: "main" },
      } },
    } }]);
    assert.deepEqual(live.roomSignals(lobby, guest).reads, [
      { event: "$normal", user: native, ts: 20 },
      { event: "$other", user: guest, ts: 31 },
    ]);
    live.syncSignals(roomId, [{ type: "m.typing", content: { user_ids: [] } }]);
    assert.deepEqual(live.roomSignals(lobby, guest).typing, []);
    await assert.rejects(send({ event: "$missing" }), /OLD_REPLY/);
    await live.publishSignal(lobby, native, { event: "$other" });
    await send({ event: "$normal" });
    await send({ typing: true });
    await send({ typing: false });
    assert.deepEqual(signals, [
      [guest, "POST", `rooms/${roomId}/receipt/m.read/$normal`, {}],
      [guest, "PUT", `rooms/${roomId}/typing/${guest}`, { typing: true, timeout: 12000 }],
      [guest, "PUT", `rooms/${roomId}/typing/${guest}`, { typing: false }],
    ]);
  });
});
