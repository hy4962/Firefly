// 每行是一个色系。只用事件 ID 做选择，不读取正文，也不写入 Matrix。
export const inks = [
  ['clips', 'camera', 'ticket', 'dango'],
  ['plane', 'glasses', 'pad', 'fan'],
  ['cat', 'phone', 'mail', 'track'],
  ['clouds', 'monorail', 'wings', 'box'],
  ['ribbon', 'wand', 'notebook', 'halo'],
];

function pick(id, count) {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  return (seed >>> 0) % count;
}

// 每个房间只保留一个消息窗口。先用完所有图案，再从最近 14 格没用过的图案里挑。
// 太久没出现的图案优先，避免按固定顺序循环，也避免某一张一直抽不到。
export function paperDeck() {
  const rooms = new Map();
  const papers = inks.flat();
  const family = new Map(inks.flatMap((names, i) => names.map(name => [name, i])));
  return (room, events) => {
    const previous = rooms.get(room);
    const next = new Map(), last = new Map();
    let recent;
    for (const { id, kind } of events) {
      if (kind) continue;
      let paper = previous?.get(id);
      if (!paper) {
        const age = name => next.size - last.get(name);
        const fresh = papers.filter(name => !last.has(name));
        const candidates = fresh.length ? fresh : papers.filter(name => age(name) > 14);
        const varied = candidates.filter(name => family.get(name) !== family.get(recent));
        const options = varied.length ? varied : candidates;
        paper = options.find(name => age(name) >= 27) ?? options[pick(id, options.length)];
      }
      last.set(paper, next.size);
      next.set(id, paper);
      recent = paper;
    }
    rooms.set(room, next);
    return next;
  };
}
