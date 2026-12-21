<script>
  import { tick, onMount } from 'svelte';
  import Mail from 'lucide-svelte/icons/mail';
  import Reset from 'lucide-svelte/icons/rotate-ccw';
  import Phone from './Phone.svelte';
  import Comic from './Comic.svelte';
  import Night from './Night.svelte';
  import RadioDesk from './RadioDesk.svelte';
  import { session, setup, save, receive as deliver, submit, resetAll, lookup, loaded, loadContext, nameStar, saveDiscussion, removeDiscussion } from './story.js';
  import { constellations } from './constellations.js';
  import { resetRadio } from './radio.js';

  export let sample;
  setup(sample);
  let page='blog', folded=true, phonePose='closed', phoneHidden=false, pulse=false, selected, beforeSky, skyScope='current', fail=false, radioOpen=false;
  let comic, pocket, launch, read, returnFocus, origin, notice='', timer;
  const narrow=matchMedia('(max-width: 760px)');
  $: room=$session.data[$session.key];
  $: user=$session.users[$session.account][$session.key];
  $: stars=user.stars;
  $: arrived=!!lookup($session.data.lobby,'A3');
  $: erased=!arrived && $session.data.lobby.events.some(m=>m.id==='A3');
  let lastEvents, lastLoadedKey='', graph;
  $: if(lastEvents!==room.events || lastLoadedKey !== room.loadedIds?.join('|')) {
    lastEvents=room.events;
    lastLoadedKey=room.loadedIds?.join('|') || '';
    graph=constellations(loaded(room));
  }
  onMount(()=>{
    const viewport=window.visualViewport;
    const fit=()=>document.documentElement.style.setProperty('--available',(viewport?.scale===1?viewport.height:innerHeight)+'px');
    fit();
    viewport?.addEventListener('resize',fit);
    return ()=>viewport?.removeEventListener('resize',fit);
  });
  function toast(text) {
    clearTimeout(timer);
    notice=text;
    timer=setTimeout(()=>notice='',2300);
  }
  async function receive() {
    const fresh=deliver();
    pulse=fresh;
    await tick();
    if(!arrived) return enter();
    await openPhone();
  }
  async function openPhone() {
    if(narrow.matches) return enter();
    phoneHidden=false;
    phonePose='half'; folded=false;
    await tick();
    pocket?.focus();
  }
  async function expandPhone() {
    if(narrow.matches) return enter();
    phoneHidden=false;
    phonePose='full'; folded=false;
    await tick();
    pocket?.focus();
  }
  async function closePhone() {
    phonePose='closed'; folded=true;
    pulse=false;
    await tick();
    pocket?.focus();
  }
  async function stowPhone() {
    phonePose='stowed'; folded=true; pulse=false;
    await tick();
    pocket?.focus();
  }
  function hidePhone() { phoneHidden=true; phonePose='stowed'; folded=true; pulse=false; }
  async function restorePhone() { phoneHidden=false; phonePose='closed'; folded=true; await tick(); pocket?.focus(); }
  async function send() {
    if(fail) {
      fail=false; user.draft.failed=true; save(); return;
    }
    const id=submit();
    if(!id) return;
    await tick();
    if(page==='comic') comic.sent(id);
    else { comic.follow(); pocket?.focus(); }
  }
  async function enter() {
    origin=document.activeElement;
    phonePose='closed'; folded=true; pulse=false; page='comic';
    await tick();
    comic.resume();
  }
  async function leave() {
    if(page==='night') {
      page=beforeSky;
      await tick();
      if(page==='comic') comic.resume(false);
      returnFocus?.focus({preventScroll:true});
    } else if(page==='comic') {
      comic.pause();
      page='blog';
      await tick();
      if(origin?.isConnected && !origin.closest('[hidden]')) origin.focus({preventScroll:true});
      else pocket.focus();
    } else if(!folded) closePhone();
  }
  function sky(e,id) {
    beforeSky=page;
    skyScope=id ? 'thread' : 'mine';
    returnFocus=e.currentTarget;
    selected=id || stars.at(-1) || (arrived && lookup(room,'A3')?'A3':room.events.findLast(m=>!m.kind)?.id);
    if(!selected) return toast('这里还没有可看的消息');
    if(page==='comic') comic.pause();
    notice='';
    page='night';
  }
  async function locate(id) {
    if(!lookup(room,id)) return toast('这条消息暂时无法查看');
    if(!room.loadedIds?.includes(id)) {
      const result=loadContext($session.key,id,24);
      if(!result.found) return toast('这条消息暂时无法查看');
      toast('已找回旧现场');
      await tick();
    }
    if(page!=='comic') {
      if(page==='blog'||beforeSky==='blog') origin=returnFocus || document.activeElement;
      phonePose='closed'; folded=true; pulse=false;
      page='comic';
      await tick();
      await comic.resume(false);
    }
    comic.jump(id);
  }
  function favorite(id,button) {
    if(stars.includes(id)) {
      user.stars=stars.filter(key=>key!==id); save(); toast('已取消收藏'); return;
    }
    user.stars=[...stars,id]; save();
    toast('已收进夜空 · 仅自己可见');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = document.querySelector('.reader .charm svg');
    const a = button.getBoundingClientRect(), b = target.getBoundingClientRect();
    const dx = b.left + b.width/2 - a.left - a.width/2;
    const dy = b.top + b.height/2 - a.top - a.height/2;
    const spark = target.cloneNode(true);
    spark.classList.add('flying');
    Object.assign(spark.style,{left:a.left+a.width/2-16+'px',top:a.top+a.height/2-16+'px'});
    document.body.append(spark);
    const flight = spark.animate([
      {transform:'scale(.65)'},
      {transform:'translate('+dx*.46+'px,'+(dy*.52-55)+'px) scale(1.55) rotate(140deg)'},
      {transform:'translate('+dx+'px,'+dy+'px) rotate(360deg)'}
    ], {duration:parseFloat(getComputedStyle(spark).getPropertyValue('--flight')),easing:'cubic-bezier(.23,.7,.32,1)'});
    flight.onfinish=()=> {
      spark.remove();
      target.animate([{transform:'scale(1)'},{transform:'scale(1.45)'},{transform:'scale(1)'}],{duration:320});
    };
  }

  function rename(id, value) {
    if (!nameStar(id, value)) toast('这颗星已经不可用');
  }

  function keepDiscussion(id) {
    if (!saveDiscussion(id)) return toast('原消息已不可用');
    toast('已保存这段讨论 · 只属于当前账号');
  }


  function reset() {
    resetAll(); resetRadio(); phoneHidden=false; phonePose='closed'; folded=true; pulse=false; fail=false; notice=''; radioOpen=false;
    comic.reset(); read.scrollTop=0; launch.focus();
  }
  function escape(e) {
    if(e.key!=='Escape'||e.isComposing||e.defaultPrevented||document.querySelector('dialog[open]')) return;
    if(page==='comic' && comic.dismiss()) return;
    leave();
  }
