<script>
  import { onMount } from 'svelte';
  import Signal from 'lucide-svelte/icons/signal';
  import Battery from 'lucide-svelte/icons/battery-full';
  import Down from 'lucide-svelte/icons/chevron-down';
  import Up from 'lucide-svelte/icons/chevron-up';
  import Left from 'lucide-svelte/icons/chevron-left';
  import Right from 'lucide-svelte/icons/chevron-right';
  import Home from 'lucide-svelte/icons/house';
  import Mail from 'lucide-svelte/icons/mail';
  import Message from 'lucide-svelte/icons/message-circle';
  import Music from 'lucide-svelte/icons/music-2';
  import Users from 'lucide-svelte/icons/users-round';
  import Images from 'lucide-svelte/icons/images';
  import Star from 'lucide-svelte/icons/star';
  import Megaphone from 'lucide-svelte/icons/megaphone';
  import Moon from 'lucide-svelte/icons/moon-star';
  import Settings from 'lucide-svelte/icons/sliders-horizontal';
  import Cloud from 'lucide-svelte/icons/cloud';
  import Check from 'lucide-svelte/icons/check-check';
  import Palette from 'lucide-svelte/icons/palette';
  import Bell from 'lucide-svelte/icons/bell';
  import Rotate from 'lucide-svelte/icons/rotate-ccw';
  import Camera from 'lucide-svelte/icons/camera';
  import X from 'lucide-svelte/icons/x';
  import Book from 'lucide-svelte/icons/book-open';
  import Charm from './Charm.svelte';
  import Reply from './Reply.svelte';
  import RadioDesk from './RadioDesk.svelte';
  import { clock, day, chapter, lookup, session, save, switchTo, simulate, notifications, notificationSummaryFor, markNotificationSeen, syncToCloud, syncFromCloud, runMigrationDemo } from './story.js';
  import { people, rooms, today } from './samples.js';

  export let folded = true;
  export let pulse = false;
  export let openPhone;
  export let closePhone;
  export let enter;
  export let send;
  export let sky;
  export let locate;
  export let dock = false;
  export let pose = '';
  export let expandPhone;
  export let stowPhone;
  export let hidePhone;
  export let restorePhone;
  export let hiddenPhone = false;

  const themes = [
    { id: 'orange', name: '午后橘子汽水', shell: '#ff90b4', edge: '#df618c', lcd: '#c9dcb8', pixel: '#344c3b', wallpaper: 'sunset', charm: 'star', code: 'K-04' },
    { id: 'cat', name: '月光下的黑猫', shell: '#8170a4', edge: '#554a79', lcd: '#c7c2d8', pixel: '#39324c', wallpaper: 'night', charm: 'moon', code: 'R-05' },
    { id: 'salt', name: '海盐苏打', shell: '#d6f4f0', edge: '#70b8c4', lcd: '#c6e5ed', pixel: '#284e5b', wallpaper: 'sea', charm: 'shell', code: 'S-11' },
  ];
  const apps = [
    ['chat', '茶室', Message, '#84edb8'],
    ['radio', '点歌台', Music, '#ff8cab'],
    ['people', '通讯录', Users, '#ffcd58'],
    ['inbox', '收件箱', Mail, '#92beff'],
    ['album', '相册', Images, '#c5a1ff'],
    ['saved', '收藏夹', Star, '#ffb16e'],
    ['board', '公告板', Megaphone, '#78e0e4'],
    ['fortune', '夜空', Moon, '#a991ef'],
    ['settings', '设置', Settings, '#b5c7de'],
    ['sync', '设备同步', Cloud, '#80d7de'],
  ];
  const quickReplies = ['收到～', '我在看', '等我一下', '晚点回你'];
  const demoNotices = [
    { id: 'demo-reply', kind: 'reply', label: '直接回复', title: '阿澄回复了你', body: '你说的那张照片，我找到了。', sender: 'cheng', room: '互联茶室', color: '#ff90b4' },
    { id: 'demo-song', kind: 'song', label: '定向赠歌', title: '有一首歌寄给你', body: '《橘色站台》 · 夏末列车', sender: 'moon', room: '本站闲聊', color: '#ffd15d' },
    { id: 'demo-echo', kind: 'echo', label: '久违的回声', title: '32 天前的那句话，有人回应了', body: '“等灯亮的时候再拍。”', sender: 'yu', room: '互联茶室', color: '#a991ef' },
    { id: 'demo-many', kind: 'many', label: '多人连续发言', title: '茶室里有新消息', body: '3 位茶友 · 5 条未读', sender: 'cheng', room: '互联茶室', color: '#84edb8' },
  ];
  const fortunes = ['今天适合把一句“收到”认真发出去。', '晚一点回家也没关系，月亮会替你留灯。', '把喜欢的歌留到最后，路会变得很短。'];
  const wallpapers = {
    sunset: 'linear-gradient(180deg,#ffd8aa 0 46%,#f29d7a 46% 66%,#5f5367 66%)',
    night: 'linear-gradient(180deg,#20204b 0 56%,#51456d 56% 70%,#17172f 70%)',
    sea: 'linear-gradient(180deg,#b8ebed 0 48%,#80c6d6 48% 70%,#e6f5ee 70%)',
  };

  let open, reply, panel;
  let activeApp = '', selected = 0, query = '', now = today;
  let localPose = '', localHidden = false, backside = false, notification = null, alarm = false;
  let themeId = 'orange', wallpaper = 'sunset', charm = 'star', ringtone = 'soft', reduced = false, quiet = false;
  let sticker = '双发夹', customMessage = '';
  let timer, noticeTimer;

  $: account = $session.account;
  $: key = $session.key;
  $: room = $session.data[key];
  $: events = room?.events || [];
  $: ({ stars = [], draft = {} } = $session.users[account]?.[key] || {});
  $: incoming = lookup(room, 'A3');
  $: sent = lookup(room, 'A4');
  $: parent = lookup(room, draft.reply);
  $: last = events.findLast(m => !m.kind);
  $: inboxNotes = notifications(key, account);
  $: inboxStats = notificationSummaryFor(account, key);
  $: syncInfo = $session.users[account]?.[key]?.sync || {};
  $: letter = parent || (!dock && incoming && account === 'me' ? incoming : last);
  $: original = lookup(room, letter?.reply);
  $: currentTheme = themes.find(item => item.id === themeId) || themes[0];
  $: currentPose = localPose || pose || (dock ? 'half' : folded ? 'closed' : 'half');
  $: currentWallpaper = wallpaper || currentTheme.wallpaper;
  $: unread = events.slice(Math.max(0, events.findIndex(m => m.id === $session.users[account]?.[key]?.read) + 1)).filter(m => !m.kind).length;
  $: photos = events.filter(m => m.photo);
  $: filteredPeople = Object.entries(people).filter(([id, person]) => id !== account && `${person.name} ${person.site}`.toLowerCase().includes(query.toLowerCase()));

  function loadPrefs() {
    try {
      const value = JSON.parse(localStorage.getItem('firefly.phone.v3') || '{}');
      themeId = value.themeId || themeId;
      const legacyWallpaper = Number(localStorage.getItem('tea.wallpaper'));
      wallpaper = value.wallpaper || (legacyWallpaper === 1 ? 'sunset' : legacyWallpaper === 2 ? 'night' : wallpaper);
      charm = value.charm || themes.find(item => item.id === themeId)?.charm || charm;
      ringtone = value.ringtone || ringtone;
      reduced = value.reduced === undefined ? localStorage.getItem('tea.reduce') === 'true' : !!value.reduced;
      quiet = !!value.quiet;
      sticker = value.sticker || sticker;
    } catch {}
  }
  function persist() {
    try { localStorage.setItem('firefly.phone.v3', JSON.stringify({ themeId, wallpaper, charm, ringtone, reduced, quiet, sticker })); } catch {}
  }
  function setTheme(id) {
    const next = themes.find(item => item.id === id) || themes[0];
    themeId = next.id;
    wallpaper = next.wallpaper;
    charm = next.charm;
    persist();
  }
  function setPose(next) {
    localPose = '';
    if (next === 'closed') closePhone?.();
    else if (next === 'half') openPhone?.();
    else if (next === 'full') expandPhone ? expandPhone() : (localPose = 'full');
    else if (next === 'stowed') stowPhone ? stowPhone() : (localPose = 'stowed');
  }
  function doHide() {
    if (hidePhone) hidePhone();
    else localHidden = true;
  }
  function doRestore() {
    if (restorePhone) restorePhone();
    else localHidden = false;
    setPose('closed');
  }
  function goSky(event, id) {
    if (sky) sky(event, id);
    else activeApp = 'fortune';
  }
  function replyQuick(text) {
    if (text) {
      customMessage = text;
      if (draft) draft.text = text;
      if (incoming && $session.users[account]?.[key]) $session.users[account][key].read = incoming.id;
      save();
    }
    notification = null;
    alarm = false;
    reply?.focus();
  }
  function showNotice(item) {
    notification = item;
    alarm = true;
    if (!quiet) playRingtone();
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => alarm = false, 950);
    if (item.kind === 'many') simulate?.('burst');
  }
  function openNotice() {
    if (!notification) notification = inboxNotes.find(item => !item.seen) || null;
    if (!notification) return setPose('half');
    if (notification.kind === 'song') activeApp = 'radio';
    else activeApp = 'inbox';
    setPose('full');
  }
  function launch(id) {
    activeApp = id;
    selected = Math.max(0, apps.findIndex(([key]) => key === id));
    query = '';
    panel?.focus?.({ preventScroll: true });
  }
  function home() { activeApp = ''; }
  function back() { if (backside) backside = false; else if (activeApp) home(); else setPose('half'); }
  function move(step) {
    if (activeApp) {
      panel?.scrollBy({ top: Math.sign(step) * (panel.clientHeight || 200) * .68, behavior: reduced ? 'auto' : 'smooth' });
      return;
    }
    selected = (selected + step + apps.length) % apps.length;
  }
  function ok() { if (!activeApp) launch(apps[selected][0]); }
  function playRingtone() {
    if (ringtone === 'silent' || quiet) return;
    try { const ctx = new AudioContext(); const osc = ctx.createOscillator(); const gain = ctx.createGain(); osc.frequency.value = ringtone === 'moon' ? 520 : 740; gain.gain.value = .04; osc.connect(gain).connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .14); } catch {}
  }
  function switchRoom(id) { switchTo(id, account); activeApp = 'chat'; }
  function toggleQuiet() { quiet = !quiet; persist(); }
  function openNotification(item) {
    notification = item;
    markNotificationSeen(item.id, key, account);
    activeApp = 'inbox';
    setPose('full');
  }
  function syncCloud() {
    const result = syncToCloud(account);
    showNotice({ id:'sync', kind:'sync', title:'个人库已同步', body:`${result.rooms} 个房间 · 可在另一台演示设备取回`, sender:account, room:'茶会云端', color:'#80d7de' });
  }
  function pullCloud() {
    const result = syncFromCloud(account);
    showNotice({ id:'pull', kind:'sync', title:result.found ? '另一台设备已接入' : '云端还没有这个账号', body:result.found ? '收藏、命名和来信进度已合并' : '先在另一台演示设备写入一次个人库', sender:account, room:'茶会云端', color:'#80d7de' });
  }
  function migrationDemo() {
    const result = runMigrationDemo(key, account);
    showNotice({ id:'migration', kind:'sync', title:'旧收藏迁移完成', body:`成功 ${result.imported} · 重复 ${result.duplicate} · 待确认 ${result.unresolved}`, sender:account, room:'个人库', color:'#ffd15d' });
  }
  function changeWallpaper(value) { wallpaper = value; persist(); }
  function todayFortune() { return fortunes[(new Date().getDate() + stars.length) % fortunes.length]; }
  function handleKey(e) {
    if (currentPose !== 'full' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input,textarea')) return;
    const map = { ArrowUp: -3, ArrowRight: 1, ArrowDown: 3, ArrowLeft: -1 };
    if (Object.hasOwn(map, e.key)) { e.preventDefault(); move(map[e.key]); }
    if (e.key === 'Enter') { e.preventDefault(); ok(); }
    if (e.key === 'Escape') { e.preventDefault(); back(); }
  }
  export function focus() {
    if (currentPose === 'closed' || currentPose === 'stowed') open?.focus?.({ preventScroll: true });
    else if (reply?.focus) reply.focus();
    else panel?.focus?.({ preventScroll: true });
  }
  onMount(() => {
    loadPrefs();
    timer = setInterval(() => now += 10000, 10000);
    window.addEventListener('keydown', handleKey);
    return () => { clearInterval(timer); clearTimeout(noticeTimer); window.removeEventListener('keydown', handleKey); };
  });
</script>

<aside class="device" class:dock class:folded={currentPose === 'closed'} class:incoming={incoming} class:pulse={pulse || alarm} class:hidden-device={hiddenPhone || localHidden} data-pose={currentPose} data-theme={currentTheme.id} style={`--device-shell:${currentTheme.shell};--device-edge:${currentTheme.edge};--device-lcd:${currentTheme.lcd};--device-pixel:${currentTheme.pixel};--device-wallpaper:${wallpapers[currentWallpaper] || wallpapers.sunset}`} aria-label="随身翻盖机">
  {#if hiddenPhone || localHidden}
    <button class="restore-phone key" on:click={doRestore} aria-label="恢复翻盖机"><Rotate size={17}/>恢复翻盖机</button>
  {:else if currentPose === 'stowed'}
    <button class="edge-shell" on:click={() => setPose('closed')} aria-label="从收纳状态恢复翻盖机"><span class="edge-lcd"><Bell size={14}/><b>{unread || '·'}</b></span><span class="edge-label">随身机</span></button>
  {:else if backside}
    <div class="rear shell" role="dialog" aria-label="翻盖机背面">
      <div class="rear-top"><strong>翻到背面</strong><button on:click={() => backside = false} aria-label="返回正面"><X size={18}/></button></div>
      <div class="rear-camera"><span class="camera-lens"><Camera size={22}/></span><span class="flash"></span><span class="speaker"></span></div>
      <div class="battery-cover"><span>{currentTheme.code}</span><b>{sticker || '没有贴纸'}</b></div>
      <div class="sticker-row">{#each ['双发夹', '猫爪', '月牙', '海盐贴', ''] as item}<button class:chosen={sticker === item} on:click={() => { sticker = item; persist(); }}>{item || '移除贴纸'}</button>{/each}</div>
    </div>
  {:else if currentPose === 'closed'}
    <button class="shell cover" bind:this={open} on:click={openNotice} aria-label="打开翻盖机">
      <span class="hinge"><i></i><b></b><i></i></span><span class="lens"><i></i><b></b></span>
      <span class="lcd">
        <span class="status"><Signal size={15}/> {currentTheme.code} <Battery size={17}/></span>
        {#if notification}<span class="notice" style={`--notice:${notification.color}`}><span class="notice-avatar">{people[notification.sender]?.name?.slice(0, 1) || '✦'}</span><span><b>{notification.title}</b><small>{notification.room}</small></span></span>
        {:else if incoming}<span class="notice"><span class="notice-avatar">阿</span><span><b>{sent && account === 'me' ? '已回复' : draft.text ? '有草稿' : '查看来信'}</b><small>{rooms[key].name}</small></span></span>
        {:else}<span class="standby"><svg viewBox="0 0 25 22" aria-hidden="true" fill="currentColor" shape-rendering="crispEdges"><path fill-rule="evenodd" d="M3 4h2v2h2v2h6V6h2V4h2v6h1v4h-2v1h-1v1h2v2h3v-4h2v-2h2v6h-2v2h-4v1H3v-2h1v-3h2v-1H4v-1H2v-4h1Zm3 6v2h2v-2Zm7 0v2h2v-2Zm-4 3v1h3v-1Z"/><path d="M19 1h5v1h-1v1h-1v1h-1v1h3v1h-5V4h1V3h1V2h-2Z"/></svg><span><strong>{clock(now)}</strong><small>{day(now)}　{chapter(now).split('·').at(-1)}</small></span></span>{/if}
      </span>
      <span class="engrave">{currentTheme.code} <Star size={12} fill="currentColor"/> AFTER SCHOOL</span><span class="grill"></span>
      {#if unread}<span class="unread-dot" aria-label={`${unread} 条未读`}>{unread > 9 ? '9+' : unread}</span>{/if}
    </button>
    <span class="device-caption">{currentTheme.name}</span>
  {:else if currentPose === 'half'}
    <div class="half">
      <div class="shell face"><span class="receiver"><i></i><b></b><i></i></span><div class="screen"><div class="status"><Signal size={16}/> 放学后茶会！ <time>{clock(now)}</time><Battery size={18}/></div>{#if notification}<div class="half-notice" style={`--notice:${notification.color}`}><b>{notification.title}</b><small>{notification.body}</small></div>{/if}<div class="letter" bind:this={panel} role="region" aria-label="来信内容">{#if letter}<div class="sender"><img src={people[letter.sender]?.avatar || '/cat.svg'} alt="" on:error={(e) => e.currentTarget.src = '/cat.svg'}><span>{letter.name}<small>{letter.id === 'A3' && original && account === 'me' ? '回复了 32 天前的你' : rooms[key].name}</small></span></div>{#if original}<div class="quote">{original.body}</div>{/if}<strong>{letter.body}</strong>{#if letter.id === 'A3' && sent}<p class="answer">{sent.body}</p>{/if}{/if}</div>{#if notification}<div class="quick-replies">{#each quickReplies as text}<button on:click={() => replyQuick(text)}>{text}</button>{/each}<button on:click={openNotice}>展开</button></div>{/if}<Reply bind:this={reply} {send} {locate} compact/></div><span class="engrave">{currentTheme.code} <Star size={12} fill="currentColor"/> 04</span></div>
      <span class="hinge"><i></i><b></b><i></i></span><div class="shell keypad"><button class="key" on:click={() => setPose('closed')}><Down size={18}/>合盖</button><button class="key" on:click={() => setPose('full')}><Book size={18}/>打开九宫格</button></div>
    </div>
  {:else}
    <div class="full-device"><div class="shell face full-face"><span class="receiver"><i></i><b></b><i></i></span><div class="screen full-screen"><div class="status"><Signal size={16}/> {currentTheme.code} <time>{clock(now)}</time>{quiet ? ' · 静音' : ''}<Battery size={18}/></div>
      {#if !activeApp}<div class="launcher-widget"><button on:click={() => { activeApp = 'fortune'; }}><Moon size={16}/><span><b>{day(now)}</b><small>点日期抽今日放学签</small></span></button><span class="badge-note">{unread ? `${unread} 条未读` : '一切安静'}</span></div><div class="app-grid" role="grid" aria-label="翻盖机九宫格">{#each apps as [id, name, glyph], i}<button class:chosen={selected === i} on:click={() => launch(id)} title={name} aria-label={name} role="gridcell"><span class="app-icon"><svelte:component this={glyph} size={22}/>{#if id === 'inbox' && unread}<b>{unread}</b>{/if}</span><small>{name}</small></button>{/each}</div>
      {:else}<div class="app-window"><div class="app-title"><button on:click={back} aria-label="返回"><Left size={18}/></button><strong>{apps.find(item => item[0] === activeApp)?.[1] || '应用'}</strong><button on:click={home} aria-label="回到九宫格"><Home size={18}/></button></div><div class="app-panel" bind:this={panel} role="region" aria-label="应用内容">
        {#if activeApp === 'chat'}<div class="app-tabs">{#each Object.entries(rooms) as [id, data]}<button class:chosen={key === id} on:click={() => switchRoom(id)}>{data.name}</button>{/each}</div><p class="scope"><b>{rooms[key].name}</b> · {rooms[key].scope}</p><p>{incoming ? '有一封来信等你回一句。' : '茶室在线，浏览不会自动标记已读。'}</p><button class="app-action primary" on:click={enter}><Message size={17}/>进入完整聊天</button>
        {:else if activeApp === 'radio'}<RadioDesk roomKey={key} compact onToast={(text) => showNotice({ id: 'radio-toast', kind: 'song', title: text, body: '状态已写入本地样例', sender: account, room: rooms[key].name, color: '#78d8ba' })}/>
        {:else if activeApp === 'people'}<label class="app-search"><Users size={16}/><input bind:value={query} placeholder="搜索昵称或站点" /></label>{#each filteredPeople as [id, person]}<button class="person-row" on:click={() => { customMessage = `@${person.name} `; reply?.focus(); }}><img src={person.avatar} alt="" on:error={(e) => e.currentTarget.src = '/cat.svg'}><span><b>{person.name}</b><small>{person.site} · {rooms[key].members.includes(id) ? '在线' : '友站'}</small></span><Right size={15}/></button>{/each}
        {:else if activeApp === 'inbox'}<h4>仅与我有关 · {inboxStats.unread || 0}</h4>{#if notification}<div class="inbox-focus"><b>{notification.title}</b><span>{notification.body}</span>{#if notification.kind === 'reply' || notification.kind === 'mention' || notification.kind === 'long-reply'}<button class="app-action" on:click={() => { markNotificationSeen(notification.id, key, account); locate(notification.eventId); }}>回到原文</button>{/if}</div>{/if}{#each inboxNotes as item}<button class="notice-row" class:unread-note={!item.seen} on:click={() => openNotification(item)}><span class="notice-dot" style={`background:${item.priority >= 4 ? '#ffd15d' : '#ff90b4'}`}></span><span><b>{item.title}</b><small>{item.body}</small></span><Right size={15}/></button>{:else}<p class="quiet">还没有私人来信。公开消息仍留在茶室时间线里。</p>{/each}<details class="demo-drawer"><summary>演出与回归样例</summary>{#each demoNotices as item}<button class="notice-row" on:click={() => showNotice(item)}><span class="notice-dot" style={`background:${item.color}`}></span><span><b>{item.label}</b><small>{item.body}</small></span><Right size={15}/></button>{/each}</details>
        {:else if activeApp === 'album'}{#each photos as item}<button class="album-row" on:click={() => locate(item.id)}><img src={item.photo.src} alt={item.photo.alt}/><span><b>{item.photo.alt}</b><small>{day(item.time)} · 回到原文</small></span></button>{:else}<p class="quiet">这个房间还没有照片。</p>{/each}
        {:else if activeApp === 'saved'}<p class="scope">收藏只属于当前账号，合盖和切房都不会丢。</p>{#each stars as id}<button class="notice-row" on:click={() => locate(id)}><Star size={16} fill="currentColor"/><span><b>{lookup(room, id)?.name || '已保存的消息'}</b><small>{lookup(room, id)?.body || id}</small></span><Right size={15}/></button>{:else}<p class="quiet">还没有收藏，点聊天里的星星试试。</p>{/each}
        {:else if activeApp === 'board'}<div class="board-card"><Megaphone size={22}/><b>{room.notice}</b><p>公开范围会在发送前明确写出。</p></div>
        {:else if activeApp === 'fortune'}<div class="sky-card"><div class="sky-stars">✦　·　✧　　⋆<br/>　⋆　☾　·　✦</div><b>{todayFortune()}</b><p>吊坠进入我的夜空，九宫格进入当前房间的星空。</p><button class="app-action primary" on:click={goSky}><Moon size={16}/>打开夜空</button></div>
        {:else if activeApp === 'settings'}<h4><Palette size={17}/>整套皮肤</h4><div class="theme-list">{#each themes as item}<button class:chosen={themeId === item.id} on:click={() => setTheme(item.id)}><span style={`background:${item.shell}`}></span><b>{item.name}</b><small>{item.code}</small></button>{/each}</div><h4><Bell size={17}/>来信与声音</h4><label class="setting-row">铃声<select bind:value={ringtone} on:change={persist}><option value="soft">暖橘短音</option><option value="moon">月光单音</option><option value="silent">静音</option></select></label><label class="setting-row">夜间勿扰<input type="checkbox" bind:checked={quiet} on:change={toggleQuiet}/></label><label class="setting-row">减少动态<input type="checkbox" bind:checked={reduced} on:change={persist}/></label><div class="settings-actions"><button class="app-action" on:click={() => backside = true}><Camera size={16}/>翻到背面</button><button class="app-action" on:click={doHide}>隐藏手机</button></div><h4><Palette size={17}/>单独换壁纸</h4><div class="wallpaper-list">{#each Object.entries(wallpapers) as [id, value]}<button class:chosen={currentWallpaper === id} style={`--wall:${value}`} on:click={() => changeWallpaper(id)}>{id === 'sunset' ? '橘色日落' : id === 'night' ? '月夜屋顶' : '海盐电车'}</button>{/each}</div>
        {:else if activeApp === 'sync'}<div class="sync-card"><Cloud size={23}/><h4>个人库 · 设备同步</h4><p>收藏、命名讨论、阅读位置和私人来信只归当前账号。公开时间线不会因为同步改变。</p><div class="sync-status"><span>上次同步</span><b>{syncInfo.syncedAt ? new Date(syncInfo.syncedAt).toLocaleString('zh-CN') : '尚未同步'}</b></div><button class="app-action primary" on:click={syncCloud}><Check size={16}/>写入茶会云端</button><button class="app-action" on:click={pullCloud}><Cloud size={16}/>从另一台设备取回</button><button class="app-action" on:click={migrationDemo}>演练旧收藏迁移（128 条）</button>{#if $session.users[account]?.[key]?.migration}<p class="migration-report">迁移对账 · 成功 {$session.users[account][key].migration.imported} · 重复 {$session.users[account][key].migration.duplicate} · 待确认 {$session.users[account][key].migration.unresolved}</p>{/if}</div>
        {/if}</div></div>{/if}</div><span class="engrave">{currentTheme.code} <Star size={12} fill="currentColor"/> 04</span></div><span class="hinge"><i></i><b></b><i></i></span><div class="shell keypad full-keypad"><div class="soft-keys"><button on:click={back} aria-label="返回"><Left size={17}/></button><button class="call" on:click={enter} aria-label="进入茶室"><Message size={17}/></button></div><div class="nav-pad"><button on:click={() => move(-3)} aria-label="上"><Up size={17}/></button><button on:click={() => move(-1)} aria-label="左"><Left size={17}/></button><button class="ok" on:click={ok}>OK</button><button on:click={() => move(1)} aria-label="右"><Right size={17}/></button><button on:click={() => move(3)} aria-label="下"><Down size={17}/></button></div><div class="soft-keys"><button on:click={home} aria-label="主页"><Home size={17}/></button><button class="tune" on:click={() => launch('radio')} aria-label="音乐"><Music size={17}/></button></div></div></div>
  {/if}
  {#if currentPose !== 'stowed' && currentPose !== 'closed'}<div class="pose-controls" aria-label="翻盖机状态"><button class:chosen={currentPose === 'half'} on:click={() => setPose('half')}>半开</button><button class:chosen={currentPose === 'full'} on:click={() => setPose('full')}>全开</button><button on:click={() => backside = true}>背面</button><button on:click={() => setPose('closed')}>合盖</button><button on:click={() => setPose('stowed')}>收纳</button></div>{:else if currentPose === 'closed'}<div class="pose-controls compact" aria-label="翻盖机状态"><button on:click={() => setPose('half')}>半开</button><button on:click={() => setPose('stowed')}>收纳</button><button on:click={() => showNotice(demoNotices[0])}><Bell size={14}/>来信演出</button><button on:click={doHide}>隐藏</button></div>{/if}
  {#if currentPose !== 'stowed'}<Charm stars={stars} {sky} variant={charm} {pulse}/>{/if}
</aside>
