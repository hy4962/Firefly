import type { ChatMessageRecord, ChatSessionUser } from "../chatTypes";

const CHAT_WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const VISITOR_ID_STORAGE_KEY = "lengxi_chat_visitor_id";
const MESSAGE_GROUP_MAX_GAP_MS = 5 * 60 * 1000;

export function normalizeServerUrl(raw?: string): string {
	return (raw || "").trim().replace(/\/+$/, "");
}

export function formatClockSeconds(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
	const mins = Math.floor(seconds / 60);
	const secs = Math.floor(seconds % 60);
	return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export function formatChatDividerDate(
	ts: number,
	nowMs: number = Date.now(),
): string {
	if (!ts || !Number.isFinite(ts)) return "";
	const d = new Date(ts);
	const now = new Date(nowMs);

	const todayStart = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate(),
	).getTime();
	const targetDayStart = new Date(
		d.getFullYear(),
		d.getMonth(),
		d.getDate(),
	).getTime();
	const diffDays = Math.round((todayStart - targetDayStart) / 86_400_000);

	const month = d.getMonth() + 1;
	const day = d.getDate();
	const weekday = CHAT_WEEKDAYS[d.getDay()] ?? "";

	if (diffDays === 0) {
		return `今天 ${month}月${day}日 ${weekday}`;
	}
	if (diffDays === 1) {
		return `昨天 ${month}月${day}日 ${weekday}`;
	}
	if (diffDays === 2) {
		return `前天 ${month}月${day}日 ${weekday}`;
	}
	if (d.getFullYear() === now.getFullYear()) {
		return `${month}月${day}日 ${weekday}`;
	}
	return `${d.getFullYear()}年${month}月${day}日`;
}

export function formatChatMessageTime(
	ts: number,
	nowMs: number = Date.now(),
): string {
	if (!ts || !Number.isFinite(ts)) return "";
	const d = new Date(ts);
	const now = new Date(nowMs);

	const todayStart = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate(),
	).getTime();
	const targetDayStart = new Date(
		d.getFullYear(),
		d.getMonth(),
		d.getDate(),
	).getTime();
	const diffDays = Math.round((todayStart - targetDayStart) / 86_400_000);

	const hh = String(d.getHours()).padStart(2, "0");
	const mm = String(d.getMinutes()).padStart(2, "0");
	const timePart = `${hh}:${mm}`;

	if (diffDays === 0) {
		return `今天 ${timePart}`;
	}
	if (diffDays === 1) {
		return `昨天 ${timePart}`;
	}
	if (diffDays === 2) {
		return `前天 ${timePart}`;
	}
	if (d.getFullYear() === now.getFullYear()) {
		const month = String(d.getMonth() + 1).padStart(2, "0");
		const day = String(d.getDate()).padStart(2, "0");
		return `${month}-${day} ${timePart}`;
	}
	const y = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${month}-${day} ${timePart}`;
}

export function formatChatFullDateTime(ts: number): string {
	if (!ts || !Number.isFinite(ts)) return "";
	const d = new Date(ts);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	const hh = String(d.getHours()).padStart(2, "0");
	const mm = String(d.getMinutes()).padStart(2, "0");
	const ss = String(d.getSeconds()).padStart(2, "0");
	const weekday = CHAT_WEEKDAYS[d.getDay()] ?? "";
	return `${y}-${m}-${day} ${hh}:${mm}:${ss} (${weekday})`;
}

export function getOrCreateVisitorId(): string {
	if (typeof localStorage === "undefined") return "";
	try {
		let vid = localStorage.getItem(VISITOR_ID_STORAGE_KEY)?.trim() || "";
		if (!vid) {
			vid = `v_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
			localStorage.setItem(VISITOR_ID_STORAGE_KEY, vid);
		}
		return vid;
	} catch {
		return "";
	}
}

