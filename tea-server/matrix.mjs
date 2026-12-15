import { reserve, isManaged, nativeUser } from "./numbers.mjs";
import { pack } from "./pack.mjs";
import { compose, mxc, relay, fragments, imageType } from "./content.mjs";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const domain = "matrix.0dm.cn";
const station = "@tearoom:" + domain;
const bridge = readFileSync("/state/private/bridge-token", "utf8").trim();
const localId = "!SKwkPyDSYsvMsjJWCi:matrix.0dm.cn";
const base = process.env.HOMESERVER || "http://172.17.0.1:8008";
const encode = encodeURIComponent;
const token = JSON.parse(readFileSync("/run/chiba-as.yaml", "utf8")).as_token;
import { Problem } from "./problem.mjs";
import { safeTrack } from "./catalog.mjs";
export { Problem };
async function matrix(method, path, user, body, query = {}) {
  const binary = Buffer.isBuffer(body);
  const url = new URL(
    binary ? "/_matrix/media/v3/upload" : "/_matrix/client/v3/" + path,
    base,
  );
  // The existing bridge acts only as itself. The appservice owns guest identities.
  if (user && user !== station) query.user_id = user;
  url.search = new URLSearchParams(query);
  const res = await fetch(url, {
    method,
    signal: AbortSignal.timeout(28000),
    redirect: "error",
    headers: {
      Authorization: "Bearer " + (user === station ? bridge : token),
      "Content-Type": binary ? imageType(body) : "application/json",
    },
    body: binary ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    const retry =
      Number(res.headers.get("Retry-After")) ||
      Math.ceil(data.retry_after_ms / 1000) ||
      5;
    throw new Problem(res.status, data.errcode || "M_UNKNOWN", retry);
  }
  return data;
}
const get = (path, query) => matrix("GET", path, station, undefined, query);
const post = (path, body, user = station) => matrix("POST", path, user, body);
const put = (path, body, user) => matrix("PUT", path, user, body);
const directory = (alias) => get("directory/room/" + encode(alias));
const profile = (user, displayname) =>
  put("profile/" + encode(user) + "/displayname", { displayname }, user);
export async function register(nickname) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const name = reserve();
    const user = "@" + name + ":" + domain;
    let result;
    try {
      result = await post("register", {
        type: "m.login.application_service",
        username: name,
        inhibit_login: true,
      }, null);
    } catch (err) {
      if (err.message === "M_USER_IN_USE") continue;
      throw err;
    }
    if (result.user_id !== user) throw new Problem(502, "REGISTRATION_MISMATCH");
    await profile(user, nickname + " · 折腾进行时");
    return user;
  }
  throw new Problem(503, "NUMBER_CONFLICT");
}
export async function updateProfile(user, name, avatar, old) {
  if (name !== old.name) await profile(user, name + " · 折腾进行时");
  if (avatar !== old.avatar)
    await put(
      "profile/" + encode(user) + "/avatar_url",
      { avatar_url: avatar || "" },
      user,
    );
  for (const r of rooms.values()) {
    r.namesAt = 0;
    await invalidate(r);
  }
}
const rooms = new Map();
const lobbyAlias = "#lobby:detached.online";
export async function init() {
  if ((await get("account/whoami")).user_id !== station)
    throw Error("BRIDGE_MISMATCH");
  const { joined_rooms } = await get("joined_rooms");
  if (!joined_rooms.includes(localId)) throw Error("BRIDGE_NOT_IN_LOCAL");
  rooms.set("local", makeRoom(localId));
}
function makeRoom(id) {
  return {
    id,
    path: "rooms/" + encode(id),
    pins: [],
    sources: new Map(),
    names: {},
    namesAt: 0,
    events: [],
    refreshed: 0,
    members: new Set(),
  };
}
let joining,
  lastFailure,
  retryAt = 0;
