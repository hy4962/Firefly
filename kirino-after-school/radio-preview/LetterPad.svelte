<script>
  import { tracks } from "./music.js";
  export let draft, recipients, nick, post, cancel, pending, audition;
  async function send() {
    const { to, subject, text, track, txn } = draft;
    if (await post({ action:"send", to, subject:subject.trim(), text:text.trim(), track, txn })) cancel(txn);
  }
</script>

<form on:submit|preventDefault={send}>
  <strong>人生商谈</strong>
  <label>收件人
    <select required bind:value={draft.to} disabled={pending}>
      <option value="">选择已开启收信的茶友</option>
      {#each recipients as p}
        <option value={p.sender}>{nick(p)} · {p.sender}</option>
      {/each}
    </select>
  </label>
  <label>标题<input required bind:value={draft.subject} maxlength="36" placeholder="写给放学路上的你" disabled={pending}/></label>
  <label>正文<textarea required bind:value={draft.text} maxlength="500" rows="4" placeholder="见面没说出口的事……" disabled={pending}></textarea></label>
  <label>随信赠歌
    <select bind:value={draft.track} disabled={pending}>
      <option value={null}>不附歌曲</option>
      {#each tracks as t}<option value={t.id}>{t.title}</option>{/each}
    </select>
  </label>
  <small>{audition ? "模拟寄信，不会送达真实账号。" : "仅投递到对方的站内信箱，服务器会保存明文。"}不会发送到公开房间或加入播放队列。</small>
  <div>
    <button type="button" on:click={() => cancel(draft.txn)} disabled={pending}>取消</button>
    <button type="submit" disabled={pending || !draft.subject.trim() || !draft.text.trim() || !recipients.some(p => p.sender === draft.to)}>
      {pending ? "寄送中…" : audition ? "模拟寄出" : "寄出站内信"}
    </button>
  </div>
</form>

<style>
  form { display:grid; grid-template-columns:minmax(0,1fr); gap:9px; font-size:13px; color:#342743 }
  strong { font-size:18px }
  label { display:grid; gap:4px; font-weight:700 }
  select,input,textarea { width:100%; min-width:0; background:#fff8e4; padding:7px; border:1.5px solid; border-radius:7px; font:inherit; font-weight:400; font-size:14px; color:inherit }
  textarea { resize:vertical }
  small { font-size:12px; line-height:1.6 }
  div { display:flex; justify-content:space-between }
  button { border:1.5px solid; border-radius:10px; padding:7px 10px; background:#f9eedf; font-weight:700 }
  button[type=submit] { background:#ffce65 }
  @media (max-width:900px) { select,input,textarea { font-size:16px } }
</style>
