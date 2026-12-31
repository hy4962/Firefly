<script>
  import Star from 'lucide-svelte/icons/star';
  import Reply from 'lucide-svelte/icons/reply';
  import More from 'lucide-svelte/icons/ellipsis';
  import Music from 'lucide-svelte/icons/music-2';
  import { clock, day } from './story.js';
  import { people, tones } from './samples.js';
  import Photo from './Photo.svelte';
  import Lamplight from './Lamplight.svelte';
  import { onDestroy } from 'svelte';
  export let row, graph, stars, highlight, favorite, locate, action, account, delay, sky;
  export let live = null;
  function insert(node, value) {
    function update(next) { node.replaceChildren(next()); }
    update(value);
    return { update };
  }
  $: m=row.m;
  $: node=graph.nodes.get(m.id);
  $: parent=node?.parent?.m;
  $: saved=stars.includes(m.id);
  $: gap=parent?(Date.parse(day(m.time).replaceAll('.','-'))-Date.parse(day(parent.time).replaceAll('.','-')))/86400000:0;
  $: media=m.photo||m.sticker;
  $: text=media?m.body.split('\n').slice(1).join('\n'):m.body;
  $: scene=m.id==='A3' && !m.kind;
  let press;
  const cancel=()=>clearTimeout(press);
  function hold(e) {
    if(e.pointerType==='mouse'||e.target.closest('button,pre')||m.kind) return;
    cancel();
    press=setTimeout(()=>{if(!window.getSelection()?.toString()) action('消息操作',m)},580);
  }
  onDestroy(cancel);
</script>
{#if row.bookmark}<div class="bookmark"><span class="pins"></span>从这里继续阅读</div>{/if}
<div role="group" id={m.id} data-event={m.id} tabindex="-1" class:target={highlight===m.id} class:scene
  data-paper={m.paper} style:--span={row.span} class:stickerPanel={live && m.sticker} class:savedPanel={live && saved}
  class:opening={m.id==='A1'&&!m.kind} class:joined={row.joined} class:system={m.kind} class="event"
  on:pointerdown={hold} on:pointerup={cancel} on:pointermove={cancel} on:pointercancel={cancel}>
  {#if m.kind}
    <span class:erased={m.kind==='redacted'}>{m.body}</span>
  {:else}
    {#if m.id==='A1'}<div class="drawing"></div>{/if}
    <div class="entry" class:mine={m.sender===account}>
      {#if !row.joined}
        <button class="who" aria-label={'资料：'+m.name} on:click={()=>action('茶友名片',m)}>
          {#if live}<span use:insert={()=>live.avatar(m)}></span>{:else}<img class="avatar" src={people[m.sender].avatar} alt="">{/if}
        </button>
      {/if}
      <div class="stack">
        {#if !row.joined}
          <div class="meta"><b>{m.sender==='me' && account!=='me'?'房主':m.name}</b><time>{clock(m.time)}{m.edited?' · 已编辑':''}</time>
            {#if m.mentions?.includes(account)}<small>提到我</small>{/if}
          </div>
        {/if}
        <div class="say">
          <div class="content">
            {#if parent}
              <div class="reference" class:memoryref={gap>0}>
                <button class="truncate" on:click={()=>locate(parent.id)} title={'原文现场：'+parent.body}>
                  {gap>0?(gap===1?'昨天':gap+' 天前')+' · ':'↩ '}{parent.name}：{parent.body}
                </button>
                {#if gap>0}<button on:click={e=>sky(e,m.id)}>看回声</button>{/if}
              </div>
            {:else if m.reply}<small>原消息已撤回或不在最近记录中</small>{/if}
            {#if live}
              <div class="rich" use:insert={()=>live.bodyOf(m.original)}></div>
            {:else}
            {#if media}
              <Photo {media} sticker={!!m.sticker} open={()=>action('查看图片',m)} {delay}/>
            {/if}
            {#if m.song}
              <button class="song" on:click={()=>action('歌曲详情',m)}>
                <Music size={24}/><span><small>{m.song.queue?'排队点歌':'分享'} · {m.song.to==='me'?(account==='me'?'给你':'给房主'):m.song.to}</small>
                <b>{m.song.title} / {m.song.artist}</b>{m.song.note}</span>
              </button>
            {:else if text}
              <div class="bubble" data-tone={tones[m.tone]||'普通'}>
                {#if m.tone}<small>{tones[m.tone]}</small>{/if}
                {#each text.split('```') as part,i}{#if i%2}<pre>{part.trim()}</pre>{:else}{part}{/if}{/each}
              </div>
            {/if}
            {/if}
          </div>
          <div class="actions">
            <button class="quick" aria-label={'回复：'+m.name} title="回复" on:click={()=>action('回复',m)}><Reply size={18}/></button>
            <button class="keep" aria-label={(saved?'取消收藏':'收藏')+'：'+m.body} aria-pressed={saved} title={saved?'取消收藏':'收藏到夜空'} on:click={e=>favorite(m.id,e.currentTarget)}>
              <Star size={19} fill={saved?'#ffc45d':'none'}/>
            </button>
            <button class="more" aria-label={'更多：'+m.name} title="更多" on:click={()=>action('消息操作',m)}><More size={19}/></button>
          </div>
        </div>
        {#if live && node?.directReplies}
          <button class="conversation" on:click={()=>live.discuss(m.id)} title="看这段对话">
            <Reply size={14}/>{node.directReplies} 条回复
          </button>
        {/if}
        {#if live && m.seen?.length}<div use:insert={()=>live.receiptRow(m.seen)}></div>{/if}
      </div>
    </div>
    {#if scene}<Lamplight lit={stars.some(id=>graph.nodes.get(id)?.group===graph.nodes.get(m.id)?.group)}/>{/if}
  {/if}
</div>
