<script>
	import { onDestroy } from "svelte";
	import { PROFILES } from "./store.js";
	import { buildAmbientDust, layoutConstellation } from "./geometry.js";
	import { playStarNote } from "./sound.js";

	let {
		open = false,
		origin = { x: 0.9, y: 0.88 },
		messages = [],
		savedIds = [],
		lampLit = false,
		soundOn = true,
		reduceMotion = false,
		initialSelectedId = "A1",
		onClose = () => {},
		onJumpToManga = () => {},
		onBackToBlog = () => {},
		onToggleSave = () => {},
		onToggleSound = () => {},
	} = $props();

	let stageEl = $state(null);
	let stageWidth = $state(960);
	let stageHeight = $state(520);
	let filter = $state("all"); // "all" | "saved"
	let selectedId = $state("A1");
	let replaying = $state(false);
	let litIds = $state([]);
	let replayTimer = null;

	const dust = buildAmbientDust(44);

	let prevOpen = false;
	$effect(() => {
		const isOpen = open;
		if (isOpen && !prevOpen) {
			const nextId = initialSelectedId || "A3";
			selectedId = messages.some((m) => m.id === nextId)
				? nextId
				: messages.at(-1)?.id || "A1";
			requestAnimationFrame(measureStage);
		} else if (!isOpen && prevOpen) {
			stopReplay();
		}
		prevOpen = isOpen;
	});

	$effect(() => {
		if (!stageEl || !open) return;
		measureStage();
		const observer = new ResizeObserver(measureStage);
		observer.observe(stageEl);
		return () => observer.disconnect();
	});

	function measureStage() {
		if (!stageEl) return;
		const rect = stageEl.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			stageWidth = rect.width;
			stageHeight = rect.height;
		}
	}

	let graph = $derived(layoutConstellation(messages, stageWidth, stageHeight));
	let visibleNodes = $derived(
		filter === "saved"
			? graph.nodes.filter((n) => savedIds.includes(n.id))
			: graph.nodes,
	);
	let visibleIdSet = $derived(new Set(visibleNodes.map((n) => n.id)));
	let activeNode = $derived(
		graph.nodes.find((n) => n.id === selectedId) || visibleNodes.at(-1) || graph.nodes[0],
	);
	let activeMsg = $derived(activeNode?.message || null);
	let activeParent = $derived(
		activeMsg?.replyTo ? messages.find((m) => m.id === activeMsg.replyTo) : null,
	);
	let activeSaved = $derived(activeMsg ? savedIds.includes(activeMsg.id) : false);

	function selectStar(node) {
		stopReplay();
		selectedId = node.id;
		playStarNote(soundOn, node.index);
	}

	function stopReplay() {
		replaying = false;
		litIds = [];
		if (replayTimer) {
			clearTimeout(replayTimer);
			replayTimer = null;
		}
	}

	function startReplay() {
		if (replaying) {
			stopReplay();
			return;
		}
		if (!graph.nodes.length) return;
		filter = "all";
		replaying = true;
		litIds = [];
		const seq = [...graph.nodes].sort((a, b) => a.message.ts - b.message.ts);
		let step = 0;

		const advance = () => {
			if (!replaying || step >= seq.length) {
				replaying = false;
				return;
			}
			const current = seq[step];
			selectedId = current.id;
			litIds = [...litIds, current.id];
			playStarNote(soundOn, current.index);
			// 在 32 天间隔前多留一拍呼吸感，像电影里的空镜停顿
			const next = seq[step + 1];
			const gapMs =
				next && next.message.dateLabel !== current.message.dateLabel ? 1450 : 950;
			step++;
			replayTimer = setTimeout(advance, gapMs);
		};
		advance();
	}

	function handleKey(e) {
		if (!open) return;
		if (e.key === "Escape") {
			e.preventDefault();
			onClose();
		}
	}

	onDestroy(stopReplay);

	let originPctX = $derived(`${Math.round(origin.x * 1000) / 10}%`);
	let originPctY = $derived(`${Math.round(origin.y * 1000) / 10}%`);
</script>

<svelte:window onkeydown={handleKey} />

<div
	class="sky-overlay"
	class:is-open={open}
	class:no-clip={reduceMotion}
	style:--ox={originPctX}
	style:--oy={originPctY}
	role="dialog"
	aria-modal="true"
	aria-label="夜空里的回声 · 局部星图"
	aria-hidden={!open}
	inert={!open}
