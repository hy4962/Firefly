<script lang="ts">
import { onMount } from "svelte";
import ChatAvatar, {
	canCorsDownscaleAvatar,
	downscaleImgElementInPlace,
	getDownscaledAvatarUrl,
} from "../ChatAvatar.svelte";
import ChatTooltip from "../ChatTooltip.svelte";
import {
	isMusicNoticeMessage,
	parseMusicNoticeContent,
} from "../chatAppearance";
import { positionChatFloating } from "../chatFloating";
import {
	formatPrivateMusicSec,
	getPrivateTrackKey,
	privateMusic,
	resolveMusicExternalHref,
} from "../chatPrivateMusic.svelte";
import { parseLxShareCard } from "../chatShareProtocol";
import { getCachedShareThumbs, resolveShareThumbUrl } from "../chatShareThumbs";
import {
	type ChatActiveThreadItem,
	type ChatMentionCandidate,
	type ChatMessageRecord,
	RECENT_CHAT_WINDOW_MS,
	RECENT_MUSIC_SHARE_WINDOW_MS,
} from "../chatTypes";
import MiniPlayerBar from "../MiniPlayerBar.svelte";
import SingleLineLyric from "../SingleLineLyric.svelte";
import { stripSiteSuffix } from "../services/identity";
import {
	formatChatReplyPreview,
	getChatAttachmentKind,
	getChatReplyAttachmentKind,
} from "../stickerLoader";
import { useChat } from "../stores/chatContext.svelte";
import {
	formatShortTime,
	formatUnreadTime,
	getShareCardPresentation,
	getSongExtraInfo,
	openSitePanel,
	type RecentMusicShareEntry,
	type RecentShareEntry,
	resolveMusicNoticeAvatar,
} from "./windowHelpers";

interface Props {
	splitRoomPanelId: string;
	splitRoomOpen: boolean;
	onToggleSplitRoom: (
		event: MouseEvent & { currentTarget: HTMLButtonElement },
	) => void;
	mergedActiveThreads: ChatActiveThreadItem[];
	mentionsToMe: ChatMessageRecord[];
	unreadMentionUids: string[];
	mergedMentionCandidates: ChatMentionCandidate[];
	nowMs: number;
	onOpenThreadByUid: (
		rootUid: string,
		knownRoot?: ChatMessageRecord | null,
	) => void;
	onLocateFeedMessage: (msg: ChatMessageRecord) => void;
	onJumpToMessage: (uid: string, smooth?: boolean) => void;
}

const {
	splitRoomPanelId,
	splitRoomOpen,
	onToggleSplitRoom,
	mergedActiveThreads,
	mentionsToMe,
	unreadMentionUids,
	mergedMentionCandidates,
	nowMs,
	onOpenThreadByUid,
	onLocateFeedMessage,
	onJumpToMessage,
}: Props = $props();

const { config, session, room, music, engine } = useChat();

const ENABLE_HEADER_MUSIC_NOTICES = false;

let failedRoomAvatars = $state<Record<string, boolean>>({});
let showMentionHistory = $state(false);
let showThreadListMenu = $state(false);
let showShareHistory = $state(false);
let shareFilterKind = $state<
	"all" | "article" | "moment" | "friend" | "fcircle"
>("all");
let shareFailedThumbs = $state<Record<string, boolean>>({});
let showSharedMusicMenu = $state(false);
let sharedMusicFailedCovers = $state<Record<string, boolean>>({});
let sharedMusicScrubberEl = $state<HTMLDivElement | null>(null);
let sharedMusicSeeking = $state(false);
let sharedMusicSeekPreviewSec = $state<number | null>(null);
let sharedMusicVolEl = $state<HTMLDivElement | null>(null);
let sharedMusicDraggingVol = $state(false);
let showMusicNoticeMenu = $state(false);
let lastSeenMusicNoticeTs = $state<number>(0);
let showMobileMoreMenu = $state(false);

let chatHeaderWidth = $state(0);
let viewportWidth = $state(0);
let mobileHeaderEndWidth = $state(0);
let mobileRoomContentWidth = $state(0);

let threadListWrapEl: HTMLDivElement | null = $state(null);
let mentionHistoryWrapEl: HTMLDivElement | null = $state(null);
let shareHistoryWrapEl: HTMLDivElement | null = $state(null);
let sharedMusicWrapEl: HTMLDivElement | null = $state(null);
let musicNoticeWrapEl: HTMLDivElement | null = $state(null);
let mobileMoreMenuWrapEl: HTMLDivElement | null = $state(null);
let mobileMoreTrigger: HTMLButtonElement | null = $state(null);
let mobilePrivateMusicTrigger: HTMLButtonElement | null = $state(null);

const isInterconnectRoom = $derived(room.currentRoom === "interconnect");
const roomName = $derived(room.activeMeta.name);
const roomAvatar = $derived(
	room.roomAvatars[room.currentRoom] ||
		room.activeMeta.avatar ||
		(room.currentRoom !== "interconnect" ? config.siteAvatar : ""),
);
const effectiveRoomAvatar = $derived((roomAvatar || "").trim());
const hasRoomAvatar = $derived(
	Boolean(effectiveRoomAvatar) && !failedRoomAvatars[effectiveRoomAvatar],
);
const unreadMentionSet = $derived(new Set(unreadMentionUids));

const recentCutoffMs = $derived(
	nowMs + music.clockOffsetMs - RECENT_CHAT_WINDOW_MS,
);
const recentMusicShareCutoffMs = $derived(
	nowMs + music.clockOffsetMs - RECENT_MUSIC_SHARE_WINDOW_MS,
);

const musicNoticeMessages = $derived.by(() => {
	if (!ENABLE_HEADER_MUSIC_NOTICES) return [];
	return room.messages.filter((msg) => isMusicNoticeMessage(msg));
});

const sortedMusicNotices = $derived.by(() => {
	if (!ENABLE_HEADER_MUSIC_NOTICES) return [];
	return musicNoticeMessages.slice().sort((a, b) => b.createdAt - a.createdAt);
});

const unreadMusicNoticeCount = $derived.by(() => {
	if (!ENABLE_HEADER_MUSIC_NOTICES) return 0;
	return musicNoticeMessages.filter((m) => m.createdAt > lastSeenMusicNoticeTs)
		.length;
});

const recentShareEntries = $derived.by<RecentShareEntry[]>(() => {
	const recalledIds = new Set<string>();
	for (const m of room.messages) {
		if (m.recalledMsgUid) recalledIds.add(m.recalledMsgUid);
	}
	const minCutoff = Math.min(recentCutoffMs, recentMusicShareCutoffMs);
	const byUid = new Map<string, ChatMessageRecord>();
	for (const m of room.recentShares) {
		if (!m?.msgUid || recalledIds.has(m.msgUid)) continue;
		if ((m.createdAt || 0) < minCutoff) continue;
		if (m.kind === "user" && !m.recalledMsgUid) byUid.set(m.msgUid, m);
	}
	for (const m of room.messages) {
		if (!m?.msgUid || recalledIds.has(m.msgUid)) continue;
		if ((m.createdAt || 0) < minCutoff) continue;
		if (m.kind === "user" && !m.recalledMsgUid) {
			byUid.set(m.msgUid, m);
		} else {
			byUid.delete(m.msgUid);
		}
	}
	const entries: RecentShareEntry[] = [];
	for (const message of byUid.values()) {
		const share = parseLxShareCard(message.content);
		if (share) entries.push({ message, share });
	}
	return entries.sort(
		(a, b) => (b.message.createdAt || 0) - (a.message.createdAt || 0),
	);
});

const recentNonMusicShareEntries = $derived.by<RecentShareEntry[]>(() =>
	recentShareEntries.filter(
		(entry) =>
			entry.share.kind !== "music" &&
			(entry.message.createdAt || 0) >= recentCutoffMs,
	),
);

const recentMusicShareEntries = $derived.by<RecentMusicShareEntry[]>(() =>
	recentShareEntries.filter(
		(entry): entry is RecentMusicShareEntry =>
			entry.share.kind === "music" &&
			(entry.message.createdAt || 0) >= recentMusicShareCutoffMs,
	),
);

const shareKindCounts = $derived.by(() => {
	const counts = {
		all: recentNonMusicShareEntries.length,
		article: 0,
		moment: 0,
		friend: 0,
		fcircle: 0,
	};
	for (const item of recentNonMusicShareEntries) {
		if (item.share.kind !== "music") {
			counts[item.share.kind] += 1;
		}
	}
	return counts;
});

const effectiveShareFilter = $derived.by<
	"all" | "article" | "moment" | "friend" | "fcircle"
>(() => {
	if (shareFilterKind === "all") return "all";
	return shareKindCounts[shareFilterKind] > 0 ? shareFilterKind : "all";
});

const filteredShareEntries = $derived.by<RecentShareEntry[]>(() => {
	if (effectiveShareFilter === "all") return recentNonMusicShareEntries;
	return recentNonMusicShareEntries.filter(
		(entry) => entry.share.kind === effectiveShareFilter,
	);
});

const activePrivateTrack = $derived(privateMusic.activeData);
const activePrivateDuration = $derived(privateMusic.effectiveDuration);
const activePrivateCurrentSec = $derived(
	sharedMusicSeeking && sharedMusicSeekPreviewSec !== null
		? sharedMusicSeekPreviewSec
		: privateMusic.currentTimeSec,
);
const activePrivateProgressRatio = $derived(
	activePrivateDuration > 0
		? Math.min(1, Math.max(0, activePrivateCurrentSec / activePrivateDuration))
		: 0,
);
const activePrivateVolumeRatio = $derived(
	Math.min(1, Math.max(0, privateMusic.volume)),
);
const activePrivateVolumePct = $derived(
	Math.round(activePrivateVolumeRatio * 100),
);
const activePrivateTopLine = $derived.by(() => {
	if (!activePrivateTrack) {
		return { text: "", tone: "title" as const };
	}
	if (privateMusic.audioError) {
		return { text: privateMusic.audioError, tone: "error" as const };
	}
	if (
		(privateMusic.isPlaying || activePrivateCurrentSec > 0) &&
		privateMusic.activeLyricText
	) {
		return { text: privateMusic.activeLyricText, tone: "lyric" as const };
	}
	return {
		text: activePrivateTrack.title || "未命名歌曲",
		tone: "title" as const,
	};
});
const showActivePrivateSongSubline = $derived(
	activePrivateTopLine.tone !== "title",
);
const activePrivateExternalHref = $derived(
	activePrivateTrack ? resolveMusicExternalHref(activePrivateTrack) : "",
);
const activePrivatePillCoverUrl = $derived.by(() => {
	if (!activePrivateTrack?.cover) return "";
	const key = getPrivateTrackKey(activePrivateTrack);
	return sharedMusicFailedCovers[key] ? "" : activePrivateTrack.cover;
});
const activePrivatePlatformLabel = $derived.by(() => {
	if (!activePrivateTrack) return "";
	const p = (
		activePrivateTrack.provider ||
		activePrivateTrack.sourcePlatform ||
		""
	).toLowerCase();
	if (p === "qq" || p === "tencent") return "QQ音乐";
	if (p === "netease" || p === "ncm") return "网易云";
	if (p === "kugou") return "酷狗";
	if (p === "youtube" || p === "yt") return "YouTube";
	if (p === "local") return "本地音源";
	return activePrivateTrack.host || (p ? p.toUpperCase() : "音乐");
});

