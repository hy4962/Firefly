<script>
	import { tick } from "svelte";
	import { PROFILES, computeThreadStats } from "./store.js";
	import { playKeyTap } from "./sound.js";

	let {
		roomTitle = "关于那盏小台灯",
		messages = [],
		a3Delivered = false,
		a4Sent = false,
		savedIds = [],
		draft = "",
		lampLit = false,
		soundOn = true,
		highlightId = null,
		highlightSeq = 0,
		onBackToBlog = () => {},
		onOpenSky = () => {},
		onOpenPolaroid = () => {},
		onTriggerA3 = () => {},
		onToggleSave = () => {},
		onDraftChange = () => {},
		onSendReply = () => {},
		onToggleSound = () => {},
	} = $props();

	let stats = $derived(computeThreadStats(messages, "A1"));
	let oldMessages = $derived(messages.filter((m) => m.dateLabel === "2026-11-17"));
	let todayMessages = $derived(messages.filter((m) => m.dateLabel === "2026-12-19"));
	let savedCount = $derived(savedIds.length);
	let a1 = $derived(stats.byId.get("A1"));
	let focusedId = $state(null);
	let threadScrollEl = $state(null);

	// 外部跳转（例如夜空点星回现场）或内部点引用签定位原话
	$effect(() => {
		const seq = highlightSeq;
		const id = highlightId;
		if (id && seq >= 0) {
			scrollToMessage(id);
		}
	});

	async function scrollToMessage(id) {
		await tick();
		const target = document.getElementById(`msg-${id}`);
		if (!target) return;
		focusedId = id;
		target.scrollIntoView({ behavior: "smooth", block: "center" });
		setTimeout(() => {
			if (focusedId === id) focusedId = null;
		}, 2400);
	}

	function handleInput(e) {
		onDraftChange(e.currentTarget.value);
		playKeyTap(soundOn);
	}

	function handleSubmit(e) {
		e?.preventDefault();
		const text = draft.trim();
		if (!text) return;
		onSendReply(text);
	}

	function handleKeydown(e) {
		if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			handleSubmit();
		}
	}

	function openSkyFromButton(e) {
		const rect = e.currentTarget.getBoundingClientRect();
		onOpenSky({
			x: (rect.left + rect.width / 2) / window.innerWidth,
			y: (rect.top + rect.height / 2) / window.innerHeight,
		});
	}
</script>

