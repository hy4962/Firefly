<script lang="ts">
	import { onMount, tick } from "svelte";
	import {
		ArrowDown,
		Send,
		Smile,
		Search,
		Reply,
		Trash2,
		X,
		LogOut,
		RefreshCw,
		Copy,
		Check,
		Radio as RadioIcon,
		Globe2,
		Coffee,
		Cat,
		Users,
		UserRound,
		Eye,
		Music2,
		MessageCircle,
		FileText,
	} from "lucide-svelte";
	import Avatar from "./Avatar.svelte";
	import Radio from "./Radio.svelte";
	import {
		request,
		readOnlyPreview,
		day,
		clock,
		color,
		TeaError,
		type Line,
		type Guest,
		type Snapshot,
		type Room,
	} from "./client";
	import photo from "../../assets/images/DesktopWallpaper/kirino-headpat.webp?url";
	import outing from "../../assets/images/DesktopWallpaper/three.webp?url";
	import "./tea.css";

	let current: Room = "lobby",
		me: Guest | null = null,
		items: Line[] = [];
	let busy = false,
		loaded = false,
		emoji = false,
		unread = 0,
		away = false,
		landscape = false;
	let connection = "",
		notice = "",
		term = "",
		nickname = "",
		copied = false,
		cat = "",
		playing = false;
	let log: HTMLDivElement,
		input: HTMLTextAreaElement,
		modal: HTMLDialogElement,
		find: HTMLInputElement,
		nameField: HTMLInputElement;
	let modalOpen = false;
	let dialog: "consult" | "ticket" | "info" | "logout" | "erase" | "radio" | "search" | "people" | "message" =
		"ticket";
	let selected: Line | undefined,
		drafts = { local: "", lobby: "" };
	let quotes: Partial<Record<Room, Line>> = {};
	type Retry = { txn: string; body: string; reply?: string };
	let retries: Partial<Record<Room, Retry>> = {};
	let generation = 0,
		active: AbortController | undefined,
		timer: ReturnType<typeof setTimeout>,
		catTimer: ReturnType<typeof setTimeout>;
	let preview = false,
		mounted = false,
		track = "";
	const faces = [
		"🍊",
		"🍵",
		"🐈‍⬛",
		"🎧",
		"✨",
		"🌊",
		"👋",
		"🌙",
		"❤️",
		"👍",
		"🥹",
		"🤣",
		"🤔",
		"🫡",
		"😴",
		"🎉",
		"🍓",
		"🫧",
		"🍨",
		"🧋",
	];
	const rooms: Room[] = ["lobby", "local"];
	const titles = { lobby: "互联茶室", local: "本站闲聊" };
	const nick = (m: Line) => m.name.split(" · ")[0] || m.sender.split(":")[0];
	const site = (m: Line) =>
		m.sender
			.split(":")
			.slice(1)
			.join(":")
			.replace(/^matrix\./, "");
	const short = (m?: Line) => (m ? nick(m) + " · " + m.body.slice(0, 85) : "原消息不在最近记录中");
	$: local = current === "local";
	$: title = titles[current];
	$: filtered = [...items]
		.reverse()
		.filter(
			(m) =>
				!term.trim() ||
				(m.name + " " + site(m) + " " + m.body).toLowerCase().includes(term.trim().toLowerCase()),
		);
	$: people = [...new Map([...items].reverse().map((m) => [m.sender, m])).values()];
	$: index = new Map(items.map((e) => [e.id, e]));
	$: text = drafts[current];
	$: reply = quotes[current];
	function bottom() {
		if (log) log.scrollTop = log.scrollHeight;
		unread = 0;
		away = false;
	}
	function nearBottom() {
		return log && log.scrollHeight - log.scrollTop - log.clientHeight < 64;
	}
	function position() {
		away = !nearBottom();
		if (!away) unread = 0;
	}
	function cancel() {
		clearTimeout(timer);
		active?.abort();
		generation++;
	}
	async function load() {
		cancel();
		if (!mounted || document.hidden) return;
		const controller = new AbortController();
		active = controller;
		const seq = generation;
		try {
			const data = await request<Snapshot>("/events?room=" + current, undefined, controller.signal);
			if (seq !== generation || !mounted) return;
			const follow = nearBottom() || !loaded;
			const last = items.at(-1);
			const anchor =
				!follow &&
				Array.from(log.querySelectorAll<HTMLElement>("[data-line]")).find(
					(el) => el.getBoundingClientRect().bottom > log.getBoundingClientRect().top,
				);
			const y = anchor ? anchor.getBoundingClientRect().top : 0;
			if (last && !follow && data.events.at(-1)?.id !== last.id) {
				const offset = data.events.findIndex((m) => m.id === last.id);
				unread += offset >= 0 ? data.events.length - offset - 1 : data.events.length;
			}
			items = data.events;
			me = data.me;
			connection = "";
			loaded = true;
			await tick();
			if (seq !== generation) return;
			if (follow) bottom();
			else if (anchor && anchor.isConnected) log.scrollTop += anchor.getBoundingClientRect().top - y;
		} catch (e) {
			if (seq === generation && mounted) connection = (e as Error).message;
		} finally {
			if (mounted && seq === generation) timer = setTimeout(load, connection ? 15000 : 4000);
		}
	}
	onMount(() => {
		preview = readOnlyPreview();
		mounted = true;
		function visible() {
			if (document.hidden) cancel();
			else if (!busy) load();
		}
		function sync() {
			const player = (
				window as Window & {
					__fireflyMusic?: { getState: () => { isPlaying: boolean; track?: { name: string } } };
				}
			).__fireflyMusic;
			const s = player?.getState();
			playing = !!s?.isPlaying;
			track = s?.track?.name || "";
		}
		function resize() {
			const v = window.visualViewport;
			if (v && v.scale === 1) document.body.style.setProperty("--tea-height", v.height + "px");
			if (!away) tick().then(bottom);
		}
		window.visualViewport?.addEventListener("resize", resize);
		document.addEventListener("visibilitychange", visible);
		window.addEventListener("online", visible);
		window.addEventListener("fm:play-state", sync);
		window.addEventListener("fm:track", sync);
		resize();
		sync();
		load();
		return () => {
			mounted = false;
			cancel();
			clearTimeout(catTimer);
			window.visualViewport?.removeEventListener("resize", resize);
			document.body.style.removeProperty("--tea-height");
			document.removeEventListener("visibilitychange", visible);
			window.removeEventListener("online", visible);
			window.removeEventListener("fm:play-state", sync);
			window.removeEventListener("fm:track", sync);
		};
	});
	function change(key: Room) {
		if (current === key || busy) return;
		current = key;
		loaded = false;
		items = [];
		unread = 0;
		away = false;
		connection = notice = term = "";
		emoji = false;
		load();
	}
	async function popup(mode: typeof dialog, line?: Line) {
		if (busy) return;
		dialog = mode;
		selected = line;
		notice = "";
		copied = false;
		emoji = false;
		term = "";
		await tick();
		if (!modal.open) modal.showModal();
		modalOpen = true;
		if (mode === "ticket") nameField.focus();
		if (mode === "search") find.focus();
	}
	function close() {
		if (modal.open) modal.close();
		notice = "";
	}
	async function submitModal() {
		if (busy) return;
		busy = true;
		notice = "";
		cancel();
		try {
			if (dialog === "ticket") {
				me = await request<Guest>("/session", { name: nickname.trim() });
				nickname = "";
			} else if (dialog === "logout") {
				await request("/logout", {});
				me = null;
				retries = {};
				drafts = { local: "", lobby: "" };
				quotes = {};
			} else if (dialog === "erase" && selected) {
				await request("/redact?room=" + current, {
					event: selected.id,
					txn: crypto.randomUUID(),
					publicLobby: !local,
				});
				if (reply?.id === selected.id) quotes[current] = undefined;
			}
			close();
			await tick();
			if (dialog === "ticket") input?.focus();
		} catch (e) {
			notice = (e as Error).message;
		} finally {
			busy = false;
			load();
		}
	}
	async function send() {
		if (busy || connection || !loaded) return;
		if (!me) {
			popup("ticket");
			return;
		}
		if (!text.trim()) return;
		busy = true;
		emoji = false;
		notice = "";
		cancel();
		const body = text.trim();
		let retry = retries[current];
		if (!retry || retry.body !== body || retry.reply !== reply?.id)
			retry = retries[current] = { body, reply: reply?.id, txn: crypto.randomUUID() };
		try {
			await request("/send?room=" + current, { ...retry, publicLobby: !local });
			drafts[current] = "";
			quotes[current] = undefined;
			retries[current] = undefined;
			bottom();
		} catch (e) {
			if (e instanceof TeaError && e.code === "SIGN_IN") me = null;
			notice = (e as Error).message;
		} finally {
			busy = false;
			load();
			await tick();
			input?.focus();
		}
	}
	async function copy(value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
		} catch {
			notice = "复制失败，请手动选择文字。";
		}
	}
	function insert(face: string) {
		const start = input.selectionStart;
		const next = text.slice(0, start) + face + text.slice(input.selectionEnd);
		if (next.length > 800) return;
		drafts[current] = next;
		emoji = false;
		tick().then(() => {
			input.focus();
			input.setSelectionRange(start + face.length, start + face.length);
		});
	}
	function jump(id: string) {
		close();
		const el = document.getElementById("tea-" + id);
		if (el) {
			el.scrollIntoView({ block: "center" });
			el.focus({ preventScroll: true });
		} else notice = "这条消息不在最近记录中。";
	}
	function quote(line: Line) {
		close();
		quotes[current] = line;
		tick().then(() => input.focus());
	}
	const topics = [
		"你有没有一个，连最亲近的人都不知道的爱好？",
		"如果只能给黑猫安利一部动画，你会选哪部？",
		"第一次去秋叶原，你最想带回家什么？",
	];

	async function startTopic(topic: string) {
		const draft = drafts[current];
		const next = draft ? draft + (draft.endsWith("\n") ? "" : "\n") + topic : topic;
		if (next.length > 800) {
			notice = "草稿快满了，先腾一点位置吧。";
			return;
		}
		drafts[current] = next;
		close();
		await tick();
		input.focus();
		input.setSelectionRange(next.length, next.length);
	}

	function strokeCat() {
		const words = ["呼噜呼噜…", "喵，靠窗的位置留给你。", "小声点，我在梦里捞鱼。", "今天也辛苦啦。"];
		cat = words[Math.floor(Math.random() * words.length)];
		clearTimeout(catTimer);
		catTimer = setTimeout(() => (cat = ""), 3000);
	}
	function view() {
		landscape = !landscape;
		emoji = false;
	}
	function keys(e: KeyboardEvent) {
		if (e.key === "Escape" && !modal.open) {
			if (emoji) emoji = false;
			else if (landscape) view();
		}
	}
