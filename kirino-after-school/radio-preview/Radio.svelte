<script>
  import { onMount, tick } from "svelte";
  import {
    AudioLines, Check, Dices, Headphones, Heart,
    Mail, MessageCircleHeart, Music2, Play, Plus, Search,
    SkipForward, Volume2, VolumeX, X,
  } from "lucide-svelte";
  import { player, roomClock, tracks } from "./music.js";
  import { mixtape } from "../../tea-server/catalog.mjs";
  import Lyrics from "./Lyrics.svelte";

  export let visible;
  export let chat, room, user;
  export let toast;
  export let openRadio;
  export let showChat;
  export let widget;
  export let station = {};
  const audio = player();
  const timing = roomClock();
  const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const tabs = ["待播", "点歌", "歌词", "歌单", "榜单"];
  let mini, slip, results, search, noteField;
  let tab = 2, query = "", note = "", selected;
  let current = { ...tracks[0], title: "连接点歌台…", by: "茶会轮播" };
  let queue = [], remote = [], searching = false, searchError = "";
  let history = [], favorite = false, listening = false, running = false, loading = false;
  let book, bookError = false, bookSerial = 0, shelf = 0, chart = 0;
  $: if (visible && (tab >= 3 || tab === 1)) fetchBook(room, user, started, tab);
  let elapsed = 0, volume = 0.42, lastVolume = volume, voted = false;
  let started, anchor, votes = 0, needed = 1, listeners = 0, pending = false;
  let channel, identity, pollTimer, searchTimer, lastBeat = 0, generation = 0, serial = 0;
  const session = crypto.randomUUID();
  const position = () => Math.max(0, Math.min(current.seconds, (performance.now() - anchor) / 1000));
  $: if (room !== channel || user !== identity) connect(room, user);
  $: find(query.trim());
  let feedback = "", feedbackTimer;
  $: level = listening ? volume : 0;
  $: station = { title: current.title, listeners, listening, loading, ready: !!started };
  $: audio.volume(level);
  $: matches = tracks
    .filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(query.trim().toLowerCase()))
    .concat(remote)
    .sort((a, b) => Number(unavailable(a, current, queue)) - Number(unavailable(b, current, queue)));
  $: list = tab === 0 ? queue : tab === 1 ? matches : tab === 4 ? book?.songs ?? []
    : [mixtape, book?.likes ?? [], history, tracks][shelf];
  $: if (widget && mini) widget.append(mini);

  onMount(() => {
    const timer = setInterval(() => {
      if (started) elapsed = position();
    }, 250);
    const resume = () => {
      if (!document.hidden) {
        timing.reset();
        poll();
      }
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      clearInterval(timer);
      clearTimeout(searchTimer);
      clearTimeout(pollTimer);
      clearTimeout(feedbackTimer);
      audio.close();
      mini.remove();
    };
  });

  async function fetchBook(key, who) {
    const n = ++bookSerial;
    bookError = false;
    try {
      const data = await chat.request("/book?room=" + key);
      if (n === bookSerial && key === room && who === user) book = data;
    } catch {
      if (n === bookSerial) bookError = true;
    }
  }
  async function like(track, remove) {
    if (!await change(remove ? "unlike" : "like", { id: track.id })) return;
    announce(remove ? "已移出喜欢" : "已收入「我喜欢」");
    fetchBook(room, user);
  }
  function find(q) {
    clearTimeout(searchTimer);
    remote = [];
    searchError = "";
    searching = !!q && !chat.audition;
    if (!searching) return;
    searchTimer = setTimeout(async () => {
      try {
        const data = await chat.request("/songs?q=" + encodeURIComponent(q));
        if (query.trim() === q) remote = data.songs;
      } catch {
        if (query.trim() === q) searchError = "暂时连不上在线曲库";
      } finally {
        if (query.trim() === q) searching = false;
      }
    }, 450);
  }
  function connect(key, who) {
    timing.reset();
    bookSerial++;
    book = undefined;
    favorite = false;
    if (channel && channel !== key) {
      if (listening && !chat.readonly) chat.request("/listen?room=" + channel, { tab: session, enabled: false }).catch(() => {});
      slip?.close();
      generation++;
      audio.stop();
      running = loading = false;
      started = undefined;
      queue = history = [];
      elapsed = listeners = votes = 0;
      current = { ...tracks[0], title: "连接点歌台…", by: "茶会轮播" };
    }
    channel = key;
    identity = who;
    lastBeat = 0;
    poll();
  }
  async function poll(leave = false) {
    clearTimeout(pollTimer);
    const n = ++serial;
    const before = performance.now();
    try {
      const beat = !chat.readonly && (leave || (listening && Date.now() - lastBeat > 14000));
      const data = beat
        ? await chat.request("/listen?room=" + channel, { tab: session, enabled: listening })
        : await chat.request("/radio?room=" + channel);
      if (n !== serial) return;
      if (beat) lastBeat = Date.now();
      sync(data, before);
    } catch {
      if (n === serial && !started) current.title = "点歌台重连中…";
    } finally {
      if (n === serial) {
        const untilEnd = started ? (current.seconds - position()) * 1000 + 100 : 5000;
        pollTimer = setTimeout(() => poll(), Math.max(400, Math.min(listening ? 2000 : 5000, untilEnd)));
      }
    }
  }
  function sync(data, sent) {
    const changed = started !== data.started || current.id !== data.current.id;
    ({ started, current, queue, history, votes, needed, voted, listeners } = data);
    favorite = !!data.favorite;
    anchor = timing.anchor(started, data.now, sent, performance.now());
    elapsed = position();
    if (listening && changed) start();
    else if (running && Math.abs(audio.elapsed() - elapsed) > 1.5) {
      if (typeof current.id === "string") audio.align(elapsed);
      else start();
    }
  }
  async function change(action, fields) {
    if (!user) { chat.settings(); return false; }
    if (pending || !started) return false;
    const key = channel;
    const who = user;
    pending = true;
    try {
      const data = await chat.request("/radio?room=" + key, {
        action, ...fields, txn: crypto.randomUUID(), publicLobby: key === "lobby",
      });
      if (key !== channel || who !== user) return false;
      sync(data);
      if (action === "add" || action === "share") chat.refresh();
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    } finally {
      pending = false;
      poll();
    }
  }

  function announce(text) {
    clearTimeout(feedbackTimer);
    feedback = text;
    feedbackTimer = setTimeout(() => feedback = "", 2200);
  }
  async function switchTab(i) {
    tab = i;
    await tick();
    if (i === 1 && matchMedia("(pointer:fine)").matches) search?.focus();
  }
  export function reveal(track) {
    if (track) {
      if (current.id === track.id) {
        announce("正在放送 · " + track.title);
        switchTab(2);
      } else {
        query = track.title;
        switchTab(1);
      }
    }
  }
  async function start() {
    const token = ++generation;
    loading = true;
    running = false;
    function failed() {
      if (token !== generation) return;
      listening = running = loading = false;
      audio.stop();
      poll(true);
      toast("音频加载失败，请重试");
    }
    try {
      await audio.play(current, volume, () => { running = false; poll(); }, position, failed);
      if (token !== generation) return;
      running = true;
      audio.volume(listening ? volume : 0);
    } catch {
      failed();
    } finally {
      if (token === generation) loading = false;
    }
  }
  export function listen() {
    if (!started) return announce("正在接入点歌台");
    listening = !listening;
    if (listening && !volume) volume = lastVolume;
    lastBeat = 0;
    if (listening) start();
    else {
      generation++;
      audio.stop();
      running = loading = false;
    }
    poll(!listening);
  }
  async function vote() {
    if (!listening) return announce("请先加入收听再投票");
    const old = started;
    if (await change("vote", { started })) announce(old === started ? "已投票" : "投票通过，已切歌");
  }
  function toggleVolume() {
    if (!listening) listen();
    else if (!volume) volume = lastVolume;
    else {
      lastVolume = volume;
      volume = 0;
    }
  }
  function unavailable(track, playing, upcoming) {
    return track.id === playing.id || upcoming.some(t => t.id === track.id);
  }
  function random() {
    const pool = matches.filter(t => !unavailable(t, current, queue));
    if (!pool.length) return announce("曲库里的歌都排上啦");
    write(pool[Math.floor(Math.random() * pool.length)]);
  }
  async function write(t) {
    if (!user) return chat.settings();
    selected = t;
    note = "";
    await tick();
    slip.showModal();
    noteField.focus();
  }
  async function submit() {
    const sharing = unavailable(selected, current, queue);
    const id = selected.id;
    slip.close();
    if (!await change(sharing ? "share" : "add", { id, note: note.trim() })) return;
    if (!sharing) {
      await switchTab(0);
      results.scrollTop = results.scrollHeight;
    }
    announce(sharing ? "点歌券已送到聊天里" : "已排队并分享");
    if (matchMedia("(max-width: 900px)").matches) showChat();
  }