<section class="manga-shell" aria-label="放学后漫画茶室">
	<header class="manga-topbar">
		<div class="top-left">
			<button type="button" class="back-btn" onclick={onBackToBlog}>
				← 回到博客
			</button>
			<div class="room-heading">
				<strong>{roomTitle}</strong>
				<span class="px-label">茶室 · 本地样例</span>
			</div>
		</div>

		<div class="top-right">
			<!-- 薄荷绿袖珍磁带氛围条（仅作点缀与静音控制，不越界做完整电台） -->
			<button
				type="button"
				class="tape-badge"
				aria-pressed={soundOn}
				onclick={onToggleSound}
				title="切换合成音效开关"
			>
				<span class="reel" class:is-on={soundOn} aria-hidden="true"></span>
				<span class="tape-text px-label">{soundOn ? "SIDE A · 音效开" : "SIDE A · 静音"}</span>
			</button>

			<button
				type="button"
				class="sky-btn"
				onclick={openSkyFromButton}
				aria-label={`打开夜空星图，已收藏 ${savedCount} 颗星`}
			>
				<span>★ 夜空</span>
				{#if savedCount > 0}
					<b class="sky-num px-label">{savedCount}</b>
				{/if}
			</button>
		</div>
	</header>

	<div class="manga-paper" bind:this={threadScrollEl}>
		<!-- 第一格：2026-11-17 -->
		<div class="panel-frame panel-past" aria-label="2026年11月17日的讨论">
			<div class="panel-stamp">
				<span class="date-chip px-label">2026.11.17 · 第 1 格</span>
				<span class="thread-count px-label" data-testid="a1-thread-stats">
					A1 下：{stats.directReplies.length} 条直接回复 · {stats.descendants.length} 条后续
				</span>
			</div>

			<div class="bubble-list">
				{#each oldMessages as msg (msg.id)}
					{@const profile = PROFILES[msg.sender]}
					{@const isMe = msg.sender === "me"}
					{@const saved = savedIds.includes(msg.id)}
					{@const parent = msg.replyTo ? stats.byId.get(msg.replyTo) : null}
					<article
						id={`msg-${msg.id}`}
						class="manga-row"
						class:is-me={isMe}
						class:is-reply={!!parent}
						class:is-focused={focusedId === msg.id}
						data-msg-id={msg.id}
					>
						{#if parent}
							<span class="thread-stem" aria-hidden="true"></span>
						{/if}
						<img src={profile.avatar} alt={`${profile.name}的头像`} class="avatar" />
						<div class="bubble-col">
							<div class="meta-line">
								<strong>{profile.name}</strong>
								<span class="px-label">{msg.timeLabel} · {msg.id}</span>
								{#if saved}
									<span class="saved-tag px-label">已收藏</span>
								{/if}
							</div>
							<div class="bubble" class:is-amber={isMe}>
								{#if parent}
									<button type="button" class="quote-ref" onclick={() => scrollToMessage(parent.id)}>
										↩ {PROFILES[parent.sender].name}：{parent.body}
									</button>
								{/if}
								<p>{msg.body}</p>
							</div>
						</div>
						<button
							type="button"
							class="save-btn"
							class:is-saved={saved}
							aria-pressed={saved}
							aria-label={saved ? `取消收藏 ${msg.id}` : `收藏 ${msg.id}`}
							onclick={(e) => onToggleSave(msg.id, e.currentTarget)}
						>
							{saved ? "★" : "☆"}
						</button>
					</article>
				{/each}
			</div>
		</div>

		<!-- 跨越 32 天的时空折页带 -->
		{#if a3Delivered}
			<div class="time-fold" role="separator" aria-label="相隔 32 天">
				<div class="fold-ribbon">
					<!-- 极简隐晦双发夹线稿 -->
					<svg viewBox="0 0 34 18" class="hairpin-mark" aria-hidden="true">
						<rect x="2" y="2" width="28" height="4.5" rx="2.2" fill="#FF90B4" stroke="#292433" stroke-width="1.6" transform="rotate(6 16 4)" />
						<rect x="4" y="10" width="28" height="4.5" rx="2.2" fill="#FF90B4" stroke="#292433" stroke-width="1.6" transform="rotate(6 18 12)" />
					</svg>
					<span class="fold-text">翻过 <strong>32</strong> 页</span>
					<span class="fold-dates px-label">11.17 → 12.19</span>
				</div>
				{#if a1}
					<button type="button" class="fold-jump px-label" onclick={() => scrollToMessage("A1")}>
						回看 A1 原话 ↑
					</button>
				{/if}
			</div>

			<!-- 第二格：2026-12-19 -->
			<div class="panel-frame panel-now" aria-label="2026年12月19日的来信与回复">
				<div class="panel-stamp">
					<span class="date-chip now px-label">2026.12.19 · 第 2 格</span>
					<span class="now-hint">此刻的回声</span>
				</div>

				<div class="bubble-list">
					{#each todayMessages as msg (msg.id)}
						{@const profile = PROFILES[msg.sender]}
						{@const isMe = msg.sender === "me"}
						{@const saved = savedIds.includes(msg.id)}
						{@const parent = msg.replyTo ? stats.byId.get(msg.replyTo) : null}
						<article
							id={`msg-${msg.id}`}
							class="manga-row"
							class:is-me={isMe}
							class:is-focused={focusedId === msg.id}
							data-msg-id={msg.id}
						>
							<img src={profile.avatar} alt={`${profile.name}的头像`} class="avatar" />
							<div class="bubble-col">
								<div class="meta-line">
									<strong>{profile.name}</strong>
									<span class="px-label">{msg.timeLabel} · {msg.id}</span>
									{#if saved}
										<span class="saved-tag px-label">已收藏</span>
									{/if}
								</div>
								<div class="bubble" class:is-amber={isMe}>
									{#if parent}
										<button
											type="button"
											class="quote-ref"
											class:is-long={msg.id === "A3"}
											onclick={() => scrollToMessage(parent.id)}
										>
											↩ {msg.id === "A3" ? "32 天前 · " : ""}{PROFILES[parent.sender].name}：{parent.body}
										</button>
									{/if}
									<p>{msg.body}</p>
								</div>

								{#if msg.id === "A4"}
									<!-- 彩蛋道具：不改动 A4 文本、不伪造新消息，只在画格旁附一张可拨动开关的拍立得 -->
									<button type="button" class="polaroid-sticker" class:is-lit={lampLit} onclick={onOpenPolaroid}>
										<span>{lampLit ? "💡 小台灯已亮起 · 再看一眼" : "📷 修灯拍立得 · 按下开关"}</span>
									</button>
								{/if}
							</div>
							<button
								type="button"
								class="save-btn"
								class:is-saved={saved}
								aria-pressed={saved}
								aria-label={saved ? `取消收藏 ${msg.id}` : `收藏 ${msg.id}`}
								onclick={(e) => onToggleSave(msg.id, e.currentTarget)}
							>
								{saved ? "★" : "☆"}
							</button>
						</article>
					{/each}
				</div>
			</div>
		{:else}
			<div class="quiet-panel">
				<p>停在 2026-11-17。还没有新的回声。</p>
				<button type="button" class="trigger-inline" onclick={onTriggerA3}>
					投递「阿澄来信」
				</button>
			</div>
		{/if}
	</div>

	<!-- 底部漫画回复区：与半开盖翻盖机共用同一份草稿 -->
	<footer class="manga-composer">
		<form class="composer-form" onsubmit={handleSubmit}>
			<div class="composer-meta px-label">
				{#if a4Sent}
					<span>已完成本期 A1–A4 名场面 · 可点星星或吊坠进入夜空</span>
				{:else if a3Delivered}
					<span>正在回复 A3（阿澄）· 与翻盖机实时共享草稿</span>
				{:else}
					<span>等待阿澄来信投递后再回复 A3</span>
				{/if}
			</div>
			<div class="composer-row">
				<label class="sr-only" for="manga-reply-input">在漫画茶室回复阿澄</label>
				<textarea
					id="manga-reply-input"
					rows="1"
					maxlength="240"
					value={draft}
					disabled={!a3Delivered}
					placeholder={!a3Delivered ? "先触发「阿澄来信」…" : a4Sent ? "A4 已发送（可留作笔记）" : "在这里或翻盖机里输入回复（例：亮了，给你看！）"}
					oninput={handleInput}
					onkeydown={handleKeydown}
				></textarea>
				<button
					type="submit"
					class="send-btn"
					disabled={!a3Delivered || !draft.trim() || a4Sent}
				>
					{a4Sent ? "已发" : "发送"}
				</button>
			</div>
		</form>
	</footer>
</section>

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
	}

	.manga-shell {
		position: relative;
		z-index: 1;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		max-width: 920px;
		margin: 0 auto;
		padding: 68px 20px 28px;
	}

	.manga-topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 18px;
	}
	.top-left,
	.top-right {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.back-btn,
	.sky-btn,
	.tape-badge {
		min-height: var(--tap-min);
		padding: 0 14px;
		border-radius: var(--r-pill);
		border: var(--line-md);
		background: var(--bubble);
		box-shadow: var(--shadow-sm);
		font-size: 14px;
		font-weight: 800;
		display: inline-flex;
		align-items: center;
		gap: 7px;
		white-space: nowrap;
		transition: transform var(--t-fast);
	}
	.back-btn:active,
	.sky-btn:active,
	.tape-badge:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
	.room-heading {
		display: flex;
		flex-direction: column;
		line-height: 1.2;
	}
	.room-heading strong {
		font-size: 16.5px;
	}
	.room-heading span {
		font-size: 11px;
		color: var(--ink-muted);
	}

	.tape-badge {
		background: var(--mint);
		font-size: 12px;
	}
	.tape-badge[aria-pressed="false"] {
		background: #e2e8e5;
		color: var(--ink-soft);
	}
	.reel {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 2px solid var(--ink);
		background: var(--paper);
	}
	.reel.is-on {
		background: var(--amber);
	}

	.sky-btn {
		background: var(--sky);
		color: var(--moon);
	}
	.sky-num {
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--star-warm);
		color: var(--ink);
		font-size: 11px;
	}

	.manga-paper {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 18px;
		padding-bottom: 18px;
	}

	/* 漫画分格：仅边缘带轻量网点感，文字背后绝对干净 */
	.panel-frame {
		position: relative;
		background: var(--bubble);
		border: var(--line-lg);
		border-radius: var(--r-card);
		padding: 18px 20px 22px;
		box-shadow: var(--shadow-md);
		overflow: hidden;
	}
	.panel-past {
		background:
			radial-gradient(rgba(232, 185, 118, 0.22) 1px, transparent 1.2px) 0 0 / 10px 10px,
			#fffaf0;
	}
	.panel-now {
		background: var(--paper-soft);
	}

	.panel-stamp {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
		margin-bottom: 16px;
		padding-bottom: 10px;
		border-bottom: 1.5px dashed rgba(41, 36, 51, 0.22);
	}
	.date-chip {
		padding: 3px 11px;
		border-radius: 999px;
		background: var(--paper);
		border: 2px solid var(--ink);
		font-size: 12px;
		font-weight: 800;
	}
	.date-chip.now {
		background: var(--pink-hi);
	}
	.thread-count,
	.now-hint {
		font-size: 12px;
		font-weight: 700;
		color: var(--ink-soft);
	}

	.bubble-list {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.manga-row {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 6px;
		border-radius: 16px;
		transition: background-color 260ms, box-shadow 260ms;
	}
	.manga-row.is-me {
		flex-direction: row-reverse;
	}
	.manga-row.is-reply {
		padding-left: 28px;
	}
	.thread-stem {
		position: absolute;
		left: 12px;
		top: -10px;
		bottom: 20px;
		width: 2px;
		background: rgba(41, 36, 51, 0.24);
		border-radius: 2px;
	}
	.manga-row.is-focused {
		background: rgba(255, 196, 93, 0.28);
		box-shadow: 0 0 0 3px var(--ink);
	}

	.avatar {
		width: 44px;
		height: 44px;
		border-radius: 12px;
		border: var(--line-md);
		object-fit: cover;
		background: var(--paper);
		flex-shrink: 0;
	}
	.bubble-col {
		display: flex;
		flex-direction: column;
		gap: 5px;
		max-width: min(560px, calc(100% - 108px));
		min-width: 0;
	}
	.manga-row.is-me .bubble-col {
		align-items: flex-end;
	}
	.meta-line {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		flex-wrap: wrap;
	}
	.meta-line span {
		font-size: 11px;
		color: var(--ink-muted);
	}
	.saved-tag {
		padding: 1px 6px;
		border-radius: 99px;
		border: 1.5px solid var(--ink);
		background: var(--amber);
		color: var(--ink) !important;
		font-weight: 800;
	}

	.bubble {
		background: var(--bubble);
		border: var(--line-md);
		border-radius: 4px 18px 18px 18px;
		padding: 11px 15px;
		box-shadow: var(--shadow-sm);
	}
	.bubble.is-amber {
		background: var(--amber);
		border-radius: 18px 4px 18px 18px;
	}
	.bubble p {
		margin: 0;
		font-size: 16px;
		line-height: 1.6;
		color: var(--ink);
		word-break: break-word;
	}

	.quote-ref {
		display: block;
		width: 100%;
		text-align: left;
		margin-bottom: 7px;
		padding: 5px 9px;
		border-radius: 8px;
		background: rgba(255, 248, 233, 0.85);
		border-left: 4px solid rgba(41, 36, 51, 0.45);
		font-size: 12.5px;
		line-height: 1.4;
		color: var(--ink-soft);
	}
	.quote-ref.is-long {
		border-left-color: var(--pink-shade);
		background: #fff2f6;
	}
	.quote-ref:hover {
		text-decoration: underline;
	}

	.save-btn {
		width: var(--tap-min);
		height: var(--tap-min);
		border-radius: 50%;
		border: 2px solid transparent;
		font-size: 20px;
		line-height: 1;
		color: var(--ink-muted);
		display: grid;
		place-items: center;
		flex-shrink: 0;
		transition: transform var(--t-fast), background-color var(--t-fast), border-color var(--t-fast);
	}
	.save-btn:hover {
		background: rgba(255, 196, 93, 0.25);
		border-color: rgba(41, 36, 51, 0.2);
	}
	.save-btn.is-saved {
		color: var(--amber-deep);
		background: var(--paper);
		border-color: var(--ink);
		box-shadow: 2px 2px 0 var(--ink);
	}

	.polaroid-sticker {
		margin-top: 6px;
		min-height: 38px;
		padding: 0 14px;
		border-radius: 10px;
		border: 2px dashed var(--ink);
		background: var(--paper);
		font-size: 13px;
		font-weight: 800;
		transform: rotate(-1deg);
		transition: transform var(--t-fast), background-color var(--t-fast);
	}
	.polaroid-sticker:hover {
		transform: rotate(0deg) translateY(-1px);
		background: #fff3c4;
	}
	.polaroid-sticker.is-lit {
		border-style: solid;
		background: #fff0b8;
		box-shadow: 2px 2px 0 var(--ink);
	}

	/* 32 天时空折页带 */
	.time-fold {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 16px;
		border-block: 2px dashed rgba(41, 36, 51, 0.42);
		background: repeating-linear-gradient(
			-45deg,
			rgba(255, 196, 93, 0.14) 0 10px,
			transparent 10px 20px
		);
		border-radius: 12px;
	}
	.fold-ribbon {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.hairpin-mark {
		width: 34px;
		height: 18px;
		flex-shrink: 0;
	}
	.fold-text {
		font-size: 14.5px;
		font-weight: 700;
	}
	.fold-dates {
		font-size: 12px;
		color: var(--ink-soft);
	}
	.fold-jump {
		min-height: 36px;
		padding: 0 11px;
		border-radius: 999px;
		border: 1.5px solid var(--ink);
		background: var(--bubble);
		font-size: 12px;
		font-weight: 700;
		white-space: nowrap;
	}

	.quiet-panel {
		padding: 28px 20px;
		border-radius: var(--r-card);
		border: 2.5px dashed rgba(41, 36, 51, 0.35);
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		color: var(--ink-soft);
	}
	.quiet-panel p {
		margin: 0;
	}
	.trigger-inline {
		min-height: var(--tap-min);
		padding: 0 18px;
		border-radius: 999px;
		border: var(--line-md);
		background: var(--amber);
		box-shadow: var(--shadow-sm);
		font-weight: 800;
	}

	/* 共享输入栏 */
	.manga-composer {
		position: sticky;
		bottom: calc(10px + env(safe-area-inset-bottom));
		z-index: 20;
	}
	.composer-form {
		background: var(--bubble);
		border: var(--line-lg);
		border-radius: 18px;
		padding: 10px 12px;
		box-shadow: var(--shadow-md);
	}
	.composer-meta {
		font-size: 11px;
		color: var(--ink-muted);
		margin-bottom: 6px;
	}
	.composer-row {
		display: flex;
		align-items: flex-end;
		gap: 8px;
	}
	.composer-row textarea {
		flex: 1;
		min-height: var(--tap-min);
		padding: 9px 12px;
		border-radius: 12px;
		border: 2px solid var(--ink);
		background: var(--paper-soft);
		resize: none;
		font-size: 15.5px;
		line-height: 1.45;
	}
	.send-btn {
		min-width: 78px;
		min-height: var(--tap-min);
		padding: 0 16px;
		border-radius: 12px;
		border: 2.5px solid var(--ink);
		background: var(--amber);
		box-shadow: var(--shadow-sm);
		font-size: 15px;
		font-weight: 800;
		flex-shrink: 0;
	}
	.send-btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.send-btn:not(:disabled):active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}

	@media (max-width: 640px) {
		.manga-shell {
			padding: 64px 12px 20px;
		}
		.panel-frame {
			padding: 14px 12px 16px;
		}
		.manga-row {
			display: grid;
			grid-template-columns: 38px minmax(0, 1fr);
			gap: 8px;
			align-items: start;
		}
		.manga-row.is-me {
			grid-template-columns: minmax(0, 1fr) 38px;
		}
		.manga-row.is-me .avatar {
			grid-column: 2;
			grid-row: 1;
		}
		.manga-row.is-me .bubble-col {
			grid-column: 1;
			grid-row: 1;
		}
		.bubble-col {
			max-width: 100%;
			width: 100%;
		}
		.save-btn {
			position: absolute;
			top: 0;
			right: 0;
			width: 38px;
			height: 38px;
			font-size: 18px;
		}
		.manga-row.is-me .save-btn {
			right: auto;
			left: 0;
		}
		.meta-line {
			padding-right: 36px;
		}
		.manga-row.is-me .meta-line {
			padding-right: 0;
			padding-left: 36px;
		}
		.avatar {
			width: 38px;
			height: 38px;
		}
		.manga-row.is-reply {
			padding-left: 16px;
		}
		.thread-stem {
			left: 5px;
		}
	}
</style>
