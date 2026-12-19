<script>
	import { onMount, tick } from "svelte";
	import {
		DEMO_NOW_ISO,
		buildIncomingA3,
		clearPersistedState,
		createInitialState,
		formatDemoClock,
		hydrateState,
		persistState,
	} from "./store.js";
	import {
		playFlipClose,
		playFlipOpen,
		playIncomingMail,
		playLampSwitch,
		playSendPop,
		playSkyOpen,
		playStarFly,
	} from "./sound.js";
	import BlogView from "./BlogView.svelte";
	import FlipPhone from "./FlipPhone.svelte";
	import MangaRoom from "./MangaRoom.svelte";
	import StarEchoSky from "./StarEchoSky.svelte";
	import LampPolaroid from "./LampPolaroid.svelte";

	let appState = $state(hydrateState());
	let phonePulse = $state(0);
	let charmPulse = $state(0);
	let charmEl = $state(null);
	let toastText = $state("");
	let toastTimer = null;
	let menuOpen = $state(false);
	let highlightId = $state(null);
	let highlightSeq = $state(0);
	let flyingLayerEl = $state(null);

	let clockText = $derived(formatDemoClock(appState.clockTick));

	// 同步持久化与全局状态类（台灯暖晕 / 减少动态效果 / 夜空打开时锁背景滚动）
	$effect(() => {
		persistState(appState);
		if (typeof document !== "undefined") {
			document.body.classList.toggle("lamp-is-on", appState.lampLit);
			document.documentElement.classList.toggle("reduce-motion", appState.reduceMotion);
			const lock = appState.skyOpen ? "hidden" : "";
			document.documentElement.style.overflow = lock;
			document.body.style.overflow = lock;
		}
	});

	onMount(() => {
		// 默认跟随系统 prefers-reduced-motion
		const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (prefersReduced && !appState.reduceMotion) {
			appState.reduceMotion = true;
		}
	});

	function showToast(text, duration = 2600) {
		toastText = text;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toastText = "";
		}, duration);
	}

	// 手动投递 A3（初次绝不轰炸）：机身震动一次 + 吊坠反馈一次
	function triggerIncomingA3() {
		if (appState.a3Delivered) {
			showToast("阿澄的来信已经送到翻盖机上了。");
			return;
		}
		const a3 = buildIncomingA3();
		appState.messages = [...appState.messages, a3];
		appState.a3Delivered = true;
		appState.unreadIds = ["A3"];
		appState.draftReplyTo = "A3";
		appState.clockTick = 0;
		playIncomingMail(appState.soundOn);

		// 机身单次反馈，略微错拍后再触发吊坠单次反馈，演出层次更像实物
		phonePulse += 1;
		setTimeout(() => {
			charmPulse += 1;
		}, 260);

		showToast("阿澄回复了你 32 天前的留言");
	}

	function openPhone() {
		appState.phoneMode = "half";
		if (appState.unreadIds.includes("A3")) {
			appState.unreadIds = appState.unreadIds.filter((id) => id !== "A3");
			appState.hasEverOpenedA3 = true;
		}
		playFlipOpen(appState.soundOn);
	}

	function closePhone() {
		appState.phoneMode = "closed";
		playFlipClose(appState.soundOn);
	}

	function updateDraft(text) {
		appState.draft = text;
	}

	// A4 必须由用户真实键盘输入；发送后全视图共享且只出现一次
	function sendReply(rawText) {
		const body = rawText.trim();
		if (!body) return;
		if (!appState.a3Delivered) {
			showToast("先点击「阿澄来信」，再回复那条 32 天后的消息。");
			return;
		}
		if (appState.a4Sent || appState.messages.some((m) => m.id === "A4")) {
			showToast("这一章样片已发送过 A4，如需重玩请点「重置」。");
			return;
		}
		const a4 = {
			id: "A4",
			room: appState.room,
			sender: "me",
			body,
			replyTo: "A3",
			ts: Date.parse(DEMO_NOW_ISO) + 60_000,
			dateLabel: "2026-12-19",
			timeLabel: "17:43",
		};
		appState.messages = [...appState.messages, a4];
		appState.a4Sent = true;
		appState.unreadIds = [];
		appState.draft = "";
		appState.clockTick = 1;
		appState.skySelectedId = "A4";
		playSendPop(appState.soundOn);

		// 若回复中提到了“亮”，柔柔提示台灯拍立得已就绪（但仍由用户自己拨开关！）
		if (body.includes("亮")) {
			showToast("已发送 A4！可以在漫画里拉一下修灯拍立得开关。");
		} else {
			showToast("已回复阿澄，进入漫画茶室可以看到完整时间线。");
		}
	}

	function launchFlyingStar(sourceEl) {
		if (!flyingLayerEl || !sourceEl || appState.reduceMotion) {
			charmPulse += 1;
			return;
		}
		const targetEl =
			appState.view === "blog" && charmEl
				? charmEl
				: document.querySelector(".sky-btn") || charmEl;
		if (!targetEl) {
			charmPulse += 1;
			return;
		}
		const from = sourceEl.getBoundingClientRect();
		const to = targetEl.getBoundingClientRect();
		const startX = from.left + from.width / 2;
		const startY = from.top + from.height / 2;
		const endX = to.left + to.width / 2;
		const endY = to.top + to.height / 2;

		const star = document.createElement("span");
		star.className = "flying-star";
		star.textContent = "★";
		star.style.left = `${startX}px`;
		star.style.top = `${startY}px`;
		flyingLayerEl.appendChild(star);

		const midX = (startX + endX) / 2;
		const midY = Math.min(startY, endY) - 86;

		const anim = star.animate(
			[
				{ transform: "translate(-50%, -50%) scale(1.2) rotate(0deg)", opacity: 1 },
				{
					transform: `translate(${midX - startX}px, ${midY - startY}px) scale(1.45) rotate(140deg)`,
					opacity: 1,
					offset: 0.52,
				},
				{
					transform: `translate(${endX - startX}px, ${endY - startY}px) scale(0.55) rotate(280deg)`,
					opacity: 0.4,
				},
			],
			{ duration: 640, easing: "cubic-bezier(0.22, 0.85, 0.25, 1)" },
		);

		anim.onfinish = () => {
			star.remove();
			charmPulse += 1;
		};
	}

	function toggleSave(id, sourceEl) {
		const exists = appState.savedIds.includes(id);
		if (exists) {
			appState.savedIds = appState.savedIds.filter((x) => x !== id);
			showToast(`已取消收藏 ${id}`);
		} else {
			appState.savedIds = [...appState.savedIds, id];
			playStarFly(appState.soundOn);
			launchFlyingStar(sourceEl);
			showToast(`已将 ${id} 收进黄星吊坠`);
		}
	}

	function openManga(targetId = null) {
		appState.view = "manga";
		appState.skyOpen = false;
		appState.phoneMode = "closed";
		if (targetId) {
			highlightId = targetId;
			highlightSeq += 1;
		}
		if (appState.unreadIds.includes("A3")) {
			appState.unreadIds = [];
			appState.hasEverOpenedA3 = true;
		}
		if (!targetId) {
			window.scrollTo({ top: 0, behavior: "instant" });
		}
	}

	function backToBlog() {
		appState.view = "blog";
		appState.skyOpen = false;
		highlightId = null;
		const savedY = appState.blogScrollY;
		tick().then(() => {
			requestAnimationFrame(() => {
				window.scrollTo({ top: savedY, behavior: "instant" });
				if (savedY > 120) {
					showToast("已回到刚才读到的位置");
				}
			});
		});
	}

	function openSky(origin) {
		if (origin) appState.skyOrigin = origin;
		appState.skySelectedId = appState.savedIds.at(-1) || (appState.a3Delivered ? "A3" : "A1");
		appState.skyOpen = true;
		playSkyOpen(appState.soundOn);
	}

	function closeSky() {
		appState.skyOpen = false;
	}

	function toggleLamp() {
		appState.lampLit = !appState.lampLit;
		playLampSwitch(appState.soundOn, appState.lampLit);
	}

	function toggleSound() {
		appState.soundOn = !appState.soundOn;
		showToast(appState.soundOn ? "已开启本地合成音效" : "已静音");
	}

	function toggleReduceMotion() {
		appState.reduceMotion = !appState.reduceMotion;
		showToast(appState.reduceMotion ? "已减少动态效果" : "已恢复动态效果");
	}

	function handleBlogScroll(y, anchorId) {
		if (appState.view === "blog" && !appState.skyOpen) {
			appState.blogScrollY = y;
			appState.blogAnchorId = anchorId;
		}
	}

	function resetDemo() {
		clearPersistedState();
		const soundKeep = appState.soundOn;
		appState = { ...createInitialState(), soundOn: soundKeep };
		highlightId = null;
		menuOpen = false;
		window.scrollTo({ top: 0, behavior: "instant" });
		showToast("已重置：回到 2026-12-19 来信前的安静午后");
	}