async function connectLobby() {
  const { room_id } = await directory(lobbyAlias);
  const expected = process.env.LOBBY_ID;
  if (!expected || room_id !== expected)
    throw new Problem(503, "LOBBY_CHANGED");
  const { joined_rooms } = await get("joined_rooms");
  if (!joined_rooms.includes(expected))
    throw new Problem(503, "INVITE_REQUIRED");
  rooms.set("lobby", makeRoom(expected));
}
export async function room(key) {
  if (key === "lobby" && !rooms.has(key)) {
    if (Date.now() < retryAt) throw lastFailure;
    joining ??= connectLobby()
      .catch((err) => {
        lastFailure = err;
        retryAt = Date.now() + 30000;
        throw err;
      })
      .finally(() => {
        joining = null;
      });
    await joining;
  }
  if (!rooms.has(key)) throw new Problem(503, "NOT_READY");
  return rooms.get(key);
}
async function enter(r, user) {
  if (!isManaged(user) && user !== nativeUser)
    throw new Problem(403, "INVALID_GUEST");
  if (r.members.has(user)) return;
  const join = () => post("join/" + encode(r.id), {}, user);
  try {
    await join();
  } catch (err) {
    if (err.message !== "M_FORBIDDEN") throw err;
    const rule = await get(r.path + "/state/m.room.join_rules");
    if (r !== rooms.get("lobby") || rule.join_rule !== "invite") throw err;
    await post(r.path + "/invite", { user_id: user });
    await join();
  }
  if (r.members.size >= 2048) r.members.clear();
  r.members.add(user);
  r.namesAt = 0;
}
const uploading = new Map();
export const stickerHealth = { verified: 0, total: pack.length };
export async function preparePack() {
  for (const item of pack) {
    try {
      const expected = readFileSync(
        new URL(item.id + ".webp", import.meta.url),
      );
      const uri = await stickerUrl(item);
      const received = await downloadFromMatrix(uri);
      if (!received.equals(expected)) throw new Error("MEDIA_CHANGED");
      stickerHealth.verified++;
    } catch (error) {
      stickerHealth.issue =
        error instanceof Problem ? error.message : "MEDIA_CHECK_FAILED";
      if (error.status === 429)
        await new Promise((done) => setTimeout(done, (error.wait || 5) * 1000));
    }
  }
}
export async function upload(bytes, user) {
  if (!imageType(bytes)) throw new Problem(400, "BAD_IMAGE");
  const { content_uri } = await matrix("POST", "", user, bytes);
  if (!mxc(content_uri)) throw new Problem(502, "UPLOAD_FAILED");
  return content_uri;
}
function stickerUrl(item) {
  const file = "/state/" + item.id + ".mxc";
  if (existsSync(file)) {
    const uri = mxc(readFileSync(file, "utf8"));
    if (uri) return uri;
  }
  if (!uploading.has(item.id))
    uploading.set(
      item.id,
      upload(readFileSync(new URL(item.id + ".webp", import.meta.url)), station)
        .then((uri) => {
          writeFileSync(file, uri, { mode: 0o600 });
          return uri;
        })
        .finally(() => uploading.delete(item.id)),
    );
  return uploading.get(item.id);
}
export async function send(
  r,
  user,
  txn,
  body,
  reply,
  { sticker, photo, mentions = [], ticket } = {},
) {
  if (
    !Array.isArray(mentions) ||
    mentions.length > 8 ||
    mentions.some(
      (id) =>
        typeof id !== "string" ||
        (!Object.hasOwn(r.names, id) && !hearts.has(id)),
    )
  )
    throw new Problem(400, "BAD_MENTION");
  const target = reply && [...r.events, ...r.pins].find((e) => e.id === reply);
  if (reply && !target) throw new Problem(400, "OLD_REPLY");
  if (process.env.PAUSE_LOBBY === "1" && r === rooms.get("lobby"))
    throw new Problem(503, "PAUSED");
  const item = pack.find((x) => x.id === sticker);
  if (sticker && !item) throw new Problem(400, "BAD_IMAGE");
  if (body.length > 800 || body.split(/:[^:\s]{1,10}:/g).length > 13)
    throw new Problem(400, "INVALID_BODY");
  await enter(r, user);
  let type = "m.room.message",
    content;
  if (item) {
    const bytes = readFileSync(new URL(item.id + ".webp", import.meta.url));
    type = "m.sticker";
    content = {
      body: item.name,
      url: await stickerUrl(item),
      info: {
        mimetype: "image/webp",
        size: bytes.length,
        w: item.w,
        h: item.h,
      },
    };
  } else if (photo) {
    content = {
      msgtype: "m.image",
      body: "图片",
      url: await upload(photo, user),
      info: { mimetype: imageType(photo), size: photo.length },
    };
  } else
    content = await compose(
      body,
      mentions.sort((a, b) => b.length - a.length),
      stickerUrl,
      (id) => "@" + person(r, id).name.split(" · ")[0],
    );
  if (ticket) content["cn.0dm.radio"] = ticket;
  content["m.mentions"] ??= {};
  if (target) {
    content["m.relates_to"] = { "m.in_reply_to": { event_id: target.id } };
    if (target.sender !== user)
      content["m.mentions"].user_ids = [
        ...new Set([...(content["m.mentions"].user_ids || []), target.sender]),
      ];
  }
  if (JSON.stringify(content).length > 30000)
    throw new Problem(400, "INVALID_BODY");
  const res = await put(
    r.path + "/send/" + type + "/" + encode(txn),
    content,
    user,
  );
  await invalidate(r);
  return res.event_id;
}
async function invalidate(r) {
  if (r.pending) await r.pending.catch(() => {});
  r.refreshed = 0;
}
export async function redact(r, user, id, txn) {
  const target = [...r.events, ...r.pins].find((e) => e.id === id);
  if (!target || target.sender !== user) throw new Problem(403, "NOT_OWN");
  await put(r.path + "/redact/" + encode(id) + "/" + encode(txn), {}, user);
  r.stateAt = 0;
  await invalidate(r);
}
const stateOf = async (r, key) => {
  try {
    return await get(r.path + "/state/" + key);
  } catch (e) {
    if (e.status === 404) return {};
    throw e;
  }
};
export function canPin(r, user) {
  const p = r.powers;
  return !!(
    p &&
    user &&
    Object.hasOwn(r.names, user) &&
    (p.users?.[user] ?? p.users_default ?? 0) >=
      (p.events?.["m.room.pinned_events"] ?? p.state_default ?? 50)
  );
}
export async function pin(r, user, id, enabled) {
  if (
    !canPin(r, user) ||
    typeof enabled !== "boolean" ||
    ![...r.events, ...r.pins].some((m) => m.id === id)
  )
    throw new Problem(403, "M_FORBIDDEN");
  if (r.pinning) throw new Problem(409, "RETRY");
  r.pinning = true;
  try {
    const state = await stateOf(r, "m.room.pinned_events");
    const pins = new Set(state.pinned || []);
    if (enabled) pins.add(id);
    else pins.delete(id);
    await put(
      r.path + "/state/m.room.pinned_events",
      { ...state, pinned: [...pins] },
      user,
    );
    await invalidate(r);
    r.stateAt = 0;
  } finally {
    r.pinning = false;
  }
}
const live = new Map(),
  hearts = new Map();
