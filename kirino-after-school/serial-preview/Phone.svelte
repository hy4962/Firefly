<script>
  import Signal from 'lucide-svelte/icons/signal';
  import Battery from 'lucide-svelte/icons/battery-full';
  import Down from 'lucide-svelte/icons/chevron-down';
  import Book from 'lucide-svelte/icons/book-open';
  import Charm from './Charm.svelte';
  import Reply from './Reply.svelte';
  import { clock, session, lookup } from './story.js';
  import { rooms, people } from './samples.js';
  export let folded, pulse, openPhone, closePhone, enter, send, sky, locate, dock=false;
  $: room=$session.data[$session.key];
  $: events=room.events;
  $: ({stars,draft}=$session.users[$session.account][$session.key]);
  let open, reply, expand;
  $: incoming = lookup(room,'A3');
  $: sent = lookup(room,'A4');
  $: parent = lookup(room,draft.reply);
  $: last = events.findLast(m=>!m.kind);
  $: letter = parent || (!dock && incoming && $session.account==='me' ? incoming : last);
  $: original = lookup(room,letter?.reply);
  export function focus() {
    if (folded) open?.focus({preventScroll:true});
    else if (reply) reply.focus();
    else expand?.focus({preventScroll:true});
  }

  function pixel(canvas) {
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      const s = Math.min(img.width,img.height);
      ctx.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,26,26);
      const pixels = ctx.getImageData(0,0,26,26);
      const palette = [[52,76,59],[95,124,86],[154,177,134],[201,220,184]];
      for (let i=0;i<pixels.data.length;i+=4) {
        const [r,g,b,a] = pixels.data.subarray(i,i+4);
        const v = a<128 ? 255 : .299*r+.587*g+.114*b;
        pixels.data.set(palette[v<108?0:v<170?1:v<219?2:3],i);
      }
      ctx.putImageData(pixels,0,0);
    };
    img.src='/cheng.webp';
    return { destroy(){img.onload=null;} };
  }
</script>
<aside class="device" class:dock class:folded class:incoming={incoming} class:pulse aria-label="随身翻盖机">
  {#if folded}
    <button class="shell cover" bind:this={open} on:click={openPhone} aria-label="打开翻盖机">
      <span class="hinge"><i></i><b></b><i></i></span>
      <span class="lens"><i></i><b></b></span>
      <span class="lcd">
        <span class="status"><Signal size={15}/> CHIBA <Battery size={17}/></span>
        {#if incoming}
          <span class="notice"><canvas width="26" height="26" use:pixel></canvas><span>阿澄<b>{sent && $session.account==='me'?'已回复':draft.text?'有草稿':'查看来信'}</b></span></span>
        {:else}
          <span class="standby">
            <svg viewBox="0 0 25 22" aria-hidden="true" fill="currentColor" shape-rendering="crispEdges">
              <path fill-rule="evenodd" d="M3 4h2v2h2v2h6V6h2V4h2v6h1v4h-2v1h-1v1h2v2h3v-4h2v-2h2v6h-2v2h-4v1H3v-2h1v-3h2v-1H4v-1H2v-4h1Zm3 6v2h2v-2Zm7 0v2h2v-2Zm-4 3v1h3v-1Z"/>
              <path d="M19 1h5v1h-1v1h-1v1h-1v1h3v1h-5V4h1V3h1V2h-2Z"/>
            </svg>
            <span><strong>19:23</strong><small>12 / 19　SAT</small></span>
          </span>
        {/if}
      </span>
      <span class="engrave">CHIBA ★ 04</span>
      <span class="grill"></span>
    </button>
    <span class="device-caption">放学后茶会！</span>
  {:else}
    <div class="half">
      <div class="shell face">
        <span class="receiver"><i></i><b></b><i></i></span>
        <div class="screen">
          <div class="status"><Signal size={16}/> 放学后茶会！ <time>{incoming ? clock(events.at(-1).time) : "19:23"}</time><Battery size={18}/></div>
          <div class="letter">
            {#if letter}
              <div class="sender"><img src={people[letter.sender].avatar} alt="">{letter.name}
                <small>{letter.id==='A3' && original && $session.account==='me'?'回复了 32 天前的你':rooms[$session.key].name}</small>
              </div>
              {#if original}<div class="quote">{original.body}</div>{/if}
              <strong>{letter.body}</strong>
              {#if letter.id==='A3' && sent}<p class="answer">{sent.body}</p>{/if}
            {/if}
          </div>
          <Reply bind:this={reply} {send} {locate} compact/>
        </div>
        <span class="engrave">CHIBA ★ 04</span>
      </div>
      <span class="hinge"><i></i><b></b><i></i></span>
      <div class="shell keypad">
        <button class="key" on:click={closePhone}><Down size={18}/>合盖</button>
        <button class="key" bind:this={expand} on:click={enter}><Book size={18}/>{dock?'回到聊天':'进入漫画'}</button>
      </div>
    </div>
  {/if}
  <Charm {stars} {sky} {pulse}/>
</aside>
