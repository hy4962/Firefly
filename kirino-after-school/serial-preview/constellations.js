// Extracted from the Echoes prototype: echoes/sky.js
// Only timeline events enter the chart. A missing parent is an open end.
export function constellations(events) {
  const nodes = new Map();
  for (const m of events) {
    if (m.id && !m.kind) nodes.set(m.id, { m, neighbors: [] });
  }
  for (const node of nodes.values()) {
    const parent = nodes.get(node.m.reply);
    if (!parent || parent === node) continue;
    node.parent = parent;
    parent.neighbors.push(node);
    node.neighbors.push(parent);
  }
  const stars = [...nodes.values()].sort((a, b) => a.m.time - b.m.time);
  const groups = [];
  for (const first of stars) {
    if (first.group) continue;
    const group = { members: [first] };
    first.group = group;
    for (const star of group.members) {
      for (const other of star.neighbors) {
        if (other.group) continue;
        other.group = group;
        group.members.push(other);
      }
    }
    group.members.sort((a, b) => a.m.time - b.m.time);
    group.root = group.members.find(s => !s.parent) || first;
    groups.push(group);
  }
  groups.sort((a, b) => b.members.length - a.members.length ||
    b.members.at(-1).m.time - a.members.at(-1).m.time);
  groups.forEach((group, i) => { group.index = i; });
  return { groups, stars, nodes };
}
