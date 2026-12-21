// 隔离预览的历史读取适配器。
// 它模拟服务端的有界历史、上下文、检索和回复索引，所有游标都由稳定事件 ID 生成。
const visible = event => event && !event.kind;

const toBase64 = value => (typeof btoa === 'function'
  ? btoa(unescape(encodeURIComponent(String(value)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  : Buffer.from(String(value), 'utf8').toString('base64url'));
const fromBase64 = value => (typeof atob === 'function'
  ? decodeURIComponent(escape(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4))))
  : Buffer.from(value, 'base64url').toString('utf8'));
const encode = value => `h:${toBase64(value)}`;
export const cursorAt = value => encode(value);
const decode = cursor => {
  if (!cursor || typeof cursor !== 'string' || !cursor.startsWith('h:')) return null;
  try { return Number(fromBase64(cursor.slice(2))); } catch { return null; }
};

export function historyPage(events, { before, after, limit = 36 } = {}) {
  const rows = events.filter(Boolean);
  const size = Math.max(1, Math.min(80, Number(limit) || 36));
  let end = rows.length;
  let start = 0;
  if (before) {
    const index = decode(before);
    end = Number.isInteger(index) ? Math.max(0, Math.min(rows.length, index)) : rows.length;
    start = Math.max(0, end - size);
  } else if (after) {
    const index = decode(after);
    start = Number.isInteger(index) ? Math.max(0, Math.min(rows.length, index + 1)) : 0;
    end = Math.min(rows.length, start + size);
  } else {
    start = Math.max(0, rows.length - size);
  }
  const eventsPage = rows.slice(start, end);
  return {
    events: eventsPage,
    oldestCursor: start > 0 ? encode(start) : null,
    newestCursor: end < rows.length ? encode(end - 1) : null,
    hasMoreBefore: start > 0,
    hasMoreAfter: end < rows.length,
    range: { start, end, total: rows.length },
  };
}

export function contextWindow(events, eventId, radius = 18) {
  const rows = events.filter(Boolean);
  const index = rows.findIndex(event => event.id === eventId);
  if (index < 0) return { events: [], target: null, before: null, after: null, found: false };
  const size = Math.max(1, Math.min(60, Number(radius) || 18));
  const start = Math.max(0, index - size);
  const end = Math.min(rows.length, index + size + 1);
  return {
    events: rows.slice(start, end),
    target: rows[index],
    before: start > 0 ? encode(start) : null,
    after: end < rows.length ? encode(end - 1) : null,
    found: true,
    hasMoreBefore: start > 0,
    hasMoreAfter: end < rows.length,
  };
}

export function dateWindow(events, date, day) {
  const rows = events.filter(event => visible(event) && day(event.time) === date);
  if (!rows.length) return { events: [], found: false, nearest: [] };
  return { events: rows, found: true, nearest: [] };
}

export function searchHistory(events, query, { author, date, media } = {}) {
  const needle = String(query || '').trim().toLowerCase();
  return events.filter(event => {
    if (!visible(event)) return false;
    if (author && event.sender !== author) return false;
    if (date && !String(date).includes(String(event.time))) return false;
    if (media === 'image' && !event.photo && !event.sticker) return false;
    if (media === 'song' && !event.song) return false;
    if (!needle) return true;
    return `${event.body || ''} ${event.name || ''} ${event.id}`.toLowerCase().includes(needle);
  });
}

export function replyIndex(events) {
  const byId = new Map(events.filter(Boolean).map(event => [event.id, event]));
  const parents = new Map();
  const children = new Map();
  for (const event of events) {
    if (!visible(event) || !event.reply || !byId.has(event.reply) || event.reply === event.id) continue;
    const parent = byId.get(event.reply);
    if (!children.has(parent.id)) children.set(parent.id, []);
    children.get(parent.id).push(event);
    parents.set(event.id, parent.id);
  }
  for (const list of children.values()) list.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  return { byId, parents, children, indexed: events.length };
}

export function echoPage(events, eventId, { cursor, limit = 40 } = {}) {
  const index = replyIndex(events);
  if (!index.byId.has(eventId)) return { events: [], directReplies: 0, descendants: 0, complete: false, nextCursor: null };
  const queue = [...(index.children.get(eventId) || [])];
  const all = [];
  while (queue.length) {
    const event = queue.shift();
    all.push(event);
    queue.push(...(index.children.get(event.id) || []));
  }
  const start = decode(cursor) ?? 0;
  const size = Math.max(1, Math.min(80, Number(limit) || 40));
  const page = all.slice(start, start + size);
  return {
    events: page,
    directReplies: (index.children.get(eventId) || []).length,
    descendants: all.length,
    complete: start + page.length >= all.length,
    nextCursor: start + page.length < all.length ? encode(start + page.length) : null,
  };
}

export function redact(events, eventId) {
  return events.map(event => event.id === eventId
    ? { id: event.id, time: event.time, kind: 'redacted', body: '一条消息已撤回' }
    : event);
}
