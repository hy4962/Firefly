<script>
	import { onMount } from "svelte";

	let {
		lampLit = false,
		savedCount = 0,
		a3Delivered = false,
		a4Sent = false,
		scrollY = 0,
		onScrollChange = () => {},
		onOpenManga = () => {},
		onOpenPolaroid = () => {},
		onTriggerA3 = () => {},
	} = $props();

	let progress = $state(0);
	let activeSection = $state("sec-intro");
	let restoredOnce = false;

	function updateMetrics() {
		const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
		const y = Math.max(0, window.scrollY);
		progress = Math.min(100, Math.round((y / max) * 100));
		const ids = ["sec-intro", "sec-middle", "sec-end"];
		let current = "sec-intro";
		for (const id of ids) {
			const el = document.getElementById(id);
			if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.45) {
				current = id;
			}
		}
		activeSection = current;
		onScrollChange(y, current);
	}

	onMount(() => {
		if (scrollY > 0 && !restoredOnce) {
			restoredOnce = true;
			requestAnimationFrame(() => {
				window.scrollTo({ top: scrollY, behavior: "instant" });
				updateMetrics();
			});
		} else {
			updateMetrics();
		}
		window.addEventListener("scroll", updateMetrics, { passive: true });
		window.addEventListener("resize", updateMetrics, { passive: true });
		return () => {
			window.removeEventListener("scroll", updateMetrics);
			window.removeEventListener("resize", updateMetrics);
		};
	});
</script>

<div class="read-rail" aria-hidden="true">
	<span class="read-fill" style:width="{progress}%"></span>
</div>

