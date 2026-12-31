<script>
  import { onMount, tick } from "svelte";
  import {
    ArrowLeft, BatteryFull, Bell, CassetteTape, Check, ChevronDown, ChevronLeft,
    ChevronRight, ChevronUp, ContactRound, Heart, House, Images, Mail, Megaphone,
    MessageCircleMore, Music2, RotateCcw, Search, Settings, Signal, Sparkles, Star,
    VolumeX, X,
  } from "lucide-svelte";
  import Radio from "./Radio.svelte";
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
  const wallpapers = [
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
  let wallpaper = 0, seen = new Set(), card, reduced = false;
  try {
    wallpaper = Number(localStorage.getItem("tea.wallpaper")) || 0;
    if (!wallpapers[wallpaper]) wallpaper = 0;
    reduced = localStorage.getItem("tea.reduce") === "true";
  } catch {}

  $: app = apps.find(([key]) => key === (active || last));
  $: messages = [...data.events].reverse();
  $: inbox = messages.filter(m => m.sender !== user && (m.mentions?.includes(user)
    || data.events.some(other => other.id === m.reply && other.sender === user)));
  $: badge = inbox.filter(m => !seen.has(m.id)).length;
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
    if (next.room !== data.room) resetPage();
    data = next;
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
  export function openPhone() { home(); }
  export function openRadio() { launch("radio"); }
  export function reveal(track) {
    launch("radio");
    radio.reveal(track);
  }
  function resetPage() {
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
    mobileChat = false;
    selected = apps.findIndex(([key]) => key === id);
    if (mobile.matches && id === "chat") {
      showChat();
      return;
    }
    resetPage();
    if (id === "fortune") card = chat.dailyCard();
    if (id === "inbox") seen = new Set([...seen, ...inbox.map(m => m.id)]);
    last = active = id;
    await tick();
    backKey?.focus({ preventScroll: true });
  }
  function home() {
    active = "";
    mobileChat = false;
    tick().then(() => grid.children[Math.max(0, selected)]?.focus({ preventScroll: true }));
  }
  function back() {
    if (mobileChat) {
      mobileChat = false;
      tick().then(() => (active ? backKey : grid.children[Math.max(0, selected)]).focus({ preventScroll: true }));
    } else if (active && contact) contact = null;
    else if (active) home();
    else if (selected !== -1) selected = -1;
    else launch(last);
  }
  function direction(step) {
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
        document.querySelector("dialog[open]") || e.target.closest("input,textarea,[contenteditable]")) return;
    const close = document.getElementById("foldStudio");
    if (close && mobileChat) return;
    if (close && main.classList.contains("with-phone") && e.key === "Escape" && !active) {
      close.click();
      return;
    }
    if (e.key === "Escape" && (active || mobileChat)) {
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
      localStorage.setItem("tea.wallpaper", wallpaper);
      localStorage.setItem("tea.reduce", reduced);
    } catch { toast("偏好仅在本页生效"); }
  }
  function replay() {
    home();
    handset.classList.remove("booting");
    requestAnimationFrame(() => requestAnimationFrame(() => handset.classList.add("booting")));
  }
  onMount(() => {
    document.querySelector(".topbar").prepend(returnKey);
    const timer = setInterval(() => now = new Date(), 10000);
    function resize() {
      mobileChat = mobile.matches && !!document.getElementById("livePhone") && !main.classList.contains("with-phone");
      desk.inert = mobile.matches && !mobileChat;
    }
    mobile.addEventListener("change", resize);
    return () => {
      clearInterval(timer);
      mobile.removeEventListener("change", resize);
      returnKey.remove();
      main.classList.remove("tea-chat", "tea-quiet");
      desk.inert = poster.inert = false;
    };
  });
</script>

