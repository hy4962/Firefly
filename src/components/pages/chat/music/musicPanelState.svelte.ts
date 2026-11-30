import { getContext, setContext, tick, untrack } from "svelte";
import { privateMusic } from "../chatPrivateMusic.svelte";
import type {
	CurrentPlayback,
	MusicHistoryEntry,
	PlaylistDetail,
	PlaylistSummary,
	PlaylistTrackItem,
	QueueEntry,
	RoomRotation,
	RotationQueueItem,
} from "../chatTypes";
import type { ChatMusicTrack } from "../musicTypes";
import {
	type AmbiguousResolveCandidate,
	DEFAULT_PLAYLISTOUT_API_URL,
	deleteSavedPlaylist,
	fetchFavoriteTrackStatus,
	fetchPlaylistByUrlFromPlaylistOut,
	fetchPlaylistDetail,
	fetchRoomPlaylists,
	fetchUserFavoriteKeys,
	formatPlatformLabel,
	type PlaylistAuth,
	refreshSavedPlaylist,
	resolvePlaylistFromPlaylistOut,
	saveImportedPlaylist,
	saveRoomRotation,
	toEnqueueableTrack,
	toggleFavoriteTrack,
	type UserPlaylistCandidate,
	updatePlaylistFlags,
} from "../playlistClient";
import { type AudioStatus, RoomAudioPlayer } from "../roomAudioPlayer";
import { readStoredGuestToken } from "../services/auth";
import { fetchMusicHistory } from "../services/musicApi";
import type { ChatContextValue } from "../stores/chatContext.svelte";
import type { SingleLineLyricTiming } from "../stores/chatMusicStore.svelte";
import {
	dedupeTracksById,
	getTrackTitleArtistKey,
	type HistoryRequesterOption,
	type HistorySortMode,
	type LyricLine,
	type MusicTab,
	normalizeMatchTitle,
	normalizeRotationPlaylistIds,
	type PlayerPaneMode,
	parseLrc,
	playlistAuthKey,
	resolveMusicThumbUrl,
	SEARCH_PROVIDERS,
	type SearchProvider,
	type SearchProviderOption,
} from "./musicHelpers";

export interface TrackContextMenuState {
	track: ChatMusicTrack;
	x: number;
	y: number;
	rawX: number;
	rawY: number;
}

const PLAYLIST_CACHE_TTL_MS = 30 * 1000;
const SEARCH_CACHE_TTL_MS = 30 * 1000;
const MAX_PLAYLIST_DETAIL_CACHE = 20;

export class MusicPanelController {
	readonly chat: ChatContextValue;

	// Tabs & layout
	activeTab: MusicTab = $state("player");
	playerPaneMode: PlayerPaneMode = $state("split");
	queueTab: "request" | "rotation" = $state("request");
	hasUserManuallySwitchedQueueTab: boolean = $state(false);
	lyricsScrolling: boolean = $state(false);
	isCompactPlaylistHeader: boolean = $state(false);
	playlistRowHeight: number = $state(56);
	readonly desktopPlaylistRowHeight = 56;

	// Audio player & playback
	readonly shouldInitialListen: boolean;
	isListening: boolean = $state(false);
	listenIntent: boolean = $state(false);
	hasJoinedAudio: boolean = $state(false);
	player: RoomAudioPlayer | undefined = $state(undefined);
	audioStatus: AudioStatus = $state("idle");
	roomElapsed: number = $state(0);
	localDuration: number = $state(0);
	coverLoadFailed: boolean = $state(false);
	soloCooldownRemainSec: number = $state(0);

	// Lyrics
	lyrics: LyricLine[] = $state([]);
	lyricsStatus: "idle" | "loading" | "ready" | "empty" = $state("idle");
	activeLyricIndex: number = $state(-1);
	lyricsContainer: HTMLDivElement | null = $state(null);
	lastUserScrollAt = 0;
	programmaticLyricScrollUntil = 0;

	// Search
	searchQuery: string = $state("");
	submittedSearchQuery: string = $state("");
	searchResults: ChatMusicTrack[] = $state([]);
	searchProvider: SearchProvider = $state("qq");
	searchResultProvider: SearchProvider = $state("qq");
	searchPage: number = $state(1);
	hasMoreSearchResults: boolean = $state(false);
	isSearching: boolean = $state(false);
	isLoadingMore: boolean = $state(false);
	searchFallbackNotice: string = $state("");
	searchError: string = $state("");

	// Playlists
	featuredPlaylists: PlaylistSummary[] = $state([]);
	myPlaylists: PlaylistSummary[] = $state([]);
	membersPlaylists: PlaylistSummary[] = $state([]);
	isLoadingPlaylists: boolean = $state(false);
	playlistsError: string = $state("");
	selectedPlaylist: PlaylistDetail | null = $state(null);
	isLoadingPlaylistDetail: boolean = $state(false);
	playlistTrackFilter: string = $state("");
	debouncedPlaylistFilter: string = $state("");
	importInput: string = $state("");
	isImportingPlaylist: boolean = $state(false);
	importStatusText: string = $state("");
	importError: string = $state("");
	pendingUserImport: {
		platform: string;
		nickname: string;
		playlists: UserPlaylistCandidate[];
	} | null = $state(null);
	pendingAmbiguousImport: {
		query: string;
		candidates: AmbiguousResolveCandidate[];
	} | null = $state(null);
	isRefreshingPlaylistId: string = $state("");
	isUpdatingFlagsId: string = $state("");
	confirmDeletePlaylistId: string = $state("");
	isDeletingPlaylistId: string = $state("");
	collectiveFilterUserKey: string = $state("");
	showCollectiveUserDropdown: boolean = $state(false);
	showPlaylistMoreMenu: boolean = $state(false);
	openFavoritersKey: string = $state("");

	// Rotation settings modal
	rotation: RoomRotation | null = $state(null);
	rotationExpanded: boolean = $state(false);
	rotationMode: RoomRotation["mode"] = $state("off");
	rotationPlaylistIds: string[] = $state([]);
	rotationSaving: boolean = $state(false);
	rotationError: string = $state("");
	rotationLoadError: string = $state("");
	rotationLoading: boolean = $state(false);
	rotationChoices: PlaylistSummary[] = $state([]);
	rotationPlaylistSearch: string = $state("");
	rotationDialogRoom = "";
	rotationDialogServer = "";

	// Queue & enqueuing
	enqueuingTrackIds: Set<string> = $state(new Set());
	switchingQueueUid: string | null = $state(null);
	isShufflingRotation: boolean = $state(false);

	// Favorites
	userFavoritedTrackIds: Set<string> = $state(new Set());
	userFavoritedTitleArtists: Set<string> = $state(new Set());
	favoriteTogglingTrackIds: Set<string> = $state(new Set());
	favSparkleTrackIds: Set<string> = $state(new Set());
	isCurrentFavorited: boolean = $state(false);
	currentFavCount: number = $state(0);
	isFavToggling: boolean = $state(false);
	isFavAnimating: boolean = $state(false);

	// Sharing & Context Menu
	sharingIds: string[] = $state([]);
	trackContextMenu: TrackContextMenuState | null = $state(null);
	trackContextMenuScrollTargets: Set<EventTarget> | null = null;

	// History
	historySort: HistorySortMode = $state("recent");
	historyFilterType: "all" | "request" | "rotation" = $state("all");
	pagedAllHistory: MusicHistoryEntry[] = $state([]);
	allHistoryTotal: number = $state(0);
	allHistoryHasMore: boolean = $state(false);
	isAllHistoryLoading: boolean = $state(false);
	isAllHistoryLoadingMore: boolean = $state(false);
	pagedRequestHistory: MusicHistoryEntry[] = $state([]);
	requestHistoryTotal: number = $state(0);
	requestHistoryHasMore: boolean = $state(false);
	isRequestHistoryLoading: boolean = $state(false);
	isRequestHistoryLoadingMore: boolean = $state(false);
	pagedRotationHistory: MusicHistoryEntry[] = $state([]);
	rotationHistoryTotal: number = $state(0);
	rotationHistoryHasMore: boolean = $state(false);
	isRotationHistoryLoading: boolean = $state(false);
	isRotationHistoryLoadingMore: boolean = $state(false);
	selectedRequesterKey: string = $state("");
	showRequesterFilter: boolean = $state(false);

	// Private internals
	private lyricRequest: AbortController | undefined;
	private lyricsScrollHideTimer: number | null = null;
	private switchingQueueTimer: number | null = null;
	private shufflingRotationTimer: number | null = null;
	private confirmDeleteTimer: number | null = null;
	private playlistFilterTimer: number | null = null;
	private playlistHoverTimer: number | null = null;
	private searchAbortController: AbortController | null = null;
	private trackLongPressTimer: ReturnType<typeof setTimeout> | null = null;
	private trackLongPressStart = { x: 0, y: 0 };
	private lyricFetchSeq = 0;
	private historyReqSeq = 0;
	private rotationRequestSeq = 0;
	private playlistDetailRequestSeq = 0;
	private lastPlayUid = "";
	private lastHandledPlayUid: string | undefined = undefined;
	private pendingAutoUnmuteTrackId = "";
	private pendingAutoUnmuteAt = 0;
	private lastLoadedPlaylistKey = "";
	private lastLoadedPlaylistAt = 0;
	private lastPlaylistSummarySigs = new Map<string, string>();
	private lastRoomPlaylistSnapshot = "";
	private displayedPlaylistAuthKey = "";
	private lastExternalPlaylistSeq = 0;
	private lastFallbackSearchSeq = 0;
	private readonly lyricsCache = new Map<string, LyricLine[]>();
	private lastLyricsUrl = "";
	private readonly playlistDetailCache = new Map<
		string,
		{ detail: PlaylistDetail; fetchedAt: number }
	>();
	private readonly pendingPlaylistDetails = new Map<
		string,
		Promise<PlaylistDetail>
	>();
	private readonly pendingPlaylistProgress = new Map<
		string,
		{
			listeners: Set<(detail: PlaylistDetail) => void>;
			latest?: PlaylistDetail;
		}
	>();
	private readonly searchResultCache = new Map<
		string,
		{
			tracks: ChatMusicTrack[];
			hasMore: boolean;
			provider: SearchProvider;
			fetchedAt: number;
		}
	>();

	constructor(chat: ChatContextValue) {
		this.chat = chat;
		this.shouldInitialListen = untrack(() =>
			Boolean(chat.music.isListeningIntent),
		);
		this.isListening = this.shouldInitialListen;
		this.listenIntent = this.shouldInitialListen;
	}

	// ─── Derived Getters ─────────────────────────────────────────────────────

	get chatServerUrl(): string {
		return this.chat.config.normalizedChatServer;
	}

	get playlistOutApiUrl(): string {
		return this.chat.config.playlistOutApiUrl || DEFAULT_PLAYLISTOUT_API_URL;
	}

	get roomId(): string {
		return this.chat.room.currentRoom;
	}

	get currentPlay(): CurrentPlayback | null {
		return this.chat.music.musicState?.current ?? null;
	}

	get queue(): QueueEntry[] {
		return this.chat.music.musicState?.queue ?? [];
	}

	get rotationQueue(): RotationQueueItem[] {
		return this.chat.music.musicState?.rotationQueue ?? [];
	}

	get rotationDeckTotal(): number {
		return (
			this.chat.music.musicState?.rotationDeckTotal ?? this.rotationQueue.length
		);
	}

	get rotationPoolTotal(): number {
		return this.chat.music.musicState?.rotationPoolTotal ?? 0;
	}

	get rotationEmptyMessage(): string {
		return this.rotationPoolTotal > 0 && this.rotationDeckTotal === 0
			? "本轮已无待播歌曲，下一轮开始时重新洗牌"
			: "当前未开启歌单轮播或轮播池为空";
	}

	get volume(): number {
		return privateMusic.volume;
	}

	get listenAction(): string {
		if (this.audioStatus === "error") return "重试收听";
		if (this.audioStatus === "blocked") return "点击恢复收听";
		return this.isListening ? "正在收听（点击停止）" : "开始收听";
	}

	get playerPaneModeLabel(): string {
		if (this.playerPaneMode === "split") return "并列显示";
		if (this.playerPaneMode === "lyrics") return "纯歌词";
		return "播放列表";
	}

	get effectiveDuration(): number {
		if (this.currentPlay && this.currentPlay.durationSec > 0) {
			return this.currentPlay.durationSec;
		}
		return this.localDuration;
	}

	get progressRatio(): number {
		return this.effectiveDuration > 0
			? Math.min(1, Math.max(0, this.roomElapsed / this.effectiveDuration))
			: 0;
	}

	get isAdmin(): boolean {
		return Boolean(this.chat.session.currentUser?.isAdmin);
	}

	get isOwnRequest(): boolean {
		const user = this.chat.session.currentUser;
		return Boolean(
			user &&
				this.currentPlay &&
				!this.currentPlay.isFallback &&
				this.currentPlay.requesterKey === user.userKey,
		);
	}

	get canDirectSkip(): boolean {
		const user = this.chat.session.currentUser;
		return (
			Boolean(this.currentPlay) &&
			(Boolean(this.currentPlay?.isFallback) ||
				(Boolean(user) &&
					(this.isAdmin ||
						this.isOwnRequest ||
						this.chat.music.musicAudience.listeningCount <= 2)))
		);
	}

	get hasVotedSkip(): boolean {
		const user = this.chat.session.currentUser;
		return Boolean(user && this.currentPlay?.skipVotes.includes(user.userKey));
	}

	get personalPlaylistAuth(): PlaylistAuth | undefined {
		const auth = this.chat.session.currentAuth;
		const user = this.chat.session.currentUser;
		return auth && user?.authType === auth.kind ? auth : undefined;
	}

