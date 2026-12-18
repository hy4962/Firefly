<script>
  import Send from 'lucide-svelte/icons/send';
  import X from 'lucide-svelte/icons/x';
  import { session, save, lookup, revoke } from './story.js';
  import { rooms, tones } from './samples.js';
  export let send, compact=false, locate;
  let input, composing=false;
  $: key=$session.key;
  $: draft=$session.users[$session.account][key].draft;
  $: parent=lookup($session.data[key],draft.reply);
  $: attachment=draft.photo || draft.sticker;
  export function focus() { input?.focus({preventScroll:true}); }
  function remove() {
    revoke(draft.photo);
    delete draft.photo;
    delete draft.sticker;
    save();
  }
  function submit() {
    if(!composing && (draft.text.trim() || attachment) && (!attachment || attachment.src)) send();
  }
</script>
<div class="compose" class:compact>
  <div class="context">
    <small>{rooms[key].scope}</small>
    {#if parent}
      <button class="truncate" title="定位原话" on:click={()=>locate(parent.id)}>↩ {parent.name}：{parent.body}</button>
      <button aria-label="取消引用" on:click={()=>{draft.reply=null;save()}}><X size={16}/></button>
    {:else if !compact}<span class="hint">Enter 发送 · Shift + Enter 换行</span>{/if}
  </div>
  {#if attachment}
    <div class="attachment">
      {#if attachment.src}<img src={attachment.src} alt="">{attachment.alt}{:else}<b>附件已失效，请重新选择</b>{/if}
      <button aria-label="移除附件" on:click={remove}><X size={18}/></button>
    </div>
  {/if}
  <form on:submit|preventDefault={submit}>
    <slot/>
    <textarea rows="1" bind:this={input} value={draft.text}
      on:input={e=>{draft.text=e.currentTarget.value;save()}}
      placeholder={parent?'回复'+parent.name+'…':'说点什么吧…'} aria-label="消息正文" maxlength="6000"
      on:compositionstart={()=>composing=true} on:compositionend={()=>composing=false}
      on:keydown={e=>{
        if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!composing&&e.keyCode!==229) {
          e.preventDefault(); submit();
        }
      }}></textarea>
    <button class="key send" disabled={(!draft.text.trim()&&!attachment)||(attachment&&!attachment.src)}>
      <Send size={17}/>{draft.failed?'重试':'发送'}
    </button>
  </form>
  {#if draft.failed}<p class="failure" role="alert">{rooms[key].name}发送失败，原稿已保留，请重试。</p>{/if}
  {#if draft.tone}<small>语气：{tones[draft.tone]} · {rooms[key].scope}</small>{/if}
</div>
