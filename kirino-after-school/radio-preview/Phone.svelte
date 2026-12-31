<script>
  import { onMount, tick } from "svelte";
  import {
    ArrowLeft, BatteryFull, Bell, CassetteTape, Check, ChevronDown, ChevronLeft,
    ChevronRight, ChevronUp, ContactRound, Heart, House, Images, Mail, Megaphone,
    MessageCircleMore, Music2, RotateCcw, Search, Settings, Signal, Sparkles, Star,
    VolumeX, X, Cat, Paperclip,
  } from "lucide-svelte";
  import Radio from "./Radio.svelte";
  import Standby from "./Standby.svelte";
  import LetterPad from "./LetterPad.svelte";
  import { tracks } from "./music.js";
  import train from "./train.webp?url";

  export let toast, chat;
  $: user = data.user;
  const apps = [
    ["chat", "茶室", MessageCircleMore, "#84edb8"],
    ["radio", "点歌台", CassetteTape, "#ff8cab"],
    ["people", "通讯录", ContactRound, "#ffcd58"],
    ["inbox", "收件箱", Mail, "#92beff"],
    ["album", "相册", Images, "#c5a1ff"],
    ["saved", "收藏夹", Star, "#ffb16e"],
    ["board", "公告板", Megaphone, "#78e0e4"],
    ["fortune", "放学签", Heart, "#ff97c8"],
    ["settings", "设置", Settings, "#b5c7de"],
  ];
  let wallpapers = [
    ["海边电车", train],
    ["橘色日落", "/gallery/desktop-wallpaper/sunset-1.webp"],
    ["夏日", "/gallery/desktop-wallpaper/kuroneko-summer.webp"],
  ];
  const mobile = matchMedia("(max-width: 900px)");
  const main = document.querySelector("main");
  const desk = main.querySelector(".desk");
  const poster = main.querySelector(".poster");
  let grid, widget, radio, panel, backKey, returnKey, handset;
  let data = { room: "lobby", events: [], people: [], pins: [], saved: [] };
  let active = "", last = "radio", selected = -1, mobileChat = mobile.matches && !!document.getElementById("livePhone");
  let query = "", contact, filter = 0, sound = chat.sound, now = new Date();
  let wallpaper = 0, seen = new Set(), card, reduced = false, still = false, picker;
  let folded = false, menu = false, letterId = "", inboxKey = "", charm = 0;
  let station = { title: "连接点歌台…", listeners: 0 }, cover, homeKey;
  let mailbox, mailError = false, serial = 0, pending = false, draft, removing = false;
  const charms = ["原装", "黑猫", "橘色发夹", "星星"];
  try {
    const photo = localStorage.getItem("tea.wallPhoto");
    if (photo && /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(photo))
      wallpapers.push(["我的照片", photo]);
    still = localStorage.getItem("tea.still") === "true";
    wallpaper = Number(localStorage.getItem("tea.wallpaper")) || 0;
    if (!wallpapers[wallpaper]) wallpaper = 0;
    reduced = localStorage.getItem("tea.reduce") === "true";
    charm = Number(localStorage.getItem("tea.charm")) || 0;
    if (!charms[charm]) charm = 0;
  } catch {}

  $: app = apps.find(([key]) => key === (active || last));
  $: messages = [...data.events].reverse();
  $: own = new Set(data.events.filter(m => m.sender === user).map(m => m.id));
  $: replies = user ? messages.filter(m => m.sender !== user && (m.mentions?.includes(user) || own.has(m.reply))) : [];
  $: inbox = [...replies,...(mailbox?.letters ?? []).map(m => ({...m, private:true}))].sort((a,b)=>b.time-a.time);
  $: recipients = data.people.filter(p => mailbox?.recipients.includes(p.sender));
  $: unread = inbox.filter(m => m.private ? !m.read : !seen.has(m.id));
  $: badge = unread.length;
  $: letter = inbox.find(m => m.id === letterId);
  $: idle = !active && !menu;
  $: okTitle = active === "inbox" && letter
    ? (letter.private ? (tracks[letter.track] ? "查看赠歌" : "返回") : "看原文")
    : active ? "回到待机" : idle ? "菜单" : "打开应用";
  $: notify(badge, station.listening);
  $: photos = messages.filter(m => m.media);
  $: matches = messages.filter(m => `${m.name} ${m.body}`.toLowerCase().includes(query.trim().toLowerCase()));
  $: contacts = data.people.filter(p => (!filter || (filter === 1 ? p.local : !p.local))
    && `${p.name} ${p.sender}`.toLowerCase().includes(query.trim().toLowerCase()));
  $: list = contact ? messages.filter(m => m.sender === contact.sender)
    : app[0] === "saved" ? data.saved : app[0] === "inbox" ? inbox
    : app[0] === "board" ? data.pins : matches;
  $: main.classList.toggle("tea-chat", mobileChat);
  $: poster.inert = mobileChat;
  $: desk.inert = mobile.matches && !mobileChat;
  $: main.classList.toggle("tea-quiet", reduced);

  export function update(next) {
    const reload = next.room !== data.room || next.user !== data.user || next.canMail !== data.canMail;
    if (next.room !== data.room || next.user !== data.user) {
      resetPage();
      inboxKey = "tea.read." + next.room + "." + next.user;
      seen = new Set();
      if (!chat.audition) {
        try { seen = new Set(JSON.parse(localStorage.getItem(inboxKey) || "[]")); } catch {}
      }
    }
    data = next;
    if (reload) {
      serial++;
      mailbox = draft = undefined;
      pending = mailError = false;
      if (data.canMail) loadMail();
    }
  }
  async function loadMail() {
    if (!data.canMail || pending) return;
    const ticket = ++serial;
    try {
      const result = await chat.request("/letters?room=" + data.room);
      if (ticket !== serial || result.owner !== data.user) return;
      mailbox = result;
      mailError = false;
    } catch {
      if (ticket === serial) {
        mailbox = undefined;
        mailError = true;
      }
    }
  }
  async function post(action) {
    if (!data.canMail || pending) return false;
    const ticket = ++serial;
    pending = true;
    try {
      await chat.request("/letters?room=" + data.room, { ...action, owner:data.user });
      if (ticket !== serial) return false;
      if (action.action === "send") toast(chat.audition ? "模拟寄出成功，未实际投递" : "已寄到对方的站内信箱");
      return true;
    } catch (error) {
      if (ticket === serial) toast(error.message);
      return false;
    } finally {
      if (ticket === serial) {
        pending = false;
        loadMail();
      }
    }
  }
  function writeLetter(to = "", subject = "") {
    launch("inbox");
    draft = { to, subject:subject.slice(0,36), text:"", track:null, txn:crypto.randomUUID() };
  }
  function cancelLetter(txn) {
    if (txn && draft?.txn !== txn) return;
    draft = undefined;
    if (panel) panel.scrollTop = 0;
  }
  function confirmLetter() {
    if (letter.private) {
      const song = tracks[letter.track];
      if (song) reveal(song);
      else back();
    } else locate(letter);
  }
  function notify(count, listening) {
    const toggle = document.getElementById("livePhone");
    if (toggle) {
      toggle.classList.toggle("has-mail", count > 0);
      toggle.setAttribute("aria-label", count ? "翻盖机，" + count + " 封新信" : "翻盖机");
    }
    if (chat.pocket) {
      window.parent.postMessage({ type: "tea:status", count, listening }, location.origin);
    }
  }
  function read(m) {
    letterId = m.id;
    removing = false;
    if (panel) panel.scrollTop = 0;
    if (m.private) {
      if (!m.read) post({ action:"read", id:m.id });
      return;
    }
    seen = new Set([...seen, m.id].slice(-300));
    if (!chat.audition) {
      try { localStorage.setItem(inboxKey, JSON.stringify([...seen])); } catch {}
    }
  }
  function openMail() {
    launch("inbox");
    if (unread.length) read(unread[0]);
  }
  function locate(m, reply = false) {
    chat.jump(m);
    if (reply) tick().then(() => chat.replyTo(m));
  }
  function fold() {
    handset.classList.remove("booting");
    folded = true;
    tick().then(() => cover.focus({ preventScroll: true }));
  }
  function unfold() {
    folded = false;
    if (badge) openMail();
    else home();
  }
  export function setSound(value) { sound = value; }
  export function showChat() {
    if (mobile.matches) {
      mobileChat = true;
      const toggle = document.getElementById("livePhone");
      if (toggle) {
        main.classList.remove("with-phone");
        toggle.setAttribute("aria-pressed", "false");
      }
    }
  }
  export function openPhone() {
    if (folded) unfold();
    else home();
  }
  export function openRadio() { launch("radio"); }
  export function reveal(track) {
    launch("radio");
    radio.reveal(track);
  }
  function resetPage() {
    draft = undefined;
    removing = false;
    letterId = "";
    contact = null;
    filter = 0;
    query = "";
    if (panel) panel.scrollTop = 0;
  }
  function openRoom(key) {
    chat.changeRoom(key);
    showChat();
    if (!mobile.matches) document.getElementById("message").focus();
  }
  async function launch(id) {
    folded = false;
    mobileChat = false;
    selected = apps.findIndex(([key]) => key === id);
    if (mobile.matches && id === "chat") {
      showChat();
      return;
    }
    resetPage();
    if (id === "fortune") card = chat.dailyCard();
    last = active = id;
    await tick();
    backKey?.focus({ preventScroll: true });
  }
  function home() {
    folded = menu = false;
    active = "";
    selected = -1;
    mobileChat = false;
    resetPage();
    tick().then(() => homeKey?.focus({ preventScroll: true }));
  }
  function openMenu() {
    active = "";
    menu = true;
    selected = Math.max(0, selected);
    tick().then(() => grid.children[selected]?.focus({ preventScroll: true }));
  }
  function ok() {
    if (active === "inbox" && letter) confirmLetter();
    else if (active) home();
    else if (idle) openMenu();
    else launch(apps[Math.max(0, selected)][0]);
  }
  function back() {
    if (mobileChat) {
      mobileChat = false;
      tick().then(() => (active ? backKey : grid.children[Math.max(0, selected)]).focus({ preventScroll: true }));
    } else if (folded) unfold();
    else if (active && contact) contact = null;
    else if (draft) cancelLetter();
    else if (active === "inbox" && letter) letterId = "";
    else if (active && menu) openMenu();
    else if (active || menu) home();
    else fold();
  }
  function direction(step) {
    if (folded) return;
    if (idle) return openMenu();
    if (active) {
      const view = active === "radio" ? handset.querySelector(".fm-results") : panel;
      view?.scrollBy({ top: Math.sign(step) * view.clientHeight * 0.7, behavior: reduced ? "instant" : "smooth" });
    } else {
      selected = selected < 0 ? 0 : (selected + step + apps.length) % apps.length;
      grid.children[selected].focus({ preventScroll: true });
    }
  }
  function keydown(e) {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
        document.querySelector("dialog[open]") || e.target.closest("input,textarea,select,[contenteditable]")) return;
    const close = document.getElementById("foldStudio");
    if (close && mobileChat) return;
    if (close && main.classList.contains("with-phone") && e.key === "Escape" && idle) {
      close.click();
      return;
    }
    if (e.key === "Escape" && (active || menu || mobileChat)) {
      back();
      return;
    }
    if (mobileChat || active || desk.contains(e.target)) return;
    const step = { ArrowUp: -3, ArrowRight: 1, ArrowDown: 3, ArrowLeft: -1 }[e.key];
    if (step) {
      e.preventDefault();
      direction(step);
    }
  }
  function savePrefs() {
    try {
      localStorage.setItem("tea.still", still);
      localStorage.setItem("tea.wallpaper", wallpaper);
      localStorage.setItem("tea.reduce", reduced);
      localStorage.setItem("tea.charm", charm);
    } catch { toast("偏好仅在本页生效"); }
  }
  function choosePhoto() {
    const file = picker.files[0];
    picker.value = "";
    if (!file) return;
    if (!["image/jpeg","image/webp","image/png"].includes(file.type) || file.size > 2 * 1024 * 1024)
      return toast("请选择 2 MB 内的 JPG、PNG 或 WebP 照片");
    const reader = new FileReader();
    reader.onerror = () => toast("无法读取这张照片");
    reader.onload = async () => {
      const photo = new Image();
      photo.src = reader.result;
      try { await photo.decode(); } catch { return toast("无法打开这张照片"); }
      try { localStorage.setItem("tea.wallPhoto", reader.result); }
      catch { return toast("浏览器空间不足，试试更小的图片"); }
      wallpapers[3] = ["我的照片", reader.result];
      wallpaper = 3;
      still = true;
      savePrefs();
    };
    reader.readAsDataURL(file);
  }
  function forgetPhoto() {
    try { localStorage.removeItem("tea.wallPhoto"); } catch { return toast("无法清除本地照片"); }
    if (wallpaper === 3) { wallpaper = 0; still = false; }
    wallpapers = wallpapers.slice(0,3);
    savePrefs();
  }
  function replay() {
    home();
    handset.classList.remove("booting");
    requestAnimationFrame(() => requestAnimationFrame(() => handset.classList.add("booting")));
  }
  onMount(() => {
    document.querySelector(".topbar").prepend(returnKey);
    const timer = setInterval(() => now = new Date(), 10000);
    const mailTimer = setInterval(() => { if (!document.hidden) loadMail(); }, 15000);
    function resize() {
      mobileChat = mobile.matches && !!document.getElementById("livePhone") && !main.classList.contains("with-phone");
      desk.inert = mobile.matches && !mobileChat;
    }
    mobile.addEventListener("change", resize);
    return () => {
      clearInterval(timer);
      clearInterval(mailTimer);
      serial++;
      mobile.removeEventListener("change", resize);
      returnKey.remove();
      main.classList.remove("tea-chat", "tea-quiet");
      desk.inert = poster.inert = false;
    };
  });