export function isMobileLikeBrowser(): boolean {
	if (typeof navigator === "undefined") return false;
	const ua = navigator.userAgent || "";
	return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|MicroMessenger|QQ\//i.test(
		ua,
	);
}

function hasAsciiControlChars(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		if (code < 32 || code === 127) return true;
	}
	return false;
}

export function sanitizeChatUrl(rawUrl?: string, allowRelative = true): string {
	const trimmed = (rawUrl || "").trim();
	if (!trimmed || hasAsciiControlChars(trimmed)) return "";
	if (allowRelative && trimmed.startsWith("/") && !trimmed.startsWith("//")) {
		return trimmed;
	}
	try {
		const parsed = new URL(trimmed);
		return parsed.protocol === "https:" || parsed.protocol === "http:"
			? trimmed
			: "";
	} catch {
		return "";
	}
}

export function isMentionedForUser(
	msg: ChatMessageRecord,
	user: ChatSessionUser | null,
): boolean {
	if (!user || msg.kind !== "user" || msg.userKey === user.userKey) {
		return false;
	}
	return Boolean(
		msg.mentionEntities &&
			msg.mentionKeys?.some((key) => key === user.userKey || key === "room"),
	);
}

function isSiteAdminIdentity(
	msg: Pick<ChatMessageRecord, "isAdmin" | "userKey">,
): boolean {
	return Boolean(msg.isAdmin);
}

export function isChatMessageFromCurrentUser(
	msg: Pick<ChatMessageRecord, "isAdmin" | "userKey">,
	currentUser: Pick<ChatSessionUser, "userKey" | "isAdmin"> | null | undefined,
): boolean {
	if (!currentUser) return false;
	// 同一个 Matrix 账号在不同链路里可能带 `matrix:` 前缀（外站消息映射时加的），
	// 直接比字符串会把「自己发的」判成「别人发的」，气泡就跑左边去了。
	const key = (value?: string) => {
		const raw = String(value || "").trim();
		return raw.startsWith("matrix:") ? raw.slice("matrix:".length) : raw;
	};
	const mine = key(msg.userKey);
	if (mine && mine === key(currentUser.userKey)) return true;
	return Boolean(currentUser.isAdmin && isSiteAdminIdentity(msg));
}

function getMessageSenderGroupKey(msg: ChatMessageRecord): string {
	if (isSiteAdminIdentity(msg)) return "__site_admin__";
	const raw = (msg.userKey || "").trim();
	if (!raw) return "";
	return raw.startsWith("matrix:") ? raw.slice(7) : raw;
}

function isSameCalendarDay(a: number, b: number): boolean {
	const da = new Date(a);
	const db = new Date(b);
	return (
		da.getFullYear() === db.getFullYear() &&
		da.getMonth() === db.getMonth() &&
		da.getDate() === db.getDate()
	);
}

/** Whether `curr` continues `prev` as a consecutive message from the same sender without repeating avatar/header. */
export function isGroupedContinuationMessage(
	prev: ChatMessageRecord | undefined,
	curr: ChatMessageRecord,
	hasBreakBefore = false,
): boolean {
	if (hasBreakBefore || !prev) return false;
	if (prev.kind === "system" || curr.kind === "system") return false;
	if (prev.createdAt > 0 && curr.createdAt > 0) {
		const gap = curr.createdAt - prev.createdAt;
		if (gap < 0 || gap > MESSAGE_GROUP_MAX_GAP_MS) return false;
		if (!isSameCalendarDay(prev.createdAt, curr.createdAt)) return false;
	}
	const prevKey = getMessageSenderGroupKey(prev);
	const currKey = getMessageSenderGroupKey(curr);
	if (!prevKey || !currKey || prevKey !== currKey) return false;
	if ((prev.name || "").trim() !== (curr.name || "").trim()) return false;
	if ((prev.avatar || "").trim() !== (curr.avatar || "").trim()) return false;
	if ((prev.site || "").trim() !== (curr.site || "").trim()) return false;
	return true;
}
