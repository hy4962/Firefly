import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { tracks, safeTrack } from "./catalog.mjs";
import { Problem } from "./problem.mjs";

async function netease(path) {
  const res = await fetch("https://music.163.com/api/" + path, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Problem(502, "MUSIC_OFFLINE");
  return res.json();
}

async function details(ids) {
  const { songs } = await netease(`song/detail/?ids=[${ids.join(",")}]`);
  return songs.filter(s => s.fee !== 1 && s.fee !== 4).map(s => safeTrack({
    id: String(s.id), title: s.name, artist: s.artists.map(a => a.name).join(" / "),
    seconds: s.duration / 1000, cover: s.album.picUrl?.replace(/^http:/, "https:"),
  })).filter(Boolean);
}

const searches = new Map();
export async function search(q) {
  if (!q || q.length > 60) throw new Problem(400, "BAD_QUERY");
  const hit = searches.get(q);
  if (hit?.expires > Date.now()) return hit.songs;
  const { result } = await netease(`search/get/web?type=1&limit=16&offset=0&s=${encodeURIComponent(q)}`);
  const ids = [...new Set(result?.songs?.map(s => s.id).filter(Number.isSafeInteger))];
  const songs = ids.length ? await details(ids) : [];
  if (searches.size >= 200) searches.delete(searches.keys().next().value);
  searches.set(q, { songs, expires: Date.now() + 300000 });
  return songs;
}

async function resolve(id) {
  if (Number.isInteger(id) && tracks[id]) return tracks[id];
  if (typeof id !== "string" || !/^[1-9]\d{0,11}$/.test(id)) throw new Problem(400, "BAD_TRACK");
  const [song] = await details([id]);
  if (song?.id !== id) throw new Problem(422, "BAD_TRACK");
  const res = await fetch(`https://music.163.com/song/media/outer/url?id=${id}.mp3`, {
    headers: { Range: "bytes=0-15" }, signal: AbortSignal.timeout(6000),
  });
  await res.body?.cancel();
  if (!res.ok || !res.headers.get("content-type")?.startsWith("audio/"))
    throw new Problem(422, "BAD_TRACK");
  return song;
}

export function station(file, now = Date.now) {
  const rotation = i => ({ ...tracks[i], by: "茶会轮播" });
  let state;
  try {
    state = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    state = { current: rotation(0), started: now(), queue: [], history: [], recent: [], index: 0 };
  }
  const listeners = new Map(), votes = new Set();
  function save() {
    writeFileSync(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  }
  function advance(started) {
    const { current, queue, history } = state;
    state.history = [current, ...history.filter(t => t.id !== current.id)].slice(0, 20);
    state.current = queue.shift() ?? rotation(state.index = (state.index + 1) % tracks.length);
    state.started = started;
    votes.clear();
  }
  function sync() {
    const time = now();
    for (const [key, stamp] of listeners) if (time - stamp.time > 45000) listeners.delete(key);
    const users = new Set([...listeners.values()].map(v => v.user));
    for (const user of votes) if (!users.has(user)) votes.delete(user);
    let changed = false;
    while (time >= state.started + state.current.seconds * 1000) {
      advance(state.started + state.current.seconds * 1000);
      changed = true;
    }
    if (changed) save();
    const voters = [...users].filter(u => !u.startsWith("anon:"));
    return { users, needed: Math.floor(voters.length / 2) + 1 };
  }
  function snapshot(user) {
    const { users, needed } = sync();
    const { current, started, queue, history } = state;
    return { current, started, queue, history, listeners: users.size,
      votes: votes.size, needed, voted: votes.has(user), now: now() };
  }
  function listen(tab, user, enabled) {
    if (enabled) listeners.set(tab, { user: user || "anon:" + tab, time: now() });
    else listeners.delete(tab);
    return snapshot(user);
  }
  let tail = Promise.resolve();
  async function apply(me, { action, id, note = "", txn, started, entry }, publish) {
    const key = me.user + ":" + txn;
    if (state.recent.includes(key)) return snapshot(me.user);
    const { users, needed } = sync();
    if (action === "vote") {
      if (started !== state.started) throw new Problem(409, "CHANGED_TRACK");
      if (!users.has(me.user)) throw new Problem(403, "NOT_LISTENING");
      votes.add(me.user);
      if (votes.size >= needed) advance(now());
    } else if (action === "remove") {
      const index = state.queue.findIndex(t => t.entry === entry && t.user === me.user);
      if (index < 0) throw new Problem(403, "NOT_OWN");
      state.queue.splice(index, 1);
    } else if (action === "add" || action === "share") {
      if (typeof note !== "string" || note.length > 60) throw new Problem(400, "INVALID_BODY");
      const existing = [state.current, ...state.queue].find(t => t.id === id);
      if (action === "add" && existing) throw new Problem(409, "DUPLICATE_TRACK");
      if (action === "share" && !existing) throw new Problem(409, "CHANGED_TRACK");
      if (!existing && (state.queue.length >= 30 || state.queue.filter(t => t.user === me.user).length >= 3))
        throw new Problem(409, "QUEUE_FULL");
      const song = existing ? safeTrack(existing) : await resolve(id);
      await publish(song, note.trim());
      if (!existing && ![state.current, ...state.queue].some(t => t.id === id))
        state.queue.push({ ...song, by: me.name, user: me.user, entry: txn });
    } else throw new Problem(400, "BAD_ACTION");
    state.recent = [key, ...state.recent.slice(0, 99)];
    save();
    return snapshot(me.user);
  }
  return { snapshot, listen, change(...args) {
    const result = tail.then(() => apply(...args));
    tail = result.catch(() => {});
    return result;
  } };
}
