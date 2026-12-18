<script>
  import Send from 'lucide-svelte/icons/send';
  export let draft, send;
  let input;
  export function focus() { input.focus({preventScroll:true}); }
</script>
<form on:submit|preventDefault={send}>
  <textarea rows="2" bind:this={input} bind:value={draft} placeholder="回复阿澄…" aria-label="回复阿澄" maxlength="500"
    on:keydown={e=>{
      if (e.key==='Enter' && !e.shiftKey && !e.isComposing && e.keyCode!==229) {
        e.preventDefault();
        send();
      }
    }}></textarea>
  <button type="submit" class="key send" disabled={!draft.trim()}><Send size={17}/>发送</button>
</form>