>
	<!-- 底层铺满整个夜空的渐层背景（月牙独立定位，宽屏/手机都清晰可见） -->
	<svg class="sky-backdrop" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
		<defs>
			<linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#111229" />
				<stop offset="68%" stop-color="#1B1E40" />
				<stop offset="100%" stop-color="#2D2750" />
			</linearGradient>
			<radialGradient id="winGlow" cx="50%" cy="50%" r="70%">
				<stop offset="0%" stop-color="#FFE394" stop-opacity="0.92" />
				<stop offset="100%" stop-color="#FFD18C" stop-opacity="0" />
			</radialGradient>
		</defs>

		<rect width="1200" height="720" fill="url(#skyGrad)" />

		<!-- 安静微尘星点 -->
		{#each dust as p (p.id)}
			<circle cx={p.cx * 12} cy={p.cy * 7.2} r={p.r} fill="#F3E8D3" fill-opacity={p.alpha} />
		{/each}

		<!-- 一笔极简千叶屋脊与微垂电线 -->
		<path
			d="M0 720 L0 640 L120 640 L142 614 L214 614 L214 644 L352 644 L386 608 L472 608 L472 648 L678 648 L706 622 L788 622 L788 640 L924 640 L964 602 L1068 602 L1086 636 L1200 636 L1200 720 Z"
			fill="#0B0C1D"
		/>
		<path d="M0 584 Q290 630 560 588 Q900 638 1200 578" fill="none" stroke="#181934" stroke-width="2" />

		<!-- 两扇常亮暖黄小窗（避开中央信笺卡片，左右均衡呼应） -->
		<rect x="206" y="628" width="18" height="20" rx="2" fill="#F6D07C" fill-opacity="0.92" />
		<rect x="928" y="628" width="18" height="20" rx="2" fill="#E8BE6E" fill-opacity="0.88" />

		<!-- 第三扇阁楼小窗：只有台灯点亮后才会跟着亮起！ -->
		<g>
			{#if lampLit}
				<circle cx="1044" cy="632" r="36" fill="url(#winGlow)" />
			{/if}
			<rect
				x="1032"
				y="620"
				width="24"
				height="24"
				rx="2.5"
				fill={lampLit ? "#FFD56E" : "#161830"}
				stroke="#2A2B4C"
				stroke-width="1.5"
			/>
		</g>

		<!-- 屋脊小黑猫侧影（尾巴轻轻摆动） -->
		<g transform="translate(172 595)">
			<path d="M10 19 C4 19 2 14 4 10 C5 8 7 8 8 9 L12 3 L14 8 L19 8 L21 3 L23 9 C24 12 22 19 16 19 Z" fill="#0B0C1D" />
			<path class="cat-tail" d="M4 16 Q-8 14 -6 4" fill="none" stroke="#0B0C1D" stroke-width="3" stroke-linecap="round" />
		</g>
	</svg>

	<!-- 独立定位的远方细月牙：确保宽屏与 390px 窄屏都能完整看见 -->
	<svg class="sky-moon" viewBox="0 0 84 84" aria-hidden="true">
		<circle cx="42" cy="42" r="36" fill="#F3E8D3" fill-opacity="0.09" />
		<path d="M48 18 A24 24 0 1 0 64 58 A19 19 0 1 1 48 18 Z" fill="#F3E8D3" />
	</svg>

	<header class="sky-topbar">
		<div class="sky-title">
			<span class="moon-chip" aria-hidden="true"></span>
			<strong>夜空里的回声</strong>
			<span class="px-label">{savedIds.length} 颗收藏 · {messages.length} 条星轨</span>
		</div>

		<div class="sky-actions">
			<div class="filter-group" role="group" aria-label="星图筛选">
				<button
					type="button"
					class="sky-pill"
					aria-pressed={filter === "all"}
					onclick={() => (filter = "all")}
				>
					全部
				</button>
				<button
					type="button"
					class="sky-pill"
					aria-pressed={filter === "saved"}
					onclick={() => (filter = "saved")}
				>
					收藏 ({savedIds.length})
				</button>
			</div>

			<button type="button" class="sky-pill" onclick={startReplay}>
				{replaying ? "暂停" : "重放回声"}
			</button>

			<button
				type="button"
				class="sky-pill"
				aria-pressed={soundOn}
				onclick={onToggleSound}
				aria-label={soundOn ? "关闭星音" : "开启星音"}
			>
				{soundOn ? "♪ 星音" : "♪ 静音"}
			</button>

			<button type="button" class="sky-pill close" onclick={onClose}>
				收起星空
			</button>
		</div>
	</header>

	<!-- 中央留空的真实星图舞台 -->
	<div class="sky-stage" bind:this={stageEl}>
		<!-- 真实回复关系弧弦层 -->
		<svg class="constellation-svg" viewBox={`0 0 ${stageWidth} ${stageHeight}`} aria-hidden="true">
			{#each graph.edges as edge (edge.id)}
				{@const edgeVisible = visibleIdSet.has(edge.fromId) && visibleIdSet.has(edge.toId)}
				{@const activeEdge =
					activeMsg?.id === edge.toId ||
					activeMsg?.id === edge.fromId ||
					(litIds.includes(edge.fromId) && litIds.includes(edge.toId))}
				<path
					d={edge.d}
					class="echo-line"
					class:is-long={edge.isLongEcho}
					class:is-active={activeEdge}
					class:is-dim={!edgeVisible}
				/>
				{#if edge.isLongEcho && edgeVisible}
					<g transform={`translate(${edge.midX} ${edge.midY - 8})`}>
						<rect x="-20" y="-11" width="40" height="20" rx="10" fill="#181A36" stroke="#FFD18C" stroke-width="1.5" />
						<text text-anchor="middle" y="3" fill="#FFD18C" font-size="11" font-family="ui-monospace, monospace" font-weight="700">
							{edge.days}d
						</text>
					</g>
				{/if}
			{/each}
		</svg>

		<!-- 可聚焦、可点击、热区充足（48px）的星星按钮层 -->
		{#each graph.nodes as node (node.id)}
			{@const isSaved = savedIds.includes(node.id)}
			{@const isSelected = activeNode?.id === node.id}
			{@const isDim = !visibleIdSet.has(node.id)}
			{@const isLit = litIds.includes(node.id)}
			<button
				type="button"
				class="star-node"
				class:is-selected={isSelected}
				class:is-saved={isSaved}
				class:is-dim={isDim}
				class:is-lit={isLit}
				style:left={`${node.x}px`}
				style:top={`${node.y}px`}
				aria-label={`${node.id} · ${PROFILES[node.message.sender].name}：${node.message.body}${isSaved ? "（已收藏）" : ""}`}
				aria-pressed={isSelected}
				onclick={() => selectStar(node)}
			>
				<svg viewBox="0 0 48 48" class="star-glyph" aria-hidden="true">
					{#if isSaved}
						<!-- 双层四角星芒：不单靠颜色区分收藏态 -->
						<path
							d="M24 2 L28.5 18.5 L45 24 L28.5 29.5 L24 46 L19.5 29.5 L3 24 L19.5 18.5 Z"
							fill="none"
							stroke="#FFD18C"
							stroke-width="1.8"
						/>
					{/if}
					<circle
						cx="24"
						cy="24"
						r={isSelected ? 10 : node.isRoot ? 8.5 : 6.8}
						fill={isSelected || isLit ? "#FFD18C" : isSaved ? "#FFC45D" : "#F3E8D3"}
					/>
					{#if isSelected}
						<circle cx="24" cy="24" r="16" fill="none" stroke="#FFD18C" stroke-width="1.8" stroke-dasharray="3 3" />
					{/if}
				</svg>
				<span class="star-tag px-label" class:is-above={node.id === "A2"}>
					{node.id} · {node.message.dateLabel.slice(5)}
				</span>
			</button>
		{/each}

		{#if filter === "saved" && visibleNodes.length === 0}
			<div class="sky-empty">
				<p>还没有收藏的星星。</p>
				<button type="button" class="sky-pill" onclick={() => (filter = "all")}>
					看全部星轨
				</button>
			</div>
		{/if}
	</div>

	<!-- 选中星球的月白原话信笺 -->
	{#if activeMsg}
		<aside class="star-card" aria-live="polite">
			<div class="card-head">
				<div class="who">
					<img src={PROFILES[activeMsg.sender].avatar} alt={`${PROFILES[activeMsg.sender].name}头像`} class="sky-av" />
					<div>
						<strong>{PROFILES[activeMsg.sender].name}</strong>
						<span class="px-label">{activeMsg.dateLabel} {activeMsg.timeLabel} · {activeMsg.id}</span>
					</div>
				</div>
				<button
					type="button"
					class="sky-save-btn"
					class:is-saved={activeSaved}
					aria-pressed={activeSaved}
					aria-label={activeSaved ? `取消收藏 ${activeMsg.id}` : `收藏 ${activeMsg.id}`}
					onclick={(e) => onToggleSave(activeMsg.id, e.currentTarget)}
				>
					{activeSaved ? "★ 已收藏" : "☆ 收藏"}
				</button>
			</div>

			{#if activeParent}
				<button type="button" class="sky-reply-ref" onclick={() => (selectedId = activeParent.id)}>
					↩ 回复 {activeParent.id} · {PROFILES[activeParent.sender].name}：「{activeParent.body}」
				</button>
			{/if}

			<p class="card-body">{activeMsg.body}</p>

			<div class="card-foot">
				<button type="button" class="jump-btn primary" onclick={() => onJumpToManga(activeMsg.id)}>
					回到漫画里的这一句
				</button>
				<button type="button" class="jump-btn" onclick={onBackToBlog}>
					回到刚才的博客
				</button>
			</div>
		</aside>
	{/if}
</div>

<style>
	.sky-overlay {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: flex;
		flex-direction: column;
		background: var(--sky);
		color: var(--moon);
		clip-path: circle(0px at var(--ox) var(--oy));
		opacity: 0;
		pointer-events: none;
		transition:
			clip-path 560ms var(--ease-out),
			opacity 240ms ease;
	}
	.sky-overlay.is-open {
		clip-path: circle(150vmax at var(--ox) var(--oy));
		opacity: 1;
		pointer-events: auto;
	}
	.sky-overlay.no-clip {
		clip-path: none;
	}

	.sky-topbar {
		position: relative;
		z-index: 3;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding: 16px 20px 10px;
	}
	.sky-title {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.moon-chip {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: var(--moon);
		box-shadow: 0 0 12px rgba(243, 232, 211, 0.5);
	}
	.sky-title strong {
		font-size: 16.5px;
		letter-spacing: 0.04em;
	}
	.sky-title span {
		font-size: 12px;
		color: var(--star-dim);
	}

	.sky-actions {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.filter-group {
		display: inline-flex;
		gap: 4px;
	}
	.sky-pill {
		min-height: 40px;
		padding: 0 13px;
		border-radius: 999px;
		border: 1.5px solid rgba(243, 232, 211, 0.34);
		background: rgba(255, 255, 255, 0.06);
		color: var(--moon);
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
		transition: background-color var(--t-fast), border-color var(--t-fast);
	}
	.sky-pill[aria-pressed="true"] {
		background: rgba(255, 209, 140, 0.22);
		border-color: var(--star-warm);
		color: var(--star-warm);
	}
	.sky-pill.close {
		background: var(--paper);
		color: var(--ink);
		border: 2px solid var(--ink);
	}

	.sky-stage {
		position: relative;
		flex: 1;
		min-height: 260px;
		overflow: hidden;
	}
	.sky-backdrop {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		z-index: 0;
	}
	.sky-moon {
		position: absolute;
		top: clamp(68px, 11vh, 108px);
		right: clamp(18px, 6vw, 96px);
		width: clamp(54px, 7vw, 82px);
		height: auto;
		pointer-events: none;
		z-index: 1;
	}
	.cat-tail {
		transform-origin: 4px 16px;
		animation: tail-sway 4.4s ease-in-out infinite;
	}
	@keyframes tail-sway {
		0%, 100% { transform: rotate(-6deg); }
		50% { transform: rotate(10deg); }
	}

	.constellation-svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.echo-line {
		fill: none;
		stroke: rgba(243, 232, 211, 0.38);
		stroke-width: 1.8;
		stroke-dasharray: 5 5;
		transition: stroke 260ms, stroke-width 260ms, opacity 260ms;
	}
	.echo-line.is-long {
		stroke: rgba(255, 209, 140, 0.68);
		stroke-width: 2.2;
		stroke-dasharray: none;
	}
	.echo-line.is-active {
		stroke: #ffd18c;
		stroke-width: 3;
		stroke-dasharray: none;
		filter: drop-shadow(0 0 6px rgba(255, 209, 140, 0.72));
	}
	.echo-line.is-dim {
		opacity: 0.14;
	}

	.star-node {
		position: absolute;
		transform: translate(-50%, -50%);
		width: 56px;
		height: 56px;
		display: grid;
		place-items: center;
		color: var(--moon);
		transition: opacity 240ms, transform var(--t-fast);
	}
	.star-node:hover {
		transform: translate(-50%, -50%) scale(1.08);
	}
	.star-node.is-dim {
		opacity: 0.22;
	}
	.star-node.is-selected .star-glyph,
	.star-node.is-lit .star-glyph {
		filter: drop-shadow(0 0 12px rgba(255, 209, 140, 0.92));
	}
	.star-glyph {
		width: 44px;
		height: 44px;
	}
	.star-tag {
		position: absolute;
		top: calc(100% - 6px);
		left: 50%;
		transform: translateX(-50%);
		padding: 1px 7px;
		border-radius: 99px;
		background: rgba(17, 18, 41, 0.82);
		border: 1px solid rgba(243, 232, 211, 0.24);
		font-size: 11px;
		white-space: nowrap;
		pointer-events: none;
	}
	.star-tag.is-above {
		top: auto;
		bottom: calc(100% - 6px);
	}

	.sky-empty {
		position: absolute;
		left: 50%;
		top: 44%;
		transform: translate(-50%, -50%);
		text-align: center;
		background: rgba(17, 18, 41, 0.8);
		border: 1.5px solid rgba(243, 232, 211, 0.28);
		border-radius: 16px;
		padding: 18px 24px;
	}
	.sky-empty p {
		margin: 0 0 10px;
	}

	.star-card {
		position: relative;
		z-index: 3;
		margin: 0 auto calc(18px + env(safe-area-inset-bottom));
		width: min(680px, calc(100% - 28px));
		padding: 16px 18px;
		border-radius: 18px;
		background: rgba(255, 248, 233, 0.97);
		color: var(--ink);
		border: var(--line-lg);
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
	}
	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.who strong {
		display: block;
		font-size: 15px;
		line-height: 1.2;
	}
	.who span {
		font-size: 11px;
		color: var(--ink-muted);
	}
	.sky-av {
		width: 38px;
		height: 38px;
		border-radius: 10px;
		border: 2px solid var(--ink);
		object-fit: cover;
	}
	.sky-save-btn {
		min-height: 40px;
		padding: 0 12px;
		border-radius: 999px;
		border: 2px solid var(--ink);
		background: var(--bubble);
		font-size: 13px;
		font-weight: 800;
	}
	.sky-save-btn.is-saved {
		background: var(--amber);
	}
	.sky-reply-ref {
		margin-top: 9px;
		display: block;
		width: 100%;
		text-align: left;
		padding: 5px 10px;
		border-radius: 8px;
		background: #f4ebd9;
		border-left: 4px solid var(--amber-deep);
		font-size: 12.5px;
		color: var(--ink-soft);
	}
	.card-body {
		margin: 10px 0 12px;
		font-size: 16.5px;
		line-height: 1.6;
		font-weight: 600;
	}
	.card-foot {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.jump-btn {
		min-height: var(--tap-min);
		padding: 0 16px;
		border-radius: 12px;
		border: 2px solid var(--ink);
		background: var(--bubble);
		box-shadow: var(--shadow-sm);
		font-size: 14px;
		font-weight: 800;
	}
	.jump-btn.primary {
		background: var(--amber);
	}
	.jump-btn:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}

	@media (max-width: 640px) {
		.sky-topbar {
			padding: 12px 12px 8px;
		}
		.sky-pill {
			min-height: 36px;
			padding: 0 10px;
			font-size: 12.5px;
		}
		.star-card {
			width: calc(100% - 20px);
			padding: 12px 14px;
		}
		.jump-btn {
			flex: 1 1 140px;
			padding: 0 10px;
			font-size: 13px;
		}
	}
</style>
