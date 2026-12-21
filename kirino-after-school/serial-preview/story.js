import { writable } from 'svelte/store';
import { fixtures, message, people, rooms, today, tones } from './samples.js';
import { contextWindow, cursorAt, dateWindow, echoPage, historyPage, searchHistory, replyIndex, redact } from './history.js';
import { mergePersonal, normalizeUser, notificationFor, mergeNotifications, importPersonal, notificationSummary } from './library.js';

const storageKey='firefly.demo.serial.07.v2';
const legacyStorageKey='firefly.demo.serial.06.v1';
const cloudStorageKey='firefly.demo.serial.07.cloud.v1';
const leaseKey='firefly.demo.inbox.lease.v1';
const date = new Intl.DateTimeFormat('zh-CN',{ timeZone:'Asia/Shanghai',
  hourCycle:'h23', hour:'2-digit', minute:'2-digit' });
export const clock = ms => date.format(ms);
export const day = ms => new Date(ms + 8*3600000).toISOString().slice(0,10).replaceAll('-', '.');
export function chapter(ms) {
  const d=new Date(ms+8*3600000);
  return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日 · 星期'+'日一二三四五六'[d.getUTCDay()];
}
export const blank=()=>({text:'',reply:null,mentions:[],tone:0});
export const visible=m=>m && !m.kind;
export const lookup=(room,id)=>room.events.find(m=>m.id===id && visible(m));
export const loaded=(room)=> {
  const ids = new Set(room.loadedIds || room.events.map(event => event.id));
  return room.events.filter(event => ids.has(event.id));
};
export const isLoaded=(room,id)=>new Set(room.loadedIds || room.events.map(event => event.id)).has(id);
export const session=writable();
let state, seed;
function personal(room) {
  return normalizeUser({draft:blank(),stars:[],names:{},discussions:{},read:room.events.at(-1).id,bookmark:null,reading:null},room);
}
function profile(account) {
  return state.users[account] ??= Object.fromEntries(Object.entries(state.data).map(([k,r])=>[k,personal(r)]));
}
function browserLegacySaved() {
  try {
    const value=JSON.parse(localStorage.getItem('kirino.tea.preferences.v2') || 'null');
    return Array.isArray(value?.saved) ? value.saved : [];
  } catch { return []; }
}
export function current() {
  const {key,account,data}=state;
  return {room:data[key],user:profile(account)[key],account,key};
}
export function save() {
  session.set(state);
  try {
    // Blob URLs belong to one document, never persist them as reusable files.
    sessionStorage.setItem(storageKey,JSON.stringify(state,(k,v)=>k==='src' && v.startsWith('blob:') ? '' : v));
  } catch { /* Storage denied: keep the in-memory room. */ }
}
export function setup(sample,reset=false) {
  seed=sample;
  let stored;
  if(!reset) try {
    stored=JSON.parse(sessionStorage.getItem(storageKey) || sessionStorage.getItem(legacyStorageKey));
  } catch {}
  state=stored ?? {key:'lobby',account:'me',data:{lobby:fixtures('lobby',seed),local:fixtures('local',seed)},users:{},mode:'comic',dark:false,sound:false,serial:0};
  for (const room of Object.values(state.data)) {
    room.loadedIds ??= room.events.slice(-120).map(event => event.id);
    room.historyCursor ??= room.loadedIds[0] || null;
  }
  for (const [account, profiles] of Object.entries(state.users || {})) for (const [roomKey, user] of Object.entries(profiles || {})) {
    state.users[account][roomKey]=normalizeUser(user,state.data[roomKey]);
  }
  profile(state.account);
  profile('me');
  profile('moon');
  // 一次性把旧版仅有消息 ID 的收藏导入新个人库，保留原始审计结果。
  for (const [account, profiles] of Object.entries(state.users)) for (const [roomKey, user] of Object.entries(profiles)) {
    if (user.migration?.version) continue;
    const legacy = user.stars || [];
    if (legacy.length) state.users[account][roomKey]=importPersonal(user,legacy,state.data[roomKey].events,roomKey);
  }
  const browserSaved=browserLegacySaved();
  if (browserSaved.length && !state.users.me.lobby.migration?.version) {
    state.users.me.lobby=importPersonal(state.users.me.lobby,browserSaved,state.data.lobby.events,'lobby');
  }
  save();
}
export function switchTo(key,account=state.account) {
  if(!Object.hasOwn(rooms,key) || !['me','moon'].includes(account)) return;
  state.account=account;
  state.key=key;
  profile(account);
  save();
}
export function revoke(media) {
  if(media?.src?.startsWith('blob:')) URL.revokeObjectURL(media.src);
}
export function resetAll() {
  for(const room of Object.values(state.data)) for(const m of room.events) revoke(m.photo);
  for(const group of Object.values(state.users)) for(const u of Object.values(group)) revoke(u.draft.photo);
  setup(seed,true);
}
export function chime() {
  if(!window.AudioContext) return;
  const ctx=new AudioContext(), osc=ctx.createOscillator(), amp=ctx.createGain();
  osc.frequency.value=784; amp.gain.value=.06;
  amp.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.28);
  osc.connect(amp).connect(ctx.destination);
  osc.start();osc.stop(ctx.currentTime+.3);osc.onended=()=>ctx.close();
}
export function append(batch) {
  const {room}=current();
  const start=batch.find(visible);
  const fresh=batch.filter(m=>m?.id && !room.events.some(row=>row.id===m.id));
  room.events=[...room.events,...fresh];
  room.loadedIds=[...(room.loadedIds || []), ...fresh.map(m=>m.id).filter(id=>!room.loadedIds?.includes(id))];
  const roomKey=state.key;
  for (const account of Object.keys(state.users)) {
    const user=profile(account)[roomKey];
    const notices=fresh.map(event=>notificationFor(event,account,roomKey,room.events)).filter(Boolean);
    if (!notices.length) continue;
    const before=user.notifications.length;
    user.notifications=mergeNotifications(user.notifications,notices);
    if (account===state.account && user.notifications.length>before && state.sound && start?.sender!==account) chime();
    if (account===state.account && start?.sender!==account && (!user.bookmark || room.events.at(-1).id===user.read)) user.bookmark=start.id;
  }
  save();
}

