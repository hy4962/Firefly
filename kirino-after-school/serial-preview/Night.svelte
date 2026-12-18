<script>
  import { onMount } from 'svelte';
  import Back from 'lucide-svelte/icons/arrow-left';
  import Star from 'lucide-svelte/icons/star';
  import { clock, day } from './story.js';
  export let graph, stars, selected, locate, leave;
  const fixed = {A1:[34,45], A2:[12,72], A3:[62,62], A4:[82,25], A5:[90,54], A6:[14,27]};
  $: cluster=graph.nodes.get(selected).group.members;
  $: nodes=cluster.length<=12?cluster:cluster.slice(Math.max(0,Math.min(cluster.length-12,cluster.findIndex(n=>n.m.id===selected)-5))).slice(0,12);
  $: positions=Object.fromEntries(nodes.map(({m},i)=>[m.id,
    nodes.every(n=>fixed[n.m.id])?fixed[m.id]:
    nodes.length===1?[50,46]:[12+(i%4)*25,17+Math.floor(i/4)*31+(i%2)*10]]));
  let back;
  $: current = graph.nodes.get(selected).m;
  const dust = Array.from({length:152},(_,i)=>[
    (i*47.3 + Math.sin(i*3)*17+20)%100, (i*53.7+Math.cos(i)*24+30)%100, i%4
  ]);
  onMount(()=>back.focus({preventScroll:true}));
</script>
<section class="night" aria-label="夜空里的回声">
  <div class="dust" aria-hidden="true">{#each dust as dot}
    <i style:left={dot[0]+'%'} style:top={dot[1]+'%'} style:opacity={.25+dot[2]*.17}></i>
  {/each}</div>
  <header class="bar"><div class="barinner">
    <button class="back" bind:this={back} on:click={leave}><Back size={18}/>返回</button>
    <div>夜空里的回声</div><span>{nodes.length} 颗星</span>
  </div></header>
  <div class="moon"></div>
  <div class="chart">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {#each nodes as node}
        {#if node.parent && positions[node.parent.m.id]}
          {@const p=positions[node.m.id]}
          {@const q=positions[node.parent.m.id]}
          <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} vector-effect="non-scaling-stroke"
            stroke={node.m.id===selected || node.parent.m.id===selected?'#ffd18c':'#999bbd'} stroke-width="1.4"/>
        {/if}
      {/each}
    </svg>
    {#each nodes as node}
      {@const m=node.m}
      {@const saved=stars.includes(m.id)}
      <button class="point" class:saved class:chosen={selected===m.id} style:left={positions[m.id][0]+'%'} style:top={positions[m.id][1]+'%'}
        aria-pressed={selected===m.id} aria-label={(saved?'已收藏，':'')+m.name+'：'+m.body}
        on:click={()=>selected===m.id ? locate(m.id) : selected=m.id}>
        {#if saved}<Star size={27} fill="currentColor" strokeWidth={1.3}/>{:else}<span>✦</span>{/if}
        <small>{m.name}</small>
      </button>
    {/each}
  </div>
  <div class="memory" aria-live="polite">
    {#if stars.length>1}<button class="cycle" on:click={()=>selected=stars[(stars.indexOf(selected)+1)%stars.length]}>下一条收藏 →</button>{/if}
    <div>{current.name}　{day(current.time)}　{clock(current.time)}{stars.includes(selected)?'　★ 已收藏':''}</div>
    <p>{current.body}</p>
    <button class="key" on:click={()=>locate(selected)}>回到这一格 →</button>
  </div>
</section>
