// 单源共享仓库：博客、翻盖机、漫画茶室与夜空星图共享同一批事件与草稿。
// 存储前缀严格隔离，绝不触碰真实站点数据或线上接口。

export const STORAGE_KEY = "tea-gemini-demo:v1";
export const DEMO_NOW_ISO = "2026-12-19T17:42:00+08:00";
export const DEMO_A1_ISO = "2026-11-17T18:10:00+08:00";
export const DEMO_A2_ISO = "2026-11-17T18:24:00+08:00";
export const DEMO_A3_ISO = "2026-12-19T17:42:00+08:00";

export const PROFILES = {
	me: {
		id: "me",
		name: "我",
		site: "放学后博客",
		avatar: "/assets/avatar-me.webp",
		tone: "amber",
	},
	asumi: {
		id: "asumi",
		name: "阿澄",
		site: "海风茶屋",
		avatar: "/assets/avatar-asumi.webp",
		tone: "paper",
	},
};

// 基础种子消息（初始化时绝不轰炸 A3，A3 必须通过「阿澄来信」手动投递）
export function buildSeedMessages() {
	return [
		{
			id: "A1",
			room: "tea-lamp",
			sender: "me",
			body: "等我把那盏小灯修好了，拍给你们看。",
			replyTo: null,
			ts: Date.parse(DEMO_A1_ISO),
			dateLabel: "2026-11-17",
			timeLabel: "18:10",
		},
		{
			id: "A2",
			room: "tea-lamp",
			sender: "asumi",
			body: "记得拍一张开灯前的。",
			replyTo: "A1",
			ts: Date.parse(DEMO_A2_ISO),
			dateLabel: "2026-11-17",
			timeLabel: "18:24",
		},
	];
}

// A3 来信事件定义（仅在用户手动触发时投递）
export function buildIncomingA3() {
	return {
		id: "A3",
		room: "tea-lamp",
		sender: "asumi",
		body: "后来，那盏灯亮了吗？",
		replyTo: "A1",
		ts: Date.parse(DEMO_A3_ISO),
		dateLabel: "2026-12-19",
		timeLabel: "17:42",
		daysGap: 32,
	};
}

export function createInitialState() {
	return {
		room: "tea-lamp",
		roomTitle: "关于那盏小台灯",
		demoNow: DEMO_NOW_ISO,
		messages: buildSeedMessages(),
		a3Delivered: false,
		a4Sent: false,
		unreadIds: [],
		savedIds: [],
		draft: "",
		draftReplyTo: "A3",
		phoneMode: "closed", // "closed" | "half"
		view: "blog", // "blog" | "manga"
		skyOpen: false,
		skyOrigin: { x: 0.9, y: 0.88 }, // 吊坠屏幕归一化坐标，用于可逆圆扩转场
		skySelectedId: "A1",
		lampLit: false, // 互动彩蛋：小台灯是否已点亮（跨博客、拍立得、夜空窗灯联动）
		polaroidOpen: false,
		soundOn: true,
		reduceMotion: false,
		blogScrollY: 0,
		blogAnchorId: "sec-intro",
		mangaScrollTarget: null,
		hasEverOpenedA3: false,
		clockTick: 0,
	};
}

// 明确校验本地样例数据是否完整，缺失时报错，绝不回落任何真实接口
export function loadLocalFixture(searchParams) {
	if (searchParams.get("missing-demo") === "1") {
		return {
			ok: false,
			reason: "本地样例未加载（演示异常开关 ?missing-demo=1 已触发，系统已阻止回落线上服务）。",
		};
	}
	const seed = buildSeedMessages();
	const incoming = buildIncomingA3();
	if (!seed.length || !incoming?.id || !PROFILES.asumi?.avatar) {
		return { ok: false, reason: "本地样例未加载，请检查本地素材与样例定义。" };
	}
	return { ok: true, seed, incoming };
}

