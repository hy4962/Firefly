import { mount } from "svelte";
import { compose, fragments } from "../../tea-server/content.mjs";
import { pack } from "../../tea-server/pack.mjs";
import Phone from "./Phone.svelte";
import { tracks } from "./music.js";
import { mixtape } from "../../tea-server/catalog.mjs";
import "./radio.css";
import "./phone.css";
import "./standby.css";

const guests = [
  ["桐乃", "放学后茶会", "kirino"],
  ["黑猫", "夜间部", "kuroneko"],
  ["纱织", "宅友社", "saori"],
  ["小夏", "海风小站", "natsu"],
  ["阿雨", "听雨茶室", "ame"],
  ["我", "放学后茶会", "me"],
].map(([name, site, id], i) => ({
  sender: `@${id}:matrix.${id}.example`,
  name: `${name} · ${site}`,
  actor: undefined,
  online: true,
  local: i === 0 || i === 5,
  avatar: ["/assets/images/kirino.webp", "/gallery/desktop-wallpaper/kuroneko-summer.webp",
    "/images/home-stickers/kirino-glasses.webp", "/gallery/desktop-wallpaper/shana-1.webp",
    "/gallery/desktop-wallpaper/9.webp", "/assets/images/avatar.avif"][i],
}));
const me = { user: guests[5].sender, name: "我", avatar: guests[5].avatar };

