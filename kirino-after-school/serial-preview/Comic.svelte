<script>
  import { tick, onMount } from 'svelte';
  import Back from 'lucide-svelte/icons/arrow-left';
  import Search from 'lucide-svelte/icons/search';
  import DateIcon from 'lucide-svelte/icons/calendar-days';
  import PhoneIcon from 'lucide-svelte/icons/smartphone';
  import Settings from 'lucide-svelte/icons/sliders-horizontal';
  import Plus from 'lucide-svelte/icons/circle-plus';
  import Smile from 'lucide-svelte/icons/smile';
  import Pin from 'lucide-svelte/icons/pin';
  import Down from 'lucide-svelte/icons/chevron-down';
  import Bubble from './Bubble.svelte';
  import Reply from './Reply.svelte';
  import Phone from './Phone.svelte';
  import Charm from './Charm.svelte';
  import Panel from './Panel.svelte';
  import { day, chapter, lookup, session, save, switchTo, visible, loaded, loadOlder, loadDate } from './story.js';
  import { people, rooms } from './samples.js';
  import { paginate, reader } from './timeline.js';
  export let graph, locate, send, favorite, leave, sky, toast, fail;
  let history, port, back, reply, panel, dock=false, highlight, fade, active=false;
  let index=Math.max(0,$session.data[$session.key].events.length-34), following=true, origin, first, delay=0, typing=false, expiry, epoch=0;
  let loading=false;
  $: key=$session.key;
  $: account=$session.account;
  $: room=$session.data[key];
  $: user=$session.users[account][key];
  $: events=loaded(room);
  $: pin=lookup(room,room.pin);
  $: book=paginate(events,user.bookmark);
  // A page boundary must not start halfway through a shared avatar.
  $: start=groupStart(book.rows,index);
  function groupStart(rows,i) {
    while(i>0 && rows[i]?.joined) i--;
    return i;
  }

  $: unread=events.slice(events.findIndex(m=>m.id===user.read)+1).filter(visible).length;
  $: root=graph.nodes.get('A1');
  $: previous=book.days.filter(m=>day(m.time)<day(first?.time??events.at(-1).time)).at(-1);
  function read(point) {
    first=events.find(m=>m.id===point.id);
    following=point.following;
    user.reading={...point,index};
    if(following && active && !document.hidden && !panel?.opened() && user.read!==events.at(-1).id) {
      user.read=events.at(-1).id;
      save();
    }
  }
  onMount(()=>{
    port=reader(history,read,more);
    return ()=>{ port.destroy(); clearTimeout(fade); clearTimeout(expiry); };
  });
  async function more() {
    if(loading||!index || !room.loadedIds?.length || room.loadedIds[0]===room.events[0]?.id) return;
    loading=true;
    const point=port.point;
    const generation=epoch;
    const oldLength=events.length;
    loadOlder(key,36);
    await tick();
    index += Math.max(0,events.length-oldLength);
    if(generation===epoch) port.restore(point);
    loading=false;
  }
  export function pause() {
    active=false; port.pause(); save();
  }
  export function reset() {
    epoch++; origin=null; dock=false; typing=false; highlight=null;
    delay=0; index=Math.max(0,events.length-34); first=null; following=true; clearTimeout(expiry);
  }
  export function follow() {
    const {account,key,users}=$session;
    users[account][key].reading=null;
  }
  export async function resume(focus=true) {
    const point=user.reading;
    const idx=events.findIndex(m=>m.id===point?.id);
    index=Math.max(0,Math.min(events.length-34,point?.index??Infinity,idx<0?Infinity:idx-3));
    active=true;
    await tick();
    if(!active) return;
    if(focus) back.focus({preventScroll:true});
    port.resume(point || {following:true});
  }
  function change(k,a=account) {
    if(k===key && a===account) return;
    pause(); reset(); fail=false;
    switchTo(k,a);
    tick().then(()=>resume());
  }
  function mark(id) {
    highlight=id;
    clearTimeout(fade);
    fade=setTimeout(()=>highlight=null,2600);
  }
  export async function jump(id,offset) {
    const i=events.findIndex(m=>m.id===id);
    if(i<0 || (!visible(events[i]) && offset===undefined)) return toast('这条消息已不可用');
    const from=port.point;
    index=Math.max(0,Math.min(index,i-5));
    await tick();
    const row=history.querySelector('#'+CSS.escape(id));
    if(!row) return toast('没有找到这条消息');
    const bounds=history.getBoundingClientRect(), box=row.getBoundingClientRect();
    const inView=box.top>=bounds.top && box.bottom<=bounds.bottom;
    if(offset===undefined && !inView && from.id && !from.following && !origin) origin=from;
    if(offset!==undefined || !inView) port.restore({id,offset:offset??Math.max(14,(bounds.height-box.height)/2)});
    row.focus({preventScroll:true});
    mark(id);
  }
  function latest() {
    if(!following) origin=port.point;
    port.restore({following:true});
  }

  async function dateLocate(date) {
    const result=loadDate(key,date);
    if(!result.found) return toast('这天没有聊天记录');
    await tick();
    const target=result.events.find(event => visible(event) && day(event.time)===date);
    if(target) locate(target.id);
  }
  export function sent(id) {
    latest();
    mark(id);
    if(dock && !wide) dock=false;
    if(!dock) reply.focus();
  }
  function goBack() {
    const point=origin; origin=null;
    jump(point.id,point.offset);
  }
  function action(name,m) { panel.open(name,m); }
  function showTyping() {
    typing=true;clearTimeout(expiry);
    expiry=setTimeout(()=>typing=false,4500);
  }
  export function dismiss() {
    if(!dock) return false;
    dock=false; return true;
  }
  function toggle() {dock=!dock}
  let wide=window.innerWidth>=1100;
  function resize() {
    if(wide && window.innerWidth<1100) dock=false;
    wide=window.innerWidth>=1100;
  }
  function focusInput(){tick().then(()=>reply.focus())}