</script>

<svelte:window on:keydown={keys}/>
<div class="tea" class:landscape>
 <div class="seaside" aria-hidden="true"></div>
 {#if !landscape}
  <button class="polaroid" aria-haspopup="dialog" title="桐乃的「人生咨询」" aria-label="打开桐乃的人生咨询" on:click={()=>popup("consult")}>
   <img class="snap" src={photo} alt="被摸头的桐乃" width="210" height="160" />
   <span class="barrettes" aria-hidden="true"></span>
   <svg viewBox="0 0 180 38" fill="none" aria-hidden="true" class="autograph">
    <g stroke="#404c70" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">
     <path d="M30 14Q51 0 44 10L30 31M62 5L37 19Q45 32 58 29M57 19Q46 38 65 20M60 14l1-1M64 21l-2 8q7-16 13-11l-2 3M81 17q-11 22 7 3M84 12l1-1M90 17l-4 11q15-20 11-6t10-1M115 18c-3-7-16 9-7 10 6 1 12-14 5-10 3 6 8 4 11 1"/>
     <path d="M38 36q35-7 84-5" stroke="#ffae57"/>
     <path d="M139 27Q117 10 131 10q6-1 7 6 4-12 11-8 8 5-10 19Z" stroke="#ef7799"/>
    </g>
   </svg>
  </button>
 {/if}
 <button class="catspot" aria-label="摸摸窗台上的猫" on:click={strokeCat}>
   {#if cat}<span class="purr">{cat}</span>{:else}<span class="snooze" aria-hidden="true">z<sup>z</sup></span>{/if}
 </button>
 <button class="tuner" title="打开窗边电台" aria-label="窗边收音机" on:click={()=>popup("radio")}>
  <span class:playing><Music2 size={16}/>{playing?track:"窗边电台"}</span>
 </button>
 <div class="conversation" inert={landscape}>
  <header class="tea-head">
   <button class="mark" aria-haspopup="dialog" on:click={()=>popup("consult")} aria-label="千叶茶室 · 桐乃的人生咨询" title="打开人生咨询">
    <img src="/assets/images/kirino.webp" alt="" width="44" height="44"/>
    <span>千叶<em>茶室</em><small>CHIBA KISSA</small></span>
   </button>
   <div class="switcher">
    {#each rooms as key}
     <button class:active={current===key} aria-pressed={current===key} disabled={busy} on:click={()=>change(key)}>
      {#if key==="lobby"}<Globe2 size={17}/>{:else}<Coffee size={17}/>{/if}{titles[key]}
     </button>
    {/each}
   </div>
   <div class="tools">
    <button title="查找消息" aria-label="查找消息" on:click={()=>popup("search")}><Search size={19}/></button>
    <button title="最近发言" aria-label="最近发言" on:click={()=>popup("people")}><Users size={19}/></button>
    <button class="radio-btn" title="窗边电台" aria-label="窗边电台" on:click={()=>popup("radio")}><RadioIcon size={19}/></button>
    <button title="只看风景" aria-label="只看风景" on:click={view}><Eye size={19}/></button>
   </div>
  </header>
  <div class="stage">
   <div class="log" role="log" aria-label={title} aria-live="off" bind:this={log} on:scroll={position}>
    {#if !loaded}
     <div class="quiet">{#if connection}<p>{connection}</p><button on:click={load}><RefreshCw size={16}/> 重新连接</button>{:else}<Coffee size={26}/> 正在接入{title}…{/if}</div>
    {:else if !items.length}
     <div class="quiet"><Cat size={32}/><strong>第一杯茶，留给你。</strong>还没有消息，来打个招呼吧。</div>
    {:else}
     {#each items as m,i (m.id)}
      {@const previous=items[i-1]}
      {@const mine=m.sender===me?.user}
      {@const newDay=!previous||day(previous.time)!==day(m.time)}
      {@const grouped=!newDay&&previous.sender===m.sender&&m.time-previous.time<180000}
      {#if newDay}<div class="date">{day(m.time)}</div>{/if}
      <article data-line id={"tea-"+m.id} tabindex="-1" class:mine class:grouped>
       <button class="portrait" aria-label={"查看 "+nick(m)+" 的消息"} on:click={()=>popup("message",m)}><Avatar id={m.sender}/></button>
       <div class="bubble">
        {#if !grouped}
         <div class="byline">
          <b style:color={color(m.sender)}>{nick(m)}</b>
          <span title={m.sender}>{site(m)}</span>
          <time datetime={new Date(m.time).toISOString()}>{clock(m.time)}</time>
         </div>
        {/if}
        {#if m.reply}<button class="reference" on:click={()=>jump(m.reply!)}><Reply size={14}/><span>{short(index.get(m.reply))}</span></button>{/if}
        <div class="body" dir="auto">{#if m.body.startsWith("[附件] ")}<FileText size={16}/> {m.body.slice(5)||"附件"}{:else}{#each m.body.split(/(https?:\/\/[^\s<>"「」]+)/g) as part}{#if /^https?:\/\//.test(part)}<a href={part} rel="noopener noreferrer nofollow ugc" target="_blank">{part}</a>{:else}{part}{/if}{/each}{/if}</div>
       </div>
       <div class="row-actions">
        <button aria-label="回复" title="回复" on:click={()=>quote(m)}><Reply size={16}/></button>
        <button aria-label="消息操作" title="消息操作" on:click={()=>popup("message",m)}>•••</button>
       </div>
      </article>
     {/each}
    {/if}
   </div>
   {#if away}<button class="latest" on:click={bottom}><ArrowDown size={15}/>{unread?unread+" 条新消息":"回到最新"}</button>{/if}
  </div>
  <div class="composer">
   {#if notice&&!modalOpen || connection&&loaded}
    <div class="feedback" role="status">{connection||notice}
     {#if connection}<button on:click={load}>重连</button>{:else}<button aria-label="关闭提示" on:click={()=>notice=""}><X size={16}/></button>{/if}
    </div>
   {/if}
   {#if emoji}
    <div class="faces">{#each faces as face}<button on:click={()=>insert(face)}>{face}</button>{/each}</div>
   {/if}
   {#if reply}<div class="quoting"><Reply size={15}/><span>{short(reply)}</span><button aria-label="取消回复" on:click={()=>quotes[current]=undefined}><X size={16}/></button></div>{/if}
   <div class="write">
    <button class="identity" aria-label="茶室信息与访客身份" title={me?.name||"茶室信息与访客身份"} on:click={()=>popup("info")}>
     {#if me}<Avatar id={me.user} size={32}/>{:else}<UserRound size={20}/>{/if}
    </button>
    <textarea placeholder={local?"放学了，聊聊今天的事…":"有什么想找大家商量的？"} aria-label={"发送到"+title} rows="1" maxlength="800" bind:this={input} bind:value={drafts[current]} readonly={busy}
      on:focus={()=>emoji=false}
      on:keydown={e=>{if(e.key==="Enter"&&!e.isComposing&&e.keyCode!==229&&!e.shiftKey&&!matchMedia("(pointer: coarse)").matches){e.preventDefault();send()}}}></textarea>
    <button aria-label="表情" class:chosen={emoji} aria-expanded={emoji} on:click={()=>emoji=!emoji}><Smile size={22}/></button>
    <button class="send" aria-label={me?"发送消息":"设置昵称后发言"} disabled={busy||!loaded||!!connection||!!me&&!text.trim()} on:click={send}>
     <span>{busy?"请稍候":me?"发送":"取昵称"}</span><Send size={18}/>
    </button>
   </div>
   <div class="footnote"><span><i class:lost={!!connection}></i>{connection?"正在重连":!loaded?"连接中":preview?"本地只读预览":local?"本站公开":"跨站公开"}{me?" · "+me.name:" · 访客"}</span>
    <button class="mobile-cat" on:click={strokeCat}><Cat size={15}/>{cat||"摸摸猫"}</button>
    <button class="topic-shortcut" on:click={()=>popup("consult")}><b aria-hidden="true">★</b> 人生咨询</button>
    <span class="hint">{text.length?text.length+" / 800":"Enter 发送   ·   Shift + Enter 换行"}</span>
   </div>
  </div>
 </div>
 {#if landscape}<button class="back" on:click={view}><MessageCircle size={17}/> 回到茶室</button>{/if}

 <dialog bind:this={modal} class="ticket" class:consulting={dialog==="consult"} aria-label={dialog==="consult"?"人生咨询":"茶室菜单"} on:cancel={e=>{if(busy)e.preventDefault()}} on:close={()=>{modalOpen=false;notice="";if(dialog==="radio")dialog="info"}}>
  {#if dialog==="radio"}
   <Radio {close}/>
  {:else}
   <div class="dialog-head">
    <h2>{({consult:"人生咨询",ticket:"取个昵称",info:"千叶茶室",logout:"退出茶室？",erase:"撤回这条消息？",search:"查找消息",people:"最近发言",message:"消息详情"})[dialog]}</h2>
    <button aria-label="关闭" disabled={busy} on:click={close}><X size={20}/></button>
   </div>
   {#if dialog==="consult"}
    <div class="consult">
     <div class="snapshot">
      <img src={outing} alt="京介、黑猫和桐乃一起逛秋叶原" width="400" height="203"/>
      <span class="barrettes" aria-hidden="true"></span>
     </div>
     <p>「有件事，想找你商量一下。」</p>
     {#each topics as topic}
      <button class="prompt-note" on:click={()=>startTopic(topic)}>
       <span aria-hidden="true">★</span>{topic}
      </button>
     {/each}
     <small>点一句，放进「{title}」的草稿。</small>
    </div>
   {:else if dialog==="search"||dialog==="people"}
    {#if dialog==="search"}<input type="search" placeholder="搜索昵称、站点或消息" aria-label="查找消息" bind:this={find} bind:value={term}/>{/if}
    <p>{title} · {dialog==="search"?"匹配 "+filtered.length+" 条":"最近记录中的 "+people.length+" 人"}，点击跳转</p>
    <div class="matches">
     {#each (dialog==="search"?filtered:people) as m (m.id)}
      <button on:click={()=>jump(m.id)}><Avatar id={m.sender} size={30}/><span><b>{nick(m)}</b> · {site(m)}<small>{m.body}</small></span><time>{clock(m.time)}</time></button>
     {:else}<p>没有找到相关消息。</p>{/each}
    </div>
   {:else if dialog==="info"}
    <p>互联茶室里的消息会同步到其他站点。本站闲聊也公开可见，请勿透露个人隐私。</p>
    {#if me}
     <strong>{me.name}</strong><p class="mxid">{me.user}</p>
     <button class="action" on:click={()=>copy(me!.user)}>{#if copied}<Check size={16}/>已复制{:else}<Copy size={16}/>复制账号 ID{/if}</button>
     <button class="action danger" on:click={()=>popup("logout")}><LogOut size={16}/>退出当前身份</button>
    {:else}
     <button class="action solid" on:click={()=>popup("ticket")}>取个昵称</button>
    {/if}
   {:else if dialog==="message"&&selected}
    <b>{nick(selected)} · {clock(selected.time)}</b>
    <p class="mxid">{selected.sender}</p>
    <div class="excerpt">{selected.body}</div>
    <button class="action" on:click={()=>quote(selected!)}><Reply size={16}/>回复</button>
    <button class="action" on:click={()=>copy(selected!.body)}><Copy size={16}/>{copied?"已复制":"复制内容"}</button>
    {#if selected.sender===me?.user}
     <button class="action danger" on:click={()=>popup("erase",selected)}><Trash2 size={16}/>撤回</button>
    {/if}
   {:else}
    <form on:submit|preventDefault={submitModal}>
     {#if dialog==="ticket"}
      <p>{#if preview}当前为本地只读预览，请在博客正式域名下设置昵称。{:else}在这台设备上保留 30 天。第一次发言时会加入所选房间，{local?"本站访客":"互联的各站访客"}都能看见你的发言。{/if}</p>
      <input aria-label="昵称" placeholder="你的昵称，最多 16 个字" bind:this={nameField} maxlength="16" required bind:value={nickname} autocomplete="nickname"/>
     {:else if dialog==="logout"}
      <p>退出后将丢失这个访客身份和草稿，之前发送的消息会保留。</p>
     {:else}
      <div class="excerpt">{selected?.body}</div>
     {/if}
     <button class="action solid" type="submit" disabled={busy||dialog==="ticket"&&(preview||!nickname.trim())}>{busy?"请稍候…":dialog==="ticket"?"进入茶室":dialog==="erase"?"确认撤回":"确认退出"}</button>
    </form>
   {/if}
   {#if notice}<p role="alert">{notice}</p>{/if}
  {/if}
 </dialog>
</div>