</script>

<!-- 低调、不抢戏的本地演示控制栏 -->
<div class="demo-bar" role="region" aria-label="本地演示控制台">
	<div class="demo-left">
		<span class="demo-pill px-label">本地演示 · 12-19</span>
		<span class="demo-state px-label">
			{#if appState.a4Sent}
				A1–A4 已完成
			{:else if appState.a3Delivered}
				待回复 A3
			{:else}
				静待来信
			{/if}
		</span>
	</div>
	<div class="demo-right">
		<button
			type="button"
			class="demo-btn primary"
			disabled={appState.a3Delivered}
			onclick={triggerIncomingA3}
		>
			{appState.a3Delivered ? "已来信" : "阿澄来信"}
		</button>
		<button type="button" class="demo-btn" onclick={resetDemo}>
			重置
		</button>
		<div class="menu-wrap">
			<button
				type="button"
				class="demo-btn"
				aria-expanded={menuOpen}
				aria-label="更多演示设置"
				onclick={() => (menuOpen = !menuOpen)}
			>
				设置
			</button>
			{#if menuOpen}
				<div class="demo-menu" role="menu">
					<button type="button" role="menuitem" onclick={() => { toggleSound(); menuOpen = false; }}>
						音效：{appState.soundOn ? "开" : "关"}
					</button>
					<button type="button" role="menuitem" onclick={() => { toggleReduceMotion(); menuOpen = false; }}>
						减弱动画：{appState.reduceMotion ? "开" : "关"}
					</button>
					<button type="button" role="menuitem" onclick={() => { appState.polaroidOpen = true; menuOpen = false; }}>
						打开修灯拍立得
					</button>
					<a role="menuitem" href="?missing-demo=1">模拟缺数据报错</a>
				</div>
			{/if}
		</div>
	</div>
</div>

<!-- 视图层：示例博客 ↔ 漫画现在（共用同一份状态与数据） -->
<main>
	{#if appState.view === "blog"}
		<BlogView
			lampLit={appState.lampLit}
			savedCount={appState.savedIds.length}
			a3Delivered={appState.a3Delivered}
			a4Sent={appState.a4Sent}
			scrollY={appState.blogScrollY}
			onScrollChange={handleBlogScroll}
			onOpenManga={() => openManga()}
			onOpenPolaroid={() => (appState.polaroidOpen = true)}
			onTriggerA3={triggerIncomingA3}
		/>

		<FlipPhone
			mode={appState.phoneMode}
			{clockText}
			messages={appState.messages}
			a3Delivered={appState.a3Delivered}
			a4Sent={appState.a4Sent}
			unreadIds={appState.unreadIds}
			savedIds={appState.savedIds}
			draft={appState.draft}
			{phonePulse}
			{charmPulse}
			soundOn={appState.soundOn}
			lampLit={appState.lampLit}
			onOpen={openPhone}
			onClose={closePhone}
			onDraftChange={updateDraft}
			onSendReply={sendReply}
			onToggleSave={toggleSave}
			onOpenManga={() => openManga()}
			onOpenSky={openSky}
			onCharmRef={(el) => (charmEl = el)}
		/>
	{:else}
		<MangaRoom
			roomTitle={appState.roomTitle}
			messages={appState.messages}
			a3Delivered={appState.a3Delivered}
			a4Sent={appState.a4Sent}
			savedIds={appState.savedIds}
			draft={appState.draft}
			lampLit={appState.lampLit}
			soundOn={appState.soundOn}
			{highlightId}
			{highlightSeq}
			onBackToBlog={backToBlog}
			onOpenSky={openSky}
			onOpenPolaroid={() => (appState.polaroidOpen = true)}
			onTriggerA3={triggerIncomingA3}
			onToggleSave={toggleSave}
			onDraftChange={updateDraft}
			onSendReply={sendReply}
			onToggleSound={toggleSound}
		/>
	{/if}
</main>

<!-- 星空回忆覆盖层：以吊坠坐标为圆心可逆展开 -->
<StarEchoSky
	open={appState.skyOpen}
	origin={appState.skyOrigin}
	messages={appState.messages}
	savedIds={appState.savedIds}
	lampLit={appState.lampLit}
	soundOn={appState.soundOn}
	reduceMotion={appState.reduceMotion}
	initialSelectedId={appState.skySelectedId}
	onClose={closeSky}
	onJumpToManga={(id) => openManga(id)}
	onBackToBlog={backToBlog}
	onToggleSave={toggleSave}
	onToggleSound={toggleSound}
/>

<!-- 跨视图联动互动彩蛋：手绘修灯拍立得 -->
{#if appState.polaroidOpen}
	<LampPolaroid
		lit={appState.lampLit}
		onToggle={toggleLamp}
		onClose={() => (appState.polaroidOpen = false)}
	/>
{/if}

<!-- 飞星粒子层 -->
<div class="flying-layer" bind:this={flyingLayerEl} aria-hidden="true"></div>

<!-- 轻量状态提示 -->
{#if toastText}
	<div class="toast" class:is-sky-toast={appState.skyOpen} role="status" aria-live="polite">{toastText}</div>
{/if}

<style>
	.demo-bar {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 80;
		min-height: 48px;
		padding: 6px clamp(12px, 2.4vw, 24px);
		background: rgba(255, 248, 233, 0.92);
		backdrop-filter: blur(8px);
		border-bottom: 2px solid var(--ink);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.demo-left,
	.demo-right {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.demo-pill {
		padding: 3px 9px;
		border-radius: 999px;
		background: var(--paper);
		border: 1.5px solid var(--ink);
		font-size: 11px;
		font-weight: 800;
		white-space: nowrap;
	}
	.demo-state {
		font-size: 11px;
		color: var(--ink-muted);
		white-space: nowrap;
	}
	.demo-btn {
		min-height: 36px;
		padding: 0 12px;
		border-radius: 999px;
		border: 2px solid var(--ink);
		background: var(--bubble);
		font-size: 12.5px;
		font-weight: 800;
		white-space: nowrap;
		transition: transform var(--t-fast), background-color var(--t-fast);
	}
	.demo-btn.primary {
		background: var(--amber);
		box-shadow: 2px 2px 0 var(--ink);
	}
	.demo-btn:disabled {
		opacity: 0.56;
		box-shadow: none;
		cursor: default;
	}
	.demo-btn:not(:disabled):active {
		transform: translate(1px, 1px);
		box-shadow: none;
	}

	.menu-wrap {
		position: relative;
	}
	.demo-menu {
		position: absolute;
		top: calc(100% + 6px);
		right: 0;
		min-width: 170px;
		background: var(--bubble);
		border: var(--line-md);
		border-radius: 12px;
		box-shadow: var(--shadow-md);
		padding: 6px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		z-index: 90;
	}
	.demo-menu button,
	.demo-menu a {
		display: flex;
		align-items: center;
		min-height: 38px;
		padding: 0 10px;
		border-radius: 8px;
		text-align: left;
		font-size: 13px;
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
	}
	.demo-menu button:hover,
	.demo-menu a:hover {
		background: var(--paper);
	}

	.flying-layer {
		position: fixed;
		inset: 0;
		pointer-events: none;
		z-index: 200;
	}
	:global(.flying-star) {
		position: fixed;
		font-size: 26px;
		line-height: 1;
		color: var(--amber);
		text-shadow:
			-1.5px -1.5px 0 var(--ink),
			1.5px -1.5px 0 var(--ink),
			-1.5px 1.5px 0 var(--ink),
			1.5px 1.5px 0 var(--ink);
		will-change: transform, opacity;
	}

	.toast {
		position: fixed;
		left: 20px;
		bottom: calc(20px + env(safe-area-inset-bottom));
		z-index: 150;
		max-width: min(calc(100vw - 40px), 380px);
		padding: 9px 15px;
		border-radius: 12px;
		border: 2px solid var(--ink);
		background: var(--ink);
		color: var(--paper);
		font-size: 13px;
		font-weight: 700;
		line-height: 1.4;
		box-shadow: 3px 3px 0 rgba(255, 196, 93, 0.72);
		pointer-events: none;
	}

	@media (max-width: 768px) {
		.toast {
			left: 50%;
			transform: translateX(-50%);
			bottom: calc(92px + env(safe-area-inset-bottom));
			width: max-content;
			max-width: calc(100vw - 28px);
			text-align: center;
		}
		.toast.is-sky-toast {
			bottom: auto;
			top: 108px;
		}
	}

	@media (max-width: 520px) {
		.demo-state {
			display: none;
		}
		.demo-pill {
			font-size: 10px;
			padding: 2px 7px;
		}
		.demo-btn {
			padding: 0 10px;
			font-size: 12px;
		}
	}
</style>
