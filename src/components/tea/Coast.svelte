<script lang="ts">
 export let night = false;
</script>

<svg class:night viewBox="0 0 360 222" fill="none" aria-hidden="true">
 <defs>
  <g id="chiba-car">
   <rect width="117" height="46" rx="4" fill="#fff3d9"/>
   <rect x="4" y="2" width="109" height="5" rx="2" fill="#c8c6b5"/>
   <path d="M0 31h117v8H0" fill="#ea7137"/>
   <path d="M0 39h117v3H0" fill="#3d9089"/>
   {#each [5,41,61,97] as x}
    <rect {x} y="11" width="15" height="16" rx="2" fill={night?'#ffe299':'#435b70'}/>
    <path d={'M'+x+' 21l10 -10h5l-15 15'} fill="#fff" opacity=".23"/>
   {/each}
   {#each [23,79] as x}
    <rect {x} y="9" width="15" height="36" rx="1" stroke="#8e8c79"/>
    <rect x={x+2} y="12" width="11" height="15" rx="1" fill="#455e6c"/>
    <path d={'M'+(x+7.5)+' 10v34'} stroke="#fff4de"/>
   {/each}
   <path d="M9 0v-4h31v4m37 0v-4h26v4M6 46v5h23v-5m60 0v5h20v-5" fill="#3b4b57"/>
  </g>
 </defs>
 <path fill={night?'#233759':'#82cbda'} d="M0 0h360v222H0z"/>
 <circle cx="268" cy="61" r="31" fill={night?'#fff5cb':'#fff4c7'}/>
 {#if night}
 <circle cx="256" cy="53" r="28" fill="#233759"/>
 {#each [18,38,58,92,131,175,222,301,319,335] as x}
 <circle {x} cy={10+x*7%69} r={x%3?1:2} fill="#fff2c8"/>
 {/each}
 {/if}
 <g fill={night?'#455a78':'#fff9eb'}>
  <path d="M-10 66Q2 44 23 50Q26 26 56 32Q78 8 108 25Q119 29 122 41Q153 39 155 57Q177 54 191 66Z"/>
  <path d="M222 88q11-12 28-10 9-13 28-10 7-19 27-15 19-28 40-12 13 0 24 8v39z"/>
  <path d="M125 78h90l-30 4h-60zM30 72h81l-19 5H14z"/>
 </g>
 <path d="M0 99l33-16 35 7 44-12 60 22 31 2 24-5 15 6 24-3 24-9 29 5 41-12v39H0" fill={night?'#485b72':'#78aeb1'}/>
 <path d="M0 110h360v62H0z" fill={night?'#345473':'#389eaf'}/>
 <path d="M233 113h53m-24 4h25m-51 5h33m-51 7h27m22 1h41m-65 6h41m-92-21h11m-45 6h28m117-5h47" stroke="#ffefc0" stroke-width="2"/>
 <path d="M0 113h120l35 6H0M321 106l39-8v18l-57-2z" fill="#386579"/>
 <path d="M0 142h360v80H0z" fill="#526b6d"/>
 {#each [0,38,67,108,138,166,314,344] as x,i}
  <g transform={'translate('+x+' '+(105+i*3%22)+')'}>
   <path d="M0 7h32v28H0" fill={i%2?'#e9d4ae':'#fdf3db'}/>
   <path d="M-6 10L3 0h25l9 10" fill={i%3?'#4b6271':'#bd6444'}/>
   <path d="M4 14h9v7H4zm16 0h8v7h-8z" fill="#577382"/>
  </g>
 {/each}
 <path d="M0 158h360v64H0z" fill="#253b47"/>
 <path d="M0 186h360v8H0z" fill="#506873"/>
 <g class="train">
  {#each [0,119,238,357,476] as x}
  <use href="#chiba-car" {x} y="134"/>
  {/each}
  <path d="M165 130l-17-10 17-8 17 8z" stroke="#334757" stroke-width="2"/>
 </g>
 <g stroke="#2b424c">
  <path d="M-5 2Q201 95 374 15M-5 9Q205 99 374 22M-4 63Q149 113 365 66M0 112H360"/>
  <path d="M51 -5v212m-2-204h4v195" stroke-width="5"/>
  <path d="M35 22h47M34 49h36m-18 65v-10h68" stroke-width="4"/>
  <path d="M54 65l18-43m-18 119l54-37m-33-87v6m-32-6v6" stroke-width="2"/>
  <path d="M173 42q6 0 9 5 4-6 9-6m10-11q5 0 7 3 2-4 6-4" stroke-width="2" stroke-linecap="round"/>
 </g>
 <path d="M0 198q7-25 26-8 13-18 29 2 27-7 29 10 25-17 45 3 29-10 38 6l84-8q18-27 42-11 21-30 36-10 10-13 31-9v49H0" fill="#204a46"/>
 {#each [5,27,42,68,85,117,286,312,335,355] as x}
 <circle {x} cy={191+x*11%24} r="3" fill="#ffc054"/>
 {/each}
</svg>

<style>
 svg{display:block;width:100%;overflow:hidden}
 .train{animation:coast 27s linear infinite;transform:translateX(-53px)}
 @keyframes coast{0%,26%{transform:translateX(-53px)}56%{transform:translateX(-610px)}56.01%,70%{transform:translateX(380px)}100%{transform:translateX(-53px)}}
 @media(prefers-reduced-motion:reduce){.train{animation:none}}
</style>