	get isWalineLoggedIn(): boolean {
		const user = this.chat.session.currentUser;
		return Boolean(
			user && user.authType === "waline" && this.chat.session.walineToken,
		);
	}

	get isRandomizing(): boolean {
		return Boolean(this.chat.music.pendingRandomRequestId);
	}

	get currentProviderOption(): SearchProviderOption {
		return (
			SEARCH_PROVIDERS.find((p) => p.id === this.searchProvider) ||
			SEARCH_PROVIDERS[0]
		);
	}

	get displayedBrowseTracks(): ChatMusicTrack[] {
		return dedupeTracksById(
			this.submittedSearchQuery
				? this.searchResults
				: this.chat.config.musicTracks,
		);
	}

	get currentLyricText(): string {
		const currentPlay = this.currentPlay;
		if (!currentPlay) return "";
		if (currentPlay.phase === "transitioning") return "♪ 正在切换下一曲... ♪";
		if (this.audioStatus === "preparing" || currentPlay.phase === "preparing") {
			return "♪ 准备同步播放中... ♪";
		}
		if (this.lyricsStatus === "loading") return "歌词加载中...";
		if (this.lyricsStatus === "empty" || this.lyrics.length === 0) {
			return "纯音乐或暂无歌词";
		}
		if (
			this.activeLyricIndex >= 0 &&
			this.activeLyricIndex < this.lyrics.length
		) {
			return this.lyrics[this.activeLyricIndex].text || "♪ ~ ♪ ~ ♪";
		}
		return "♪ ~ 伴奏中 ~ ♪";
	}

	get currentLyricTiming(): SingleLineLyricTiming | null {
		const currentPlay = this.currentPlay;
		if (!currentPlay) return null;
		if (
			currentPlay.phase === "transitioning" ||
			this.audioStatus === "preparing" ||
			currentPlay.phase === "preparing"
		) {
			return null;
		}
		if (
			this.lyricsStatus !== "ready" ||
			this.activeLyricIndex < 0 ||
			this.activeLyricIndex >= this.lyrics.length
		) {
			return null;
		}
		const startSec = this.lyrics[this.activeLyricIndex].time;
		const nextLine = this.lyrics[this.activeLyricIndex + 1];
		const durationSec = nextLine
			? Math.max(0.4, nextLine.time - startSec)
			: null;
		return {
			key: `${currentPlay.uid}|${this.activeLyricIndex}|${startSec}`,
			durationSec,
			elapsedSec: Math.max(0, this.roomElapsed - startSec),
			isPlaying: currentPlay.phase === "playing",
		};
	}

	get memberAvatarByKey(): Map<string, string> {
		const map = new Map<string, string>();
		for (const member of this.chat.room.mentionMembers) {
			if (member.avatar) map.set(member.userKey, member.avatar);
		}
		return map;
	}

	get memberPlaylistGroups(): Array<{
		ownerKey: string;
		ownerName: string;
		ownerAvatar: string;
		updatedAt: number;
		playlists: PlaylistSummary[];
	}> {
		const avatarMap = this.memberAvatarByKey;
		const groups = new Map<
			string,
			{
				ownerKey: string;
				ownerName: string;
				ownerAvatar: string;
				updatedAt: number;
				playlists: PlaylistSummary[];
			}
		>();
		for (const pl of this.membersPlaylists) {
			const key = pl.ownerKey || "unknown";
			const existing = groups.get(key);
			if (existing) {
				existing.playlists.push(pl);
				existing.updatedAt = Math.max(existing.updatedAt, pl.updatedAt || 0);
			} else {
				groups.set(key, {
					ownerKey: key,
					ownerName: pl.ownerName || "房友",
					ownerAvatar: pl.ownerAvatar || avatarMap.get(key) || "",
					updatedAt: pl.updatedAt || 0,
					playlists: [pl],
				});
			}
		}
		return [...groups.values()].sort((a, b) => b.updatedAt - a.updatedAt);
	}

	get filteredRotationChoices(): PlaylistSummary[] {
		const query = this.rotationPlaylistSearch.trim().toLowerCase();
		if (!query) return this.rotationChoices;
		return this.rotationChoices.filter((playlist) => {
			const displayTitle =
				playlist.id === "pl_collective_favorites" ? "全站收藏" : playlist.title;
			return (
				displayTitle.toLowerCase().includes(query) ||
				Boolean(playlist.ownerName?.toLowerCase().includes(query)) ||
				formatPlatformLabel(playlist.platform).toLowerCase().includes(query)
			);
		});
	}

	get validSelectedRotationIds(): string[] {
		return this.rotationPlaylistIds.filter((id) =>
			this.rotationChoices.some((playlist) => playlist.id === id),
		);
	}

	get canSaveRotation(): boolean {
		return (
			this.rotationMode !== "playlist" ||
			this.validSelectedRotationIds.length > 0
		);
	}

	get activeFilterFavoriterName(): string {
		if (!this.collectiveFilterUserKey) return "";
		const p = this.selectedPlaylist?.favoriters?.find(
			(f) => f.userKey === this.collectiveFilterUserKey,
		);
		return p?.userName || "成员";
	}

	get filteredPlaylistTracks(): PlaylistTrackItem[] {
		if (!this.selectedPlaylist) return [];
		const q = this.debouncedPlaylistFilter.trim().toLowerCase();
		if (!q) return this.selectedPlaylist.tracks;
		return this.selectedPlaylist.tracks.filter(
			(t) =>
				t.title.toLowerCase().includes(q) ||
				t.artist.toLowerCase().includes(q) ||
				t.album.toLowerCase().includes(q),
		);
	}

	get currentRequesterAvatar(): string {
		const currentPlay = this.currentPlay;
		if (
			!currentPlay ||
			currentPlay.isFallback ||
			!currentPlay.requesterKey ||
			currentPlay.requesterKey === "system:fallback"
		) {
			return "";
		}
		const user = this.chat.session.currentUser;
		if (user && currentPlay.requesterKey === user.userKey && user.avatar) {
			return user.avatar;
		}
		const memberMatch = this.chat.room.mentionMembers.find(
			(m) => m.userKey === currentPlay.requesterKey && m.avatar,
		);
		if (memberMatch?.avatar) return memberMatch.avatar;
		const logMatch = (this.chat.music.musicState?.historyLogs ?? []).find(
			(l) => l.requesterKey === currentPlay.requesterKey && l.requesterAvatar,
		);
		return logMatch?.requesterAvatar || "";
	}

	get currentRotationPlaylistCover(): string {
		const currentPlay = this.currentPlay;
		if (!currentPlay?.isFallback) return "";
		const maybeAvatar = (currentPlay as { requesterAvatar?: string })
			.requesterAvatar;
		if (maybeAvatar) return maybeAvatar;
		if (currentPlay.track?.sourcePlaylistCover) {
			return currentPlay.track.sourcePlaylistCover;
		}
		const plId =
			currentPlay.track?.sourcePlaylistId ||
			this.chat.music.musicState?.fallbackPlaylistId;
		if (plId) {
			const found = [
				...this.featuredPlaylists,
				...this.myPlaylists,
				...this.membersPlaylists,
			].find((p) => p.id === plId);
			if (found?.coverUrl) return found.coverUrl;
		}
		return "";
	}

	get currentPlayMatchInfo(): {
		id: string;
		titleNorm: string;
		artistNorm: string;
	} | null {
		if (!this.currentPlay) return null;
		return {
			id: this.currentPlay.track.id,
			titleNorm: normalizeMatchTitle(this.currentPlay.track.title),
			artistNorm: normalizeMatchTitle(this.currentPlay.track.artist),
		};
	}

	get queueLookupIndex(): {
		byId: Map<string, QueueEntry>;
		byTitleNorm: Map<string, Array<{ entry: QueueEntry; artistNorm: string }>>;
	} {
		const byId = new Map<string, QueueEntry>();
		const byTitleNorm = new Map<
			string,
			Array<{ entry: QueueEntry; artistNorm: string }>
		>();
		for (const item of this.queue) {
			byId.set(item.track.id, item);
			if (item.track.sourceId) byId.set(item.track.sourceId, item);
			const bare = item.track.id.replace(/^[a-z_]+:/i, "");
			if (bare) byId.set(bare, item);
			const titleNorm = normalizeMatchTitle(item.track.title);
			const artistNorm = normalizeMatchTitle(item.track.artist);
			const bucket = byTitleNorm.get(titleNorm);
			if (bucket) {
				bucket.push({ entry: item, artistNorm });
			} else {
				byTitleNorm.set(titleNorm, [{ entry: item, artistNorm }]);
			}
		}
		return { byId, byTitleNorm };
	}

	get historyRequesters(): HistoryRequesterOption[] {
		const musicState = this.chat.music.musicState;
		const currentUser = this.chat.session.currentUser;
		const peopleMap = new Map<
			string,
			{
				key: string;
				name: string;
				avatar: string;
				tracks: Set<string>;
				totalRequests: number;
			}
		>();
		const coveredTrackIds = new Set<string>();

		for (const log of musicState?.historyLogs ?? []) {
			coveredTrackIds.add(log.track.id);
			const name = (log.requesterName || "").trim();
			const key = log.requesterKey || (name ? `name:${name}` : "");
			if (!key || !name) continue;
			const existing = peopleMap.get(key);
			if (existing) {
				existing.tracks.add(log.track.id);
				existing.totalRequests += 1;
				if (log.requesterAvatar) existing.avatar = log.requesterAvatar;
			} else {
				peopleMap.set(key, {
					key,
					name,
					avatar: log.requesterAvatar || "",
					tracks: new Set([log.track.id]),
					totalRequests: 1,
				});
			}
		}

		const namesInLogs = new Set(
			Array.from(peopleMap.values()).map((p) => p.name),
		);
		for (const item of musicState?.history ?? []) {
			if (coveredTrackIds.has(item.track.id)) continue;
			const name = (item.lastRequesterName || "").trim();
			if (!name || namesInLogs.has(name)) continue;
			const key = `name:${name}`;
			const existing = peopleMap.get(key);
			if (existing) {
				existing.tracks.add(item.track.id);
				existing.totalRequests += item.requestCount;
			} else {
				peopleMap.set(key, {
					key,
					name,
					avatar: "",
					tracks: new Set([item.track.id]),
					totalRequests: item.requestCount,
				});
			}
		}

		const memberByKey = new Map<string, { badge: string; authType?: string }>();
		for (const m of this.chat.room.mentionMembers) {
			memberByKey.set(m.userKey, { badge: m.badge, authType: m.authType });
		}
		for (const m of this.chat.room.onlineMembers) {
			memberByKey.set(m.userKey, { badge: m.badge, authType: m.authType });
		}

		return Array.from(peopleMap.values())
			.map((p) => {
				const meta = memberByKey.get(p.key);
				const rawBadge =
					(currentUser && p.key === currentUser.userKey
						? currentUser.badge
						: meta?.badge) || "";
				const badge = p.key.startsWith("waline:")
					? rawBadge === "访客" || !rawBadge
						? "认证"
						: rawBadge
					: rawBadge || (p.key.startsWith("guest:") ? "访客" : "");
				return {
					key: p.key,
					name:
						currentUser && p.key === currentUser.userKey
							? currentUser.name
							: p.name,
					avatar: p.avatar,
					badge,
					trackCount: p.tracks.size,
					totalRequests: p.totalRequests,
					isMe: Boolean(currentUser && p.key === currentUser.userKey),
				};
			})
			.sort((a, b) => {
				if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
				return (
					b.totalRequests - a.totalRequests ||
					a.name.localeCompare(b.name, "zh-CN")
				);
			});
	}

	get selectedRequester(): HistoryRequesterOption | null {
		return (
			this.historyRequesters.find((r) => r.key === this.selectedRequesterKey) ??
			null
		);
	}

	get displayedHistoryEntries(): MusicHistoryEntry[] {
		const musicState = this.chat.music.musicState;
		const sortHistory = (list: MusicHistoryEntry[]) =>
			list.sort((a, b) => {
				if (this.historySort === "recent") {
					return (
						b.lastRequestedAt - a.lastRequestedAt ||
						b.requestCount - a.requestCount
					);
				}
				return (
					b.requestCount - a.requestCount ||
					a.firstRequestedAt - b.firstRequestedAt ||
					a.lastRequestedAt - b.lastRequestedAt
				);
			});

		if (this.selectedRequesterKey) {
			const sel = this.selectedRequester;
			const targetMap = new Map<string, MusicHistoryEntry>();
			for (const log of musicState?.historyLogs ?? []) {
				const logKey =
					log.requesterKey ||
					(log.requesterName ? `name:${log.requesterName}` : "");
				if (logKey !== this.selectedRequesterKey) continue;
				const existing = targetMap.get(log.track.id);
				if (existing) {
					existing.requestCount += 1;
					if (log.requestedAt < existing.firstRequestedAt) {
						existing.firstRequestedAt = log.requestedAt;
					}
					if (log.requestedAt >= existing.lastRequestedAt) {
						existing.lastRequestedAt = log.requestedAt;
						existing.track = log.track;
						existing.lastRequesterName = sel?.name || log.requesterName;
					}
				} else {
					targetMap.set(log.track.id, {
						track: log.track,
						requestCount: 1,
						lastRequesterName: sel?.name || log.requesterName,
						firstRequestedAt: log.requestedAt,
						lastRequestedAt: log.requestedAt,
					});
				}
			}

			if (targetMap.size === 0 && sel) {
				for (const item of musicState?.history ?? []) {
					if (item.lastRequesterName === sel.name) {
						targetMap.set(item.track.id, { ...item });
					}
				}
			}
			return sortHistory([...targetMap.values()]);
		}

		const mergedMap = new Map<string, MusicHistoryEntry>();
		for (const item of musicState?.history ?? []) {
			mergedMap.set(item.track.id, { ...item });
		}
		for (const log of musicState?.historyLogs ?? []) {
			if (!mergedMap.has(log.track.id)) {
				mergedMap.set(log.track.id, {
					track: log.track,
					requestCount: log.requestCount,
					lastRequesterName: log.requesterName,
					firstRequestedAt: log.requestedAt,
					lastRequestedAt: log.requestedAt,
				});
			}
		}
		return sortHistory([...mergedMap.values()]);
	}