</script>

<div class="fm-mini" class:listening bind:this={mini}>
  <button aria-label={listening ? "退出收听" : "一起听"} title={listening ? "退出收听" : "一起听"} disabled={loading} on:click={listen}>
    {#if listening}<Headphones size={19}/>{:else}<Play size={16} fill="currentColor"/>{/if}
  </button>
  <button class="fm-expand" on:click={openRadio} title="打开点歌台">
    <img src={current.cover} alt=""/>
    <b>{current.title}</b>
    <AudioLines size={20}/>
  </button>
</div>

<div class="fm-studio">
  <div class="fm-machine" class:running>
    <div class="fm-tape">
      {#key current.id}
        <div class="fm-label">
          <img src={current.cover} alt=""/>
          <div><b>{current.title}</b><span>{current.artist}</span></div>
          <button title={favorite ? "取消喜欢" : "喜欢这首歌"} aria-label={favorite ? "取消喜欢" : "喜欢这首歌"} aria-pressed={favorite}
            disabled={pending || !started} on:click={() => like(current, favorite)}>
            <Heart size={21} fill={favorite ? "#ff78a0" : "none"}/>
          </button>
        </div>
      {/key}
      <div class="fm-band" aria-hidden="true">
        <strong>A</strong>
        <div class="fm-window">
          <i></i>
          <div class="fm-meter">{#each [5, 11, 17, 9, 15, 7, 12, 18, 10, 6, 13, 8, 5] as h, i}<s style:height={h + "px"} style:animation-delay={-i * 0.17 + "s"}></s>{/each}</div>
          <i></i>
        </div>
        <span>FM</span>
      </div>
      <div class="fm-time">
        <span>{clock(elapsed)}</span>
        <progress max={current.seconds} value={elapsed} aria-label="房间播放进度"></progress>
        <span>{clock(current.seconds)}</span>
      </div>
    </div>
    <div class="fm-now">
      <span><Headphones size={15}/>{listeners} 人在听</span>
      <button title="分享这首歌到聊天" on:click={() => write(current)}><b>{current.by === "茶会轮播" ? current.by : current.by + " 点播"}</b><MessageCircleHeart size={17}/></button>
    </div>
    <div class="fm-controls">
      <button class="fm-play" title={listening ? "仅退出自己的收听" : "加入收听"} on:click={listen} disabled={loading}>
        {#if listening}<Headphones size={18}/>{loading ? "接入中" : "收听中"}{:else}<Play size={15} fill="currentColor"/>一起听{/if}
      </button>
      <button class="fm-vote" title="投票切歌" aria-label="投票切歌" disabled={voted || loading} on:click={vote}>
        <SkipForward size={17} fill="currentColor"/>{votes}/{needed}
      </button>
      <div class="fm-volume">
        <button title={level ? "静音" : "开启声音"} aria-label={level ? "静音" : "开启声音"} on:click={toggleVolume} disabled={loading}>
          {#if volume}<Volume2 size={19}/>{:else}<VolumeX size={19}/>{/if}
        </button>
        <input type="range" min="0" max="1" step="0.01" bind:value={volume} aria-label="音量"/>
      </div>
    </div>
  </div>
  <div class="fm-book">
    <div class="fm-tabs">
      {#each [2, 1, 0, 3, 4] as i}
        <button aria-pressed={tab === i} on:click={() => switchTab(i)}>
          {tabs[i]}{#if i === 0 && queue.length}<b>{queue.length}</b>{/if}
        </button>
      {/each}
    </div>
    {#if tab === 1}
      <div class="fm-search">
        <label><Search size={16}/><input type="search" maxlength="60" placeholder="歌名或歌手" aria-label="搜索歌名或歌手" bind:this={search} bind:value={query}/></label>
        <button title="随机抽一首" aria-label="随机抽一首" on:click={random}><Dices size={21}/></button>
      </div>
    {/if}
    {#if tab >= 3}
      <div class="fm-shelves">
        {#each tab === 3 ? ["放学路上","我喜欢","最近","原声"] : ["点歌人","热门歌曲"] as label, i}
          <button aria-pressed={(tab === 3 ? shelf : chart) === i}
            on:click={() => { if (tab === 3) shelf = i; else chart = i; }}>{label}</button>
        {/each}
      </div>
    {/if}
    {#key `${tab}:${shelf}:${chart}`}
    <div class="fm-results" bind:this={results}>
      {#if tab === 2}
        <Lyrics {chat} id={current.id} {elapsed} {visible}/>
      {:else if (tab === 4 || (tab === 3 && shelf === 1)) && (bookError || !book)}
        {#if bookError}<button class="fm-request" on:click={() => fetchBook(room, user)}>重新加载</button>
        {:else}<p>读取中…</p>{/if}
      {:else if tab === 4 && !book.total}
        <p>还没有点播上榜，来做第一位 DJ 吧。</p>
      {:else if tab === 4 && chart === 0}
        <p class="fm-summary">本房间最近 {book.total} 次点播 · 我点了 {book.mine} 首</p>
        {#each book.people as person, i}
          <div class="fm-row">
            <strong>{String(i + 1).padStart(2, "0")}</strong>
            <div class="fm-track"><b>{person.by}</b><span>最近点了《{person.last}》</span></div>
            <small>{person.count} 首</small>
          </div>
        {/each}
      {:else}
      {#each list as track, i (track.id)}
        <div class="fm-row">
          {#if tab === 0 || tab === 4}<strong>{String(i + 1).padStart(2,"0")}</strong>{/if}
          <img src={track.cover} alt=""/>
          <button class="fm-track" title="写点歌券" on:click={() => write(track)}>
            <b>{track.title}</b><span>{tab === 4 ? `${track.count} 次 · ` : ""}{track.artist}</span>
          </button>
          {#if tab !== 0}
            {@const saved = book?.likes.some(t => t.id === track.id) || (track.id === current.id && favorite)}
            <button class="fm-remove" title={saved ? "取消喜欢" : "加入喜欢"} aria-label={(saved ? "取消喜欢 " : "喜欢 ") + track.title}
              disabled={pending} on:click={() => like(track, saved)}><Heart size={16} fill={saved ? "#ff78a0" : "none"}/></button>
          {/if}
          {#if tab === 0}
            {#if track.user === user}
              <button class="fm-remove" title="取消我的点歌" aria-label={"取消点歌 " + track.title} on:click={() => change("remove", { entry: track.entry })}><X size={18}/></button>
            {:else}<small title={track.by}>{track.by} 点</small>{/if}
          {:else if current.id === track.id}
            <small><AudioLines size={16}/>当前</small>
          {:else if queue.some(t => t.id === track.id)}
            <small><Check size={15}/>已点</small>
          {:else}
            <button class="fm-add" title="点歌并附留言" aria-label={"点歌 " + track.title} on:click={() => write(track)}><Plus size={18}/></button>
          {/if}
        </div>
      {:else}
        <p>{tab === 0 ? "还没人排队，下一首你来点？" : tab === 1 ? searching ? "正在搜歌…" : searchError || "没有找到这首歌" : shelf === 1 ? "还没有喜欢的歌" : "播完的歌会留在这里"}</p>
      {/each}
      {/if}
    </div>
    {/key}
    {#if tab === 0}
      <button class="fm-request" on:click={() => { query = ""; switchTab(1); }}><Music2 size={17} strokeWidth={2.6}/>我要点歌</button>
    {/if}
  </div>
  {#if feedback}<div class="fm-feedback" role="status">{feedback}</div>{/if}
</div>

<dialog class="fm-slip" aria-label="写一张点歌券" bind:this={slip}>
  {#if selected}
    {@const sharing = unavailable(selected, current, queue)}
    <div class="fm-head"><h2><Mail size={22}/>茶会点歌券</h2><button title="关闭" on:click={() => slip.close()}><X size={20}/></button></div>
    <div class="fm-label">
      <img src={selected.cover} alt=""/>
      <div><b>{selected.title}</b><span>{selected.artist}</span></div>
    </div>
    <textarea bind:this={noteField} bind:value={note} maxlength="60" rows="3" aria-label="点歌留言" placeholder="想把这首歌送给谁？（选填）"></textarea>
    <button class="primary" disabled={pending} on:click={submit}><MessageCircleHeart size={18}/>{sharing ? "分享至" : "排队并分享至"}{chat.rooms[room]}</button>
  {/if}
</dialog>
