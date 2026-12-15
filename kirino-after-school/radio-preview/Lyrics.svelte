<script>
  import { tick, onDestroy } from "svelte";
  import { AudioLines, LocateFixed, RotateCw } from "lucide-svelte";

  export let chat, id, elapsed, visible;
  let lines = [], viewport, status, manual = false, request = 0;
  $: load(id);
  $: active = lines.findLastIndex(line => line.at <= elapsed);
  $: if (visible && !manual) center(viewport, active);
  onDestroy(() => request++);

  async function load(song) {
    const n = ++request;
    lines = [];
    manual = false;
    if (typeof song !== "string") {
      status = song === 0 ? "哼唱版 · 暂无歌词" : "纯音乐 · 请欣赏";
      return;
    }
    status = "正在取回歌词…";
    try {
      const sheet = await chat.request("/lyrics?id=" + song);
      if (n !== request) return;
      lines = sheet.lines;
      status = "这首歌还没有同步歌词";
    } catch {
      if (n === request) status = "歌词暂时失联";
    }
  }
  async function center(box, index) {
    await tick();
    const row = box?.children[Math.max(0, index)];
    if (row && !manual) box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
  }
</script>

{#if lines.length}
  <div class="fm-lyrics" bind:this={viewport} on:wheel={() => manual = true}
    on:touchmove={() => manual = true} role="region" aria-label="同步歌词">
    {#each lines as line, i}
      <div aria-current={active === i ? "true" : undefined}>
        {line.words}
        {#if line.translation}<small>{line.translation}</small>{/if}
      </div>
    {/each}
  </div>
  {#if manual}
    <button class="fm-follow" on:click={() => manual = false}><LocateFixed size={15}/>跟唱</button>
  {/if}
{:else}
  <div class="fm-interlude">
    <AudioLines size={24}/>{status}
    {#if status === "歌词暂时失联"}
      <button aria-label="重试歌词" title="重试歌词" on:click={() => load(id)}><RotateCw size={17}/></button>
    {/if}
  </div>
{/if}

<style>
  .fm-lyrics {
    height: 100%; position: relative; overflow: auto; overscroll-behavior: contain;
    scrollbar-width: none; text-align: center; font-size: 14px; color: #776678;
    mask-image: linear-gradient(transparent, black 16% 84%, transparent);
  }
  .fm-lyrics::before, .fm-lyrics::after { content: ""; display: block; height: 50%; }
  .fm-lyrics div { padding: 7px 5px; line-height: 1.45; overflow-wrap: anywhere; }
  .fm-lyrics small { display: block; font-size: 13px; }
  [aria-current] { color: #9e254d; font-weight: 900; font-size: 16px; background: #ffe6ed; border-radius: 6px; }
  .fm-follow { position: absolute; right: 4px; bottom: 3px; background: #ffda5e; padding: 4px 8px; border: 1px solid; border-radius: 6px; }
  .fm-interlude { height: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; color: #67556b; font-size: 14px; }
  @media (prefers-reduced-motion: no-preference) { .fm-lyrics { scroll-behavior: smooth; } }
</style>
