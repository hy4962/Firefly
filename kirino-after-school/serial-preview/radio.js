import { writable } from 'svelte/store';
import { append, current, save } from './story.js';
import { message, people, rooms, today } from './samples.js';

export const tracks = [
  { id: 'orange-platform', title: '橘色站台', artist: '夏末列车', length: 192, color: '#ff9f68', note: '给晚霞留一段前奏' },
  { id: 'window-nocturne', title: '窗边小夜曲', artist: '星野', length: 214, color: '#a991ef', note: '等灯亮的时候听' },
  { id: 'mint-tape', title: '薄荷磁带', artist: '放学后茶会', length: 176, color: '#78d8ba', note: '把今天折进副歌' },
];

const storageKey = 'firefly.demo.radio.v1';
const tabId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const blank = { room: 'lobby', track: 0, playing: false, listening: false, startedAt: null, position: 0, queue: [], tickets: [], owner: null, lastError: '' };
let state = load();
export const radio = writable(state);
let engine = null;
let beatTimer = null;
let clockTimer = null;
let channel;
try { channel = new BroadcastChannel('firefly-demo-radio'); } catch {}

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!parsed) return { ...blank };
    const restored = { ...blank, ...parsed };
    if (restored.playing && restored.startedAt) {
      const length = tracks[restored.track]?.length || tracks[0].length;
      restored.position = Math.min(length, Math.max(0, (Date.now() - restored.startedAt) / 1000));
    }
    // A reload cannot own an audio context until the user presses the continue button.
    return { ...restored, playing: false, listening: false, startedAt: null, owner: null };
  } catch { return { ...blank }; }
}
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
}
function publish(type = 'state') {
  persist();
  radio.set(state);
  try { channel?.postMessage({ type, state, tabId }); } catch {}
}
function set(partial, type = 'state') {
  state = { ...state, ...partial };
  publish(type);
}
function track() { return tracks[state.track] || tracks[0]; }
function progress(now = Date.now()) {
  if (!state.playing || !state.startedAt) return Math.min(state.position || 0, track().length);
  return Math.min(track().length, Math.max(0, (now - state.startedAt) / 1000));
}
function releaseOwner() {
  try {
    const owner = JSON.parse(localStorage.getItem('firefly.radio.owner') || 'null');
    if (owner?.id === tabId) localStorage.removeItem('firefly.radio.owner');
  } catch {}
}
function claim() {
  try {
    const owner = JSON.parse(localStorage.getItem('firefly.radio.owner') || 'null');
    if (owner && owner.id !== tabId && owner.until > Date.now()) return false;
    localStorage.setItem('firefly.radio.owner', JSON.stringify({ id: tabId, until: Date.now() + 12000 }));
    return true;
  } catch { return true; }
}
function refreshOwner() {
  try { localStorage.setItem('firefly.radio.owner', JSON.stringify({ id: tabId, until: Date.now() + 12000 })); } catch {}
}
function note() {
  if (!engine) return;
  const ctx = engine.ctx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const sequence = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
  const frequency = sequence[engine.step % sequence.length];
  osc.type = 'triangle';
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
  osc.connect(gain).connect(ctx.destination);
  osc.start(); osc.stop(ctx.currentTime + 0.52);
  engine.step += 1;
}
function startEngine() {
  if (engine || !window.AudioContext) return;
  try {
    const ctx = new AudioContext();
    engine = { ctx, step: 0 };
    if (ctx.state === 'suspended') ctx.resume();
    note();
    beatTimer = setInterval(note, 900);
  } catch { engine = null; }
}
function stopEngine() {
  clearInterval(beatTimer); beatTimer = null;
  if (engine) { engine.ctx.close().catch(() => {}); engine = null; }
}
function ensureClock() {
  clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    if (!state.playing) return;
    refreshOwner();
    const position = progress();
    if (position >= track().length) {
      const next = state.queue[0];
      if (next) {
        state = { ...state, track: next.track, queue: state.queue.slice(1), startedAt: Date.now(), position: 0, playing: true };
        publish('track');
      } else {
        stop();
      }
    } else radio.set({ ...state, position });
  }, 1000);
}

