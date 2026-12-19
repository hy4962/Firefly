<script>
  export let stars, sky, pulse=false, variant='star';
</script>

<button class="charm" class:pulse class:moon={variant==='moon'} class:shell={variant==='shell'} on:click={sky} aria-label={'打开夜空，已收藏 '+stars.length+' 条'} title="打开夜空">
  <span class="cord"></span>
  <svg viewBox="0 0 48 48" aria-hidden="true">
    {#if variant==='moon'}
      <path d="M32 5C21 7 14 16 16 27c2 11 12 16 23 13-8-3-12-9-11-17 1-8 6-14 12-18-2-1-5-1-8 0Z" fill="#f3e8d3" stroke="#292433" stroke-width="3"/>
    {:else if variant==='shell'}
      <path d="M8 29Q10 12 24 8q14 4 16 21-8 8-16 8T8 29Z" fill="#8bd9e2" stroke="#292433" stroke-width="3"/><path d="M24 9v27M13 16l11 20M35 16 24 36" fill="none" stroke="#fff" stroke-width="2"/>
    {:else}
      <path d="M23 4Q25 1 27 6L32 16 44 18Q48 19 44 23L36 31 38 43Q38 47 34 45L24 39 12 45Q8 46 9 42L11 30 3 22Q0 18 5 17L17 15Z" fill="#ffcf54" stroke="#292433" stroke-width="3" stroke-linejoin="round"/>
      <path d="M9 21L19 19 23 11" fill="none" stroke="#fff7c2" stroke-width="3.5" stroke-linecap="round"/>
    {/if}
  </svg>
  <span class="skyname">夜空{stars.length ? ' · '+stars.length : ''}</span>
</button>
