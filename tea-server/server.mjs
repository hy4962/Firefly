import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, readFileSync, mkdirSync, unlinkSync } from "node:fs";
import {
  init,
  room,
  register,
  timeline,
  send,
  redact,
  Problem,
  watchPresence,
  roomSignals,
  publishSignal,
  preparePack,
  stickerHealth,
  heartbeat,
  members,
  canPin,
  pin,
  download,
  readImage,
} from "./matrix.mjs";

import { imageType } from "./content.mjs";
import { station, search, lyrics } from "./radio.mjs";
import { postOffice } from "./letters.mjs";
const letters = postOffice("/state/letters");
const radios = new Map();
import { authenticate, isProfileAvatar } from "./waline.mjs";
const origins = new Set(["https://www.0dm.cn", "https://0dm.cn"]);
const expires = 30 * 86400;
const cookie = "__Host-chiba";
const sessions = "/state/sessions/";
mkdirSync(sessions, { recursive: true, mode: 0o700 });
const hash = (str) => createHash("sha256").update(str).digest("hex");
const filename = (key) => sessions + hash(key);
const id = (n) => randomBytes(n).toString("hex");
function current(key) {
  if (!key) return null;
  try {
    const person = JSON.parse(readFileSync(filename(key), "utf8"));
    if (person.exp > Date.now()) return person;
    unlinkSync(filename(key));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  return null;
}
function setCookie(res, key) {
  res.setHeader(
    "Set-Cookie",
    cookie +
      "=" +
      key +
      "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
      (key ? expires : 0),
  );
}
const limits = new Map();
function limit(key, n, ms) {
  const now = Date.now();
  const hits = (limits.get(key) || []).filter((t) => t > now - ms);
  if (hits.length >= n)
    throw new Problem(
      429,
      "M_LIMIT_EXCEEDED",
      Math.ceil((hits[0] + ms - now) / 1000),
    );
  hits.push(now);
  limits.set(key, hits);
}
setInterval(() => {
  for (const [k, v] of limits)
    if (v.at(-1) < Date.now() - 3600000) limits.delete(k);
}, 60000).unref();
async function parse(req) {
  if (!/^application\/json\b/i.test(req.headers["content-type"] || ""))
    throw new Problem(415, "JSON_REQUIRED");
  let data = "";
  req.setEncoding("utf8");
  for await (const part of req) {
    data += part;
    if (data.length > 8192) throw new Problem(413, "TOO_LONG");
  }
  try {
    const value = JSON.parse(data);
    if (value && typeof value === "object") return value;
  } catch {}
  throw new Problem(400, "INVALID_JSON");
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
let ready = false,
  issue;
async function handle(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Vary", "Origin");
  const origin = req.headers.origin;
  if (
    req.method === "GET" &&
    !req.headers.cookie &&
    /^http:\/\/(localhost|127\.0\.0\.1):[0-9]+$/.test(origin)
  ) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (origins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization",
    );
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  } else if (origin || req.method !== "GET") throw new Problem(403, "ORIGIN");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return;
  }
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/health")
    return { ready, issue, stickers: stickerHealth };
  if (!ready) throw new Problem(503, "NOT_READY");
  const key = req.headers.cookie?.match(
    /(?:^|;\s*)__Host-chiba=([0-9a-f]{64})(?:;|$)/,
  )?.[1];
  let me = current(key);
  const route = req.method + " " + url.pathname;
  // Network limits supplement per-user and global quotas. Only the final proxy hop is used.
  const ip = hash(
    String(req.headers["x-forwarded-for"] || req.socket.remoteAddress)
      .split(",")
      .at(-1)
      .trim(),
  );
  if (route === "GET /media") {
    limit("media:" + ip, 600, 60000);
    const bytes = await download(url.searchParams.get("uri"), isProfileAvatar);
    res.setHeader("Content-Type", imageType(bytes));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "private, max-age=3600");
    return bytes;
  }
  limit("http:" + ip, 360, 60000);
  // A Waline identity is request-scoped. Removing WALINE_USER on any page
  // immediately stops authenticated requests, without a second login cookie.
  if (req.headers.authorization) {
    if (!origins.has(origin)) throw new Problem(403, "ORIGIN");
    const guest = me;
    me = await authenticate(
      req.headers.authorization,
      !["GET /events", "GET /letters", "POST /heartbeat", "POST /signal", "GET /radio", "GET /songs", "GET /lyrics", "GET /book", "POST /listen"].includes(route),
      () => {
        limit("waline:" + ip, 12, 3600000);
        limit("waline", 80, 3600000);
      },
    );
    if (guest && current(key)) {
      heartbeat(guest, true);
      unlinkSync(filename(key));
      setCookie(res, "");
    }
    if (route === "POST /waline") {
      await parse(req);
      heartbeat(me);
      return me;
    }
  }
  if (route === "GET /lyrics") {
    limit("lyrics:" + ip, 40, 60000);
    limit("lyrics", 240, 60000);
    return { lines: await lyrics(url.searchParams.get("id")) };
  }
  if (route === "GET /songs") {
    limit("songs:" + ip, 40, 60000);
    limit("songs", 180, 60000);
    return { songs: await search(url.searchParams.get("q")?.trim()) };
  }
  if (route === "POST /session") {
    if (me) return me;
    const { name } = await parse(req);
    if (
      typeof name !== "string" ||
      !/^[\p{L}\p{N}_-]{1,16}$/u.test(name) ||
      /鹤渊|站长|站务|管理员|官方|折腾进行|heyuan|admin|moderator/i.test(
        name.normalize("NFKC"),
      )
    )
      throw new Problem(400, "INVALID_NAME");
    limit("signup:" + ip, 6, 3600000);
    limit("signup", 40, 3600000);
    const user = await register(name);
    const record = { user, name, exp: Date.now() + expires * 1000 };
    const secret = id(32);
    writeFileSync(filename(secret), JSON.stringify(record), {
      flag: "wx",
      mode: 0o600,
    });
    setCookie(res, secret);
    return record;
  }
  if (route === "POST /logout") {
    await parse(req);
    if (me) {
      heartbeat(me, true);
      if (!me.waline) unlinkSync(filename(key));
    }
    setCookie(res, "");
    return {};
  }
  if (
    ![
      "GET /events",
      "GET /letters",
      "POST /letters",
      "GET /radio",
      "GET /book",
      "POST /radio",
      "POST /listen",
      "GET /source",
      "POST /send",
      "POST /redact",
      "POST /pin",
      "POST /photo",
      "POST /heartbeat",
      "POST /signal",
    ].includes(route)
  )
    throw new Problem(404, "NOT_FOUND");
  const which = url.searchParams.get("room");
  if (!["local", "lobby"].includes(which))
    throw new Problem(400, "INVALID_ROOM");
  const r = await room(which);
  if (route === "GET /letters" || route === "POST /letters") {
    if (!me?.waline) throw new Problem(403, "LETTERS_LOGIN");
    const body = req.method === "POST" ? await parse(req) : undefined;
    if (body?.action === "send") {
      limit("mail:" + me.user, 5, 60000);
      limit("mail-ip:" + ip, 30, 60000);
    }
    return letters(me, members(r), body);
  }
  if (["GET /radio", "GET /book", "POST /radio", "POST /listen"].includes(route)) {
    if (!radios.has(which)) radios.set(which, station(`/state/radio-${which}.json`));
    const radio = radios.get(which);
    if (route === "GET /book") return radio.book(me?.user);
    if (route === "GET /radio") return radio.snapshot(me?.user);
    const data = await parse(req);
    if (route === "POST /listen") {
      if (typeof data.tab !== "string" || !uuid.test(data.tab) || typeof data.enabled !== "boolean")
        throw new Problem(400, "INVALID_BODY");
      limit("listen:" + ip, 90, 60000);
      return radio.listen(data.tab, me?.user, data.enabled);
    }
    if (!me) throw new Problem(401, "SIGN_IN");
    if (typeof data.txn !== "string" || !uuid.test(data.txn)) throw new Problem(400, "INVALID_TXN");
    if (which === "lobby" && data.publicLobby !== true) throw new Problem(400, "CONFIRM_LOBBY");
    limit(me.user, 4, 10000);
    limit("post:" + ip, 25, 60000);
    limit("site", 60, 60000);
    return radio.change(me, data, (song, note) =>
      send(r, me.user, data.txn, `点了《${song.title}》 · ${song.artist}${note ? " · " + note : ""}`,
        undefined, { ticket: { song, note } }));
  }
  if (route === "GET /events") {
    if (me?.waline) heartbeat(me);
    const events = await timeline(r);
    const people = members(r);
    const snapshot = {
      me,
      room: r.id,
      events,
      activity: r.activity,
      canSignal: !!me && Object.hasOwn(r.names, me.user),
      canMail: !!me?.waline,
      ...roomSignals(r, me?.user),
      people,
      pins: r.pins,
      topic: r.topic,
      canPin: canPin(r, me?.user),
    };
    const revision = hash(JSON.stringify(snapshot)).slice(0, 24);
    return url.searchParams.get("since") === revision
      ? { unchanged: true }
      : { ...snapshot, revision };
  }
  if (route === "GET /source") {
    const src = r.sources.get(url.searchParams.get("event"));
    if (!src) throw new Problem(404, "NOT_FOUND");
    const { event_id, sender, type, origin_server_ts, content } = src;
    return { event_id, sender, type, origin_server_ts, content };
  }
  if (!me) throw new Problem(401, "SIGN_IN");
  if (route === "POST /signal") {
    limit("signal:" + me.user, 45, 60000);
    const signal = await parse(req);
    if (signal.user !== me.user) throw new Problem(403, "M_FORBIDDEN");
    await publishSignal(r, me.user, signal);
    return {};
  }
  if (route === "POST /heartbeat") {
    await parse(req);
    heartbeat(me);
    return {};
  }
  const isPhoto = route === "POST /photo";
  const { body, reply, txn, event, publicLobby, sticker, mentions, enabled } =
    isPhoto
      ? {
          txn: url.searchParams.get("txn"),
          reply: url.searchParams.get("reply"),
          publicLobby: url.searchParams.get("publicLobby") === "true",
        }
      : await parse(req);
  if (!uuid.test(txn) || typeof txn !== "string")
    throw new Problem(400, "INVALID_TXN");
  if (which === "lobby" && publicLobby !== true)
    throw new Problem(400, "CONFIRM_LOBBY");
  limit(me.user, 4, 10000);
  limit("post:" + ip, 25, 60000);
  limit("site", 60, 60000);
  if (route === "POST /redact") {
    await redact(r, me.user, event, txn);
    return {};
  }
  if (route === "POST /pin") {
    await pin(r, me.user, event, enabled);
    return {};
  }
  if (isPhoto) {
    const photo = await readImage(req);
    return { event: await send(r, me.user, txn, "", reply, { photo }) };
  }
  if (
    typeof body !== "string" ||
    (!body.trim() && !sticker) ||
    body.length > 800 ||
    (sticker && body)
  )
    throw new Problem(400, "INVALID_BODY");
  return {
    event: await send(r, me.user, txn, body.trim(), reply, {
      sticker,
      mentions,
    }),
  };
}
const server = createServer({ requestTimeout: 15000 }, async (req, res) => {
  try {
    const data = await handle(req, res);
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
  } catch (e) {
    const known = e instanceof Problem;
    res.statusCode = known ? e.status : 502;
    if (e.wait) res.setHeader("Retry-After", String(e.wait));
    if (!known) console.error(e.name, e.code || e.cause?.code);
    res.end(
      JSON.stringify({ error: known ? e.message : "OFFLINE", wait: e.wait }),
    );
  }
}).listen(8787);
process.on("SIGTERM", () => server.close(() => process.exit(0)));
async function boot() {
  try {
    await init();
    watchPresence();
    preparePack();
    ready = true;
    issue = undefined;
  } catch (e) {
    issue =
      e instanceof Problem
        ? e.message
        : e.cause?.code || e.code || "START_FAILED";
    setTimeout(boot, 30000);
  }
}
boot();
