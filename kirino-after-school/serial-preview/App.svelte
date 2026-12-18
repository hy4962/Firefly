<script>
  import { tick } from 'svelte';
  import Mail from 'lucide-svelte/icons/mail';
  import Reset from 'lucide-svelte/icons/rotate-ccw';
  import Back from 'lucide-svelte/icons/arrow-left';
  import Phone from './Phone.svelte';
  import Comic from './Comic.svelte';
  import Night from './Night.svelte';
  import Charm from './Charm.svelte';
  import { answer, restore, persist } from './story.js';
  import { constellations } from './constellations.js';

  export let sample;
  let { events, draft, stars } = restore(sample);
  let page = 'blog', folded = true, pulse = false, selected, highlight, beforeSky;
  let comic, pocket, launch, read, back, returnFocus, origin, fade;
  const narrow = matchMedia('(max-width: 760px)');
  $: arrived = events.length >= 3;
  $: graph = constellations(events);
  $: persist(events, stars, draft);

  async function receive() {
    if (!arrived) {
      events = [...events, sample[2]];
      pulse = true;
    }
    await openPhone();
  }

  async function openPhone() {
    if (narrow.matches && events.length >= 3) return enter();
    folded = false;
    await tick();
    pocket?.focus();
  }

  async function closePhone() {
    folded = true;
    pulse = false;
    await tick();
    pocket?.focus();
  }

  async function send() {
    if (!draft.trim() || events.length !== 3) return;
    events = [...events, answer(sample, draft)];
    draft = '';
    await tick();
    if (page === 'comic') comic.scrollToRow('A4');
    else pocket?.focus();
  }

  async function enter() {
    origin = document.activeElement;
    folded = true;
    pulse = false;
    page = 'comic';
    await tick();
    back.focus({preventScroll:true});
    if (arrived) comic.revealLatest();
  }

  async function leave() {
    if (page === 'night') {
      page = beforeSky;
      await tick();
      returnFocus?.focus({preventScroll:true});
    } else if (page === 'comic') {
      page = 'blog';
      highlight = null;
      await tick();
      if (origin?.isConnected && !origin.closest('[hidden]')) origin.focus({preventScroll:true});
      else pocket.focus();
    } else if (!folded) closePhone();
  }

  function sky(e) {
    beforeSky = page;
    returnFocus = e.currentTarget;
    selected = stars.at(-1) || events.at(-1).id;
    page = 'night';
  }

  async function locate(id) {
    if (page === 'night' && beforeSky === 'blog') origin = returnFocus;
    page = 'comic';
    folded = true;
    pulse = false;
    highlight = id;
    clearTimeout(fade);
    fade = setTimeout(()=>highlight=null, 2600);
    await tick();
    comic.scrollToRow(id);
  }

  function favorite(id, button) {
    if (stars.includes(id)) {
      stars = stars.filter(key=>key!==id);
      return;
    }
    stars = [...stars,id];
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

  function reset() {
    events = sample.slice(0,2);
    draft = '';
    stars = [];
    folded = true;
    pulse = false;
    highlight = null;
    comic?.reset();
    read.scrollTop = 0;
    launch.focus();
  }
</script>

<svelte:window on:keydown={e=>{ if(e.key==='Escape' && !e.isComposing) leave(); }} />

<div class="blog" hidden={page!=='blog'}>
  <header class="bar"><div class="barinner">
    <div class="logo"><img src="/cup.svg" alt="">折腾进行时</div>
    <span class="demo">本地样片</span>
    <button class="reset" aria-label="重置演示" title="重置演示" on:click={reset}><Reset size={17}/><span>重置</span></button>
    <button class="key launch" bind:this={launch} on:click={receive}><Mail size={19}/>{arrived?'查看来信':'阿澄来信'}</button>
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
  <Phone bind:this={pocket} {events} {folded} {pulse} {stars} bind:draft {openPhone} {closePhone} {enter} {send} {sky}/>
</div>

<section class="reader" hidden={page!=='comic'} aria-label="连载漫画">
  <header class="bar"><div class="barinner">
    <button class="back" bind:this={back} on:click={leave}><Back size={19}/>回博客</button>
    <div class="logo"><img src="/cup.svg" alt="">放学后茶会！</div>
    <Charm {stars} {sky}/>
  </div></header>
  <Comic bind:this={comic} {events} {graph} {stars} bind:draft {highlight} {locate} {send} {favorite}/>
</section>
{#if page==='night'}
  <Night {graph} {stars} bind:selected {locate} {leave}/>
{/if}
