import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

test("Waline verifies identity, keeps Matrix IDs stable and syncs avatars", async (t) => {
  const files = new Map();
  const read = fs.readFileSync;
  t.mock.method(fs, "readdirSync", () =>
    [...files.keys()].map((f) => f.split("/").at(-1)),
  );
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  t.mock.method(fs, "mkdirSync", (dir) => assert.equal(dir, "/state/waline/"));
  t.mock.method(fs, "readFileSync", (file, ...args) => {
    if (file === "/state/private/owner-email.sha256")
      return createHash("sha256").update("owner@example.invalid").digest("hex");
    if (file === "/run/chiba-as.yaml") return '{"as_token":"fixture"}';
    if (file === "/state/private/bridge-token") return "fixture";
    if (file !== "/state/next-short-matrix-id" && !String(file).startsWith("/state/waline/")) return read(file, ...args);
    if (!files.has(file)) throw Object.assign(Error(), { code: "ENOENT" });
    return files.get(file);
  });
  t.mock.method(fs, "writeFileSync", (file, data) => files.set(file, data));
  t.mock.method(fs, "renameSync", (file, dest) => {
    files.set(dest, files.get(file));
    files.delete(file);
  });
  syncBuiltinESMExports();
  let registrations = 0;
  let account = {
    objectId: 42,
    display_name: "小桐",
    email: "private@example.invalid",
    avatar: "https://avatars.githubusercontent.com/u/1",
  };
  const changes = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const endpoint = new URL(url);
    if (endpoint.origin === "https://waline.0dm.cn") {
      assert.equal(endpoint.pathname, "/api/token");
      assert.equal(options.headers.Authorization, "Bearer fixture-user");
      return Response.json({ errno: 0, data: account });
    }
    if (endpoint.hostname === "avatars.githubusercontent.com") {
      assert.equal(options.headers, undefined);
      return new Response(Buffer.from("RIFF0000WEBP"));
    }
    if (endpoint.pathname.endsWith("/register")) {
      registrations++;
      const { username } = JSON.parse(options.body);
      return Response.json({ user_id: "@" + username + ":matrix.0dm.cn" });
    }
    else if (endpoint.pathname.endsWith("/upload"))
      return Response.json({ content_uri: "mxc://example.org/photo" });
    else if (endpoint.pathname.includes("/profile/"))
      changes.push(JSON.parse(options.body));
    else throw Error("Unexpected endpoint");
    return Response.json({});
  });
  const { authenticate, isProfileAvatar } = await import("./waline.mjs");
  const signIn = () => authenticate("Bearer fixture-user", true, () => {});
  const [a, b] = await Promise.all([signIn(), signIn()]);
  assert.equal(registrations, 1);
  assert.equal(a.user, b.user);
  assert.equal(a.user, "@0dm01:matrix.0dm.cn");
  assert.equal(a.avatar, "mxc://example.org/photo");
  assert.equal(isProfileAvatar(a.avatar), true);
  assert.equal(isProfileAvatar("mxc://example.org/unrelated"), false);
  assert.deepEqual(changes[1], { avatar_url: a.avatar });
  account.display_name = "改名";
  account.avatar = "";
  const changed = await signIn();
  assert.equal(changed.user, a.user);
  assert.equal(changed.name, "改名");
  assert.deepEqual(changes.at(-1), { avatar_url: "" });
  assert.equal(isProfileAvatar(a.avatar), false);
  account.objectId = 43;
  assert.notEqual((await signIn()).user, a.user);
  assert.doesNotMatch(
    [...files.values()].join(""),
    /fixture-user|private@|githubusercontent/,
  );
  account.objectId = 1;
  account.type = "administrator";
  const { createHash } = await import("node:crypto");
  const path = "/state/waline/" + createHash("sha256").update("1").digest("hex");
  const hosted = "@chiba_0c23ffa9c992a2529056f530:matrix.0dm.cn";
  const native = "@heyuan:matrix.0dm.cn";
  await signIn();
  files.set(path, JSON.stringify({ ...JSON.parse(files.get(path)), user: hosted }));
  // The email is not verified yet, so the hosted ID stays.
  assert.equal((await signIn()).user, hosted);
  account.email = "Owner@example.invalid";
  const bound = await signIn();
  assert.equal(bound.user, native);
  assert.equal(bound.legacyUser, undefined);
  assert.equal(JSON.parse(files.get(path)).user, native);
  assert.deepEqual(changes.slice(-2), [
    { displayname: "改名 · 折腾进行时" },
    { avatar_url: "" },
  ]);
  // Later sign-ins, including non-admin types, keep the native ID.
  assert.equal((await signIn()).user, native);
  account.type = "guest";
  assert.equal((await signIn()).user, native);
  // A missing owner state never allocates a hosted guest.
  files.delete(path);
  const before = registrations;
  account.type = "administrator";
  const fresh = await signIn();
  assert.equal(fresh.user, native);
  assert.equal(registrations, before);
  assert.equal(JSON.parse(files.get(path)).user, native);
  account = {};
  await assert.rejects(signIn(), /WALINE_EXPIRED/);
  await assert.rejects(
    authenticate("Bearer fixture-user", false),
    /WALINE_EXPIRED/,
  );
});
