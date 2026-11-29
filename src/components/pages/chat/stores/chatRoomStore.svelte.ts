import type { ChatRoomMeta } from "@/types/chatConfig";
import { isMusicNoticeMessage } from "../chatAppearance";
import { parseLxShareCard } from "../chatShareProtocol";
import {
	type ChatActiveThreadItem,
	type ChatMentionCandidate,
	type ChatMessageRecord,
	type ChatOnlineMember,
	type ChatReadReceipt,
	type ChatRoomMetaInfo,
	type ChatSessionUser,
	type ChatSpectatorRecord,
	RECENT_CHAT_WINDOW_MS,
	RECENT_MUSIC_SHARE_WINDOW_MS,
} from "../chatTypes";
import { isMentionedForUser } from "../services/format";
import { isExternalMatrixIdentity } from "../services/identity";
import {
	buildStickerLookup,
	type StickerItem,
	type StickerPack,
} from "../stickerLoader";

const LAST_SEEN_PREFIX = "lengxi_chat_last_seen:";
const LAST_ROOM_STORAGE_KEY = "lengxi_chat_last_room";
const MAX_CACHED_MSGS_PER_ROOM = 120;

export interface HistoryBuffer {
	batches: ChatMessageRecord[][];
	oldest?: ChatMessageRecord;
	hasMore: boolean;
	targetUid?: string;
	sinceCreatedAt?: number;
}

export function uniqueObservers(list: ChatOnlineMember[]): ChatOnlineMember[] {
	return [
		...new Map(list.map((observer) => [observer.userKey, observer])).values(),
	];
}

export function mergeRoomMessages(
	serverMessages: ChatMessageRecord[],
	cachedMessages: ChatMessageRecord[],
	hasMoreHistory: boolean,
): ChatMessageRecord[] {
	if (!hasMoreHistory || cachedMessages.length === 0) return serverMessages;
	const oldestServerMessage = serverMessages[0];
	if (
		!cachedMessages.some(
			(message) => message.msgUid === oldestServerMessage?.msgUid,
		)
	) {
		return serverMessages;
	}
	const seen = new Set(serverMessages.map((message) => message.msgUid));
	const oldest = serverMessages[0]?.createdAt ?? Number.MAX_SAFE_INTEGER;
	const older = cachedMessages.filter(
		(message) => !seen.has(message.msgUid) && message.createdAt < oldest,
	);
	if (older.length === 0) return serverMessages;
	return [...older, ...serverMessages].sort(
		(a, b) => a.createdAt - b.createdAt,
	);
}

export function mergePrivateRecallMessages(
	publicMessages: ChatMessageRecord[],
	privateRecallMessages: ChatMessageRecord[] = [],
): ChatMessageRecord[] {
	if (privateRecallMessages.length === 0) return publicMessages;
	const merged = [...publicMessages];
	for (const original of privateRecallMessages) {
		if (!original?.msgUid) continue;
		const existingIndex = merged.findIndex(
			(message) => message.msgUid === original.msgUid,
		);
		if (existingIndex >= 0) {
			const existing = merged[existingIndex];
			merged[existingIndex] = {
				...original,
				...existing,
				attachments: original.attachments ?? existing.attachments,
				recallArchiveIncomplete: original.recallArchiveIncomplete,
				recalledAt: original.recalledAt ?? existing.recalledAt,
				recalledByName: original.recalledByName ?? existing.recalledByName,
				isRedacted: true,
			};
			continue;
		}
		const noticeIndex = merged.findIndex(
			(message) => message.recalledMsgUid === original.msgUid,
		);
		if (noticeIndex >= 0) {
			merged.splice(noticeIndex, 0, { ...original, isRedacted: true });
		} else {
			merged.push({ ...original, isRedacted: true });
		}
	}
	return merged.sort(
		(a, b) =>
			a.createdAt - b.createdAt ||
			Number(Boolean(b.isRedacted)) - Number(Boolean(a.isRedacted)),
	);
}