const hasHeaderThreads = $derived(mergedActiveThreads.length > 0);
const hasHeaderMentions = $derived(
	Boolean(session.currentUser && mentionsToMe.length),
);
const hasHeaderShares = $derived(recentNonMusicShareEntries.length > 0);
const hasHeaderSharedMusic = $derived(
	recentMusicShareEntries.length > 0 || Boolean(activePrivateTrack),
);
const hasInterconnectPill = $derived(
	isInterconnectRoom && engine.effectiveInterconnectSites.length > 0,
);
const compactHeaderPills = $derived.by(() => {
	if (chatHeaderWidth <= 0 || (viewportWidth > 0 && viewportWidth < 768)) {
		return false;
	}
	const pillCount =
		(hasHeaderThreads ? 1 : 0) +
		(hasHeaderMentions ? 1 : 0) +
		(hasHeaderShares ? 1 : 0) +
		(hasHeaderSharedMusic ? 1 : 0) +
		(ENABLE_HEADER_MUSIC_NOTICES ? 1 : 0);
	if (pillCount === 0 && !hasInterconnectPill) return false;
	const wideDesktop = viewportWidth === 0 || viewportWidth >= 1024;
	const hasSplitTrigger = viewportWidth > 0 && viewportWidth < 1100;
	const leftEstimate =
		(hasSplitTrigger ? 44 : 0) +
		(wideDesktop ? 44 : 0) +
		110 +
		(hasInterconnectPill ? 116 : 0);
	const rightEstimate =
		(hasHeaderThreads ? 104 : 0) +
		(hasHeaderMentions ? 92 : 0) +
		(hasHeaderShares ? 104 : 0) +
		(hasHeaderSharedMusic ? 104 : 0) +
		(ENABLE_HEADER_MUSIC_NOTICES ? 104 : 0) +
		92;
	return chatHeaderWidth < leftEstimate + rightEstimate + 48;
});

const mobileOnlineLabel = $derived(
	room.totalChatterCount > 0
		? `${room.totalOnlineCount}/${room.totalChatterCount}`
		: `${room.totalOnlineCount}`,
);
const mobileOnlineAriaLabel = $derived(`${room.totalOnlineCount} 人在线`);
const mobileHeaderTarget = 44;
const mobileRoomBudget = $derived(
	chatHeaderWidth - mobileHeaderEndWidth - mobileHeaderTarget - 36,
);
const mobileRoomButtonWidth = $derived(mobileRoomContentWidth + 8);
const threadInMore = $derived(mobileHeaderEndWidth > 0 && hasHeaderThreads);
const sharesInMore = $derived(mobileHeaderEndWidth > 0 && hasHeaderShares);
const musicSharesInMore = $derived(
	mobileHeaderEndWidth > 0 && hasHeaderSharedMusic,
);
const mentionsInMore = $derived(
	mobileHeaderEndWidth > 0 &&
		hasHeaderMentions &&
		unreadMentionUids.length === 0,
);
const musicNoticesInMore = $derived(
	ENABLE_HEADER_MUSIC_NOTICES &&
		mobileHeaderEndWidth > 0 &&
		unreadMusicNoticeCount === 0 &&
		mobileRoomButtonWidth + mobileHeaderTarget > mobileRoomBudget,
);
const fitsMobileRoomAvatar = $derived(
	mobileHeaderEndWidth > 0 &&
		mobileRoomButtonWidth +
			(unreadMentionUids.length > 0 ? mobileHeaderTarget : 0) +
			44 <=
			mobileRoomBudget,
);

function getSharedRatioFromPointer(
	el: HTMLElement | null,
	clientX: number,
): number {
	if (!el) return 0;
	const rect = el.getBoundingClientRect();
	if (rect.width <= 0) return 0;
	return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}

function handleSharedMusicScrubDown(event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === "mouse") return;
	if (!activePrivateTrack || activePrivateDuration <= 0) return;
	event.stopPropagation();
	event.preventDefault();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicScrubberEl;
	sharedMusicSeeking = true;
	privateMusic.setScrubbing(true);
	try {
		targetEl?.setPointerCapture(event.pointerId);
	} catch {}
	const ratio = getSharedRatioFromPointer(targetEl, event.clientX);
	sharedMusicSeekPreviewSec = ratio * activePrivateDuration;
}

function handleSharedMusicScrubMove(event: PointerEvent) {
	if (!sharedMusicSeeking || activePrivateDuration <= 0) return;
	event.stopPropagation();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicScrubberEl;
	const ratio = getSharedRatioFromPointer(targetEl, event.clientX);
	sharedMusicSeekPreviewSec = ratio * activePrivateDuration;
}

function handleSharedMusicScrubUp(event: PointerEvent) {
	if (!sharedMusicSeeking) return;
	event.stopPropagation();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicScrubberEl;
	sharedMusicSeeking = false;
	sharedMusicSeekPreviewSec = null;
	privateMusic.setScrubbing(false);
	try {
		targetEl?.releasePointerCapture(event.pointerId);
	} catch {}
	const ratio = getSharedRatioFromPointer(targetEl, event.clientX);
	privateMusic.commitScrubRatio(ratio, true);
}

function handleSharedMusicScrubCancel(event: PointerEvent) {
	if (!sharedMusicSeeking) return;
	event.stopPropagation();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicScrubberEl;
	sharedMusicSeeking = false;
	sharedMusicSeekPreviewSec = null;
	privateMusic.setScrubbing(false);
	try {
		targetEl?.releasePointerCapture(event.pointerId);
	} catch {}
}

function handleSharedMusicScrubKeyDown(event: KeyboardEvent) {
	if (!activePrivateTrack || activePrivateDuration <= 0) return;
	let delta = 0;
	if (event.key === "ArrowRight") delta = 5;
	else if (event.key === "ArrowLeft") delta = -5;
	else return;
	event.preventDefault();
	event.stopPropagation();
	const next = Math.min(
		activePrivateDuration,
		Math.max(0, activePrivateCurrentSec + delta),
	);
	privateMusic.commitScrubRatio(next / activePrivateDuration, true);
}

function handleSharedMusicVolDown(event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === "mouse") return;
	event.stopPropagation();
	event.preventDefault();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicVolEl;
	sharedMusicDraggingVol = true;
	try {
		targetEl?.setPointerCapture(event.pointerId);
	} catch {}
	privateMusic.setVolume(getSharedRatioFromPointer(targetEl, event.clientX));
}

function handleSharedMusicVolMove(event: PointerEvent) {
	if (!sharedMusicDraggingVol) return;
	event.stopPropagation();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicVolEl;
	privateMusic.setVolume(getSharedRatioFromPointer(targetEl, event.clientX));
}

function handleSharedMusicVolUp(event: PointerEvent) {
	if (!sharedMusicDraggingVol) return;
	event.stopPropagation();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicVolEl;
	sharedMusicDraggingVol = false;
	try {
		targetEl?.releasePointerCapture(event.pointerId);
	} catch {}
	privateMusic.setVolume(getSharedRatioFromPointer(targetEl, event.clientX));
}

function handleSharedMusicVolCancel(event: PointerEvent) {
	if (!sharedMusicDraggingVol) return;
	event.stopPropagation();
	const targetEl =
		(event.currentTarget as HTMLElement | null) ?? sharedMusicVolEl;
	sharedMusicDraggingVol = false;
	try {
		targetEl?.releasePointerCapture(event.pointerId);
	} catch {}
}

function handleSharedMusicVolKeyDown(event: KeyboardEvent) {
	let delta = 0;
	if (event.key === "ArrowRight" || event.key === "ArrowUp") delta = 0.05;
	else if (event.key === "ArrowLeft" || event.key === "ArrowDown")
		delta = -0.05;
	else return;
	event.preventDefault();
	event.stopPropagation();
	privateMusic.setVolume(privateMusic.volume + delta);
}

function handleOpenNoticeUserProfile(
	name: string,
	userKey?: string,
	avatar?: string,
) {
	const cleanName = (name || "").trim();
	engine.openUserProfile({
		userKey: userKey || "",
		name: cleanName || "成员",
		avatar: avatar || undefined,
		authType: userKey
			? userKey.startsWith("waline:")
				? "waline"
				: "guest"
			: undefined,
	});
}

async function handleLocateActivePrivateTrack() {
	const uid = privateMusic.activeMsgUid;
	if (!uid) return;
	const found =
		room.messages.find((m) => m.msgUid === uid) ??
		room.recentShares.find((m) => m.msgUid === uid) ??
		null;
	if (found) {
		closeAllHeaderMenus();
		onLocateFeedMessage(found);
		return;
	}
	closeAllHeaderMenus();
	onJumpToMessage(uid);
}

export function closeAllHeaderMenus(): void {
	showMobileMoreMenu = false;
	showMentionHistory = false;
	showThreadListMenu = false;
	showShareHistory = false;
	showSharedMusicMenu = false;
	showMusicNoticeMenu = false;
}

export function resetForRoom(): void {
	closeAllHeaderMenus();
	shareFilterKind = "all";
	shareFailedThumbs = {};
	sharedMusicFailedCovers = {};
}

export function containsMenuTarget(target: Node | null): boolean {
	if (!target) return false;
	return Boolean(
		mobileMoreMenuWrapEl?.contains(target) ||
			mentionHistoryWrapEl?.contains(target) ||
			threadListWrapEl?.contains(target) ||
			shareHistoryWrapEl?.contains(target) ||
			sharedMusicWrapEl?.contains(target) ||
			(ENABLE_HEADER_MUSIC_NOTICES && musicNoticeWrapEl?.contains(target)),
	);
}

export function handleEscapeFromMoreMenu(target: EventTarget | null): void {
	if (target instanceof Node && mobileMoreMenuWrapEl?.contains(target)) {
		mobileMoreTrigger?.focus({ preventScroll: true });
	}
	closeAllHeaderMenus();
}

