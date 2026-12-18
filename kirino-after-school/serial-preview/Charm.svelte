<script>
  export let stars, sky, pulse=false;
</script>

<button class="charm" class:pulse on:click={sky} aria-label={'打开夜空，已收藏 '+stars.length+' 条'} title="打开夜空">
  <span class="cord"></span>
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path d="M23 4Q25 1 27 6L32 16 44 18Q48 19 44 23L36 31 38 43Q38 47 34 45L24 39 12 45Q8 46 9 42L11 30 3 22Q0 18 5 17L17 15Z" fill="#ffcf54" stroke="#292433" stroke-width="3" stroke-linejoin="round"/>
    <path d="M9 21L19 19 23 11" fill="none" stroke="#fff7c2" stroke-width="3.5" stroke-linecap="round"/>
  </svg>
  <span class="skyname">夜空{stars.length ? ' · '+stars.length : ''}</span>
</button>