<article class="blog-shell">
	<header class="blog-header">
		<div class="blog-brand">
			<span class="brand-dot" aria-hidden="true"></span>
			<span class="brand-name">放学后笔记本</span>
			<span class="brand-sep" aria-hidden="true">/</span>
			<span class="brand-sub px-label">2026-12-19 · 生活手记</span>
		</div>
		<div class="header-actions">
			<button type="button" class="nav-pill" onclick={onOpenManga}>
				<span>漫画茶室</span>
				{#if savedCount > 0}
					<span class="pill-star px-label">★ {savedCount}</span>
				{/if}
			</button>
		</div>
	</header>

	<section class="hero-card" id="sec-intro">
		<div class="eyebrow">
			<span class="tag">修修补补</span>
			<span class="tag subtle">第 04 篇</span>
			<span class="read-hint px-label">阅读进度 {progress}%</span>
		</div>
		<h1>修一盏快要退休的黄铜小台灯</h1>
		<p class="lead">
			上个月搬书桌时，那盏陪了我好几年的老台灯突然不肯亮了。原本以为换个灯泡就行，结果拆开底座才发现，真正老去的是里面那截细细的编织电线。
		</p>

		<!-- 极简日系平涂黄昏空镜（5:1）：屋顶、电线杆、微垂电线、边角隐晦的双发夹 -->
		<figure class="skyline-banner" aria-label="浅杏色黄昏屋脊与电线空镜">
			<svg viewBox="0 0 900 180" preserveAspectRatio="xMidYMid slice" class="banner-svg" aria-hidden="true">
				<rect width="900" height="180" fill="#FDE4C4" />
				<rect y="114" width="900" height="66" fill="#F8CEAA" />
				<!-- 远处一轮淡太阳 -->
				<circle cx="716" cy="76" r="28" fill="#FFF4D8" />
				<!-- 平直住宅区屋顶 -->
				<path d="M0 180 L0 132 L78 132 L92 118 L146 118 L146 138 L244 138 L266 122 L338 122 L338 144 L478 144 L478 128 L560 128 L580 112 L642 112 L642 136 L776 136 L776 120 L842 120 L854 134 L900 134 L900 180 Z" fill="#5D495A" />
				<!-- 两根细电线杆与天线 -->
				<g stroke="#443544" stroke-width="2.6" fill="none">
					<line x1="186" y1="34" x2="186" y2="145" />
					<line x1="164" y1="54" x2="208" y2="54" />
					<line x1="170" y1="68" x2="202" y2="68" />
					<line x1="686" y1="44" x2="686" y2="140" />
					<line x1="666" y1="64" x2="706" y2="64" />
					<!-- 略垂的电线 -->
					<path d="M0 58 Q96 86 186 56 Q430 108 686 66 Q796 82 900 54" stroke-width="1.6" stroke-opacity="0.7" />
					<path d="M0 70 Q98 96 186 68 Q432 118 686 78 Q800 94 900 66" stroke-width="1.1" stroke-opacity="0.45" />
				</g>
				<!-- 随台灯联动的一扇小屋窗 -->
				<rect x="292" y="138" width="16" height="14" rx="1.5" fill={lampLit ? "#FFD56E" : "#3E3140"} />
				<rect x="598" y="128" width="14" height="12" rx="1.5" fill="#F6D58F" />
				<!-- 边角极低调的两枚双发夹剪影 -->
				<g transform="translate(818 28) rotate(14)" opacity="0.62">
					<rect width="26" height="5" rx="2.5" fill="#FF90B4" />
					<rect x="2" y="8" width="26" height="5" rx="2.5" fill="#FF90B4" />
				</g>
			</svg>
		</figure>
	</section>

	<section class="article-body">
		<h2>一、拧开底座之前，先拍一张纪念照</h2>
		<p>
			以前修小东西总爱一股脑把螺丝全部拧下来，装回去的时候才多出两颗不知道归谁管。这次学乖了，拿手机把黄铜底座、拉绳卡扣和电线走势拍得清清楚楚——甚至在茶室里随口说了一句「等我修好了拍给你们看」。
		</p>
		<p>
			那天傍晚阿澄很快回了句「记得拍一张开灯前的」。本来以为第二天周末就能完工，结果工作日被各种琐事拖着走，小台灯就这么安静地待在书架角落，一晃过了三十二天。
		</p>

		<div class="note-box" id="sec-middle">
			<div class="note-head">
				<span class="note-dot"></span>
				<strong>维修中段记录 · 停在这里的位置刚好</strong>
			</div>
			<p>
				真正的故障出在灯头内侧的黄铜弹簧片：多年氧化后接触发虚，只要轻轻拨动拉绳，电压就会时断时续。用细砂纸打磨亮、重新压实焊点之后，其实已经能通电了。
			</p>
			<div class="note-meta px-label">
				<span>#1 更换两芯编织线</span>
				<span>#2 清理灯头触点</span>
				<span>#3 确认拉绳回弹</span>
			</div>
		</div>

		<h2>二、最容易拖延的，往往是最后一下</h2>
		<p>
			有时候修一件旧物也是这样：零件都买齐了，焊锡也凉透了，却偏偏把最后一次按下开关留到了某个没那么赶时间的傍晚。好像一旦亮起来，这段「正在修着」的轻松时间就真的结束了。
		</p>
		<p>
			如果你现在正在读这一段——不妨先点一下右下角或者右上角的「阿澄来信」。三十多天前没接完的话，可能会在这台粉色翻盖机的绿屏上重新亮起来。
		</p>

		<div class="cta-strip">
			{#if !a3Delivered}
				<p>
					<strong>试玩指引：</strong>现在页面很安静，还没有新消息轰炸。点击触发一次「阿澄来信」，看看翻盖机和吊坠怎么醒过来。
				</p>
				<button type="button" class="action-amber" onclick={onTriggerA3}>
					模拟阿澄来信 →
				</button>
			{:else if !a4Sent}
				<p>
					<strong>阿澄来信了：</strong>可以继续滚动这篇笔记，也可以打开右侧的翻盖机，用你的键盘亲手回她一句。
				</p>
				<button type="button" class="action-pink" onclick={onOpenManga}>
					去漫画茶室看看
				</button>
			{:else}
				<p>
					<strong>回音接上了：</strong>你刚刚回复了那句跨越 32 天的追问。要不要拉一下台灯拍立得的开关？
				</p>
				<button type="button" class="action-mint" onclick={onOpenPolaroid}>
					{lampLit ? "再看亮着的台灯" : "打开修灯拍立得"}
				</button>
			{/if}
		</div>

		<h2 id="sec-end">三、黄昏时分，留一盏不刺眼的光</h2>
		<p>
			窗外是千叶电车开过时那种浅杏色的傍晚。屋脊、电线、安静的角落和一只打盹的猫——生活不需要每句话都立刻得到答复。有的消息在三十多天后被接住，反而比秒回更像一首慢慢响起的歌。
		</p>

		<!-- 文章结尾的联动窗台小台灯彩蛋 -->
		<button
			type="button"
			class="footer-lamp-card"
			class:is-lit={lampLit}
			onclick={onOpenPolaroid}
			aria-label={lampLit ? "小台灯已点亮，点击打开修灯拍立得" : "小台灯未点亮，点击打开修灯拍立得尝试开关"}
		>
			<svg viewBox="0 0 120 88" class="mini-lamp" aria-hidden="true">
				<rect width="120" height="88" rx="10" fill={lampLit ? "#3A2C3C" : "#24253B"} />
				{#if lampLit}
					<circle cx="60" cy="40" r="38" fill="#FFD579" fill-opacity="0.32" />
				{/if}
				<ellipse cx="60" cy="70" rx="19" ry="5" fill={lampLit ? "#E5AD44" : "#6F6474"} stroke="#181422" stroke-width="2" />
				<rect x="57" y="42" width="6" height="27" rx="2" fill={lampLit ? "#D49B3E" : "#5D5262"} stroke="#181422" stroke-width="2" />
				<path d="M46 22 L74 22 L83 44 L37 44 Z" fill={lampLit ? "#FFF0B8" : "#9E95A6"} stroke="#181422" stroke-width="2.2" stroke-linejoin="round" />
				<circle cx="60" cy="45" r="5" fill={lampLit ? "#FFF6CA" : "#5A5366"} />
			</svg>
			<span class="lamp-copy">
				<strong>{lampLit ? "书桌角的小台灯亮着呢" : "书桌角的小台灯还暗着"}</strong>
				<small>点击打开拍立得 · 可与夜空星图里的阁楼小窗联动</small>
			</span>
		</button>
	</section>
</article>

<style>
	.read-rail {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 3px;
		z-index: 40;
		background: rgba(41, 36, 51, 0.08);
		pointer-events: none;
	}
	.read-fill {
		display: block;
		height: 100%;
		background: var(--amber-deep);
		transition: width 90ms linear;
	}

	.blog-shell {
		position: relative;
		z-index: 1;
		max-width: 700px;
		margin: 0 auto;
		padding: 76px 24px 168px;
	}

	.blog-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding-bottom: 18px;
		margin-bottom: 24px;
		border-bottom: 1.5px solid rgba(41, 36, 51, 0.14);
	}
	.blog-brand {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		flex-wrap: wrap;
	}
	.brand-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--pink);
		border: 2px solid var(--ink);
		flex-shrink: 0;
	}
	.brand-name {
		font-weight: 800;
		font-size: 15px;
		letter-spacing: 0.02em;
	}
	.brand-sep {
		color: var(--ink-muted);
	}
	.brand-sub {
		font-size: 12px;
		color: var(--ink-muted);
	}

	.nav-pill {
		min-height: var(--tap-min);
		padding: 0 16px;
		border-radius: var(--r-pill);
		border: var(--line-md);
		background: var(--bubble);
		box-shadow: var(--shadow-sm);
		font-size: 14px;
		font-weight: 700;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		white-space: nowrap;
		transition: transform var(--t-fast), background-color var(--t-fast);
	}
	.nav-pill:hover {
		background: var(--amber);
	}
	.nav-pill:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
	.pill-star {
		font-size: 12px;
		padding: 1px 7px;
		border-radius: 999px;
		background: var(--amber);
		border: 1.5px solid var(--ink);
	}

	.hero-card {
		background: var(--bubble);
		border: var(--line-lg);
		border-radius: var(--r-card);
		padding: 28px 28px 24px;
		box-shadow: var(--shadow-md);
	}
	.eyebrow {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-bottom: 14px;
	}
	.tag {
		padding: 2px 10px;
		border-radius: 999px;
		background: var(--amber);
		border: 2px solid var(--ink);
		font-size: 12px;
		font-weight: 800;
	}
	.tag.subtle {
		background: var(--paper);
		font-weight: 700;
	}
	.read-hint {
		margin-left: auto;
		font-size: 12px;
		color: var(--ink-muted);
	}

	h1 {
		margin: 0 0 12px;
		font-size: clamp(26px, 4vw, 34px);
		line-height: 1.25;
		letter-spacing: -0.01em;
	}
	.lead {
		margin: 0 0 20px;
		color: var(--ink-soft);
		font-size: 16.5px;
		line-height: 1.72;
	}

	.skyline-banner {
		margin: 0;
		border-radius: 12px;
		overflow: hidden;
		border: var(--line-md);
		background: #fde4c4;
	}
	.banner-svg {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 5 / 1;
	}

	.article-body {
		margin-top: 34px;
		padding-inline: 4px;
	}
	h2 {
		margin: 34px 0 12px;
		font-size: 20px;
		line-height: 1.4;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	h2::before {
		content: "";
		display: inline-block;
		width: 6px;
		height: 20px;
		border-radius: 99px;
		background: var(--pink);
		border: 1.5px solid var(--ink);
		flex-shrink: 0;
	}
	.article-body p {
		margin: 0 0 18px;
		font-size: 16px;
		line-height: 1.78;
		color: #362f42;
	}

	.note-box {
		margin: 26px 0;
		padding: 18px 20px;
		border-radius: 14px;
		background: #fffcf4;
		border: var(--line-md);
		border-left: 7px solid var(--amber);
		box-shadow: 3px 3px 0 rgba(41, 36, 51, 0.14);
	}
	.note-head {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
		font-size: 15px;
	}
	.note-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--mint-deep);
		border: 1.5px solid var(--ink);
	}
	.note-box p {
		margin-bottom: 12px;
		font-size: 15px;
	}
	.note-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		font-size: 12px;
		color: var(--ink-soft);
	}
	.note-meta span {
		padding: 3px 10px;
		border-radius: 999px;
		background: var(--paper);
		border: 1px solid rgba(41, 36, 51, 0.22);
	}

	.cta-strip {
		margin: 26px 0 32px;
		padding: 18px 20px;
		border-radius: 14px;
		background: var(--bubble);
		border: var(--line-md);
		box-shadow: var(--shadow-sm);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
	}
	.cta-strip p {
		margin: 0;
		flex: 1 1 240px;
		font-size: 15px;
		line-height: 1.6;
	}
	.action-amber,
	.action-pink,
	.action-mint {
		min-height: var(--tap-min);
		padding: 0 18px;
		border-radius: var(--r-pill);
		border: var(--line-md);
		box-shadow: var(--shadow-sm);
		font-size: 14px;
		font-weight: 800;
		white-space: nowrap;
		transition: transform var(--t-fast);
	}
	.action-amber {
		background: var(--amber);
	}
	.action-pink {
		background: var(--pink-hi);
	}
	.action-mint {
		background: var(--mint);
	}
	.action-amber:active,
	.action-pink:active,
	.action-mint:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}

	.footer-lamp-card {
		margin-top: 24px;
		width: 100%;
		padding: 14px 16px;
		border-radius: 16px;
		border: var(--line-md);
		background: var(--bubble);
		box-shadow: var(--shadow-sm);
		display: flex;
		align-items: center;
		gap: 16px;
		text-align: left;
		transition: transform var(--t-fast), box-shadow var(--t-mid), border-color var(--t-mid);
	}
	.footer-lamp-card:hover {
		transform: translateY(-2px);
	}
	.footer-lamp-card.is-lit {
		background: #fff9e6;
		box-shadow: 0 0 24px rgba(255, 196, 93, 0.28), var(--shadow-sm);
	}
	.mini-lamp {
		width: 96px;
		height: auto;
		flex-shrink: 0;
		border: 2px solid var(--ink);
		border-radius: 10px;
	}
	.lamp-copy {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.lamp-copy strong {
		font-size: 15.5px;
	}
	.lamp-copy small {
		font-size: 13px;
		color: var(--ink-muted);
	}

	@media (max-width: 640px) {
		.blog-shell {
			padding: 68px 14px 140px;
		}
		.hero-card {
			padding: 20px 18px 18px;
		}
		.banner-svg {
			aspect-ratio: 3.4 / 1;
		}
		.read-hint {
			margin-left: 0;
		}
		.footer-lamp-card {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
