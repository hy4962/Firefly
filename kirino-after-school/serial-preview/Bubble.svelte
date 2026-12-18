<script>
  import Star from 'lucide-svelte/icons/star';
  import { clock } from './story.js';
  export let m, graph, stars, highlight, favorite, locate;
  $: parent = graph.nodes.get(m.reply)?.m;
  $: saved = stars.includes(m.id);
</script>
<div class="entry" class:mine={m.sender==='me'} id={m.id} tabindex="-1" class:target={highlight===m.id}>
  <img class="avatar" src={'/'+(m.sender==='me'?'me.avif':'cheng.webp')} alt="">
  <div class="stack">
    <div class="meta"><b>{m.name}</b><time>{clock(m.time)}</time>
      {#if parent}<button class="ref" on:click={()=>locate(m.reply)} title={parent.body}>↩ {parent.name}</button>{/if}
    </div>
    <div class="say">
      <div class="bubble">{m.body}</div>
      <button class="keep" aria-label={(saved?'取消收藏':'收藏')+'：'+m.body} aria-pressed={saved} title={saved?'取消收藏':'收藏到夜空'} on:click={e=>favorite(m.id,e.currentTarget)}>
        <Star size={21} fill={saved?'#ffc45d':'none'} strokeWidth={2.2}/>
      </button>
    </div>
  </div>
</div>
