<script>
  import Music from 'lucide-svelte/icons/music-2';
  import Play from 'lucide-svelte/icons/play';
  import Pause from 'lucide-svelte/icons/pause';
  import Square from 'lucide-svelte/icons/square';
  import Send from 'lucide-svelte/icons/send';
  import Rotate from 'lucide-svelte/icons/rotate-ccw';
  import Users from 'lucide-svelte/icons/users-round';
  import Clock from 'lucide-svelte/icons/clock-3';
  import { radio, tracks, listen, pause, stop, changeRoom, chooseTrack, sendTicket, retryTicket, position } from './radio.js';
  import { people, rooms } from './samples.js';

  export let roomKey = 'lobby';
  export let compact = false;
  export let onToast = () => {};
  let recipient = 'all';
  let action = 'share';
  let trackIndex = 0;
  let noteText = '';
  $: current = tracks[$radio.track] || tracks[0];
  $: progress = Math.min(current.length, Math.round(position()));
  $: percent = current.length ? `${(progress / current.length) * 100}%` : '0%';
  $: members = (rooms[roomKey]?.members || []).filter(id => id !== 'me');
  const format = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
  function play() {
    if (listen(roomKey)) onToast('已加入收听 · 本页负责发声');
  }
  function toggleRoom() {
    if ($radio.room !== roomKey) changeRoom(roomKey);
    if ($radio.playing) pause(); else play();
  }
  function submitTicket() {
    const result = sendTicket({ recipient, action, trackIndex, noteText });
    if (result?.error) onToast(result.error);
    else if (result?.duplicate) onToast('这张点歌券已经送过，避免重复排队');
    else { onToast(action === 'queue' ? '已排队并分享 · 收件人会收到提醒' : '已分享 · 不会自动开始播放'); noteText = ''; }
  }
  function selectTrack(index) { trackIndex = Number(index); chooseTrack(trackIndex); }
</script>

<section class="radio-desk" class:compact aria-label="薄荷点歌台">
  <header class="radio-head">
    <div class="radio-mark"><Music size={20}/></div>
    <div><p>薄荷点歌台</p><small>同一首歌，陪你穿过每一页</small></div>
    <span class:live={$radio.playing} class="radio-live">{$radio.playing ? 'LIVE' : '待机'}</span>
  </header>
  <div class="now-playing" style={`--track-color:${current.color}`}>
    <div class="cover-art"><span>✦</span><i></i><b></b></div>
    <div class="track-meta"><strong>{current.title}</strong><span>{current.artist}</span><small>{current.note}</small></div>
    <div class="wave" aria-label={$radio.playing ? '正在播放' : '未播放'}>{#each [1,2,3,4,5,6,7] as bar}<i style={`--bar:${bar}`}></i>{/each}</div>
  </div>
  <div class="radio-progress"><span style={`width:${percent}`}></span></div>
  <div class="radio-time"><span>{format(progress)}</span><span>{format(current.length)}</span></div>
  <div class="radio-actions">
    {#if $radio.playing}<button class="radio-primary" on:click={pause}><Pause size={16}/>暂停</button>{:else}<button class="radio-primary" on:click={play}><Play size={16}/>一起听</button>{/if}
    <button on:click={stop}><Square size={14}/>退出收听</button>
    <select aria-label="收听房间" value={roomKey} on:change={event => { roomKey = event.currentTarget.value; changeRoom(roomKey); }}>
      {#each Object.entries(rooms) as [id, room]}<option value={id}>{room.name}</option>{/each}
    </select>
  </div>
  {#if $radio.lastError}<p class="radio-error">{$radio.lastError}</p>{/if}
  <div class="track-picker">
    <div class="desk-label"><Clock size={15}/>选一首放进今天</div>
    {#each tracks as item, i}<button class:chosen={trackIndex === i} on:click={() => selectTrack(i)}><span style={`background:${item.color}`}></span><b>{item.title}</b><small>{item.artist}</small></button>{/each}
  </div>
  <div class="gift-box">
    <div class="desk-label"><Send size={15}/>定向赠歌 <em>公开消息 · 本房可见</em></div>
    <div class="choice-row" role="group" aria-label="收件人">
      <button class:chosen={recipient === 'all'} on:click={() => recipient = 'all'}><Users size={14}/>送给大家</button>
      {#each members as id}<button class:chosen={recipient === id} on:click={() => recipient = id}>{people[id]?.name || id}</button>{/each}
    </div>
    <div class="choice-row" role="group" aria-label="点歌动作">
      <button class:chosen={action === 'share'} on:click={() => action = 'share'}>仅分享</button>
      <button class:chosen={action === 'queue'} on:click={() => action = 'queue'}>排队并分享</button>
    </div>
    <input bind:value={noteText} maxlength="42" placeholder="留一句话给收件人（可选）" aria-label="赠歌留言" />
    <button class="send-ticket" on:click={submitTicket}><Send size={15}/>投递点歌券</button>
  </div>
  {#if $radio.queue.length}
    <div class="queue-box"><div class="desk-label"><Music size={15}/>房间队列 <small>{$radio.queue.length} 首等待</small></div>
      {#each $radio.queue as item}<div class="queue-row"><span>{item.title}</span><small>{item.artist} · {people[item.by]?.name || item.by}</small></div>{/each}
    </div>
  {/if}
  {#if $radio.tickets.length}
    <div class="ticket-log"><div class="desk-label"><Send size={15}/>本页点歌记录</div>
      {#each $radio.tickets.slice().reverse() as ticket}<div class="ticket-row"><span>{ticket.action === 'queue' ? '排队' : '分享'} · {ticket.recipient === 'all' ? '大家' : people[ticket.recipient]?.name}</span><button on:click={() => retryTicket(ticket.id)} title="重试不会重复排队"><Rotate size={14}/>重试</button></div>{/each}
    </div>
  {/if}
</section>
