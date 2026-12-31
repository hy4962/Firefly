<script>
  import { onDestroy } from "svelte";
  import { ChevronDown, Headphones, LayoutGrid, Mail, Play, AudioLines } from "lucide-svelte";
  import Seaside from "./Seaside.svelte";
  export let now, clock, station, badge, menu, close, mail, play, radio, paused, still;
  let preview = -1, timer;
  const periods = ["早班电车", "海风正好", "放学以后", "夜间电车"];
  $: hour = now.getHours();
  $: realtime = hour < 5 || hour >= 19 ? 3 : hour < 10 ? 0 : hour < 16 ? 1 : 2;
  $: phase = preview < 0 ? realtime : preview;
  function cycle(){
    clearTimeout(timer);
    preview = (phase + 1) % 4;
    if (preview === realtime) preview = -1;
    else timer = setTimeout(()=>preview = -1, 20000);
  }
  onDestroy(()=>clearTimeout(timer));
</script>
<div class="standby" data-phase={phase}>
  <div class="station-view" class:still>
    {#if !still}<Seaside {phase} listeners={station.listeners} listening={station.listening} {paused}/>{/if}
    <button class="hour" on:click={cycle} disabled={still} title={still ? "本地时间" : "切换海边时光，20 秒后恢复"} aria-label={still ? "本地时间" : "切换海边时光"}>
      <time>{clock(now)}</time>
      <span>{now.getMonth()+1} 月 {now.getDate()} 日　{periods[phase]}</span>
    </button>
    {#if badge}
      <button class="envelope" on:click={mail} aria-label={'新来信 '+badge+' 封'}>
        <Mail size={23} fill="#fffaf0"/><b>{badge}</b>
      </button>
    {/if}
  </div>
  <div class="onair">
    <button class="listen" class:playing={station.listening} disabled={!station.ready || station.loading}
      on:click={play} title={station.listening?'退出收听':'一起听'} aria-label={station.listening?'退出收听':'一起听'}>
      {#if station.listening}<Headphones size={17}/>{:else}<Play size={14} fill="currentColor"/>{/if}
    </button>
    <button class="track" on:click={radio} title={station.title+' · 打开点歌台'}>
      <b>{station.title}</b>
      {#if station.ready}<small><AudioLines size={14}/>{station.listeners} 人在听</small>{/if}
    </button>
  </div>
  <div class="keys">
    <button on:click={mail}><Mail size={16}/>{badge?'读信':'信箱'}</button>
    <button on:click={menu}><LayoutGrid size={16}/>菜单</button>
    <button on:click={close}><ChevronDown size={17}/>合盖</button>
  </div>
</div>

<style>
  .standby {
    position:absolute; inset:0; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) clamp(33px,11cqh,47px) clamp(32px,10cqh,44px);
    --sky:#8cd4f0; --mid:#d7edec; --horizon:#ffcd9c; --cloud:#fffae3; --far:#ababbc;
    --town:#69648b; --windows:#ffd395; --deep:#7d93b5; --ripples:#ffc49d; --shine:#fff4ca;
    color:#302944; background:#211f39;
  }
  [data-phase="1"] {
    --sky:#61c5f5; --mid:#89d9fd; --horizon:#e2fafc; --cloud:#f4feff; --far:#87bedd;
    --town:#6079a3; --windows:#bedcea; --deep:#538bc2; --ripples:#71dfe9; --shine:#edfffc;
  }
  [data-phase="2"] {
    --sky:#9497df; --mid:#f9adbb; --horizon:#ffcb80; --cloud:#ffe6b7; --far:#b17fa0;
    --town:#674e79; --windows:#ffbd80; --deep:#8579b7; --ripples:#ffaf7c; --shine:#ffe899;
  }
  [data-phase="3"] {
    --sky:#152354; --mid:#394384; --horizon:#ac779e; --cloud:#57548c; --far:#634978;
    --town:#37315e; --windows:#e89e6c; --deep:#363977; --ripples:#6877b4; --shine:#f1d2b4;
    color:#fff4de;
  }
  .station-view { position:relative; overflow:hidden; container-type:size; background:linear-gradient(var(--sky),var(--mid) 43%,var(--horizon) 72%) }
  .station-view.still { background:linear-gradient(#15152e88,transparent 60%),var(--wallpaper) center/cover }
  .still .hour { color:white; opacity:1; cursor:default; text-shadow:0 1px 4px #15152e }
  .station-view :global(.coast) { max-height:88%; min-width:100%; width:100% }
  .hour { position:absolute; left:6%; top:6%; flex-direction:column; align-items:flex-start; text-shadow:0 1px 5px var(--sky); gap:3px }
  time { font:700 clamp(25px,min(18cqw,23cqh),68px)/1 Arial,sans-serif; letter-spacing:-.045em }
  .hour span { font-size:clamp(11px,4.6cqw,15px); font-weight:750; line-height:1.45 }
  .envelope { position:absolute; right:7%; top:8%; background:#ffcd5a; color:#302944; border-radius:12px; width:17cqw; aspect-ratio:1; border:2px solid; box-shadow:2px 2px; transform:rotate(8deg) }
  .envelope b { position:absolute; right:-8px; top:-8px; background:#b72e62; color:white; border:2px solid; min-width:22px; height:22px; border-radius:14px; font:800 12px/18px Arial }
  .keys,.onair,.track,small { display:flex; align-items:center }
  .onair { padding:0 5% 1%; color:#fff6dc; gap:8px }
  .listen { width:26px; height:26px; flex:none; border-radius:50%; background:#ffb2c6; color:#28223d }
  .listen.playing { background:#96efd4 }
  .track { flex:1; min-width:0; gap:6px; height:100%; justify-content:space-between }
  .track b { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:clamp(12px,4.7cqw,16px) }
  small { gap:4px; font-size:clamp(10px,4.1cqw,13px); white-space:nowrap; color:#ffd986 }
  .keys { background:#fff4df; color:#302944; border-top:2px solid #191932 }
  .keys button { flex:1; gap:4px; height:100%; font-size:clamp(12px,5cqw,16px); font-weight:800 }
  .keys button:nth-child(2) { background:#ffce66; border-inline:2px solid }
  .keys button:hover { background:#ffafbc }
  .onair button:hover,.hour:hover { filter:brightness(1.15) }
  @container (max-height:190px) or (min-aspect-ratio: 3/2) {
    .hour { top:3% }
    .hour span { display:none }
    .envelope { width:clamp(31px,21cqh,44px) }
    .station-view :global(.coast) { height:78% }
  }
  @container (max-aspect-ratio: 4/5) {
    .hour { top:10% }
  }
</style>