export function notificationSummaryFor(account=state.account, roomKey=state.key) {
  return notificationSummary(profile(account)[roomKey]);
}

export function notifications(roomKey=state.key, account=state.account) {
  return [...(profile(account)[roomKey]?.notifications || [])];
}

export function markNotificationSeen(id, roomKey=state.key, account=state.account) {
  const user=profile(account)[roomKey];
  const item=user.notifications.find(note=>note.id===id);
  if (!item) return false;
  item.seen=true; user.notificationSeenAt=Date.now(); save(); return true;
}

export function clearNotifications(ids=[], roomKey=state.key, account=state.account) {
  const user=profile(account)[roomKey];
  const wanted=new Set(ids);
  for (const item of user.notifications) if (wanted.has(item.id)) item.seen=true;
  user.notificationSeenAt=Date.now(); save();
}

export function legacySaved(roomKey=state.key, account=state.account) {
  const user=profile(account)[roomKey];
  return [...(user.stars || [])];
}

export function importLegacy(roomKey=state.key, account=state.account, legacy=legacySaved(roomKey,account)) {
  const room=state.data[roomKey];
  const user=profile(account)[roomKey];
  const next=importPersonal(user,legacy,room.events,roomKey);
  state.users[account][roomKey]=next; save(); return next.migration;
}

export function runMigrationDemo(roomKey=state.key, account=state.account) {
  const ids=state.data[roomKey].events.filter(visible).slice(0,128).map(event=>event.id);
  const legacy=[...ids,ids[0],ids[1],'old-missing-001','old-missing-002',null];
  return importLegacy(roomKey,account,legacy);
}

export function personalSnapshot(account=state.account) {
  return { account, rooms: structuredClone(profile(account)), exportedAt: Date.now(), version: 2 };
}

