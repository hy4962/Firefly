// Run with node --test story.test.mjs. No server, external assets or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { constellations } from './constellations.js';
import { paginate } from './timeline.js';
import { setup, receive, current, submit, simulate, switchTo, retract, pin, day } from './story.js';
import { photos } from './samples.js';

const sample=JSON.parse(readFileSync(new URL('./story.json',import.meta.url),'utf8'))
  .map(m=>({...m,time:Date.parse(m.time)}));

test('日界线只按可见消息划分，同秒插话保持交付顺序',()=>{
  setup(sample,true);
  const {room}=current();
  assert.ok(room.events.length>150);
  assert.equal(new Set(room.events.map(m=>m.id)).size,room.events.length);
  const {days,rows}=paginate(room.events);
  const dates=days.map(m=>day(m.time));
  assert.equal(dates.length,31);
  assert.ok(!dates.includes('2026.11.29') && !dates.includes('2026.12.05'));
  assert.deepEqual(rows.filter(r=>/^T[1-4]$/.test(r.m.id)).map(r=>[r.m.id,!!r.joined]),
    [['T1',false],['T2',true],['T3',true],['T4',false]]);
  simulate('midnight');
  assert.equal(day(paginate(room.events).days.at(-1).time),'2026.12.20');
});

test('同名不串房，星图只连接明确的回复，撤回后移除私有引用和置顶',()=>{
  setup(sample,true);
  assert.equal(receive(),true);
  assert.equal(receive(),false);
  const {user,room}=current();
  user.draft.text='亮了，给你看！';
  switchTo('local');
  assert.equal(current().user.draft.text,'');
  assert.ok(current().room.events.some(m=>m.body===sample[2].body));
  switchTo('lobby');
  assert.equal(submit(),'A4');
  assert.equal(submit(),undefined);
  const root=constellations(room.events).nodes.get('A1');
  assert.equal(root.group.members.length,4);
  assert.equal(root.neighbors.length,2);
  user.draft.reply='A4';
  user.draft.photo=photos[0];
  assert.equal(submit(),'A5');
  user.stars.push('A4');
  simulate('branch');
  const group=constellations(room.events).nodes.get('A1').group;
  assert.equal(group.members.length,6);
  assert.equal(group.members.find(n=>n.m.id==='A6').parent.m.id,'A2');
  pin('A4');
  switchTo('lobby','moon');
  const other=current().user;
  other.draft.reply='A4';
  other.stars.push('A4');
  pin('A1');
  retract('A4');
  assert.equal(room.pin,'A4');
  switchTo('lobby','me');
  retract('A4');
  assert.equal(room.pin,null);
  assert.equal(other.draft.reply,null);
  assert.equal(other.stars.length+user.stars.length,0);
  assert.equal(constellations(room.events).nodes.has('A4'),false);
  assert.ok(!JSON.stringify(room).includes('亮了，给你看！'));
});
