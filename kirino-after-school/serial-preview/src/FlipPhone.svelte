<script>
	import { onMount, tick } from "svelte";
	import { PROFILES } from "./store.js";
	import { quantizeAvatarToLcd } from "./pixelAvatar.js";
	import { playCatPurr, playKeyTap } from "./sound.js";

	let {
		mode = "closed", // "closed" | "half"
		clockText = "17:42",
		messages = [],
		a3Delivered = false,
		a4Sent = false,
		unreadIds = [],
		savedIds = [],
		draft = "",
		phonePulse = 0, // 递增以触发单次震动反馈
		charmPulse = 0, // 递增以触发单次吊坠摆动+发光反馈
		soundOn = true,
		lampLit = false,
		onOpen = () => {},
		onClose = () => {},
		onDraftChange = () => {},
		onSendReply = () => {},
		onToggleSave = () => {},
		onOpenManga = () => {},
		onOpenSky = () => {},
		onCharmRef = () => {},
	} = $props();

	let pixelAsumi = $state(null);
	let avatarFailed = $state(false);
	let inputEl = $state(null);
	let charmBtn = $state(null);
	let shaking = $state(false);
	let charmSwing = $state(false);
	let catBlink = $state(false);
	let catPurr = $state(false);
	let pressedPad = $state(-1);
	let isNarrow = $state(false);

	let a1 = $derived(messages.find((m) => m.id === "A1"));
	let a3 = $derived(messages.find((m) => m.id === "A3"));
	let a4 = $derived(messages.find((m) => m.id === "A4"));
	let hasUnread = $derived(unreadIds.includes("A3"));
	let a3Saved = $derived(a3 ? savedIds.includes(a3.id) : false);
	let savedCount = $derived(savedIds.length);
	let displayDraft = $derived(draft);

	// 实时量化本地真实头像到 4 色单色 LCD 像素矩阵
	onMount(() => {
		const mq = window.matchMedia("(max-width: 768px)");
		const syncNarrow = () => {
			isNarrow = mq.matches;
		};
		syncNarrow();
		mq.addEventListener("change", syncNarrow);

		quantizeAvatarToLcd(PROFILES.asumi.avatar, 22).then((url) => {
			if (url) pixelAsumi = url;
			else avatarFailed = true;
		});

		const blinkTimer = setInterval(() => {
			catBlink = true;
			setTimeout(() => {
				catBlink = false;
			}, 180);
		}, 4200);

		return () => {
			mq.removeEventListener("change", syncNarrow);
			clearInterval(blinkTimer);
		};
	});

	$effect(() => {
		if (charmBtn) onCharmRef(charmBtn);
	});

	// 机身单次反馈：来信时轻震一下
	let lastPhonePulse = 0;
	$effect(() => {
		if (phonePulse > lastPhonePulse) {
			lastPhonePulse = phonePulse;
			shaking = false;
			requestAnimationFrame(() => {
				shaking = true;
				setTimeout(() => {
					shaking = false;
				}, 650);
			});
		}
	});

	// 吊坠单次反馈：来信或飞星命中时轻摆发光一次
	let lastCharmPulse = 0;
	$effect(() => {
		if (charmPulse > lastCharmPulse) {
			lastCharmPulse = charmPulse;
			charmSwing = false;
			requestAnimationFrame(() => {
				charmSwing = true;
				setTimeout(() => {
					charmSwing = false;
				}, 980);
			});
		}
	});

	// 半开盖时把焦点温柔放到输入框
	$effect(() => {
		if (mode === "half" && a3Delivered) {
			tick().then(() => {
				inputEl?.focus({ preventScroll: true });
			});
		}
	});

	function handleInput(e) {
		onDraftChange(e.currentTarget.value);
		// 打字时下盖实体键帽轻点反馈，还原翻盖机物理手感
		pressedPad = Math.floor(Math.random() * 12);
		playKeyTap(soundOn);
		setTimeout(() => {
			pressedPad = -1;
		}, 110);
	}

	function handleSubmit(e) {
		e?.preventDefault();
		const text = draft.trim();
		if (!text) return;
		onSendReply(text);
	}

	function handleTextareaKey(e) {
		if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			handleSubmit();
		} else if (e.key === "Escape") {
			e.preventDefault();
			onClose();
		}
	}

	function handleCharmClick(e) {
		const rect = e.currentTarget.getBoundingClientRect();
		onOpenSky({
			x: (rect.left + rect.width / 2) / window.innerWidth,
			y: (rect.top + rect.height / 2) / window.innerHeight,
		});
	}

	function petCat(e) {
		e.stopPropagation();
		catPurr = true;
		playCatPurr(soundOn);
		setTimeout(() => {
			catPurr = false;
		}, 1200);
	}

	const keyLabels = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