export function hydrateState() {
	const base = createInitialState();
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return base;
		const parsed = JSON.parse(raw);
		if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.messages)) {
			return base;
		}
		const validIds = new Set(parsed.messages.map((m) => m.id));
		return {
			...base,
			messages: parsed.messages,
			a3Delivered: Boolean(parsed.a3Delivered || validIds.has("A3")),
			a4Sent: Boolean(parsed.a4Sent || validIds.has("A4")),
			unreadIds: Array.isArray(parsed.unreadIds)
				? parsed.unreadIds.filter((id) => validIds.has(id))
				: [],
			savedIds: Array.isArray(parsed.savedIds)
				? parsed.savedIds.filter((id) => validIds.has(id))
				: [],
			draft: typeof parsed.draft === "string" ? parsed.draft : "",
			draftReplyTo:
				typeof parsed.draftReplyTo === "string" && validIds.has(parsed.draftReplyTo)
					? parsed.draftReplyTo
					: validIds.has("A3")
						? "A3"
						: "A1",
			lampLit: Boolean(parsed.lampLit),
			soundOn: parsed.soundOn !== false,
			reduceMotion: Boolean(parsed.reduceMotion),
			blogScrollY: Number(parsed.blogScrollY) || 0,
			blogAnchorId:
				typeof parsed.blogAnchorId === "string"
					? parsed.blogAnchorId
					: "sec-intro",
			hasEverOpenedA3: Boolean(parsed.hasEverOpenedA3),
		};
	} catch {
		return base;
	}
}

export function persistState(state) {
	try {
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({
				version: 1,
				messages: state.messages,
				a3Delivered: state.a3Delivered,
				a4Sent: state.a4Sent,
				unreadIds: state.unreadIds,
				savedIds: state.savedIds,
				draft: state.draft,
				draftReplyTo: state.draftReplyTo,
				lampLit: state.lampLit,
				soundOn: state.soundOn,
				reduceMotion: state.reduceMotion,
				blogScrollY: state.blogScrollY,
				blogAnchorId: state.blogAnchorId,
				hasEverOpenedA3: state.hasEverOpenedA3,
			}),
		);
	} catch {
		// 隐私模式下忽略写入失败，内存状态仍可正常试玩
	}
}

export function clearPersistedState() {
	try {
		localStorage.removeItem(STORAGE_KEY);
	} catch {
		// 忽略
	}
}

// 依据真实 replyTo 关系计算直接回复与全部后续（绝不猜边或重排）
export function computeThreadStats(messages, rootId = "A1") {
	const byId = new Map(messages.map((m) => [m.id, m]));
	const children = new Map();
	for (const m of messages) {
		if (!m.replyTo || !byId.has(m.replyTo) || m.replyTo === m.id) continue;
		if (!children.has(m.replyTo)) children.set(m.replyTo, []);
		children.get(m.replyTo).push(m);
	}
	const directReplies = (children.get(rootId) || []).map((m) => m.id);
	const descendants = [];
	const queue = [...directReplies];
	const seen = new Set(queue);
	while (queue.length) {
		const id = queue.shift();
		descendants.push(id);
		for (const child of children.get(id) || []) {
			if (!seen.has(child.id)) {
				seen.add(child.id);
				queue.push(child.id);
			}
		}
	}
	return { byId, children, directReplies, descendants };
}

// 格式化虚拟时钟（17:42 起步，按需微微推进显示）
export function formatDemoClock(offsetMinutes = 0) {
	const base = Date.parse(DEMO_NOW_ISO) + offsetMinutes * 60_000;
	const parts = new Intl.DateTimeFormat("zh-CN", {
		timeZone: "Asia/Shanghai",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	}).formatToParts(new Date(base));
	const hh = parts.find((p) => p.type === "hour")?.value || "17";
	const mm = parts.find((p) => p.type === "minute")?.value || "42";
	return `${hh}:${mm}`;
}

// 上海时区天数差（用于气泡角标与星弦标记）
export function daysBetween(aTs, bTs) {
	const fmt = (ts) => {
		const parts = new Intl.DateTimeFormat("en-CA", {
			timeZone: "Asia/Shanghai",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		}).formatToParts(new Date(ts));
		const y = Number(parts.find((p) => p.type === "year")?.value);
		const m = Number(parts.find((p) => p.type === "month")?.value);
		const d = Number(parts.find((p) => p.type === "day")?.value);
		return Date.UTC(y, m - 1, d);
	};
	return Math.round(Math.abs(fmt(bTs) - fmt(aTs)) / 86_400_000);
}