	get activeHistoryEntries(): MusicHistoryEntry[] {
		if (this.historyFilterType === "all") {
			if (this.pagedAllHistory.length > 0) return this.pagedAllHistory;
			return this.displayedHistoryEntries;
		}
		if (this.historyFilterType === "rotation") {
			return this.pagedRotationHistory;
		}
		if (this.pagedRequestHistory.length > 0) return this.pagedRequestHistory;
		return this.displayedHistoryEntries;
	}

	get activeHistoryTotal(): number {
		if (this.historyFilterType === "all") {
			return (
				this.allHistoryTotal ||
				this.pagedAllHistory.length ||
				this.displayedHistoryEntries.length
			);
		}
		if (this.historyFilterType === "rotation") {
			return this.rotationHistoryTotal || this.pagedRotationHistory.length;
		}
		return (
			this.requestHistoryTotal ||
			(this.selectedRequesterKey
				? this.displayedHistoryEntries.length
				: (this.chat.music.musicState?.history?.length ??
					this.displayedHistoryEntries.length))
		);
	}

	get isCurrentHistoryLoading(): boolean {
		return this.historyFilterType === "all"
			? this.isAllHistoryLoading
			: this.historyFilterType === "rotation"
				? this.isRotationHistoryLoading
				: this.isRequestHistoryLoading;
	}

	get isCurrentHistoryLoadingMore(): boolean {
		return this.historyFilterType === "all"
			? this.isAllHistoryLoadingMore
			: this.historyFilterType === "rotation"
				? this.isRotationHistoryLoadingMore
				: this.isRequestHistoryLoadingMore;
	}

	get currentHistoryHasMore(): boolean {
		return this.historyFilterType === "all"
			? this.allHistoryHasMore
			: this.historyFilterType === "rotation"
				? this.rotationHistoryHasMore
				: this.requestHistoryHasMore;
	}

	// ─── Navigation & Pane Mode ──────────────────────────────────────────────

	switchMusicTab(tab: MusicTab): void {
		this.activeTab = tab;
	}

	selectQueueTab(tab: "request" | "rotation"): void {
		this.hasUserManuallySwitchedQueueTab = true;
		this.queueTab = tab;
	}

	cyclePlayerPaneMode(): void {
		this.playerPaneMode =
			this.playerPaneMode === "split"
				? "lyrics"
				: this.playerPaneMode === "lyrics"
					? "queue"
					: "split";
		if (this.playerPaneMode !== "queue" && this.activeLyricIndex >= 0) {
			void this.scrollLyricToCenter(this.activeLyricIndex, true);
		}
	}

	triggerLyricsScroll(): void {
		this.lyricsScrolling = true;
		if (this.lyricsScrollHideTimer !== null) {
			window.clearTimeout(this.lyricsScrollHideTimer);
		}
		this.lyricsScrollHideTimer = window.setTimeout(() => {
			this.lyricsScrolling = false;
			this.lyricsScrollHideTimer = null;
		}, 950);
	}

	// ─── Audio & Playback Controls ───────────────────────────────────────────

	computeExpectedElapsed(): number {
		const currentPlay = this.currentPlay;
		if (!currentPlay) return 0;
		const raw = (this.chat.music.serverNow() - currentPlay.startedAt) / 1000;
		if (
			currentPlay.phase === "preparing" ||
			currentPlay.phase === "transitioning" ||
			raw < 0
		) {
			return 0;
		}
		const clamped = Math.max(0, raw);
		if (this.effectiveDuration > 0) {
			return Math.min(clamped, this.effectiveDuration);
		}
		return clamped;
	}

	refreshSoloCooldown(): void {
		const until = this.chat.music.musicState?.soloCooldownUntil ?? 0;
		if (!until) {
			this.soloCooldownRemainSec = 0;
			return;
		}
		const serverNow = Date.now() + this.chat.music.clockOffsetMs;
		this.soloCooldownRemainSec = Math.max(
			0,
			Math.ceil((until - serverNow) / 1000),
		);
	}

	updateMediaSessionMetadata(): void {
		if (
			typeof navigator === "undefined" ||
			!("mediaSession" in navigator) ||
			typeof MediaMetadata === "undefined"
		) {
			return;
		}
		if (privateMusic.ownsMediaSession) return;
		if (!this.hasJoinedAudio || !this.currentPlay) return;

		const coverUrl = this.currentPlay.track.cover
			? resolveMusicThumbUrl(
					new URL(
						this.currentPlay.track.cover,
						window.location.origin,
					).toString(),
					200,
				)
			: "";
		navigator.mediaSession.metadata = new MediaMetadata({
			title: this.currentPlay.track.title,
			artist: this.currentPlay.track.artist,
			album: `#${this.roomId} 同步电台 · ${this.currentPlay.isFallback ? "轮播：" : "点歌："}${this.currentPlay.requesterName}`,
			artwork: coverUrl
				? [{ src: coverUrl, sizes: "200x200", type: "image/jpeg" }]
				: [],
		});
		navigator.mediaSession.playbackState =
			this.audioStatus === "playing" ? "playing" : "paused";
		this.registerMediaSessionHandlers();
	}

	handleMediaSessionNextTrack(): void {
		if (!this.currentPlay || this.chat.music.isSkippingTrack) return;
		if (this.canDirectSkip) {
			this.chat.engine.skipTrack();
		} else {
			this.chat.engine.voteSkip();
		}
	}

