// 本地星图只接受当前房间、可见的真实消息；装饰事件不会进入图。
export function constellations(events = []) {
  const nodes = new Map();
  for (const m of events) {
    if (m?.id && !m.kind && !nodes.has(m.id)) {
      nodes.set(m.id, { m, neighbors: [], children: [], directReplies: 0, descendants: 0 });
    }
  }
  for (const node of nodes.values()) {
    const parent = nodes.get(node.m.reply);
    if (!parent || parent === node) continue;
    let cursor = parent;
    let cycle = false;
    while (cursor) {
      if (cursor === node) { cycle = true; break; }
      cursor = cursor.parent;
    }
    if (cycle) continue;
    node.parent = parent;
    parent.children.push(node);
    parent.directReplies++;
    parent.neighbors.push(node);
    node.neighbors.push(parent);
  }
  const stars = [...nodes.values()].sort((a, b) => a.m.time - b.m.time || a.m.id.localeCompare(b.m.id));
  const descendants = (node, seen = new Set()) => {
    if (seen.has(node)) return 0;
    seen.add(node);
    let count = 0;
    for (const child of node.children) count += 1 + descendants(child, seen);
    return count;
  };
  for (const node of stars) node.descendants = descendants(node);
  const groups = [];
  for (const first of stars) {
    if (first.group) continue;
    const group = { members: [], index: 0 };
    const queue = [first];
    first.group = group;
    while (queue.length) {
      const star = queue.shift();
      group.members.push(star);
      for (const other of star.neighbors) {
        if (!other.group) { other.group = group; queue.push(other); }
      }
    }
    group.members.sort((a, b) => a.m.time - b.m.time || a.m.id.localeCompare(b.m.id));
    group.root = group.members.find(s => !s.parent) || group.members[0];
    group.name = group.root?.m.body?.slice(0, 18) || '未命名回声';
    groups.push(group);
  }
  groups.sort((a, b) => b.members.length - a.members.length ||
    (b.members.at(-1)?.m.time || 0) - (a.members.at(-1)?.m.time || 0));
  groups.forEach((group, i) => { group.index = i; });
  return { groups, stars, nodes };
}

function seedFor(id) {
  let value = 2166136261;
  for (const c of id) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return () => ((value = Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function distanceToLine(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

// 稳定 ID 作为随机种子；新增分支只会在局部找位置，不打散整片星空。
export function project({ stars = [], groups = [] }, width, height) {
  const placed = new Map();
  if (!width || !height || !stars.length) return placed;
  const inset = Math.min(36, width / 8, height / 8);
  const w = width - inset * 2, h = height - inset * 2;
  const scale = Math.min(Math.sqrt(w * h / Math.max(9, stars.length)), h * .43, w * .32);
  for (const group of groups) {
    const queue = [group.root], queued = new Set(queue);
    while (queue.length) {
      const star = queue.shift();
      for (const next of star.children) if (!queued.has(next)) { queued.add(next); queue.push(next); }
      const random = seedFor(star.m.id);
      const from = placed.get(star.parent) || star.neighbors.map(s => placed.get(s)).find(Boolean);
      let best = { x: inset + w / 2, y: inset + h / 2 }, highest = -Infinity;
      for (let i = 0; i < 90; i++) {
        const angle = random() * Math.PI * 2, radius = scale * (.64 + .57 * random());
        const p = from ? { x: from.x + Math.cos(angle) * radius, y: from.y + Math.sin(angle) * radius }
          : { x: inset + random() * w, y: inset + random() * h };
        if (p.x < inset || p.y < inset || p.x > width - inset || p.y > height - inset) continue;
        let gap = Infinity, clearance = scale;
        for (const other of placed.values()) {
          gap = Math.min(gap, Math.hypot(other.x - p.x, other.y - p.y));
          if (other.from) clearance = Math.min(clearance, distanceToLine(p, other, other.from));
          if (from && other !== from) clearance = Math.min(clearance, distanceToLine(other, p, from));
        }
        let score = !placed.size ? 0 : Math.min(gap / scale, 2) + .45 * Math.min(clearance / scale, .7);
        if (from) score -= .9 * Math.abs(Math.hypot(p.x - from.x, p.y - from.y) / scale - .93);
        if (score > highest) { best = p; highest = score; }
      }
      placed.set(star, { ...best, from });
    }
  }
  return placed;
}