export function currentTrack() { return track(); }
export function position() { return progress(); }
export function listen(room = state.room) {
  if (!claim()) {
    set({ lastError: '另一页正在发声，先在那一页停止或接管。' });
    return false;
  }
  const at = state.playing ? progress() : state.position || 0;
  set({ room, listening: true, playing: true, startedAt: Date.now() - at * 1000, owner: tabId, lastError: '' });
  startEngine(); ensureClock();
  return true;
}
export function pause() {
  const at = progress();
  stopEngine(); releaseOwner();
  set({ playing: false, position: at, startedAt: null, owner: null });
}
export function stop() {
  const at = progress();
  stopEngine(); releaseOwner();
  set({ playing: false, listening: false, position: at, startedAt: null, owner: null });
}
export function toggle(room = state.room) { return state.playing ? pause() : listen(room); }
export function changeRoom(room) {
  if (!rooms[room]) return;
  if (state.playing && room !== state.room) pause();
  set({ room });
}
export function chooseTrack(index) {
  const next = Math.max(0, Math.min(tracks.length - 1, Number(index)));
  if (state.playing) pause();
  set({ track: next, position: 0, startedAt: null });
}
export function sendTicket({ recipient = 'all', action = 'share', trackIndex = state.track, noteText = '' } = {}) {
  const { room, account } = current();
  if (recipient !== 'all' && (!rooms[state.room]?.members.includes(recipient) || recipient === account)) {
    return { error: '收件人不在当前房间' };
  }
  if (!['share','queue'].includes(action)) return { error: '未知点歌动作' };
  const recipientName = recipient === 'all' ? '大家' : people[recipient]?.name || recipient;
  const chosen = tracks[trackIndex] || tracks[0];
  const roomId = rooms[state.room]?.id || state.room;
  const key = `${roomId}|${account}|${recipient}|${action}|${chosen.id}|${noteText.trim()}`;
  if (state.tickets.some(ticket => ticket.key === key)) return { duplicate: true };
  const txn = `ticket-${roomId}-${account}-${state.tickets.length + 1}`;
  const ticket = { id: txn, txn, key, room: state.room, sender: account, recipient, action, track: trackIndex, createdAt: Date.now(), status: 'sent' };
  const body = action === 'queue'
    ? `点歌券｜《${chosen.title}》 · ${chosen.artist}｜排队并分享给${recipientName}${noteText ? `｜${noteText.trim()}` : ''}`
    : `点歌券｜《${chosen.title}》 · ${chosen.artist}｜仅分享给${recipientName}${noteText ? `｜${noteText.trim()}` : ''}`;
  append([message(`RADIO-${state.tickets.length + 1}`, account, Math.max(today, room.events.at(-1)?.time || today) + 1000, body, { song: { ...chosen, to: recipientName, recipient, queue: action === 'queue', ticketId: ticket.id, txn, action } })]);
  const queue = action === 'queue' ? [...state.queue, { ticketId: ticket.id, track: trackIndex, title: chosen.title, artist: chosen.artist, by: account }] : state.queue;
  set({ tickets: [...state.tickets, ticket], queue, lastError: '' });
  return ticket;
}
export function retryTicket(id) {
  const ticket = state.tickets.find(item => item.id === id);
  if (!ticket) return false;
  set({ tickets: state.tickets.map(item => item.id === id ? { ...item, status: 'sent', retriedAt: Date.now() } : item), lastError: '' });
  return true;
}
export function resetRadio() {
  stopEngine(); releaseOwner(); state = { ...blank }; publish('reset');
}

if (channel) channel.onmessage = event => {
  if (!event.data || event.data.tabId === tabId) return;
  if (event.data.type === 'claim') { stopEngine(); state = { ...state, playing: false, owner: event.data.tabId }; radio.set(state); return; }
  if (event.data.state) { state = { ...state, ...event.data.state, playing: event.data.state.owner === tabId ? event.data.state.playing : false }; radio.set(state); }
};

export function teardown() { stopEngine(); clearInterval(clockTimer); releaseOwner(); try { channel?.close(); } catch {} }
