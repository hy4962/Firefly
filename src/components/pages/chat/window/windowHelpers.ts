import type { ParsedMusicNotice } from "../chatAppearance";
import type { ChatMusicShareData, ChatShareData } from "../chatShareProtocol";
import type {
	ChatMentionCandidate,
	ChatMessageRecord,
	ChatSessionUser,
	RoomMusicState,
} from "../chatTypes";
import { sanitizeChatUrl } from "../services/format";
import { stripSiteSuffix } from "../services/identity";

export interface RecentShareEntry {
	message: ChatMessageRecord;
	share: ChatShareData;
}

export interface RecentMusicShareEntry {
	message: ChatMessageRecord;
	share: ChatMusicShareData;
}

export interface MobileActionTarget {
	message: ChatMessageRecord;
	isSelf: boolean;
	senderDisplayName: string;
	canRecall: boolean;
	canEdit: boolean;
	canDelete: boolean;
	isPinned: boolean;
}

export const LAST_SEEN_PREFIX: string = "lengxi_chat_last_seen:";
export const RECALL_WINDOW_MS: number = 5 * 60_000;

export function getLastSeenStorageKey(rId: string, uKey: string): string {
	return `${LAST_SEEN_PREFIX}${rId}:${uKey}`;
}

export function readLastSeenAt(rId: string, uKey: string): number {
	try {
		const raw = localStorage.getItem(getLastSeenStorageKey(rId, uKey));
		const parsed = raw ? Number(raw) : 0;
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
	} catch {
		return 0;
	}
}

