// 第七章的个人库适配器。它只处理本地隔离样例，不连接真实 Matrix。
export const LIBRARY_VERSION = 2;

const cleanText = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

export function blankNotification() {
  return { id: '', room: '', eventId: '', kind: 'ordinary', priority: 0, title: '', body: '', sender: '', createdAt: 0, seen: false };
}

export function normalizeUser(user = {}, room = { events: [] }) {
  const events = room.events || [];
  return {
    ...user,
    draft: user.draft || { text: '', reply: null, mentions: [], tone: 0 },
    stars: Array.isArray(user.stars) ? [...new Set(user.stars.filter(Boolean))] : [],
    names: user.names && typeof user.names === 'object' ? { ...user.names } : {},
    discussions: user.discussions && typeof user.discussions === 'object' ? { ...user.discussions } : {},
    read: user.read || events.at(-1)?.id || null,
    bookmark: user.bookmark || null,
    reading: user.reading || null,
    notifications: Array.isArray(user.notifications) ? user.notifications.map(item => ({ ...blankNotification(), ...item })) : [],
    notificationSeenAt: user.notificationSeenAt || 0,
    sync: user.sync && typeof user.sync === 'object' ? { ...user.sync } : { revision: 0, device: '本机翻盖机', syncedAt: 0 },
    migration: user.migration && typeof user.migration === 'object' ? { ...user.migration } : null,
  };
}

export function notificationFor(event, account, roomKey, roomEvents = []) {
  if (!event || event.kind || event.sender === account) return null;
  const parent = event.reply && roomEvents.find(item => item.id === event.reply);
  const songRecipient = event.song?.recipient;
  const direct = parent?.sender === account;
  const mention = event.mentions?.includes(account);
  const directedSong = !!event.song && songRecipient === account;
  let kind = 'ordinary';
  let priority = 1;
  if (direct && event.time - parent.time >= 7 * 86400000) { kind = 'long-reply'; priority = 5; }
  else if (directedSong) { kind = 'song'; priority = 4; }
  else if (direct || mention) { kind = direct ? 'reply' : 'mention'; priority = 3; }
  else if (event.song) { kind = 'song-public'; priority = 2; }
  const title = kind === 'long-reply' ? '久违的回声' : kind === 'song' ? '有一首歌寄给你' : kind === 'reply' ? `${event.name} 回复了你` : kind === 'mention' ? `${event.name} 提到了你` : kind === 'song-public' ? '茶室有人分享了歌曲' : '茶室里有新消息';
  return {
    id: `${roomKey}:${event.id}`,
    room: roomKey,
    eventId: event.id,
    kind,
    priority,
    title,
    body: event.song ? `《${event.song.title}》 · ${event.song.artist}${event.song.note ? ` · ${event.song.note}` : ''}` : event.body,
    sender: event.sender,
    createdAt: event.time || Date.now(),
    seen: false,
  };
}

export function mergeNotifications(existing = [], incoming = []) {
  const map = new Map(existing.map(item => [item.id, item]));
  for (const item of incoming) if (item?.id && !map.has(item.id)) map.set(item.id, item);
  return [...map.values()].sort((a, b) => (b.priority - a.priority) || (b.createdAt - a.createdAt));
}

export function mergePersonal(base, remote, eventOrder = []) {
  const a = normalizeUser(base), b = normalizeUser(remote);
  const index = new Map(eventOrder.map((id, i) => [id, i]));
  const later = (left, right) => (index.get(left) ?? -1) >= (index.get(right) ?? -1) ? left : right;
  return normalizeUser({
    ...a,
    stars: [...new Set([...a.stars, ...b.stars])],
    names: { ...a.names, ...b.names },
    discussions: { ...a.discussions, ...b.discussions },
    read: later(a.read, b.read),
    bookmark: b.bookmark || a.bookmark,
    reading: b.reading || a.reading,
    notifications: mergeNotifications(a.notifications, b.notifications),
    notificationSeenAt: Math.max(a.notificationSeenAt || 0, b.notificationSeenAt || 0),
    migration: b.migration || a.migration,
    sync: { ...a.sync, ...b.sync, revision: Math.max(a.sync?.revision || 0, b.sync?.revision || 0) },
  });
}

export function migrateLegacySaved(legacy, events, roomKey = 'lobby') {
  const source = Array.isArray(legacy) ? legacy : [];
  const byId = new Map((events || []).map(item => [item.id, item]));
  const seen = new Set();
  const report = { version: LIBRARY_VERSION, room: roomKey, total: source.length, imported: 0, duplicate: 0, unresolved: 0, invalid: 0, pending: [], importedAt: Date.now() };
  const stars = [];
  for (const raw of source) {
    const id = typeof raw === 'string' ? raw : raw?.id;
    if (!id) { report.invalid++; continue; }
    if (seen.has(id)) { report.duplicate++; continue; }
    seen.add(id);
    if (!byId.has(id)) { report.unresolved++; report.pending.push({ id, reason: '找不到当前隔离房间的可见原文' }); continue; }
    stars.push(id); report.imported++;
  }
  return { stars, report };
}

export function importPersonal(base, legacy, events, roomKey) {
  const result = migrateLegacySaved(legacy, events, roomKey);
  const user = normalizeUser(base);
  user.stars = [...new Set([...user.stars, ...result.stars])];
  user.migration = result.report;
  return user;
}

export function notificationSummary(user = {}) {
  const list = user.notifications || [];
  return { total: list.length, unread: list.filter(item => !item.seen).length, high: list.filter(item => !item.seen && item.priority >= 4).length };
}