</script>

<svelte:window on:keydown={keydown}/>
<button class="tea-return" bind:this={returnKey} on:click={back} title="返回翻盖机" aria-label="返回翻盖机"><ChevronLeft size={24}/></button>
<section class="keitai booting" class:folded class:mailing={badge>0} bind:this={handset} aria-label="茶室翻盖机"
  on:animationend={e => {
    if (e.target === handset && ["lift","slide-side"].includes(e.animationName))
      handset.classList.remove("booting");
  }}>
  <div class="fold">
    <button class="shell cover" bind:this={cover} inert={!folded} on:click={unfold} aria-label={badge ? "翻开读信" : "翻开手机"}>
      <span class="lens"><i></i></span>
      <span class="cover-clock">
        <time>{chat.clock(now)}</time>
        {#if badge}<span><Mail size={17}/> {badge} 封新信</span>
        {:else if station.listening}<span>♫　{station.title}</span>
        {:else}<span>✦　放学后茶会　✦</span>{/if}
      </span>
      <span class="stamp"><Sparkles size={16}/> {badge ? "翻开读信" : "翻开手机"}</span>
    </button>
    <div class="shell face" inert={folded}>
      <div class="receiver" aria-hidden="true"><i></i><b></b><i></i></div>
      <div class="glass" style:--wallpaper={'url("' + wallpapers[wallpaper][1] + '")'} style:background-size={wallpaper===3?"cover":null}>
        <div class="os-status">
          <Signal size={18} strokeWidth={3}/><strong>OREIMO</strong>
          {#if !idle}<time>{chat.clock(now)}</time>{/if}
          {#if sound}<Bell size={15} fill="currentColor"/>{:else}<VolumeX size={16}/>{/if}
          <BatteryFull size={22} strokeWidth={2.4}/>
        </div>
        <div class="screen">
          {#if idle}
            <Standby {now} clock={chat.clock} {badge} {station} {still} paused={folded || mobileChat}
              menu={openMenu} close={fold} mail={openMail} play={() => radio.listen()} radio={openRadio}/>
          {/if}
          <div class="launcher" class:behind={!!active || !menu} class:dormant={!menu} inert={!!active || !menu}>
            <div class="widget" bind:this={widget}></div>
            <div class="app-grid" bind:this={grid}>
              {#each apps as [id, name, glyph, color], i}
                <button class:chosen={i === selected} style:--delay={i * 35 + "ms"}
                  on:click={() => launch(id)} title={name} aria-label={name}>
                  <span class="app-icon" style:--tile={color}>
                    <svelte:component this={glyph} strokeWidth={2.2}/>
                    {#if id === "inbox" && badge}<b>{badge}</b>{/if}
                  </span>
                  <span class="app-name">{name}</span>
                </button>
              {/each}
            </div>
          </div>
          <div class="os-window" class:opened={!!active} inert={!active}
            style:--tile={app[3]} style:transform-origin={`${18 + selected % 3 * 32}% ${25 + Math.floor(selected / 3) * 26}%`}>
            <div class="os-title">
              <button bind:this={backKey} on:click={back} title="返回" aria-label="返回"><ChevronLeft size={22}/></button>
              <strong><svelte:component this={app[2]} size={18}/>{contact ? "茶友名片" : app[1]}</strong>
              <button on:click={home} title="关闭应用" aria-label="关闭应用"><X size={19}/></button>
            </div>
            <div class="radio-app" hidden={app[0] !== "radio"}>
              <Radio bind:this={radio} bind:station visible={active === "radio"} {widget} {toast} {chat} {user} room={data.room} {showChat} openRadio={() => launch("radio")}/>
            </div>
            {#if app[0] !== "radio"}
              {#key contact || app[0]}
                <div class="os-page" bind:this={panel}>
                  {#if app[0] === "settings"}
                    {#if mailbox}
                      <label class="preference">接收本站茶友的站内信<input type="checkbox" checked={mailbox.enabled} disabled={pending}
                        on:change={e => { e.currentTarget.checked = mailbox.enabled; post({action:"accept",enabled:!mailbox.enabled}); }}/></label>
                    {/if}
                    <label class="preference">消息提示音<input type="checkbox" checked={sound} on:change={chat.toggleSound}/></label>
                    <label class="preference">减少动态效果<input type="checkbox" bind:checked={reduced} on:change={() => tick().then(savePrefs)}/></label>
                    <h3>手机挂件</h3>
                    <div class="charm-options">
                      {#each charms as name, i}
                        <button aria-pressed={charm === i} on:click={() => { charm = i; savePrefs(); }}>{name}</button>
                      {/each}
                    </div>
                    <label class="preference">待机时显示海边电车<input type="checkbox" checked={!still}
                      on:change={e => { still = !e.currentTarget.checked; savePrefs(); }}/></label>
                    <h3>{still ? "待机和菜单壁纸" : "菜单壁纸"}</h3>
                    <div class="walls">
                      {#each wallpapers as [name, src], i}
                        <button aria-pressed={wallpaper === i} on:click={() => { wallpaper = i; savePrefs(); }}>
                          <img {src} alt=""/>{name}{#if wallpaper === i}<Check size={17}/>{/if}
                        </button>
                      {/each}
                    </div>
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden bind:this={picker} on:change={choosePhoto}/>
                    <div class="charm-options">
                      <button on:click={() => picker.click()}>选本地照片</button>
                      {#if wallpapers[3]}<button on:click={forgetPhoto}>移除照片</button>{/if}
                    </div>
                    <p class="quiet">2 MB 以内，仅保存在此浏览器</p>
                    <button class="os-action" disabled={reduced} on:click={replay}><RotateCcw size={16}/>重播开盖动画</button>
                  {:else if app[0] === "fortune" && card}
                    <div class="os-fortune">
                      <div class="sprite" style:--x={card.i % 3 * 50 + "%"} style:--y={Math.floor(card.i / 3) * 50 + "%"}></div>
                      <strong>{card.title}</strong>
                      <p>{card.note}</p>
                      <q>{card.phrase}</q>
                      <button class="os-action" on:click={() => chat.insert(card.phrase)}>写进草稿</button>
                    </div>
                  {:else if app[0] === "inbox" && draft}
                    <LetterPad {draft} {recipients} nick={chat.nick} {post} cancel={cancelLetter} {pending} audition={chat.audition}/>
                  {:else if app[0] === "inbox" && letter}
                    <article class="stationery">
                      <small><Mail size={15}/> {letter.private ? "人生商谈 · 站内信" : chat.rooms[data.room]+" · 公开消息"}</small>
                      {#if letter.private}<strong>{letter.subject}</strong>{/if}
                      <strong>{chat.nick(letter)}　{chat.clock(letter.time)}</strong>
                      {#if letter.private}<small>{letter.sender}</small>{/if}
                      <p>{letter.body || (letter.media ? "[图片]" : "")}</p>
                      {#if letter.media}<img src={chat.media(letter.media)} alt="来信图片"/>{/if}
                      {#if letter.private}
                        {#if tracks[letter.track]}
                          <button class="gift" on:click={confirmLetter}><Music2 size={16}/>赠歌 · {tracks[letter.track].title}</button>
                        {/if}
                        <div>
                          {#if removing}
                            <button on:click={() => removing = false}>取消</button>
                            <button disabled={pending} on:click={async () => { if (await post({action:"delete",id:letter.id})) letterId = ""; }}>确认删除</button>
                          {:else}
                            <button on:click={() => removing = true}>删除</button>
                            {#if mailbox.recipients.includes(letter.sender)}
                              <button on:click={() => writeLetter(letter.sender,"回复："+letter.subject)}>写回信</button>
                            {/if}
                          {/if}
                        </div>
                      {:else}
                      <div>
                        <button on:click={() => locate(letter)}>看原文</button>
                        <button on:click={() => locate(letter,true)}>公开回复</button>
                      </div>
                      {/if}
                    </article>
                  {:else if app[0] === "album"}
                    <div class="photos">
                      {#each photos as m}
                        <button on:click={() => chat.jump(m)}><img src={chat.media(m.media)} alt={m.body}/>{chat.nick(m)}</button>
                      {/each}
                    </div>
                    {#if !photos.length}<p class="quiet">这个房间还没有照片或贴纸</p>{/if}
                  {:else}
                    {#if app[0] === "chat" || app[0] === "people" && !contact}
                      {#if app[0] === "chat"}
                        <div class="os-tabs">
                          {#each Object.entries(chat.rooms) as [id, name]}
                            <button aria-pressed={data.room === id} on:click={() => openRoom(id)}>{name}</button>
                          {/each}
                        </div>
                      {:else}
                        <div class="os-tabs">
                          {#each ["全部", "本站", "友站"] as label, i}
                            <button aria-pressed={filter === i} on:click={() => filter = i}>{label}</button>
                          {/each}
                        </div>
                      {/if}
                      <label class="os-search"><Search size={17}/><input type="search" bind:value={query}
                        placeholder={app[0] === "chat" ? "搜索消息" : "搜索昵称或站点"}/></label>
                    {/if}
                    {#if app[0] === "people" && !contact}
                      {#each contacts as p}
                        <button class="os-row" on:click={() => contact = p}>
                          <img src={p.avatar ? chat.media(p.avatar) : "/assets/images/avatar.avif"} alt=""/><span><b>{chat.nick(p)}</b>{chat.site(p)}</span><ChevronRight size={17}/>
                        </button>
                      {:else}<p class="quiet">没有找到茶友</p>{/each}
                    {:else}
                      {#if contact}
                        <div class="os-row">
                          <img src={contact.avatar ? chat.media(contact.avatar) : "/assets/images/avatar.avif"} alt=""/><span><b>{chat.nick(contact)}</b>{chat.site(contact)}</span>
                          <button class="os-action" on:click={() => chat.mention(contact)}>@ 提及</button>
                        </div>
                        {#if mailbox?.recipients.includes(contact.sender)}
                          <button class="os-action" on:click={() => writeLetter(contact.sender)}><Mail size={16}/>写信或赠歌</button>
                        {/if}
                        <h3>最近发言</h3>
                      {:else if app[0] === "board"}
                        <h3>{data.topic}</h3><p>房间置顶</p>
                      {:else if app[0] === "inbox"}
                        {#if mailbox}
                          <div class="mail-actions">
                            <button on:click={() => writeLetter()}>写信 / 赠歌</button>
                            <button disabled={pending} on:click={() => post({action:"accept",enabled:!mailbox.enabled})}>
                              {mailbox.enabled ? "停止收信" : "开启收信"}
                            </button>
                          </div>
                          <small>{mailbox.enabled ? "本站茶友可给你写信" : "目前不接收新站内信"} · 最多保留 60 封</small>
                        {:else if mailError}
                          <button class="os-action" on:click={loadMail}>站内信加载失败，重试</button>
                        {:else if !data.canMail}
                          <small>登录本站账号并开启收信，可接收人生商谈和赠歌。</small>
                        {/if}
                        <h3>来信与公开回复</h3>
                      {/if}
                      {#each list as m}
                        <button class="os-row" class:new-letter={app[0] === "inbox" && unread.includes(m)}
                          on:click={() => app[0] === "inbox" ? read(m) : chat.jump(m)}>
                          <span><b>{m.private ? "站内信 · " : ""}{chat.nick(m)} · {chat.clock(m.time)}</b>{m.private ? m.subject : (m.sticker ? "[贴纸] " : "") + m.body}</span>
                          <ChevronRight size={17}/>
                        </button>
                      {:else}
                        <p class="quiet">{app[0] === "saved" ? "本房间还没有收藏的消息" : "暂无消息"}</p>
                      {/each}
                    {/if}
                  {/if}
                </div>
              {/key}
            {/if}
          </div>
        </div>
      </div>
      <div class="engraved" aria-hidden="true">KIRINO <Star size={13} fill="currentColor"/> 04</div>
    </div>
  </div>
  <div class="pivot" aria-hidden="true"><i></i><b></b><i></i></div>
  <div class="shell keyboard" inert={folded}>
    <div class="softkeys">
      <button title={idle ? "合上手机" : "返回"} aria-label={idle ? "合上手机" : "返回上一级"} on:click={back}>
        {#if idle}<ChevronDown/>{:else}<ArrowLeft/>{/if}
      </button>
      <button class="call" title="进入茶室" aria-label="进入茶室" on:click={() => openRoom(data.room)}><MessageCircleMore fill="white"/></button>
    </div>
    <div class="pad">
      {#each [[ChevronUp, -3, "上"], [ChevronRight, 1, "右"], [ChevronDown, 3, "下"], [ChevronLeft, -1, "左"]] as [glyph, step, name]}
        <button aria-label={name} title={name} on:click={() => direction(step)}><svelte:component this={glyph} strokeWidth={3.5}/></button>
      {/each}
      <button class="ok" title={okTitle} on:click={ok}>OK</button>
    </div>
    <div class="softkeys">
      <button bind:this={homeKey} title="主屏幕" aria-label="主屏幕" on:click={home}><House/></button>
      <button class="tune" title="点歌台" aria-label="音乐快捷键" on:click={() => active === "radio" ? home() : launch("radio")}><Music2 fill="white"/></button>
    </div>
    <i class="microphone"></i>
  </div>
  <button class="pendant" title="抽一张放学签" aria-label="抽一张放学签" on:click={() => launch("fortune")}>
    <i></i>
    {#if charm === 1}<Cat fill="#554069" color="#fff1dd"/>
    {:else if charm === 2}<Paperclip color="#ff8831" strokeWidth={4}/>
    {:else if charm === 3}<Star fill="#ffe36a"/>
    {:else}<img src="/images/home-stickers/kirino-sit.webp" alt=""/>{/if}
  </button>
</section>