// The lobby is resolved lazily, so its initial /sync may arrive before room().
const signals = new Map();
export function syncSignals(id, events) {
  if (!signals.has(id)) signals.set(id, { reads: new Map(), main: new Map(), typing: [] });
  const state = signals.get(id);
  for (const { type, content } of events) {
    if (type === "m.typing" && Array.isArray(content?.user_ids)) {
      state.typing = content.user_ids;
      state.expires = Date.now() + 30000;
    }
    if (type !== "m.receipt") continue;
    for (const [event, receipts] of Object.entries(content ?? {})) {
      // Public unthreaded and main-timeline receipts have independent cursors.
      for (const [user, read] of Object.entries(receipts?.["m.read"] ?? {})) {
        if (!read || user === station) continue;
        if (read.thread_id !== undefined && read.thread_id !== "main") continue;
        const cursors = read.thread_id === "main" ? state.main : state.reads;
        const ts = Number.isSafeInteger(read.ts) ? read.ts : 0;
        if (ts && ts < cursors.get(user)?.ts) continue;
        cursors.set(user, { event, user, ts });
      }
    }
  }
}
export function roomSignals(r, user) {
  const state = signals.get(r.id);
  const joined = (id) => Object.hasOwn(r.names, id);
  if (!state || !user || !joined(user)) return { reads: [], typing: [] };
  const order = new Map(r.events.map((m, i) => [m.id, i]));
  const latest = new Map();
  for (const cursors of [state.reads, state.main]) {
    for (const read of cursors.values()) {
      if (!joined(read.user) || !order.has(read.event)) continue;
      const prior = latest.get(read.user);
      if (!prior || order.get(read.event) > order.get(prior.event))
        latest.set(read.user, read);
    }
  }
  return {
    reads: [...latest.values()],
    typing: state.expires > Date.now()
      ? state.typing.filter(id => id !== user && id !== station && joined(id)) : [],
  };
}
export async function publishSignal(r, user, { event, typing }) {
  if ((!isManaged(user) && user !== nativeUser) || !Object.hasOwn(r.names, user))
    throw new Problem(403, "M_FORBIDDEN");
  if (typeof typing === "boolean") {
    await put(r.path + "/typing/" + encode(user),
      typing ? { typing, timeout: 12000 } : { typing }, user);
    return;
  }
  const index = r.events.findIndex(m => m.id === event);
  if (index < 0) throw new Problem(400, "OLD_REPLY");
  const previous = signals.get(r.id)?.reads.get(user)?.event;
  if (previous && r.events.findIndex(m => m.id === previous) >= index) return;
  await post(r.path + "/receipt/m.read/" + encode(event), {}, user);
}
export async function watchPresence() {
  let since;
  const filter = JSON.stringify({
    presence: { types: ["m.presence"] },
    room: {
      rooms: [localId, process.env.LOBBY_ID].filter(Boolean),
      timeline: { types: [], limit: 0 },
      state: { types: [] },
      account_data: { types: [] },
      ephemeral: { types: ["m.receipt", "m.typing"] },
    },
    account_data: { types: [] },
  });
  for (;;) {
    try {
      const data = await get("sync", {
        filter,
        timeout: "20000",
        set_presence: "offline",
        ...(since ? { since } : {}),
      });
      since = data.next_batch;
      for (const [id, room] of Object.entries(data.rooms?.join ?? {}))
        syncSignals(id, room.ephemeral?.events ?? []);
      for (const { sender, content: c } of data.presence?.events || []) {
        if (c?.presence === "online")
          live.set(
            sender,
            Date.now() - Math.max(0, Number(c.last_active_ago) || 0),
          );
        else live.delete(sender);
      }
      for (const [id, time] of live)
        if (Date.now() - time > 300000) live.delete(id);
      await new Promise((done) => setTimeout(done, 1000));
    } catch {
      await new Promise((done) => setTimeout(done, 15000));
    }
  }
}
export function heartbeat(me, leave = false) {
  if (!me) return;
  const now = Date.now(),
    prior = hearts.get(me.user);
  for (const [id, entry] of hearts)
    if (now - entry.at > 50000) hearts.delete(id);
  const push = leave || !prior || now - prior.pushed > 30000;
  if (leave) hearts.delete(me.user);
  else
    hearts.set(me.user, {
      name: me.name,
      avatar: me.avatar,
      at: now,
      pushed: push ? now : prior.pushed,
    });
  if (push)
    put(
      "presence/" + encode(me.user) + "/status",
      { presence: leave ? "offline" : "online" },
      me.user,
    ).catch(() => {});
}
function person(r, sender) {
  const m = r.names[sender];
  const local = sender.endsWith(":" + domain);
  const guest = local && isManaged(sender);
  const online = guest
    ? Date.now() - hearts.get(sender)?.at < 50000
    : Date.now() - live.get(sender) < 300000;
  const name = String(
    m?.display_name ||
      m?.displayname ||
      hearts.get(sender)?.name ||
      sender.split(":")[0].slice(1),
  );
  return {
    sender,
    local,
    name: name.slice(0, 80),
    avatar: mxc(m?.avatar_url) || hearts.get(sender)?.avatar,
    online,
  };
}
export function members(r) {
  const ids = new Set(Object.keys(r.names));
  for (const [id, h] of hearts) if (Date.now() - h.at < 50000) ids.add(id);
  return [...ids].filter((id) => id !== station).map((id) => person(r, id));
}
const messageTypes = ["m.room.message", "m.sticker"];
const timelineTypes = [...messageTypes, "m.room.redaction", "m.room.member", "m.room.topic",
  "m.room.name", "m.room.pinned_events"];

