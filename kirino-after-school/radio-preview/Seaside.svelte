<script>
  export let phase, listeners, listening, paused;
  // Keep the skyline and rails in one coordinate system, even on short screens.
  const lights = [0, 1, 2, 3, 4, 5, 6, 7];
  const blocks = [[0,62,16],[16,56,13],[28,70,10],[39,58,17],[54,49,13],[69,54,11],[82,48,17],[105,43,12],[126,39,8],[258,45,14],[274,49,17],[292,60,10],[303,53,18]];
  const stars = Array.from({length:64}, (_,i)=>[(47*i+12)%319,(31*i*i+7*i+1)%258-168]);
  $: night = phase === 3;
  $: seats = Math.max(listeners, listening ? 1 : 0);
</script>

<svg class="coast" class:night class:paused viewBox="0 0 320 202" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="bay" x2="0" y2="1">
      <stop stop-color="var(--ripples)"/><stop offset="1" stop-color="var(--deep)"/>
    </linearGradient>
    <linearGradient id="carriage" x2="0" y2="1">
      <stop stop-color="#ffd6a6"/><stop offset=".66" stop-color="#fff1c9"/><stop offset=".68" stop-color="#ed8565"/><stop offset="1" stop-color="#bb4852"/>
    </linearGradient>
    <pattern id="sleepers" width="12" height="8" patternUnits="userSpaceOnUse">
      <path d="M0 0l5 8" stroke="#796076" stroke-width="4"/>
    </pattern>
    <pattern id="town" width="6" height="7" patternUnits="userSpaceOnUse">
      <path d="M0 2h3" stroke="var(--windows)" stroke-width="2"/>
    </pattern>
    <g id="insulator" fill="none" stroke="currentColor" stroke-width="1.7">
      <path d="M-19 0h38m-30-5v6m22-6v6M-15 0L0 13 15 0"/>
      <path d="M-13-4h4m18 0h4" stroke-width="3"/>
    </g>
  </defs>
  {#if night}
    {#each stars as [x,y],i}<circle cx={x} cy={y} r={i%4===1?1.1:.55} fill="#fdf3cb" opacity={.5+i%5/10}/>{/each}
    <path class="meteor" d="M0 0l48 -23" stroke="#fff9d7" stroke-linecap="round" stroke-width="1.4"/>
  {/if}
  <g class="clouds" fill="var(--cloud)">
    <path d="M-40 2Q-5 -7 11 20q20 -7 29 11 13 -2 20 9l37 4 -137 2zM136 35l37 -4 21 3zM155 21l27 -5q5 -12 20 -8 7 -14 29 -9 12 -22 35 -14 28 -17 46 7 29 -5 39 20z"/>
    <path opacity=".8" d="M257 57q6 -12 20 -11 11 -20 36 -12 16 -18 45 -7v33H223zM60 55l61 -3 -21 5zM4 64l43 1 -18 3z"/>
  </g>
  <g transform={night?'translate(236 41)':'translate(233 68)'}>
    <circle r="30" fill="#fff7c9" opacity=".15"/><circle r="23" fill="#ffedaf" opacity=".22"/>
    <circle r="18" fill="#fff8ce"/>
    {#if night}<path fill="#ded9c6" opacity=".65" d="M-13 -4a4 4 0 1 0 8 0 4 4 0 1 0-8 0M3 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/>{/if}
  </g>
  <path fill="var(--far)" d="M0 43l24 7 12 -3 26 14 16 -4 54 24 30 2 26 12 24 -4 24 6 34 -14 23 -2 27 -17v47H0Z"/>
  <path fill="var(--deep)" opacity=".68" d="M0 65l72 1 40 17 33 4 23 11 32 4h34l52 -12 34 -12v31H0z"/>
  <path fill="url(#bay)" d="M0 103h320v66H0z"/>
  <g class="glitter" stroke="var(--shine)" fill="none" stroke-linecap="round">
    {#each Array(15) as _,i}
      <path d={'M'+(212+i*13%18-i*.56)+' '+(105+i*3.3)+'h'+(27+i*19%21)} stroke-width={i%3+0.4} opacity={1-i*.045}/>
    {/each}
    <path d="M64 111h64m10 0h12m-68 12h33m65 2h15m-45 10h48m74-19h17m-26 24h38M20 139h31m7 0h15" opacity=".6"/>
  </g>
  <g fill="var(--town)">
    {#each blocks as [x,h,w]}
      <rect {x} y={137-h} width={w} height={h-26}/>
      <rect x={x+2} y={140-h} width={w-4} height={h-34} fill="url(#town)"/>
    {/each}
    <path d="M0 103l82 5 57 2 36 5H0zm245 10 75-7v9z"/>
  </g>
  <path d="M0 159h320v43H0Z" fill="#2e2947"/>
  <g stroke="#423350" fill="none">
    <path d="M0 32Q112 57 297 12l23 -9M0 44Q126 71 298 28l26 -11M0 52Q136 84 321 44M0 84l320 -6" stroke-width="1.2"/>
    <path d="M0 93L320 86M70 65v26m133-30v28m59 -35v34"/>
  </g>
  <g class="train" class:departing={!seats} style:--shade={night?'.77':'1'}>
    <path d="M111 115l17 -15 -25 -9 24 -1 -23 11 15 13" fill="none" stroke="#423350" stroke-width="2"/>
    <g stroke="#382940" stroke-width="1.6" stroke-linejoin="round">
      <path fill="#51425c" d="M33 116h223v11H33zM51 154h26v10H51zm181 0h26v10h-26z"/>
      <path fill="#877384" d="M65 116v-7h45v7m55 0v-7h53v7"/>
      <path fill="url(#carriage)" d="M30 116h228q14 0 16 14l2 17 -5 12H29z"/>
      <path fill="#c85252" d="M30 116h229q6 0 10 6H30z"/>
      <path d="M30 150h244" stroke="#ffdb91" stroke-width="2"/>
      <path fill="#46415d" d="M251 126h19l3 16h-22z"/>
      <path fill="#fff4b5" d="M259 150h13v5h-13z"/>
      {#each [35,132,228] as x}
        <g transform={'translate('+x+' 122)'}>
          <rect width="18" height="35" rx="1" fill="#e09070"/>
          <path d="M9 0v35"/><path fill="#59495c" d="M3 4h4v15H3zm8 0h4v15h-4z"/>
        </g>
      {/each}
      {#each lights as i}
        <g transform={'translate('+(58+i*18+(i>=4?24:0))+' 126)'}>
          <rect width="15" height="16" rx="2" fill={i<seats?'#ffeb91':'#4c4969'}/>
          {#if i<seats}
            <path d="M1 2h13" stroke="#fffcde" stroke-width="2"/>
            <g fill="#694753" stroke="none"><circle cx={i%2?6:9} cy="10" r="3"/><path d="M2 16q5 -8 11 0"/></g>
          {:else}
            <path d="M2 9l6 -7m-3 9 8 -9" stroke="#777192"/>
          {/if}
        </g>
      {/each}
    </g>
    <path fill="#fff6b4" opacity=".33" d="M271 151l44 -7v16l-44 -6z"/>
  </g>
  <path stroke="#e1a090" stroke-width="2" d="M0 164h320"/>
  <path fill="url(#sleepers)" d="M0 166h320v7H0z"/>
  <g color="#352d4a">
    <path stroke="currentColor" stroke-width="5" d="M298 1v179M12 29v151"/>
    <use href="#insulator" x="298" y="16"/><use href="#insulator" x="298" y="33"/><use href="#insulator" x="12" y="49"/>
    <path fill="none" stroke="currentColor" stroke-width="2" d="M298 64l-29 21h48M12 76l24 16H0"/>
    <path fill="#211f39" d="M0 149l13 8 9 -2 18 15 32 -4 15 8 130 6 41 -9 16 2 27 -18 19 2v48H0Z"/>
  </g>
</svg>

<style>
  .coast { position:absolute; width:100%; height:min(88%,63.125cqw); bottom:0; left:0; overflow:visible; pointer-events:none }
  .train { transition:transform 1.65s cubic-bezier(.16,.68,.24,1); filter:brightness(var(--shade)) }
  .departing { animation:last-train 42s ease-in-out infinite }
  .clouds { animation:drift 38s linear infinite alternate }
  .meteor { animation:shoot 27s linear infinite; opacity:0 }
  .glitter { animation:reflection 4s ease-in-out infinite alternate }
  .paused * { animation-play-state:paused }
  @keyframes last-train {
    0%,68% { transform:translateX(0) }
    79%,86% { transform:translateX(320px) }
    86.01% { transform:translateX(-310px) }
    100% { transform:translateX(0) }
  }
  @keyframes drift { from { transform:translateX(-14px) } to { transform:translateX(23px) } }
  @keyframes reflection { to { opacity:.55; transform:translateX(-4px) } }
  @keyframes shoot {
    0%,80% { transform:translate(260px,-42px); opacity:0 }
    81% { opacity:.9 }
    84%,100% { transform:translate(71px,54px); opacity:0 }
  }
</style>
