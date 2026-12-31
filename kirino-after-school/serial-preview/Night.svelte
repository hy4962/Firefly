<script>
  import { onMount, tick } from 'svelte';
  import Back from 'lucide-svelte/icons/arrow-left';
  import List from 'lucide-svelte/icons/list';
  import Orbit from 'lucide-svelte/icons/orbit';
  import Star from 'lucide-svelte/icons/star';
  import At from 'lucide-svelte/icons/at-sign';
  import ImageIcon from 'lucide-svelte/icons/image';
  import Sparkles from 'lucide-svelte/icons/sparkles';
  import User from 'lucide-svelte/icons/user-round';
  import ChevronLeft from 'lucide-svelte/icons/chevron-left';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import Shuffle from 'lucide-svelte/icons/shuffle';
  import Play from 'lucide-svelte/icons/play';
  import Pause from 'lucide-svelte/icons/pause';
  import Music from 'lucide-svelte/icons/music-2';
  import Reply from 'lucide-svelte/icons/reply';
  import ArrowUpRight from 'lucide-svelte/icons/arrow-up-right';
  import { clock, day } from './story.js';
  import { people } from './samples.js';
  import { project } from './constellations.js';

  export let graph;
  export let account = 'me';
  export let stars = [];
  export let user;
  export let scope = 'current';
  export let selected;
  export let locate;
  export let reply = undefined;
  export let leave;
  export let favorite;
  export let rename;
  export let saveDiscussion;
  export let removeDiscussion;

  let back, chart, width = 0, height = 0, list = false, filter = 'all', author = '';
  let expanded = false, playing = false, timer, audio = null, nameDraft = '';
  const filters = [['all', '全部', Sparkles], ['saved', '收藏', Star], ['mentions', '提及我', At], ['images', '图片', ImageIcon]];
  if (reply) filters.push(['discussion','已存对话',Reply]);
  const tint = ['#ffd18c', '#a5e4cc', '#ff90b4', '#a9a1f0', '#8dd5e9'];
  const preview = m => (m.photo ? '[图片] ' : m.sticker ? '[贴纸] ' : '') + m.body;

  $: base = scope === 'mine' ? graph.stars.filter(s => stars.includes(s.m.id)) : graph.stars;
  $: peopleList = [...new Map(base.map(s => [s.m.sender, s.m])).values()];
  $: matches = base.filter(s => (!author || s.m.sender === author) &&
    (filter === 'all' || (filter === 'saved' && stars.includes(s.m.id)) ||
      (filter === 'mentions' && s.m.mentions?.includes(account)) ||
      (filter === 'images' && (s.m.photo || s.m.sticker)) ||
      (filter === 'discussion' && user.discussions?.[s.m.id])));
  $: active = matches.find(s => s.m.id === selected) || matches.at(-1);
  $: current = active?.m;
  $: thread = active?.group?.members || [];
  $: positions = project(graph, width, height);
  $: index = active ? matches.indexOf(active) : -1;
  let draftId;
  $: if (draftId !== current?.id) {
    draftId = current?.id;
    nameDraft = current ? (user.names?.[current.id] || '') : '';
  }
  $: discussionSaved = current && !!user.discussions?.[current.id];

  function stop() { playing = false; clearTimeout(timer); }
  function chime(star = active) {
    if (!audio || !star || !window.AudioContext) return;
    const ctx = audio;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = [392, 440, 523, 659, 784][(star.group.index + star.m.sender.length) % 5];
    gain.gain.setValueAtTime(.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.045, ctx.currentTime + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .55);
    osc.connect(gain).connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .6);
  }
  function choose(star) { stop(); selected = star.m.id; if (audio) chime(star); }
  function move(step) { if (matches.length) choose(matches[(index + matches.length + step) % matches.length]); }
  function random() { if (matches.length > 1) move(1 + Math.floor(Math.random() * (matches.length - 1))); }
  function toggleAudio() {
    if (audio) { audio.close(); audio = null; return; }
    if (!window.AudioContext) return;
    audio = new AudioContext(); audio.resume().catch(() => { audio = null; }); chime();
  }
  function replay() {
    if (playing) return stop();
    if (thread.length < 2) return;
    let i = 0; playing = true;
    const next = () => {
      if (!playing || i >= thread.length) return stop();
      selected = thread[i++].m.id; chime(thread[i - 1]);
      timer = setTimeout(next, Math.min(5200, Math.max(1300, thread[i - 1].m.body.length * 55)));
    };
    next();
  }
  function saveName() { if (current) rename(current.id, nameDraft); }
  function toggleDiscussion() {
    if (!current) return;
    if (discussionSaved) removeDiscussion(current.id); else saveDiscussion(current.id);
  }
  function keydown(e) {
    if (e.composedPath()[0]?.closest?.('input,textarea,select')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
    if (e.key === 'Escape') leave();
  }
  onMount(() => { back?.focus({ preventScroll: true }); window.addEventListener('keydown', keydown); return () => { stop(); audio?.close(); window.removeEventListener('keydown', keydown); }; });
</script>

<section class="night" aria-label="{scope === 'mine' ? '我的夜空' : '夜空里的回声'}">
  <div class="dust" aria-hidden="true">{#each Array.from({ length: 118 }) as _, i}<i style:left={(i * 47.3 + Math.sin(i * 3) * 17 + 20) % 100 + '%'} style:top={(i * 53.7 + Math.cos(i) * 24 + 30) % 100 + '%'} style:opacity={.22 + (i % 4) * .15}></i>{/each}</div>
  <header class="night-head">
    <button class="night-back" bind:this={back} on:click={leave} aria-label="返回上一层"><Back size={18}/>返回</button>
    <div class="night-title"><span class="night-moon">☾</span><div><strong>{scope === 'mine' ? '我的夜空' : '夜空里的回声'}</strong><small>{scope === 'mine' ? '私人收藏与命名' : '真实消息长成的星座'}</small></div></div>
    <div class="night-tools"><button class:active={!!audio} on:click={toggleAudio} aria-pressed={!!audio} title="星音默认关闭"><Music size={16}/><span>星音</span></button><button on:click={() => list = !list} aria-label={list ? '切换星图' : '切换列表'}>{#if list}<Orbit size={17}/><span>星图</span>{:else}<List size={17}/><span>列表</span>{/if}</button></div>
  </header>

  <div class="night-filters" role="group" aria-label="筛选消息">
    {#each filters as [key, label, Icon]}<button class:chosen={filter === key} on:click={() => { stop(); filter = key; }}><svelte:component this={Icon} size={15}/>{label}</button>{/each}
    <label class:chosen={author}><User size={15}/><span>{author ? peopleList.find(m=>m.sender===author)?.name : '茶友'}</span><select aria-label="按茶友筛选" bind:value={author}><option value="">全部茶友</option>{#each peopleList as person}<option value={person.sender}>{person.name}{person.sender === 'cheng' ? ' · 薄荷电台' : ''}</option>{/each}</select></label>
  </div>

  <div class="night-body">
    <div class="night-chart" bind:this={chart} bind:clientWidth={width} bind:clientHeight={height} class:list-view={list}>
      {#if !matches.length}<div class="night-empty"><Sparkles size={34}/><b>{scope === 'mine' ? '还没有私人收藏' : '这片天空还没有匹配的星星'}</b><small>{scope === 'mine' ? '回到聊天，点一颗星星把它收进来。' : '只显示当前房间已加载的真实消息。'}</small></div>
      {:else if list}<div class="night-list">{#each [...matches].reverse() as star (star.m.id)}<button class:current={star === active} on:click={() => choose(star)}><i style:color={tint[star.group.index % tint.length]}>✦</i><span><b>{user.names?.[star.m.id] || star.m.name}</b>{preview(star.m)}</span><time>{day(star.m.time).slice(5)}　{clock(star.m.time)}</time></button>{/each}</div>
      {:else}<svg class="night-lines" aria-hidden="true">{#each matches as star (star.m.id)}{@const p=positions.get(star)}{@const q=positions.get(star.parent)}{#if p && q && matches.includes(star.parent)}<line x1={p.x} y1={p.y} x2={q.x} y2={q.y} class:lit={star.group === active?.group}/>{/if}{/each}</svg>{#each matches as star (star.m.id)}{@const p=positions.get(star)}{#if p}<button class="night-star" class:chosen={star === active} class:saved={stars.includes(star.m.id)} style:left={p.x + 'px'} style:top={p.y + 'px'} style:--tint={tint[star.group.index % tint.length]} on:click={() => choose(star)} aria-label={star.m.name + '：' + preview(star.m)}>{#if stars.includes(star.m.id)}<Star size={26} fill="currentColor"/>{:else}<span>✦</span>{/if}<small>{user.names?.[star.m.id] || star.m.name}{star.group.members.length > 1 ? ' · ' + star.group.members.length : ''}</small></button>{/if}{/each}{/if}
    </div>

    {#if current}<aside class="night-note" aria-live="polite">
      <div class="night-author"><img src={current.portrait || people[current.sender]?.avatar || '/cat.svg'} alt=""/><div><b>{current.name}</b><time title={current.id}>{day(current.time)}　{clock(current.time)}{reply ? '' : ' · ' + current.id}</time></div><button class="save-star" on:click={e => favorite(current.id, e.currentTarget)} aria-label={stars.includes(current.id) ? '取消收藏' : '收藏消息'}><Star size={22} fill={stars.includes(current.id) ? 'currentColor' : 'none'}/></button></div>
      <p class="night-text">{current.body}</p>
      <div class="night-count"><b>{active.directReplies} 条直接回复</b><span>·</span><b>这段对话共 {thread.length} 条消息</b></div>
      {#if current.reply && !graph.nodes.has(current.reply)}<small class="missing">原消息未在当前加载范围内，先作为孤星显示。</small>{/if}
      <div class="name-row"><input aria-label="给这段回声命名" maxlength="28" placeholder="给这颗星一个私人名字" bind:value={nameDraft} on:keydown={e => e.key === 'Enter' && saveName()}/><button on:click={saveName}>保存名字</button></div>
      <div class="night-actions"><button class:chosen={discussionSaved} on:click={toggleDiscussion}>{discussionSaved ? '已保存讨论' : '保存整段讨论'}</button><button on:click={replay}>{#if playing}<Pause size={15}/>暂停{:else}<Play size={15}/>重听这段回声{/if}</button></div>
      <div class="night-thread">{#each thread as star (star.m.id)}<button class:current={star === active} on:click={() => choose(star)}><span>✦</span><b>{user.names?.[star.m.id] || star.m.name}</b><small>{star.parent ? '↪ ' + star.parent.m.name + '　' : ''}{preview(star.m)}</small></button>{/each}</div>
      <div class="night-links"><button on:click={() => locate(current.id)}><ArrowUpRight size={16}/>回到原文</button><button on:click={() => (reply || locate)(current.id)}><Reply size={16}/>去那里回复</button></div>
    </aside>{/if}
  </div>

  <footer class="night-foot"><span>{scope === 'mine' ? '当前账号的私人夜空' : '仅显示本房间已加载的消息'} · {matches.length} 颗星</span>{#if matches.length > 1}<div class="night-dial"><button on:click={() => move(-1)} aria-label="上一颗"><ChevronLeft size={18}/></button><button on:click={() => move(1)} aria-label="下一颗"><ChevronRight size={18}/></button><button on:click={random} aria-label="随机漫游"><Shuffle size={16}/><span>漫游</span></button></div>{/if}</footer>
</section>
