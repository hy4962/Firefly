import { pack, markup } from "../tea-server/pack.mjs";
import {
  followWalineHost,
  loginWaline,
  resumeWaline,
  walineUser,
  watchWaline,
  setWalineUser,
} from "../src/utils/waline-auth";
("use strict");
const $ = (id) => document.getElementById(id);
const icons = {
  phone: '<rect x="6" y="3" width="12" height="19" rx="3"/><path d="M8 3V1m-2 12h12M10 7h4m-4 10h.1m4 0h.1"/>',
  radio: '<rect x="2" y="7" width="20" height="14" rx="3"/><path d="m5 7 14-5M6 12h5m-5 4h3"/><circle cx="16" cy="14" r="3"/>',
  stars: '<path d="M10 4q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 2v6m-3-3h6m-2 12v4m-2-2h4"/>',
  panels: '<path d="M3 3h18v18H3zM3 13h18M14 3l-3 10"/>',
  strip: '<path d="M3 3h18v18H3zM3 9h18M3 15h18"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 7 0 0 1 16 0v1"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-5 8.66"/>',
  down: '<path d="M12 3v13m-6-6 6 6 6-6M5 21h14"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/>',
  pen: '<path d="m4 16-1 5 5-1L21 7q1-1 0-2l-2-2q-1-1-2 0zM14 6l4 4"/>',
  bookmark:
    '<path d="m12 2 3.1 6.4 7 1-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-1Z"/>',
  reply: '<path d="m9 14-5-5 5-5M4 9h10a6 6 0 0 1 6 6v4"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  chat: '<path d="M21 11.5a8 8 0 0 1-8 8H9L4 22l.9-5.1A8.5 8.5 0 0 1 3 11.5 8.5 8.5 0 0 1 11.5 3h1A8.5 8.5 0 0 1 21 11.5Z"/><path d="M8 11.5h.1m3.9 0h.1m3.9 0h.1"/>',
  heart:
    '<path d="M20.5 5.5a5.3 5.3 0 0 0-7.5 0l-1 1-1-1a5.3 5.3 0 1 0-7.5 7.6L12 21l8.5-7.9a5.3 5.3 0 0 0 0-7.6Z"/>',
  game: '<path d="M8 6h8c3 0 4 2 4.6 5l1.2 6c.5 2.7-2.4 4-4.2 2l-2.7-3H9l-2.7 3c-1.8 2-4.7.7-4.2-2l1.2-6C4 8 5 6 8 6Z"/><path d="M6 11h4m-2-2v4m7-1h.1m2.8-2h.1"/>',
  volume:
    '<path d="M11 3 5 8H2v8h3l6 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 3 5 8H2v8h3l6 5zM16 9l6 6m0-6-6 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  smile:
    '<circle cx="12" cy="12" r="9.5"/><path d="M8.6 10v.5m6.8-.5v.5M8 14q4 5 8 0"/>',
  image:
    '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 18 5-5 2.5 2.5L17 10l4 4"/>',
  send: '<path d="M21.5 2.5 2 10l8 4 4 8zM10 14 21 3"/>',
  megaphone:
    '<path d="m3 9 9-2 7-4v16l-7-4-9-2zM12 7v8M5 14l2 7h4l-2-6m13-6v4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};
function icon(name) {
  return (
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' +
    icons[name] +
    "</svg>"
  );
}
document
  .querySelectorAll("[data-icon]:not(svg)")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
function el(tag, cls = "", text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function button(label, cls, action) {
  const btn = el("button", cls, label);
  btn.type = "button";
  btn.onclick = action;
  return btn;
}
const faces = [
  "桐乃",
  "黑猫",
  "纱织",
  "京介",
  "好耶",
  "猫猫拳",
  "生气",
  "大哭",
  "喜欢",
];
function portrait(index, avatar = false) {
  const face = el("span", "sprite" + (avatar ? " avatar" : ""));
  const pos = avatar ? ["2.8%", "50%", "97.2%"] : ["0%", "50%", "100%"];
  face.style.setProperty("--x", pos[index % 3]);
  face.style.setProperty("--y", pos[Math.floor(index / 3)]);
  face.setAttribute("role", "img");
  face.setAttribute("aria-label", faces[index]);
  return face;
}

const key = "kirino.tea.preferences.v2";
const historyBox = $("history"),
  input = $("message"),
  dialog = $("dialog"),
  content = $("content"),
  sheet = $("phoneSheet");
if ($("nightMode")) {
  const root = document.documentElement, toggle = $("nightMode");
  function paintMode() {
    const dark = root.classList.contains("tea-dark");
    toggle.innerHTML = icon(dark ? "sun" : "moon");
    toggle.title = dark ? "切换到黄昏" : "切换到夜间";
    toggle.setAttribute("aria-pressed", String(dark));
    document.querySelector('meta[name="theme-color"]').content = dark ? "#242544" : "#ffda61";
  }
  paintMode();
  toggle.onclick = () => {
    const dark = root.classList.toggle("tea-dark");
    paintMode();
    try { localStorage.setItem("tea.manga.night", dark ? "1" : "0"); }
    catch { toast("阅读偏好仅在本页生效"); }
  };
  const reading = $("readingMode");
  function paintReading() {
    const strip = root.classList.contains("tea-strip");
    reading.setAttribute("aria-pressed", String(!strip));
    reading.innerHTML = icon(strip ? "panels" : "strip") + (strip ? "分镜" : "长卷");
    reading.title = strip ? "切换到漫画分镜" : "切换到单列长卷";
  }
  paintReading();
  reading.onclick = () => {
    const point = !atEnd() && comic?.anchor();
    const strip = root.classList.toggle("tea-strip");
    paintReading();
    if (!point || !comic.restore(point)) bottom();
    try { localStorage.setItem("tea.manga.strip", strip ? "1" : "0"); }
    catch { toast("阅读偏好仅在本页生效"); }
  };
}
let audioCtx, toastTimer;
const state = { saved: [], sound: false };
try {
  const stored = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(stored?.saved)) state.saved = stored.saved;
  state.sound = !!stored?.sound;
} catch {}
function toast(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 2800);
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    toast("浏览器存储不可用或已满，新内容仅在本页保留");
  }
}
function play() {
  if (!state.sound || !window.AudioContext) return;
  try {
    audioCtx ??= new AudioContext();
    audioCtx.resume();
    const osc = audioCtx.createOscillator(),
      gain = audioCtx.createGain(),
      t = audioCtx.currentTime;
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.setValueAtTime(988, t + 0.06);
    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  } catch {}
}
function updateSound() {
  studio?.setSound(state.sound);
  $("sound").innerHTML = icon(state.sound ? "volume" : "mute");
  $("sound").setAttribute("aria-pressed", String(state.sound));
  $("sound").title = state.sound ? "关闭提示音" : "开启提示音";
  const bell = $("bellKey");
  bell.setAttribute("aria-pressed", String(state.sound));
  bell.querySelector("svg").outerHTML = icon(state.sound ? "volume" : "mute");
  bell.querySelector("span").textContent = state.sound ? "响铃" : "静音";
}
$("sound").onclick = () => {
  state.sound = !state.sound;
  updateSound();
  save();
  play();
  toast(state.sound ? "提示音已开启" : "已静音");
};
function day(time) {
  const d = new Date(time);
  return d.toDateString() === new Date().toDateString()
    ? "今天"
    : d.getMonth() + 1 + " 月 " + d.getDate() + " 日";
}
function clock(time) {
  const d = new Date(time);
  return [d.getHours(), d.getMinutes()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function openDialog(title, ...nodes) {
  picker(false);
  $("heading").textContent = title;
  content.replaceChildren(...nodes);
  if (sheet.open) sheet.close();
  if (!dialog.open) dialog.showModal();
}
$("close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const box = dialog.getBoundingClientRect();
    if (
      e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom
    )
      dialog.close();
  }
};
function atEnd() {
  return (
    historyBox.scrollHeight - historyBox.scrollTop - historyBox.clientHeight <
    65
  );
}
function bottom() {
  historyBox.scrollTop = historyBox.scrollHeight;
  $("latest").hidden = true;
}
const api = "https://tea.0dm.cn";
const preview =
  import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(location.hostname);
const audition = preview && new URLSearchParams(location.search).has("radio");
const pocket = window.parent !== window && new URLSearchParams(location.search).has("pocket");
let tucked = false;
let studio;
let account = audition ? null : walineUser();
const rooms = { lobby: "互联茶室", local: "本站闲聊" };
const emptyDraft = () => ({
  text: "",
  mentions: new Map(),
  quote: null,
  photo: null,
  sticker: null,
});
const drafts = { lobby: emptyDraft(), local: emptyDraft() };
let room = "lobby",
  me,
  people = [],
  pins = [],
  events = [],
  activity = [],
  reads = [],
  canSignal = false,
  canMail = false,
  topic = "",
  canPin = false;
let ready = false,
  busy = false,
  revision = "",
  timer,
  controller,
  unread = 0,
  lastBeat = 0;
const draft = () => drafts[room];
const messages = () => [
  ...events,
  ...pins.filter((p) => !events.some((e) => e.id === p.id)),
];
const lookup = (id) => messages().find((m) => m.id === id);
const member = (id) => people.find((p) => p.sender === id);
const nick = (m) => m.name?.split(" · ")[0] || m.sender.slice(1).split(":")[0];
const domain = (m) =>
  m.sender.slice(m.sender.indexOf(":") + 1).replace(/^matrix\./, "");
const site = (m) => m.name?.split(" · ")[1] || domain(m);
const summary = (m) =>
  m
    ? (m.sticker ? "[贴纸] " : m.media ? "[图片] " : "") + m.body.slice(0, 110)
    : "原消息不在最近记录中";
const online = () => people.filter((p) => p.online);
const fingerprint = (s) =>
  [...s].reduce((v, c) => (31 * v + c.charCodeAt(0)) >>> 0, 0);
const media = (uri) =>
  audition ? uri : api + "/media?uri=" + encodeURIComponent(uri);
const errors = {
  LETTERS_LOGIN: "请重新登录博客后打开信箱。",
  LETTERS_CLOSED: "对方当前不接收站内信。",
  LETTERS_FULL: "对方信箱已满，未寄出。",
  OLD_LETTER: "这封信已不在信箱里了。",
  BAD_TRACK: "这首歌没有可用的公开音源，换一首试试吧。",
  LIBRARY_FULL: "喜欢的歌已满 100 首，先移除一首吧。",
  CHANGED_TRACK: "已经换歌，请刷新后再试。",
  DUPLICATE_TRACK: "这首歌已经在播放或排队了。",
  QUEUE_FULL: "队列已满，或你已排了三首歌。",
  NOT_OWN: "只能取消自己还在排队的歌。",
  NOT_LISTENING: "请先加入收听再投票。",
  MUSIC_OFFLINE: "暂时连不上曲库。",
  WALINE_EXPIRED: "Waline 登录已失效，请重新登录。",
  WALINE_OFFLINE: "暂时连不上 Waline，请稍后重试。",
  SIGN_IN: "访客身份已过期，请重新取昵称。",
  INVALID_NAME: "请输入 1–16 个中英文、数字、短横线或下划线，请避开站务称呼。",
  M_FORBIDDEN: "当前身份没有这项房间权限。",
  INVALID_BODY: "消息太长或表情太多，请分开发送。",
  BAD_MENTION: "请重新选择房间成员，单条最多提及 8 人。",
  BAD_IMAGE: "请选择 6 MB 以内的 PNG、JPEG、GIF 或 WebP 图片。",
  OLD_REPLY: "原消息已不在最近记录中，请取消引用。",
  PAUSED: "互联发言已暂停。",
  INVITE_REQUIRED: "大厅邀请待确认。",
};
async function request(path, body, signal) {
  if (audition) return studio.request(room, path, body);
  if (preview && body) throw Error("本地预览只读，请在博客正式域名下发言。");
  const photo = body instanceof File;
  const headers = body && !photo ? { "Content-Type": "application/json" } : {};
  const token = preview ? undefined : account?.token;
  if (token) headers.Authorization = "Bearer " + token;
  const timeout = AbortSignal.timeout(32000);
  const res = await fetch(api + path, {
    method: body ? "POST" : "GET",
    credentials: preview ? "omit" : "include",
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers,
    redirect: "error",
    body: photo ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!preview && token !== account?.token) throw Error("登录身份已切换。");
  if (!res.ok) {
    if (data.error === "WALINE_EXPIRED" && token) {
      setWalineUser(null);
      toast(errors.WALINE_EXPIRED);
    }
    if (data.error === "SIGN_IN") me = null;
    throw Error(
      data.error === "M_LIMIT_EXCEEDED"
        ? `请等 ${data.wait || 5} 秒再试。`
        : errors[data.error] || "茶室暂时失联，请稍后重试。",
    );
  }
  return data;
}
function avatar(m) {
  const fallback = portrait(fingerprint(m.actor || m.sender) % 9, true);
  if (!m.avatar) return fallback;
  const img = el("img", "avatar");
  img.alt = "";
  img.loading = "lazy";
  img.src = media(m.avatar);
  img.onerror = () => img.replaceWith(fallback);
  return img;
}
function copyButton(label, value) {
  const btn = button(label, "pill", async () => {
    try {
      await navigator.clipboard.writeText(value);
      btn.textContent = "已复制 ✓";
    } catch {
      btn.textContent = "请手动复制";
    }
  });
  return btn;
}
function jump(m) {
  studio?.showChat();
  if (sheet.open) sheet.close();
  dialog.close();
  const target = messageNode(m.id);
  if (!target) {
    details(m);
    return;
  }
  // Center within the log only; scrollIntoView also moves the clipped page.
  const row = target.getBoundingClientRect();
  const log = historyBox.getBoundingClientRect();
  if (comic && (row.top < log.top || row.bottom > log.bottom)) {
    const origin = comic.anchor();
    const back = $("backToReply");
    if (origin) {
      back.hidden = false;
      back.onclick = () => {
        back.hidden = true;
        if (!comic.restore(origin)) toast("刚才的位置已不在最近记录中");
      };
    }
  }
  historyBox.scrollTop += row.top - log.top + (row.height - log.height) / 2;
  target.classList.add("flash");
  setTimeout(() => target.classList.remove("flash"), 900);
}
function image(uri, description, cls) {
  const img = el("img", cls);
  img.alt = description;
  img.loading = "lazy";
  img.src = media(uri);
  const view = button("", "picture", () => {
    const large = el("img", "view");
    large.src = img.src;
    large.alt = description;
    openDialog(description.slice(0, 28) || "查看图片", large);
  });
  view.append(img);
  view.title = description;
  img.onerror = () => {
    view.textContent = description.slice(0, 36) + " · 重新加载";
    view.onclick = () => {
      img.src = media(uri);
      view.replaceChildren(img);
      view.onclick = () => openDialog("查看图片", img.cloneNode());
    };
  };
  return view;
}
function appendText(node, text) {
  for (const part of text.split(/(https?:\/\/[^\s<>"「」]+)/g)) {
    if (/^https?:\/\//.test(part)) {
      const link = el("a", "", part);
      link.href = part;
      link.target = "_blank";
      link.rel = "noreferrer noopener ugc";
      node.append(link);
    } else node.append(part);
  }
}
function bodyOf(m) {
  if (studio && m.song) return studio.ticket(m);
  const node = el("div", m.media && m.sticker ? "sent-sticker" : "bubble");
  if (m.media) {
    const picture = image(
      m.media,
      m.body || "图片",
      m.sticker ? "decal" : "photo",
    );
    if (m.width > 0 && m.height > 0)
      picture.firstChild.style.aspectRatio = `${m.width}/${m.height}`;
    node.append(picture);
    if (
      !m.sticker &&
      m.body &&
      !/^(图片|image|.*\.(png|jpe?g|gif|webp))$/i.test(m.body)
    )
      node.append(el("span", "caption", m.body));
  } else
    for (const part of m.parts || [{ text: m.body }]) {
      if (part.image)
        node.append(
          image(part.image, part.text, part.small ? "emote" : "photo"),
        );
      else if (part.mention) {
        const user = member(part.mention) || {
          sender: part.mention,
          name: part.text.replace(/^@/, ""),
        };
        node.append(button("@" + nick(user), "mention", () => profile(user)));
      } else appendText(node, part.text);
    }
  return node;
}
function toggleSaved(m) {
  if (state.saved.includes(m.id))
    state.saved = state.saved.filter((id) => id !== m.id);
  else state.saved = [m.id, ...state.saved].slice(0, 100);
  save();
  comic?.saved(state.saved);
  $("keep" + m.id)?.setAttribute(
    "aria-pressed",
    String(state.saved.includes(m.id)),
  );
  showPhone();
}
const activityLabels = {
  redacted: "撤回了一条消息", removed: "的消息被移除了",
  join: "加入了房间", leave: "离开了房间", kick: "被移出了房间",
  ban: "被封禁了", unban: "已解除封禁", avatar: "更新了头像",
  rename: "更新了昵称", name: "修改了房间名称", topic: "更新了房间话题",
  pin: "置顶了消息", unpin: "取消了置顶", pins: "更新了置顶消息",
};
function activityRow(m) {
  const row = el("div", "activity");
  row.id = "msg" + m.id;
  row.dataset.kind = m.kind;
  row.title = `${m.sender} · ${clock(m.time)}`;
  const name = el("bdi", "", nick(m));
  row.append(avatar(m));
  if (m.previous)
    row.append(el("bdi", "", m.previous.split(" · ")[0]), "改名为", name);
  else row.append(name, activityLabels[m.kind]);
  return row;
}
function receiptRow(readers) {
  const label = readers.map(nick).join("、") + " 已读至此";
  const btn = button("", "receipts", () => {
    const list = el("div");
    list.id = "results";
    for (const reader of readers) {
      const row = memberRow(reader, () => profile(reader));
      if (reader.ts) row.append(el("time", "", `${day(reader.ts)} ${clock(reader.ts)}`));
      list.append(row);
    }
    openDialog(`${readers.length} 人已读至此`, list);
  });
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.append(...readers.slice(0, 4).map(avatar));
  btn.append(el("small", "", readers.length > 4 ? `${readers.length} 人已读` : "已读"));
  return btn;
}
function entry(m, target, readers) {
  const mine = m.sender === me?.user;
  const article = el(
    "article",
    "entry a" +
      (fingerprint(m.sender) % 4) +
      (mine ? " me" : "") +
      (m.mentions?.includes(me?.user) ? " tagged" : ""),
  );
  article.id = "msg" + m.id;
  const avatarBtn = button("", "portrait", () => profile(m));
  avatarBtn.setAttribute("aria-label", nick(m) + " 的名片");
  avatarBtn.append(avatar(m));
  const stack = el("div", "stack"),
    meta = el("div", "meta");
  const label = button(nick(m), "nick", () => profile(m));
  label.title = m.sender;
  const time = el("time", "", clock(m.time) + (m.edited ? " · 已编辑" : ""));
  time.dateTime = new Date(m.time).toISOString();
  const badge = el("span", "badge", site(m));
  badge.title = domain(m);
  const star = button("", "keep", () => toggleSaved(m));
  star.innerHTML = icon("bookmark");
  star.id = "keep" + m.id;
  star.setAttribute("aria-label", "收藏");
  star.setAttribute("aria-pressed", String(state.saved.includes(m.id)));
  const reply = button("", "quick-reply", () => replyTo(m));
  reply.innerHTML = icon("reply") + "<span>回复</span>";
  reply.title = "回复 " + nick(m);
  reply.setAttribute("aria-label", reply.title);
  const more = button("•••", "more", () => details(m));
  more.setAttribute("aria-label", "消息操作");
  meta.append(label, badge, time, star, reply, more);
  stack.append(meta);
  if (m.reply) {
    const excerpt = target?.kind ? "原消息已撤回或移除" : summary(target);
    stack.append(
      button(
        "↪ " + (target ? nick(target) + " · " : "") + excerpt,
        "excerpt",
        () => (target ? jump(target) : toast("原消息已不在最近记录里。")),
      ),
    );
  }
  stack.append(bodyOf(m));
  if (readers?.length) stack.append(receiptRow(readers));
  article.append(avatarBtn, stack);
  return article;
}
let comic;
function messageNode(id) {
  return comic ? comic.find(id) : $("msg" + id);
}
function render(follow) {
  if (comic) {
    comic.render({events, activity, reads, room, account: me?.user, saved: state.saved, follow});
    return;
  }
  const first = [...historyBox.children].find(
    (n) =>
      n.id &&
      n.getBoundingClientRect().bottom > historyBox.getBoundingClientRect().top,
  );
  const y = first?.getBoundingClientRect().top;
  let prev;
  const nodes = [];
  const timeline = events.slice();
  for (const a of activity.toReversed()) {
    if (Object.hasOwn(activityLabels, a.kind)) timeline.splice(a.index, 0, a);
  }
  const byId = new Map([...pins, ...timeline].map((m) => [m.id, m]));
  const readers = new Map();
  for (const { event, user, ts } of reads) {
    const p = member(user);
    if (!p || user === me?.user || user === byId.get(event)?.sender) continue;
    if (!readers.has(event)) readers.set(event, []);
    readers.get(event).push({ ...p, ts });
  }
  for (const m of timeline) {
    if (!prev || day(prev.time) !== day(m.time))
      nodes.push(el("div", "date", day(m.time)));
    prev = m;
    const target = byId.get(m.reply);
    const seen = readers.get(m.id);
    const stamp = JSON.stringify([m, me?.user, target?.kind, target?.body, target?.name, seen]);
    let row = $("msg" + m.id);
    if (row?.stamp !== stamp) {
      row = m.kind ? activityRow(m) : entry(m, target, seen);
      row.stamp = stamp;
    }
    nodes.push(row);
  }
  if (!nodes.length) nodes.push(el("p", "quiet", "还没人发言，来打个招呼吧！"));
  historyBox.replaceChildren(...nodes);
  if (follow) bottom();
  else if (first && $(first.id))
    historyBox.scrollTop += $(first.id).getBoundingClientRect().top - y;
}
historyBox.onscroll = () => {
  scheduleRead();
  if (atEnd()) unread = 0;
  $("latest").hidden = atEnd();
  $("latest").textContent = unread ? `${unread} 条新消息 ↓` : "回到底部 ↓";
};
$("latest").onclick = () => {
  if ($("backToReply")) $("backToReply").hidden = true;
  bottom();
};
historyBox.addEventListener(
  "load",
  () => {
    if ($("latest").hidden) bottom();
  },
  true,
);
function hit(m) {
  const btn = button("", "hit", () => jump(m));
  btn.append(
    el("b", "", nick(m) + " · " + clock(m.time)),
    el("div", "", summary(m)),
  );
  return btn;
}
function showDiscussion(id, rows) {
  const list = el("div", "discussion");
  list.id = "results";
  list.dataset.origin = id;
  const names = new Map(rows.map(m => [m.id, m.name]));
  for (const m of rows) {
    const item = el("div", "exchange");
    if (m.id === id) item.setAttribute("aria-current", "true");
    const locate = button("", "excerpt-link", () => jump(m.original));
    const to = names.get(m.reply);
    locate.title = "回到聊天记录";
    locate.append(
      el("b", "", m.name + (to ? " → " + to : "")),
      el("small", "", day(m.time) + " " + clock(m.time) + (m.edited ? " · 已编辑" : "")),
      el("span", "", (m.sticker ? "[贴纸] " : m.media ? "[图片] " : "") + m.body),
    );
    item.append(locate, button("回复", "reply-link", () => replyTo(m.original)));
    list.append(item);
  }
  const sky = button("在夜空中查看 ✧", "pill", () => {
    dialog.close();
    comic.openSky(id);
  });
  openDialog("这段对话 · " + rows.length, el("small", "", "仅显示最近记录中的关联消息，点正文定位原文。"), list, sky);
  const current = list.querySelector("[aria-current]");
  if (current) list.scrollTop += current.getBoundingClientRect().top - list.getBoundingClientRect().top - 28;
}
function refreshDiscussion() {
  const list = content.querySelector(".discussion");
  if (!dialog.open || !list) return;
  const id = list.dataset.origin;
  const rows = comic.discussion(id);
  if (!rows.length) {
    dialog.close();
    toast("原消息已撤回或移出最近记录");
    return;
  }
  const top = list.scrollTop;
  showDiscussion(id, rows);
  $("results").scrollTop = top;
}
function profile(m) {
  const current = member(m.sender),
    p = m.actor ? m : current || m;
  const head = el("div", "row card");
  head.append(
    avatar(p),
    el("strong", "", nick(p)),
    el(
      "small",
      "",
      p.actor ? "转发身份" : current?.online ? "● 在线" : "未显示在线",
    ),
  );
  const recent = events
    .filter((e) => e.sender === m.sender && m.actor === e.actor)
    .reverse();
  const results = el("div");
  results.id = "results";
  results.append(...recent.map(hit));
  const options = el("div", "row");
  options.append(copyButton("复制 Matrix ID", p.sender));
  if (current && !m.actor && p.sender !== "@archive:matrix.0dm.cn")
    options.prepend(button("@ 提及", "primary", () => mention(p)));
  openDialog(
    "茶友名片",
    head,
    el("div", "address", site(p) + "\n" + p.sender),
    options,
    el("b", "", `最近发言 · ${recent.length}`),
    results,
  );
}
function memberRow(p, action) {
  const row = button("", "contact", action);
  row.append(avatar(p), el("b", "", nick(p)), el("small", "", domain(p)));
  row.title = p.sender;
  if (p.online) row.classList.add("online");
  return row;
}
function search(membersOnly = false, onlineOnly = false) {
  const field = el("input");
  field.type = "search";
  field.placeholder = membersOnly
    ? "搜索昵称、站点或 Matrix ID"
    : "搜索发言、昵称或站点";
  field.setAttribute("aria-label", field.placeholder);
  const results = el("div");
  results.id = "results";
  const options = el("div", "row");
  const refresh = () => {
    const term = field.value.trim().toLowerCase();
    const list = (
      membersOnly
        ? onlineOnly
          ? online()
          : [...people].sort((a, b) => Number(b.online) - Number(a.online))
        : [...events].reverse()
    ).filter((m) =>
      [m.name, m.sender, m.body].join(" ").toLowerCase().includes(term),
    );
    results.replaceChildren(
      ...list.map((m) =>
        membersOnly ? memberRow(m, () => profile(m)) : hit(m),
      ),
    );
    if (!list.length) results.append(el("p", "quiet", "没有找到匹配项"));
  };
  if (membersOnly) {
    for (const only of [true, false]) {
      const toggle = button(
        only ? `在线 ${online().length}` : `全部 ${people.length}`,
        "pill",
        () => {
          onlineOnly = only;
          for (const b of options.children)
            b.setAttribute("aria-pressed", String(b === toggle));
          refresh();
        },
      );
      toggle.setAttribute("aria-pressed", String(only === onlineOnly));
      options.append(toggle);
    }
  } else
    options.append(el("small", "", `当前房间的最近 ${events.length} 条发言`));
  field.oninput = refresh;
  refresh();
  openDialog(membersOnly ? "茶友通讯录" : "查找消息", field, options, results);
  field.focus();
}
$("search").onclick = () => search();
$("members").onclick = () => search(true, true);
$("notice").onclick = () => {
  const list = el("div");
  list.id = "results";
  list.append(...pins.map(hit));
  openDialog(
    "茶会公告板",
    el("p", "", topic || "欢迎来到放学后茶会！"),
    el("b", "", `房间置顶 · ${pins.length}`),
    list,
    el(
      "small",
      "",
      canPin
        ? "在消息操作中管理置顶。"
        : "由房间管理员置顶。点消息旁的星星，可以收进自己的翻盖机。",
    ),
  );
};
function replyTo(m) {
  if (busy) return;
  if (dialog.open) dialog.close();
  picker(false);
  draft().quote = lookup(m.id);
  if (!draft().quote) return toast(errors.OLD_REPLY);
  composeBar();
  input.focus({ preventScroll: true });
}
function details(m) {
  const actions = el("div", "options");
  const reply = button("回复", "primary", () => replyTo(m));
  const saveBtn = button(
    state.saved.includes(m.id) ? "取消收藏" : "☆ 收藏",
    "pill",
    () => {
      toggleSaved(m);
      dialog.close();
    },
  );
  actions.append(
    reply,
    saveBtn,
    copyButton("复制文字", m.body),
    button("消息源码", "pill", async () => {
      const key = room;
      try {
        const source = await request(
          `/source?room=${room}&event=${encodeURIComponent(m.id)}`,
        );
        if (key === room && dialog.open)
          openDialog(
            "Matrix 事件",
            el("pre", "source", JSON.stringify(source, null, 2)),
            copyButton("复制 JSON", JSON.stringify(source)),
          );
      } catch {
        openDialog("消息源码", el("p", "", "事件已不在最近记录中。"));
      }
    }),
  );
  if (comic?.discussion(m.id).length > 1)
    actions.prepend(button("看这段对话", "pill", () => showDiscussion(m.id, comic.discussion(m.id))));
  if (canPin)
    actions.append(
      button(
        pins.some((e) => e.id === m.id) ? "取消置顶" : "房间置顶",
        "pill",
        () =>
          mutate("pin", {
            event: m.id,
            enabled: !pins.some((e) => e.id === m.id),
          }),
      ),
    );
  if (me?.user === m.sender)
    actions.append(
      button("撤回", "pill danger", () =>
        openDialog(
          "确认撤回？",
          el("p", "", summary(m)),
          button("确认撤回", "primary", () =>
            mutate("redact", { event: m.id }),
          ),
        ),
      ),
    );
  openDialog(
    "消息详情",
    memberRow(m, () => profile(m)),
    bodyOf(m),
    actions,
  );
}
let tab = "remote",
  page = 0;
const tabs = ["local", "remote", "saved"];
function showPhone() {
  if (studio) {
    studio.update({ room, user: me?.user, canMail, people, events, topic, pins, saved: state.saved.map(lookup).filter(Boolean) });
    return;
  }
  const local = online().filter((p) => p.local),
    remote = online().filter((p) => !p.local);
  const saved = state.saved.map(lookup).filter(Boolean);
  const rows = { local, remote, saved }[tab];
  const pages = Math.max(1, Math.ceil(rows.length / 4));
  page = Math.min(page, pages - 1);
  $("phoneTitle").textContent =
    { local: "本站在线", remote: "友站在线", saved: "本房收藏" }[tab] +
    ` · ${rows.length}`;
  for (const t of tabs) $(t).setAttribute("aria-pressed", String(t === tab));
  $("previous").disabled = $("next").disabled = pages === 1;
  for (const [key, d] of [
    ["previous", -1],
    ["next", 1],
  ])
    $(key).onclick = () => {
      page = (page + d + pages) % pages;
      showPhone();
    };
  $("contacts").replaceChildren(
    ...rows
      .slice(page * 4, page * 4 + 4)
      .map((m) =>
        tab === "saved"
          ? button(nick(m) + " · " + summary(m), "mini-hit", () => jump(m))
          : memberRow(m, () => profile(m)),
      ),
  );
  if (!rows.length) {
    const empty = el("div", "rest");
    empty.append(
      portrait(tab === "saved" ? 8 : 5),
      el(
        "small",
        "",
        tab === "saved"
          ? "点星星，收藏最近的发言"
          : ready
            ? "暂时没有人显示在线"
            : "正在接收信号…",
      ),
    );
    $("contacts").append(empty);
  }
  $("phoneAction").textContent =
    tab === "saved" ? "打开收藏夹" : `全部茶友 · ${people.length}`;
  $("phoneAction").onclick = () =>
    tab === "saved"
      ? openDialog(
          "本房收藏",
          el(
            "small",
            "",
            "只在此设备保留消息编号，显示最近记录中仍可用的收藏。",
          ),
          ...saved.map(hit),
        )
      : search(true);
}
for (const t of tabs)
  $(t).onclick = () => {
    tab = t;
    page = 0;
    showPhone();
  };
$("openPhone").onclick = () => {
  $("mobileDock").append($("handset"));
  sheet.showModal();
};
$("foldPhone").onclick = () => sheet.close();
sheet.onclose = () => $("dock").append($("handset"));
function updateClock() {
  $("phoneClock").textContent = clock(Date.now());
}
updateClock();
setInterval(updateClock, 15000);
const phrases = [
  "好耶！",
  "收到～",
  "+1",
  "等我下",
  "哈哈哈",
  "诶？",
  "晚安",
  "谢谢啦",
  "(˶•̀ᴗ•́˶)",
];
function toDraft(text) {
  dialog.close();
  insert(text);
}
function inbox() {
  if (!me) return settings();
  const hits = events.filter(
    (m) =>
      m.sender !== me.user &&
      (m.mentions?.includes(me.user) || lookup(m.reply)?.sender === me.user),
  );
  const list = el("div");
  list.id = "results";
  list.append(...hits.reverse().map(hit));
  openDialog(
    "提到我的 · " + hits.length,
    el(
      "small",
      "",
      hits.length
        ? "最近收到的提及和回复，点一下回到原文。"
        : "最近还没有人提到你或回复你。",
    ),
    list,
  );
}
function album() {
  const grid = el("div", "album");
  for (const m of [...events].reverse()) {
    if (!m.media) continue;
    const item = button("", "", () => jump(m));
    const img = el("img");
    img.alt = m.sticker ? "贴纸" : "图片";
    img.loading = "lazy";
    img.src = media(m.media);
    item.append(img, el("small", "", nick(m) + " · " + clock(m.time)));
    grid.append(item);
  }
  openDialog(
    "茶会相册",
    el(
      "small",
      "",
      grid.childElementCount
        ? "最近的照片和贴纸，点一下回到原消息。"
        : "最近还没有图片或贴纸。",
    ),
    grid,
  );
}
function dailyCard() {
  const day = new Date().toDateString();
  const cards = [
    [
      "加推吉",
      "今天宜安利一部舍不得看完的番。",
      "最近有什么好看的番？求安利！",
    ],
    [
      "甜点吉",
      "今天的最后一块蛋糕，给你留着。",
      "放学啦！有人一起去买甜点吗？",
    ],
    [
      "同好吉",
      "藏在书包里的爱好，今天可以拿出来晒晒。",
      "大家最近都在沉迷什么呀？",
    ],
    ["通关吉", "卡了三天的关，今天再试一次吧。", "今晚有人一起打游戏吗？"],
    [
      "小憩吉",
      "耳机戴好，让喜欢的歌陪你走回家。",
      "来交换一首今天循环的歌吧！",
    ],
    [
      "来信吉",
      "今天的一声招呼，也许会多一个茶友。",
      "我来茶室报到啦，大家好呀！",
    ],
    [
      "商谈吉",
      "橘色发夹落在书桌上。今晚，留一点时间听朋友说说话。",
      "有人想来一场人生商谈吗？",
    ],
    [
      "夜行吉",
      "在末班车的窗户上，发现了一枚黑猫爪印。",
      "还没睡的各位，今天过得怎么样？",
    ],
  ];
  const i = fingerprint(day + (me?.user || "")) % cards.length;
  const [title, note, phrase] = cards[i];
  return { i, title, note, phrase };
}
function fortune() {
  const { i, title, note, phrase } = dailyCard();
  const card = el("div", "fortune");
  card.append(portrait(i), el("strong", "", title), el("p", "", note));
  openDialog(
    "今日放学签",
    card,
    el("small", "", "话题 · " + phrase),
    button("写进草稿", "primary", () => toDraft(phrase)),
  );
}
const shortcuts = [
  ["提到我", "at", inbox],
  ["相册", "image", album],
  ["置顶", "megaphone", () => $("notice").click()],
  ["搜索", "search", () => search()],
  ["抽签", "heart", fortune],
  [
    "贴纸",
    "smile",
    () => {
      mode = "sticker";
      drawPicker();
      picker(true);
    },
  ],
  [
    "短语",
    "chat",
    () => {
      const list = el("div", "options");
      list.append(
        ...phrases.map((text) => button(text, "pill", () => toDraft(text))),
      );
      openDialog(
        "快捷短语",
        el("small", "", "点一下写进草稿，发送前还可以修改。"),
        list,
      );
    },
  ],
  ["铃声", "volume", () => $("sound").click()],
  ["最新", "down", bottom],
];
shortcuts.forEach(([label, glyph, action], i) => {
  const keycap = button("", "", () => {
    if (sheet.open) sheet.close();
    action();
  });
  if (glyph === "volume") keycap.id = "bellKey";
  keycap.innerHTML = icon(glyph);
  const number = el("b", "", String(i + 1));
  number.setAttribute("aria-hidden", "true");
  keycap.prepend(number);
  keycap.append(el("span", "", label));
  keycap.title = label + " · Alt + " + (i + 1);
  keycap.setAttribute("aria-keyshortcuts", "Alt+" + (i + 1));
  $("quick").append(keycap);
});
document.addEventListener("keydown", (e) => {
  if (
    e.isComposing ||
    e.repeat ||
    dialog.open ||
    !e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    !/^Digit[1-9]$/.test(e.code)
  )
    return;
  e.preventDefault();
  $("quick").children[Number(e.code.slice(-1)) - 1].click();
});
function resize() {
  input.style.height = "auto";
  input.style.height = Math.min(105, input.scrollHeight) + "px";
}
function insert(text, start = input.selectionStart, end = input.selectionEnd) {
  if (busy) return;
  if (input.value.length + text.length - (end - start) > 800) {
    toast("草稿太长了。");
    return;
  }
  studio?.showChat();
  input.setRangeText(text, start, end, "end");
  draft().text = input.value;
  picker(false);
  input.focus();
  resize();
}
let matches = [],
  selected = 0;
if ($("article-draft")) {
  $("article-draft").onclick = () => {
    const article = document.querySelector("#tea-blog .post:not([hidden])");
    if (!article || busy) return;
    if (draft().photo || draft().sticker) {
      toast("先处理已选的图片或贴纸，再加入文章链接");
      return;
    }
    const text = "《" + article.title + "》 " + article.href;
    if (input.value.includes(article.href)) {
      input.focus();
      return;
    }
    insert((input.value ? "\n" : "") + text + "\n", input.value.length, input.value.length);
  };
}
function mention(p) {
  if (!p) return;
  dialog.close();
  if (sheet.open) sheet.close();
  const prefix =
    input.value.slice(0, input.selectionStart).match(/@[^\s@]*$/u)?.[0] || "";
  let label = "@" + nick(p);
  if (people.some((m) => m.sender !== p.sender && nick(p) === nick(m)))
    label = p.sender;
  draft().mentions.set(label, p.sender);
  insert(label + " ", input.selectionStart - prefix.length);
  $("suggestions").hidden = true;
}
function suggestions() {
  const typed = input.value
    .slice(0, input.selectionStart)
    .match(/(?:^|\s)@([^\s@]*)$/u);
  const popup = $("suggestions");
  popup.hidden = true;
  selected = 0;
  if (!typed) return;
  matches = [...people]
    .filter(
      (p) =>
        p.sender !== me?.user &&
        [p.sender, p.name]
          .join(" ")
          .toLowerCase()
          .includes(typed[1].toLowerCase()),
    )
    .sort((a, b) => Number(b.online) - Number(a.online))
    .slice(0, 8);
  if (!matches.length) return;
  popup.replaceChildren(...matches.map((m) => memberRow(m, () => mention(m))));
  popup.firstChild.classList.add("highlight");
  popup.hidden = false;
}
$("at").onclick = () => {
  insert(
    input.selectionStart && !/\s/.test(input.value[input.selectionStart - 1])
      ? " @"
      : "@",
  );
  suggestions();
};
input.oninput = () => {
  draft().text = input.value;
  updateTyping();
  resize();
  suggestions();
};
input.onkeydown = (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  const popup = $("suggestions");
  if (!popup.hidden) {
    if (e.key === "Escape") {
      popup.hidden = true;
      return;
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      popup.children[selected].classList.remove("highlight");
      selected =
        (selected + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
        matches.length;
      popup.children[selected].classList.add("highlight");
      popup.children[selected].scrollIntoView({ block: "nearest" });
      return;
    }
    if (["Enter", "Tab"].includes(e.key)) {
      e.preventDefault();
      mention(matches[selected]);
      return;
    }
  }
  if (
    e.key === "Enter" &&
    !e.shiftKey &&
    !matchMedia("(pointer:coarse)").matches
  ) {
    e.preventDefault();
    send();
  }
};
function picker(open) {
  $("picker").hidden = !open;
  $("stickers").setAttribute("aria-expanded", String(open));
  $("suggestions").hidden = true;
}
let mode = "sticker";
function drawPicker() {
  const panel = $("picker"),
    modes = el("div", "modes");
  for (const [id, title] of [
    ["sticker", "贴纸"],
    ["inline", "行内表情"],
    ["emoji", "颜文字"],
  ]) {
    const b = button(title, "", () => {
      mode = id;
      drawPicker();
    });
    b.setAttribute("aria-pressed", String(mode === id));
    modes.append(b);
  }
  panel.replaceChildren(modes);
  if (mode === "emoji") {
    for (const face of [
      "🍊",
      "💕",
      "☕",
      "(๑•̀ㅂ•́)و",
      "(｡•́︿•̀｡)",
      ">_<",
      "🥹",
      "🤣",
      "👍",
    ])
      panel.append(button(face, "emoji", () => insert(face)));
  } else
    for (const item of pack) {
      const btn = button("", "", () => {
        if (mode === "inline") {
          insert(markup(item));
          return;
        }
        clearMedia();
        draft().sticker = item;
        picker(false);
        composeBar();
      });
      const img = el("img");
      img.src = item.src;
      img.alt = btn.title = item.name;
      btn.append(img);
      panel.append(btn);
    }
}
$("stickers").onclick = () => {
  drawPicker();
  picker($("picker").hidden);
};
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest("#picker,#stickers,#suggestions,#at,#message"))
    picker(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") picker(false);
});
function clearMedia() {
  const d = draft();
  if (d.photo) URL.revokeObjectURL(d.src);
  d.photo = d.sticker = d.src = null;
}
function attach(file) {
  if (!file || busy) return;
  if (
    !/^image\/(jpeg|png|webp|gif)$/.test(file.type) ||
    file.size > 6 * 1024 * 1024
  )
    return toast(errors.BAD_IMAGE);
  clearMedia();
  draft().photo = file;
  draft().src = URL.createObjectURL(file);
  picker(false);
  composeBar();
}
$("upload").onclick = () => $("file").click();
$("file").onchange = () => {
  attach($("file").files[0]);
  $("file").value = "";
};
input.onpaste = (e) => {
  const file = e.clipboardData?.files[0];
  if (file) {
    e.preventDefault();
    attach(file);
  }
};
function composeBar() {
  const d = draft(),
    previewBox = $("preview");
  $("quote").hidden = !d.quote;
  if (d.quote)
    $("quote").replaceChildren(
      el("span", "", `↪ ${nick(d.quote)} · ${summary(d.quote)}`),
      button("×", "remove", () => {
        d.quote = null;
        composeBar();
      }),
    );
  previewBox.hidden = !d.photo && !d.sticker;
  if (!previewBox.hidden) {
    const img = el("img");
    img.src = d.src || d.sticker.src;
    img.alt = d.sticker?.name || "图片";
    previewBox.replaceChildren(
      img,
      el("small", "", `发送${d.sticker ? "贴纸" : "图片"}\n文字保留在草稿里`),
      button("×", "remove", () => {
        clearMedia();
        composeBar();
      }),
    );
  }
  $("identity").textContent =
    (me?.name || account?.display_name || "登录 / 访客昵称") +
    " · " +
    (room === "lobby" ? "跨站公开" : "本站公开");
  $("send").disabled = busy || !ready;
  input.readOnly = busy;
  $("send").title = me ? "发送 (Enter)" : "登录或取昵称后发言";
  paintAccount();
  for (const btn of document.querySelectorAll("#rooms button,#composer button"))
    btn.disabled = busy || (btn.id === "send" && !ready);
}
let loggingIn = false,
  accountView;
function paintAccount() {
  const btn = $("account");
  const name = me?.name || account?.display_name;
  const title = name
    ? `${account ? "Waline" : "访客"} · ${name}`
    : "使用 Waline 登录";
  const view = JSON.stringify([title, me?.user, me?.avatar, account?.avatar]);
  if (accountView !== view) {
    accountView = view;
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.replaceChildren();
    if (!me?.avatar && /^https:\/\//i.test(account?.avatar)) {
      const img = el("img", "avatar");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => img.replaceWith(portrait(0, true));
      img.src = account.avatar;
      btn.append(img);
    } else if (me) btn.append(avatar({ ...me, sender: me.user }));
    else btn.innerHTML = icon("user");
    btn.append(el("span", "", name || "登录"));
  }
  btn.disabled = busy || loggingIn;
}
async function login() {
  if (busy || loggingIn) return;
  loggingIn = true;
  dialog.close();
  paintAccount();
  try {
    await loginWaline();
  } catch (error) {
    toast(error.message || "登录失败，请稍后重试。");
  } finally {
    loggingIn = false;
    paintAccount();
  }
}
function clearDrafts() {
  for (const key in drafts) {
    if (drafts[key].src) URL.revokeObjectURL(drafts[key].src);
    drafts[key] = emptyDraft();
  }
  input.value = "";
  resize();
}
function accountChanged(next) {
  stopTyping();
  reads = [];
  if (account && next?.objectId !== account.objectId) clearDrafts();
  account = next;
  pause();
  dialog.close();
  me = null;
  canMail = false;
  showPhone();
  canPin = false;
  revision = "";
  lastBeat = 0;
  composeBar();
  if (ready) render(atEnd());
  if (account && !preview && !busy) mutate("waline", {});
  else load();
}
function logoutWaline() {
  if (!preview) request("/logout", {}).catch(() => {});
  setWalineUser(null);
  toast("已退出茶室和博客评论");
}
// Sharing is opt-in on this browser, independently for each identity and room.
const signalKey = (kind) => `${key}:${me?.user}:${room}:${kind}`;
function sharing(kind) {
  try {
    return !!me && localStorage.getItem(signalKey(kind)) === "1";
  } catch {
    return false;
  }
}
function sharingOptions() {
  const box = el("div", "sharing");
  box.append(el("small", "", `${rooms[room]} · 向房间成员公开`));
  for (const [kind, text] of [["read", "已读位置"], ["typing", "正在输入"]]) {
    const label = el("label", "", text);
    const check = el("input");
    check.type = "checkbox";
    check.checked = sharing(kind);
    check.onchange = () => {
      try {
        localStorage.setItem(signalKey(kind), check.checked ? "1" : "0");
      } catch {
        check.checked = sharing(kind);
        toast("浏览器无法保存设置");
      }
      if (kind === "typing" && !check.checked) stopTyping();
    };
    label.prepend(check);
    box.append(label);
  }
  return box;
}
let readTimer, typingTimer, typingAt = 0;
const sentReads = new Map();
function chatVisible() {
  return !tucked && !preview && canSignal && ready && me && !document.hidden && document.hasFocus() &&
    !document.querySelector('#blog-toggle[aria-expanded="true"], #tea-blog details[open]') &&
    !dialog.open && !sheet.open && !$("liveNight")?.open && !historyBox.closest("[inert]") &&
    $("picker").hidden && $("suggestions").hidden;
}
function scheduleRead() {
  clearTimeout(readTimer);
  if (!chatVisible() || !sharing("read")) return;
  const last = events.at(-1);
  const id = signalKey("read");
  if (!last || sentReads.get(id) === last.id) return;
  readTimer = setTimeout(async () => {
    if (!chatVisible() || id !== signalKey("read") || !sharing("read") ||
        last.id !== events.at(-1)?.id || !atEnd()) return;
    const row = messageNode(last.id)?.getBoundingClientRect();
    const box = historyBox.getBoundingClientRect();
    if (!row || row.bottom > box.bottom + 1 || row.bottom <= box.top) return;
    try {
      await request("/signal?room=" + room, { event: last.id, user: me.user });
      sentReads.set(id, last.id);
    } catch { /* A later poll retries transient failures. */ }
  }, 900);
}
function stopTyping() {
  clearTimeout(typingTimer);
  if (!typingAt) return;
  typingAt = 0;
  if (me) request("/signal?room=" + room, { typing: false, user: me.user }).catch(() => {});
}
function updateTyping() {
  if (!input.value.trim() || !chatVisible() || !sharing("typing")) return stopTyping();
  if (Date.now() - typingAt > 7000) {
    typingAt = Date.now();
    request("/signal?room=" + room, { typing: true, user: me.user }).catch(() => {});
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 4500);
}
input.addEventListener("blur", stopTyping);
window.addEventListener("blur", stopTyping);
window.addEventListener("focus", scheduleRead);
dialog.addEventListener("close", scheduleRead);
$("liveNight")?.addEventListener("close", scheduleRead);
function settings() {
  if (busy) return;
  if (audition) return openDialog("本地试听", sharingOptions(), el("small", "", "不会连接正式茶室"));
  const note = el(
    "p",
    "",
    room === "lobby"
      ? "这里的发言会同步到 Matrix 互联大厅和友站。"
      : "这里的消息仅发送到本站的公开房间。",
  );
  if (account) {
    const person = me && { ...me, sender: me.user };
    openDialog(
      "我的茶会通行证",
      person
        ? memberRow(person, () => profile(person))
        : el("strong", "", account.display_name),
      el("small", "", "Waline · 与博客评论共用账号"),
      note,
      ...(me ? [sharingOptions()] : []),
      ...(person
        ? [el("small", "address", me.user), copyButton("复制 Matrix ID", me.user)]
        : [button("重新同步", "pill", () => accountChanged(account))]),
      button("退出茶室和博客评论", "pill danger", logoutWaline),
    );
    return;
  }
  const waline = button("使用 Waline 登录", "primary", login);
  if (me) {
    openDialog(
      "我的茶会通行证",
      note,
      sharingOptions(),
      memberRow({ name: me.name, sender: me.user }, () =>
        profile({ name: me.name, sender: me.user }),
      ),
      el("small", "address", me.user),
      copyButton("复制 Matrix ID", me.user),
      el("small", "", "切换到博客账号后，原访客身份无法恢复。"),
      waline,
      button("退出身份", "pill danger", () =>
        openDialog(
          "退出茶室？",
          el("p", "", "退出后这个访客身份无法恢复，已发出的消息仍会保留。"),
          button("确认退出", "primary", () => mutate("logout", {})),
        ),
      ),
    );
    return;
  }
  const field = el("input");
  field.placeholder = "昵称，最多 16 字";
  field.maxLength = 16;
  field.autocomplete = "nickname";
  field.setAttribute("aria-label", "昵称");
  const submit = button("领通行证", "primary", () => {
    if (field.value.trim()) mutate("session", { name: field.value.trim() });
  });
  field.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) submit.click();
  };
  openDialog(
    "茶会通行证",
    waline,
    el("small", "", "与博客评论同步登录、昵称和头像。"),
    el("b", "", "或以访客身份加入"),
    note,
    field,
    el(
      "small",
      "",
      preview
        ? "本地预览只读，请在博客正式域名下发言。"
        : "首次发言时加入房间。访客身份保存在这台设备上，有效期 30 天。",
    ),
    submit,
  );
}
$("identity").onclick = settings;
$("account").onclick = () => (account || me ? settings() : login());
function pause() {
  clearTimeout(timer);
  controller?.abort();
}
async function mutate(action, params) {
  if (busy) return;
  busy = true;
  pause();
  composeBar();
  picker(false);
  const d = draft();
  try {
    const payload = {
      txn: crypto.randomUUID(),
      publicLobby: room === "lobby",
      ...params,
    };
    if (action === "photo") {
      const query = new URLSearchParams({
        room,
        txn: payload.txn,
        publicLobby: String(payload.publicLobby),
      });
      if (payload.reply) query.set("reply", payload.reply);
      await request("/photo?" + query, d.photo);
    } else {
      const accountAction = ["logout", "session", "waline"].includes(action);
      const result = await request(
        "/" + action + (accountAction ? "" : "?room=" + room),
        accountAction ? params : payload,
      );
      if (action === "session" || action === "waline") {
        me = result;
        lastBeat = 0;
        if (action === "waline") toast("欢迎回来，" + me.name + "！");
      }
      if (action === "logout") {
        me = null;
        clearDrafts();
      }
    }
    if (action === "send" || action === "photo") {
      if (action === "send" && !params.sticker) {
        input.value = d.text = "";
        d.mentions.clear();
        resize();
      }
      clearMedia();
      d.quote = d.retry = null;
      bottom();
    }
    if (action === "redact" && d.quote?.id === params.event) d.quote = null;
    dialog.close();
    revision = "";
    if (!matchMedia("(pointer:coarse)").matches) input.focus();
  } catch (e) {
    const message =
      e instanceof TypeError ? "网络异常，请稍后重试。" : e.message;
    if (dialog.open) {
      $("formError")?.remove();
      const error = el("p", "danger", message);
      error.id = "formError";
      content.append(error);
    } else toast(message);
  } finally {
    busy = false;
    composeBar();
    load();
  }
}
function send() {
  if (busy || !ready) return;
  stopTyping();
  if (!me) {
    settings();
    return;
  }
  const d = draft();
  let body = d.photo || d.sticker ? "" : input.value.trim();
  if (!body && !d.sticker && !d.photo) return;
  const mentions = new Set();
  for (const [label, id] of [...d.mentions].sort(
    ([a], [b]) => b.length - a.length,
  )) {
    if (!body.includes(label)) continue;
    body = body.replaceAll(label, (value, offset, source) => {
      const next = source[offset + value.length];
      if (next && /[\p{L}\p{N}:_-]/u.test(next)) return value;
      mentions.add(id);
      return id;
    });
  }
  for (const p of people) if (body.includes(p.sender)) mentions.add(p.sender);
  const payload = {
    body,
    mentions: [...mentions],
    sticker: d.sticker?.id,
    reply: d.quote?.id,
  };
  const signature = JSON.stringify([payload, d.src]);
  if (d.retry?.signature !== signature)
    d.retry = { signature, txn: crypto.randomUUID() };
  mutate(d.photo ? "photo" : "send", { ...payload, txn: d.retry.txn });
}
$("composer").onsubmit = (e) => {
  e.preventDefault();
  send();
};
function nav() {
  $("rooms").replaceChildren(
    ...Object.entries(rooms).map(([key, title]) => {
      const btn = button(title, "", () => changeRoom(key));
      btn.insertAdjacentHTML(
        "afterbegin",
        icon(key === "lobby" ? "chat" : "heart"),
      );
      if (key === room) btn.setAttribute("aria-current", "page");
      return btn;
    }),
  );
}
function changeRoom(key) {
  if (key === room || busy) return;
  stopTyping();
  pause();
  room = key;
  canMail = false;
  ready = false;
  events = [];
  activity = [];
  reads = [];
  people = [];
  pins = [];
  topic = revision = "";
  canPin = false;
  unread = page = 0;
  tab = room === "local" ? "local" : "remote";
  input.value = draft().text;
  resize();
  picker(false);
  $("latest").hidden = true;
  connect();
}
function roster() {
  const list = online();
  $("faces").replaceChildren(...list.slice(0, 3).map(avatar));
  $("count").textContent = ready ? `${list.length} 人在线` : "连接中";
  $("topic").textContent = pins.length
    ? `置顶 ${pins.length} · ${summary(pins[0])}`
    : topic || "放学了，来聊聊今天的事吧！";
  showPhone();
}
let typingText = "";
async function load() {
  pause();
  if ((audition ? !studio : document.hidden) || busy) return;
  const active = (controller = new AbortController());
  let delay = 4000;
  try {
    const data = await request(
      `/events?room=${room}&since=${revision}`,
      undefined,
      active.signal,
    );
    if (active.signal.aborted) return;
    if (!data.unchanged) {
      const last = events.at(-1),
        follow = !ready || atEnd();
      const changed =
        JSON.stringify(events) !== JSON.stringify(data.events) ||
        JSON.stringify(activity) !== JSON.stringify(data.activity ?? []) ||
        JSON.stringify(reads) !== JSON.stringify(data.reads ?? []) ||
        JSON.stringify(pins) !== JSON.stringify(data.pins) ||
        me?.user !== data.me?.user ||
        !ready;
      ({ events, activity = [], reads = [], canSignal = false, canMail = false, people, pins, topic, me, revision, canPin } = data);
      const names = (data.typing ?? []).map(member).filter(Boolean).map(nick);
      typingText = names.length
        ? `${names.slice(0, 2).join("、")}${names.length > 2 ? "等" : ""}正在输入…` : "";
      if (draft().quote) {
        draft().quote = lookup(draft().quote.id);
        if (!draft().quote) toast(errors.OLD_REPLY);
      }
      if (last && events.at(-1)?.id !== last.id) {
        const i = events.findIndex((m) => m.id === last.id);
        if (i >= 0) {
          const incoming = events
            .slice(i + 1)
            .filter((m) => m.sender !== me?.user);
          if (incoming.length) play();
          if (!follow) unread += incoming.length;
        }
      }
      ready = true;
      if (changed) {
        render(follow);
        historyBox.onscroll();
      }
      roster();
      composeBar();
    }
    scheduleRead();
    $("sync").textContent = typingText || (audition
      ? "茶室 · 本地预览"
      : preview
        ? "本地只读预览"
        : room === "lobby"
          ? "● Matrix 互联中"
          : "● 已连接");
    if (me && !me.waline && !preview && Date.now() - lastBeat > 18000) {
      lastBeat = Date.now();
      request("/heartbeat?room=" + room, {}).catch(() => {
        lastBeat = 0;
      });
    }
  } catch (e) {
    if (active.signal.aborted) return;
    delay = 12000;
    $("sync").textContent = "连接中断 · 正在重试";
    if (!ready)
      historyBox.replaceChildren(button("暂时连不上，点此重试", "quiet", load));
  } finally {
    if (!audition && !active.signal.aborted) timer = setTimeout(load, delay);
  }
}
function connect() {
  if ($("backToReply")) $("backToReply").hidden = true;
  typingText = "";
  nav();
  roster();
  composeBar();
  $("sync").textContent = "连接中";
  comic?.clear();
  historyBox.replaceChildren(el("p", "quiet", `正在接入${rooms[room]}…`));
  load();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopTyping();
    pause();
  } else load();
});
window.addEventListener("online", load);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) load();
});
window.addEventListener("pagehide", pause);
function fit() {
  const follow = atEnd();
  if (window.visualViewport?.scale === 1)
    document.documentElement.style.setProperty(
      "--height",
      visualViewport.height + "px",
    );
  resize();
  if (follow) bottom();
}
window.visualViewport?.addEventListener("resize", fit);
window.addEventListener("resize", () => {
  if (window.innerWidth > 900) sheet.close();
});
updateSound();
if (!audition) {
  followWalineHost();
  watchWaline(accountChanged);
}
  Promise.all([
    import("./radio-preview/index.js"),
    $("nightSky") ? import("./live.js").catch(() => null) : null,
  ]).then(([{ createStudio }, live]) => {
    if (live) comic = live.createComic({
      historyBox, nick, site, media, avatar, profile, details, replyTo, jump,
      toggleSaved, bodyOf, receiptRow, member, activityLabels, toast, load, showDiscussion, refreshDiscussion,
    });
    else if ($("nightSky")) $("nightSky").hidden = $("readingMode").hidden = true;
    studio = createStudio({
      toast,
      chat: {
        rooms, nick, site, clock, jump, replyTo, mention, changeRoom, insert, dailyCard, media,
        request, settings, audition, pocket, readonly: preview && !audition,
        refresh: () => { revision = ""; load().then(bottom); },
        sound: state.sound, toggleSound: () => $("sound").click(),
      },
    });
    if ($("livePhone")) {
      const togglePhone = (open) => {
        if (!open) studio.showChat();
        document.querySelector("main").classList.toggle("with-phone", open);
        $("livePhone").setAttribute("aria-pressed", String(open));
        if (!open && window.innerWidth <= 900) $("livePhone").focus({ preventScroll: true });
        if ($("latest").hidden) requestAnimationFrame(bottom);
      };
      $("livePhone").onclick = () => { togglePhone(true); studio.openPhone(); };
      $("foldStudio").onclick = () => togglePhone(false);
      $("liveRadio").onclick = () => { togglePhone(true); studio.openRadio(); };
      studio.onReveal = () => togglePhone(true);
      if (pocket) {
        document.body.classList.add("pocket-tea");
        $("tea-blog").hidden = true;
        $("foldStudio").textContent = "去聊天";
        $("foldStudio").setAttribute("aria-label","去聊天");
        $("livePhone").click();
        window.addEventListener("message", (event) => {
          if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== "tea:visibility") return;
          tucked = !event.data.open;
          if (tucked) stopTyping();
          else { fit(); scheduleRead(); }
        });
        window.parent.postMessage({ type: "tea:ready" }, location.origin);
      }
    }
    if (!audition) resumeWaline().catch((e) => toast(e.message));
    connect();
    fit();
    document.documentElement.classList.remove("tea-boot");
  }).catch((error) => {
    document.documentElement.classList.remove("tea-boot");
    toast("翻盖机加载失败，请刷新重试");
    console.error(error);
    if (!audition) connect();
  });
