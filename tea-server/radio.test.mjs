import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { station, search, parseLyrics, lyrics } from "./radio.mjs";
import { safeTrack } from "./catalog.mjs";
import { roomClock } from "../kirino-after-school/radio-preview/music.js";

test("room clock resists slow polls, follows track changes and resets after sleep", () => {
  const clock = roomClock();
  assert.equal(clock.anchor(10000, 11050, 1000, 1100), 0);
  assert.equal(clock.anchor(10000, 13000, 2000, 5000), 0);
  assert.equal(clock.anchor(15000, 16500, undefined, 6700), 5000);
  assert.equal(clock.anchor(15000, 51000, 40000, 40200), 4100);
  clock.reset();
  assert.equal(clock.anchor(15000, 61000, 41000, 41400), -4800);
});

const a = { user: "@a", name: "A" }, b = { user: "@b", name: "B" };
test("lyrics handle offsets, repeated stamps, translations and cache", async t => {
  assert.deepEqual(parseLyrics("[offset:100]\n[00:02.10][00:01.1]A\n[ar:test]\n[00:59.123]  "),
    [{ at: 1, words: "A" }, { at: 2, words: "A" }]);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    lrc: { lyric: "[00:04]A" }, tlyric: { lyric: "[00:04.00]B" },
  }));
  await assert.rejects(lyrics("invalid"), /BAD_TRACK/);
  assert.equal((await lyrics("123"))[0].translation, "B");
  await lyrics("123");
  assert.equal(fetch.mock.callCount(), 1);
});

test("only played requests count, even after restart or with identical names", async t => {
  const { radio, tick, open } = setup(t);
  const add = (me, id) => radio.change(me, { action: "add", id, txn: String(id) }, () => {});
  await add(a, 4);
  await add(a, 1);
  await add({ ...b, name: a.name }, 2);
  await radio.change(a, { action: "remove", entry: "4", txn: "cancel" });
  await radio.change(b, { action: "share", id: 1, txn: "share" }, () => {});
  assert.equal(radio.book().total, 0);
  tick(90000);
  assert.equal(radio.book().total, 2);
  const book = open().book(a.user);
  assert.equal(book.people.length, 2);
  assert.equal(book.mine, 1);
  assert.equal(book.songs.length, 2);
  assert.equal(open("lobby").book().total, 0);
});

test("favorites survive restart, stay private and never publish", async t => {
  const { radio, open } = setup(t);
  for (const txn of ["1", "2"]) await radio.change(a, { action: "like", id: 0, txn });
  assert.equal(open().book(a.user).likes.length, 1);
  assert.equal(radio.snapshot(a.user).favorite, true);
  assert.deepEqual(radio.book(b.user).likes, []);
  assert.deepEqual(radio.book().likes, []);
  await radio.change(a, { action: "unlike", id: 0, txn: "3" });
  assert.equal(open().snapshot(a.user).favorite, false);
  assert.equal(radio.book().total, 0);
});
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "tea-radio-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let time = 1000;
  const open = (name = "local") => station(join(dir, name), () => time);
  return { open, radio: open(), tick: ms => time += ms };
}

test("concurrent requests publish once, isolate rooms and survive restart", async t => {
  const { radio, tick, open } = setup(t);
  const publish = t.mock.fn();
  const add = { action: "add", id: 3, txn: "first", note: " hi " };
  await Promise.all([radio.change(a, add, publish), radio.change(a, add, publish)]);
  await assert.rejects(radio.change(b, add, publish), /DUPLICATE_TRACK/);
  assert.equal(publish.mock.callCount(), 1);
  assert.equal(publish.mock.calls[0].arguments[1], "hi");
  assert.equal(open("lobby").snapshot().queue.length, 0);
  await assert.rejects(radio.change(b, { action: "remove", entry: "first", txn: "x" }), /NOT_OWN/);
  tick(41000);
  const restored = open().snapshot();
  assert.equal(restored.current.id, 3);
  assert.equal(restored.started, 40000);
  assert.equal(restored.history[0].id, 0);
  assert.equal(restored.queue.length, 0);
});

test("failed publish, queue cap, cancellation and sharing", async t => {
  const { radio } = setup(t);
  const add = id => ({ action: "add", id, txn: String(id) });
  await assert.rejects(radio.change(a, add(1), () => { throw Error("offline"); }), /offline/);
  assert.equal(radio.snapshot().queue.length, 0);
  for (const id of [1, 2, 3]) await radio.change(a, add(id), () => {});
  await assert.rejects(radio.change(a, add(4), () => {}), /QUEUE_FULL/);
  await radio.change(b, { action: "share", id: 1, txn: "share" }, () => {});
  await radio.change(a, { action: "remove", entry: "1", txn: "remove" });
  assert.deepEqual(radio.snapshot().queue.map(t => t.id), [2, 3]);
});

test("votes require active listeners, deduplicate tabs and expire", async t => {
  const { radio, tick } = setup(t);
  const vote = txn => ({ action: "vote", started: 1000, txn });
  await assert.rejects(radio.change(a, vote("1")), /NOT_LISTENING/);
  radio.listen("a", a.user, true);
  radio.listen("a2", a.user, true);
  radio.listen("b", b.user, true);
  assert.equal(radio.snapshot().listeners, 2);
  assert.equal((await radio.change(a, vote("1"))).needed, 2);
  assert.equal((await radio.change(a, vote("2"))).votes, 1);
  tick(300);
  assert.equal((await radio.change(b, vote("1"))).current.id, 1);
  await assert.rejects(radio.change(a, vote("3")), /CHANGED_TRACK/);
  tick(46000);
  assert.equal(radio.snapshot().listeners, 0);
});

test("online catalog uses provider metadata and rejects non-audio responses", async t => {
  const { radio } = setup(t);
  const song = { id: 123, name: "Test", artists: [{ name: "Singer" }], album: {}, duration: 120000 };
  t.mock.method(globalThis, "fetch", async url => {
    if (url.includes("/search/")) return Response.json({ result: { songs: [song] } });
    if (url.includes("/detail/")) return Response.json({ songs: [song] });
    return new Response("unavailable");
  });
  assert.equal((await search("test"))[0].seconds, 120);
  await assert.rejects(radio.change(a, { action: "add", id: "123", txn: "1" }, () => {}), /BAD_TRACK/);
  assert.equal(safeTrack({ id: "https://example.com" }), undefined);
  assert.equal(radio.snapshot().queue.length, 0);
});