export function applyMessageRemovalOrRecall(
	list: ChatMessageRecord[],
	msgUid: string,
	preserveAsRedacted: boolean,
	notice?: ChatMessageRecord,
): ChatMessageRecord[] {
	const hasNoticeAlready = Boolean(
		notice && list.some((item) => item.msgUid === notice.msgUid),
	);
	const next: ChatMessageRecord[] = [];
	for (const m of list) {
		if (m.msgUid === msgUid) {
			if (preserveAsRedacted) {
				next.push(m.isRedacted ? m : { ...m, isRedacted: true });
			}
			if (notice && !hasNoticeAlready) {
				next.push(notice);
			}
			continue;
		}
		if (m.replyTo?.msgUid === msgUid) {
			next.push({
				...m,
				replyTo: {
					...m.replyTo,
					userKey: m.replyTo.userKey || "",
					content: "",
					attachmentKind: null,
					hasImage: false,
					isRecalled: true,
				},
			});
			continue;
		}
		next.push(m);
	}
	return next;
}

function getShareWindowMs(item: ChatMessageRecord): number {
	const share = parseLxShareCard(item.content);
	return share?.kind === "music"
		? RECENT_MUSIC_SHARE_WINDOW_MS
		: RECENT_CHAT_WINDOW_MS;
}

function upsertRecentRecord(
	list: ChatMessageRecord[],
	msg: ChatMessageRecord,
	limit: number,
	getWindowMs?: (item: ChatMessageRecord) => number,
): ChatMessageRecord[] {
	const now = Date.now();
	const withinWindow = (item: ChatMessageRecord) => {
		const win = getWindowMs ? getWindowMs(item) : RECENT_CHAT_WINDOW_MS;
		return (item.createdAt || 0) >= now - win;
	};
	const next = list.filter((m) => m.msgUid !== msg.msgUid && withinWindow(m));
	if (withinWindow(msg) && !msg.recalledMsgUid) {
		next.unshift(msg);
	}
	return next
		.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
		.slice(0, limit);
}

export class ChatRoomStore {
	rooms: ChatRoomMeta[] = $state([
		{ id: "chat", name: "闲聊", subtitle: "随便聊聊日常与折腾" },
	]);
	currentRoom: string = $state("chat");
	isRoomReady: boolean = $state(false);
	roomInitSeq: number = $state(0);

	// Messages & history
	messages: ChatMessageRecord[] = $state([]);
	hasMoreHistory: boolean = $state(false);
	oldestHistoryId: number = $state(0);
	isLoadingHistory: boolean = $state(false);
	readonly roomMessageCache: Map<string, ChatMessageRecord[]> = new Map();
	privateRecallSessionUserKey = "";

	// Unread & read receipts
	sessionUnreadSince: number = $state(0);
	serverUnreadCount: number = $state(0);
	serverUnreadUserCount: number = $state(0);
	roomUnreadUids: Record<string, string[]> = $state({});
	readReceipts: Record<string, ChatReadReceipt[]> = $state({});

	// Room metadata & feeds
	pinnedUids: string[] = $state([]);
	pinnedDetails: ChatMessageRecord[] = $state([]);
	roomTopic: string = $state("");
	roomAvatars: Record<string, string> = $state({});
	matrixRoomNames: Record<string, string> = $state({
		interconnect: "互联聊天室",
		chat: "闲聊",
	});
	roomMetaByRoom: Record<string, ChatRoomMetaInfo> = $state({});
	activeThreads: ChatActiveThreadItem[] = $state([]);
	recentMentions: ChatMessageRecord[] = $state([]);
	recentShares: ChatMessageRecord[] = $state([]);
	typingUsers: string[] = $state([]);

	// Presence & members
	onlineMembers: ChatOnlineMember[] = $state([]);
	roomOnlineMembers: ChatOnlineMember[] = $state([]);
	observers: ChatOnlineMember[] = $state([]);
	spectatorHistory: ChatSpectatorRecord[] = $state([]);
	roomMentionMembers: ChatMentionCandidate[] = $state([]);
	globalMemberDirectory: ChatMentionCandidate[] = $state([]);
	totalOnlineCount: number = $state(0);
	totalChatterCount: number = $state(0);

	// Stickers
	stickerPacks: StickerPack[] = $state([]);

	private typingUserTimers: Map<string, ReturnType<typeof setTimeout>> =
		new Map();
	private historyLoadTimeoutTimer: number | null = null;
	pendingHistoryLoad: {
		promise: Promise<boolean>;
		resolve: (loaded: boolean) => void;
		buffer?: HistoryBuffer;
	} | null = null;