function toggleMobileMoreMenu() {
	const isCurrentTriggerOpen =
		showMobileMoreMenu ||
		(threadInMore && showThreadListMenu) ||
		(mentionsInMore && showMentionHistory) ||
		(sharesInMore && showShareHistory) ||
		(musicSharesInMore && showSharedMusicMenu) ||
		(ENABLE_HEADER_MUSIC_NOTICES && musicNoticesInMore && showMusicNoticeMenu);
	if (isCurrentTriggerOpen) {
		closeAllHeaderMenus();
	} else {
		closeAllHeaderMenus();
		showMobileMoreMenu = true;
	}
}

function toggleHeaderList(
	list: "threads" | "mentions" | "shares" | "sharedMusic" | "musicNotices",
	fromMore = false,
) {
	if (list === "threads") {
		const willOpen = !showThreadListMenu;
		closeAllHeaderMenus();
		showThreadListMenu = willOpen;
	} else if (list === "mentions") {
		const willOpen = !showMentionHistory;
		closeAllHeaderMenus();
		showMentionHistory = willOpen;
	} else if (list === "shares") {
		const willOpen = !showShareHistory;
		closeAllHeaderMenus();
		showShareHistory = willOpen;
	} else if (list === "sharedMusic") {
		const willOpen = !showSharedMusicMenu;
		closeAllHeaderMenus();
		showSharedMusicMenu = willOpen;
	} else if (list === "musicNotices") {
		if (!ENABLE_HEADER_MUSIC_NOTICES) return;
		const willOpen = !showMusicNoticeMenu;
		closeAllHeaderMenus();
		showMusicNoticeMenu = willOpen;
		if (willOpen) lastSeenMusicNoticeTs = Date.now();
	}
	if (fromMore) {
		mobileMoreTrigger?.focus({ preventScroll: true });
	}
}

function openMusicDrawer() {
	session.mobileDrawer = "music";
	engine.ensureMusicPanelLoaded();
}

function openLyricsDrawer() {
	session.mobileDrawer = "music";
	if (music.musicPanelRef) {
		music.musicPanelRef.openPlayerTab?.();
	} else {
		engine.pendingOpenPlayerTab = true;
		engine.ensureMusicPanelLoaded();
	}
}

onMount(() => {
	const panel = document.getElementById("nav-menu-panel");
	const restoreFocus = () => {
		if (!window.matchMedia("(width < 768px)").matches) return;
		if (
			document.activeElement === document.body ||
			panel?.contains(document.activeElement)
		) {
			document
				.getElementById("chat-site-navigation-trigger")
				?.focus({ preventScroll: true });
		}
	};
	panel?.addEventListener("floating-panel:close", restoreFocus);
	return () => panel?.removeEventListener("floating-panel:close", restoreFocus);
});
</script>

<svelte:window bind:innerWidth={viewportWidth} />

