import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Problem } from "./problem.mjs";
import { tracks } from "./catalog.mjs";

// Single tea process. Delivery is synchronous and never calls Matrix or the radio queue.
export function postOffice(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const address = user => createHash("sha256").update(user).digest("hex");
  function read(name) {
    try { return JSON.parse(readFileSync(join(dir, name), "utf8")); }
    catch (e) { if (e.code === "ENOENT") return []; throw e; }
  }
  function save(name, data) {
    const file = join(dir, name);
    writeFileSync(file + ".tmp", JSON.stringify(data), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  }
  let enabled = new Set(read("enabled"));
  return function handle(me, people, body) {
    if (!me?.waline || !me.user) throw new Problem(403, "LETTERS_LOGIN");
    const mine = address(me.user);
    const recipients = people.filter(p => p.local && p.sender !== me.user && enabled.has(address(p.sender)));
    if (body === undefined) {
      return { owner: me.user, enabled: enabled.has(mine), recipients: recipients.map(p => p.sender),
        letters: read(mine) };
    }
    if (body.owner !== me.user) throw new Problem(403, "LETTERS_LOGIN");
    if (body.action === "accept" && typeof body.enabled === "boolean") {
      const next = new Set(enabled);
      if (body.enabled) next.add(mine);
      else next.delete(mine);
      save("enabled", [...next]);
      enabled = next;
    } else if (body.action === "delete" || body.action === "read") {
      const inbox = read(mine);
      const index = inbox.findIndex(m => m.id === body.id);
      if (index < 0) throw new Problem(404, "OLD_LETTER");
      if (body.action === "delete") inbox.splice(index, 1);
      else inbox[index].read = true;
      save(mine, inbox);
    } else if (body.action === "send") {
      const { to, subject, text, track, txn } = body;
      if (!recipients.some(p => p.sender === to)) throw new Problem(403, "LETTERS_CLOSED");
      if (typeof subject !== "string" || subject.length > 36 || !subject.trim() ||
          typeof text !== "string" || text.length > 500 || !text.trim() ||
          typeof txn !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(txn) ||
          (track != null && (!Number.isInteger(track) || !tracks[track])))
        throw new Problem(400, "INVALID_BODY");
      const dest = address(to), inbox = read(dest);
      if (inbox.some(m => m.sender === me.user && m.txn === txn)) return {};
      if (inbox.length >= 60) throw new Problem(409, "LETTERS_FULL");
      inbox.unshift({ id: "letter-" + randomUUID(), txn, time: Date.now(), read: false,
        sender: me.user, name: me.name, subject: subject.trim(), body: text.trim(), track: track ?? null });
      save(dest, inbox);
    } else throw new Problem(400, "INVALID_BODY");
    return {};
  };
}