function activityOf(r, e, index, removed) {
  const { type, sender, state_key: target, content, unsigned } = e;
  const prev = unsigned?.prev_content;
  let kind;
  if (removed && messageTypes.includes(type)) {
    kind = removed.sender === sender ? "redacted" : "removed";
  } else if (removed || !content) return;
  else if (type === "m.room.member" && target?.startsWith("@")) {
    const from = prev?.membership;
    const to = content.membership;
    if (to === "join" && from !== "join") kind = "join";
    else if (to === "join" && content.displayname !== prev.displayname) kind = "rename";
    else if (to === "join" && content.avatar_url !== prev.avatar_url) kind = "avatar";
    else if (to === "leave" && from === "join") kind = sender === target ? "leave" : "kick";
    else if (to === "ban" && from !== "ban") kind = "ban";
    else if (to === "leave" && from === "ban") kind = "unban";
  } else if (target === "") {
    if (type === "m.room.topic" && content.topic !== prev?.topic) kind = "topic";
    if (type === "m.room.name" && content.name !== prev?.name) kind = "name";
    if (type === "m.room.pinned_events" && Array.isArray(content.pinned)) {
      const delta = content.pinned.length - (prev?.pinned?.length || 0);
      kind = delta > 0 ? "pin" : delta < 0 ? "unpin" : "pins";
    }
  }
  if (!kind) return;
  const member = type === "m.room.member";
  const who = person(r, member ? target : sender);
  const profile = member && (content.membership === "join" ? content : prev);
  return {
    id: e.event_id, time: e.origin_server_ts, index, kind, sender: who.sender,
    name: String(profile?.displayname || who.name).slice(0, 80),
    avatar: mxc(profile?.avatar_url) || who.avatar,
    ...(kind === "rename" && { previous: String(prev.displayname || "").slice(0, 80) }),
  };
}

