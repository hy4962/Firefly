<script>
	// 跨视图联动的纯本地矢量道具：手绘拍立得「修灯对照」卡片，可真实咔嗒拨动小灯开关。
	let {
		lit = false,
		onToggle = () => {},
		onClose = () => {},
		caption = "2026.12.19",
	} = $props();

	let dialogEl;

	$effect(() => {
		if (dialogEl && !dialogEl.open) {
			dialogEl.showModal();
		}
	});

	function handleBackdrop(e) {
		if (e.target === dialogEl) onClose();
	}

	function handleKey(e) {
		if (e.key === "Escape") {
			e.preventDefault();
			onClose();
		}
	}
</script>

<dialog
	bind:this={dialogEl}
	class="polaroid-dialog"
	aria-label="修灯对照拍立得"
	onclick={handleBackdrop}
	onkeydown={handleKey}
>
	<div class="polaroid-card" class:is-lit={lit}>
		<button class="close-btn" type="button" onclick={onClose} aria-label="收起拍立得">×</button>
		<div class="tape" aria-hidden="true"></div>

		<div class="photo-frame" aria-live="polite">
			<svg viewBox="0 0 320 250" class="lamp-svg" role="img" aria-label={lit ? "黄铜小台灯已点亮，暖光照亮桌面与双发夹" : "黄铜小台灯熄灭，安静等待按下开关"}>
				<defs>
					<radialGradient id="lampHalo" cx="50%" cy="46%" r="58%">
						<stop offset="0%" stop-color="#FFE6A0" stop-opacity="0.95" />
						<stop offset="45%" stop-color="#FFC45D" stop-opacity="0.48" />
						<stop offset="100%" stop-color="#FFC45D" stop-opacity="0" />
					</radialGradient>
					<linearGradient id="coneLight" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stop-color="#FFE8A3" stop-opacity="0.65" />
						<stop offset="100%" stop-color="#FFC45D" stop-opacity="0.06" />
					</linearGradient>
				</defs>

				<!-- 墙面与窗影 -->
				<rect width="320" height="250" fill={lit ? "#382C3E" : "#22243A"} />
				{#if lit}
					<circle cx="164" cy="116" r="132" fill="url(#lampHalo)" />
				{/if}

				<!-- 窗格：遥望千叶暮色与一弯细月 -->
				<g transform="translate(216 24)">
					<rect width="74" height="84" rx="4" fill="#181A33" stroke="#181422" stroke-width="3" />
					<path d="M52 20a11 11 0 1 0 8 15 9 9 0 1 1-8-15z" fill="#F3E8D3" />
					<line x1="37" y1="0" x2="37" y2="84" stroke="#181422" stroke-width="3" />
					<line x1="0" y1="42" x2="74" y2="42" stroke="#181422" stroke-width="3" />
					<!-- 窗台小黑猫耳尖 -->
					<path d="M12 84 L15 71 L21 77 L27 71 L30 84 Z" fill="#12101B" />
				</g>

				<!-- 书桌桌面 -->
				<rect x="0" y="182" width="320" height="68" fill={lit ? "#7D5844" : "#3A3142"} />
				<line x1="0" y1="182" x2="320" y2="182" stroke="#181422" stroke-width="3" />

				<!-- 灯光光锥 -->
				{#if lit}
					<polygon points="122,108 206,108 268,236 62,236" fill="url(#coneLight)" />
					<ellipse cx="164" cy="202" rx="92" ry="18" fill="#FFD98A" fill-opacity="0.34" />
				{/if}

				<!-- 桌面上的手账与隐晦的双发夹彩蛋 -->
				<g transform="translate(46 190)">
					<rect width="72" height="32" rx="3" fill={lit ? "#FFF8E9" : "#7F788C"} stroke="#181422" stroke-width="2.5" transform="rotate(-4)" />
					<line x1="10" y1="12" x2="54" y2="10" stroke="#5C5368" stroke-width="2" />
					<line x1="10" y1="20" x2="40" y2="18" stroke="#5C5368" stroke-width="2" />
				</g>
				<g transform="translate(226 198) rotate(12)" opacity={lit ? 1 : 0.45}>
					<rect x="0" y="0" width="26" height="5" rx="2.5" fill="#FF90B4" stroke="#181422" stroke-width="1.8" />
					<rect x="2" y="8" width="26" height="5" rx="2.5" fill="#FF90B4" stroke="#181422" stroke-width="1.8" />
				</g>

				<!-- 黄铜小台灯本体 -->
				<g>
					<!-- 底座 -->
					<ellipse cx="164" cy="194" rx="40" ry="10" fill={lit ? "#E8B04A" : "#6D6270"} stroke="#181422" stroke-width="3" />
					<rect x="157" y="108" width="14" height="84" rx="4" fill={lit ? "#D69D3F" : "#5F5563"} stroke="#181422" stroke-width="3" />
					<!-- 灯泡与灯丝 -->
					<circle cx="164" cy="112" r="14" fill={lit ? "#FFF5C8" : "#5B5568"} stroke="#181422" stroke-width="2.5" />
					{#if lit}
						<path d="M159 114 q5 -8 10 0" fill="none" stroke="#FF9B26" stroke-width="2.5" stroke-linecap="round" />
					{/if}
					<!-- 奶白百褶灯罩 -->
					<path d="M132 58 L196 58 L216 112 L112 112 Z" fill={lit ? "#FFF0B8" : "#9E95A6"} stroke="#181422" stroke-width="3" stroke-linejoin="round" />
					<line x1="149" y1="58" x2="140" y2="112" stroke="#181422" stroke-width="1.6" stroke-opacity="0.3" />
					<line x1="179" y1="58" x2="188" y2="112" stroke="#181422" stroke-width="1.6" stroke-opacity="0.3" />
					<!-- 可视拉绳（配合底部物理开关按钮） -->
					<line x1="186" y1="112" x2="186" y2={lit ? 148 : 138} stroke="#181422" stroke-width="2" />
					<circle cx="186" cy={lit ? 151 : 141} r="5" fill={lit ? "#FFC45D" : "#E6DCEB"} stroke="#181422" stroke-width="2" />
				</g>
			</svg>
			<span class="stamp px-label">{lit ? "ON · 亮了" : "OFF · 待修"}</span>
		</div>

		<div class="polaroid-foot">
			<div class="hand-note">
				<strong>{lit ? "亮了，比想象中还暖。" : "修好后一直没敢拉最后一下。"}</strong>
				<span class="px-label">{caption} · 书桌角</span>
			</div>
			<button
				type="button"
				class="cord-btn"
				aria-pressed={lit}
				onclick={onToggle}
			>
				{lit ? "关灯看看" : "拉一下开关"}
			</button>
		</div>
	</div>
</dialog>

<style>
	.polaroid-dialog {
		padding: 0;
		border: 0;
		background: transparent;
		overflow: visible;
		max-width: min(400px, calc(100vw - 28px));
	}
	.polaroid-dialog::backdrop {
		background: rgba(20, 21, 46, 0.56);
		backdrop-filter: blur(2px);
	}
	.polaroid-card {
		position: relative;
		background: #fffefa;
		border: var(--line-lg);
		border-radius: 10px;
		padding: 16px 16px 20px;
		box-shadow: 7px 8px 0 var(--ink);
		transform: rotate(-1.6deg);
		transition: transform var(--t-mid) var(--ease-spring), box-shadow var(--t-mid) var(--ease-out);
	}
	.polaroid-card.is-lit {
		transform: rotate(0.6deg);
		box-shadow: 0 0 42px rgba(255, 196, 93, 0.35), 7px 8px 0 var(--ink);
	}
	.tape {
		position: absolute;
		top: -13px;
		left: 50%;
		transform: translateX(-50%) rotate(2deg);
		width: 84px;
		height: 22px;
		background: rgba(255, 196, 93, 0.78);
		border: 1.5px solid rgba(41, 36, 51, 0.32);
		border-radius: 2px;
	}
	.close-btn {
		position: absolute;
		top: -16px;
		right: -14px;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: var(--paper);
		border: var(--line-md);
		box-shadow: var(--shadow-sm);
		font-size: 22px;
		font-weight: 800;
		line-height: 1;
		display: grid;
		place-items: center;
	}
	.close-btn:active {
		transform: translate(1px, 1px);
		box-shadow: 1px 1px 0 var(--ink);
	}
	.photo-frame {
		position: relative;
		border: var(--line-md);
		border-radius: 4px;
		overflow: hidden;
		background: #22243a;
	}
	.lamp-svg {
		display: block;
		width: 100%;
		height: auto;
	}
	.stamp {
		position: absolute;
		top: 10px;
		left: 10px;
		padding: 3px 8px;
		border-radius: 999px;
		background: rgba(255, 248, 233, 0.92);
		border: 2px solid var(--ink);
		font-size: 11px;
		font-weight: 700;
	}
	.polaroid-foot {
		margin-top: 14px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.hand-note {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.hand-note strong {
		font-size: 15px;
		line-height: 1.35;
	}
	.hand-note span {
		font-size: 12px;
		color: var(--ink-muted);
	}
	.cord-btn {
		flex-shrink: 0;
		min-height: var(--tap-min);
		padding: 0 16px;
		border-radius: 999px;
		border: var(--line-md);
		background: var(--amber);
		box-shadow: var(--shadow-sm);
		font-size: 14px;
		font-weight: 800;
		transition: transform var(--t-fast), background-color var(--t-fast), box-shadow var(--t-fast);
	}
	.cord-btn[aria-pressed="true"] {
		background: var(--mint);
	}
	.cord-btn:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
</style>
