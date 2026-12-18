// Reuse the tea room's normalized timeline fields; IDs only exist in this demo.
const key = 'firefly.demo.serial.01.v1';
const date = new Intl.DateTimeFormat('zh-CN',{ timeZone:'Asia/Shanghai',
  hourCycle:'h23', hour:'2-digit', minute:'2-digit' });
export const clock = ms => date.format(ms);
export const day = ms => new Date(ms + 8*3600000).toISOString().slice(0,10).replaceAll('-', '.');
export function restore(sample) {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(key)); } catch {}
  const events = sample.slice(0, saved?.arrived ? 3 : 2);
  if (saved?.arrived && typeof saved.body === 'string' && saved.body.trim())
    events.push(answer(sample,saved.body));
  const stars = Array.isArray(saved?.stars) ? saved.stars.filter(id=>events.some(m=>m.id===id)) : [];
  return { events, stars, draft: typeof saved?.draft === 'string' ? saved.draft : '' };
}
export function answer(sample,body) {
  return { ...sample[0], id:'A4', time:sample[2].time+60000, reply:sample[2].id, body:body.trim() };
}
export function persist(events,stars,draft) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ arrived:events.length>=3, body:events[3]?.body, stars, draft }));
  } catch { /* The current session also works without storage. */ }
}
