<script>
  import { tick } from 'svelte';
  import X from 'lucide-svelte/icons/x';
  import { session, chime, pin, retract, save, revoke, simulate, lookup, visible, day, clock, chapter, saveDiscussion, search as searchHistory } from './story.js';
  import { people, rooms, stickers, photos, tones } from './samples.js';
  export let room,user,account,roomKey,days,previous,change,locate,dateLocate,toast,focusInput,showTyping,fail,delay,epoch,toggle,latest,sky;
  let dialog, title='', item, query='', search, person, file, date, upload=0, filter='全部';
  $: draft=user.draft;
  $: pinned=lookup(room,room.pin);
  $: matches=title!=='搜索' ? [] : searchHistory(roomKey, query, { media: filter==='图片' ? 'image' : undefined })
    .filter(m=>filter!=='收藏' || user.stars.includes(m.id)).slice().reverse();
  export function opened(){return dialog?.open}
  export async function open(name,m) {
    item=m;
    if(name==='回复') return reply(m);
    if(name==='茶友名片') person=m.sender;
    title=name;
    if(name==='搜索') { query='';filter='全部'; }
    if(name==='每日一话') date='';
    if(!dialog.open) dialog.showModal();
    await tick();
    dialog.scrollTop=0;
    if(name==='搜索') search?.focus();
  }
  function clear() {title='';item=null; person=null; query='';}
  function close() {dialog.close();clear()}
  function run(fn) {
    // Resolve the selected message before clearing the dialog's transient state.
    dialog.close(); fn(); clear();
  }
  function reply(m,force=false) {
    if(!force && draft.reply && draft.reply!==m.id) return open('替换引用？',m);
    draft.reply=m.id; save(); run(focusInput);
  }
  function mention(id) {
    draft.mentions=[...new Set([...draft.mentions,id])];
    draft.text+='@'+people[id].name+' ';
    save(); run(focusInput);
  }
  function attach(media,sticker=false) {
    revoke(draft.photo);
    delete draft.sticker; delete draft.photo;
    draft[sticker?'sticker':'photo']=media;
    save(); run(focusInput);
  }
  async function pick(e) {
    const selected=e.target.files[0]; e.target.value='';
    if(!selected) return;
    if(!/^image\/(png|jpeg|gif|webp|avif)$/.test(selected.type)||selected.size>12*1024*1024) {
      run(()=>toast('请选择 12 MB 以内的常用图片')); return;
    }
    const token=++upload, generation=epoch;
    const src=URL.createObjectURL(selected), image=new Image();
    image.src=src;
    try {
      await image.decode();
      if(token!==upload || generation!==epoch || !dialog.open || title!=='附件与语气') return URL.revokeObjectURL(src);
      attach({src,w:image.naturalWidth,h:image.naturalHeight,alt:selected.name});
    } catch {
      URL.revokeObjectURL(src);
      if(token===upload && generation===epoch) run(()=>toast('无法读取图片，请重新选择'));
    }
  }
  async function copy(text) {
    try {await navigator.clipboard.writeText(text); toast('已复制原文');}
    catch {toast('无法访问剪贴板，请长按选择原文');}
  }
  function setting(k,v) {$session[k]=v;save()}
  function sound() {
    setting('sound',!$session.sound);
    if($session.sound) chime();
  }
  function chooseDate() {
    const target=days.find(m=>day(m.time).replaceAll('.','-')===date);
    if(target) run(()=>locate(target.id));
    else if(dateLocate) run(()=>dateLocate(date));
  }