</script>
<svelte:window on:resize={resize}/>
<svelte:document on:visibilitychange={()=>{if(active&&!document.hidden) port.restore()}}/>
<header class="bar">
  <div class="barinner">
    <button class="back" aria-label="回博客" bind:this={back} on:click={leave}><Back size={19}/><span>回博客</span></button>
    <button class="room" on:click={()=>action('切换茶室')}><img src="/cup.svg" alt=""/>{rooms[key].name}<Down size={16}/></button>
    <button class="online" on:click={()=>action('在线茶友')}><i></i>{rooms[key].members.length} 人在线</button>
    <div class="tools">
      <button title="搜索" aria-label="搜索" on:click={()=>action('搜索')}><Search size={20}/></button>
      <button title="日期定位" aria-label="日期定位" on:click={()=>action('每日一话')}><DateIcon size={20}/></button>
      <button class="mobilephone" aria-label="翻盖机" title="翻盖机" aria-pressed={dock} on:click={toggle}><PhoneIcon size={20}/></button>
      <button class="settings" title="阅读设置" aria-label="阅读设置" on:click={()=>action('阅读设置')}><Settings size={20}/></button>
      <button class="account" aria-label="演示账号" on:click={()=>action('演示账号')}><img src={people[account].avatar} alt={people[account].name}/></button>
      <Charm stars={user.stars} {sky}/>
    </div>
  </div>
</header>
<div class="workspace" class:withphone={dock}>
  <div class="column">
    {#if room.notice || pin}
      <button class="announcement" on:click={()=>action('茶室公告')}>
        <Pin size={15}/><b>{pin?'置顶':'公告'}</b><span>{pin?.body||room.notice}</span><Down size={14}/>
      </button>
    {/if}
    <div class="scrollarea">
      <div class="history" class:plain={$session.mode==='plain'} bind:this={history} role="region" aria-label={rooms[key].name+'聊天记录'}>
        <div class="comic" class:hasreturn={origin}>
          {#if start}<button class="load" on:click={more}>↑ 再往前读 36 条</button>
          {:else}<div class="begin">· 茶会从这里开始 ·</div>{/if}
          {#each book.rows.slice(start) as row,i (rooms[key].id+row.m.id)}
            {#if row.start || (i===0 && !row.m.kind)}
              <button class="chapter" on:click={()=>action('每日一话')}>{chapter(row.m.time)}</button>
            {/if}
            {#if row.m.id==='A3' && root && !row.m.kind}
              <div class="sunset"><div>32 天后<span>{root.group.members.length-1} 条后续 · {root.neighbors.filter(s=>s.parent===root).length} 条直接回复</span></div></div>
            {/if}
            <Bubble {row} {graph} stars={user.stars} {highlight} {favorite} {locate} {action} {account} {delay} {sky}/>
          {/each}
        </div>
      </div>
      <div class="float">
        {#if origin}<button on:click={goBack}>↶ 返回历史</button>{/if}
        {#if !following}<button on:click={()=>latest()}>{unread?unread+' 条新消息':'回最新'} ↓</button>{/if}
      </div>
    </div>
    <footer>
      {#if typing}<div class="typing" role="status">阿澄正在输入…</div>{/if}
      <Reply bind:this={reply} {send} {locate}>
        <button type="button" class="plus" title="附件与语气" aria-label="附件与语气" on:click={()=>action('附件与语气')}><Plus size={23}/></button>
        <button type="button" class="smile" title="贴纸" aria-label="贴纸" on:click={()=>action('贴纸')}><Smile size={23}/></button>
      </Reply>
    </footer>
  </div>
  {#if dock}
    <div class="side">
      <Phone folded={false} pulse={false} openPhone={toggle} closePhone={toggle} enter={toggle} dock {send} {sky} {locate}/>
    </div>
  {/if}
</div>
<Panel bind:this={panel} {room} {user} {account} roomKey={key} days={book.days} {previous} {change} {locate} {dateLocate}
  {toast} {focusInput} {showTyping} bind:fail bind:delay {epoch} {toggle} {latest} {sky}/>