export function syncToCloud(account=state.account) {
  const snapshot=personalSnapshot(account);
  let cloud={version:1,accounts:{}};
  try { cloud=JSON.parse(localStorage.getItem(cloudStorageKey) || JSON.stringify(cloud)); } catch {}
  const previous=cloud.accounts?.[account] || {};
  const merged={...snapshot, rooms:{}};
  for (const roomKey of Object.keys(state.data)) merged.rooms[roomKey]=mergePersonal(profile(account)[roomKey],previous.rooms?.[roomKey],state.data[roomKey].events.map(event=>event.id));
  cloud.accounts={...(cloud.accounts||{}),[account]:merged}; cloud.updatedAt=Date.now();
  try { localStorage.setItem(cloudStorageKey,JSON.stringify(cloud)); } catch {}
  for (const [roomKey,user] of Object.entries(merged.rooms)) state.users[account][roomKey]=normalizeUser({...user,sync:{device:'茶会云端',syncedAt:Date.now(),revision:(user.sync?.revision||0)+1}},state.data[roomKey]);
  save(); return {account,rooms:Object.keys(merged.rooms).length,syncedAt:Date.now()};
}

export function syncFromCloud(account=state.account) {
  let cloud;
  try { cloud=JSON.parse(localStorage.getItem(cloudStorageKey) || 'null'); } catch {}
  const remote=cloud?.accounts?.[account];
  if (!remote) return {found:false};
  for (const roomKey of Object.keys(state.data)) if (remote.rooms?.[roomKey]) state.users[account][roomKey]=mergePersonal(profile(account)[roomKey],remote.rooms[roomKey],state.data[roomKey].events.map(event=>event.id));
  save(); return {found:true,account,exportedAt:remote.exportedAt||0};
}

export function inboxLease(tabId, ttl=12000) {
  const now=Date.now();
  try {
    const current=JSON.parse(localStorage.getItem(leaseKey)||'null');
    if (current && current.tabId!==tabId && current.until>now) return false;
    localStorage.setItem(leaseKey,JSON.stringify({tabId,until:now+ttl})); return true;
  } catch { return true; }
}

function mergeLoaded(room, events) {
  const ids = new Set(room.loadedIds || []);
  for (const event of events || []) if (event?.id) ids.add(event.id);
  room.loadedIds = room.events.filter(event => ids.has(event.id)).map(event => event.id);
  room.historyCursor = room.loadedIds[0] || null;
  save();
  return loaded(room);
}

export function loadOlder(roomKey=state.key, limit=36) {
  const room = state.data[roomKey];
  if (!room) return { events: [], hasMoreBefore: false };
  const visibleEvents = loaded(room);
  const first = visibleEvents[0];
  const index = first ? room.events.findIndex(event => event.id === first.id) : room.events.length;
  const page = historyPage(room.events, { before: index > 0 ? cursorAt(index) : null, limit });
  mergeLoaded(room, page.events);
  return { ...page, events: loaded(room), added: page.events.length };
}

export function loadContext(roomKey=state.key, eventId, radius=24) {
  const room = state.data[roomKey];
  if (!room) return { found: false, events: [] };
  const result = contextWindow(room.events, eventId, radius);
  if (result.found) mergeLoaded(room, result.events);
  return { ...result, events: loaded(room) };
}

export function loadDate(roomKey=state.key, date) {
  const room = state.data[roomKey];
  if (!room) return { found: false, events: [] };
  const result = dateWindow(room.events, date, day);
  if (result.found) mergeLoaded(room, result.events);
  return { ...result, events: loaded(room) };
}

export function search(roomKey=state.key, query, options={}) {
  const room = state.data[roomKey];
  return room ? searchHistory(room.events, query, options) : [];
}

export function echoes(roomKey=state.key, eventId, options={}) {
  const room = state.data[roomKey];
  return room ? echoPage(room.events, eventId, options) : { events: [], directReplies: 0, descendants: 0, complete: false, nextCursor: null };
}

export function replies(roomKey=state.key) {
  const room = state.data[roomKey];
  return room ? replyIndex(room.events) : replyIndex([]);
}

