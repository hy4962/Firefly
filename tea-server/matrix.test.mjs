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
  const sticker = {
    url: "mxc://test.example/happy",
    body: "开心",
    info: { w: 100, h: 100 },
  };
  let sentSticker;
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
      assert.ok(
        JSON.parse(url.searchParams.get("filter")).types.includes("m.sticker"),
      );
      return json({
        chunk: [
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
});