export function createStudio({ toast, chat }) {
  const message = (who, body, ago = 0, extra = {}) => ({
    ...guests[who], body, id: crypto.randomUUID(), time: Date.now() - ago * 60000, ...extra,
  });
  const song = (who, track, note, ago) =>
    message(who, `点了《${track.title}》${note ? " · " + note : ""}`, ago, { song: track, note });
  const logs = {
    lobby: [
      message(2, pack[0].name, 9, { media: pack[0].src, sticker: true }),
      message(1, "广播室的钥匙在我这。", 8),
      message(0, "", 7, { kind: "join" }),
      message(0, "借我一下！有首歌想放给大家听。", 6),
      song(0, tracks[0], "送给今天也努力了一整天的你。", 5),
      message(1, "", 4, { kind: "redacted" }),
      message(5, "刚好赶上！我还在回家的电车上。", 3),
      message(1, "下一首我点了，先别摘耳机。", 1, { mentions: [me.user] }),
    ],
    local: [message(0, "今晚的歌单还缺一首收尾曲，你来选？", 2)],
  };
  const phone = mount(Phone, {
    target: document.querySelector(".poster"),
    props: {
      toast, chat,
    },
  });
  const demos = new Map();
  const mailbox = { owner: me.user, enabled: true, recipients: [guests[0].sender],
    letters: [{ ...message(0, "替你留了靠窗的位置。到站之前，一起听完这首歌吧。", 2),
      subject: "还赶得上末班车", read: false, track: 2 }] };
  return {
    update: phone.update,
    showChat: phone.showChat,
    openPhone: phone.openPhone,
    openRadio: phone.openRadio,
    setSound: phone.setSound,
    async request(key, path, body) {
      const events = logs[key];
      if (path.startsWith("/letters?")) {
        if (body?.action === "accept") mailbox.enabled = body.enabled;
        if (body?.action === "delete") mailbox.letters = mailbox.letters.filter(m => m.id !== body.id);
        if (body?.action === "read") {
          const letter = mailbox.letters.find(m => m.id === body.id);
          if (letter) letter.read = true;
        }
        if (body?.action === "send" && !mailbox.recipients.includes(body.to)) throw Error("收件人不可用");
        return structuredClone(mailbox);
      }
      if (path.startsWith("/lyrics?")) return { lines: [] };
      if (path.startsWith("/radio?") || path.startsWith("/listen?") || path.startsWith("/book?")) {
        if (!demos.has(key)) demos.set(key, { current: { ...tracks[0], by: "桐乃" },
          queue: [], history: [], likes: [], plays: [], started: Date.now(), votes: 0, needed: 1, listeners: 0 });
        const s = demos.get(key);
        if (path.startsWith("/book?")) {
          const total = s.plays.length;
          return structuredClone({ likes: s.likes, total, mine: total,
            people: total ? [{ by: "我", count: total, last: s.plays[0].title }] : [],
            songs: [...new Map(s.plays.map(t => [t.id, { ...t, count: s.plays.filter(p => p.id === t.id).length }])).values()] });
        }
        const track = [...tracks, ...mixtape].find(t => t.id === body?.id);
        if (body?.action === "like" || body?.action === "unlike") {
          s.likes = s.likes.filter(t => t.id !== body.id);
          if (body.action === "like") s.likes.unshift(track);
        }
        if (path.startsWith("/listen?")) s.listeners = Number(body.enabled);
        if (body?.action === "add" || body?.action === "share") {
          if (body.action === "add") s.queue.push({ ...track, by: "我", user: me.user, entry: body.txn });
          events.push(song(5, track, body.note, 0));
        }
        if (body?.action === "remove") s.queue = s.queue.filter(t => t.entry !== body.entry);
        if (body?.action === "vote" || Date.now() >= s.started + s.current.seconds * 1000) {
          s.history = [s.current, ...s.history.filter(t => t.id !== s.current.id)];
          s.current = s.queue.shift() ?? { ...tracks[(tracks.findIndex(t => t.id === s.current.id) + 1) % tracks.length], by: "茶会轮播" };
          if (s.current.user) s.plays.unshift(s.current);
          s.started = Date.now();
        }
        return structuredClone({ ...s, favorite: s.likes.some(t => t.id === s.current.id), now: Date.now() });
      }
      if (path.startsWith("/events?")) {
        const messages = [], activity = [];
        for (const m of events) {
          if (m.kind) activity.push({ ...m, index: messages.length });
          else messages.push(m);
        }
        return {
          events: messages, activity, people: key === "lobby" ? guests : guests.filter(p => p.local),
          reads: key === "lobby" ? [0, 2, 3].map((i) => ({
            user: guests[i].sender, event: messages.at(-1).id, ts: messages.at(-1).time + 5000,
          })) : [],
          topic: key === "lobby" ? "今日话题：哪首歌一响，你就想起放学路上？" : "今晚一起选一首晚安曲吧。",
          me, canMail: true, pins: events.filter(m => m.song).slice(0, 1), revision: String(events.length), canPin: false,
        };
      }
      if (path.startsWith("/send?")) {
        const sticker = pack.find(s => s.id === body.sticker);
        const parts = fragments(await compose(
          body.body, body.mentions || [], item => `mxc://preview/${item.id}`,
          id => "@" + chat.nick(guests.find(p => p.sender === id)),
        ));
        for (const part of parts || []) {
          if (part.image) part.image = pack.find(s => part.image === `mxc://preview/${s.id}`)?.src;
        }
        const text = parts?.map(p => p.text).join("") ?? body.body;
        events.push(message(5, sticker?.name || text, 0, {
          reply: body.reply, media: sticker?.src, sticker: !!sticker, mentions: body.mentions, parts,
        }));
        return {};
      }
      if (path.startsWith("/photo?")) {
        const reply = new URLSearchParams(path.split("?")[1]).get("reply");
        events.push(message(5, body.name, 0, { reply, media: URL.createObjectURL(body) }));
        return {};
      }
      if (path.startsWith("/redact?")) {
        const removed = events.find(m => m.id === body.event);
        if (removed?.media?.startsWith("blob:")) URL.revokeObjectURL(removed.media);
        if (removed) events[events.indexOf(removed)] = {
          ...guests[5], id: removed.id, time: removed.time, kind: "redacted",
        };
        return {};
      }
      throw Error("本地试听中，这项操作暂未接入。");
    },
    ticket({ song, note }) {
      const button = document.createElement("button");
      button.className = "fm-ticket";
      button.innerHTML = `<img alt=""><span><small>茶会点歌券</small><b></b><span></span></span>
        <i aria-hidden="true"><svg viewBox="0 0 64 64"><use href="#star"/></svg></i>`;
      button.querySelector("img").src = song.cover;
      button.querySelector("b").textContent = song.title;
      button.querySelector("span span").textContent = song.artist;
      if (note) {
        const text = document.createElement("em");
        text.textContent = note;
        button.append(text);
      }
      button.title = "在点歌台查看《" + song.title + "》";
      button.onclick = () => {
        document.getElementById("dialog").close();
        this.onReveal?.();
        phone.reveal(song);
      };
      return button;
    },
  };
}