export function nameStar(id, name) {
  const { user, room } = current();
  if (!lookup(room, id)) return false;
  const clean = String(name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28);
  if (clean) user.names[id] = clean;
  else delete user.names[id];
  save();
  return true;
}

export function saveDiscussion(id) {
  const { user, room } = current();
  if (!lookup(room, id)) return false;
  user.discussions[id] = { root: id, cursor: room.events.at(-1)?.id || id, savedAt: Date.now() };
  save();
  return true;
}

export function removeDiscussion(id) {
  const { user } = current();
  delete user.discussions[id];
  save();
}
export function receive() {
  switchTo('lobby');
  const {room,user}=current();
  if(room.events.some(m=>m.id==='A3')) return false;
  const letter={...seed[2],time:Math.max(seed[2].time,room.events.at(-1).time+1000)};
  if(state.account==='me' && !user.draft.reply) user.draft.reply='A3';
  append([letter]);
  return true;
}
const seq=()=> 'msg-'+(++state.serial);
export function submit() {
  const {key,room,user,account}=current();
  const {text,reply,photo,sticker,tone,mentions}=user.draft;
  if((!text.trim() && !photo && !sticker) || (photo && !photo.src)) return;
  let id=seq();
  if(key==='lobby' && account==='me') {
    if(reply==='A3' && !room.events.some(m=>m.id==='A4')) id='A4';
    if(reply==='A4' && photo && !room.events.some(m=>m.id==='A5')) id='A5';
  }
  const body=[photo && '[图片] '+photo.alt,sticker && '[贴纸] '+sticker.alt,text.trim()].filter(Boolean).join('\n');
  const time=Math.max(today,room.events.at(-1).time)+60000;
  const entry=message(id,account,time,body,{reply,photo,sticker,tone:tones[tone]?tone:0,
    mentions:mentions.filter(k=>text.includes('@'+people[k].name))});
  user.draft=blank();
  append([entry]);
  return id;
}
export function retract(id) {
  const {key,room,account}=current();
  const m=lookup(room,id);
  if(!m || (account!==m.sender && account!=='me')) return;
  revoke(m.photo);
  room.events=redact(room.events,id);
  if(room.pin===id) room.pin=null;
  for(const group of Object.values(state.users)) {
    const u=group[key];
    u.stars=u.stars.filter(x=>x!==id);
    if(u.draft.reply===id) u.draft.reply=null;
    if(u.bookmark===id) u.bookmark=room.events.slice(room.events.findIndex(e=>e.id===id)+1).find(visible)?.id;
  }
  save();
}
export function pin(id) {
  const {room,account}=current();
  if(account!=='me' || !lookup(room,id)) return;
  room.pin=room.pin===id?null:id;
  append([message(seq(),account,room.events.at(-1).time+1000,room.pin?'房主置顶了一条消息':'房主取消了置顶',{kind:'system'})]);
}
export function simulate(type) {
  const {room,key,user}=current();
  const time=room.events.at(-1).time;
  const friend=key==='lobby'?'cheng':'orange';
  if(type==='branch') {
    if(key!=='lobby'||!lookup(room,'A2')||room.events.some(m=>m.id==='A6')) return;
    if (!user.discussions?.A2 && !user.stars?.length) return;
    append([message('A6','yu',time+60000,'开灯前那张也想看',{reply:'A2'})]);
  } else if(type==='midnight') {
    const midnight=Date.parse(day(time).replaceAll('.','-')+'T00:00:00+08:00')+86400000;
    append([message(seq(),friend,midnight-1,'晚安，明天见。'),message(seq(),'moon',midnight+1000,'已经是明天啦。')]);
  } else {
    const lines=['刚下课。','窗户上起雾了。','画一只小猫吧！','好呀。','给它加两撇胡子。','我带了蛋糕。','还有热可可！','分我一口。','先把手暖热。','明天也来吧。'];
    append(Array.from({length:20},(_,i)=>message(seq(),i%4<2?friend:'moon',time+i*3000+1000,lines[i%10])));
  }
}