</script>
<dialog bind:this={dialog} aria-label={title} class:viewer={title==='查看图片'} on:close={()=>{upload++; if(!dialog.open)clear()}}>
  <header><strong>{title}</strong><button aria-label="关闭" on:click={close}><X size={20}/></button></header>
  <div class="sheet">
    {#if title==='切换茶室'}
      {#each Object.entries(rooms) as [key,r]}
        <button aria-pressed={roomKey===key} on:click={()=>run(()=>change(key))}>{r.name} · {r.scope}
          {#if $session.users[account][key].draft.text || $session.users[account][key].draft.reply}<small>有草稿</small>{/if}
        </button>
      {/each}
      <button on:click={()=>open('在线茶友')}>在线茶友 · {rooms[roomKey].members.length}</button>
      <button on:click={()=>open('演示账号')}>账号 · {people[account].name}</button>
    {:else if title==='在线茶友' || title==='提及茶友'}
      {#each rooms[roomKey].members as id}
        <button on:click={()=>title==='在线茶友'?open('茶友名片',{sender:id}):mention(id)}>
          <img class="avatar" src={people[id].avatar} alt=""/>{people[id].name} · {people[id].site}
        </button>
      {/each}
    {:else if title==='茶友名片'}
      <img class="portrait" src={people[person].avatar} alt=""/>
      <b>{people[person].name} · {people[person].site}</b>
      <p>@{person} · {people[person].role||'茶友'}</p>
      <button on:click={()=>mention(person)}>@ 提及这位茶友</button>
    {:else if title==='演示账号'}
      <p>本地样例 · 草稿、阅读位置和收藏按账号分开</p>
      {#each ['me','moon'] as id}
        <button aria-pressed={account===id} on:click={()=>run(()=>change(roomKey,id))}>{people[id].name} · {people[id].role||'茶友'} (@{id})</button>
      {/each}
    {:else if title==='消息操作'}
      {@const m=item}
      <p class="excerpt">{m.name} · {clock(m.time)}　{m.body}</p>
      <button on:click={()=>reply(m)}>回复</button>
      <button on:click={()=>mention(m.sender)}>@ {m.name}</button>
      <button on:click={()=>run(()=>copy(m.body))}>复制原文</button>
      <button on:click={e=>{sky(e,m.id);close()}}>看回声</button>
      <button disabled={account!=='me'} on:click={()=>run(()=>pin(m.id))}>{room.pin===m.id?'取消置顶':'置顶'}{account!=='me'?' · 仅房主':''}</button>
      {#if m.sender===account || account==='me'}<button class="danger" on:click={()=>open('撤回消息？',m)}>撤回</button>{/if}
    {:else if title==='撤回消息？'}
      {@const id=item.id}
      <p>撤回后，引用和收藏中的原文也会消失。</p>
      <button class="danger" on:click={()=>run(()=>retract(id))}>确认撤回</button>
    {:else if title==='替换引用？'}
      <p>已引用：{lookup(room,draft.reply)?.body}</p><p>改为：{item.body}</p>
      <button on:click={()=>reply(item,true)}>替换引用，保留文字</button><button on:click={close}>返回原稿</button>
    {:else if title==='茶室公告'}
      <p>{room.notice}</p>
      {#if pinned}<button on:click={()=>run(()=>locate(pinned.id))}>置顶 · {pinned.body}</button>{/if}
    {:else if title==='查看图片'}
      {@const media=item.photo||item.sticker}
      <img class="zoom" src={media.src} alt={media.alt}/><p>{media.alt}</p>
    {:else if title==='歌曲详情'}
      <b>♫ {item.song.title} / {item.song.artist}</b><p>{item.body}</p>
      <p>{item.song.queue?'排队点歌券':'仅分享'} · 本地预览，不播放音乐。</p>
    {:else if title==='搜索'}
      <input type="search" aria-label="搜索本房消息" placeholder="搜索本房的原文或昵称" bind:this={search} bind:value={query}/>
      <div class="choices">{#each ['全部','图片','收藏'] as f}<button aria-pressed={filter===f} on:click={()=>filter=f}>{f}</button>{/each}</div>
      <p>{rooms[roomKey].name} · {matches.length} 条 · 已查历史索引</p>
      {#each matches as m (m.id)}
        <button class="result" on:click={()=>run(()=>locate(m.id))}><small>{day(m.time)} · {m.name}</small><span>{m.body}</span></button>
      {/each}
    {:else if title==='每日一话'}
      <p>上海时间 · 已载入日期优先，空白日期会查历史索引</p>
      <input type="date" aria-label="按日期查找" bind:value={date} on:change={()=>tick().then(chooseDate)}/>
      {#if date && !days.some(m=>day(m.time).replaceAll('.','-')===date)}<p>这天没有聊天记录</p>{/if}
      <div class="choices"><button disabled={!previous} on:click={()=>run(()=>locate(previous.id))}>上一活跃日</button><button on:click={()=>run(()=>latest())}>回最新</button></div>
      {#each [...days].reverse() as m}<button on:click={()=>run(()=>locate(m.id))}>{chapter(m.time)}</button>{/each}
    {:else if title==='阅读设置'}
      <div class="choices">
        <button aria-pressed={$session.mode==='comic'} on:click={()=>setting('mode','comic')}>漫画</button>
        <button aria-pressed={$session.mode==='plain'} on:click={()=>setting('mode','plain')}>普通聊天</button>
      </div>
      <button aria-pressed={$session.dark} on:click={()=>setting('dark',!$session.dark)}>深色纸张</button>
      <button aria-pressed={$session.sound} on:click={sound}>来信提示音 · {$session.sound?'开':'关'}</button>
      <button class="phoneoption" on:click={()=>run(toggle)}>打开翻盖机</button>
      <button on:click={()=>open('演示账号')}>演示账号 · {people[account].name}</button>
      <button on:click={()=>open('本地演示')}>本地演示</button>
    {:else if title==='本地演示'}
      <button on:click={()=>run(()=>simulate('batch'))}>追加 20 条来信</button>
      <button on:click={()=>run(()=>simulate('midnight'))}>跨午夜</button>
      <button on:click={()=>run(showTyping)}>阿澄正在输入</button>
      <button aria-pressed={fail} on:click={()=>{fail=!fail;close()}}>下次发送失败</button>
      <button aria-pressed={!!delay} on:click={()=>{delay=delay?0:3200;close()}}>慢图片 · 3.2 秒</button>
      <button disabled={roomKey!=='lobby'||!lookup(room,'A2')} on:click={()=>run(()=>saveDiscussion('A2'))}>保存 A2 讨论 · 仅当前账号</button>
      <button disabled={roomKey!=='lobby'||!user.discussions?.A2||!!lookup(room,'A6')} on:click={()=>run(()=>simulate('branch'))}>投递 A6 · 保存讨论后可用</button>
    {:else if title==='附件与语气'}
      <div class="choices">
        <button on:click={()=>file.click()}>本地图片</button><button on:click={()=>open('相册')}>相册</button>
        <button on:click={()=>open('贴纸')}>贴纸</button><button on:click={()=>open('提及茶友')}>@ 茶友</button>
      </div>
      <input hidden type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" bind:this={file} on:change={pick}/>
      <p>说话语气 · {rooms[roomKey].scope}</p>
      <div class="choices">{#each tones as tone,i}
        <button aria-pressed={draft.tone===i} on:click={()=>{draft.tone=i;save();run(focusInput)}}>{tone}</button>
      {/each}</div>
    {:else if title==='相册'||title==='贴纸'}
      <div class="gallery">{#each (title==='相册'?photos:stickers) as media}
        <button on:click={()=>attach(media,title==='贴纸')}><img src={media.src} alt={media.alt}/></button>
      {/each}</div>
    {/if}
  </div>
</dialog>