function normalize(r, e) {
  const c = e.content,
    sticker = e.type === "m.sticker";
  if (
    !c ||
    e.unsigned?.redacted_because ||
    (sticker && !c.body && !c.url && !c.file) ||
    (!sticker && (e.type !== "m.room.message" || !c.msgtype))
  )
    return;
  const rel = c["m.relates_to"];
  const reply = rel?.["m.in_reply_to"]?.event_id;
  const origin = relay(e.sender, c);
  let body = String(origin?.body ?? c.body ?? "").slice(0, 4000);
  if (reply) body = body.replace(/^(?:> [^\n]*\n)+\n/, "");
  const media = sticker || c.msgtype === "m.image" ? mxc(c.url) : undefined;
  const parts = !media && !origin ? fragments(c) : undefined;
  if (
    !sticker &&
    !["m.text", "m.emote", "m.notice", "m.image"].includes(c.msgtype)
  )
    body = "[附件] " + body.slice(0, 100);
  const info = person(r, e.sender);
  const ticket = c["cn.0dm.radio"];
  const song = !origin && c.msgtype === "m.text" && safeTrack(ticket?.song);
  if (origin) {
    info.name = origin.name;
    info.actor = origin.actor;
    info.avatar = undefined;
  }
  return {
    id: e.event_id,
    ...(song && typeof ticket.note === "string" ? { song, note: ticket.note.slice(0, 60) } : {}),
    sender: e.sender,
    actor: info.actor,
    name: info.name,
    avatar: info.avatar,
    time: e.origin_server_ts,
    reply: typeof reply === "string" ? reply : undefined,
    body,
    media,
    sticker: sticker || !!c["data-mx-emoticon"],
    parts,
    width: Number(c.info?.w) || undefined,
    height: Number(c.info?.h) || undefined,
    mentions: Array.isArray(c["m.mentions"]?.user_ids)
      ? c["m.mentions"].user_ids.slice(0, 32)
      : [],
  };
}
async function refresh(r) {
  const data = await get(r.path + "/messages", {
    dir: "b",
    limit: "150",
    filter: JSON.stringify({ types: timelineTypes }),
  });
  if (Date.now() - r.namesAt > 60000) {
    r.names = (await get(r.path + "/joined_members")).joined;
    r.namesAt = Date.now();
  }
  if (!r.stateAt || Date.now() - r.stateAt > 20000) {
    const [state, powers, topic] = await Promise.allSettled(
      ["m.room.pinned_events", "m.room.power_levels", "m.room.topic"].map((k) =>
        stateOf(r, k),
      ),
    );
    if (state.status === "fulfilled")
      r.pinIds = (state.value.pinned || [])
        .filter((id) => typeof id === "string" && id.startsWith("$"))
        .slice(-20);
    r.powers = powers.value;
    r.topic = String(topic.value?.topic || "").slice(0, 1000);
    r.stateAt = Date.now();
    r.older = new Map();
  }
  const events = [], activity = [],
    sources = new Map();
  // Room v11 moved redacts into content. Only use the fallback for stripped
  // events: a standalone redaction is not proof that the server accepted it.
  const redactions = new Map();
  for (const e of data.chunk) {
    if (e.type !== "m.room.redaction") continue;
    const id = e.content?.redacts ?? e.redacts;
    if (typeof id === "string") {
      redactions.set(id, e);
      r.older.delete(id);
    }
  }
  // Preserve Matrix stream order, including ties and federated clock skew.
  for (const e of data.chunk.reverse()) {
    if (e.type === "m.room.redaction") continue;
    const removed = e.unsigned?.redacted_because ||
      (!Object.keys(e.content ?? {}).length && redactions.get(e.event_id));
    if (!messageTypes.includes(e.type) || removed) {
      const notice = activityOf(r, e, events.length, removed);
      if (notice) activity.push(notice);
      if (removed) r.older.delete(e.event_id);
      continue;
    }
    const rel = e.content?.["m.relates_to"];
    if (rel?.rel_type === "m.replace") {
      const old = events.find(
        (m) => m.id === rel.event_id && m.sender === e.sender &&
          sources.get(m.id)?.type === e.type,
      );
      if (old && e.content["m.new_content"]?.msgtype) {
        const edited = normalize(r, {
          ...e,
          content: e.content["m.new_content"],
        });
        if (edited) {
          Object.assign(old, edited, {
            id: old.id,
            time: old.time,
            reply: old.reply,
            edited: true,
          });
          sources.set(old.id, e);
        }
      }
      continue;
    }
    const line = normalize(r, e);
    if (line) {
      events.push(line);
      sources.set(line.id, e);
    }
  }
  const pins = await Promise.all(
    (r.pinIds || []).map(async (id) => {
      if (activity.some((a) => a.id === id)) return;
      if (sources.has(id)) return events.find((m) => m.id === id);
      if (!r.older.has(id))
        r.older.set(
          id,
          await get(r.path + "/event/" + encode(id)).catch(() => null),
        );
      const e = r.older.get(id);
      if (e && e.event_id === id) {
        const line = normalize(r, e);
        if (line) sources.set(id, e);
        return line;
      }
    }),
  );
  r.pins = pins.filter(Boolean).reverse();
  r.sources = sources;
  r.events = events;
  r.activity = activity;
  r.refreshed = Date.now();
}
export async function timeline(r) {
  if (Date.now() - r.refreshed > 2200) {
    r.pending ??= refresh(r).finally(() => {
      r.pending = null;
    });
    await r.pending;
  }
  return r.events;
}
export const maxImage = 6 * 1024 * 1024;
export async function readImage(stream) {
  let size = 0;
  const chunks = [];
  for await (const bytes of stream) {
    size += bytes.length;
    if (size > maxImage) throw new Problem(413, "BAD_IMAGE");
    chunks.push(bytes);
  }
  const buffer = Buffer.concat(chunks);
  if (!imageType(buffer)) throw new Problem(415, "BAD_IMAGE");
  return buffer;
}
const downloading = new Map();
export async function download(uri, isProfileAvatar) {
  if (
    !mxc(uri) ||
    (![...hearts.values()].some((entry) => entry.avatar === uri) &&
      ![...rooms.values()].some(
        (r) =>
          Object.values(r.names).some((m) => m.avatar_url === uri) ||
          [...r.events, ...r.pins].some(
            (e) => e.media === uri || e.parts?.some((p) => p.image === uri),
          ),
      ) &&
      !isProfileAvatar?.(uri))
  )
    throw new Problem(404, "NOT_FOUND");
  return downloadFromMatrix(uri);
}
async function downloadFromMatrix(uri) {
  if (downloading.has(uri)) return downloading.get(uri);
  if (downloading.size >= 20) throw new Problem(429, "M_LIMIT_EXCEEDED", 3);
  const path = uri.slice(6).split("/").map(encode).join("/");
  const pending = fetch(
    new URL("/_matrix/client/v1/media/download/" + path, base),
    {
      headers: { Authorization: "Bearer " + bridge },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    },
  )
    .then(async (res) => {
      if (!res.ok) throw new Problem(res.status, "NO_MEDIA");
      return readImage(res.body);
    })
    .finally(() => downloading.delete(uri));
  downloading.set(uri, pending);
  return pending;
}
