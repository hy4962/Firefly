<script>
  import { onDestroy } from 'svelte';
  export let media, sticker, open, delay;
  let ready=false, failed=false, waiting=false, timer, version=0;
  function start(ms) {
    clearTimeout(timer);
    ready=false; failed=false; waiting=ms>0; version++;
    if(ms) timer=setTimeout(()=>waiting=false,ms);
  }
  $: start(delay);
  onDestroy(()=>clearTimeout(timer));
</script>
<button class="photo" class:sticker class:ready style:aspect-ratio={media.w+'/'+media.h}
  style:width={sticker?'94px':'min(100%, '+Math.min(380,Math.round(252*media.w/media.h))+'px)'}
  on:click={()=>failed?start(0):media.src&&open()} aria-label={media.alt+(failed?'，重试':'，放大')}>
  {#if !media.src}<span>图片已失效<br>请重新选择</span>
  {:else if failed}<span>{media.alt}<br>加载失败 · 重试</span>
  {:else}
    {#if !ready}<span>正在洗印…</span>{/if}
    {#if !waiting}
      {#key version}<img src={media.src} alt={media.alt} on:load={()=>ready=true} on:error={()=>failed=true}>{/key}
    {/if}
  {/if}
</button>