	unregisterMediaSessionHandlers(): void {
		if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
			return;
		}
		const actions: MediaSessionAction[] = [
			"play",
			"pause",
			"stop",
			"seekbackward",
			"seekforward",
			"seekto",
			"previoustrack",
			"nexttrack",
		];
		for (const action of actions) {
			try {
				navigator.mediaSession.setActionHandler(action, null);
			} catch {}
		}
	}

	registerMediaSessionHandlers(): void {
		if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
			return;
		}
		if (privateMusic.ownsMediaSession) return;

		const actions: [MediaSessionAction, MediaSessionActionHandler | null][] = [
			[
				"play",
				() => {
					if (
						!this.isListening ||
						this.audioStatus === "error" ||
						this.audioStatus === "blocked"
					) {
						this.startOrResumeAudio();
					}
				},
			],
			["pause", () => this.muteLocally()],
			["stop", () => this.muteLocally()],
			["seekbackward", null],
			["seekforward", null],
			["seekto", null],
			["previoustrack", null],
			["nexttrack", () => this.handleMediaSessionNextTrack()],
		];
		for (const [action, handler] of actions) {
			try {
				navigator.mediaSession.setActionHandler(action, handler);
			} catch {
				// ignore unsupported actions
			}
		}
		if (typeof navigator.mediaSession.setPositionState === "function") {
			try {
				navigator.mediaSession.setPositionState();
			} catch {
				// ignore
			}
		}
	}

	muteLocally(): void {
		this.player?.stop();
		this.updateMediaSessionMetadata();
	}

	startOrResumeAudio(): void {
		const audioEl = this.chat.music.chatAudio;
		if (
			!audioEl ||
			(!this.currentPlay?.track.streamUrl && !this.currentPlay?.track.proxyUrl)
		) {
			return;
		}
		if (typeof window !== "undefined") {
			window.dispatchEvent(new CustomEvent("lx-chat-music-preview-stop"));
		}
		if (this.volume === 0) {
			privateMusic.setVolume(0.5, { unmuteIfActive: false });
		}
		this.hasJoinedAudio = true;
		audioEl.muted = false;
		this.player?.setVolume(privateMusic.volume);
		this.player?.listen();
		this.registerMediaSessionHandlers();
		this.updateMediaSessionMetadata();
	}

	toggleListen(): void {
		if (
			this.audioStatus === "blocked" ||
			this.audioStatus === "error" ||
			!this.isListening
		) {
			this.startOrResumeAudio();
		} else {
			this.muteLocally();
		}
	}

	handleVolumeInput(value: number): void {
		const clamped = Math.min(1, Math.max(0, value));
		privateMusic.setVolume(clamped, { unmuteIfActive: false });
		this.player?.setVolume(clamped);
	}

	// ─── Lyrics ──────────────────────────────────────────────────────────────

	/** 服务端一般在 track.lrcUrl 下发歌词地址；缺失时按 provider + sourceId 兜底拼接。 */
	private resolveLyricUrl(track: ChatMusicTrack): string {
		const direct = track.lrcUrl || track.lrc || "";
		if (direct) return direct;
		const provider = track.provider || track.sourcePlatform || "";
		const bareId =
			track.sourceId ||
			(track.id.includes(":")
				? track.id.split(":").slice(1).join(":")
				: track.id);
		if (!provider || !bareId || !this.chatServerUrl) return "";
		return `${this.chatServerUrl}/api/music/lyric?provider=${encodeURIComponent(provider)}&id=${encodeURIComponent(bareId)}`;
	}

	async loadLyricsForUrl(lrcUrl?: string): Promise<void> {
		this.lyricRequest?.abort();
		this.lyricFetchSeq += 1;
		const reqId = this.lyricFetchSeq;
		this.activeLyricIndex = -1;

		if (!lrcUrl) {
			this.lyrics = [];
			this.lyricsStatus = "empty";
			return;
		}

		const cached = this.lyricsCache.get(lrcUrl);
		if (cached) {
			this.lyrics = cached;
			this.lyricsStatus = cached.length > 0 ? "ready" : "empty";
			this.syncLyricIndex(this.roomElapsed, true);
			return;
		}

		this.lyricsStatus = "loading";
		this.lyrics = [];

		const request = new AbortController();
		this.lyricRequest = request;
		try {
			const resp = await fetch(lrcUrl, { signal: request.signal });
			if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
			const text = await resp.text();
			if (reqId !== this.lyricFetchSeq) return;
			const parsed = parseLrc(text);
			this.lyricsCache.set(lrcUrl, parsed);
			this.lyrics = parsed;
			this.lyricsStatus = parsed.length > 0 ? "ready" : "empty";
			this.syncLyricIndex(this.roomElapsed, true);
		} catch {
			if (request.signal.aborted || reqId !== this.lyricFetchSeq) return;
			this.lyrics = [];
			this.lyricsStatus = "empty";
		} finally {
			if (this.lyricRequest === request) this.lyricRequest = undefined;
		}
	}

	syncLyricIndex(timeSec: number, instant = false): void {
		if (this.lyrics.length === 0) {
			this.activeLyricIndex = -1;
			return;
		}
		let matched = -1;
		const lookupTime = timeSec + 0.12;
		for (let i = 0; i < this.lyrics.length; i += 1) {
			if (this.lyrics[i].time <= lookupTime) {
				matched = i;
			} else {
				break;
			}
		}
		if (matched !== this.activeLyricIndex) {
			this.activeLyricIndex = matched;
			if (matched >= 0) {
				void this.scrollLyricToCenter(matched, instant);
			}
		}
	}

	async scrollLyricToCenter(index: number, instant = false): Promise<void> {
		await tick();
		if (!this.lyricsContainer) return;
		if (!instant && Date.now() - this.lastUserScrollAt < 2500) return;
		const lineEl = this.lyricsContainer.querySelector<HTMLElement>(
			`[data-lyric-idx="${index}"]`,
		);
		if (!lineEl) return;

		const containerRect = this.lyricsContainer.getBoundingClientRect();
		const lineRect = lineEl.getBoundingClientRect();
		const target =
			this.lyricsContainer.scrollTop +
			(lineRect.top - containerRect.top) -
			this.lyricsContainer.clientHeight / 2 +
			lineRect.height / 2;

		this.programmaticLyricScrollUntil = Date.now() + 650;
		this.lyricsContainer.scrollTo({
			top: Math.max(0, target),
			behavior: instant ? "auto" : "smooth",
		});
	}

	// ─── Favorites ───────────────────────────────────────────────────────────

	isTrackFavorited(
		track?: {
			id?: string;
			sourceId?: string;
			sourceTrackId?: string;
			title?: string;
			artist?: string;
		} | null,
	): boolean {
		if (!track || !this.chat.session.currentUser?.userKey) return false;
		if (track.id && this.userFavoritedTrackIds.has(track.id)) return true;
		if (track.sourceId && this.userFavoritedTrackIds.has(track.sourceId)) {
			return true;
		}
		if (
			track.sourceTrackId &&
			this.userFavoritedTrackIds.has(track.sourceTrackId)
		) {
			return true;
		}
		if (track.id) {
			const bareId = track.id.replace(/^[a-z_]+:/i, "");
			if (bareId && this.userFavoritedTrackIds.has(bareId)) return true;
		}
		const taKey = getTrackTitleArtistKey(track.title, track.artist);
		if (taKey && this.userFavoritedTitleArtists.has(taKey)) return true;
		return false;
	}

	async handleToggleFavoriteTrack(
		rawTrack?: ChatMusicTrack | PlaylistTrackItem | null,
	): Promise<void> {
		const user = this.chat.session.currentUser;
		if (!user) {
			this.chat.session.openAuthModal();
			return;
		}
		if (!rawTrack) return;
		const track =
			"id" in rawTrack
				? rawTrack
				: toEnqueueableTrack(
						rawTrack,
						this.selectedPlaylist?.id || "favorites",
					);
		const trackId = track.id || "";
		const taKey = getTrackTitleArtistKey(track.title, track.artist);
		const lookupKey = trackId || taKey;

		if (this.favoriteTogglingTrackIds.has(lookupKey)) return;

		const nextToggling = new Set(this.favoriteTogglingTrackIds);
		nextToggling.add(lookupKey);
		this.favoriteTogglingTrackIds = nextToggling;

		const token =
			this.chat.session.walineToken ||
			(user.authType === "guest" ? readStoredGuestToken() : "");
		const authKind = user.authType === "guest" ? "guest" : "waline";

		try {
			const res = await toggleFavoriteTrack({
				chatServerUrl: this.chatServerUrl,
				token,
				authKind,
				track,
				userKey: user.userKey,
				userName: user.name,
				userAvatar: user.avatar,
			});

			const nextIds = new Set(this.userFavoritedTrackIds);
			const nextTAs = new Set(this.userFavoritedTitleArtists);

			if (res.favorited) {
				if (track.id) nextIds.add(track.id);
				if (res.track?.id) nextIds.add(res.track.id);
				if (taKey) nextTAs.add(taKey);

				const nextSparkles = new Set(this.favSparkleTrackIds);
				if (trackId) nextSparkles.add(trackId);
				if (taKey) nextSparkles.add(taKey);
				if (
					this.currentPlay?.track &&
					(this.currentPlay.track.id === track.id ||
						getTrackTitleArtistKey(
							this.currentPlay.track.title,
							this.currentPlay.track.artist,
						) === taKey)
				) {
					nextSparkles.add("__current_play__");
					this.isCurrentFavorited = true;
					this.currentFavCount = res.favCount;
					this.isFavAnimating = true;
				}
				this.favSparkleTrackIds = nextSparkles;
				setTimeout(() => {
					const resetSparkles = new Set(this.favSparkleTrackIds);
					if (trackId) resetSparkles.delete(trackId);
					if (taKey) resetSparkles.delete(taKey);
					resetSparkles.delete("__current_play__");
					this.favSparkleTrackIds = resetSparkles;
					this.isFavAnimating = false;
				}, 700);
			} else {
				if (track.id) nextIds.delete(track.id);
				if (res.track?.id) nextIds.delete(res.track.id);
				if (taKey) nextTAs.delete(taKey);

				const nextSparkles = new Set(this.favSparkleTrackIds);
				if (trackId) nextSparkles.delete(trackId);
				if (taKey) nextSparkles.delete(taKey);
				nextSparkles.delete("__current_play__");
				this.favSparkleTrackIds = nextSparkles;

				if (
					this.currentPlay?.track &&
					(this.currentPlay.track.id === track.id ||
						getTrackTitleArtistKey(
							this.currentPlay.track.title,
							this.currentPlay.track.artist,
						) === taKey)
				) {
					this.isCurrentFavorited = false;
					this.currentFavCount = res.favCount;
					this.isFavAnimating = false;
				}
			}

			this.userFavoritedTrackIds = nextIds;
			this.userFavoritedTitleArtists = nextTAs;
			const keys = await fetchUserFavoriteKeys({
				chatServerUrl: this.chatServerUrl,
				token,
				authKind,
				userKey: user.userKey,
			}).catch(() => null);
			if (keys?.ok) {
				this.userFavoritedTrackIds = new Set(keys.trackIds || []);
				this.userFavoritedTitleArtists = new Set(keys.titleArtists || []);
			}

			this.invalidatePlaylistCaches("pl_collective_favorites");
			if (this.selectedPlaylist?.id === "pl_collective_favorites") {
				void this.openPlaylistDetail(
					"pl_collective_favorites",
					true,
					undefined,
					this.collectiveFilterUserKey,
				);
			}
		} catch (err) {
			this.chat.session.showNotice(
				err instanceof Error ? err.message : "收藏操作失败",
				"error",
			);
		} finally {
			const resetToggling = new Set(this.favoriteTogglingTrackIds);
			resetToggling.delete(lookupKey);
			this.favoriteTogglingTrackIds = resetToggling;
		}
	}

	async toggleFavoriteCurrentTrack(): Promise<void> {
		if (!this.chat.session.currentUser) {
			this.chat.session.openAuthModal();
			return;
		}
		if (!this.currentPlay?.track || this.isFavToggling) return;
		this.isFavToggling = true;
		try {
			await this.handleToggleFavoriteTrack(this.currentPlay.track);
		} finally {
			this.isFavToggling = false;
		}
	}

	// ─── Sharing & Context Menu ──────────────────────────────────────────────

	async shareFromPanel(track: ChatMusicTrack, menu = false): Promise<void> {
		if (this.sharingIds.includes(track.id)) return;
		this.sharingIds = [...this.sharingIds, track.id];
		const activeMenu = this.trackContextMenu;
		try {
			if (
				(await this.chat.engine.shareMusicTrack(track)) &&
				menu &&
				this.trackContextMenu === activeMenu
			) {
				this.closeTrackContextMenu();
			}
		} finally {
			this.sharingIds = this.sharingIds.filter((id) => id !== track.id);
		}
	}

	openTrackContextMenu(
		track: ChatMusicTrack,
		clientX: number,
		clientY: number,
		anchorEl?: HTMLElement | null,
	): void {
		if (typeof window === "undefined") return;
		const scrollTargets = new Set<EventTarget>([window, document]);
		if (document.documentElement) scrollTargets.add(document.documentElement);
		if (document.body) scrollTargets.add(document.body);
		for (
			let el: HTMLElement | null = anchorEl ?? null;
			el;
			el = el.parentElement
		) {
			scrollTargets.add(el);
		}
		this.trackContextMenuScrollTargets = scrollTargets;
		const menuW = 196;
		const menuH = 186;
		const pad = 10;
		const x =
			clientX + menuW + pad > window.innerWidth
				? Math.max(pad, clientX - menuW)
				: Math.max(pad, clientX);
		const y =
			clientY + menuH + pad > window.innerHeight
				? Math.max(pad, clientY - menuH)
				: Math.max(pad, clientY);
		this.trackContextMenu = { track, x, y, rawX: clientX, rawY: clientY };
	}

	closeTrackContextMenu(): void {
		this.trackContextMenuScrollTargets = null;
		this.trackContextMenu = null;
	}

	cancelTrackLongPress(): void {
		if (this.trackLongPressTimer) {
			clearTimeout(this.trackLongPressTimer);
			this.trackLongPressTimer = null;
		}
	}

	handleTrackRowContextMenu(event: MouseEvent, track: ChatMusicTrack): void {
		event.preventDefault();
		event.stopPropagation();
		this.openTrackContextMenu(
			track,
			event.clientX,
			event.clientY,
			event.currentTarget as HTMLElement | null,
		);
	}

	handleTrackRowPointerDown(event: PointerEvent, track: ChatMusicTrack): void {
		if (event.pointerType !== "touch") return;
		this.cancelTrackLongPress();
		this.trackLongPressStart = { x: event.clientX, y: event.clientY };
		const cx = event.clientX;
		const cy = event.clientY;
		const anchorEl = event.currentTarget as HTMLElement | null;
		this.trackLongPressTimer = setTimeout(() => {
			this.trackLongPressTimer = null;
			this.openTrackContextMenu(track, cx, cy, anchorEl);
		}, 480);
	}

	handleTrackRowPointerMove(event: PointerEvent): void {
		if (!this.trackLongPressTimer) return;
		if (
			Math.abs(event.clientX - this.trackLongPressStart.x) > 10 ||
			Math.abs(event.clientY - this.trackLongPressStart.y) > 10
		) {
			this.cancelTrackLongPress();
		}
	}

	async copyTrackInfo(track: ChatMusicTrack): Promise<void> {
		const text = `${track.title} - ${track.artist || "未知歌手"}`;
		try {
			await navigator.clipboard.writeText(text);
			this.chat.session.showNotice(`已复制：${text}`, "default");
		} catch {
			this.chat.session.showNotice("复制失败，请手动复制", "error");
		}
	}

	// ─── Queue & Enqueuing ───────────────────────────────────────────────────

	clearSwitchingQueue(): void {
		this.switchingQueueUid = null;
		if (this.switchingQueueTimer !== null) {
			window.clearTimeout(this.switchingQueueTimer);
			this.switchingQueueTimer = null;
		}
	}

	handlePlayQueuedAction(uid: string): void {
		if (!this.chat.session.currentUser) {
			this.chat.session.openAuthModal();
			return;
		}
		if (this.switchingQueueUid || this.chat.music.isSkippingTrack) return;
		this.switchingQueueUid = uid;
		if (this.switchingQueueTimer !== null) {
			window.clearTimeout(this.switchingQueueTimer);
		}
		this.switchingQueueTimer = window.setTimeout(() => {
			this.switchingQueueUid = null;
			this.switchingQueueTimer = null;
		}, 5000);
		this.chat.engine.playQueued(uid);
	}

	canRemoveEntry(entry: QueueEntry): boolean {
		const user = this.chat.session.currentUser;
		if (!user) return false;
		return user.isAdmin || entry.requesterKey === user.userKey;
	}

	handleRemoveRotationTrackAction(item: RotationQueueItem): void {
		if (!this.chat.session.currentUser) {
			this.chat.session.openAuthModal();
			return;
		}
		this.chat.engine.removeRotationTrack(item);
	}

	triggerShuffleRotation(): void {
		if (!this.chat.session.currentUser) {
			this.chat.session.openAuthModal();
			return;
		}
		if (this.rotationQueue.length <= 1) {
			this.chat.session.showNotice("当前轮播曲目不足，无需重新洗牌", "default");
			return;
		}
		if (this.isShufflingRotation) return;
		this.isShufflingRotation = true;
		if (this.shufflingRotationTimer !== null) {
			window.clearTimeout(this.shufflingRotationTimer);
		}
		this.shufflingRotationTimer = window.setTimeout(() => {
			this.isShufflingRotation = false;
			this.shufflingRotationTimer = null;
		}, 650);
		this.chat.engine.shuffleRotation();
	}

	isTrackCurrent(song: ChatMusicTrack): boolean {
		const info = this.currentPlayMatchInfo;
		if (!info) return false;
		if (info.id === song.id) return true;
		if (song.sourceId && info.id.endsWith(song.sourceId)) return true;
		const bareSong = song.id ? song.id.replace(/^[a-z_]+:/i, "") : "";
		const bareCurr = info.id.replace(/^[a-z_]+:/i, "");
		if (bareSong && bareCurr && bareSong === bareCurr) return true;
		if (info.titleNorm === normalizeMatchTitle(song.title)) {
			const firstArtist = normalizeMatchTitle(
				song.artist.split(/[/,&、;；]+/)[0] || "",
			);
			const currentFirstArtist = info.artistNorm.split(/[/,&、;；]+/)[0] || "";
			if (
				!firstArtist ||
				!info.artistNorm ||
				info.artistNorm.includes(firstArtist) ||
				(currentFirstArtist &&
					normalizeMatchTitle(song.artist).includes(currentFirstArtist))
			) {
				return true;
			}
		}
		return false;
	}

	findQueuedEntryForSong(song: ChatMusicTrack): QueueEntry | undefined {
		const { byId, byTitleNorm } = this.queueLookupIndex;
		if (song.id && byId.has(song.id)) return byId.get(song.id);
		if (song.sourceId && byId.has(song.sourceId))
			return byId.get(song.sourceId);
		if (song.id) {
			const bare = song.id.replace(/^[a-z_]+:/i, "");
			if (bare && byId.has(bare)) return byId.get(bare);
		}
		const bucket = byTitleNorm.get(normalizeMatchTitle(song.title));
		if (!bucket) return undefined;
		const targetArtist = normalizeMatchTitle(
			song.artist.split(/[/,&、;；]+/)[0] || "",
		);
		const fullSongArtist = normalizeMatchTitle(song.artist);
		for (const candidate of bucket) {
			if (
				!targetArtist ||
				!candidate.artistNorm ||
				candidate.artistNorm.includes(targetArtist) ||
				fullSongArtist.includes(candidate.artistNorm)
			) {
				return candidate.entry;
			}
		}
		return undefined;
	}

	isTrackQueued(song: ChatMusicTrack): boolean {
		return Boolean(this.findQueuedEntryForSong(song));
	}

	canToggleCatalogTrack(song: ChatMusicTrack): boolean {
		const user = this.chat.session.currentUser;
		if (!user) return true;
		if (user.isAdmin) return true;
		const existing = this.findQueuedEntryForSong(song);
		return !existing || existing.requesterKey === user.userKey;
	}

	isEnqueuingTrack(song: ChatMusicTrack): boolean {
		if (this.enqueuingTrackIds.has(song.id)) return true;
		if (song.sourceId && this.enqueuingTrackIds.has(song.sourceId)) return true;
		const bareId = song.id ? song.id.replace(/^[a-z_]+:/i, "") : "";
		if (bareId && this.enqueuingTrackIds.has(bareId)) return true;
		const taKey = getTrackTitleArtistKey(song.title, song.artist);
		if (taKey && this.enqueuingTrackIds.has(taKey)) return true;
		return false;
	}

	private markPendingAutoUnmuteIfImmediate(songId: string): void {
		if (
			(!this.currentPlay || this.currentPlay.isFallback) &&
			this.chat.session.currentUser
		) {
			this.pendingAutoUnmuteTrackId = songId;
			this.pendingAutoUnmuteAt = Date.now();
		}
	}

	async requestTrack(
		song: ChatMusicTrack,
		anchor?: HTMLElement,
	): Promise<void> {
		if (
			this.isEnqueuingTrack(song) ||
			this.isTrackQueued(song) ||
			this.isTrackCurrent(song)
		) {
			return;
		}
		const keysToAdd = [song.id];
		if (song.sourceId) keysToAdd.push(song.sourceId);
		const taKey = getTrackTitleArtistKey(song.title, song.artist);
		if (taKey) keysToAdd.push(taKey);

		this.enqueuingTrackIds = new Set([...this.enqueuingTrackIds, ...keysToAdd]);
		this.markPendingAutoUnmuteIfImmediate(song.id);
		try {
			const accepted = await this.chat.engine.enqueueTrack(song, anchor);
			if (!accepted) {
				if (this.pendingAutoUnmuteTrackId === song.id) {
					this.pendingAutoUnmuteTrackId = "";
				}
			} else {
				this.selectQueueTab("request");
			}
		} finally {
			const next = new Set(this.enqueuingTrackIds);
			for (const k of keysToAdd) next.delete(k);
			this.enqueuingTrackIds = next;
		}
	}

	handleToggleQueueTrack(song: ChatMusicTrack, anchor?: HTMLElement): void {
		if (this.isTrackCurrent(song) || this.isEnqueuingTrack(song)) return;
		const existing = this.findQueuedEntryForSong(song);
		if (existing) {
			if (this.canRemoveEntry(existing)) {
				this.chat.engine.removeQueue(existing.uid);
			}
		} else {
			void this.requestTrack(song, anchor);
		}
	}

	// ─── Search ──────────────────────────────────────────────────────────────

	clearSearch(): void {
		this.searchAbortController?.abort();
		this.searchAbortController = null;
		this.searchQuery = "";
		this.submittedSearchQuery = "";
		this.searchResults = [];
		this.searchPage = 1;
		this.hasMoreSearchResults = false;
		this.isSearching = false;
		this.isLoadingMore = false;
		this.searchError = "";
		this.searchFallbackNotice = "";
	}

	submitSearch(bypassCache = false): void {
		if (!this.chat.session.currentUser) {
			this.chat.session.openAuthModal();
			return;
		}
		const q = this.searchQuery.trim();
		if (!q) {
			this.clearSearch();
			return;
		}
		this.searchFallbackNotice = "";
		void this.runSearch(q, bypassCache, this.searchProvider);
	}

	switchSearchProvider(provider: SearchProvider): void {
		if (this.searchProvider === provider) return;
		this.searchProvider = provider;
		this.searchFallbackNotice = "";
		const q = this.searchQuery.trim() || this.submittedSearchQuery.trim();
		if (q) {
			void this.runSearch(q, false, provider);
		}
	}

	async runSearch(
		q: string,
		bypassCache = false,
		provider: SearchProvider = "qq",
	): Promise<void> {
		this.searchProvider = provider;
		this.searchResultProvider = provider;
		this.searchAbortController?.abort();
		const controller = new AbortController();
		this.searchAbortController = controller;

		this.submittedSearchQuery = q;
		this.searchError = "";
		this.searchPage = 1;
		this.isLoadingMore = false;

		const cacheKey = `${provider}:${q.toLowerCase()}`;
		const cached = !bypassCache
			? this.searchResultCache.get(cacheKey)
			: undefined;
		if (cached && Date.now() - cached.fetchedAt < SEARCH_CACHE_TTL_MS) {
			this.searchResults = cached.tracks;
			this.hasMoreSearchResults = cached.hasMore;
			this.searchResultProvider = cached.provider;
			this.isSearching = false;
			return;
		}

		this.searchResults = [];
		this.hasMoreSearchResults = false;
		this.isSearching = true;
		try {
			const res = await this.chat.engine.searchOnline(q, {
				signal: controller.signal,
				page: 1,
				provider,
			});
			if (controller.signal.aborted) return;
			let tracks = dedupeTracksById(res.tracks).map((t) => ({
				...t,
				provider: t.provider || provider,
			}));

			let isFallback = false;
			let fallbackHasMore = false;
			if (
				tracks.length === 0 &&
				provider !== "youtube" &&
				!controller.signal.aborted
			) {
				try {
					const ytRes = await this.chat.engine.searchOnline(q, {
						signal: controller.signal,
						page: 1,
						provider: "youtube",
					});
					if (!controller.signal.aborted && ytRes.tracks.length > 0) {
						tracks = dedupeTracksById(ytRes.tracks).map((t) => ({
							...t,
							provider: "youtube",
						}));
						isFallback = true;
						fallbackHasMore = ytRes.hasMore;
						this.searchResultProvider = "youtube";
					}
				} catch (err) {
					if (controller.signal.aborted) return;
					throw new Error(
						`当前曲库未返回歌曲，YouTube Music 补查失败：${err instanceof Error ? err.message : "服务暂时不可用"}`,
					);
				}
			}

			const resultHasMore = isFallback ? fallbackHasMore : res.hasMore;

			if (this.searchResultCache.size >= 40) {
				const oldest = this.searchResultCache.keys().next().value;
				if (oldest !== undefined) this.searchResultCache.delete(oldest);
			}
			if (tracks.length) {
				this.searchResultCache.set(cacheKey, {
					tracks,
					hasMore: resultHasMore,
					provider: this.searchResultProvider,
					fetchedAt: Date.now(),
				});
			}
			if (this.submittedSearchQuery === q) {
				this.searchResults = tracks;
				this.searchPage = res.page;
				this.hasMoreSearchResults = resultHasMore;
				this.searchError = "";
				this.searchFallbackNotice = isFallback
					? "国内音源未检索到相关曲目，已自动通过 YouTube Music 兜底全网检索"
					: "";
			}
		} catch (err) {
			if (
				controller.signal.aborted &&
				err instanceof DOMException &&
				err.name === "AbortError"
			) {
				return;
			}
			if (controller.signal.aborted && controller.signal.reason !== "timeout") {
				return;
			}
			if (this.submittedSearchQuery === q) {
				this.searchError =
					err instanceof Error ? err.message : "搜索失败，请稍后重试";
				this.searchFallbackNotice = "";
			}
		} finally {
			if (this.searchAbortController === controller) {
				this.searchAbortController = null;
				this.isSearching = false;
			}
		}
	}

	async loadMoreSearchResults(): Promise<void> {
		const q = this.submittedSearchQuery;
		if (
			!q ||
			this.isSearching ||
			this.isLoadingMore ||
			!this.hasMoreSearchResults
		) {
			return;
		}
		const provider = this.searchResultProvider;
		const controller = new AbortController();
		this.searchAbortController = controller;
		this.isLoadingMore = true;
		this.searchError = "";

		try {
			for (
				let attempt = 0;
				attempt < 3 && this.hasMoreSearchResults;
				attempt += 1
			) {
				const requestedPage = this.searchPage + 1;
				const res = await this.chat.engine.searchOnline(q, {
					signal: controller.signal,
					page: requestedPage,
					provider,
				});
				if (controller.signal.aborted || this.submittedSearchQuery !== q)
					return;
				if (res.page < requestedPage) {
					this.hasMoreSearchResults = false;
					return;
				}
				const existingIds = new Set(
					this.searchResults.map((track) => track.id),
				);
				const newTracks = dedupeTracksById(res.tracks)
					.map((t) => ({ ...t, provider: t.provider || provider }))
					.filter((track) => !existingIds.has(track.id));
				this.searchPage = res.page;
				this.hasMoreSearchResults = res.hasMore;
				if (newTracks.length > 0) {
					this.searchResults = [...this.searchResults, ...newTracks];
					return;
				}
			}
		} catch (err) {
			if (
				controller.signal.aborted &&
				err instanceof DOMException &&
				err.name === "AbortError"
			) {
				return;
			}
			if (controller.signal.aborted && controller.signal.reason !== "timeout") {
				return;
			}
			if (this.submittedSearchQuery === q) {
				this.searchError =
					err instanceof Error ? err.message : "加载更多失败，请稍后重试";
			}
		} finally {
			if (this.searchAbortController === controller) {
				this.searchAbortController = null;
				this.isLoadingMore = false;
			}
		}
	}

	// ─── Playlists ───────────────────────────────────────────────────────────

	canManagePlaylist(playlist: PlaylistSummary | null): boolean {
		const user = this.chat.session.currentUser;
		if (
			!playlist ||
			playlist.id === "pl_collective_favorites" ||
			!this.personalPlaylistAuth ||
			!user
		) {
			return false;
		}
		return user.isAdmin || playlist.ownerKey === user.userKey;
	}

	isOwnPlaylist(playlist: PlaylistSummary | null): boolean {
		const user = this.chat.session.currentUser;
		return Boolean(playlist && user && playlist.ownerKey === user.userKey);
	}

	openRequesterProfile(requesterKey: string, requesterName: string): void {
		if (!requesterKey || requesterKey === "system:fallback") return;
		this.chat.engine.openUserProfile({
			userKey: requesterKey,
			name: requesterName || "房友",
		});
	}

	openPlaylistFromPlayer(playlistId?: string): void {
		if (!playlistId) return;
		this.activeTab = "playlist";
		void this.openPlaylistDetail(playlistId, false);
	}

	resolveOwnerAvatar(ownerKey: string, fallbackAvatar?: string): string {
		if (fallbackAvatar) return fallbackAvatar;
		if (!ownerKey) return "";
		const user = this.chat.session.currentUser;
		if (user?.userKey === ownerKey && user.avatar) return user.avatar;
		const online = this.chat.room.onlineMembers.find(
			(m) => m.userKey === ownerKey,
		);
		if (online?.avatar) return online.avatar;
		const mention = this.chat.room.mentionMembers.find(
			(m) => m.userKey === ownerKey,
		);
		if (mention?.avatar) return mention.avatar;
		return "";
	}

	private setPlaylistDetailCache(
		key: string,
		value: { detail: PlaylistDetail; fetchedAt: number },
	): void {
		this.playlistDetailCache.delete(key);
		const capacity = Math.max(
			MAX_PLAYLIST_DETAIL_CACHE,
			this.featuredPlaylists.length +
				this.myPlaylists.length +
				this.membersPlaylists.length +
				5,
		);
		if (this.playlistDetailCache.size >= capacity) {
			const oldest = this.playlistDetailCache.keys().next().value;
			if (oldest !== undefined) this.playlistDetailCache.delete(oldest);
		}
		this.playlistDetailCache.set(key, value);
	}

	invalidatePlaylistCaches(playlistId?: string): void {
		this.lastLoadedPlaylistKey = "";
		this.lastLoadedPlaylistAt = 0;
		if (playlistId) {
			for (const key of this.playlistDetailCache.keys()) {
				if (key.includes(`|${playlistId}|`)) {
					this.playlistDetailCache.delete(key);
				}
			}
			for (const key of this.pendingPlaylistDetails.keys()) {
				if (key.includes(`|${playlistId}|`)) {
					this.pendingPlaylistDetails.delete(key);
					this.pendingPlaylistProgress.delete(key);
				}
			}
		} else {
			this.playlistDetailCache.clear();
			this.pendingPlaylistDetails.clear();
			this.pendingPlaylistProgress.clear();
		}
	}

	private invalidatePlaylistDetailEntries(
		room: string,
		auth: string,
		playlistId: string,
	): void {
		const prefix = `${room}|${auth}|${playlistId}|`;
		for (const key of this.playlistDetailCache.keys()) {
			if (key.startsWith(prefix)) this.playlistDetailCache.delete(key);
		}
		for (const key of this.pendingPlaylistDetails.keys()) {
			if (key.startsWith(prefix)) {
				this.pendingPlaylistDetails.delete(key);
				this.pendingPlaylistProgress.delete(key);
			}
		}
	}

	async loadPlaylists(force = false): Promise<void> {
		if (!this.chatServerUrl) return;
		const auth = this.personalPlaylistAuth;
		const authSeg = playlistAuthKey(auth);
		const cacheKey = `${this.roomId}|${authSeg}|${this.chat.music.playlistRefreshSeq}`;
		if (
			!force &&
			this.lastLoadedPlaylistKey === cacheKey &&
			Date.now() - this.lastLoadedPlaylistAt < PLAYLIST_CACHE_TTL_MS
		) {
			return;
		}
		this.isLoadingPlaylists = true;
		this.playlistsError = "";
		try {
			const res = await fetchRoomPlaylists(
				this.chatServerUrl,
				this.roomId,
				auth,
			);
			if (authSeg !== playlistAuthKey(this.personalPlaylistAuth)) return;
			const now = Date.now();
			const allSummaries = [...res.featured, ...res.mine, ...res.members];
			const nextSigs = new Map<string, string>();
			const snapshotKey = `${authSeg}#${allSummaries
				.map(
					(p) =>
						`${p.id}:${p.updatedAt ?? 0}:${p.trackCount}:${p.isFeatured}:${p.isFallback}:${p.isPublic}`,
				)
				.join("|")}#${JSON.stringify(res.rotation ?? null)}`;

			for (const p of allSummaries) {
				const sig = `${p.updatedAt ?? 0}:${p.trackCount}:${p.title}`;
				nextSigs.set(p.id, sig);
				const prevSig = this.lastPlaylistSummarySigs.get(p.id);
				if (prevSig !== undefined && prevSig !== sig) {
					this.invalidatePlaylistDetailEntries(this.roomId, authSeg, p.id);
				}
			}
			for (const oldId of this.lastPlaylistSummarySigs.keys()) {
				if (!nextSigs.has(oldId)) {
					this.invalidatePlaylistDetailEntries(this.roomId, authSeg, oldId);
				}
			}
			this.lastPlaylistSummarySigs = nextSigs;
			const summaryChanged = snapshotKey !== this.lastRoomPlaylistSnapshot;
			this.lastRoomPlaylistSnapshot = snapshotKey;

			if (summaryChanged) {
				this.featuredPlaylists = res.featured;
				this.myPlaylists = res.mine;
				this.membersPlaylists = res.members;
				this.rotation = res.rotation ?? null;
			}
			if (res.details) {
				for (const [pid, detail] of Object.entries(res.details)) {
					this.setPlaylistDetailCache(`${this.roomId}|${authSeg}|${pid}|`, {
						detail,
						fetchedAt: now,
					});
				}
			}
			this.lastLoadedPlaylistKey = cacheKey;
			this.lastLoadedPlaylistAt = now;
			if (this.selectedPlaylist && summaryChanged) {
				const stillExists = allSummaries.find(
					(p) => p.id === this.selectedPlaylist?.id,
				);
				if (stillExists) {
					this.selectedPlaylist = {
						...this.selectedPlaylist,
						isFeatured: stillExists.isFeatured,
						isFallback: stillExists.isFallback,
						isPublic: stillExists.isPublic,
					};
				} else if (this.lastPlaylistSummarySigs.has(this.selectedPlaylist.id)) {
					this.selectedPlaylist = null;
					this.isLoadingPlaylistDetail = false;
					this.playlistTrackFilter = "";
				}
			}
		} catch (err) {
			if (authSeg === playlistAuthKey(this.personalPlaylistAuth)) {
				this.playlistsError =
					err instanceof Error ? err.message : "加载歌单列表失败";
			}
		} finally {
			if (authSeg === playlistAuthKey(this.personalPlaylistAuth)) {
				this.isLoadingPlaylists = false;
			}
		}
	}

	async getOrFetchPlaylistDetail(
		playlistId: string,
		auth: PlaylistAuth | undefined,
		force = false,
		filterUser?: string,
		onPartial?: (detail: PlaylistDetail) => void,
	): Promise<PlaylistDetail> {
		const detailKey = `${this.roomId}|${playlistAuthKey(auth)}|${playlistId}|${filterUser || ""}`;
		if (!force) {
			const cached = this.playlistDetailCache.get(detailKey);
			if (cached && Date.now() - cached.fetchedAt < PLAYLIST_CACHE_TTL_MS) {
				return cached.detail;
			}
			const pending = this.pendingPlaylistDetails.get(detailKey);
			if (pending) {
				const progress = this.pendingPlaylistProgress.get(detailKey);
				if (onPartial && progress) {
					progress.listeners.add(onPartial);
					if (progress.latest) onPartial(progress.latest);
					try {
						return await pending;
					} finally {
						progress.listeners.delete(onPartial);
					}
				}
				return pending;
			}
		}

		const progress = {
			listeners: new Set<(detail: PlaylistDetail) => void>(),
			latest: undefined as PlaylistDetail | undefined,
		};
		if (onPartial) progress.listeners.add(onPartial);
		const task = fetchPlaylistDetail(
			this.chatServerUrl,
			this.roomId,
			playlistId,
			auth,
			filterUser,
			(partial) => {
				progress.latest = partial;
				for (const listener of progress.listeners) listener(partial);
			},
		).then((detail) => {
			if (this.pendingPlaylistDetails.get(detailKey) === task) {
				this.setPlaylistDetailCache(detailKey, {
					detail,
					fetchedAt: Date.now(),
				});
			}
			return detail;
		});
		this.pendingPlaylistDetails.set(detailKey, task);
		this.pendingPlaylistProgress.set(detailKey, progress);
		try {
			return await task;
		} finally {
			if (this.pendingPlaylistDetails.get(detailKey) === task) {
				this.pendingPlaylistDetails.delete(detailKey);
				this.pendingPlaylistProgress.delete(detailKey);
			}
		}
	}

	cancelPlaylistDetailPrefetch(): void {
		if (this.playlistHoverTimer !== null) {
			window.clearTimeout(this.playlistHoverTimer);
			this.playlistHoverTimer = null;
		}
	}

	schedulePlaylistDetailPrefetch(playlistId: string): void {
		if (!this.chatServerUrl || !playlistId) return;
		this.cancelPlaylistDetailPrefetch();
		const auth = this.personalPlaylistAuth;
		const authSeg = playlistAuthKey(auth);
		const detailKey = `${this.roomId}|${authSeg}|${playlistId}|`;
		const cached = this.playlistDetailCache.get(detailKey);
		if (cached && Date.now() - cached.fetchedAt < PLAYLIST_CACHE_TTL_MS) return;
		if (this.pendingPlaylistDetails.has(detailKey)) return;

		this.playlistHoverTimer = window.setTimeout(() => {
			this.playlistHoverTimer = null;
			void this.getOrFetchPlaylistDetail(playlistId, auth).catch(() => {});
		}, 180);
	}

	private findPlaylistSummary(playlistId: string): PlaylistSummary | undefined {
		return (
			this.featuredPlaylists.find((p) => p.id === playlistId) ??
			this.myPlaylists.find((p) => p.id === playlistId) ??
			this.membersPlaylists.find((p) => p.id === playlistId)
		);
	}

	private syncDetailFlags(detail: PlaylistDetail): PlaylistDetail {
		const inFeatured = this.featuredPlaylists.some((p) => p.id === detail.id);
		const inFallback = [
			...this.featuredPlaylists,
			...this.myPlaylists,
			...this.membersPlaylists,
		].some((p) => p.id === detail.id && p.isFallback);
		return {
			...detail,
			isFeatured: inFeatured || Boolean(detail.isFeatured),
			isFallback: inFallback || Boolean(detail.isFallback),
		};
	}

	async openPlaylistDetail(
		playlistId: string,
		force = false,
		initialSummary?: Partial<PlaylistSummary> | PlaylistDetail,
		filterUser?: string,
	): Promise<void> {
		if (!this.chatServerUrl) return;
		const isNewPlaylist = this.selectedPlaylist?.id !== playlistId;
		if (isNewPlaylist) this.showPlaylistMoreMenu = false;
		const requestSeq = ++this.playlistDetailRequestSeq;
		this.cancelPlaylistDetailPrefetch();
		const auth = this.personalPlaylistAuth;
		const authSeg = playlistAuthKey(auth);
		const detailKey = `${this.roomId}|${authSeg}|${playlistId}|${filterUser || ""}`;

		if (!force) {
			const cached = this.playlistDetailCache.get(detailKey);
			if (cached && Date.now() - cached.fetchedAt < PLAYLIST_CACHE_TTL_MS) {
				this.selectedPlaylist = this.syncDetailFlags(cached.detail);
				this.isLoadingPlaylistDetail = false;
				if (isNewPlaylist) this.playlistTrackFilter = "";
				this.confirmDeletePlaylistId = "";
				this.playlistsError = "";
				return;
			}
		}

		const existing =
			this.selectedPlaylist?.id === playlistId
				? this.selectedPlaylist
				: undefined;
		const summaryFromList = this.findPlaylistSummary(playlistId);
		const baseSummary = initialSummary ?? existing ?? summaryFromList;
		const existingTracks =
			existing?.tracks ??
			this.playlistDetailCache.get(detailKey)?.detail?.tracks ??
			[];

		this.selectedPlaylist = this.syncDetailFlags({
			...existing,
			id: playlistId,
			ownerKey: baseSummary?.ownerKey ?? "",
			ownerName: baseSummary?.ownerName ?? "",
			ownerAvatar: baseSummary?.ownerAvatar,
			title: baseSummary?.title || "歌单",
			subtitle: baseSummary?.subtitle,
			platform: baseSummary?.platform || "external",
			sourceUrl: baseSummary?.sourceUrl || "",
			coverUrl: baseSummary?.coverUrl || "",
			creator: baseSummary?.creator || "",
			trackCount: baseSummary?.trackCount ?? existingTracks.length,
			retrievalMode: baseSummary?.retrievalMode ?? "full",
			isPublic: baseSummary?.isPublic ?? true,
			isFeatured: baseSummary?.isFeatured ?? false,
			isFallback: baseSummary?.isFallback ?? false,
			isSystemProtected: baseSummary?.isSystemProtected ?? false,
			createdAt: baseSummary?.createdAt ?? Date.now(),
			updatedAt: baseSummary?.updatedAt ?? Date.now(),
			tracks: existingTracks,
		});

		this.isLoadingPlaylistDetail = true;
		this.playlistsError = "";
		this.confirmDeletePlaylistId = "";
		if (isNewPlaylist) this.playlistTrackFilter = "";

		try {
			const detail = await this.getOrFetchPlaylistDetail(
				playlistId,
				auth,
				force,
				filterUser,
				(partial) => {
					if (
						isNewPlaylist &&
						existingTracks.length === 0 &&
						requestSeq === this.playlistDetailRequestSeq &&
						this.selectedPlaylist?.id === playlistId
					) {
						this.selectedPlaylist = this.syncDetailFlags(partial);
					}
				},
			);
			if (
				requestSeq === this.playlistDetailRequestSeq &&
				this.selectedPlaylist?.id === playlistId
			) {
				this.selectedPlaylist = this.syncDetailFlags(detail);
				this.playlistsError = "";
			}
		} catch (err) {
			if (
				requestSeq === this.playlistDetailRequestSeq &&
				this.selectedPlaylist?.id === playlistId
			) {
				const msg = err instanceof Error ? err.message : "加载歌单详情失败";
				this.playlistsError = msg;
				this.chat.session.showNotice(msg, "error");
			}
		} finally {
			if (
				requestSeq === this.playlistDetailRequestSeq &&
				this.selectedPlaylist?.id === playlistId
			) {
				this.isLoadingPlaylistDetail = false;
			}
		}
	}

	async handleImportSubmit(overrideOptions?: {
		type?: "playlist" | "user";
		platform?: string;
	}): Promise<void> {
		const auth = this.personalPlaylistAuth;
		if (!auth) {
			this.chat.session.openAuthModal();
			return;
		}
		const raw = this.importInput.trim();
		if (!raw) {
			this.importError = "请粘贴歌单链接或分享文本";
			return;
		}
		this.isImportingPlaylist = true;
		this.importError = "";
		this.importStatusText = "";
		this.pendingUserImport = null;
		this.pendingAmbiguousImport = null;
		try {
			const resolved = await resolvePlaylistFromPlaylistOut(
				this.playlistOutApiUrl,
				raw,
				overrideOptions,
			);
			if (this.personalPlaylistAuth !== auth) return;
			if (resolved.kind === "ambiguous") {
				this.pendingAmbiguousImport = {
					query: resolved.query,
					candidates: resolved.candidates,
				};
				return;
			}
			if (resolved.kind === "user") {
				this.pendingUserImport = {
					platform: resolved.platform,
					nickname: resolved.nickname,
					playlists: resolved.playlists,
				};
				return;
			}
			const saved = await saveImportedPlaylist(
				this.chatServerUrl,
				this.roomId,
				auth,
				resolved.payload,
			);
			if (this.personalPlaylistAuth !== auth) return;
			this.importInput = "";
			if (resolved.retrievalMessage) {
				this.importStatusText = resolved.retrievalMessage;
			}
			this.chat.session.showNotice(
				saved.updatedExisting
					? `已同步更新歌单《${saved.playlist.title}》`
					: `已导入歌单《${saved.playlist.title}》`,
				"success",
			);
			this.invalidatePlaylistCaches(saved.playlist.id);
			void this.loadPlaylists(true);
			void this.openPlaylistDetail(saved.playlist.id, true, saved.playlist);
		} catch (err) {
			this.importError = err instanceof Error ? err.message : "歌单导入失败";
			this.chat.session.showNotice(this.importError, "error");
		} finally {
			this.isImportingPlaylist = false;
		}
	}

	async handleImportUserCandidate(
		candidate: UserPlaylistCandidate,
	): Promise<void> {
		const auth = this.personalPlaylistAuth;
		if (!auth) return;
		this.isImportingPlaylist = true;
		this.importError = "";
		this.importStatusText = "";
		try {
			const parsed = await fetchPlaylistByUrlFromPlaylistOut(
				this.playlistOutApiUrl,
				candidate.sourceUrl,
				candidate.platform,
			);
			if (this.personalPlaylistAuth !== auth) return;
			const saved = await saveImportedPlaylist(
				this.chatServerUrl,
				this.roomId,
				auth,
				parsed.payload,
			);
			if (this.personalPlaylistAuth !== auth) return;
			this.pendingUserImport = null;
			this.importInput = "";
			if (parsed.retrievalMessage) {
				this.importStatusText = parsed.retrievalMessage;
			}
			this.chat.session.showNotice(
				`已导入歌单《${saved.playlist.title}》`,
				"success",
			);
			this.invalidatePlaylistCaches(saved.playlist.id);
			void this.loadPlaylists(true);
			void this.openPlaylistDetail(saved.playlist.id, true, saved.playlist);
		} catch (err) {
			this.importError =
				err instanceof Error ? err.message : "拉取选定歌单失败";
			this.chat.session.showNotice(this.importError, "error");
		} finally {
			this.isImportingPlaylist = false;
		}
	}

	async handleRefreshPlaylist(playlist: PlaylistSummary): Promise<void> {
		const auth = this.personalPlaylistAuth;
		if (
			!auth ||
			playlist.id === "pl_collective_favorites" ||
			!this.canManagePlaylist(playlist) ||
			this.isRefreshingPlaylistId
		) {
			return;
		}
		this.isRefreshingPlaylistId = playlist.id;
		try {
			const fresh = await fetchPlaylistByUrlFromPlaylistOut(
				this.playlistOutApiUrl,
				playlist.sourceUrl,
				playlist.platform !== "external" ? playlist.platform : undefined,
			);
			if (this.personalPlaylistAuth !== auth) return;
			const updated = await refreshSavedPlaylist(
				this.chatServerUrl,
				this.roomId,
				auth,
				playlist.id,
				fresh.payload,
			);
			if (this.personalPlaylistAuth !== auth) return;
			this.invalidatePlaylistCaches(playlist.id);
			await this.loadPlaylists(true);
			if (this.selectedPlaylist?.id === playlist.id) {
				await this.openPlaylistDetail(playlist.id, true, updated);
			}
			if (this.personalPlaylistAuth !== auth) return;
			this.chat.session.showNotice(
				`已刷新《${updated.title}》（共 ${updated.trackCount} 首）`,
				"success",
			);
		} catch (err) {
			this.chat.session.showNotice(
				err instanceof Error ? err.message : "刷新歌单失败",
				"error",
			);
		} finally {
			this.isRefreshingPlaylistId = "";
		}
	}

	async handleTogglePlaylistFlag(
		playlist: PlaylistSummary,
		flag: "isPublic" | "isFeatured",
	): Promise<void> {
		const auth = this.personalPlaylistAuth;
		if (!auth || this.isUpdatingFlagsId) return;
		if (flag === "isPublic" && !this.canManagePlaylist(playlist)) return;
		if (flag !== "isPublic" && !this.chat.session.currentUser?.isAdmin) return;
		this.isUpdatingFlagsId = playlist.id;
		try {
			const nextFlags =
				flag === "isPublic"
					? { isPublic: !playlist.isPublic }
					: { isFeatured: !playlist.isFeatured };
			const updated = await updatePlaylistFlags(
				this.chatServerUrl,
				this.roomId,
				auth,
				playlist.id,
				nextFlags,
			);
			if (this.selectedPlaylist?.id === updated.id) {
				this.selectedPlaylist = {
					...this.selectedPlaylist,
					isPublic: updated.isPublic,
					isFeatured: updated.isFeatured,
					isFallback: updated.isFallback,
					updatedAt: updated.updatedAt,
				};
			}
			this.invalidatePlaylistCaches(playlist.id);
			await this.loadPlaylists(true);
			if (flag === "isPublic") {
				this.chat.session.showNotice(
					updated.isPublic
						? `已共享《${updated.title}》到共享歌单`
						: `已取消共享《${updated.title}》`,
					"success",
				);
			} else if (flag === "isFeatured") {
				this.chat.session.showNotice(
					updated.isFeatured
						? `已将《${updated.title}》设为房间精选`
						: `已取消《${updated.title}》的房间精选`,
					"success",
				);
			}
		} catch (err) {
			this.chat.session.showNotice(
				err instanceof Error ? err.message : "更新歌单权限失败",
				"error",
			);
		} finally {
			this.isUpdatingFlagsId = "";
		}
	}

	async handleDeletePlaylist(playlist: PlaylistSummary): Promise<void> {
		const auth = this.personalPlaylistAuth;
		if (
			!auth ||
			!this.canManagePlaylist(playlist) ||
			this.isDeletingPlaylistId
		) {
			return;
		}
		if (this.confirmDeletePlaylistId !== playlist.id) {
			this.confirmDeletePlaylistId = playlist.id;
			if (this.confirmDeleteTimer !== null) {
				window.clearTimeout(this.confirmDeleteTimer);
			}
			this.confirmDeleteTimer = window.setTimeout(() => {
				this.confirmDeletePlaylistId = "";
				this.confirmDeleteTimer = null;
			}, 3500);
			return;
		}
		if (this.confirmDeleteTimer !== null) {
			window.clearTimeout(this.confirmDeleteTimer);
			this.confirmDeleteTimer = null;
		}
		this.isDeletingPlaylistId = playlist.id;
		try {
			await deleteSavedPlaylist(
				this.chatServerUrl,
				this.roomId,
				auth,
				playlist.id,
			);
			this.confirmDeletePlaylistId = "";
			if (this.selectedPlaylist?.id === playlist.id) {
				this.selectedPlaylist = null;
				this.playlistTrackFilter = "";
			}
			this.invalidatePlaylistCaches(playlist.id);
			await this.loadPlaylists(true);
			this.chat.session.showNotice(
				`已删除歌单《${playlist.title}》`,
				"success",
			);
		} catch (err) {
			this.chat.session.showNotice(
				err instanceof Error ? err.message : "删除歌单失败",
				"error",
			);
		} finally {
			this.isDeletingPlaylistId = "";
		}
	}

	async handleRandomPlayFromPlaylist(detail: PlaylistDetail): Promise<void> {
		if (!this.chat.session.currentUser) {
			this.chat.session.openAuthModal();
			return;
		}
		if (this.isRandomizing) return;
		try {
			await this.chat.engine.randomEnqueue(detail.id);
		} catch (error) {
			console.warn("Unable to request a random song", error);
			this.chat.session.showNotice("随机点歌请求未能发出，请重试", "error");
		}
	}

	handleFilterCollective(
		userKey: string,
		scrollEl?: HTMLDivElement | null,
	): void {
		this.showCollectiveUserDropdown = false;
		if (this.collectiveFilterUserKey === userKey) return;
		this.collectiveFilterUserKey = userKey;
		if (scrollEl) scrollEl.scrollTop = 0;
		void this.openPlaylistDetail(
			"pl_collective_favorites",
			true,
			undefined,
			userKey,
		);
	}

	// ─── Rotation Settings Modal ─────────────────────────────────────────────

	closeRotationSettings(): void {
		if (this.rotationSaving) return;
		this.rotationExpanded = false;
		this.rotationRequestSeq++;
	}

	async loadRotationSettings(): Promise<void> {
		const request = ++this.rotationRequestSeq;
		const requestedRoom = this.roomId;
		const requestedServer = this.chatServerUrl;
		this.rotationLoading = true;
		this.rotationLoadError = "";
		this.rotationError = "";
		try {
			if (!requestedServer) throw new Error("聊天室尚未连接，请稍后重试");
			const result = await fetchRoomPlaylists(requestedServer, requestedRoom, {
				kind: "waline",
				token: this.chat.session.walineToken,
			});
			if (
				request !== this.rotationRequestSeq ||
				!this.rotationExpanded ||
				this.roomId !== requestedRoom ||
				this.chatServerUrl !== requestedServer
			) {
				return;
			}
			if (!result.rotation) throw new Error("未能获取轮播设置，请重试");
			this.rotation = result.rotation;
			this.rotationMode = result.rotation.mode;
			this.rotationPlaylistIds = normalizeRotationPlaylistIds(result.rotation);
			this.rotationChoices = [
				...new Map(
					[...result.featured, ...result.mine, ...result.members]
						.filter((playlist) => playlist.isPublic && playlist.trackCount > 0)
						.map((playlist) => [playlist.id, playlist]),
				).values(),
			];
		} catch (error) {
			if (
				request === this.rotationRequestSeq &&
				this.rotationExpanded &&
				this.roomId === requestedRoom &&
				this.chatServerUrl === requestedServer
			) {
				this.rotationLoadError =
					error instanceof Error ? error.message : "加载轮播设置失败，请重试";
			}
		} finally {
			if (request === this.rotationRequestSeq) this.rotationLoading = false;
		}
	}

	openRotationSettings(): void {
		if (this.rotationSaving) return;
		if (!this.chat.session.currentUser || !this.isWalineLoggedIn) {
			this.chat.session.openAuthModal();
			return;
		}
		this.rotationDialogRoom = this.roomId;
		this.rotationDialogServer = this.chatServerUrl;
		this.rotationExpanded = true;
		this.rotationPlaylistSearch = "";
		void this.loadRotationSettings();
	}

	toggleRotationPlaylist(playlistId: string): void {
		if (this.rotationSaving) return;
		this.rotationPlaylistIds = this.rotationPlaylistIds.includes(playlistId)
			? this.rotationPlaylistIds.filter((id) => id !== playlistId)
			: [...this.rotationPlaylistIds, playlistId];
	}

	async handleSaveRotation(): Promise<void> {
		if (
			this.rotationSaving ||
			this.rotationLoading ||
			this.rotationLoadError ||
			this.roomId !== this.rotationDialogRoom ||
			this.chatServerUrl !== this.rotationDialogServer ||
			!this.canSaveRotation ||
			!this.isWalineLoggedIn
		) {
			return;
		}
		const selectedIds = this.validSelectedRotationIds;
		const setting: RoomRotation =
			this.rotationMode === "playlist"
				? {
						mode: "playlist",
						playlistIds: selectedIds,
						playlistId: selectedIds[0],
					}
				: { mode: this.rotationMode };
		this.rotationSaving = true;
		this.rotationError = "";
		try {
			this.rotation = await saveRoomRotation(
				this.chatServerUrl,
				this.roomId,
				{ kind: "waline", token: this.chat.session.walineToken },
				setting,
			);
			this.rotationExpanded = false;
			await this.loadPlaylists(true);
			this.chat.session.showNotice("已保存本房间的轮播设置", "success");
		} catch (error) {
			this.rotationError =
				error instanceof Error ? error.message : "保存失败，请重试";
		} finally {
			this.rotationSaving = false;
		}
	}

	// ─── History ─────────────────────────────────────────────────────────────

	async loadHistoryPage(
		tab: "all" | "request" | "rotation",
		isNextPage = false,
	): Promise<void> {
		if (isNextPage) {
			if (tab === "all") {
				if (this.isAllHistoryLoadingMore || !this.allHistoryHasMore) return;
				this.isAllHistoryLoadingMore = true;
			} else if (tab === "request") {
				if (this.isRequestHistoryLoadingMore || !this.requestHistoryHasMore) {
					return;
				}
				this.isRequestHistoryLoadingMore = true;
			} else {
				if (this.isRotationHistoryLoadingMore || !this.rotationHistoryHasMore) {
					return;
				}
				this.isRotationHistoryLoadingMore = true;
			}
		} else {
			if (tab === "all") this.isAllHistoryLoading = true;
			else if (tab === "request") this.isRequestHistoryLoading = true;
			else this.isRotationHistoryLoading = true;
		}

		const seq = ++this.historyReqSeq;
		const currentList =
			tab === "all"
				? this.pagedAllHistory
				: tab === "request"
					? this.pagedRequestHistory
					: this.pagedRotationHistory;
		const offset = isNextPage ? currentList.length : 0;

		try {
			const res = await fetchMusicHistory(this.chatServerUrl, {
				roomId: this.roomId,
				type: tab,
				sort: this.historySort,
				requesterKey:
					tab !== "rotation" ? this.selectedRequesterKey : undefined,
				offset,
				limit: 100,
			});

			if (seq !== this.historyReqSeq) return;

			if (res?.ok && Array.isArray(res.items)) {
				if (tab === "all") {
					this.allHistoryTotal = res.total;
					this.allHistoryHasMore = res.hasMore;
					if (isNextPage) {
						const existingIds = new Set(
							this.pagedAllHistory.map((e) => e.track.id),
						);
						const newItems = res.items.filter(
							(e) => !existingIds.has(e.track.id),
						);
						this.pagedAllHistory = [...this.pagedAllHistory, ...newItems];
					} else {
						this.pagedAllHistory = res.items;
					}
				} else if (tab === "request") {
					this.requestHistoryTotal = res.total;
					this.requestHistoryHasMore = res.hasMore;
					if (isNextPage) {
						const existingIds = new Set(
							this.pagedRequestHistory.map((e) => e.track.id),
						);
						const newItems = res.items.filter(
							(e) => !existingIds.has(e.track.id),
						);
						this.pagedRequestHistory = [
							...this.pagedRequestHistory,
							...newItems,
						];
					} else {
						this.pagedRequestHistory = res.items;
					}
				} else {
					this.rotationHistoryTotal = res.total;
					this.rotationHistoryHasMore = res.hasMore;
					if (isNextPage) {
						const existingIds = new Set(
							this.pagedRotationHistory.map((e) => e.track.id),
						);
						const newItems = res.items.filter(
							(e) => !existingIds.has(e.track.id),
						);
						this.pagedRotationHistory = [
							...this.pagedRotationHistory,
							...newItems,
						];
					} else {
						this.pagedRotationHistory = res.items;
					}
				}
			}
		} catch (err) {
			console.warn("[MusicPanel] 加载历史记录失败:", err);
		} finally {
			if (seq === this.historyReqSeq) {
				if (tab === "all") {
					this.isAllHistoryLoading = false;
					this.isAllHistoryLoadingMore = false;
				} else if (tab === "request") {
					this.isRequestHistoryLoading = false;
					this.isRequestHistoryLoadingMore = false;
				} else {
					this.isRotationHistoryLoading = false;
					this.isRotationHistoryLoadingMore = false;
				}
			}
		}
	}

	switchHistoryFilter(
		filter: "all" | "request" | "rotation",
		requesterKey = "",
		scrollEl?: HTMLDivElement | null,
	): void {
		if (
			this.historyFilterType === filter &&
			this.selectedRequesterKey === requesterKey
		) {
			return;
		}
		this.historyFilterType = filter;
		this.selectedRequesterKey = requesterKey;
		if (scrollEl) scrollEl.scrollTop = 0;
		void this.loadHistoryPage(filter, false);
	}

	// ─── Reactive Sync Helpers (called by MusicPanel.svelte $effects) ────────

	syncAudioElement(element: HTMLAudioElement | null): (() => void) | undefined {
		if (!element) return undefined;
		const controller = untrack(
			() =>
				new RoomAudioPlayer(element, {
					now: () => this.chat.music.serverNow(),
					status: (status, intent, diagnostic) => {
						this.audioStatus = status;
						this.listenIntent = intent;
						this.isListening = intent && status !== "error";
						this.chat.music.localAudioDiagnostic = diagnostic;
						this.updateMediaSessionMetadata();
					},
					error: (uid, revision) =>
						this.chat.engine.reportError(uid, revision ?? 0),
					ended: (uid) => this.chat.engine.trackEnded(uid),
					duration: (uid, duration) => {
						this.localDuration = duration;
						this.chat.engine.reportDuration(uid, duration);
					},
				}),
		);
		this.player = controller;
		untrack(() => {
			controller.setVolume(this.volume);
			controller.setTrack(this.currentPlay);
			if (this.shouldInitialListen) {
				if (typeof window !== "undefined") {
					window.dispatchEvent(new CustomEvent("lx-chat-music-preview-stop"));
				}
				this.hasJoinedAudio = true;
				controller.listen();
			}
		});
		return () => {
			controller.destroy();
			if (this.player === controller) this.player = undefined;
		};
	}

	syncCurrentPlayToPlayer(): void {
		const active = this.currentPlay;
		void this.listenIntent;
		void this.roomId;
		if (!this.player) return;
		const controller = this.player;
		const next = this.chat.music.musicState?.next ?? null;
		const loudness = this.volume;
		untrack(() => {
			controller.setVolume(loudness);
			controller.setTrack(active);
			controller.preloadNext(next);
		});
		if (!active) {
			this.roomElapsed = 0;
			this.localDuration = 0;
			void this.loadLyricsForUrl();
			return;
		}
		if (active.uid !== this.lastPlayUid) {
			this.lastPlayUid = active.uid;
			this.coverLoadFailed = false;
			this.localDuration = active.durationSec;
			this.roomElapsed = this.computeExpectedElapsed();
			this.lastUserScrollAt = 0;
			void this.loadLyricsForUrl(this.resolveLyricUrl(active.track));
			const autoListen =
				this.pendingAutoUnmuteTrackId &&
				(this.pendingAutoUnmuteTrackId === active.track.id ||
					this.pendingAutoUnmuteTrackId.startsWith("ext:")) &&
				Date.now() - this.pendingAutoUnmuteAt < 30_000 &&
				active.requesterKey === this.chat.session.currentUser?.userKey;
			if (autoListen) {
				this.pendingAutoUnmuteTrackId = "";
				this.startOrResumeAudio();
			}
		}
		// 首次状态包可能还没带 lrcUrl；等地址可用后补拉一次，避免一直停在「暂无同步歌词」。
		const lyricUrl = this.resolveLyricUrl(active.track);
		if (
			lyricUrl &&
			this.lyricsStatus === "empty" &&
			this.lastLyricsUrl !== lyricUrl
		) {
			this.lastLyricsUrl = lyricUrl;
			void this.loadLyricsForUrl(lyricUrl);
		}
		this.updateMediaSessionMetadata();
	}

	syncUserFavorites(): (() => void) | undefined {
		const user = this.chat.session.currentUser;
		const userKey = user?.userKey || "";
		if (!userKey || !this.chatServerUrl) {
			this.userFavoritedTrackIds = new Set();
			this.userFavoritedTitleArtists = new Set();
			return undefined;
		}
		let cancelled = false;
		const token =
			this.chat.session.walineToken ||
			(user?.authType === "guest" ? readStoredGuestToken() : "");
		const authKind = user?.authType === "guest" ? "guest" : "waline";

		void fetchUserFavoriteKeys({
			chatServerUrl: this.chatServerUrl,
			token,
			authKind,
			userKey,
		})
			.then((res) => {
				if (cancelled || !res?.ok) return;
				this.userFavoritedTrackIds = new Set(res.trackIds || []);
				this.userFavoritedTitleArtists = new Set(res.titleArtists || []);
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}

	syncCurrentTrackFavoriteStatus(): (() => void) | undefined {
		const track = this.currentPlay?.track;
		const trackId = track?.id;
		const user = this.chat.session.currentUser;
		const userKey = user?.userKey || "";
		if (!track || !this.chatServerUrl) {
			this.isCurrentFavorited = false;
			this.currentFavCount = 0;
			return undefined;
		}
		this.isCurrentFavorited = this.isTrackFavorited(track);

		let cancelled = false;
		const token =
			this.chat.session.walineToken ||
			(user?.authType === "guest" ? readStoredGuestToken() : "");
		void fetchFavoriteTrackStatus({
			chatServerUrl: this.chatServerUrl,
			token,
			trackId: trackId || "",
			userKey,
		})
			.then((res) => {
				if (cancelled || !res) return;
				if (res.isFavorited) {
					this.isCurrentFavorited = true;
				}
				this.currentFavCount = Number(res.favCount) || 0;
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}

	syncEnqueuingAndSwitching(): void {
		if (this.enqueuingTrackIds.size > 0) {
			const currentId = this.currentPlay?.track.id;
			const currentTa = this.currentPlay?.track
				? getTrackTitleArtistKey(
						this.currentPlay.track.title,
						this.currentPlay.track.artist,
					)
				: "";
			const queuedKeys = new Set<string>();
			for (const item of this.queue) {
				queuedKeys.add(item.track.id);
				if (item.track.sourceId) queuedKeys.add(item.track.sourceId);
				const bare = item.track.id.replace(/^[a-z_]+:/i, "");
				if (bare) queuedKeys.add(bare);
				const ta = getTrackTitleArtistKey(item.track.title, item.track.artist);
				if (ta) queuedKeys.add(ta);
			}
			let changed = false;
			for (const key of this.enqueuingTrackIds) {
				if (
					key === currentId ||
					(currentTa && key === currentTa) ||
					queuedKeys.has(key)
				) {
					this.enqueuingTrackIds.delete(key);
					changed = true;
				}
			}
			if (changed) {
				this.enqueuingTrackIds = new Set(this.enqueuingTrackIds);
			}
		}

		const currentUid = this.currentPlay?.uid;
		if (this.lastHandledPlayUid === undefined) {
			this.lastHandledPlayUid = currentUid;
		} else if (currentUid !== this.lastHandledPlayUid) {
			this.lastHandledPlayUid = currentUid;
			this.clearSwitchingQueue();
		}

		if (
			this.switchingQueueUid &&
			!this.queue.some((item) => item.uid === this.switchingQueueUid)
		) {
			this.clearSwitchingQueue();
		}
	}

	syncExternalRequests(): void {
		const req = this.chat.session.externalPlaylistRequest;
		if (req && req.seq > 0 && req.seq !== this.lastExternalPlaylistSeq) {
			this.lastExternalPlaylistSeq = req.seq;
			if (!this.chat.session.currentUser) {
				this.chat.session.openAuthModal();
			} else {
				this.activeTab = "playlist";
				void this.openPlaylistDetail(req.playlistId, false, req.summary);
			}
		}

		const fb = this.chat.music.fallbackSearch;
		if (fb && fb.seq !== this.lastFallbackSearchSeq) {
			this.lastFallbackSearchSeq = fb.seq;
			this.searchQuery = fb.query;
			this.switchMusicTab("search");
			void this.runSearch(fb.query, false, "qq");
		}
	}

	syncPlaylistAuthReset(): void {
		const key = playlistAuthKey(this.personalPlaylistAuth);
		if (this.displayedPlaylistAuthKey === key) return;
		this.displayedPlaylistAuthKey = key;
		this.myPlaylists = [];
		this.selectedPlaylist = null;
		this.isLoadingPlaylistDetail = false;
		this.isLoadingPlaylists = false;
		this.playlistDetailRequestSeq++;
		this.invalidatePlaylistCaches();
	}

	syncPlaylistFilterDebounce(): void {
		const raw = this.playlistTrackFilter;
		if (this.playlistFilterTimer !== null) {
			window.clearTimeout(this.playlistFilterTimer);
			this.playlistFilterTimer = null;
		}
		if (!raw.trim()) {
			this.debouncedPlaylistFilter = "";
			return;
		}
		this.playlistFilterTimer = window.setTimeout(() => {
			this.playlistFilterTimer = null;
			this.debouncedPlaylistFilter = raw;
		}, 120);
	}

	syncSearchClearWhenEmpty(): void {
		if (!this.searchQuery.trim()) {
			this.searchAbortController?.abort();
			this.searchAbortController = null;
			this.submittedSearchQuery = "";
			this.searchResults = [];
			this.searchPage = 1;
			this.hasMoreSearchResults = false;
			this.isSearching = false;
			this.isLoadingMore = false;
			this.searchError = "";
		}
	}

	syncPlaybackStatusToEngine(): void {
		this.chat.engine.handlePlaybackStatusChange({
			isListening: this.isListening,
			audioStatus: this.audioStatus,
			listenIntent: this.listenIntent,
			isMuted: !this.isListening || this.volume <= 0,
			elapsedSec: Math.floor(this.roomElapsed),
			durationSec: this.effectiveDuration,
			canDirectSkip: this.canDirectSkip,
			isSoloCoolingDown: false,
			soloCooldownRemainSec: this.soloCooldownRemainSec,
			hasVotedSkip: this.hasVotedSkip,
			volume: this.volume,
			currentLyric: this.currentLyricText,
			currentLyricTiming: this.currentLyricTiming,
		});
	}

	mountLifecycle(): () => void {
		this.registerMediaSessionHandlers();
		const compactQuery = window.matchMedia(
			"(max-width: 1023px), (pointer: coarse) and (max-width: 1279px)",
		);
		const syncCompactHeader = () => {
			this.isCompactPlaylistHeader = compactQuery.matches;
		};
		syncCompactHeader();
		compactQuery.addEventListener("change", syncCompactHeader);

		const syncRoomClock = () => {
			if (document.hidden) return;
			this.refreshSoloCooldown();
			const currentPlay = this.currentPlay;
			if (!currentPlay) return;

			const expected = this.computeExpectedElapsed();
			const localPos =
				this.player?.position ?? this.chat.music.chatAudio?.currentTime ?? 0;
			if (
				this.audioStatus === "preparing" ||
				currentPlay.phase === "transitioning" ||
				currentPlay.phase === "preparing"
			) {
				this.roomElapsed = 0;
			} else if (
				this.listenIntent &&
				this.audioStatus === "playing" &&
				Number.isFinite(localPos) &&
				localPos > 0 &&
				Math.abs(localPos - expected) <= 4.0
			) {
				this.roomElapsed = localPos;
			} else {
				this.roomElapsed = expected;
			}
			this.syncLyricIndex(this.roomElapsed);
		};
		const roomClock = window.setInterval(syncRoomClock, 250);
		document.addEventListener("visibilitychange", syncRoomClock);

		const handlePointerDown = (e: PointerEvent) => {
			const target = e.target as HTMLElement | null;
			if (
				this.showRequesterFilter &&
				!target?.closest("[data-history-filter-wrap]")
			) {
				this.showRequesterFilter = false;
			}
			if (
				this.showCollectiveUserDropdown &&
				!target?.closest("[data-collective-filter-wrap]")
			) {
				this.showCollectiveUserDropdown = false;
			}
			if (
				this.showPlaylistMoreMenu &&
				!target?.closest("[data-playlist-more-wrap]")
			) {
				this.showPlaylistMoreMenu = false;
			}
			if (
				this.openFavoritersKey &&
				!target?.closest("[data-favoriters-wrap]")
			) {
				this.openFavoritersKey = "";
			}
		};
		const handleKeydown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				if (this.showRequesterFilter) this.showRequesterFilter = false;
				if (this.showCollectiveUserDropdown) {
					this.showCollectiveUserDropdown = false;
				}
				if (this.showPlaylistMoreMenu) this.showPlaylistMoreMenu = false;
				this.openFavoritersKey = "";
			}
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("keydown", handleKeydown);

		return () => {
			compactQuery.removeEventListener("change", syncCompactHeader);
			this.lyricRequest?.abort();
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("keydown", handleKeydown);
			document.removeEventListener("visibilitychange", syncRoomClock);
			window.clearInterval(roomClock);
			this.searchAbortController?.abort();
			this.searchAbortController = null;
			this.cancelTrackLongPress();
			this.cancelPlaylistDetailPrefetch();
			if (this.confirmDeleteTimer !== null) {
				window.clearTimeout(this.confirmDeleteTimer);
			}
			if (this.lyricsScrollHideTimer !== null) {
				window.clearTimeout(this.lyricsScrollHideTimer);
			}
			if (this.playlistFilterTimer !== null) {
				window.clearTimeout(this.playlistFilterTimer);
			}
			if (this.switchingQueueTimer !== null) {
				window.clearTimeout(this.switchingQueueTimer);
				this.switchingQueueTimer = null;
			}
			if (this.shufflingRotationTimer !== null) {
				window.clearTimeout(this.shufflingRotationTimer);
				this.shufflingRotationTimer = null;
			}
			if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
				navigator.mediaSession.playbackState = "none";
				this.unregisterMediaSessionHandlers();
			}
		};
	}
}

const MUSIC_PANEL_CONTEXT_KEY: unique symbol = Symbol(
	"firefly-chat-music-panel-context",
);

export function setMusicPanelContext(
	ctrl: MusicPanelController,
): MusicPanelController {
	return setContext(MUSIC_PANEL_CONTEXT_KEY, ctrl);
}

export function useMusicPanel(): MusicPanelController {
	const ctrl = getContext<MusicPanelController | undefined>(
		MUSIC_PANEL_CONTEXT_KEY,
	);
	if (!ctrl) {
		throw new Error(
			"useMusicPanel() must be called inside a component tree mounted under MusicPanel.",
		);
	}
	return ctrl;
}