</script>

<!-- 窄屏半开盖采用全宽阅读回信抽屉，不强制小屏 3D 掀盖 -->
{#if mode === "half" && isNarrow}
	<div class="drawer-backdrop" role="presentation" onclick={onClose}></div>
	<div class="narrow-drawer" role="dialog" aria-modal="false" aria-label="翻盖机回信抽屉">
		<header class="drawer-head">
			<div class="drawer-title">
				<span class="led-dot" class:is-active={hasUnread} aria-hidden="true"></span>
				<strong>{a3Delivered ? "阿澄 · 32 天后来信" : "放学后翻盖机"}</strong>
			</div>
			<div class="drawer-head-btns">
				<button type="button" class="mini-head-btn" onclick={handleCharmClick} aria-label="打开夜空星图">
					★ {savedCount > 0 ? savedCount : "星空"}
				</button>
				<button type="button" class="mini-head-btn" onclick={onClose} aria-label="合盖收起">
					合盖
				</button>
			</div>
		</header>

		<div class="drawer-body">
			{#if a3}
				<div class="reply-context">
					<span class="px-label">↩ 32 天前 · 2026-11-17</span>
					<p>「{a1?.body}」</p>
				</div>
				<div class="msg-card">
					<img src={PROFILES.asumi.avatar} alt="阿澄的头像" class="msg-avatar" />
					<div class="msg-content">
						<div class="msg-meta">
							<strong>阿澄</strong>
							<span class="px-label">12-19 {a3.timeLabel}</span>
						</div>
						<p>{a3.body}</p>
					</div>
					<button
						type="button"
						class="star-icon-btn"
						class:is-saved={a3Saved}
						aria-pressed={a3Saved}
						aria-label={a3Saved ? "取消收藏 A3" : "收藏阿澄这条来信"}
						onclick={(e) => onToggleSave(a3.id, e.currentTarget)}
					>
						{a3Saved ? "★" : "☆"}
					</button>
				</div>
				{#if a4}
					<div class="sent-pill">
						<span>已回复：{a4.body}</span>
					</div>
				{/if}
			{:else}
				<p class="empty-tip">现在没有新来信。可以先读博客，或点「阿澄来信」触发 32 天回声。</p>
			{/if}

			{#if a3Delivered}
				<form class="drawer-form" onsubmit={handleSubmit}>
					<label class="sr-only" for="phone-reply-narrow">回复阿澄</label>
					<textarea
						id="phone-reply-narrow"
						bind:this={inputEl}
						rows="2"
						maxlength="240"
						value={displayDraft}
						placeholder={a4Sent ? "已发送 A4；草稿仍可随手记下" : "回她一句（例如：亮了，给你看！）"}
						oninput={handleInput}
						onkeydown={handleTextareaKey}
					></textarea>
					<div class="drawer-actions">
						<button type="button" class="btn-soft" onclick={onOpenManga}>展开漫画</button>
						<button type="submit" class="btn-send" disabled={!draft.trim() || a4Sent}>
							{a4Sent ? "已发送" : "发送"}
						</button>
					</div>
				</form>
			{/if}
		</div>
	</div>
{/if}

<!-- 桌面常驻翻盖机 + 窄屏合盖贴边挂件 -->
<div
	class="phone-anchor"
	class:is-half={mode === "half" && !isNarrow}
	class:is-hidden-mobile={mode === "half" && isNarrow}
	class:is-shaking={shaking}
>
	{#if mode === "half" && !isNarrow}
		<!-- 半开盖态：留停在博客右侧，真正分层翻盖 + 实体键盘反馈 -->
		<section class="keitai-open" aria-label="半开盖粉色翻盖机">
			<div class="open-lid">
				<div class="earpiece" aria-hidden="true">
					<i></i><b></b><i class="led" class:is-active={hasUnread || lampLit}></i>
				</div>
				<div class="inner-screen" class:is-lit={hasUnread || a3Delivered}>
					<div class="os-bar px-label">
						<span>CHIBA · 04</span>
						<span>{clockText}</span>
					</div>

					{#if a3}
						<div class="inner-thread">
							<div class="quote-chip">
								<span class="px-label">↩ 32 天前 · 我</span>
								<p>{a1?.body}</p>
							</div>
							<div class="incoming-card">
								<img src={PROFILES.asumi.avatar} alt="阿澄头像" class="inner-av" />
								<div class="incoming-text">
									<div class="incoming-head">
										<strong>阿澄</strong>
										<span class="px-label">12-19</span>
									</div>
									<p>{a3.body}</p>
								</div>
								<button
									type="button"
									class="star-icon-btn"
									class:is-saved={a3Saved}
									aria-pressed={a3Saved}
									aria-label={a3Saved ? "取消收藏 A3" : "收藏这条来信"}
									onclick={(e) => onToggleSave(a3.id, e.currentTarget)}
								>
									{a3Saved ? "★" : "☆"}
								</button>
							</div>
							{#if a4}
								<div class="sent-echo">
									<span class="px-label">我 → A3</span>
									<p>{a4.body}</p>
								</div>
							{/if}
						</div>
					{:else}
						<div class="inner-idle">
							<p>收件箱安静。</p>
							<small>点击上方「阿澄来信」，接听 32 天前的回声。</small>
						</div>
					{/if}
				</div>
				<div class="engrave px-label" aria-hidden="true">K-04 ★ R-05</div>
			</div>

			<div class="hinge-bar" aria-hidden="true">
				<i></i><span></span><i></i>
			</div>

			<div class="open-base">
				{#if a3Delivered}
					<form class="reply-box" onsubmit={handleSubmit}>
						<label class="sr-only" for="phone-reply-desktop">给阿澄回话</label>
						<textarea
							id="phone-reply-desktop"
							bind:this={inputEl}
							rows="2"
							maxlength="240"
							value={displayDraft}
							placeholder={a4Sent ? "已发送 A4（草稿仍可保留）" : "敲字回她…（例：亮了，给你看！）"}
							oninput={handleInput}
							onkeydown={handleTextareaKey}
						></textarea>
						<div class="base-controls">
							<button type="button" class="key-pill" onclick={onOpenManga}>展开漫画</button>
							<button type="button" class="key-pill ghost" onclick={onClose}>合盖</button>
							<button type="submit" class="key-pill send" disabled={!draft.trim() || a4Sent}>
								{a4Sent ? "已发" : "发送"}
							</button>
						</div>
					</form>
				{:else}
					<div class="base-controls solo">
						<button type="button" class="key-pill" onclick={onOpenManga}>进入茶室</button>
						<button type="button" class="key-pill ghost" onclick={onClose}>合盖</button>
					</div>
				{/if}

				<!-- 复古实体小键帽装饰：真实键盘输入时随机按下亮起 -->
				<div class="keypad" aria-hidden="true">
					{#each keyLabels as label, idx}
						<span class="kcap px-label" class:is-pressed={pressedPad === idx}>{label}</span>
					{/each}
				</div>
			</div>
		</section>
	{:else}
		<!-- 合盖态：奶绿背光 LCD + 眨眼像素小黑猫 + 4色量化阿澄头像 -->
		<div class="closed-shell" class:has-mail={hasUnread}>
			<div class="shell-hinge">
				<i></i>
				<button type="button" class="hinge-engrave px-label" onclick={petCat} title="轻轻点一下转轴刻字">
					K-04 / R-05
				</button>
				<i></i>
			</div>
			<button
				type="button"
				class="shell-face"
				aria-expanded={mode === "half"}
				aria-label={hasUnread ? "阿澄来信了，点击半开盖翻盖机查看" : "点击半开盖打开随身翻盖机"}
				onclick={onOpen}
			>
				<span class="lcd-bezel" class:is-lit={hasUnread}>
					<span class="lcd-top px-label">
						<span>▂▄▆</span>
						<time>{clockText}</time>
					</span>

					{#if hasUnread && a3}
						<span class="lcd-mail">
							<span class="lcd-av-wrap">
								{#if pixelAsumi}
									<img src={pixelAsumi} alt="阿澄的 4 色像素头像" class="lcd-pixel-av" />
								{:else if avatarFailed}
									<span class="lcd-av-fallback">澄</span>
								{:else}
									<span class="lcd-av-fallback">·</span>
								{/if}
							</span>
							<span class="lcd-mail-copy">
								<strong>阿澄 · 32天</strong>
								<span class="lcd-marquee">「后来，那盏灯亮了吗？」</span>
							</span>
						</span>
					{:else if a4Sent}
						<span class="lcd-idle">
							<span class="lcd-status-text">
								<strong>{lampLit ? "✦ 台灯已亮" : "已回复阿澄"}</strong>
								<small class="px-label">A1 下 3 条后续</small>
							</span>
						</span>
					{:else}
						<span class="lcd-idle">
							<!-- 16x12 像素小黑猫：静待放学后，偶尔眨眼 -->
							<svg
								viewBox="0 0 16 12"
								class="pixel-cat"
								role="img"
								aria-label="外屏待机像素小黑猫"
							>
								<g fill="#344C3B">
									<!-- 耳朵 -->
									<rect x="2" y="1" width="2" height="2" />
									<rect x="10" y="1" width="2" height="2" />
									<rect x="3" y="2" width="1" height="1" />
									<rect x="9" y="2" width="1" height="1" />
									<!-- 头与圆润小身子 -->
									<rect x="2" y="3" width="10" height="6" />
									<rect x="1" y="4" width="12" height="4" />
									<!-- 翘起的小尾巴 -->
									<rect x="13" y="6" width="2" height="1" />
									<rect x="14" y="3" width="1" height="3" />
									<!-- 小脚爪 -->
									<rect x="3" y="9" width="2" height="1.5" />
									<rect x="9" y="9" width="2" height="1.5" />
								</g>
								{#if catBlink}
									<g fill="#E0F0C6">
										<rect x="4" y="5.5" width="2" height="0.8" />
										<rect x="8" y="5.5" width="2" height="0.8" />
									</g>
								{:else}
									<g fill="#EBF7D6">
										<rect x="4" y="4.5" width="2" height="2" />
										<rect x="8" y="4.5" width="2" height="2" />
									</g>
								{/if}
							</svg>
							<span class="lcd-status-text">
								<strong>{catPurr ? "喵…" : "放学后待机"}</strong>
								<small class="px-label">{a3Delivered ? "点击回话" : "茶室安静"}</small>
							</span>
						</span>
					{/if}

					<span class="lcd-bottom px-label">
						<span>{hasUnread ? "✉ 新回复 1" : savedCount > 0 ? `★ 收藏 ${savedCount}` : "在线"}</span>
						<span>{hasUnread ? "掀开 ↗" : "打开 ↗"}</span>
					</span>
				</span>

				<span class="shell-caption px-label">
					<span>{hasUnread ? "● OPEN" : "OPEN"}</span>
					{#if hasUnread}
						<span class="unread-badge">1</span>
					{/if}
				</span>
			</button>
		</div>
	{/if}

	<!-- 独立物理黄星吊坠：既是装饰，也是收藏飞星终点 + 夜空星图入口（热区 >= 44px） -->
	<button
		type="button"
		bind:this={charmBtn}
		class="star-charm"
		class:is-swing={charmSwing}
		class:has-stars={savedCount > 0}
		onclick={handleCharmClick}
		aria-label={savedCount > 0 ? `打开夜空星图（已收藏 ${savedCount} 颗星）` : "拉动黄星吊坠，打开夜空回忆"}
		title="点击吊坠 · 打开夜空回忆"
	>
		<svg viewBox="0 0 64 116" class="charm-svg" aria-hidden="true">
			<!-- 丝绳与三颗串珠 -->
			<path d="M32 2 C46 12, 18 22, 32 34" fill="none" stroke="#292433" stroke-width="2.5" />
			<circle cx="32" cy="36" r="5" fill="#FFF8E9" stroke="#292433" stroke-width="2.4" />
			<circle cx="32" cy="48" r="5.6" fill="#A5E4CC" stroke="#292433" stroke-width="2.4" />
			<circle cx="32" cy="60" r="4.6" fill="#FFE8A8" stroke="#292433" stroke-width="2.4" />
			<!-- 粗墨线暖黄星星吊坠 -->
			<path
				d="M32 64 L39 79 L56 81 L43 92 L47 109 L32 100 L17 109 L21 92 L8 81 L25 79 Z"
				fill="#FFC45D"
				stroke="#292433"
				stroke-width="3.2"
				stroke-linejoin="round"
			/>
			<path d="M24 85 L28 84 L31 79" fill="none" stroke="#FFFDF5" stroke-width="2.5" stroke-linecap="round" />
		</svg>
		{#if savedCount > 0}
			<span class="charm-count px-label">{savedCount}</span>
		{/if}
	</button>
</div>

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	.phone-anchor {
		position: fixed;
		right: clamp(34px, 3.4vw, 52px);
		bottom: calc(20px + env(safe-area-inset-bottom));
		z-index: 60;
		transform-origin: bottom right;
	}
	.phone-anchor.is-hidden-mobile {
		display: none;
	}

	/* 收到 A3 来信时的单次机械震动反馈 */
	.phone-anchor.is-shaking {
		animation: phone-buzz 0.52s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
	}
	@keyframes phone-buzz {
		0%, 100% { transform: translate3d(0, 0, 0) rotate(0); }
		16% { transform: translate3d(-4px, -2px, 0) rotate(-3deg); }
		32% { transform: translate3d(4px, 0, 0) rotate(3deg); }
		48% { transform: translate3d(-3px, -1px, 0) rotate(-2deg); }
		66% { transform: translate3d(3px, 1px, 0) rotate(1.5deg); }
		84% { transform: translate3d(-1px, 0, 0) rotate(-0.5deg); }
	}

	/* 合盖粉色翻盖机 */
	.closed-shell {
		position: relative;
		width: 196px;
		padding: 9px 10px 10px;
		border-radius: 22px 22px 26px 26px;
		background: var(--pink);
		border: var(--line-lg);
		box-shadow: inset 4px 4px 0 var(--pink-hi), inset -5px -5px 0 var(--pink-shade), 5px 6px 0 var(--ink);
		transform: rotate(-2.5deg);
		transition: transform var(--t-mid) var(--ease-spring), box-shadow var(--t-mid);
	}
	.closed-shell:hover {
		transform: rotate(0deg) translateY(-3px);
	}
	.closed-shell.has-mail {
		box-shadow: inset 4px 4px 0 var(--pink-hi), inset -5px -5px 0 var(--pink-shade), 0 0 0 4px rgba(255, 196, 93, 0.72), 5px 6px 0 var(--ink);
	}
	.shell-hinge {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 6px;
		font-size: 9px;
		font-weight: 800;
		color: var(--ink);
	}
	.shell-hinge i {
		width: 24px;
		height: 5px;
		border-radius: 99px;
		background: #ffe1ec;
		border: 1.5px solid var(--ink);
	}
	.hinge-engrave {
		font-size: 9px;
		font-weight: 800;
		color: var(--ink);
		padding: 1px 4px;
		border-radius: 4px;
	}
	.hinge-engrave:hover {
		background: rgba(255, 248, 233, 0.5);
	}
	.shell-face {
		display: block;
		width: 100%;
		text-align: left;
		border-radius: 12px;
	}
	.lcd-bezel {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 6px;
		min-height: 108px;
		padding: 9px 10px;
		border-radius: 12px;
		background: var(--lcd-bg);
		border: 2.5px solid var(--ink);
		box-shadow: inset 2.5px 2.5px 0 rgba(52, 76, 59, 0.24);
		color: var(--lcd-ink);
		transition: background-color var(--t-mid);
	}
	.lcd-bezel.is-lit {
		background: var(--lcd-bg-lit);
	}
	.lcd-top,
	.lcd-bottom {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 10px;
		font-weight: 700;
		opacity: 0.92;
	}
	.lcd-idle {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-block: 4px;
	}
	.pixel-cat {
		width: 40px;
		height: 30px;
		flex-shrink: 0;
		shape-rendering: crispEdges;
	}
	.lcd-status-text {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
		min-width: 0;
	}
	.lcd-status-text strong {
		font-size: 13px;
	}
	.lcd-status-text small {
		font-size: 10px;
		color: var(--lcd-mid);
	}

	.lcd-mail {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-block: 2px;
	}
	.lcd-av-wrap {
		width: 42px;
		height: 42px;
		flex-shrink: 0;
		border: 2px solid var(--lcd-ink);
		border-radius: 6px;
		overflow: hidden;
		background: var(--lcd-bg-lit);
		display: grid;
		place-items: center;
	}
	.lcd-pixel-av {
		width: 100%;
		height: 100%;
		object-fit: cover;
		image-rendering: pixelated;
	}
	.lcd-av-fallback {
		font-weight: 800;
		font-size: 18px;
	}
	.lcd-mail-copy {
		display: flex;
		flex-direction: column;
		min-width: 0;
		gap: 2px;
	}
	.lcd-mail-copy strong {
		font-size: 12px;
		line-height: 1.2;
	}
	.lcd-marquee {
		font-size: 11px;
		line-height: 1.3;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.shell-caption {
		margin-top: 7px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-inline: 4px;
		font-size: 10px;
		font-weight: 800;
	}
	.unread-badge {
		display: inline-grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--amber);
		border: 2px solid var(--ink);
		font-size: 11px;
	}

	/* 独立黄星吊坠按钮：触控热区 >= 44px */
	.star-charm {
		position: absolute;
		right: -28px;
		bottom: -14px;
		width: 50px;
		height: 92px;
		display: grid;
		place-items: center;
		transform-origin: 50% 6px;
		transition: transform var(--t-fast);
		z-index: 4;
	}
	.phone-anchor.is-half .star-charm {
		right: -30px;
		bottom: 42px;
	}
	.star-charm:hover {
		transform: rotate(-8deg) scale(1.06);
	}
	.charm-svg {
		width: 48px;
		height: 88px;
		filter: drop-shadow(2px 2px 0 rgba(41, 36, 51, 0.25));
	}
	.star-charm.is-swing {
		animation: charm-pendulum 0.92s var(--ease-spring) both;
	}
	.star-charm.is-swing .charm-svg {
		filter: drop-shadow(0 0 12px rgba(255, 196, 93, 0.95)) drop-shadow(2px 2px 0 var(--ink));
	}
	@keyframes charm-pendulum {
		0% { transform: rotate(0deg) scale(1); }
		18% { transform: rotate(-22deg) scale(1.16); }
		38% { transform: rotate(16deg) scale(1.08); }
		58% { transform: rotate(-10deg) scale(1.03); }
		78% { transform: rotate(5deg); }
		100% { transform: rotate(0deg) scale(1); }
	}
	.charm-count {
		position: absolute;
		bottom: 10px;
		right: 2px;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--sky);
		color: var(--star-warm);
		border: 2px solid var(--ink);
		font-size: 11px;
		font-weight: 800;
		display: grid;
		place-items: center;
	}

	/* 半开盖桌面翻盖机 */
	.keitai-open {
		width: 296px;
		transform-origin: bottom right;
		animation: flip-unfold 380ms var(--ease-spring) both;
		filter: drop-shadow(6px 7px 0 rgba(41, 36, 51, 0.92));
	}
	@keyframes flip-unfold {
		from {
			opacity: 0;
			transform: perspective(900px) rotateX(-24deg) translateY(36px) scale(0.86);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	.open-lid {
		background: var(--pink);
		border: var(--line-lg);
		border-radius: 22px 22px 12px 12px;
		padding: 10px 12px 8px;
		box-shadow: inset 4px 4px 0 var(--pink-hi), inset -4px -4px 0 var(--pink-shade);
	}
	.earpiece {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		margin-bottom: 8px;
	}
	.earpiece b {
		width: 54px;
		height: 6px;
		border-radius: 99px;
		background: repeating-linear-gradient(90deg, var(--ink) 0 3px, #7b556b 3px 5px);
	}
	.earpiece i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		border: 1.5px solid var(--ink);
		background: #c75b83;
	}
	.earpiece .led.is-active {
		background: #ffe173;
		box-shadow: 0 0 8px #ffe173;
	}
	.inner-screen {
		background: var(--paper-soft);
		border: 2.5px solid var(--ink);
		border-radius: 12px;
		padding: 10px;
		min-height: 184px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.inner-screen.is-lit {
		background: #fffdf5;
	}
	.os-bar {
		display: flex;
		justify-content: space-between;
		font-size: 10px;
		font-weight: 700;
		color: var(--ink-muted);
		padding-bottom: 5px;
		border-bottom: 1px dashed rgba(41, 36, 51, 0.22);
	}
	.inner-thread {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.quote-chip {
		background: #f6eedf;
		border-left: 3px solid var(--amber-deep);
		border-radius: 6px;
		padding: 5px 8px;
	}
	.quote-chip span {
		font-size: 10px;
		color: var(--ink-muted);
	}
	.quote-chip p {
		margin: 2px 0 0;
		font-size: 12px;
		color: var(--ink-soft);
		line-height: 1.38;
	}
	.incoming-card {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		background: var(--bubble);
		border: 2px solid var(--ink);
		border-radius: 12px;
		padding: 8px;
		box-shadow: 2px 2px 0 rgba(41, 36, 51, 0.14);
	}
	.inner-av {
		width: 34px;
		height: 34px;
		border-radius: 8px;
		border: 2px solid var(--ink);
		object-fit: cover;
		flex-shrink: 0;
	}
	.incoming-text {
		flex: 1;
		min-width: 0;
	}
	.incoming-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px;
	}
	.incoming-head strong {
		font-size: 13px;
	}
	.incoming-head span {
		font-size: 10px;
		color: var(--ink-muted);
	}
	.incoming-text p {
		margin: 3px 0 0;
		font-size: 14.5px;
		line-height: 1.45;
		font-weight: 600;
	}
	.star-icon-btn {
		width: 44px;
		height: 44px;
		margin: -8px -8px -8px 0;
		border-radius: 50%;
		font-size: 20px;
		line-height: 1;
		color: var(--ink-muted);
		display: grid;
		place-items: center;
		flex-shrink: 0;
		transition: transform var(--t-fast), color var(--t-fast);
	}
	.star-icon-btn.is-saved {
		color: var(--amber-deep);
		text-shadow: 0 0 0 var(--ink);
	}
	.star-icon-btn:active {
		transform: scale(0.9);
	}
	.sent-echo {
		align-self: flex-end;
		max-width: 88%;
		background: var(--amber);
		border: 2px solid var(--ink);
		border-radius: 12px 12px 4px 12px;
		padding: 6px 9px;
	}
	.sent-echo span {
		font-size: 10px;
		opacity: 0.8;
	}
	.sent-echo p {
		margin: 1px 0 0;
		font-size: 13.5px;
		font-weight: 700;
		line-height: 1.38;
	}
	.inner-idle {
		margin: auto 0;
		text-align: center;
		padding: 18px 8px;
		color: var(--ink-muted);
	}
	.inner-idle p {
		margin: 0 0 4px;
		font-weight: 700;
		color: var(--ink-soft);
	}
	.inner-idle small {
		font-size: 12px;
	}
	.engrave {
		margin-top: 5px;
		text-align: center;
		font-size: 9px;
		font-weight: 800;
		color: rgba(41, 36, 51, 0.72);
	}

	.hinge-bar {
		height: 13px;
		margin-inline: 16px;
		background: #ff7fa9;
		border-inline: var(--line-lg);
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-inline: 12px;
	}
	.hinge-bar span {
		flex: 1;
		height: 3px;
		margin-inline: 8px;
		background: var(--ink);
		border-radius: 99px;
	}
	.hinge-bar i {
		width: 14px;
		height: 5px;
		border-radius: 99px;
		background: var(--pink-hi);
		border: 1.5px solid var(--ink);
	}

	.open-base {
		background: var(--pink);
		border: var(--line-lg);
		border-radius: 12px 12px 24px 24px;
		padding: 10px 12px 12px;
		box-shadow: inset 4px 4px 0 var(--pink-hi), inset -4px -4px 0 var(--pink-shade);
	}
	.reply-box textarea {
		width: 100%;
		resize: none;
		padding: 8px 10px;
		border-radius: 10px;
		border: 2px solid var(--ink);
		background: var(--bubble);
		font-size: 14px;
		line-height: 1.45;
		color: var(--ink);
	}
	.base-controls {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 7px;
	}
	.base-controls.solo {
		margin-top: 0;
	}
	.key-pill {
		min-height: 38px;
		padding: 0 11px;
		border-radius: 10px;
		border: 2px solid var(--ink);
		background: var(--paper);
		box-shadow: 0 2.5px 0 var(--ink);
		font-size: 13px;
		font-weight: 800;
		flex: 1;
		white-space: nowrap;
		transition: transform 90ms, box-shadow 90ms;
	}
	.key-pill.send {
		background: var(--amber);
		flex: 1.1;
	}
	.key-pill.ghost {
		background: #ffe1ec;
		flex: 0.72;
	}
	.key-pill:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.key-pill:not(:disabled):active {
		transform: translateY(2px);
		box-shadow: none;
	}

	.keypad {
		margin-top: 9px;
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 4px;
	}
	.kcap {
		height: 17px;
		border-radius: 5px;
		background: rgba(255, 248, 233, 0.85);
		border: 1.5px solid var(--ink);
		font-size: 9px;
		font-weight: 800;
		display: grid;
		place-items: center;
		box-shadow: 0 1.5px 0 var(--ink);
		transition: transform 70ms, background-color 70ms;
	}
	.kcap.is-pressed {
		background: var(--amber);
		transform: translateY(1.5px);
		box-shadow: none;
	}

	/* 窄屏底部全宽抽屉（<=768px） */
	.drawer-backdrop {
		position: fixed;
		inset: 0;
		z-index: 65;
		background: rgba(20, 21, 46, 0.34);
	}
	.narrow-drawer {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 70;
		background: var(--paper);
		border-top: var(--line-lg);
		border-radius: 22px 22px 0 0;
		padding: 14px 14px calc(16px + env(safe-area-inset-bottom));
		box-shadow: 0 -6px 0 rgba(41, 36, 51, 0.15);
		animation: drawer-up 240ms var(--ease-out) both;
	}
	@keyframes drawer-up {
		from { transform: translateY(100%); }
		to { transform: translateY(0); }
	}
	.drawer-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding-bottom: 10px;
		border-bottom: 1.5px dashed rgba(41, 36, 51, 0.22);
	}
	.drawer-title {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 15px;
		min-width: 0;
	}
	.led-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 2px solid var(--ink);
		background: var(--mint);
		flex-shrink: 0;
	}
	.led-dot.is-active {
		background: var(--amber);
	}
	.drawer-head-btns {
		display: flex;
		gap: 6px;
		flex-shrink: 0;
	}
	.mini-head-btn {
		min-height: var(--tap-min);
		padding: 0 12px;
		border-radius: 999px;
		border: 2px solid var(--ink);
		background: var(--bubble);
		font-size: 13px;
		font-weight: 800;
	}
	.drawer-body {
		margin-top: 12px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.reply-context {
		padding: 7px 10px;
		border-radius: 10px;
		background: #f5ebd8;
		border-left: 4px solid var(--amber-deep);
	}
	.reply-context span {
		font-size: 11px;
		color: var(--ink-muted);
	}
	.reply-context p {
		margin: 2px 0 0;
		font-size: 13px;
		color: var(--ink-soft);
	}
	.msg-card {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 10px;
		border-radius: 14px;
		background: var(--bubble);
		border: 2.5px solid var(--ink);
		box-shadow: var(--shadow-sm);
	}
	.msg-avatar {
		width: 40px;
		height: 40px;
		border-radius: 10px;
		border: 2px solid var(--ink);
		object-fit: cover;
		flex-shrink: 0;
	}
	.msg-content {
		flex: 1;
		min-width: 0;
	}
	.msg-meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}
	.msg-meta strong {
		font-size: 14px;
	}
	.msg-meta span {
		font-size: 11px;
		color: var(--ink-muted);
	}
	.msg-content p {
		margin: 4px 0 0;
		font-size: 15.5px;
		line-height: 1.5;
	}
	.sent-pill {
		align-self: flex-end;
		padding: 6px 12px;
		border-radius: 12px;
		background: var(--amber);
		border: 2px solid var(--ink);
		font-size: 13.5px;
		font-weight: 700;
	}
	.empty-tip {
		margin: 8px 0;
		font-size: 14px;
		color: var(--ink-muted);
	}
	.drawer-form textarea {
		width: 100%;
		resize: none;
		padding: 10px 12px;
		border-radius: 12px;
		border: 2.5px solid var(--ink);
		background: var(--bubble);
		font-size: 15.5px;
	}
	.drawer-actions {
		margin-top: 8px;
		display: flex;
		gap: 8px;
	}
	.btn-soft,
	.btn-send {
		flex: 1;
		min-height: var(--tap-min);
		border-radius: 12px;
		border: 2.5px solid var(--ink);
		box-shadow: var(--shadow-sm);
		font-size: 15px;
		font-weight: 800;
	}
	.btn-soft {
		background: var(--pink-hi);
	}
	.btn-send {
		background: var(--amber);
	}
	.btn-send:disabled {
		opacity: 0.5;
	}

	@media (max-width: 768px) {
		.phone-anchor {
			right: 12px;
			bottom: calc(12px + env(safe-area-inset-bottom));
		}
		.closed-shell {
			width: 162px;
			padding: 7px 8px 8px;
			transform: none;
		}
		.lcd-bezel {
			min-height: 82px;
			padding: 7px 8px;
		}
		.lcd-av-wrap {
			width: 34px;
			height: 34px;
		}
		.star-charm {
			right: -18px;
			bottom: 58px;
			width: 44px;
			height: 66px;
		}
		.charm-svg {
			width: 38px;
			height: 64px;
		}
	}
</style>