{#snippet headerThreadList(reference?: HTMLElement | null)}
  <div data-chat-floating use:positionChatFloating={{ placement: "bottom-end", gap: 8, reference }} class="chat-mention-history-menu" role="menu" aria-label="最近 7 天线程列表">
    <div class="chat-share-menu-head">
      <div class="flex items-center gap-1.5 min-w-0">
        <svg class="w-4 h-4 text-[var(--primary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M8 9h8" />
          <path d="M8 13h5" />
        </svg>
        <span class="font-semibold text-xs text-[var(--deep-text)] dark:text-white/90">最近 7 天线程</span>
      </div>
      <span class="chat-music-notice-pill tabular-nums">{mergedActiveThreads.length} 个</span>
    </div>
    <div class="my-1.5 mr-1 shrink-0 border-t border-[var(--chat-divider-color)]"></div>
    <div class="chat-history-menu-list custom-scrollbar">
      {#each mergedActiveThreads as item (item.rootUid)}
        {@const rootMsg = item.rootMessage}
        {@const latest = item.summary.latestReply}
        {@const rootDisplayName = stripSiteSuffix(rootMsg?.name) || "主题消息"}
        {@const latestDisplayName = latest ? (stripSiteSuffix(latest.name) || latest.name) : ""}
        <button
          type="button"
          role="menuitem"
          class="chat-share-card-row items-start!"
          onclick={() => {
            closeAllHeaderMenus();
            onOpenThreadByUid(item.rootUid, rootMsg);
          }}
        >
          <div class="flex items-start gap-2.5 min-w-0 flex-1">
            <ChatAvatar
              src={rootMsg?.avatar || latest?.avatar || ""}
              name={rootMsg ? rootDisplayName : latestDisplayName || "线程"}
              size="sm"
              class="mt-0.5 shrink-0"
            />
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold truncate text-xs text-[var(--deep-text)] dark:text-white/95">
                  {rootDisplayName}
                </span>
                <span class="chat-share-card-badge is-article shrink-0 tabular-nums">
                  {item.summary.count} 条回复
                </span>
              </div>
              <div class="text-[11px] text-[var(--chat-meta-color)] line-clamp-2 mt-0.5 leading-snug opacity-90">
                {rootMsg
                  ? formatChatReplyPreview(rootMsg.content, room.stickerMap, getChatAttachmentKind(rootMsg.attachments))
                  : latest
                    ? formatChatReplyPreview(latest.content, room.stickerMap, getChatReplyAttachmentKind(latest))
                    : "点击查看线程"}
              </div>
              {#if latest}
                <div class="text-[10.5px] text-[var(--chat-meta-color)] opacity-80 mt-1 flex items-center justify-between gap-2">
                  <span class="truncate">最新 {latestDisplayName}：{formatChatReplyPreview(latest.content, room.stickerMap, getChatReplyAttachmentKind(latest))}</span>
                  <span class="shrink-0 tabular-nums">{formatUnreadTime(latest.createdAt)}</span>
                </div>
              {/if}
            </div>
          </div>
        </button>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet headerMentionList(reference?: HTMLElement | null)}
  <div data-chat-floating use:positionChatFloating={{ placement: "bottom-end", gap: 8, reference }} class="chat-mention-history-menu" role="menu" aria-label="最近 7 天提及列表">
    <div class="chat-share-menu-head">
      <div class="flex items-center gap-1.5 min-w-0">
        <svg class="w-4 h-4 text-[var(--primary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M16 8v5a2 2 0 0 0 4 0v-1a8 8 0 1 0-3 6.25" />
        </svg>
        <span class="font-semibold text-xs text-[var(--deep-text)] dark:text-white/90">最近 7 天提及</span>
      </div>
      <span class="chat-music-notice-pill tabular-nums">{mentionsToMe.length} 条</span>
    </div>
    <div class="my-1.5 mr-1 shrink-0 border-t border-[var(--chat-divider-color)]"></div>
    <div class="chat-history-menu-list custom-scrollbar">
      {#each mentionsToMe.slice().reverse() as item (item.msgUid)}
        {@const isUnread = unreadMentionSet.has(item.msgUid)}
        {@const mentionDisplayName = stripSiteSuffix(item.name) || item.name}
        <button
          type="button"
          role="menuitem"
          class="chat-share-card-row items-start! {isUnread ? 'is-active' : ''}"
          onclick={() => {
            closeAllHeaderMenus();
            onLocateFeedMessage(item);
          }}
        >
          <div class="flex items-start gap-2.5 min-w-0 flex-1">
            <ChatAvatar src={item.avatar} name={mentionDisplayName} size="sm" class="mt-0.5 shrink-0" />
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 min-w-0">
                  {#if isUnread}
                    <span class="chat-share-card-badge is-article shrink-0">未读</span>
                  {/if}
                  <span class="font-semibold truncate text-xs text-[var(--deep-text)] dark:text-white/95">{mentionDisplayName}</span>
                </div>
                <span class="text-[10.5px] text-[var(--chat-meta-color)] tabular-nums shrink-0 opacity-80">{formatUnreadTime(item.createdAt)}</span>
              </div>
              <div class="text-[11px] text-[var(--chat-meta-color)] line-clamp-2 mt-0.5 leading-snug opacity-90">
                {formatChatReplyPreview(item.content, room.stickerMap, getChatAttachmentKind(item.attachments))}
              </div>
            </div>
          </div>
        </button>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet headerShareList(reference?: HTMLElement | null)}
  {@const filterTabs = [
    { id: "all" as const, label: "全部", count: shareKindCounts.all },
    { id: "article" as const, label: "文章", count: shareKindCounts.article },
    { id: "moment" as const, label: "动态", count: shareKindCounts.moment },
    { id: "friend" as const, label: "友链", count: shareKindCounts.friend },
    { id: "fcircle" as const, label: "朋友圈", count: shareKindCounts.fcircle },
  ].filter((tab) => tab.id === "all" || tab.count > 0)}
  <div
    data-chat-floating
    use:positionChatFloating={{ placement: "bottom-end", gap: 8, reference }}
    class="chat-share-history-menu"
    role="menu"
    aria-label="最近 7 天分享卡片"
  >
    <div class="chat-share-menu-head">
      <div class="flex items-center gap-1.5 min-w-0">
        <svg class="w-4 h-4 text-[var(--primary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="14" height="14" rx="2.5" />
          <path d="M7 20h11a2.5 2.5 0 0 0 2.5-2.5V7" />
        </svg>
        <span class="font-semibold text-xs text-[var(--deep-text)] dark:text-white/90">最近 7 天分享</span>
      </div>
      <span class="chat-music-notice-pill tabular-nums">{filteredShareEntries.length} 张</span>
    </div>

    {#if filterTabs.length > 2}
      <div class="chat-share-filter-row" role="tablist" aria-label="按类型筛选分享卡片">
        {#each filterTabs as tab (tab.id)}
          <button
            type="button"
            role="tab"
            aria-selected={effectiveShareFilter === tab.id}
            class="chat-share-filter-chip {effectiveShareFilter === tab.id ? 'is-active' : ''}"
            onclick={() => (shareFilterKind = tab.id)}
          >
            <span>{tab.label}</span>
            <span class="tabular-nums opacity-75">{tab.count}</span>
          </button>
        {/each}
      </div>
    {/if}

    <div class="my-1.5 mr-1 shrink-0 border-t border-[var(--chat-divider-color)]"></div>

    <div class="chat-history-menu-list custom-scrollbar">
      {#each filteredShareEntries as entry (entry.message.msgUid)}
        {@const meta = getShareCardPresentation(entry.share)}
        {@const thumbDisplayUrl = meta.thumbUrl ? resolveShareThumbUrl(meta.thumbUrl, "square-sm", getCachedShareThumbs()) : ""}
        {@const hasThumb = Boolean(thumbDisplayUrl && !shareFailedThumbs[meta.thumbUrl])}
        {@const sharerDisplayName = stripSiteSuffix(entry.message.name) || entry.message.name}
        <div class="chat-share-card-row group">
          <div class="chat-share-card-main">
            <div class="chat-share-card-thumb shrink-0">
              {#if hasThumb}
                <img
                  src={thumbDisplayUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  class="w-full h-full object-cover"
                  onerror={(event) => {
                    const el = event.currentTarget;
                    if (el.getAttribute("src") !== meta.thumbUrl && meta.thumbUrl) {
                      el.src = meta.thumbUrl;
                      return;
                    }
                    shareFailedThumbs = { ...shareFailedThumbs, [meta.thumbUrl]: true };
                  }}
                />
              {:else if entry.share.kind === "friend"}
                <svg class="w-5 h-5 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
              {:else if entry.share.kind === "fcircle"}
                <svg class="w-5 h-5 text-sky-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 11a9 9 0 0 1 9 9" />
                  <path d="M4 4a16 16 0 0 1 16 16" />
                  <circle cx="5" cy="19" r="1" />
                </svg>
              {:else if entry.share.kind === "moment"}
                <svg class="w-5 h-5 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                </svg>
              {:else}
                <svg class="w-5 h-5 text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
              {/if}
            </div>
            <div class="min-w-0 flex-1 text-left">
              <div class="flex items-center gap-1.5 min-w-0 leading-[1.35]">
                <span class="chat-share-card-badge {meta.kindClass} shrink-0">{meta.kindLabel}</span>
                {#if meta.externalHref}
                  <a
                    href={meta.externalHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="chat-share-card-stretched font-semibold text-xs text-[var(--deep-text)] dark:text-white/95 truncate"
                    aria-label={`打开${meta.kindLabel}：${meta.title}`}
                  >
                    {meta.title}
                  </a>
                {:else}
                  <button
                    type="button"
                    class="chat-share-card-stretched font-semibold text-xs text-[var(--deep-text)] dark:text-white/95 truncate border-none bg-transparent p-0 text-left"
                    aria-label={`定位到聊天：${meta.title}`}
                    onclick={() => {
                      closeAllHeaderMenus();
                      onLocateFeedMessage(entry.message);
                    }}
                  >
                    {meta.title}
                  </button>
                {/if}
              </div>
              {#if meta.subtitle}
                <div class="text-[11px] leading-[1.35] text-[var(--chat-meta-color)] truncate mt-0.5 opacity-90">
                  {meta.subtitle}
                </div>
              {/if}
              <div class="flex items-center justify-between gap-2 mt-1 text-[10px] leading-tight text-[var(--chat-meta-color)]">
                <div class="inline-flex items-center gap-0.5 min-w-0">
                  <ChatAvatar src={entry.message.avatar} name={sharerDisplayName} size="2xs" class="w-3! h-3! opacity-80" />
                  <button
                    type="button"
                    class="chat-share-card-sharer-btn inline-flex items-center min-w-0 px-1 py-0.5 rounded-md border-none bg-transparent hover:bg-[var(--btn-plain-bg-hover)] hover:text-[var(--primary)] opacity-80 hover:opacity-100 text-inherit cursor-pointer transition-colors"
                    aria-label={`查看 ${sharerDisplayName} 的个人资料`}
                    onclick={(e) => {
                      e.stopPropagation();
                      closeAllHeaderMenus();
                      handleOpenNoticeUserProfile(entry.message.name, entry.message.userKey, entry.message.avatar);
                    }}
                  >
                    <span class="truncate">{sharerDisplayName}</span>
                  </button>
                </div>
                <span class="shrink-0 tabular-nums opacity-75">{formatUnreadTime(entry.message.createdAt)}</span>
              </div>
            </div>
          </div>
          <div class="chat-share-card-actions shrink-0">
            <button
              type="button"
              class="chat-queue-icon-btn w-9! h-9! rounded-xl!"
              aria-label={`定位到聊天：${meta.title}`}
              onclick={(e) => {
                e.stopPropagation();
                closeAllHeaderMenus();
                onLocateFeedMessage(entry.message);
              }}
            >
              <svg class="w-4.5 h-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
            </button>
          </div>
        </div>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet headerSharedMusicList(reference?: HTMLElement | null)}
  {@const activeCoverKey = activePrivateTrack ? getPrivateTrackKey(activePrivateTrack) : ""}
  {@const hasActiveCover = Boolean(activePrivateTrack?.cover && !sharedMusicFailedCovers[activeCoverKey])}
  {@const activeSenderSource = privateMusic.activeMsgUid ? (room.messages.find((m) => m.msgUid === privateMusic.activeMsgUid) ?? room.recentShares.find((m) => m.msgUid === privateMusic.activeMsgUid) ?? null) : null}
  {@const activeSenderDisplayUserKey = privateMusic.activeSenderUserKey || activeSenderSource?.userKey || ""}
  {@const activeSenderDisplayName = stripSiteSuffix(privateMusic.activeSenderName || activeSenderSource?.name || "")}
  {@const activeSenderDisplayAvatar = privateMusic.activeSenderAvatar || activeSenderSource?.avatar || ""}
  <div
    data-chat-floating
    use:positionChatFloating={{ placement: "bottom-end", gap: 8, reference }}
    class="chat-shared-music-menu"
    role="dialog"
    aria-label="分享音乐与私有播放器"
  >
    <div class="chat-private-player-card">
      <div class="flex items-center justify-between gap-2 min-h-[30px] pb-2 border-b border-[var(--chat-divider-color)]">
        {#if activePrivateTrack}
          <div class="flex items-center gap-1 min-w-0 text-xs">
            {#if activeSenderDisplayName}
              <span class="text-[var(--chat-meta-color)] shrink-0">来自：</span>
              <ChatAvatar src={activeSenderDisplayAvatar} name={activeSenderDisplayName} size="2xs" />
              <button
                type="button"
                class="inline-flex items-center min-w-0 px-1.5 py-0.5 -ml-0.5 rounded-md border-none bg-transparent hover:bg-[var(--btn-plain-bg-hover)] font-bold text-[var(--deep-text)] dark:text-white/90 hover:text-[var(--primary)] cursor-pointer transition-colors"
                aria-label={`查看 ${activeSenderDisplayName} 的个人资料`}
                onclick={(e) => {
                  e.stopPropagation();
                  closeAllHeaderMenus();
                  handleOpenNoticeUserProfile(activeSenderDisplayName, activeSenderDisplayUserKey, activeSenderDisplayAvatar);
                }}
              >
                <span class="truncate">{activeSenderDisplayName}</span>
              </button>
            {:else}
              <span class="font-bold text-[var(--deep-text)] dark:text-white/90 truncate">私有播放</span>
            {/if}
          </div>
          <div class="flex items-center gap-1 shrink-0">
            {#if privateMusic.activeMsgUid}
              <button
                type="button"
                class="chat-queue-icon-btn w-6.5! h-6.5! rounded-lg!"
                aria-label={`定位到聊天：${activePrivateTrack.title}`}
                onclick={() => void handleLocateActivePrivateTrack()}
              >
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </button>
            {/if}
            {#if activePrivateExternalHref}
              <a
                href={activePrivateExternalHref}
                target="_blank"
                rel="noopener noreferrer"
                class="chat-queue-icon-btn w-6.5! h-6.5! rounded-lg! no-underline!"
                aria-label={`打开原曲链接：${activePrivateTrack.title}`}
                onclick={(e) => e.stopPropagation()}
              >
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            {/if}
          </div>
        {:else}
          <span class="text-xs font-bold text-[var(--deep-text)] dark:text-white/90 truncate">私有播放器</span>
        {/if}
      </div>

      <div class="flex items-center gap-3 pt-2.5 min-w-0">
        {#if activePrivateTrack}
          <div class="relative shrink-0 w-[52px] h-[52px] rounded-xl overflow-hidden border border-black/8 dark:border-white/10 bg-(--primary)/10 shadow-xs flex items-center justify-center select-none">
            {#if hasActiveCover}
              <img
                src={activePrivateTrack.cover}
                alt={activePrivateTrack.title}
                decoding="async"
                class="w-full h-full object-cover block"
                onerror={() => {
                  sharedMusicFailedCovers = { ...sharedMusicFailedCovers, [activeCoverKey]: true };
                }}
              />
            {:else}
              <svg class="w-6 h-6 block text-(--primary) opacity-60" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
              </svg>
            {/if}
          </div>
        {:else}
          <div class="w-[52px] h-[52px] rounded-xl border border-dashed border-[var(--chat-divider-color)] bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-center shrink-0 select-none">
            <svg class="w-5.5 h-5.5 text-[var(--primary)] opacity-60" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
            </svg>
          </div>
        {/if}

        <div class="min-w-0 flex-1 flex flex-col justify-center gap-1">
          {#if activePrivateTrack}
            {@const activeArtistText = (activePrivateTrack.artist || "").trim() || "未知歌手"}
            <SingleLineLyric
              text={activePrivateTopLine.text}
              isLyric={activePrivateTopLine.tone === "lyric"}
              timing={privateMusic.activeLyricTiming}
              ariaLive="polite"
              class="text-[12.5px] font-bold leading-snug transition-colors duration-200 {activePrivateTopLine.tone === 'error'
                ? 'text-amber-600 dark:text-amber-400'
                : activePrivateTopLine.tone === 'muted'
                  ? 'text-[var(--chat-meta-color)] font-medium'
                  : 'text-[var(--deep-text)] dark:text-white/92'}"
            />

            <div class="flex items-center min-w-0 text-[12px] leading-tight overflow-hidden">
              {#if showActivePrivateSongSubline}
                <span class="text-[12px] leading-tight font-bold text-[var(--deep-text)] dark:text-white/85 truncate shrink-0 max-w-[65%]" title={activePrivateTrack.title}>
                  {activePrivateTrack.title || "未命名歌曲"}
                </span>
                <span class="text-[12px] leading-tight text-[var(--chat-meta-color)] shrink-0 px-1 select-none" aria-hidden="true">-</span>
                <span class="text-[12px] leading-tight font-normal text-[var(--chat-meta-color)] truncate min-w-0 flex-1" title={activeArtistText}>
                  {activeArtistText}
                </span>
              {:else}
                <span class="text-[12px] leading-tight font-normal text-[var(--chat-meta-color)] truncate min-w-0 flex-1" title={activeArtistText}>
                  {activeArtistText}
                </span>
              {/if}
            </div>
          {:else}
            <div class="text-[13.5px] font-bold leading-snug truncate text-[var(--deep-text)] dark:text-white/90">暂无正在私有播放的音乐</div>
            <div class="text-[12px] leading-tight truncate text-[var(--chat-meta-color)]">点击下方曲目或聊天音乐卡片即可试听</div>
          {/if}
        </div>

        {#if activePrivateTrack}
          <button
            type="button"
            class="chat-music-play-btn w-10 h-10 rounded-xl inline-flex items-center justify-center border-none cursor-pointer transition-[background-color,color,transform] duration-150 active:scale-95 shrink-0 select-none {privateMusic.isPlaying
              ? 'bg-(--primary) text-white hover:brightness-110'
              : 'bg-(--btn-regular-bg) hover:bg-(--btn-regular-bg-hover) active:bg-(--btn-regular-bg-active) text-(--primary)'}"
            aria-label={privateMusic.isPlaying ? `暂停私有播放：${activePrivateTrack.title}` : `继续私有播放：${activePrivateTrack.title}`}
            onclick={(e) => {
              e.stopPropagation();
              void privateMusic.toggleActivePlay();
            }}
          >
            {#if privateMusic.isBufferingSlow && !privateMusic.isPlaying}
              <svg class="w-[17px] h-[17px] block animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.6" opacity="0.28" />
                <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
              </svg>
            {:else if privateMusic.isPlaying}
              <svg class="w-[17px] h-[17px] block" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="5.5" y="4.5" width="4.5" height="15" rx="1.6" />
                <rect x="14" y="4.5" width="4.5" height="15" rx="1.6" />
              </svg>
            {:else}
              <svg class="w-[17px] h-[17px] block" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8.5 5.45c0-1.08 1.19-1.74 2.11-1.17l9.28 5.79c.86.54.86 1.8 0 2.34l-9.28 5.79c-.92.57-2.11-.09-2.11-1.17V5.45z" />
              </svg>
            {/if}
          </button>
        {/if}
      </div>

      <div class="pt-3 pb-1">
        {#if activePrivateTrack}
          <div
            bind:this={sharedMusicScrubberEl}
            role="slider"
            tabindex="0"
            aria-label="私有试听播放进度"
            aria-valuemin={0}
            aria-valuemax={Math.round(activePrivateDuration || 0)}
            aria-valuenow={Math.round(activePrivateCurrentSec)}
            class="chat-slim-slider {sharedMusicSeeking ? 'chat-slim-slider--dragging' : ''}"
            style="--pct: {activePrivateProgressRatio};"
            onclick={(e) => e.stopPropagation()}
            onpointerdown={handleSharedMusicScrubDown}
            onpointermove={handleSharedMusicScrubMove}
            onpointerup={handleSharedMusicScrubUp}
            onpointercancel={handleSharedMusicScrubCancel}
            onkeydown={handleSharedMusicScrubKeyDown}
          >
            {#if privateMusic.isLoading && activePrivateProgressRatio === 0}
              <div class="w-full h-full rounded-full overflow-hidden pointer-events-none">
                <div class="chat-music-track-loading h-full w-1/3 bg-(--primary) rounded-full"></div>
              </div>
            {:else}
              <div class="chat-slim-slider-fill"></div>
            {/if}
            <div class="chat-slim-slider-thumb"></div>
          </div>
        {:else}
          <div class="chat-slim-slider opacity-50 pointer-events-none" style="--pct: 0;" aria-hidden="true">
            <div class="chat-slim-slider-fill"></div>
          </div>
        {/if}
      </div>

      <div class="flex items-center justify-between gap-2 text-[var(--chat-meta-color)] h-6 pt-0.5 select-none">
        <div class="text-[11px] font-medium flex items-center gap-1.5 min-w-0 truncate">
          <span class="font-mono tabular-nums inline-flex items-center gap-1 shrink-0">
            <span class={activePrivateTrack ? "text-[var(--deep-text)] dark:text-white/85" : "opacity-65"}>
              {formatPrivateMusicSec(activePrivateTrack ? activePrivateCurrentSec : 0)}
            </span>
            <span class="opacity-40" aria-hidden="true">/</span>
            <span class={activePrivateTrack ? "" : "opacity-65"}>
              {formatPrivateMusicSec(activePrivateTrack ? activePrivateDuration : 0)}
            </span>
          </span>
          {#if activePrivateTrack && activePrivatePlatformLabel}
            <span class="opacity-45 shrink-0" aria-hidden="true">·</span>
            <span class="truncate">{activePrivatePlatformLabel}</span>
          {/if}
        </div>

        <div class="flex items-center gap-1.5 shrink-0 h-full">
          <button
            type="button"
            class="hover:text-(--primary) transition-colors p-0.5 rounded-md flex items-center border-none bg-transparent text-inherit cursor-pointer"
            aria-label={privateMusic.isMuted || activePrivateVolumePct === 0 ? "取消静音" : "静音"}
            onclick={(e) => {
              e.stopPropagation();
              privateMusic.toggleMute();
            }}
          >
            {#if privateMusic.isMuted || activePrivateVolumePct === 0}
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z" />
              </svg>
            {:else}
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
              </svg>
            {/if}
          </button>
          <div class="w-16 flex items-center">
            <div
              bind:this={sharedMusicVolEl}
              role="slider"
              tabindex="0"
              aria-label="私有试听音量"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={activePrivateVolumePct}
              class="chat-slim-slider {sharedMusicDraggingVol ? 'chat-slim-slider--dragging' : ''}"
              style="--pct: {activePrivateVolumeRatio};"
              onclick={(e) => e.stopPropagation()}
              onpointerdown={handleSharedMusicVolDown}
              onpointermove={handleSharedMusicVolMove}
              onpointerup={handleSharedMusicVolUp}
              onpointercancel={handleSharedMusicVolCancel}
              onkeydown={handleSharedMusicVolKeyDown}
            >
              <div class="chat-slim-slider-fill"></div>
              <div class="chat-slim-slider-thumb"></div>
            </div>
          </div>
        </div>
      </div>
    </div>

    {#if recentMusicShareEntries.length > 0}
      <div class="shrink-0 flex items-center justify-between px-1.5 pt-2.5 pb-1.5 text-[11px] text-[var(--chat-meta-color)] font-medium">
        <span>最近 7 天分享曲目</span>
        <span class="tabular-nums">{recentMusicShareEntries.length} 首</span>
      </div>
      <div class="chat-shared-music-list custom-scrollbar">
        {#each recentMusicShareEntries as entry (entry.message.msgUid)}
          {@const coverKey = getPrivateTrackKey(entry.share)}
          {@const hasThumb = Boolean(entry.share.cover && !sharedMusicFailedCovers[coverKey])}
          {@const isRowMatched = privateMusic.isTrackMatching(entry.share, entry.message.msgUid)}
          {@const isRowPlaying = isRowMatched && privateMusic.isPlaying}
          {@const isRowLoading = isRowMatched && privateMusic.isBufferingSlow}
          {@const musicSharerDisplayName = stripSiteSuffix(entry.message.name) || entry.message.name}
          <div
            class="chat-share-card-row group cursor-pointer {isRowMatched ? 'is-active' : ''}"
            role="button"
            tabindex="0"
            aria-label={isRowPlaying ? `暂停 ${entry.share.title}` : `私有播放 ${entry.share.title}`}
            onclick={() => {
              void privateMusic.playOrToggle({
                data: entry.share,
                msgUid: entry.message.msgUid,
                senderName: entry.message.name,
                senderAvatar: entry.message.avatar,
                senderUserKey: entry.message.userKey,
                chatServerUrl: config.normalizedChatServer,
              });
            }}
            onkeydown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                void privateMusic.playOrToggle({
                  data: entry.share,
                  msgUid: entry.message.msgUid,
                  senderName: entry.message.name,
                  senderAvatar: entry.message.avatar,
                  senderUserKey: entry.message.userKey,
                  chatServerUrl: config.normalizedChatServer,
                });
              }
            }}
          >
            <div class="chat-share-card-main">
              <div class="chat-share-card-thumb chat-shared-music-thumb-btn shrink-0 relative">
                {#if hasThumb}
                  <img
                    src={entry.share.cover}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    class="w-full h-full object-cover"
                    onerror={() => {
                      sharedMusicFailedCovers = { ...sharedMusicFailedCovers, [coverKey]: true };
                    }}
                  />
                {:else}
                  <svg class="w-4 h-4 text-[var(--primary)] opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                {/if}
                <span class="chat-shared-music-thumb-overlay {isRowLoading && !isRowPlaying ? 'is-visible' : ''}" aria-hidden="true">
                  {#if isRowLoading && !isRowPlaying}
                    <svg class="w-4 h-4 block animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.32" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
                    </svg>
                  {:else if isRowPlaying}
                    <svg class="chat-cover-cue-icon w-4 h-4 block" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="5.5" y="4.5" width="4.5" height="15" rx="1.6" />
                      <rect x="14" y="4.5" width="4.5" height="15" rx="1.6" />
                    </svg>
                  {:else}
                    <svg class="chat-cover-cue-icon w-4 h-4 block" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8.2 5.45c0-1.08 1.19-1.74 2.11-1.17l9.28 5.79c.86.54.86 1.8 0 2.34l-9.28 5.79c-.92.57-2.11-.09-2.11-1.17V5.45z" />
                    </svg>
                  {/if}
                </span>
              </div>
              <div class="min-w-0 flex-1 text-left">
                <div class="flex items-center gap-1.5 min-w-0">
                  <div class="min-w-0 truncate text-xs leading-tight">
                    <span class="font-semibold {isRowMatched ? 'text-[var(--primary)]' : 'text-[var(--deep-text)] dark:text-white/95'}">
                      {entry.share.title || "未命名歌曲"}
                    </span>
                    <span class="text-[var(--chat-meta-color)] font-normal">
                      {" - "}{entry.share.artist || "未知歌手"}
                    </span>
                  </div>
                  {#if isRowMatched}
                    <span class="chat-shared-music-status-badge shrink-0">
                      {isRowPlaying ? "播放中" : "已暂停"}
                    </span>
                  {/if}
                </div>
                <div class="flex items-center justify-between gap-2 mt-1 text-[10.5px] text-[var(--chat-meta-color)] opacity-85">
                  <div class="inline-flex items-center gap-0.5 min-w-0">
                    <ChatAvatar src={entry.message.avatar} name={musicSharerDisplayName} size="2xs" class="w-3.5! h-3.5!" />
                    <button
                      type="button"
                      class="inline-flex items-center min-w-0 px-1 py-0.5 rounded-md border-none bg-transparent hover:bg-[var(--btn-plain-bg-hover)] hover:text-[var(--primary)] text-inherit cursor-pointer transition-colors"
                      aria-label={`查看 ${musicSharerDisplayName} 的个人资料`}
                      onclick={(e) => {
                        e.stopPropagation();
                        closeAllHeaderMenus();
                        handleOpenNoticeUserProfile(entry.message.name, entry.message.userKey, entry.message.avatar);
                      }}
                    >
                      <span class="truncate">{musicSharerDisplayName}</span>
                    </button>
                  </div>
                  <span class="shrink-0 tabular-nums">{formatUnreadTime(entry.message.createdAt)}</span>
                </div>
              </div>
            </div>
            <div class="chat-share-card-actions shrink-0">
              <button
                type="button"
                class="chat-queue-icon-btn w-9! h-9! rounded-xl!"
                aria-label={`定位到聊天：${entry.share.title}`}
                onclick={(e) => {
                  e.stopPropagation();
                  closeAllHeaderMenus();
                  onLocateFeedMessage(entry.message);
                }}
              >
                <svg class="w-4.5 h-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet headerMusicNoticeList(reference?: HTMLElement | null)}
  <div data-chat-floating use:positionChatFloating={{ placement: "bottom-end", gap: 8, reference }} class="chat-music-notice-menu" role="menu" aria-label="点歌记录列表">
    <div class="chat-music-notice-header shrink-0">
      <div class="flex items-center gap-1.5 min-w-0">
        <svg class="w-4 h-4 text-[var(--primary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <span class="font-semibold text-xs text-[var(--deep-text)] dark:text-white/90">房间点歌动态</span>
        <span class="chat-music-notice-pill">{sortedMusicNotices.length} 条</span>
      </div>
      <button
        type="button"
        class="chat-music-notice-action-btn"
        onclick={() => {
          closeAllHeaderMenus();
          openMusicDrawer();
        }}
      >
        <span>打开点歌台</span>
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    </div>

    <div class="my-1.5 shrink-0 border-t border-[var(--chat-divider-color)]"></div>

    {#if sortedMusicNotices.length === 0}
      <div class="chat-music-notice-empty">
        <div class="w-12 h-12 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center mb-2">
          <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        </div>
        <p class="text-xs font-semibold text-[var(--deep-text)] dark:text-white/90 m-0">暂无点歌动态</p>
        <p class="text-[11px] text-[var(--chat-meta-color)] mt-1 mb-2.5">点一首喜欢的歌，全房同步播放</p>
        <button
          type="button"
          class="px-3.5 py-1 text-xs rounded-full bg-[var(--primary)] text-white hover:opacity-90 transition-opacity border-none cursor-pointer font-medium"
          onclick={() => {
            closeAllHeaderMenus();
            openMusicDrawer();
          }}
        >点一首歌</button>
      </div>
    {:else}
      <div class="chat-music-notice-list custom-scrollbar flex flex-col gap-2">
        {#each sortedMusicNotices as item (item.msgUid)}
          {@const parsed = parseMusicNoticeContent(item.content)}
          {@const extraTrack = getSongExtraInfo(music.musicState, parsed.songTitle)}
          {@const actorAvatar = resolveMusicNoticeAvatar(item, parsed, session.currentUser, music.musicState, mergedMentionCandidates, room.messages)}
          {@const actorDisplayName = parsed.actorName || item.name || "成员"}
          {@const isReq = parsed.actionType === "request"}
          {@const isSkip = parsed.actionType === "skip" || parsed.actionType === "vote_skip"}
          {@const isErr = parsed.actionType === "error"}
          {@const isPlayingNow = Boolean(parsed.songTitle && music.musicState?.current?.track?.title === parsed.songTitle)}
          <div class="chat-music-notice-card group">
            <div class="flex items-center justify-between gap-1.5 mb-1.5">
              <div class="flex items-center gap-1 min-w-0">
                <ChatAvatar src={actorAvatar} name={actorDisplayName} size="xs" />
                <button
                  type="button"
                  class="font-semibold text-xs text-[var(--deep-text)] dark:text-white/90 hover:text-[var(--primary)] hover:bg-[var(--btn-plain-bg-hover)] rounded-md px-1.5 py-0.5 truncate bg-transparent border-none cursor-pointer text-left transition-colors"
                  aria-label={`查看 ${actorDisplayName} 的个人资料`}
                  onclick={() => handleOpenNoticeUserProfile(actorDisplayName, item.userKey, actorAvatar)}
                >
                  {actorDisplayName}
                </button>
                <span class="chat-notice-tag {isReq ? 'tag-request' : isSkip ? 'tag-skip' : isErr ? 'tag-error' : 'tag-system'}">
                  {parsed.actionLabel}
                </span>
              </div>
              <span class="text-[10px] text-[var(--chat-meta-color)] tabular-nums shrink-0 opacity-70">{formatShortTime(item.createdAt)}</span>
            </div>
            <div class="chat-music-notice-track-body">
              <div class="chat-music-notice-cover-wrap shrink-0">
                {#if extraTrack?.coverUrl}
                  <img src={extraTrack.coverUrl} alt={parsed.songTitle || "封面"} class="w-full h-full object-cover" loading="lazy" decoding="async" />
                {:else}
                  <div class="w-full h-full flex items-center justify-center bg-[var(--primary)]/10 text-[var(--primary)]">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M9 18V5l12-2v13" />
                      <circle cx="6" cy="18" r="3" />
                      <circle cx="18" cy="16" r="3" />
                    </svg>
                  </div>
                {/if}
                {#if isPlayingNow}
                  <div class="absolute inset-0 bg-black/45 flex items-center justify-center" aria-hidden="true">
                    <span class="chat-eq-bars chat-eq-bars--light">
                      <span class="chat-eq-bar"></span>
                      <span class="chat-eq-bar"></span>
                      <span class="chat-eq-bar"></span>
                    </span>
                  </div>
                {/if}
              </div>
              <div class="min-w-0 flex-1">
                <div class="font-bold text-[13px] leading-tight text-[var(--deep-text)] dark:text-white/95 truncate {isErr ? 'text-red-500/90' : ''}">
                  {parsed.songTitle ? `《${parsed.songTitle}》` : parsed.rawContent}
                </div>
                <div class="text-[11px] text-[var(--chat-meta-color)] truncate mt-1 flex items-center gap-1.5">
                  {#if extraTrack?.artist}
                    <span class="truncate">{extraTrack.artist}</span>
                  {:else if isPlayingNow}
                    <span class="text-[var(--chat-accent-text)] font-medium">正在播放中</span>
                  {:else if isReq}
                    <span>房间点歌</span>
                  {:else}
                    <span>系统切播</span>
                  {/if}
                </div>
              </div>
              <button
                type="button"
                class="chat-music-notice-play-btn shrink-0"
                title="在点歌台查看"
                onclick={() => {
                  closeAllHeaderMenus();
                  openMusicDrawer();
                }}
              >
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

<!-- 顶栏 -->
<div
  class="chat-panel-header chat-window-header"
  class:is-compact-pills={compactHeaderPills}
  bind:clientWidth={chatHeaderWidth}
>
  <div class="flex items-center gap-2 min-w-0 flex-1">
    <button
      type="button"
      class="chat-tool-btn chat-split-room-trigger relative shrink-0"
      aria-label={`${splitRoomOpen ? "收起" : "展开"}房间与成员${room.otherRoomsUnreadCount > 0 ? `，其他房间有 ${room.otherRoomsUnreadCount} 条未读消息` : ""}`}
      aria-controls={splitRoomPanelId}
      aria-expanded={splitRoomOpen}
      onclick={onToggleSplitRoom}
    >
      <svg class="w-[1.15rem] h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M9 4v16" />
      </svg>
      {#if room.otherRoomsUnreadCount > 0}
        <span class="chat-split-room-unread-dot" aria-hidden="true"></span>
      {/if}
    </button>

    {#snippet roomOnlineStatus()}
      <span class="chat-mobile-room-online chat-header-room-online">
        <span class="chat-online-dot" aria-hidden="true"></span>
        <span class="truncate">{mobileOnlineLabel}</span>
      </span>
    {/snippet}

    <button
      type="button"
      class="chat-mobile-header-room-btn chat-mobile-only"
      aria-label={`#${roomName}，${mobileOnlineAriaLabel}，打开房间与成员${room.otherRoomsUnreadCount > 0 ? `，其他房间有 ${room.otherRoomsUnreadCount} 条未读消息` : ""}`}
      onclick={() => (session.mobileDrawer = "room")}
    >
      <span class="chat-mobile-room-measure" aria-hidden="true">
        <span class="chat-mobile-room-measure-content" bind:offsetWidth={mobileRoomContentWidth}>
          <span class="chat-mobile-room-title">#{roomName}</span>
          {@render roomOnlineStatus()}
        </span>
      </span>
      {#if hasRoomAvatar && fitsMobileRoomAvatar}
        <img
          src={getDownscaledAvatarUrl(effectiveRoomAvatar) || effectiveRoomAvatar}
          alt=""
          class="size-[36px] shrink-0 rounded-lg object-cover"
          decoding="async"
          crossorigin={!getDownscaledAvatarUrl(effectiveRoomAvatar) && canCorsDownscaleAvatar(effectiveRoomAvatar) ? "anonymous" : undefined}
          onload={(event) => downscaleImgElementInPlace(event.currentTarget, effectiveRoomAvatar)}
          onerror={() => {
            failedRoomAvatars = { ...failedRoomAvatars, [effectiveRoomAvatar]: true };
          }}
        />
      {/if}
      <span class="chat-mobile-room-info">
        <span class="chat-mobile-room-heading">
          <span class="chat-mobile-room-title truncate">#{roomName}</span>
          <span class="chat-mobile-room-chevron" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
              <path d="m9 5 7 7-7 7" />
            </svg>
            {#if room.otherRoomsUnreadCount > 0}
              <span class="chat-mobile-room-unread-dot"></span>
            {/if}
          </span>
        </span>
        {@render roomOnlineStatus()}
      </span>
    </button>

    <button
      type="button"
      class="chat-header-room-trigger chat-desktop-only"
      aria-label={`查看 #${roomName} 房间信息，${mobileOnlineAriaLabel}`}
      onclick={() => (session.showRoomInfoModal = true)}
    >
      <span class="chat-header-room-avatar chat-header-room-avatar--inline">
        {#if hasRoomAvatar}
          <img
            src={getDownscaledAvatarUrl(effectiveRoomAvatar) || effectiveRoomAvatar}
            alt=""
            class="w-full h-full object-cover"
            decoding="async"
            crossorigin={!getDownscaledAvatarUrl(effectiveRoomAvatar) && canCorsDownscaleAvatar(effectiveRoomAvatar) ? "anonymous" : undefined}
            onload={(event) => downscaleImgElementInPlace(event.currentTarget, effectiveRoomAvatar)}
            onerror={() => {
              failedRoomAvatars = { ...failedRoomAvatars, [effectiveRoomAvatar]: true };
            }}
          />
        {:else}
          <span class="font-mono text-xs font-bold opacity-70">#</span>
        {/if}
      </span>
      <span class="chat-header-room-title-text font-bold text-base text-[var(--deep-text)] dark:text-white/90 min-w-0 truncate">
        #{roomName}
      </span>
      {@render roomOnlineStatus()}
    </button>

    {#if hasInterconnectPill}
      <ChatTooltip text="友站列表" position="bottom" disabled={!compactHeaderPills || session.showInterconnect}>
        <button
          type="button"
          data-chat-interconnect-trigger
          data-chat-interconnect-anchor
          class="chat-header-room-dropdown chat-header-interconnect-trigger chat-desktop-only"
          class:active={session.showInterconnect}
          aria-expanded={session.showInterconnect}
          aria-label="查看接入联邦的友站列表"
          onclick={() => (session.showInterconnect = !session.showInterconnect)}
        >
          <svg class="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
            <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
            <line x1="6" y1="1" x2="6" y2="4" />
            <line x1="10" y1="1" x2="10" y2="4" />
            <line x1="14" y1="1" x2="14" y2="4" />
          </svg>
          <span class="chat-header-pill-label font-semibold text-sm text-[var(--deep-text)] dark:text-white/90">友站列表</span>
          <span class="text-[11px] md:text-[10px] opacity-75 tabular-nums">{engine.effectiveInterconnectSites.length}</span>
        </button>
      </ChatTooltip>
    {/if}
  </div>

  <div class="chat-window-header-actions flex items-center gap-1.5 shrink-0">
    <div class="chat-desktop-only relative shrink-0">
      <ChatTooltip text="茶室数据统计" position="bottom" disabled={!compactHeaderPills}>
        <button
          type="button"
          class="chat-header-pill-btn chat-header-stats-btn"
          aria-label="打开茶室数据统计"
          onclick={() => session.openStatsView(false)}
        >
          <svg class="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 16l4-5 4 3 5-7 5 4" />
            <path d="M3 20h18" />
          </svg>
          <span class="chat-header-pill-label font-bold text-[var(--primary)]">数据统计</span>
        </button>
      </ChatTooltip>
    </div>

    {#if hasHeaderThreads}
      <div class="chat-desktop-only relative shrink-0" bind:this={threadListWrapEl}>
        <ChatTooltip text="最近 7 天线程" position="bottom" disabled={!compactHeaderPills || showThreadListMenu}>
          <button
            type="button"
            class="chat-header-pill-btn {showThreadListMenu ? 'active' : ''}"
            aria-expanded={showThreadListMenu}
            aria-label="查看最近 7 天线程回复"
            onclick={() => toggleHeaderList("threads")}
          >
            <svg class="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 9h8" />
              <path d="M8 13h5" />
            </svg>
            <span class="chat-header-pill-label font-bold text-[var(--primary)]">线程回复</span>
            <span class="text-[11px] md:text-[10px] opacity-75 tabular-nums">{mergedActiveThreads.length}</span>
          </button>
        </ChatTooltip>

        {#if showThreadListMenu && !threadInMore}
          {@render headerThreadList()}
        {/if}
      </div>
    {/if}

    <div class="chat-mobile-only relative shrink-0 flex items-center" bind:this={mobileMoreMenuWrapEl}>
      {#if privateMusic.isPlaying}
        <button
          type="button"
          class="chat-mobile-header-action relative"
          class:is-active={showSharedMusicMenu}
          aria-label={activePrivateTrack ? `打开私有播放器（正在播放：${activePrivateTrack.title}）` : "打开私有播放器"}
          aria-expanded={showSharedMusicMenu}
          data-floating-panel-no-expanded
          bind:this={mobilePrivateMusicTrigger}
          onclick={() => toggleHeaderList("sharedMusic", true)}
        >
          <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M7.175 19.825Q6 18.65 6 17t1.175-2.825T10 13q.575 0 1.063.138t.937.412V4q0-.425.288-.712T13 3h4q.425 0 .713.288T18 4v2q0 .425-.288.713T17 7h-3v10q0 1.65-1.175 2.825T10 21t-2.825-1.175" />
          </svg>
        </button>
      {/if}

      <button
        type="button"
        data-chat-interconnect-anchor
        id="chat-site-controls-trigger"
        class="chat-mobile-header-action relative"
        class:is-active={session.showInterconnect}
        aria-label="更多聊天室选项"
        aria-expanded={showMobileMoreMenu || (threadInMore && showThreadListMenu) || (mentionsInMore && showMentionHistory) || (sharesInMore && showShareHistory) || (musicSharesInMore && showSharedMusicMenu) || (ENABLE_HEADER_MUSIC_NOTICES && musicNoticesInMore && showMusicNoticeMenu)}
        data-floating-panel-no-expanded
        bind:this={mobileMoreTrigger}
        onclick={toggleMobileMoreMenu}
      >
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="1.25" fill="currentColor" />
          <circle cx="19" cy="12" r="1.25" fill="currentColor" />
          <circle cx="5" cy="12" r="1.25" fill="currentColor" />
        </svg>
      </button>

      {#if showMobileMoreMenu}
        <div data-chat-floating use:positionChatFloating={{ placement: "bottom-end", gap: 8 }} class="chat-mobile-more-menu" role="menu" aria-label="聊天室更多选项">
          {#if threadInMore}
            <button type="button" role="menuitem" class="chat-mobile-more-item" onclick={() => toggleHeaderList("threads", true)}>
              <span class="flex items-center gap-2.5">
                <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  <path d="M8 9h8" />
                  <path d="M8 13h5" />
                </svg>
                <span>线程回复</span>
              </span>
              <span class="chat-mobile-more-count">{mergedActiveThreads.length}</span>
            </button>
          {/if}
          {#if mentionsInMore}
            <button type="button" role="menuitem" class="chat-mobile-more-item" onclick={() => toggleHeaderList("mentions", true)}>
              <span class="flex items-center gap-2.5">
                <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M16 8v5a2 2 0 0 0 4 0v-1a8 8 0 1 0-3 6.25" />
                </svg>
                <span>被提及</span>
              </span>
              <span class="chat-mobile-more-count">{mentionsToMe.length}</span>
            </button>
          {/if}
          {#if sharesInMore}
            <button type="button" role="menuitem" class="chat-mobile-more-item" onclick={() => toggleHeaderList("shares", true)}>
              <span class="flex items-center gap-2.5">
                <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="14" height="14" rx="2.5" />
                  <path d="M7 20h11a2.5 2.5 0 0 0 2.5-2.5V7" />
                </svg>
                <span>分享卡片</span>
              </span>
              <span class="chat-mobile-more-count">{recentNonMusicShareEntries.length}</span>
            </button>
          {/if}
          {#if musicSharesInMore}
            <button type="button" role="menuitem" class="chat-mobile-more-item" onclick={() => toggleHeaderList("sharedMusic", true)}>
              <span class="flex items-center gap-2.5">
                <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
                <span>分享音乐</span>
                {#if privateMusic.isPlaying}
                  <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--skin-accent)]/15 text-[var(--skin-accent)]">播放中</span>
                {/if}
              </span>
              <span class="chat-mobile-more-count">{recentMusicShareEntries.length}</span>
            </button>
          {/if}
          {#if ENABLE_HEADER_MUSIC_NOTICES && musicNoticesInMore}
            <button type="button" role="menuitem" class="chat-mobile-more-item" onclick={() => toggleHeaderList("musicNotices", true)}>
              <span class="flex items-center gap-2.5">
                <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
                <span>点歌记录</span>
              </span>
              <span class="chat-mobile-more-count">{sortedMusicNotices.length}</span>
            </button>
          {/if}
          {#if threadInMore || mentionsInMore || sharesInMore || musicSharesInMore || (ENABLE_HEADER_MUSIC_NOTICES && musicNoticesInMore)}
            <div class="mx-2 my-0.5 border-t border-[var(--skin-line)]"></div>
          {/if}

          <button
            type="button"
            role="menuitem"
            class="chat-mobile-more-item"
            onclick={() => {
              closeAllHeaderMenus();
              session.showRoomInfoModal = true;
            }}
          >
            <span class="flex items-center gap-2.5">
              <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
              <span>房间基本信息</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            class="chat-mobile-more-item"
            onclick={() => {
              closeAllHeaderMenus();
              session.openStatsView(false);
            }}
          >
            <span class="flex items-center gap-2.5">
              <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 16l4-5 4 3 5-7 5 4" />
                <path d="M3 20h18" />
              </svg>
              <span>茶室数据统计</span>
            </span>
          </button>

          {#if isInterconnectRoom}
            <button
              type="button"
              role="menuitem"
              data-chat-interconnect-trigger
              class="chat-mobile-more-item"
              onclick={() => {
                closeAllHeaderMenus();
                session.showInterconnect = !session.showInterconnect;
              }}
            >
              <span class="flex items-center gap-2.5">
                <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
                  <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
                  <line x1="6" y1="1" x2="6" y2="4" />
                  <line x1="10" y1="1" x2="10" y2="4" />
                  <line x1="14" y1="1" x2="14" y2="4" />
                </svg>
                <span>友站列表</span>
              </span>
              <svg class="w-4 h-4 text-[var(--chat-meta-color)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          {/if}

          <button
            type="button"
            role="menuitem"
            class="chat-mobile-more-item"
            onclick={() => {
              closeAllHeaderMenus();
              setTimeout(() => openSitePanel("display-settings-switch", "display-setting", "chat-site-controls-trigger"), 0);
            }}
          >
            <span class="flex items-center gap-2.5">
              <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
              </svg>
              <span>网站外观设置</span>
            </span>
            <svg class="w-4 h-4 text-[var(--chat-meta-color)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
          </button>

          <button
            type="button"
            role="menuitem"
            class="chat-mobile-more-item"
            onclick={() => {
              closeAllHeaderMenus();
              setTimeout(() => openSitePanel("scheme-switch", "theme-mode-panel", "chat-site-controls-trigger"), 0);
            }}
          >
            <span class="flex items-center gap-2.5">
              <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
              <span>切换明暗模式</span>
            </span>
            <svg class="w-4 h-4 text-[var(--chat-meta-color)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
        </div>
      {:else if threadInMore && showThreadListMenu}
        {@render headerThreadList(mobileMoreTrigger)}
      {:else if mentionsInMore && showMentionHistory}
        {@render headerMentionList(mobileMoreTrigger)}
      {:else if sharesInMore && showShareHistory}
        {@render headerShareList(mobileMoreTrigger)}
      {:else if (musicSharesInMore || (mobileHeaderEndWidth > 0 && (privateMusic.isPlaying || Boolean(activePrivateTrack)))) && showSharedMusicMenu}
        {@render headerSharedMusicList(mobileMoreTrigger)}
      {:else if ENABLE_HEADER_MUSIC_NOTICES && musicNoticesInMore && showMusicNoticeMenu}
        {@render headerMusicNoticeList(mobileMoreTrigger)}
      {/if}
    </div>

    {#if hasHeaderMentions}
      <div class="relative shrink-0" class:chat-mobile-header-collapsed={mentionsInMore} bind:this={mentionHistoryWrapEl}>
        <ChatTooltip text="最近 7 天提及" position="bottom" disabled={!compactHeaderPills || (viewportWidth > 0 && viewportWidth < 768) || showMentionHistory}>
          <button
            type="button"
            class="chat-header-pill-btn chat-mobile-header-action {showMentionHistory ? 'active' : ''} {unreadMentionUids.length > 0 ? 'has-unread' : ''}"
            aria-expanded={showMentionHistory}
            aria-label={unreadMentionUids.length > 0 ? `查看最近 7 天提及，${unreadMentionUids.length} 条未读` : "查看最近 7 天提及"}
            class:chat-mobile-header-collapsed={mentionsInMore}
            onclick={() => toggleHeaderList("mentions")}
          >
            <svg class="w-3.5 h-3.5 shrink-0 md:text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M16 8v5a2 2 0 0 0 4 0v-1a8 8 0 1 0-3 6.25" /></svg>
            <span class="chat-header-pill-label chat-mention-label font-bold text-[var(--primary)]">被提及</span>
            {#if unreadMentionUids.length > 0}
              <span class="chat-mention-unread-badge">{unreadMentionUids.length}</span>
            {:else}
              <span class="chat-mention-count text-[11px] md:text-[10px] opacity-75 tabular-nums">{mentionsToMe.length}</span>
            {/if}
          </button>
        </ChatTooltip>
        {#if showMentionHistory && !mentionsInMore}
          {@render headerMentionList()}
        {/if}
      </div>
    {/if}

    {#if hasHeaderShares}
      <div class="chat-desktop-only relative shrink-0" bind:this={shareHistoryWrapEl}>
        <ChatTooltip text="最近 7 天分享卡片" position="bottom" disabled={!compactHeaderPills || showShareHistory}>
          <button
            type="button"
            class="chat-header-pill-btn {showShareHistory ? 'active' : ''}"
            aria-expanded={showShareHistory}
            aria-label={`查看最近 7 天分享卡片，共 ${recentNonMusicShareEntries.length} 张`}
            onclick={() => toggleHeaderList("shares")}
          >
            <svg class="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="14" height="14" rx="2.5" />
              <path d="M7 20h11a2.5 2.5 0 0 0 2.5-2.5V7" />
            </svg>
            <span class="chat-header-pill-label font-bold text-[var(--primary)]">分享卡片</span>
            <span class="text-[11px] md:text-[10px] opacity-75 tabular-nums">{recentNonMusicShareEntries.length}</span>
          </button>
        </ChatTooltip>
        {#if showShareHistory && !sharesInMore}
          {@render headerShareList()}
        {/if}
      </div>
    {/if}

    {#if hasHeaderSharedMusic}
      <div class="relative shrink-0" class:chat-mobile-header-collapsed={musicSharesInMore} bind:this={sharedMusicWrapEl}>
        <ChatTooltip text="分享音乐" position="bottom" disabled={!compactHeaderPills || (viewportWidth > 0 && viewportWidth < 768) || showSharedMusicMenu}>
          <button
            type="button"
            class="chat-header-pill-btn chat-mobile-header-action {showSharedMusicMenu ? 'active' : ''} {privateMusic.isPlaying ? 'has-unread' : ''}"
            class:chat-mobile-header-collapsed={musicSharesInMore}
            aria-expanded={showSharedMusicMenu}
            aria-label={privateMusic.isPlaying && activePrivateTrack ? `查看分享音乐与正在播放的 ${activePrivateTrack.title}` : `查看最近 7 天分享音乐，共 ${recentMusicShareEntries.length} 首`}
            onclick={() => toggleHeaderList("sharedMusic")}
          >
            <span class="inline-flex items-center justify-center w-5.5 h-5.5 md:w-3.5 md:h-3.5 shrink-0">
              {#if activePrivatePillCoverUrl}
                <img
                  src={activePrivatePillCoverUrl}
                  alt=""
                  decoding="async"
                  class="chat-private-pill-cover {privateMusic.isPlaying ? 'is-playing' : ''} hidden md:block w-3.5 h-3.5 rounded-full object-cover box-border border border-[var(--chat-divider-color)]"
                  onerror={() => {
                    if (!activePrivateTrack) return;
                    const k = getPrivateTrackKey(activePrivateTrack);
                    sharedMusicFailedCovers = { ...sharedMusicFailedCovers, [k]: true };
                  }}
                />
                <svg class="md:hidden w-5 h-5 shrink-0 block" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M7.175 19.825Q6 18.65 6 17t1.175-2.825T10 13q.575 0 1.063.138t.937.412V4q0-.425.288-.712T13 3h4q.425 0 .713.288T18 4v2q0 .425-.288.713T17 7h-3v10q0 1.65-1.175 2.825T10 21t-2.825-1.175" />
                </svg>
              {:else}
                <svg class="w-5 h-5 md:w-3.5 md:h-3.5 shrink-0 md:text-[var(--primary)] block" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M7.175 19.825Q6 18.65 6 17t1.175-2.825T10 13q.575 0 1.063.138t.937.412V4q0-.425.288-.712T13 3h4q.425 0 .713.288T18 4v2q0 .425-.288.713T17 7h-3v10q0 1.65-1.175 2.825T10 21t-2.825-1.175" />
                </svg>
              {/if}
            </span>
            <span class="chat-header-pill-label chat-mention-label font-bold text-[var(--primary)]">分享音乐</span>
            {#if recentMusicShareEntries.length > 0}
              <span class="chat-mention-count text-[11px] md:text-[10px] opacity-75 tabular-nums">{recentMusicShareEntries.length}</span>
            {/if}
          </button>
        </ChatTooltip>
        {#if showSharedMusicMenu && !musicSharesInMore && !(mobileHeaderEndWidth > 0 && (privateMusic.isPlaying || Boolean(activePrivateTrack)))}
          {@render headerSharedMusicList()}
        {/if}
      </div>
    {/if}

    {#if ENABLE_HEADER_MUSIC_NOTICES}
      <div class="relative shrink-0" class:chat-mobile-header-collapsed={musicNoticesInMore} bind:this={musicNoticeWrapEl}>
        <ChatTooltip text="点歌记录" position="bottom" disabled={!compactHeaderPills || (viewportWidth > 0 && viewportWidth < 768) || showMusicNoticeMenu}>
          <button
            type="button"
            class="chat-header-pill-btn chat-mobile-header-action chat-music-notice-btn {unreadMusicNoticeCount > 0 ? 'has-unread' : ''} {showMusicNoticeMenu ? 'active' : ''}"
            aria-expanded={showMusicNoticeMenu}
            aria-label={unreadMusicNoticeCount > 0 ? `查看点歌记录，${unreadMusicNoticeCount} 条新动态` : "查看点歌记录"}
            class:chat-mobile-header-collapsed={musicNoticesInMore}
            onclick={() => toggleHeaderList("musicNotices")}
          >
            <svg class="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
            <span class="chat-header-pill-label chat-mention-label font-medium text-[var(--deep-text)] dark:text-white/90">点歌记录</span>
            {#if unreadMusicNoticeCount > 0}
              <span class="chat-mention-unread-badge">{unreadMusicNoticeCount}</span>
            {:else if sortedMusicNotices.length > 0}
              <span class="chat-mention-count text-[11px] md:text-[10px] opacity-75 tabular-nums text-[var(--chat-meta-color)]">{sortedMusicNotices.length}</span>
            {/if}
          </button>
        </ChatTooltip>
        {#if showMusicNoticeMenu && !musicNoticesInMore}
          {@render headerMusicNoticeList()}
        {/if}
      </div>
    {/if}

    <div class="chat-mobile-only flex items-center" bind:offsetWidth={mobileHeaderEndWidth}>
      <button
        type="button"
        id="chat-site-navigation-trigger"
        name="Nav Menu"
        class="chat-mobile-site-menu btn-plain scale-animation rounded-lg w-11 h-11 active:scale-90 lg:hidden!"
        aria-label="打开网站导航"
        aria-controls="nav-menu-panel"
        aria-expanded="false"
        onclick={() => openSitePanel("nav-menu-switch", "nav-menu-panel", "chat-site-navigation-trigger")}
      >
        <svg width="1em" height="1em" class="text-[1.25rem]" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M4 18q-.425 0-.712-.288T3 17t.288-.712T4 16h16q.425 0 .713.288T21 17t-.288.713T20 18zm0-5q-.425 0-.712-.288T3 12t.288-.712T4 11h16q.425 0 .713.288T21 12t-.288.713T20 13zm0-5q-.425 0-.712-.288T3 7t.288-.712T4 6h16q.425 0 .713.288T21 7t-.288.713T20 8z" />
        </svg>
      </button>
    </div>
  </div>
</div>

<!-- 移动端当前播放横条 -->
<div class="chat-mobile-only chat-mobile-player-layer">
  <MiniPlayerBar
    currentPlay={music.musicState?.current ?? null}
    isListening={music.mobilePlaybackStatus.isListening}
    audioStatus={music.mobilePlaybackStatus.audioStatus}
    elapsedSec={music.mobilePlaybackStatus.elapsedSec}
    durationSec={music.mobilePlaybackStatus.durationSec}
    canDirectSkip={music.mobilePlaybackStatus.canDirectSkip}
    isSoloCoolingDown={music.mobilePlaybackStatus.isSoloCoolingDown}
    soloCooldownRemainSec={music.mobilePlaybackStatus.soloCooldownRemainSec}
    hasVotedSkip={music.mobilePlaybackStatus.hasVotedSkip}
    voteCount={music.musicState?.voteCount ?? 0}
    voteThreshold={music.musicState?.voteThreshold ?? 2}
    isSkippingTrack={music.isSkippingTrack}
    currentLyric={music.mobilePlaybackStatus.currentLyric}
    currentLyricTiming={music.mobilePlaybackStatus.currentLyricTiming}
    variant="mobile"
    onOpenLyrics={() => (music.musicState?.current ? openLyricsDrawer() : openMusicDrawer())}
    onToggleListen={() => music.musicPanelRef?.toggleListenControl?.()}
    onSkipTrack={() => engine.skipTrack()}
    onVoteSkip={() => engine.voteSkip()}
  />
</div>