<svelte:window on:keydown={keydown}/>
<button class="tea-return" bind:this={returnKey} on:click={back} title="返回翻盖机" aria-label="返回翻盖机"><ChevronLeft size={24}/></button>
<section class="keitai booting" bind:this={handset} aria-label="茶室翻盖机"
  on:animationend={e => {
    if (e.animationName === "spring-in" && e.target === grid.lastElementChild)
      handset.classList.remove("booting");
  }}>
  <div class="fold">
    <div class="shell cover" aria-hidden="true">
      <div class="cover-clock"><Star size={24} fill="#ffda60"/>{chat.clock(now)}</div>
      <Sparkles size={45}/>
    </div>
    <div class="shell face">
      <div class="receiver" aria-hidden="true"><i></i><b></b><i></i></div>
      <div class="glass" style:--wallpaper={'url("' + wallpapers[wallpaper][1] + '")'}>
        <div class="os-status">
          <Signal size={18} strokeWidth={3}/><strong>OREIMO</strong>
          <time>{chat.clock(now)}</time>
          {#if sound}<Bell size={15} fill="currentColor"/>{:else}<VolumeX size={16}/>{/if}
          <BatteryFull size={22} strokeWidth={2.4}/>
        </div>
        <div class="screen">
          <div class="launcher" class:behind={active} inert={!!active}>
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
              <Radio bind:this={radio} visible={active === "radio"} {widget} {toast} {chat} {user} room={data.room} {showChat} openRadio={() => launch("radio")}/>
            </div>
            {#if app[0] !== "radio"}
              {#key contact || app[0]}
                <div class="os-page" bind:this={panel}>
                  {#if app[0] === "settings"}
                    <label class="preference">消息提示音<input type="checkbox" checked={sound} on:change={chat.toggleSound}/></label>
                    <label class="preference">减少动态效果<input type="checkbox" bind:checked={reduced} on:change={() => tick().then(savePrefs)}/></label>
                    <h3>桌面壁纸</h3>
                    <div class="walls">
                      {#each wallpapers as [name, src], i}
                        <button aria-pressed={wallpaper === i} on:click={() => { wallpaper = i; savePrefs(); }}>
                          <img {src} alt=""/>{name}{#if wallpaper === i}<Check size={17}/>{/if}
                        </button>
                      {/each}
                    </div>
                    <button class="os-action" disabled={reduced} on:click={replay}><RotateCcw size={16}/>重播开盖动画</button>
                  {:else if app[0] === "fortune" && card}
                    <div class="os-fortune">
                      <div class="sprite" style:--x={card.i % 3 * 50 + "%"} style:--y={Math.floor(card.i / 3) * 50 + "%"}></div>
                      <strong>{card.title}</strong>
                      <p>{card.note}</p>
                      <q>{card.phrase}</q>
                      <button class="os-action" on:click={() => chat.insert(card.phrase)}>写进草稿</button>
                    </div>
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
                        <h3>最近发言</h3>
                      {:else if app[0] === "board"}
                        <h3>{data.topic}</h3><p>房间置顶</p>
                      {:else if app[0] === "inbox"}
                        <h3>提到我与回复</h3>
                      {/if}
                      {#each list as m}
                        <button class="os-row" on:click={() => chat.jump(m)}>
                          <span><b>{chat.nick(m)} · {chat.clock(m.time)}</b>{m.sticker ? "[贴纸] " : ""}{m.body}</span>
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
  <div class="shell keyboard">
    <div class="softkeys">
      <button title={active || selected >= 0 ? "返回" : "最近应用"} aria-label={active || selected >= 0 ? "返回上一级" : "最近应用"} on:click={back}>
        {#if active || selected >= 0}<ArrowLeft/>{:else}<RotateCcw/>{/if}
      </button>
      <button class="call" title="进入茶室" aria-label="进入茶室" on:click={() => openRoom(data.room)}><MessageCircleMore fill="white"/></button>
    </div>
    <div class="pad">
      {#each [[ChevronUp, -3, "上"], [ChevronRight, 1, "右"], [ChevronDown, 3, "下"], [ChevronLeft, -1, "左"]] as [glyph, step, name]}
        <button aria-label={name} title={name} on:click={() => direction(step)}><svelte:component this={glyph} strokeWidth={3.5}/></button>
      {/each}
      <button class="ok" title={active ? "回到桌面" : "打开应用"} on:click={() => active ? home() : launch(apps[Math.max(0, selected)][0])}>OK</button>
    </div>
    <div class="softkeys">
      <button title="主屏幕" aria-label="主屏幕" on:click={home}><House/></button>
      <button class="tune" title="点歌台" aria-label="音乐快捷键" on:click={() => active === "radio" ? home() : launch("radio")}><Music2 fill="white"/></button>
    </div>
    <i class="microphone"></i>
  </div>
  <button class="pendant" title="抽一张放学签" aria-label="抽一张放学签" on:click={() => launch("fortune")}>
    <i></i><img src="/images/home-stickers/kirino-sit.webp" alt=""/>
  </button>
</section>
