import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, current, switchTo, append, notifications, runMigrationDemo, syncToCloud, syncFromCloud } from './story.js';
import { message } from './samples.js';
import { resetRadio, sendTicket, teardown } from './radio.js';

const sample = JSON.parse(readFileSync(new URL('./story.json', import.meta.url), 'utf8')).map(item => ({ ...item, time: Date.parse(item.time) }));
after(() => teardown());

function localStorageMock() {
  const data = new Map();
  return { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) };
}

test('旧收藏迁移保留超过 100 条并输出重复、待确认和无效项对账', () => {
  setup(sample, true);
  const report = runMigrationDemo('lobby', 'me');
  assert.equal(report.imported, 128);
  assert.equal(report.duplicate, 2);
  assert.equal(report.unresolved, 2);
  assert.equal(report.invalid, 1);
  assert.ok(current().user.stars.length >= 128);
});

test('个人库云端合并不倒退阅读位置，也不把另一账号资料带回来', () => {
  globalThis.localStorage = localStorageMock();
  setup(sample, true);
  const ids = current().room.events.filter(item => !item.kind).slice(-3).map(item => item.id);
  current().user.stars = ids.slice(0, 1);
  syncToCloud('me');
  current().user.stars.push(ids[1]);
  syncToCloud('me');
  switchTo('lobby', 'moon');
  current().user.stars = [ids[2]];
  syncToCloud('moon');
  switchTo('lobby', 'me');
  current().user.stars = [];
  const result = syncFromCloud('me');
  assert.equal(result.found, true);
  assert.deepEqual(new Set(current().user.stars), new Set(ids.slice(0, 2)));
  assert.deepEqual(current().user.stars.includes(ids[2]), false);
});

test('来信按房间和事件去重，定向赠歌只给目标账号专属提醒', () => {
  setup(sample, true);
  switchTo('lobby', 'me');
  const event = message('CHAPTER7-REPLY', 'cheng', Date.parse('2026-12-20T20:00:00+08:00'), '我把照片放在窗边了。', { reply: 'A1' });
  append([event]);
  append([event]);
  assert.equal(notifications('lobby', 'me').filter(item => item.eventId === event.id).length, 1);
  const ticket = sendTicket({ recipient: 'moon', action: 'share', trackIndex: 0, noteText: '给你留一段前奏' });
  assert.equal(ticket.recipient, 'moon');
  const moonNotes = notifications('lobby', 'moon').filter(item => item.eventId.startsWith('RADIO-'));
  assert.equal(moonNotes.length, 1);
  assert.equal(moonNotes[0].kind, 'song');
});

test('四种点歌组合都写入真实收件人和事务号，重复点击不会再造券', () => {
  setup(sample, true);
  resetRadio();
  const combinations = [['all', 'share'], ['all', 'queue'], ['moon', 'share'], ['moon', 'queue']];
  const tickets = combinations.map(([recipient, action], index) => sendTicket({ recipient, action, trackIndex: index % 3, noteText: `组合 ${index + 1}` }));
  assert.equal(tickets.filter(Boolean).length, 4);
  assert.ok(tickets.every(item => item.txn && item.recipient));
  const duplicate = sendTicket({ recipient: 'moon', action: 'queue', trackIndex: 0, noteText: '组合 4' });
  assert.equal(duplicate?.duplicate, true);
});
