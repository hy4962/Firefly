import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { inks, paperDeck } from '../papers.js';

const names = inks.flat();
const events = Array.from({ length: 500 }, (_, i) => ({ id: '$event-' + i }));

test('每种底纸都有独立图案和纹理，第一组抽完前不重复', () => {
  const css = readFileSync(new URL('../papers.css', import.meta.url), 'utf8');
  const papers = paperDeck()('lobby',events.slice(0,names.length));
  assert.equal(new Set(papers.values()).size,names.length);
  for (const name of names) {
    const rule = css.split('.event[data-paper="' + name + '"] {')[1].split('}')[0];
    assert.match(rule,/--texture:/);
    const file = rule.match(/--sketch:url\('(.+?)'\)/)[1];
    assert.match(readFileSync(new URL('../' + file, import.meta.url),'utf8'),/<svg /);
  }
});

test('每次换底纸避开最近 14 格，连看数页不会按照固定序列重播', () => {
  const run = [...paperDeck()('lobby',events).values()];
  assert.deepEqual(run,[...paperDeck()('lobby',events).values()]);
  for (let i=0; i<run.length; i++) {
    assert.ok(!run.slice(Math.max(0,i-14),i).includes(run[i]));
  }
  assert.notDeepEqual(run.slice(0,20),run.slice(20,40));
  for (const name of names) assert.ok(run.filter(v=>v===name).length >= 12);
});

test('翻页、切房、编辑和撤回不重绘已分配的图案，系统动态不占底纸', () => {
  const deal = paperDeck();
  const before = deal('lobby',events.slice(0,128));
  deal('local',events.slice(200,300));
  const moved = events.slice(1,129);
  moved[2] = { ...moved[2], kind:'redacted' };
  moved[4] = { ...moved[4], edited:true, body:'已更新' };
  const after = deal('lobby',moved);
  assert.ok(!after.has(moved[2].id));
  for (const [id,paper] of after) if (before.has(id)) assert.equal(before.get(id),paper);
  assert.equal(new Set([...after.values()].slice(-15)).size,15);
});