export function formatUnreadTime(ts: number): string {
	if (!ts) return "";
	const d = new Date(ts);
	const now = new Date();
	const hh = String(d.getHours()).padStart(2, "0");
	const mm = String(d.getMinutes()).padStart(2, "0");
	const timePart = `${hh}:${mm}`;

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
	if (diffDays === 0) return `今天 ${timePart}`;
	if (diffDays === 1) return `昨天 ${timePart}`;
	return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${timePart}`;
}

export function formatOfflineTime(ts?: number): string {
	if (!ts || !Number.isFinite(ts) || ts <= 0) return "离线";
	const diff = Date.now() - ts;
	if (diff < 60_000) return "刚刚离线";
	if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前离线`;
	if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前离线`;
	const d = new Date(ts);
	const now = new Date();
	if (d.getFullYear() === now.getFullYear()) {
		return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} 离线`;
	}
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} 离线`;
}

export function formatShortTime(ts: number): string {
	if (!ts) return "";
	const d = new Date(ts);
	return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function isReplyToUser(
	msg: ChatMessageRecord,
	currentUser: ChatSessionUser | null,
): boolean {
	if (
		!currentUser ||
		msg.kind !== "user" ||
		msg.userKey === currentUser.userKey
	) {
		return false;
	}
	if (!msg.replyTo) return false;
	return Boolean(
		msg.replyTo.userKey && msg.replyTo.userKey === currentUser.userKey,
	);
}

export function formatCandidateMentionName(candidate: {
	name: string;
	userKey?: string;
	badge?: string;
	site?: string;
	siteUrl?: string;
	url?: string;
}): string {
	if (candidate.userKey === "room") return "全体成员";
	const rawName = (candidate.name || "").trim();
	return stripSiteSuffix(rawName) || rawName;
}

export function getShareCardPresentation(share: ChatShareData): {
	kindLabel: string;
	kindClass: string;
	title: string;
	subtitle: string;
	thumbUrl: string;
	externalHref: string;
} {
	if (share.kind === "article") {
		return {
			kindLabel: "文章",
			kindClass: "is-article",
			title: share.title || "未命名文章",
			subtitle: share.description || share.host || "文章分享",
			thumbUrl: share.cover || "",
			externalHref: sanitizeChatUrl(share.url, true),
		};
	}
	if (share.kind === "moment") {
		return {
			kindLabel: "动态",
			kindClass: "is-moment",
			title: share.content || share.date || "动态分享",
			subtitle: share.date
				? `${share.date}${share.host ? ` · ${share.host}` : ""}`
				: share.host || "动态分享",
			thumbUrl: share.cover || "",
			externalHref: sanitizeChatUrl(share.url, true),
		};
	}
	if (share.kind === "friend") {
		return {
			kindLabel: "友链",
			kindClass: "is-friend",
			title: share.name || "友链分享",
			subtitle: share.description || share.host || "站点友链",
			thumbUrl: share.avatar || "",
			externalHref: sanitizeChatUrl(share.url, true),
		};
	}
	if (share.kind === "fcircle") {
		return {
			kindLabel: "朋友圈",
			kindClass: "is-fcircle",
			title: share.title || "未命名文章",
			subtitle:
				[share.friendName, share.date || share.host]
					.filter(Boolean)
					.join(" · ") || "友链朋友圈",
			thumbUrl: share.friendAvatar || "",
			externalHref: sanitizeChatUrl(share.url, true),
		};
	}
	const rawExternal =
		share.sourceUrl ||
		(share.url && !share.url.includes("/api/music/shared/") ? share.url : "");
	return {
		kindLabel: "音乐",
		kindClass: "is-music",
		title: share.title || "未命名歌曲",
		subtitle:
			[share.artist, share.album].filter(Boolean).join(" · ") || "音乐分享",
		thumbUrl: share.cover || "",
		externalHref: sanitizeChatUrl(rawExternal, false),
	};
}

export function getSongExtraInfo(
	musicState: RoomMusicState | null,
	songTitle?: string,
): { artist: string; coverUrl: string } | null {
	if (!songTitle) return null;
	if (musicState?.current?.track.title === songTitle) {
		return {
			artist: musicState.current.track.artist,
			coverUrl: musicState.current.track.cover,
		};
	}
	const inQueue = musicState?.queue?.find((q) => q.track.title === songTitle);
	if (inQueue) {
		return { artist: inQueue.track.artist, coverUrl: inQueue.track.cover };
	}
	const inHistory = musicState?.history?.find(
		(h) => h.track?.title === songTitle,
	);
	if (inHistory?.track) {
		return { artist: inHistory.track.artist, coverUrl: inHistory.track.cover };
	}
	return null;
}

export function resolveMusicNoticeAvatar(
	item: ChatMessageRecord,
	parsed: ParsedMusicNotice,
	currentUser: ChatSessionUser | null,
	musicState: RoomMusicState | null,
	mergedMentionCandidates: ChatMentionCandidate[],
	messages: ChatMessageRecord[],
): string {
	if (item.avatar && typeof item.avatar === "string" && item.avatar.trim()) {
		return item.avatar.trim();
	}
	const actorName = (parsed.actorName || item.name || "").trim();
	if (!actorName) return "";

	if (
		currentUser &&
		(currentUser.name === actorName ||
			(item.userKey && item.userKey === currentUser.userKey))
	) {
		if (currentUser.avatar) return currentUser.avatar;
	}

	const fromHistory = (musicState?.historyLogs ?? []).find(
		(h) =>
			h.requesterName === actorName ||
			(item.userKey && h.requesterKey === item.userKey),
	);
	if (fromHistory?.requesterAvatar) {
		return fromHistory.requesterAvatar;
	}

	const currentAvatar = (
		musicState?.current as { requesterAvatar?: string } | undefined
	)?.requesterAvatar;
	if (
		musicState?.current &&
		musicState.current.requesterName === actorName &&
		currentAvatar
	) {
		return currentAvatar;
	}

	const fromCandidate = mergedMentionCandidates.find(
		(m) => m.name === actorName || (item.userKey && m.userKey === item.userKey),
	);
	if (fromCandidate?.avatar) {
		return fromCandidate.avatar;
	}

	const fromRecentMsg = messages.find((m) => m.name === actorName && m.avatar);
	if (fromRecentMsg?.avatar) {
		return fromRecentMsg.avatar;
	}

	return "";
}

export function openSitePanel(
	triggerId: string,
	panelId: string,
	returnTriggerId: string,
): void {
	const panel = document.getElementById(panelId);
	if (panel) {
		const ids = new Set(
			(panel.dataset.floatingPanelTrigger || "").split(/\s+/).filter(Boolean),
		);
		ids.add(returnTriggerId);
		panel.dataset.floatingPanelTrigger = [...ids].join(" ");
	}
	document.getElementById(triggerId)?.click();
}
