<script>
  import Bubble from './serial-preview/Bubble.svelte';
  import Night from './serial-preview/Night.svelte';
  import { chapter } from './serial-preview/story.js';
  import { panels } from './serial-preview/timeline.js';
  export let live, state;
  let selected=$state.selected, user={names:{},discussions:{}}, storage;
  $: graph=$state.graph;
  $: rows=panels($state.rows);
  $: if(storage !== $state.storage) {
    storage=$state.storage;
    try { user=JSON.parse(localStorage.getItem(storage)) || {names:{},discussions:{}}; }
    catch { user={names:{},discussions:{}}; }
  }
  function update(field,id,value) {
    user[field][id]=value;
    try { localStorage.setItem(storage,JSON.stringify(user)); live.toast('已保存在此浏览器'); }
    catch { live.toast('浏览器无法保存'); }
  }
  function locate(id) {
    live.closeSky();
    const m=graph.nodes.get(id)?.m;
    if(m) live.jump(m.original);
  }
  function favorite(id, source) {
    const m=graph.nodes.get(id)?.m;
    if(!m) return;
    if (!$state.sky && !$state.saved.includes(id) && source) live.collect(source);
    live.toggleSaved(m.original);
  }
  function reply(id) {
    const m=graph.nodes.get(id)?.m;
    if(!m) return;
    locate(id);
    live.replyTo(m.original);
  }
  function action(type,m) {
    if(type==='回复') live.replyTo(m.original);
    else if(type==='茶友名片') live.profile(m.original);
    else live.details(m.original);
  }
</script>
{#if $state.sky}
  <Night {graph} {user} stars={$state.saved} account={$state.account} bind:selected {locate} {reply} leave={live.closeSky}
    {favorite} rename={(id,name)=>update('names',id,name)} saveDiscussion={id=>update('discussions',id,true)}
    removeDiscussion={id=>update('discussions',id,false)}/>
{:else}
  <div class="reader">
    <div class="comic">
      {#each rows as row (row.m.id)}
        {#if row.start}<div class="chapter">{chapter(row.m.time)}</div>{/if}
        <Bubble {row} {graph} stars={$state.saved} highlight={null} {favorite} {locate} {action}
          account={$state.account} delay={0} sky={(e,id)=>live.openSky(id)} {live}/>
      {:else}<div class="begin">还没人发言，来打个招呼吧！</div>{/each}
    </div>
  </div>
{/if}
