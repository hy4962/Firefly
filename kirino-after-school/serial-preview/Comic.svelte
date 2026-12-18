<script>
  import { day } from './story.js';
  import Bubble from './Bubble.svelte';
  import Lamplight from './Lamplight.svelte';
  import Reply from './Reply.svelte';
  export let events, graph, stars, draft, highlight, locate, send, favorite;
  let history;
  $: root = graph.nodes.get('A1');
  $: total = root.group.members.length-1;
  $: direct = root.neighbors.filter(s=>s.parent===root).length;
  $: gap = events[2] ? Math.floor((events[2].time-events[0].time)/86400000) : 0;
  export function reset() { history.scrollTop=0; }
  export function revealLatest() { history.scrollTop=history.scrollHeight; }
  export function scrollToRow(id) {
    const row = history.querySelector('#'+id);
    if (!row) return;
    const bounds = history.getBoundingClientRect(), box = row.getBoundingClientRect();
    if (box.top<bounds.top || box.bottom>bounds.bottom) {
      history.scrollTop += box.top-bounds.top-Math.max(18,(bounds.height-box.height)/2);
    }
    row.focus({preventScroll:true});
  }
</script>

<div class="history" bind:this={history} role="region" aria-label="互联茶室聊天记录" >
  <div class="comic">
    <div class="chapter"><span>互联茶室 <i>/</i> 连载漫画</span><small>{total} 条后续 · {direct} 条直接回复</small></div>
    <section class="panel past">
      <div class="drawing"></div>
      <div class="lines">
        <b class="stamp">{day(events[0].time)}</b>
        {#each events.slice(0,2) as m (m.id)}
          <Bubble {m} {graph} {stars} {highlight} {favorite} {locate}/>
        {/each}
      </div>
    </section>
    {#if gap}
      <div class="sunset"><div>{gap} 天后<span>{day(events[2].time)}</span></div></div>
      <section class="panel now">
        <div class="lines">
          {#each events.slice(2) as m (m.id)}
            <Bubble {m} {graph} {stars} {highlight} {favorite} {locate}/>
          {/each}
        </div>
        <Lamplight lit={stars.some(id=>events.slice(2).some(m=>m.id===id))}/>
      </section>
    {/if}
  </div>
</div>
<footer>
  {#if events.length===3}
    <Reply bind:draft {send}/>
  {:else}
    <p role="status">{stars.length ? '已收进吊坠，点右上角的星星看夜空。' : '点气泡旁的星星，把这句话收进夜空。'}</p>
  {/if}
</footer>