</script>
<svelte:window on:keydown={escape}/>
<div class="blog" hidden={page!=='blog'}>
  <header class="bar"><div class="barinner">
    <div class="logo"><img src="/cup.svg" alt="">折腾进行时</div>
    <span class="demo">本地样片</span>
    <button class="radio-launch" aria-label="打开点歌台" on:click={() => radioOpen = true}><span>♫</span><span>点歌台</span></button>
    <button class="reset" aria-label="重置演示" title="重置演示" on:click={reset}><Reset size={17}/><span>重置</span></button>
    <button class="key launch" bind:this={launch} on:click={receive}><Mail size={19}/>{erased?'进入茶室':arrived?'查看来信':'阿澄来信'}</button>
  </div></header>
  <main class="reading" bind:this={read}  aria-label="博客正文">
    <div class="layout">
      <article>
        <div class="label"><i></i>手作笔记 <span>/</span> 2026.12.19</div>
        <h1>修一盏旧台灯<span class="pins"></span></h1>
        <figure><img src="/desk.svg" alt="冬日窗前，一只黑猫好奇地仰头看着工作台上的珊瑚色旧台灯。"></figure>
        <p>这盏灯在我桌上待了七年。上个月的一个晚上，开关照常「咔哒」一声，桌上却还是黑的。</p>
        <p>我把它挪到窗台上，想着周末再修。一转眼，窗外那棵银杏连最后一片叶子都掉了。</p>
        <h2><b>01</b> 先拍一张开灯前的</h2>
        <p>拆之前我翻了一下相册。原来每天都在用的东西，反而找不到一张好好的照片。它总是只露出半截灯罩，或者一小块圆圆的底座。</p>
        <p>有人特意叮嘱过，修好之前也要拍一张。我把桌面收拾出来，按下快门的时候，猫刚好伸进来一只爪子。</p>
        <blockquote>第一张，台灯。第二张，猫。第三张，猫和它的台灯。</blockquote>
        <h2><b>02</b> 藏在底座里的声音</h2>
        <p>拔掉插头，翻过来才发现，底座下面贴着一小块歪歪扭扭的毛毡。那是以前怕吵醒室友，半夜用剪刀一点一点剪出来的。</p>
        <p>螺丝一颗颗排在杯垫上。拆到最后一颗，里面掉出来一粒早就干透的橘子籽。难怪每次挪桌子，它都要响一声。</p>
        <p>坏的是开关。抽屉里正好躺着一个尺寸相同的替换件，颜色从灰白变成了橘黄，像给旧外套换了颗新扣子。</p>
        <h2><b>03</b> 等天暗下来</h2>
        <p>装回最后一颗螺丝时，太阳还挂在对面楼顶的天线上。总觉得应该再等一会儿，等这个房间真的需要一盏灯。</p>
        <p>我把相机放回原来的位置，镜头里还是那本翻开的书、喝了一半的茶，和一个趴在窗台上打盹的背影。</p>
        <p>天快黑了。先去看看茶室里有没有新消息。</p>
        <div class="end">✦</div>
      </article>
    </div>
  </main>
  <Phone bind:this={pocket} {folded} {pulse} pose={phonePose} hiddenPhone={phoneHidden} {openPhone} {closePhone} {expandPhone} {stowPhone} {hidePhone} {restorePhone} {enter} {send} {sky} {locate}/>
</div>
<section class="reader" class:dark={$session.dark} hidden={page!=='comic'} aria-label="连载漫画">
  <Comic bind:this={comic} {graph} {locate} {send} {favorite} {leave} {sky} {toast} bind:fail/>
  <button class="reader-radio" aria-label="打开点歌台" on:click={() => radioOpen = true}>♫ <span>点歌台</span></button>
</section>
{#if page==='night'}
  <Night {graph} {stars} {user} scope={skyScope} bind:selected {locate} {leave} {favorite} rename={rename} saveDiscussion={keepDiscussion} removeDiscussion={(id)=>removeDiscussion(id)}/>
{/if}
{#if radioOpen}<div class="radio-modal" role="dialog" aria-label="点歌台"><button class="radio-close" aria-label="关闭点歌台" on:click={() => radioOpen = false}>×</button><RadioDesk roomKey={$session.key} onToast={toast}/></div>{/if}
{#if notice}<div class="toast" role="status">{notice}</div>{/if}