	private _activeMeta: ChatRoomMeta = $derived(
		this.rooms.find((r) => r.id === this.currentRoom) ??
			this.rooms[0] ?? {
				id: "chat",
				name: "闲聊",
				subtitle: "随便聊聊日常与折腾",
			},
	);

	private _externalOnlineCount: number = $derived.by(() => {
		let count = 0;
		for (const m of this.roomOnlineMembers) {
			if (isExternalMatrixIdentity(m)) count += 1;
		}
		return count;
	});

	private _stickerMap: Map<string, StickerItem> = $derived(
		buildStickerLookup(this.stickerPacks),
	);

	private _baseFilteredMessages: ChatMessageRecord[] = $derived(
		this.messages.filter((msg) => !isMusicNoticeMessage(msg)),
	);

	private _roomUnreadCounts: Record<string, number> = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const [rId, uids] of Object.entries(this.roomUnreadUids)) {
			if (uids && uids.length > 0) {
				counts[rId] = uids.length;
			}
		}
		return counts;
	});

	private _otherRoomsUnreadCount: number = $derived.by(() => {
		let total = 0;
		for (const [rId, cnt] of Object.entries(this._roomUnreadCounts)) {
			if (rId !== this.currentRoom) total += cnt || 0;
		}
		return total;
	});

	private _mentionMembers: ChatMentionCandidate[] = $derived.by(() => {
		const onlineKeys = new Set<string>();
		for (const member of this.onlineMembers) {
			onlineKeys.add(member.userKey);
		}
		const merged = new Map<string, ChatMentionCandidate>();
		for (const member of this.globalMemberDirectory) {
			merged.set(member.userKey, {
				...member,
				online: onlineKeys.has(member.userKey),
			});
		}
		for (const member of this.roomMentionMembers) {
			const previous = merged.get(member.userKey);
			merged.set(member.userKey, {
				...previous,
				...member,
				avatar: member.avatar || previous?.avatar || "",
				bio: member.bio || previous?.bio,
				status: member.status || previous?.status,
				customBadges: member.customBadges || previous?.customBadges,
				lastSeenAt: Math.max(member.lastSeenAt || 0, previous?.lastSeenAt || 0),
				online: onlineKeys.has(member.userKey),
			});
		}
		return Array.from(merged.values()).sort((a, b) => {
			if (a.online !== b.online) return a.online ? -1 : 1;
			if (a.online && b.online) {
				if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
				return a.name.localeCompare(b.name, "zh-CN");
			}
			const aTime = a.lastSeenAt || 0;
			const bTime = b.lastSeenAt || 0;
			if (aTime !== bTime) {
				return bTime - aTime;
			}
			if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
			return a.name.localeCompare(b.name, "zh-CN");
		});
	});

	constructor(initialRooms?: ChatRoomMeta[]) {
		if (initialRooms && initialRooms.length > 0) {
			this.rooms = initialRooms;
			this.currentRoom = initialRooms[0].id || "chat";
		}
	}

	get activeMeta(): ChatRoomMeta {
		return this._activeMeta;
	}

	get externalOnlineCount(): number {
		return this._externalOnlineCount;
	}

	get stickerMap(): Map<string, StickerItem> {
		return this._stickerMap;
	}

	get baseFilteredMessages(): ChatMessageRecord[] {
		return this._baseFilteredMessages;
	}

	get roomUnreadCounts(): Record<string, number> {
		return this._roomUnreadCounts;
	}

	get otherRoomsUnreadCount(): number {
		return this._otherRoomsUnreadCount;
	}

	get mentionMembers(): ChatMentionCandidate[] {
		return this._mentionMembers;
	}

	cacheRoomMessages(roomKey: string, list: ChatMessageRecord[]): void {
		this.roomMessageCache.set(
			roomKey,
			list.length > MAX_CACHED_MSGS_PER_ROOM
				? list.slice(-MAX_CACHED_MSGS_PER_ROOM)
				: list,
		);
	}

	clearPrivateRecallMessages(): void {
		this.messages = this.messages.filter((message) => !message.isRedacted);
		for (const [roomKey, cached] of this.roomMessageCache) {
			this.roomMessageCache.set(
				roomKey,
				cached.filter((message) => !message.isRedacted),
			);
		}
		this.privateRecallSessionUserKey = "";
	}

	startHistoryLoad(buffer?: HistoryBuffer): Promise<boolean> {
		let resolveHistory!: (loaded: boolean) => void;
		const promise = new Promise<boolean>((resolve) => {
			resolveHistory = resolve;
		});
		this.pendingHistoryLoad = { promise, resolve: resolveHistory, buffer };
		this.isLoadingHistory = true;
		this.historyLoadTimeoutTimer = window.setTimeout(
			() => this.finishHistoryLoad(false),
			10000,
		);
		return promise;
	}

	finishHistoryLoad(loaded = false): void {
		if (this.historyLoadTimeoutTimer !== null) {
			window.clearTimeout(this.historyLoadTimeoutTimer);
			this.historyLoadTimeoutTimer = null;
		}
		if (!this.pendingHistoryLoad?.buffer) this.isLoadingHistory = false;
		this.pendingHistoryLoad?.resolve(loaded);
		this.pendingHistoryLoad = null;
	}

	prependHistory(batch: ChatMessageRecord[]): void {
		const existingIds = new Set(this.messages.map((message) => message.msgUid));
		const prepended = batch.filter((message) => {
			if (existingIds.has(message.msgUid)) return false;
			existingIds.add(message.msgUid);
			return true;
		});
		if (prepended.length > 0) {
			this.messages = [...prepended, ...this.messages].sort(
				(a, b) => a.createdAt - b.createdAt,
			);
		}
	}

	syncRecentFeedsForMessage(
		msg: ChatMessageRecord,
		currentUser: ChatSessionUser | null,
	): void {
		if (msg.recalledMsgUid || msg.kind !== "user") {
			this.recentMentions = this.recentMentions.filter(
				(m) => m.msgUid !== msg.msgUid,
			);
			this.recentShares = this.recentShares.filter(
				(m) => m.msgUid !== msg.msgUid,
			);
			return;
		}
		if (isMentionedForUser(msg, currentUser)) {
			this.recentMentions = upsertRecentRecord(this.recentMentions, msg, 100);
		} else {
			this.recentMentions = this.recentMentions.filter(
				(m) => m.msgUid !== msg.msgUid,
			);
		}
		if (parseLxShareCard(msg.content)) {
			this.recentShares = upsertRecentRecord(
				this.recentShares,
				msg,
				120,
				getShareWindowMs,
			);
		} else {
			this.recentShares = this.recentShares.filter(
				(m) => m.msgUid !== msg.msgUid,
			);
		}
	}

	removeRecentFeedsByUid(msgUid: string): void {
		if (this.recentMentions.some((m) => m.msgUid === msgUid)) {
			this.recentMentions = this.recentMentions.filter(
				(m) => m.msgUid !== msgUid,
			);
		}
		if (this.recentShares.some((m) => m.msgUid === msgUid)) {
			this.recentShares = this.recentShares.filter((m) => m.msgUid !== msgUid);
		}
	}

	private setTypingUsersIfChanged(next: string[]): void {
		const prev = this.typingUsers;
		if (
			prev.length === next.length &&
			prev.every((name, idx) => name === next[idx])
		) {
			return;
		}
		this.typingUsers = next;
	}

	clearAllTypingTimers(): void {
		for (const timer of this.typingUserTimers.values()) {
			clearTimeout(timer);
		}
		this.typingUserTimers.clear();
		if (this.typingUsers.length > 0) {
			this.typingUsers = [];
		}
	}

	applyTypingPacket(
		packet: { users?: string[]; userName?: string; typing?: boolean },
		myName?: string,
	): void {
		const cleanMyName = myName?.trim();
		if (Array.isArray(packet.users)) {
			const seen = new Set<string>();
			const next: string[] = [];
			for (const raw of packet.users) {
				const trimmed = raw?.trim();
				if (
					trimmed &&
					(!cleanMyName || trimmed !== cleanMyName) &&
					!seen.has(trimmed)
				) {
					seen.add(trimmed);
					next.push(trimmed);
				}
			}
			for (const localName of this.typingUserTimers.keys()) {
				if (!seen.has(localName)) {
					seen.add(localName);
					next.push(localName);
				}
			}
			this.setTypingUsersIfChanged(next);
		} else if (packet.userName) {
			const targetName = packet.userName.trim();
			if (!targetName || (cleanMyName && targetName === cleanMyName)) {
				return;
			}
			const existingTimer = this.typingUserTimers.get(targetName);
			if (packet.typing) {
				if (existingTimer) clearTimeout(existingTimer);
				if (!this.typingUsers.includes(targetName)) {
					this.typingUsers = [...this.typingUsers, targetName];
				}
				const timer = setTimeout(() => {
					this.typingUserTimers.delete(targetName);
					if (this.typingUsers.includes(targetName)) {
						this.typingUsers = this.typingUsers.filter((u) => u !== targetName);
					}
				}, 6000);
				this.typingUserTimers.set(targetName, timer);
			} else {
				if (existingTimer) {
					clearTimeout(existingTimer);
					this.typingUserTimers.delete(targetName);
				}
				if (this.typingUsers.includes(targetName)) {
					this.typingUsers = this.typingUsers.filter((u) => u !== targetName);
				}
			}
		}
	}

	readUserLastSeen(roomId: string, userKey: string): number {
		if (typeof localStorage === "undefined") return 0;
		try {
			const specific = Number(
				localStorage.getItem(
					`${LAST_SEEN_PREFIX}${roomId}:${userKey || "guest"}`,
				) || 0,
			);
			return Number.isFinite(specific) && specific > 0 ? specific : 0;
		} catch {
			return 0;
		}
	}

	persistUserLastSeen(roomId: string, userKey: string, ts: number): void {
		if (
			typeof localStorage === "undefined" ||
			!Number.isFinite(ts) ||
			ts <= 0
		) {
			return;
		}
		try {
			const key = `${LAST_SEEN_PREFIX}${roomId}:${userKey || "guest"}`;
			const prev = Number(localStorage.getItem(key) || 0);
			if (ts > prev) {
				localStorage.setItem(key, String(ts));
			}
		} catch {
			// Ignore
		}
	}

	applyUnreadInitState(
		roomId: string,
		userKey: string,
		roomMessages: ChatMessageRecord[],
		lastReadAt = 0,
		unreadCount = 0,
		unreadUserCount = 0,
		hasMore = false,
	): void {
		const localSeen = this.readUserLastSeen(roomId, userKey);
		const baseline = Math.max(lastReadAt, localSeen);
		const visibleUnreadInBatch = roomMessages.some(
			(m) => m.createdAt > baseline && !isMusicNoticeMessage(m),
		);
		const oldestLoadedTs = roomMessages[0]?.createdAt ?? 0;
		const hasOlderUnloadedUnread =
			baseline > 0 &&
			hasMore &&
			oldestLoadedTs > 0 &&
			baseline < oldestLoadedTs &&
			unreadUserCount > 0;
		const hasNewSinceBaseline =
			baseline > 0 && (visibleUnreadInBatch || hasOlderUnloadedUnread);
		this.sessionUnreadSince = hasNewSinceBaseline ? baseline : 0;
		this.serverUnreadCount = unreadCount;
		this.serverUnreadUserCount = unreadUserCount;
		if (!hasNewSinceBaseline && lastReadAt > 0 && lastReadAt > localSeen) {
			this.persistUserLastSeen(roomId, userKey, lastReadAt);
		}
	}

	readStoredRoom(): string {
		if (typeof localStorage === "undefined") return "";
		try {
			return localStorage.getItem(LAST_ROOM_STORAGE_KEY)?.trim() || "";
		} catch {
			return "";
		}
	}

	persistStoredRoom(roomId: string): void {
		if (typeof localStorage === "undefined" || !roomId) return;
		try {
			localStorage.setItem(LAST_ROOM_STORAGE_KEY, roomId);
		} catch {
			// Ignore
		}
	}

	syncRoomUrl(roomId: string): void {
		if (typeof window === "undefined" || !roomId) return;
		try {
			const url = new URL(window.location.href);
			if (url.searchParams.get("room") === roomId) return;
			url.searchParams.set("room", roomId);
			window.history.replaceState(
				null,
				"",
				`${url.pathname}${url.search}${url.hash}`,
			);
		} catch {
			// Ignore
		}
	}

	dispose(): void {
		this.finishHistoryLoad();
		this.clearAllTypingTimers();
	}
}
