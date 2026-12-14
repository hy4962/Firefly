import test from "node:test";
import assert from "node:assert/strict";
import { compose, fragments, imageType, relay } from "./content.mjs";
import { readFileSync } from "node:fs";
import { pack } from "./pack.mjs";

test("a mixed Matrix message round-trips text, mentions and inline MXC images", async () => {
  const user = "@alice:elsewhere.org";
  const c = await compose(
    `hi <b> ${user}\n:气鼓鼓:`,
    [user],
    async () => "mxc://matrix.0dm.cn/test",
  );
  assert.deepEqual(c["m.mentions"], { user_ids: [user] });
  assert.match(
    c.body,
    /!\[气鼓鼓\]\(https:\/\/0dm.cn\/images\/home-stickers\/kirino-pout.webp\)/,
  );
  assert.match(c.formatted_body, /&lt;b&gt;/);
  const parts = fragments(c);
  assert.equal(parts.find((p) => p.mention).mention, user);
  assert.deepEqual(parts.at(-1), {
    image: "mxc://matrix.0dm.cn/test",
    small: true,
    text: "气鼓鼓",
  });
});
test("foreign rich text: drop the reply quote, no HTML nodes or arbitrary image URLs", () => {
  const rich = (html) =>
    fragments({ format: "org.matrix.custom.html", formatted_body: html });
  assert.equal(rich('<img src="https://bad.example/x">'), undefined);
  assert.deepEqual(
    rich(
      `<mx-reply>quoted</mx-reply><img height="32" src='mxc://a.example/pic' data-mx-emoticon="false" onerror="bad()" alt="猫">`,
    ),
    [{ text: "猫", image: "mxc://a.example/pic", small: true }],
  );
  assert.equal(rich('<img src="mxc://a.example/../evil">'), undefined);
});
test("only a known shared bridge can supply an actor", () => {
  const c = {
    "org.tea-room.bridge": {
      version: 1,
      actor: { id: "alice", nick: "A" },
      text: "Hi",
    },
  };
  assert.equal(relay("@visitor:somewhere", c), undefined);
  assert.equal(relay("@aiprate:matrix.rainzt.cn", c).actor, "alice");
});
test("bundled sticker files match their media type; markup is not image data", () => {
  for (const item of pack)
    assert.equal(
      imageType(readFileSync(new URL("../public" + item.src, import.meta.url))),
      "image/webp",
    );
  assert.equal(imageType(Buffer.from('<svg onload="bad()"/>')), undefined);
});
