import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contextWindow, echoPage, historyPage, replyIndex, searchHistory } from './history.js';
import { fixtures, today } from './samples.js';

const sample = JSON.parse(readFileSync(new URL('./story.json', import.meta.url), 'utf8'))
  .map(event => ({ ...event, time: Date.parse(event.time) }));

test('历史分页使用稳定游标，前后页无重叠且能找回窗口外消息', () => {
  const room = fixtures('lobby', sample);
  const latest = historyPage(room.events, { limit: 40 });
  assert.equal(latest.events.length, 40);
  assert.equal(latest.hasMoreBefore, true);
  const older = historyPage(room.events, { before: latest.oldestCursor, limit: 40 });
  assert.equal(older.events.length, 40);
  assert.equal(new Set([...older.events, ...latest.events].map(event => event.id)).size, 80);
  const old = contextWindow(room.events, 'A1', 3);
  assert.equal(old.found, true);
  assert.ok(old.events.some(event => event.id === 'A1'));
  assert.ok(old.events.length <= 7);
});

test('检索和回复索引遵守撤回可见性，直接回复与后代数量分开', () => {
  const room = fixtures('lobby', sample);
  const index = replyIndex(room.events);
  assert.equal(index.children.get('A1').length, 1);
  room.events.push({ id: 'ROOT', sender: 'me', name: '我', time: today, body: '根消息' });
  room.events.push({ id: 'X2', sender: 'cheng', name: '阿澄', time: today + 1, body: '直接回复', reply: 'ROOT' });
  room.events.push({ id: 'X3', sender: 'me', name: '我', time: today + 2, body: '后代回复', reply: 'X2' });
  const echoes = echoPage(room.events, 'ROOT');
  assert.equal(echoes.directReplies, 1);
  assert.equal(echoes.descendants, 2);
  assert.equal(searchHistory(room.events, '直接回复').length, 1);
  assert.equal(searchHistory(room.events.map(event => event.id === 'X2' ? { id: 'X2', kind: 'redacted', body: '一条消息已撤回' } : event), '直接回复').length, 0);
});
