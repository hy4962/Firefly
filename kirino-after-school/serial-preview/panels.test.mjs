import assert from 'node:assert/strict';
import test from 'node:test';
import { panels } from './timeline.js';
import { constellations } from './constellations.js';

const time = Date.parse('2026-12-31T12:00:00+08:00');
const line = (id, extra) => ({ id, sender:'@bridge:example.org', body:'放学了', time, ...extra });

test('分镜只在相邻消息间配对，不跨日期、房间动态、照片和长文', () => {
  const events = [
    line('$a'), line('$b',{sticker:true}), line('$c'),
    line('$gone',{kind:'redacted'}), line('$d'), line('$e',{photo:true}),
    line('$f'), line('$g',{body:'长'.repeat(100)}), line('$h'),
    line('$i',{time:time+86400000}), line('$j',{time:time+86400000}),
  ];
  const rows=panels(events);
  assert.deepEqual(rows.map(row=>row.m),events);
  assert.deepEqual(rows.map(row=>row.span),[7,5,12,12,12,12,12,12,12,5,7]);
  assert.deepEqual(rows.filter(row=>row.start).map(row=>row.m.id),['$a','$i']);
});

test('同一桥上的不同发言人不合并，保留编辑、提及和真实回复关系', () => {
  const original = line('$a',{actor:'a'});
  const neighbor = line('$b',{actor:'b',edited:true,mentions:['@alice:example.org']});
  const response = line('$c',{actor:'b',reply:'$a',time:time-10});
  const events=[original,neighbor,response];
  const rows=panels(events);
  assert.ok(rows.every(row=>!row.joined));
  assert.deepEqual(rows.map(row=>row.m.id),['$a','$b','$c']);
  const graph=constellations(events);
  assert.equal(graph.nodes.get('$a').directReplies,1);
  assert.equal(graph.nodes.get('$b').group.members.length,1);
  assert.equal(graph.nodes.get('$c').parent.m,original);
  const next=constellations([{...original,kind:'removed'},neighbor,response]);
  assert.equal(next.nodes.get('$c').parent,undefined);
  assert.ok(!next.nodes.has('$a'));
});
