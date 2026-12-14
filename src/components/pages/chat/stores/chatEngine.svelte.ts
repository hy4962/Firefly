import { tick } from "svelte";
import type { InterconnectSite } from "@/types/chatConfig";
import { privateMusic } from "../chatPrivateMusic.svelte";
import { disableChatPush } from "../chatPush";
import { appendTimelineMessage } from "../chatRoomActivity";
import { buildMusicSharePayload, parseLxShareCard } from "../chatShareProtocol";
import {
	countChatStatusCharacters,
	fitsMatrixStatus,
	MAX_CHAT_STATUS_CHARACTERS,
} from "../chatStatus";
import type {
	ChatCustomBadge,
	ChatMentionCandidate,
	ChatMentionEntity,
	ChatMessageRecord,
	ChatOnlineMember,
	ChatProfileDraft,
	ChatReadReceipt,
	ChatRoomActionResult,
	ChatRoomGuestAccess,
	ChatRoomHistoryVisibility,
	ChatRoomJoinRule,
	ChatRoomPowerLevelPatch,
	ChatSessionUser,
	ChatSpectatorRecord,
	ChatUserDetailSeed,
	ImageAttachment,
	PlaylistSummary,
	RotationOffer,
	RotationQueueItem,
} from "../chatTypes";
import { recordMusicEvent, updatePlaybackDiagnostic } from "../musicTrace";
import type { ChatMusicTrack } from "../musicTypes";
import {
	CHAT_SESSION_USER_KEY,
	clearGuestAuth,
	clearStoredChatUser,
	clearWalineAuth,
	consumeUrlWalineToken,
	GUEST_TOKEN_STORAGE_KEY,
	persistStoredChatUser,
	persistWalineCommentMeta,
	readInitialCachedUser,
	readStoredWalineToken,
	resolveCurrentUserEmail,
	resolveInitialAuth,
	syncChatUserToWalineStorage,
} from "../services/auth";
import { isMentionedForUser, normalizeServerUrl } from "../services/format";
import {
	fetchInterconnectSites,
	invalidateUserDetailCache,
	mergeInterconnectSites,
	saveMemberBadges,
	stripSiteSuffix,
} from "../services/identity";
import {
	type MusicSearchResponse,
	searchOnlineMusic,
} from "../services/musicApi";
import { buildWsUrl, type ServerPacket } from "../services/wsClient";
import { getChatAttachmentKind, loadStickerPacks } from "../stickerLoader";
import type { ChatRuntimeConfig } from "./chatContext.svelte";
import type {
	ChatMusicStore,
	MobilePlaybackStatus,
} from "./chatMusicStore.svelte";
import {
	applyMessageRemovalOrRecall,
	type ChatRoomStore,
	type HistoryBuffer,
	mergePrivateRecallMessages,
	mergeRoomMessages,
	uniqueObservers,
} from "./chatRoomStore.svelte";
import {
	type ChatAuthToken,
	type ChatSessionStore,
	isDocumentActivelyVisibleAndFocused,
	isDocumentHidden,
} from "./chatSession.svelte";
import type { ChatThemeStore } from "./chatTheme.svelte";

function createChatRequestId(): string {
	if (typeof crypto !== "undefined") {
		if (typeof crypto.randomUUID === "function") {
			return crypto.randomUUID();
		}
		if (typeof crypto.getRandomValues === "function") {
			const bytes = new Uint8Array(16);
			crypto.getRandomValues(bytes);
			bytes[6] = (bytes[6] & 0x0f) | 0x40;
			bytes[8] = (bytes[8] & 0x3f) | 0x80;
			const hex = Array.from(bytes, (b) =>
				b.toString(16).padStart(2, "0"),
			).join("");
			return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
		}
	}
	return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function getFixedRoleBadge(user: ChatSessionUser): string {
	if (user.isAdmin) return "站长";
	return user.authType === "waline" ? "认证" : "访客";
}

/** 头像一律存 http(s)：mxc:// 只有桥接的 /api/media 代理能渲染，直接塞给 <img> 是空图。 */
function toChatAvatarDisplay(raw: string, chatServerUrl: string): string {
	const value = raw.trim();
	if (!value) return "";
	if (!value.startsWith("mxc://")) return value;
	const base = String(chatServerUrl || "").replace(/\/+$/, "");
	return base ? `${base}/api/media?u=${encodeURIComponent(value)}` : "";
}

export class ChatEngine {
	readonly config: ChatRuntimeConfig;
	readonly theme: ChatThemeStore;
	readonly session: ChatSessionStore;
	readonly room: ChatRoomStore;
	readonly music: ChatMusicStore;

	// Lazily loaded heavy UI modules (shared across any Shell)
	MusicPanelComp: typeof import("../MusicPanel.svelte").default | null =
		$state(null);
	ChatStatsViewComp: typeof import("../ChatStatsView.svelte").default | null =
		$state(null);
	ChatAuthModalComp: typeof import("../ChatAuthModal.svelte").default | null =
		$state(null);
	ChatPollCreateModalComp:
		| typeof import("../ChatPollCreateModal.svelte").default
		| null = $state(null);
	ChatProfileModalComp:
		| typeof import("../ChatProfileModal.svelte").default
		| null = $state(null);
	ChatUserDetailModalComp:
		| typeof import("../ChatUserDetailModal.svelte").default
		| null = $state(null);
	ChatRoomInfoModalComp:
		| typeof import("../ChatRoomInfoModal.svelte").default
		| null = $state(null);
	ChatStatsModalComp: typeof import("../ChatStatsModal.svelte").default | null =
		$state(null);

	pendingOpenPlayerTab = false;
	hasAppMounted = false;

	private ws: WebSocket | null = null;
	private pendingCloseSocket: WebSocket | null = null;
	private reconnectTimer: number | null = null;
	private reconnectAttempt = 0;
	private isUnmounted = false;
	private secondaryStartupDone = false;
	private secondaryStartupTimer: number | null = null;
	private musicPanelLoading = false;

	private lastMarkedServerReadAt = 0;
	private lastMarkedServerReadUid = "";
	private lastReportedAudioKey = "";
	private lastReportedFocusKey = "";
	private lastListenPacket = "";
	private lastListeningState = false;
	private lastPresenceRaw = "";
	private lastMemberDirectoryRaw = "";

	private pendingProfileUpdate: Record<string, unknown> | null = null;
	private profileAuthSocket: WebSocket | null = null;
	private statusResultTimer: ReturnType<typeof setTimeout> | undefined =
		undefined;

	private clockPingSeq = 0;
	private clockBurstRemaining = 0;
	private readonly pendingClockPings: WeakMap<
		WebSocket,
		{ wall: number; monotonic: number; id: number }
	> = new WeakMap();
	private readonly socketHandshakeAuth: WeakMap<WebSocket, string> =
		new WeakMap();

	private roomActionSeq = 0;
	private readonly pendingRoomActions: Map<
		string,
		{
			resolve: (res: ChatRoomActionResult) => void;
			timer: ReturnType<typeof setTimeout>;
		}
	> = new Map();

	private shareRoomRevision = 0;
	private readonly sharingTracks: Set<string> = new Set();
	private readonly shareReceipts: Map<string, (received: boolean) => void> =
		new Map();

	constructor(
		config: ChatRuntimeConfig,
		theme: ChatThemeStore,
		session: ChatSessionStore,
		room: ChatRoomStore,
		music: ChatMusicStore,
	) {
		this.config = config;
		this.theme = theme;
		this.session = session;
		this.room = room;
		this.music = music;
	}

	get effectiveInterconnectSites(): InterconnectSite[] {
		const baseSites = mergeInterconnectSites(
			this.config.interconnectSites,
			this.session.runtimeRemoteSites,
		);
		const memberBadges = new Map<string, ChatCustomBadge[]>();
		let selfAdminBadges: ChatCustomBadge[] | undefined;
		const collectMember = (
			m?: {
				userKey?: string;
				isAdmin?: boolean;
				customBadges?: ChatCustomBadge[];
			} | null,
		) => {
			if (!m?.userKey || !Array.isArray(m.customBadges)) return;
			memberBadges.set(m.userKey, m.customBadges);
			if (m.userKey.startsWith("matrix:")) {
				memberBadges.set(m.userKey.slice(7), m.customBadges);
			} else if (m.userKey.startsWith("@")) {
				memberBadges.set(`matrix:${m.userKey}`, m.customBadges);
			}
			if (m.isAdmin || m.userKey === "waline:1") {
				selfAdminBadges = m.customBadges;
			}
		};
		for (const m of this.room.globalMemberDirectory) collectMember(m);
		for (const m of this.room.roomMentionMembers) collectMember(m);
		for (const m of this.room.onlineMembers) collectMember(m);
		if (this.session.currentUser) collectMember(this.session.currentUser);

		return baseSites.map((site) => {
			const liveBadges = site.isSelf
				? selfAdminBadges
				: site.matrixUserId
					? (memberBadges.get(site.matrixUserId) ??
						memberBadges.get(`matrix:${site.matrixUserId}`))
					: undefined;
			if (liveBadges !== undefined) {
				return { ...site, ownerCustomBadges: liveBadges };
			}
			return site;
		});
	}

	ensureMusicPanelLoaded(): void {
		if (this.MusicPanelComp || this.musicPanelLoading || this.isUnmounted) {
			return;
		}
		this.musicPanelLoading = true;
		void import("../MusicPanel.svelte")
			.then((mod) => {
				if (!this.isUnmounted) {
					this.MusicPanelComp = mod.default;
				}
			})
			.catch((err) => {
				console.error("[chat] Failed to load MusicPanel:", err);
				this.pendingOpenPlayerTab = false;
			})
			.finally(() => {
				this.musicPanelLoading = false;
			});
	}

	ensureModalLoaded(
		kind:
			| "auth"
			| "poll"
			| "profile"
			| "userDetail"
			| "roomInfo"
			| "statsModal"
			| "statsView",
	): void {
		if (kind === "auth" && !this.ChatAuthModalComp) {
			void import("../ChatAuthModal.svelte")
				.then((mod) => {
					this.ChatAuthModalComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatAuthModal:", err);
					this.session.showAuthModal = false;
					this.session.showNotice(
						"登录弹窗加载失败，请检查网络后重试",
						"error",
					);
				});
		} else if (kind === "poll" && !this.ChatPollCreateModalComp) {
			void import("../ChatPollCreateModal.svelte")
				.then((mod) => {
					this.ChatPollCreateModalComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatPollCreateModal:", err);
					this.session.showPollCreateModal = false;
					this.session.showNotice(
						"投票弹窗加载失败，请检查网络后重试",
						"error",
					);
				});
		} else if (kind === "profile" && !this.ChatProfileModalComp) {
			void import("../ChatProfileModal.svelte")
				.then((mod) => {
					this.ChatProfileModalComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatProfileModal:", err);
					this.session.showProfileModal = false;
					this.session.showNotice(
						"资料编辑弹窗加载失败，请检查网络后重试",
						"error",
					);
				});
		} else if (kind === "userDetail" && !this.ChatUserDetailModalComp) {
			void import("../ChatUserDetailModal.svelte")
				.then((mod) => {
					this.ChatUserDetailModalComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatUserDetailModal:", err);
					this.session.showUserDetailModal = false;
					this.session.showNotice(
						"用户资料卡加载失败，请检查网络后重试",
						"error",
					);
				});
		} else if (kind === "roomInfo" && !this.ChatRoomInfoModalComp) {
			void import("../ChatRoomInfoModal.svelte")
				.then((mod) => {
					this.ChatRoomInfoModalComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatRoomInfoModal:", err);
					this.session.showRoomInfoModal = false;
					this.session.showNotice(
						"房间信息弹窗加载失败，请检查网络后重试",
						"error",
					);
				});
		} else if (kind === "statsModal" && !this.ChatStatsModalComp) {
			void import("../ChatStatsModal.svelte")
				.then((mod) => {
					this.ChatStatsModalComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatStatsModal:", err);
					this.session.showStatsModal = false;
					this.session.showNotice(
						"数据统计面板加载失败，请检查网络后重试",
						"error",
					);
				});
		} else if (kind === "statsView" && !this.ChatStatsViewComp) {
			void import("../ChatStatsView.svelte")
				.then((mod) => {
					this.ChatStatsViewComp = mod.default;
				})
				.catch((err) => {
					console.error("[chat] Failed to load ChatStatsView:", err);
					this.session.centerViewMode = "chat";
					this.session.showNotice(
						"数据统计视图加载失败，请检查网络后重试",
						"error",
					);
				});
		}
	}

	runSecondaryStartup(): void {
		if (this.secondaryStartupDone || this.isUnmounted) return;
		this.secondaryStartupDone = true;
		if (this.secondaryStartupTimer !== null) {
			window.clearTimeout(this.secondaryStartupTimer);
			this.secondaryStartupTimer = null;
		}
		this.theme.enablePanelBackgroundsSoon();
		this.ensureMusicPanelLoaded();
		void import("../ChatUserDetailModal.svelte")
			.then((mod) => {
				if (!this.isUnmounted && !this.ChatUserDetailModalComp) {
					this.ChatUserDetailModalComp = mod.default;
				}
			})
			.catch(() => {});
		void import("../ChatProfileModal.svelte")
			.then((mod) => {
				if (!this.isUnmounted && !this.ChatProfileModalComp) {
					this.ChatProfileModalComp = mod.default;
				}
			})
			.catch(() => {});
		void import("../ChatRoomInfoModal.svelte")
			.then((mod) => {
				if (!this.isUnmounted && !this.ChatRoomInfoModalComp) {
					this.ChatRoomInfoModalComp = mod.default;
				}
			})
			.catch(() => {});
		void import("../ChatStatsModal.svelte")
			.then((mod) => {
				if (!this.isUnmounted && !this.ChatStatsModalComp) {
					this.ChatStatsModalComp = mod.default;
				}
			})
			.catch(() => {});
		void import("../ChatStatsView.svelte")
			.then((mod) => {
				if (!this.isUnmounted && !this.ChatStatsViewComp) {
					this.ChatStatsViewComp = mod.default;
				}
			})
			.catch(() => {});
		void loadStickerPacks(this.config.stickerPackUrls).then((packs) => {
			if (!this.isUnmounted) this.room.stickerPacks = packs;
		});
		void this.refreshGlobalPresence();
		void this.refreshMemberDirectory();
		void fetchInterconnectSites(this.config.normalizedChatServer).then(
			(sites) => {
				if (!this.isUnmounted && sites && sites.length > 0) {
					this.session.runtimeRemoteSites = sites;
				}
			},
		);
	}

	sendPacket(packet: Record<string, unknown>): boolean {
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
			this.session.showNotice(
				navigator.onLine
					? "正在重新连接聊天室，请稍候..."
					: "网络已断开，请检查网络连接",
			);
			return false;
		}
		this.ws.send(JSON.stringify(packet));
		return true;
	}

	reportAudioState(): void {
		const userKey = this.session.currentUser?.userKey || "spectator";
		const muted = this.music.mobilePlaybackStatus.isMuted;
		if (this.session.connectionState !== "connected") {
			this.lastReportedAudioKey = "";
			return;
		}
		const key = `${this.room.currentRoom}:${userKey}:${muted ? 1 : 0}`;
		if (key === this.lastReportedAudioKey) return;
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.lastReportedAudioKey = key;
			this.ws.send(JSON.stringify({ type: "presence:audio", isMuted: muted }));
		}
	}

	reportFocusState(force = false): void {
		if (this.session.connectionState !== "connected") {
			this.lastReportedFocusKey = "";
			return;
		}
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
		const focused = this.session.isEffectiveFocused;
		const userKey = this.session.currentUser?.userKey || "spectator";
		const key = `${this.room.currentRoom}:${userKey}:${focused ? 1 : 0}`;
		if (!force && key === this.lastReportedFocusKey) return;
		this.lastReportedFocusKey = key;
		this.ws.send(
			JSON.stringify({ type: "presence:focus", isFocused: focused }),
		);
	}

	sampleRoomClock(socket: WebSocket | null, refresh = false): void {
		if (refresh && socket?.readyState === WebSocket.OPEN) {
			this.music.musicClock.resetSamples();
			this.pendingClockPings.delete(socket);
			this.clockBurstRemaining = 3;
		}
		if (
			socket?.readyState !== WebSocket.OPEN ||
			this.pendingClockPings.has(socket)
		) {
			return;
		}
		const sample = {
			wall: Date.now(),
			monotonic: performance.now(),
			id: ++this.clockPingSeq,
		};
		this.pendingClockPings.set(socket, sample);
		socket.send(
			JSON.stringify({
				type: "ping",
				id: sample.id,
				musicSyncVersion: 2,
				musicListening:
					this.music.isListeningIntent &&
					!this.music.mobilePlaybackStatus.isMuted &&
					this.music.mobilePlaybackStatus.audioStatus !== "blocked",
				musicPlayUid: this.music.musicState?.current?.uid || "",
				musicSourceRevision:
					this.music.musicState?.current?.sourceRevision ?? 0,
			}),
		);
		window.setTimeout(() => {
			if (this.pendingClockPings.get(socket) === sample) {
				this.pendingClockPings.delete(socket);
			}
		}, 5000);
	}

	private clearReconnectTimer(): void {
		if (this.reconnectTimer !== null) {
			window.clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
	}

	private closePendingSocket(): void {
		const stale = this.pendingCloseSocket;
		this.pendingCloseSocket = null;
		if (!stale) return;
		try {
			stale.close(1000, "switch");
		} catch {
			// Ignore
		}
	}

	private handleNetworkOffline = (): void => {
		if (this.isUnmounted) return;
		this.room.finishHistoryLoad();
		this.session.connectionState = "offline";
		this.clearReconnectTimer();
		const socket = this.ws;
		this.ws = null;
		this.closePendingSocket();
		this.music.clearSkipPending();
		this.music.clearRotationAction();
		this.music.clearPendingSongRequests();
		socket?.close(1000, "offline");
	};

	private handleNetworkOnline = (): void => {
		if (
			this.isUnmounted ||
			this.session.connectionState !== "offline" ||
			!this.config.normalizedChatServer
		) {
			return;
		}
		this.reconnectAttempt = 1;
		this.connectRoom(this.room.currentRoom);
	};

	connectRoom(roomId: string): void {
		if (this.isUnmounted) return;
		if (!navigator.onLine) {
			this.handleNetworkOffline();
			return;
		}
		this.clearReconnectTimer();
		if (this.ws) {
			this.closePendingSocket();
			this.pendingCloseSocket = this.ws;
			this.ws = null;
		}

		if (!this.config.normalizedChatServer) {
			this.closePendingSocket();
			this.session.connectionState = "offline";
			this.session.showNotice(
				"聊天室后端地址尚未配置（请在内容仓配置 chatConfig.serverURL）",
			);
			return;
		}

		this.session.connectionState =
			this.reconnectAttempt > 0 ? "reconnecting" : "connecting";
		this.room.isRoomReady = false;
		this.lastMarkedServerReadAt = 0;
		this.lastMarkedServerReadUid = "";
		const storedLastRead = this.room.readUserLastSeen(
			roomId,
			this.session.currentUser?.userKey || "",
		);
		const wsUrl = buildWsUrl(
			this.config.normalizedChatServer,
			roomId,
			this.session.currentAuth,
			storedLastRead,
			this.session.isEffectiveFocused,
		);
		const handshakeSig = this.session.currentAuth
			? `${this.session.currentAuth.kind}:${this.session.currentAuth.token}`
			: "none:";
		const socket = new WebSocket(wsUrl);
		this.socketHandshakeAuth.set(socket, handshakeSig);
		this.ws = socket;

		socket.addEventListener("open", () => {
			if (this.ws !== socket) return;
			this.session.connectionState = "connected";
			this.reconnectAttempt = 0;
			this.closePendingSocket();
			this.reportFocusState(true);

			const currentSig = this.session.currentAuth
				? `${this.session.currentAuth.kind}:${this.session.currentAuth.token}`
				: "none:";
			if (currentSig !== this.socketHandshakeAuth.get(socket)) {
				if (this.session.currentAuth) {
					this.sendPacket({
						type: "auth:sync",
						authKind: this.session.currentAuth.kind,
						token: this.session.currentAuth.token,
					});
				} else {
					this.sendPacket({ type: "auth:logout" });
				}
			}

			this.sendPacket({
				type: "room:register_fallback",
				tracks: this.config.musicTracks,
			});
		});

		socket.addEventListener("message", (event) => {
			if (this.ws !== socket || typeof event.data !== "string") return;
			let packet: ServerPacket;
			try {
				packet = JSON.parse(event.data) as ServerPacket;
			} catch {
				return;
			}
			this.handleServerPacket(packet, socket);
		});

		socket.addEventListener("close", () => {
			if (this.ws !== socket || this.isUnmounted) return;
			this.room.finishHistoryLoad();
			if (!navigator.onLine) {
				this.handleNetworkOffline();
				return;
			}
			this.closePendingSocket();
			this.ws = null;
			this.music.clearSkipPending();
			this.music.clearRotationAction();
			this.music.clearPendingSongRequests();
			this.clearPendingRoomActions("连接已断开，操作未确认");
			this.session.connectionState = "reconnecting";
			const delay = Math.min(
				10000,
				1000 * 2 ** Math.min(4, this.reconnectAttempt),
			);
			this.reconnectAttempt += 1;
			this.reconnectTimer = window.setTimeout(() => {
				this.connectRoom(this.room.currentRoom);
			}, delay);
		});

		socket.addEventListener("error", () => {
			// close handler manages reconnect
		});
	}

	private handleServerPacket(packet: ServerPacket, socket: WebSocket): void {
		const { session, room, music } = this;
		switch (packet.type) {
			case "room:init": {
				if (packet.roomId !== room.currentRoom) break;
				session.currentUser = packet.self;
				if (packet.self) {
					persistStoredChatUser(packet.self);
					if (packet.self.authType === "waline") {
						syncChatUserToWalineStorage(packet.self);
					}
					this.syncMemberProfileLists(packet.self);
					this.profileAuthSocket = socket;
					this.flushStatusUpdate();
					this.flushPendingProfileUpdate();
				} else if (session.currentAuth) {
					clearStoredChatUser();
					if (session.currentAuth.kind === "waline") {
						clearWalineAuth();
					} else {
						clearGuestAuth();
					}
					session.currentAuth = null;
					session.walineToken = "";
				}
				room.messages = mergePrivateRecallMessages(
					mergeRoomMessages(
						packet.messages,
						room.isRoomReady ? room.messages : [],
						Boolean(packet.hasMoreHistory),
					),
					packet.privateRecallMessages,
				);
				room.hasMoreHistory = Boolean(packet.hasMoreHistory);
				room.finishHistoryLoad();
				const userKey = packet.self?.userKey || "guest";
				this.lastMarkedServerReadAt = 0;
				this.lastMarkedServerReadUid = "";
				if (room.roomUnreadUids[packet.roomId]?.length) {
					const nextUnread = { ...room.roomUnreadUids };
					delete nextUnread[packet.roomId];
					room.roomUnreadUids = nextUnread;
				}
				room.applyUnreadInitState(
					packet.roomId,
					userKey,
					room.messages,
					packet.lastReadAt ?? 0,
					packet.unreadCount ?? 0,
					packet.unreadUserCount ?? 0,
					room.hasMoreHistory,
				);

				room.roomOnlineMembers = packet.members.filter(
					(m) => !m.roomId || m.roomId === packet.roomId,
				);
				room.onlineMembers = packet.members;
				room.observers = uniqueObservers(packet.observers ?? []);
				if (typeof packet.totalCount === "number" && packet.totalCount > 0) {
					room.totalOnlineCount = packet.totalCount;
				}
				room.roomMentionMembers = packet.mentionMembers ?? [];
				if (
					typeof packet.totalChatters === "number" &&
					packet.totalChatters > 0
				) {
					room.totalChatterCount = packet.totalChatters;
				} else if (packet.mentionMembers && packet.mentionMembers.length > 0) {
					room.totalChatterCount = Math.max(
						room.totalChatterCount,
						packet.mentionMembers.length,
					);
				}
				music.musicState = packet.music;
				if (packet.musicAudience) music.musicAudience = packet.musicAudience;
				room.oldestHistoryId =
					room.messages[0]?.id ?? packet.oldestHistoryId ?? 0;
				room.activeThreads = packet.activeThreads ?? [];
				room.recentMentions = packet.recentMentions ?? [];
				room.recentShares = packet.recentShares ?? [];
				room.pinnedUids = packet.pinnedUids ?? [];
				room.pinnedDetails = packet.pinnedDetails ?? [];
				room.roomTopic = packet.topic ?? "";
				if (packet.roomAvatars || typeof packet.roomAvatar === "string") {
					room.roomAvatars = {
						...room.roomAvatars,
						...(packet.roomAvatars ?? {}),
						...(typeof packet.roomAvatar === "string"
							? { [packet.roomId]: packet.roomAvatar }
							: {}),
					};
				}
				if (
					packet.matrixRoomNames ||
					typeof packet.matrixRoomName === "string"
				) {
					room.matrixRoomNames = {
						...room.matrixRoomNames,
						...(packet.matrixRoomNames ?? {}),
						...(typeof packet.matrixRoomName === "string"
							? { [packet.roomId]: packet.matrixRoomName }
							: {}),
					};
				}
				if (packet.roomMeta) {
					room.roomMetaByRoom = {
						...room.roomMetaByRoom,
						[packet.roomId]: packet.roomMeta,
					};
				}
				room.readReceipts = packet.readReceipts ?? {};
				if (
					Array.isArray(packet.interconnectSites) &&
					packet.interconnectSites.length > 0
				) {
					session.runtimeRemoteSites = packet.interconnectSites;
				}
				room.clearAllTypingTimers();
				music.clearSkipPending();
				room.roomInitSeq += 1;
				room.isRoomReady = true;
				music.musicClock.seed(packet.music.serverTime);
				if (!music.hasClockSample) {
					music.clockOffsetMs = packet.music.serverTime - Date.now();
				}
				this.sampleRoomClock(socket, true);
				if (packet.mergedGuestHistory) {
					session.showNotice("已自动合并同邮箱的历史访客记录至当前账号");
				}
				if (!this.secondaryStartupDone) {
					window.setTimeout(() => this.runSecondaryStartup(), 0);
				}
				break;
			}
			case "chat:history_batch": {
				if (packet.roomId === room.currentRoom && room.isRoomReady) {
					const buffer = room.pendingHistoryLoad?.buffer;
					if (buffer) {
						const historyMessages = mergePrivateRecallMessages(
							packet.messages,
							packet.privateRecallMessages,
						);
						const oldest = historyMessages[0];
						buffer.hasMore = Boolean(packet.hasMoreHistory);
						if (oldest && oldest.msgUid !== buffer.oldest?.msgUid) {
							buffer.oldest = oldest;
							buffer.batches.push(historyMessages);
							room.finishHistoryLoad(true);
						} else if (!buffer.hasMore) {
							room.finishHistoryLoad(true);
						}
						break;
					}
					const previousOldestUid = room.messages[0]?.msgUid;
					room.hasMoreHistory = Boolean(packet.hasMoreHistory);
					const historyMessages = mergePrivateRecallMessages(
						packet.messages,
						packet.privateRecallMessages,
					);
					if (historyMessages.length > 0) room.prependHistory(historyMessages);
					if (room.messages.length > 0) {
						room.oldestHistoryId = room.messages[0].id;
					} else if (packet.oldestHistoryId) {
						room.oldestHistoryId = packet.oldestHistoryId;
					}
					if (
						!room.hasMoreHistory ||
						room.messages[0]?.msgUid !== previousOldestUid
					) {
						room.finishHistoryLoad(true);
					}
				}
				break;
			}
			case "pong": {
				const sent = this.pendingClockPings.get(socket);
				if (!sent || (packet.id !== undefined && packet.id !== sent.id)) break;
				this.pendingClockPings.delete(socket);
				if (music.musicClock.sample(packet.serverTime, sent.monotonic)) {
					music.clockOffsetMs = music.musicClock.now() - Date.now();
					music.hasClockSample = true;
				}
				if (this.clockBurstRemaining > 0) {
					this.clockBurstRemaining--;
					window.setTimeout(() => this.sampleRoomClock(socket), 150);
				}
				break;
			}
			case "auth:status_result": {
				this.handleStatusResult(packet);
				break;
			}
			case "auth:profile_result": {
				this.session.showNotice(
					packet.ok ? "个人资料已更新" : packet.error || "资料没保存上，稍后再试",
				);
				break;
			}
			case "auth:result": {
				if (
					room.privateRecallSessionUserKey &&
					packet.user?.userKey !== room.privateRecallSessionUserKey
				) {
					room.clearPrivateRecallMessages();
				}
				session.currentUser = packet.user;
				if (packet.user) {
					persistStoredChatUser(packet.user);
					if (packet.user.authType === "waline") {
						syncChatUserToWalineStorage(packet.user);
					}
					this.syncMemberProfileLists(packet.user);
					this.profileAuthSocket = socket;
					this.flushStatusUpdate();
					this.flushPendingProfileUpdate();
				} else {
					this.pendingProfileUpdate = null;
					this.resetStatusUpdate();
					clearStoredChatUser();
				}
				if (packet.user?.authType !== "waline") {
					session.walineToken = "";
				}
				this.lastMarkedServerReadAt = 0;
				this.lastMarkedServerReadUid = "";
				music.bumpPlaylistRefresh();
				if (!packet.user) {
					room.sessionUnreadSince = 0;
					room.serverUnreadCount = 0;
					room.serverUnreadUserCount = 0;
					room.recentMentions = [];
					room.roomInitSeq += 1;
				} else if (!packet.roomId || packet.roomId === room.currentRoom) {
					if (Array.isArray(packet.recentMentions)) {
						room.recentMentions = packet.recentMentions;
					}
					if (packet.readReceipts) {
						room.readReceipts = packet.readReceipts;
					}
					room.applyUnreadInitState(
						room.currentRoom,
						packet.user.userKey,
						room.messages,
						packet.lastReadAt ?? 0,
						packet.unreadCount ?? 0,
						packet.unreadUserCount ?? 0,
						room.hasMoreHistory,
					);
					room.roomInitSeq += 1;
				}
				if (packet.mergedGuestHistory) {
					session.showNotice("已自动合并同邮箱的历史访客记录至当前账号");
				}
				if (!this.secondaryStartupDone) {
					window.setTimeout(() => this.runSecondaryStartup(), 0);
				}
				break;
			}
			case "member:merged": {
				if (
					packet.roomId === room.currentRoom &&
					packet.fromUserKeys.length > 0
				) {
					this.applyMemberMerge(packet.fromUserKeys, packet.user);
				}
				break;
			}
			case "playlist:updated":
			case "playlists:updated": {
				if (!packet.roomId || packet.roomId === room.currentRoom) {
					music.bumpPlaylistRefresh();
				}
				break;
			}
			case "member:badges_updated": {
				this.applyMemberCustomBadges(packet.userKey, packet.customBadges);
				break;
			}
			case "presence:update": {
				if (packet.roomId === room.currentRoom) {
					if (packet.musicAudience) music.musicAudience = packet.musicAudience;
					room.roomOnlineMembers = packet.members.filter(
						(m) => !m.roomId || m.roomId === room.currentRoom,
					);
					room.onlineMembers = packet.members;
					if (packet.observers) {
						room.observers = uniqueObservers(packet.observers);
					}
					if (typeof packet.totalCount === "number" && packet.totalCount > 0) {
						room.totalOnlineCount = packet.totalCount;
					}
					if (packet.mentionMembers) {
						room.roomMentionMembers = packet.mentionMembers;
					}
					if (
						typeof packet.totalChatters === "number" &&
						packet.totalChatters > 0
					) {
						room.totalChatterCount = packet.totalChatters;
					}
				}
				break;
			}
			case "chat:message": {
				if (packet.message.recalledMsgUid) break;
				const isCurrent = packet.roomId === room.currentRoom;
				if (
					this.shareReceipts.size &&
					packet.message.userKey === session.currentUser?.userKey &&
					packet.message.content
				) {
					const card = parseLxShareCard(packet.message.content);
					if (card?.kind === "music") {
						this.shareReceipts.get(
							JSON.stringify([packet.roomId, card.sharedAudioUrl]),
						)?.(true);
					}
				}
				if (isCurrent) {
					if (!room.messages.some((m) => m.msgUid === packet.message.msgUid)) {
						room.messages = appendTimelineMessage(
							room.messages,
							packet.message,
						);
						room.syncRecentFeedsForMessage(packet.message, session.currentUser);
						if (
							session.centerViewMode === "stats" &&
							packet.message.kind !== "system" &&
							packet.message.userKey !== session.currentUser?.userKey
						) {
							session.statsUnreadCount += 1;
						}
						if (
							packet.message.kind !== "system" &&
							isDocumentHidden() &&
							isMentionedForUser(packet.message, session.currentUser)
						) {
							session.updateMentionDocumentTitle();
						}
					}
				} else {
					const cached = room.roomMessageCache.get(packet.roomId);
					if (
						cached &&
						!cached.some((m) => m.msgUid === packet.message.msgUid)
					) {
						room.cacheRoomMessages(
							packet.roomId,
							appendTimelineMessage(cached, packet.message),
						);
					}
					if (packet.message.kind !== "system") {
						const prevUids = room.roomUnreadUids[packet.roomId] || [];
						if (!prevUids.includes(packet.message.msgUid)) {
							room.roomUnreadUids = {
								...room.roomUnreadUids,
								[packet.roomId]: [...prevUids, packet.message.msgUid],
							};
						}
					}
					if (
						packet.message.kind !== "system" &&
						isDocumentHidden() &&
						isMentionedForUser(packet.message, session.currentUser)
					) {
						session.updateMentionDocumentTitle();
					}
				}
				break;
			}
			case "chat:updated": {
				if (packet.roomId !== room.currentRoom) break;
				const updated = packet.message;
				room.syncRecentFeedsForMessage(updated, session.currentUser);
				room.messages = room.messages.map((message) => {
					if (message.msgUid === updated.msgUid) return updated;
					if (message.replyTo?.msgUid !== updated.msgUid) return message;
					return {
						...message,
						replyTo: {
							...message.replyTo,
							content: updated.content
								.replace(/\s+/g, " ")
								.trim()
								.slice(0, 120),
							attachmentKind: getChatAttachmentKind(updated.attachments),
						},
					};
				});
				break;
			}
			case "chat:deleted":
			case "chat:recalled": {
				const notice =
					packet.type === "chat:recalled" ? packet.notice : undefined;
				const preserveAsRedacted =
					packet.type === "chat:recalled" &&
					Boolean(session.currentUser?.isAdmin);
				if (preserveAsRedacted && session.currentUser?.userKey) {
					room.privateRecallSessionUserKey = session.currentUser.userKey;
				}
				if (packet.roomId === room.currentRoom) {
					room.removeRecentFeedsByUid(packet.msgUid);
					room.messages = applyMessageRemovalOrRecall(
						room.messages,
						packet.msgUid,
						preserveAsRedacted,
						notice,
					);
					if (room.readReceipts[packet.msgUid]) {
						const nextReceipts = { ...room.readReceipts };
						delete nextReceipts[packet.msgUid];
						room.readReceipts = nextReceipts;
					}
				} else {
					const cached = room.roomMessageCache.get(packet.roomId);
					if (cached) {
						room.roomMessageCache.set(
							packet.roomId,
							applyMessageRemovalOrRecall(
								cached,
								packet.msgUid,
								preserveAsRedacted,
								notice,
							),
						);
					}
					const prevUids = room.roomUnreadUids[packet.roomId];
					if (prevUids?.includes(packet.msgUid)) {
						room.roomUnreadUids = {
							...room.roomUnreadUids,
							[packet.roomId]: prevUids.filter((id) => id !== packet.msgUid),
						};
					}
				}
				break;
			}
			case "chat:recall_archive": {
				if (packet.roomId !== room.currentRoom || !session.currentUser?.isAdmin)
					break;
				room.privateRecallSessionUserKey = session.currentUser.userKey;
				room.messages = mergePrivateRecallMessages(room.messages, [
					packet.message,
				]);
				const cached = room.roomMessageCache.get(packet.roomId);
				if (cached) {
					room.roomMessageCache.set(
						packet.roomId,
						mergePrivateRecallMessages(cached, [packet.message]),
					);
				}
				break;
			}
			case "chat:reaction_updated": {
				if (packet.roomId === room.currentRoom) {
					room.removeRecentFeedsByUid(packet.msgUid);
					room.messages = room.messages.map((m) =>
						m.msgUid === packet.msgUid
							? { ...m, reactions: packet.reactions }
							: m,
					);
				}
				break;
			}
			case "chat:edited": {
				if (packet.roomId === room.currentRoom) {
					const editedPreview = packet.content
						.replace(/\s+/g, " ")
						.trim()
						.slice(0, 120);
					let editedRecord: ChatMessageRecord | null = null;
					room.messages = room.messages.map((m) => {
						if (m.msgUid === packet.msgUid) {
							editedRecord = {
								...m,
								content: packet.content,
								mentionKeys: packet.mentionKeys,
								mentionEntities: packet.mentionEntities,
								isEdited: true,
								editedAt: packet.editedAt,
							};
							return editedRecord;
						}
						if (m.replyTo && m.replyTo.msgUid === packet.msgUid) {
							return {
								...m,
								replyTo: { ...m.replyTo, content: editedPreview },
							};
						}
						return m;
					});
					if (editedRecord) {
						room.syncRecentFeedsForMessage(editedRecord, session.currentUser);
					} else {
						room.recentMentions = room.recentMentions
							.map((m) =>
								m.msgUid === packet.msgUid
									? {
											...m,
											content: packet.content,
											mentionKeys: packet.mentionKeys,
											mentionEntities: packet.mentionEntities,
											isEdited: true,
											editedAt: packet.editedAt,
										}
									: m,
							)
							.filter((m) => isMentionedForUser(m, session.currentUser));
						room.recentShares = room.recentShares
							.map((m) =>
								m.msgUid === packet.msgUid
									? {
											...m,
											content: packet.content,
											isEdited: true,
											editedAt: packet.editedAt,
										}
									: m,
							)
							.filter((m) => Boolean(parseLxShareCard(m.content)));
					}
				}
				break;
			}
			case "chat:pinned_update": {
				if (packet.roomId === room.currentRoom) {
					room.pinnedUids = packet.pinnedUids || [];
					if (packet.pinnedDetails) {
						room.pinnedDetails = packet.pinnedDetails;
					}
				}
				break;
			}
			case "chat:topic_update": {
				if (packet.roomId === room.currentRoom) {
					room.roomTopic = packet.topic || "";
				}
				break;
			}
			case "chat:room_avatar_update": {
				if (packet.roomId) {
					room.roomAvatars = {
						...room.roomAvatars,
						[packet.roomId]: packet.avatar || "",
					};
				}
				break;
			}
			case "chat:room_name_update": {
				if (packet.roomId) {
					room.matrixRoomNames = {
						...room.matrixRoomNames,
						[packet.roomId]: packet.matrixRoomName || "",
					};
				}
				break;
			}
			case "chat:room_meta_update": {
				if (packet.roomId && packet.roomMeta) {
					room.roomMetaByRoom = {
						...room.roomMetaByRoom,
						[packet.roomId]: packet.roomMeta,
					};
				}
				break;
			}
			case "chat:room_action_result": {
				if (packet.ok && packet.roomId && packet.roomMeta) {
					room.roomMetaByRoom = {
						...room.roomMetaByRoom,
						[packet.roomId]: packet.roomMeta,
					};
				}
				if (packet.requestId) {
					const pending = this.pendingRoomActions.get(packet.requestId);
					if (pending) {
						clearTimeout(pending.timer);
						this.pendingRoomActions.delete(packet.requestId);
						pending.resolve({
							ok: Boolean(packet.ok),
							error: packet.error,
							roomId: packet.roomId,
							roomMeta: packet.roomMeta,
						});
					}
				}
				break;
			}
			case "chat:typing": {
				if (packet.roomId === room.currentRoom) {
					room.applyTypingPacket(packet, session.currentUser?.name);
				}
				break;
			}
			case "chat:poll_updated": {
				if (packet.roomId === room.currentRoom) {
					room.removeRecentFeedsByUid(packet.msgUid);
					room.messages = room.messages.map((m) =>
						m.msgUid === packet.msgUid && m.poll
							? {
									...m,
									poll: {
										...m.poll,
										votes: packet.votes,
										ended: Boolean(packet.ended),
									},
								}
							: m,
					);
				}
				break;
			}
			case "chat:receipt_update": {
				if (packet.roomId === room.currentRoom && packet.reader?.userKey) {
					const nextMap: Record<string, ChatReadReceipt[]> = {};
					for (const [uid, list] of Object.entries(room.readReceipts)) {
						const filtered = list.filter(
							(r) => r.userKey !== packet.reader.userKey,
						);
						if (filtered.length > 0) nextMap[uid] = filtered;
					}
					if (packet.reader.msgUid) {
						const targetList = nextMap[packet.reader.msgUid] || [];
						nextMap[packet.reader.msgUid] = [packet.reader, ...targetList].sort(
							(a, b) => (b.ts || 0) - (a.ts || 0),
						);
					}
					room.readReceipts = nextMap;
				}
				break;
			}
			case "music:request_wait": {
				const pending = music.songRequests.get(packet.requestId);
				if (pending?.room === packet.roomId) pending.setWaiting(packet.waiting);
				break;
			}
			case "music:request_result": {
				this.handleMusicRequestResult(packet);
				break;
			}
			case "music:rotation_result": {
				this.handleMusicRotationResult(packet);
				break;
			}
			case "music:state": {
				this.handleMusicStatePacket(packet);
				break;
			}
			case "error": {
				this.handleErrorPacket(packet);
				break;
			}
		}
	}

	private applyMemberMerge(
		fromUserKeys: string[],
		targetUser: ChatSessionUser,
	): void {
		const { room, music, session } = this;
		const fromSet = new Set(fromUserKeys);
		const remapList = (keys?: string[]) => {
			if (!keys || keys.length === 0) return keys;
			const seen = new Set<string>();
			const out: string[] = [];
			for (const k of keys) {
				const mapped = fromSet.has(k) ? targetUser.userKey : k;
				if (!mapped || seen.has(mapped)) continue;
				seen.add(mapped);
				out.push(mapped);
			}
			return out;
		};
		room.messages = room.messages.map((m) => {
			const isSender = fromSet.has(m.userKey);
			const isReplyTarget = m.replyTo && fromSet.has(m.replyTo.userKey);
			const hasMention =
				m.mentionKeys?.some((k) => fromSet.has(k)) ||
				m.mentionEntities?.some((entity) => fromSet.has(entity.userKey));
			if (!isSender && !isReplyTarget && !hasMention) return m;
			return {
				...m,
				...(isSender
					? {
							userKey: targetUser.userKey,
							name: targetUser.name,
							avatar: targetUser.avatar,
							url: targetUser.url,
							badge: targetUser.badge,
							badgeType: targetUser.badgeType,
							isAdmin: targetUser.isAdmin,
						}
					: {}),
				...(isReplyTarget && m.replyTo
					? {
							replyTo: {
								...m.replyTo,
								userKey: targetUser.userKey,
								name: targetUser.name,
							},
						}
					: {}),
				...(hasMention
					? {
							mentionKeys: remapList(m.mentionKeys),
							mentionEntities: m.mentionEntities?.map((entity) =>
								fromSet.has(entity.userKey)
									? { ...entity, userKey: targetUser.userKey }
									: entity,
							),
						}
					: {}),
			};
		});
		if (music.musicState) {
			music.musicState = {
				...music.musicState,
				current: music.musicState.current
					? {
							...music.musicState.current,
							...(!music.musicState.current.isFallback &&
							fromSet.has(music.musicState.current.requesterKey)
								? {
										requesterKey: targetUser.userKey,
										requesterName: targetUser.name,
									}
								: {}),
							skipVotes: remapList(music.musicState.current.skipVotes) ?? [],
						}
					: null,
				queue: music.musicState.queue.map((q) =>
					fromSet.has(q.requesterKey)
						? {
								...q,
								requesterKey: targetUser.userKey,
								requesterName: targetUser.name,
							}
						: q,
				),
				historyLogs: (music.musicState.historyLogs ?? []).map((h) =>
					fromSet.has(h.requesterKey)
						? {
								...h,
								requesterKey: targetUser.userKey,
								requesterName: targetUser.name,
								requesterAvatar: targetUser.avatar,
							}
						: h,
				),
			};
		}
		if (session.userDetailSeed && fromSet.has(session.userDetailSeed.userKey)) {
			session.userDetailSeed = {
				...session.userDetailSeed,
				userKey: targetUser.userKey,
				authType: targetUser.authType,
				name: targetUser.name,
				avatar: targetUser.avatar,
				url: targetUser.url,
				badge: targetUser.badge,
				badgeType: targetUser.badgeType,
				isAdmin: targetUser.isAdmin,
			};
		}
		const remappedReceipts: Record<string, ChatReadReceipt[]> = {};
		let seenTargetReceipt: ChatReadReceipt | null = null;
		for (const [uid, list] of Object.entries(room.readReceipts)) {
			const kept: ChatReadReceipt[] = [];
			for (const r of list) {
				if (fromSet.has(r.userKey) || r.userKey === targetUser.userKey) {
					if (!seenTargetReceipt || r.ts > seenTargetReceipt.ts) {
						seenTargetReceipt = {
							...r,
							userKey: targetUser.userKey,
							name: targetUser.name,
							avatar: targetUser.avatar || r.avatar,
						};
					}
				} else {
					kept.push(r);
				}
			}
			if (kept.length > 0) remappedReceipts[uid] = kept;
		}
		if (seenTargetReceipt?.msgUid) {
			remappedReceipts[seenTargetReceipt.msgUid] = [
				seenTargetReceipt,
				...(remappedReceipts[seenTargetReceipt.msgUid] || []),
			];
		}
		room.readReceipts = remappedReceipts;
	}

	private handleMusicRequestResult(
		packet: Extract<ServerPacket, { type: "music:request_result" }>,
	): void {
		const { music, room, session } = this;
		recordMusicEvent("enqueue-result", packet.requestId, {
			room: packet.roomId,
			ok: packet.ok,
			code: packet.code ?? "",
			reason: (packet.error ?? "").slice(0, 280),
		});
		const pending = music.songRequests.get(packet.requestId);
		if (!pending || pending.room !== packet.roomId) return;
		pending.finish(packet.ok);
		if (packet.roomId !== room.currentRoom) return;
		if (packet.code === "AUTH_REQUIRED") {
			if (pending.fromOffer) music.clearRotationAction();
			session.openAuthModal();
			return;
		}
		if (pending.randomPlaylistId) {
			if (packet.ok) {
				const status = packet.playImmediately ? "正在播放" : "已加入待播";
				const song = packet.randomTrack;
				session.showNotice(
					song
						? `随机抽到《${song.title}》${song.artist ? ` · ${song.artist}` : ""}，${status}${song.replacement ? `（替代《${song.replacement.title}》）` : ""}`
						: `随机点歌成功，${status}`,
					"success",
				);
				if (packet.playImmediately) this.listenAfterSongRequest(packet.roomId);
			} else {
				session.showNotice(
					packet.error ?? "这次没抽到可播曲目，可以再抽一次",
					"error",
				);
			}
			return;
		}
		if (!pending.track) return;
		if (packet.offer) {
			music.clearRotationAction();
			music.versionAnchor = pending.anchor;
			music.songOfferOrigin = pending.track;
			music.rotationOrigin = pending.track;
			music.rotationAction = { entryId: pending.track.id, offer: packet.offer };
			this.showVersionOffer(packet.offer);
		} else if (!packet.ok) {
			const message = packet.error || "点歌失败，请重试";
			if (packet.code === "NO_SOURCE") {
				music.clearRotationAction();
				music.versionAnchor = pending.anchor;
				music.songOfferOrigin = pending.track;
				music.rotationOrigin = pending.track;
				music.rotationAction = {
					entryId: pending.track.id,
					code: packet.code,
					message,
				};
				music.rotationOfferOpen = true;
			} else if (pending.fromOffer && music.songOfferOrigin) {
				music.rotationAction = {
					entryId: pending.track.id,
					code: packet.code,
					offer:
						packet.code === "SOURCE_TEMPORARY"
							? music.rotationAction?.offer
							: undefined,
					message,
				};
			} else {
				session.showNotice(
					message,
					packet.code === "SOURCE_TEMPORARY" ? "default" : "error",
				);
			}
		} else {
			if (pending.fromOffer) music.clearRotationAction();
			if (packet.playImmediately) {
				this.listenAfterSongRequest(packet.roomId);
				session.showNotice(
					`点歌成功，正在为您播放《${pending.track.title}》`,
					"success",
				);
			} else if (packet.position) {
				session.showNotice(
					`点歌成功，已加入待播队列（第 ${packet.position} 首）`,
					"success",
				);
			} else {
				session.showNotice(
					`点歌成功，已加入待播队列《${pending.track.title}》`,
					"success",
				);
			}
		}
	}

	private handleMusicRotationResult(
		packet: Extract<ServerPacket, { type: "music:rotation_result" }>,
	): void {
		const { music, room, session } = this;
		recordMusicEvent("rotation-result", packet.requestId, {
			room: packet.roomId,
			ok: packet.ok,
			code: packet.code ?? "",
			reason: (packet.error ?? "").slice(0, 280),
		});
		if (
			packet.roomId !== room.currentRoom ||
			packet.requestId !== music.rotationRequestId ||
			!music.rotationAction
		) {
			return;
		}
		music.clearRotationRequest();
		if (packet.ok) {
			const title = music.rotationOrigin?.title;
			music.clearRotationAction();
			session.showNotice(
				title ? `已切换播放《${title}》` : "已切换播放选定曲目",
				"default",
			);
			return;
		}
		if (packet.code === "AUTH_REQUIRED") session.openAuthModal();
		const previousOffer = music.rotationAction.offer;
		const offer =
			packet.offer ??
			(packet.code === "SOURCE_TEMPORARY" ? previousOffer : undefined);
		music.rotationAction = {
			entryId: music.rotationAction.entryId,
			code: packet.code,
			message: packet.error ?? (offer ? undefined : "切播失败，请重试"),
			offer,
		};
		if (packet.offer) this.showVersionOffer(packet.offer);
		else if (packet.code === "NO_SOURCE") music.rotationOfferOpen = true;
		if (
			!music.rotationOfferOpen &&
			!offer &&
			!music.musicState?.rotationQueue?.some(
				(item) => (item.entryId ?? item.id) === music.rotationAction?.entryId,
			)
		) {
			session.showNotice(
				packet.error ?? "轮播列表已更新",
				packet.code === "SOURCE_TEMPORARY" ? "default" : "error",
			);
		}
	}

	private handleMusicStatePacket(
		packet: Extract<ServerPacket, { type: "music:state" }>,
	): void {
		const { music, room, session } = this;
		if (packet.roomId !== room.currentRoom) return;
		const prevUid = music.musicState?.current?.uid ?? "";
		const nextUid = packet.current?.uid ?? "";
		const myKey = session.currentUser?.userKey;
		const hadVote =
			!!myKey && !!music.musicState?.current?.skipVotes.includes(myKey);
		const hasVote = !!myKey && !!packet.current?.skipVotes.includes(myKey);
		if (
			music.isSkippingTrack &&
			(nextUid !== prevUid || !nextUid || hasVote !== hadVote)
		) {
			if (nextUid === prevUid && hasVote !== hadVote) {
				music.clearSkipPending();
				session.showNotice(
					hasVote
						? `已投票切歌（${packet.voteCount}/${packet.voteThreshold} 票）`
						: "已撤回切歌投票",
					"default",
				);
			} else if (nextUid && nextUid !== prevUid && music.pendingPlayQueuedUid) {
				music.clearSkipPending();
				const currentTitle = packet.current?.track?.title;
				session.showNotice(
					currentTitle ? `已切换播放《${currentTitle}》` : "已切换为播放该曲目",
					"success",
				);
			} else {
				music.clearSkipPending();
			}
		}
		if (
			!music.songOfferOrigin &&
			music.rotationAction?.offer &&
			!music.rotationAction.pending &&
			nextUid !== music.rotationOfferPlayUid
		) {
			music.rotationAction = {
				entryId: music.rotationAction.entryId,
				code: "PLAYBACK_CHANGED",
				message: "房间播放已变化，请重新查找",
			};
		}
		if (
			music.rotationAction?.pending &&
			music.rotationOrigin &&
			nextUid !== prevUid &&
			packet.current?.track.id === music.rotationOrigin.id
		) {
			music.clearRotationAction();
		}
		if (nextUid && nextUid !== prevUid) {
			recordMusicEvent("broadcast", nextUid, {
				previous: prevUid,
				serverSent: packet.serverTime,
				deadline: packet.current?.startedAt ?? 0,
				selectionStartedAt: packet.current?.selectionStartedAt ?? 0,
				clock: Math.round(music.serverNow()),
			});
		}
		music.musicClock.seed(packet.serverTime);
		if (!music.hasClockSample) {
			music.clockOffsetMs = packet.serverTime - Date.now();
		}
		music.musicState = {
			protocolVersion: packet.protocolVersion,
			stateVersion: packet.stateVersion,
			next: packet.next,
			current: packet.current,
			queue: packet.queue,
			rotationQueue:
				packet.rotationQueue ?? music.musicState?.rotationQueue ?? [],
			rotationDeckTotal:
				packet.rotationDeckTotal ?? music.musicState?.rotationDeckTotal ?? 0,
			rotationPoolTotal:
				packet.rotationPoolTotal ?? music.musicState?.rotationPoolTotal ?? 0,
			fallbackPlaylistName:
				packet.fallbackPlaylistName ??
				music.musicState?.fallbackPlaylistName ??
				"歌单轮播",
			fallbackPlaylistId:
				packet.fallbackPlaylistId ?? music.musicState?.fallbackPlaylistId,
			history: packet.history ?? music.musicState?.history ?? [],
			historyLogs: packet.historyLogs ?? music.musicState?.historyLogs ?? [],
			requesterOnline: packet.requesterOnline,
			voteCount: packet.voteCount,
			voteThreshold: packet.voteThreshold,
			skipVoteNames: packet.skipVoteNames ?? [],
			soloCooldownUntil: packet.soloCooldownUntil,
			serverTime: packet.serverTime,
		};
	}

	private handleErrorPacket(
		packet: Extract<ServerPacket, { type: "error" }>,
	): void {
		const { session, room, music } = this;
		if (packet.code === "SHARE_AUDIO_REQUIRED" && packet.shareUrl) {
			const receipt = this.shareReceipts.get(
				JSON.stringify([room.currentRoom, packet.shareUrl]),
			);
			if (receipt) {
				receipt(false);
				return;
			}
		}
		if (music.rotationAction?.pending) {
			music.clearRotationRequest();
			music.rotationAction = {
				entryId: music.rotationAction.entryId,
				message: packet.message,
			};
		}
		music.clearSkipPending();
		if (packet.code === "AUTH_REQUIRED") {
			session.showAuthModal = true;
		} else if (packet.code === "WALINE_LOGIN_REQUIRED") {
			clearGuestAuth();
			if (session.currentAuth?.kind === "guest") {
				session.currentAuth = null;
			}
			this.lastMarkedServerReadAt = 0;
			this.lastMarkedServerReadUid = "";
			session.showAuthModal = true;
		} else if (packet.code === "TOKEN_INVALID") {
			const invalidKind = packet.authKind ?? session.currentAuth?.kind;
			clearStoredChatUser();
			if (invalidKind === "waline") {
				clearWalineAuth();
				session.walineToken = "";
				if (session.currentAuth?.kind === "waline") {
					session.currentAuth = null;
					session.currentUser = null;
				}
			} else if (invalidKind === "guest") {
				clearGuestAuth();
				if (session.currentAuth?.kind === "guest") {
					session.currentAuth = null;
					session.currentUser = null;
				}
			}
			this.lastMarkedServerReadAt = 0;
			this.lastMarkedServerReadUid = "";
		}
		if (packet.message) {
			session.showNotice(packet.message, "error");
		}
	}

	// ─── Room & Chat Actions ─────────────────────────────────────────────────

	selectRoom(roomId: string): void {
		const { session, room, music } = this;
		session.showInterconnect = false;
		session.centerViewMode = "chat";
		session.splitRoomOpen = false;
		if (room.roomUnreadUids[roomId]?.length) {
			const nextUnread = { ...room.roomUnreadUids };
			delete nextUnread[roomId];
			room.roomUnreadUids = nextUnread;
		}
		if (roomId === room.currentRoom) {
			session.mobileDrawer = "none";
			return;
		}
		room.cacheRoomMessages(room.currentRoom, room.messages);
		music.clearPendingSongRequests();
		music.fallbackSearch = undefined;
		room.isRoomReady = false;
		this.shareRoomRevision++;
		room.currentRoom = roomId;
		room.persistStoredRoom(roomId);
		room.syncRoomUrl(roomId);
		if (session.currentUser) {
			const currentKey = session.currentUser.userKey;
			room.onlineMembers = room.onlineMembers.map((m) =>
				m.userKey === currentKey ? { ...m, roomId } : m,
			);
		}
		room.messages = room.roomMessageCache.get(roomId) ?? [];
		room.hasMoreHistory = false;
		room.oldestHistoryId = 0;
		room.finishHistoryLoad();
		room.pinnedUids = [];
		room.pinnedDetails = [];
		room.roomTopic = "";
		room.readReceipts = {};
		room.clearAllTypingTimers();
		room.sessionUnreadSince = 0;
		room.serverUnreadCount = 0;
		room.serverUnreadUserCount = 0;
		this.lastMarkedServerReadAt = 0;
		this.lastMarkedServerReadUid = "";
		room.roomOnlineMembers = [];
		music.musicState = null;
		music.musicAudience = { onlineCount: 0, listeningCount: 0 };
		music.clearSkipPending();
		music.clearRotationAction();
		this.reconnectAttempt = 0;
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify({ type: "room:switch", roomId }));
		} else {
			if (this.ws) {
				try {
					this.ws.close(1000, "switch");
				} catch {
					// Ignore
				}
				this.ws = null;
			}
			this.connectRoom(roomId);
		}
		session.mobileDrawer = "none";
	}

	mentionUser(name: string, userKey?: string): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.session.emitMentionEvent(name, userKey);
	}

	authenticated(auth: ChatAuthToken, user?: ChatSessionUser): void {
		const { session, music } = this;
		if (auth.kind === "waline") {
			clearGuestAuth();
		} else {
			clearWalineAuth();
		}
		this.resetStatusUpdate();
		session.currentAuth = auth;
		session.walineToken = auth.kind === "waline" ? auth.token : "";
		this.lastMarkedServerReadAt = 0;
		this.lastMarkedServerReadUid = "";
		if (user) {
			session.currentUser = user;
			persistStoredChatUser(user);
			if (user.authType === "waline") {
				syncChatUserToWalineStorage(user);
			}
		} else {
			const cached = readInitialCachedUser();
			if (cached) {
				session.currentUser = cached;
				persistStoredChatUser(cached);
				if (cached.authType === "waline") {
					syncChatUserToWalineStorage(cached);
				}
			}
		}
		music.bumpPlaylistRefresh();
		this.sendPacket({
			type: "auth:sync",
			authKind: auth.kind,
			token: auth.token,
		});
	}

	async logout(): Promise<void> {
		const { session, music } = this;
		if (session.isPushLoggingOut) return;
		session.isPushLoggingOut = true;
		try {
			await session.currentPushOperation;
			await disableChatPush(this.config.normalizedChatServer);
			session.clearPreparedPush();
		} catch {
			session.showNotice("关闭此浏览器的推送失败，请重试退出");
			return;
		} finally {
			session.isPushLoggingOut = false;
		}
		if (session.currentAuth?.kind === "waline") {
			clearWalineAuth();
		} else if (session.currentAuth?.kind === "guest") {
			clearGuestAuth();
		}
		clearStoredChatUser();
		this.resetStatusUpdate();
		session.currentAuth = null;
		session.walineToken = "";
		session.currentUser = null;
		this.lastMarkedServerReadAt = 0;
		this.lastMarkedServerReadUid = "";
		music.bumpPlaylistRefresh();
		this.sendPacket({ type: "auth:logout" });
		session.showNotice("已退出当前聊天身份，进入只读旁观模式");
	}

	openUserProfile(seed: ChatUserDetailSeed): void {
		const { session, room } = this;
		if (!seed.userKey && !seed.name) return;
		const isSpectatorSeed =
			seed.userKey?.startsWith("spectator") ||
			seed.userKey?.startsWith("observer") ||
			seed.userKey?.startsWith("spec_") ||
			seed.badge === "旁观" ||
			seed.badge === "历史访客";
		if (isSpectatorSeed && !session.currentUser?.isAdmin) {
			return;
		}
		let enriched: ChatUserDetailSeed = { ...seed };
		const needsKey =
			!enriched.userKey ||
			enriched.userKey.startsWith("name:") ||
			enriched.userKey === "system:fallback";
		if (needsKey && enriched.name) {
			const targetCleanName = stripSiteSuffix(enriched.name) || enriched.name;
			const onlineMatch = room.onlineMembers.find(
				(m) => (stripSiteSuffix(m.name) || m.name) === targetCleanName,
			);
			const mentionMatch = room.mentionMembers.find(
				(m) => (stripSiteSuffix(m.name) || m.name) === targetCleanName,
			);
			const selfMatch =
				session.currentUser &&
				(stripSiteSuffix(session.currentUser.name) ||
					session.currentUser.name) === targetCleanName
					? session.currentUser
					: null;
			let msgMatch: ChatMessageRecord | undefined;
			for (let i = room.messages.length - 1; i >= 0; i -= 1) {
				const m = room.messages[i];
				if (
					m.kind === "user" &&
					(stripSiteSuffix(m.name) || m.name) === targetCleanName &&
					m.userKey
				) {
					msgMatch = m;
					break;
				}
			}
			const match = onlineMatch || mentionMatch || selfMatch || msgMatch;
			if (match) {
				enriched = {
					...enriched,
					userKey: match.userKey,
					authType:
						enriched.authType ||
						("authType" in match ? match.authType : undefined) ||
						(match.userKey.startsWith("waline:") ? "waline" : "guest"),
					avatar: enriched.avatar || match.avatar,
					url: enriched.url || match.url,
					badge: enriched.badge || match.badge,
					badgeType: enriched.badgeType || match.badgeType,
					isAdmin: enriched.isAdmin ?? match.isAdmin,
					location:
						enriched.location ||
						("location" in match ? match.location : undefined),
				};
			}
		}
		session.userDetailSeed = enriched;
		session.showUserDetailModal = true;
	}

	openPlaylistFromProfile(
		playlistId: string,
		summary?: Partial<PlaylistSummary>,
	): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.session.requestExternalPlaylist(playlistId, summary);
	}

	private syncMemberProfileLists(user: ChatSessionUser): void {
		const { room, session } = this;
		const patchMember = <
			T extends {
				userKey: string;
				name: string;
				avatar?: string;
				url?: string;
				bio?: string;
				status?: string;
			},
		>(
			item: T,
		): T => {
			if (item.userKey !== user.userKey) return item;
			return {
				...item,
				name: user.name,
				avatar: user.avatar,
				url: user.url,
				bio: user.bio,
				status: user.status,
			};
		};
		room.roomOnlineMembers = room.roomOnlineMembers.map(patchMember);
		room.onlineMembers = room.onlineMembers.map(patchMember);
		room.roomMentionMembers = room.roomMentionMembers.map(patchMember);
		room.globalMemberDirectory = room.globalMemberDirectory.map(patchMember);
		if (
			session.userDetailSeed &&
			session.userDetailSeed.userKey === user.userKey
		) {
			session.userDetailSeed = {
				...session.userDetailSeed,
				name: user.name,
				avatar: user.avatar,
				url: user.url,
				bio: user.bio,
				status: user.status,
			};
		}
	}

	private flushPendingProfileUpdate(): void {
		if (!this.pendingProfileUpdate) return;
		const packet = this.pendingProfileUpdate;
		// 这里只负责发出去。成功与否等 /api/profile 真回包（auth:profile_result），
		// 以前发出去就弹「个人资料已更新」，头像写失败也照样报成功。
		if (this.sendPacket(packet)) {
			this.pendingProfileUpdate = null;
		}
	}

	private resetStatusUpdate(): void {
		clearTimeout(this.statusResultTimer);
		this.session.pendingStatusUpdate = null;
		this.profileAuthSocket = null;
		this.session.statusSyncMessage = "";
	}

	private flushStatusUpdate(): void {
		const update = this.session.pendingStatusUpdate;
		if (
			!update ||
			!this.ws ||
			this.ws !== this.profileAuthSocket ||
			this.ws.readyState !== WebSocket.OPEN
		) {
			return;
		}
		if (this.session.currentUser?.userKey !== update.userKey) {
			this.resetStatusUpdate();
			return;
		}
		if (update.sentOn === this.ws) return;
		this.ws.send(
			JSON.stringify({
				type: "auth:update_profile",
				requestId: update.requestId,
				expectedUserKey: update.userKey,
				status: update.status,
				...(update.saved ? { resumeOnly: true } : {}),
			}),
		);
		this.session.pendingStatusUpdate = { ...update, sentOn: this.ws };
	}

	private handleStatusResult(
		packet: Extract<ServerPacket, { type: "auth:status_result" }>,
	): void {
		const update = this.session.pendingStatusUpdate;
		if (
			!update ||
			update.requestId !== packet.requestId ||
			this.session.currentUser?.userKey !== update.userKey
		) {
			return;
		}
		if (packet.stage === "saved") {
			this.session.pendingStatusUpdate = { ...update, saved: true };
			this.session.statusSyncMessage = "网站已保存，正在同步到 Matrix…";
			return;
		}
		clearTimeout(this.statusResultTimer);
		this.session.pendingStatusUpdate = null;
		if (packet.stage === "synced") {
			this.session.statusSyncMessage = "";
			return;
		}
		const messages = {
			save_failed: "网站未能保存状态",
			sync_failed: "网站已保存，Matrix 同步失败",
			superseded: "状态已被较新的修改替代",
			sync_unknown: "网站已保存，尚未收到 Matrix 同步结果",
		};
		this.session.statusSyncMessage = messages[packet.stage];
		if (!this.session.showProfileModal) {
			this.session.showNotice(this.session.statusSyncMessage);
		}
	}

	private requestStatusUpdate(status: string, userKey: string): void {
		clearTimeout(this.statusResultTimer);
		const requestId = createChatRequestId();
		this.session.pendingStatusUpdate = { requestId, userKey, status };
		this.session.statusSyncMessage = "正在保存状态…";
		this.flushStatusUpdate();
		this.statusResultTimer = setTimeout(() => {
			const update = this.session.pendingStatusUpdate;
			if (update?.requestId !== requestId) return;
			this.session.pendingStatusUpdate = null;
			this.session.statusSyncMessage = update.saved
				? "网站已保存，尚未收到 Matrix 同步结果"
				: "尚未收到网站保存确认";
			if (!this.session.showProfileModal) {
				this.session.showNotice(this.session.statusSyncMessage);
			}
		}, 75_000);
	}

	updateProfile(draft: Partial<ChatProfileDraft>): void {
		const { session } = this;
		if (!session.currentUser) return;
		if (typeof draft.status === "string") {
			const status = draft.status.trim();
			if (
				countChatStatusCharacters(status) <= MAX_CHAT_STATUS_CHARACTERS &&
				fitsMatrixStatus(status)
			) {
				this.requestStatusUpdate(status, session.currentUser.userKey);
			}
			return;
		}
		const fields = {
			...(typeof draft.nickname === "string"
				? {
						nickname:
							draft.nickname.trim().slice(0, 16) || session.currentUser.name,
					}
				: {}),
			...(typeof draft.url === "string"
				? { url: draft.url.trim().slice(0, 200) }
				: {}),
			...(typeof draft.bio === "string"
				? { bio: draft.bio.trim().slice(0, 80) }
				: {}),
			...(typeof draft.avatar === "string"
				? {
						avatar: toChatAvatarDisplay(
							draft.avatar.trim().slice(0, 400),
							this.config.normalizedChatServer,
						),
					}
				: {}),
			...(typeof draft.notifyEmail === "boolean"
				? { notifyEmail: draft.notifyEmail }
				: {}),
		};
		const updatedUser: ChatSessionUser = {
			...session.currentUser,
			name: fields.nickname ?? session.currentUser.name,
			badge: getFixedRoleBadge(session.currentUser),
			url: fields.url ?? session.currentUser.url,
			bio: fields.bio ?? session.currentUser.bio,
			avatar: fields.avatar ?? session.currentUser.avatar,
			notifyEmail: fields.notifyEmail ?? session.currentUser.notifyEmail,
		};
		session.currentUser = updatedUser;
		persistStoredChatUser(updatedUser);
		this.syncMemberProfileLists(updatedUser);
		const walineProfile = {
			...(fields.nickname !== undefined
				? { display_name: fields.nickname }
				: {}),
			...(fields.url !== undefined ? { url: fields.url } : {}),
			...(fields.avatar ? { avatar: fields.avatar } : {}),
		};
		if (session.currentUser.authType === "waline") {
			syncChatUserToWalineStorage(updatedUser);
			if (
				session.walineToken &&
				this.config.walineServerUrl &&
				Object.keys(walineProfile).length
			) {
				void fetch(
					`${normalizeServerUrl(this.config.walineServerUrl)}/api/user`,
					{
						method: "PUT",
						headers: {
							"Content-Type": "application/json",
							Authorization: `Bearer ${session.walineToken}`,
						},
						body: JSON.stringify(walineProfile),
					},
				).catch(() => {});
			}
		} else if (session.currentUser.authType === "guest") {
			persistWalineCommentMeta({
				nickname: updatedUser.name,
				email: resolveCurrentUserEmail(updatedUser),
				url: updatedUser.url ?? "",
			});
		}
		this.pendingProfileUpdate = {
			...this.pendingProfileUpdate,
			type: "auth:update_profile",
			...fields,
		};
		this.flushPendingProfileUpdate();
	}

	applyMemberCustomBadges(
		targetUserKey: string,
		badges: ChatCustomBadge[],
	): void {
		const { session, room } = this;
		invalidateUserDetailCache(targetUserKey);
		if (session.currentUser && session.currentUser.userKey === targetUserKey) {
			session.currentUser = { ...session.currentUser, customBadges: badges };
			persistStoredChatUser(session.currentUser);
		}
		room.roomOnlineMembers = room.roomOnlineMembers.map((m) =>
			m.userKey === targetUserKey ? { ...m, customBadges: badges } : m,
		);
		room.roomMentionMembers = room.roomMentionMembers.map((m) =>
			m.userKey === targetUserKey ? { ...m, customBadges: badges } : m,
		);
		room.globalMemberDirectory = room.globalMemberDirectory.map((m) =>
			m.userKey === targetUserKey ? { ...m, customBadges: badges } : m,
		);
		room.messages = room.messages.map((m) =>
			m.userKey === targetUserKey ? { ...m, customBadges: badges } : m,
		);
		for (const [roomKey, cached] of room.roomMessageCache) {
			if (cached.some((m) => m.userKey === targetUserKey)) {
				room.roomMessageCache.set(
					roomKey,
					cached.map((m) =>
						m.userKey === targetUserKey ? { ...m, customBadges: badges } : m,
					),
				);
			}
		}
		if (
			session.userDetailSeed &&
			session.userDetailSeed.userKey === targetUserKey
		) {
			session.userDetailSeed = {
				...session.userDetailSeed,
				customBadges: badges,
			};
		}
		if (session.runtimeRemoteSites) {
			const bareTarget = targetUserKey.startsWith("matrix:")
				? targetUserKey.slice(7)
				: targetUserKey;
			const isSelfAdminTarget =
				targetUserKey === "waline:1" ||
				(session.currentUser?.isAdmin &&
					session.currentUser.userKey === targetUserKey);
			session.runtimeRemoteSites = session.runtimeRemoteSites.map((site) => {
				const matchSiteOwner = isSelfAdminTarget
					? Boolean(site.isSelf)
					: Boolean(
							site.matrixUserId &&
								(site.matrixUserId === targetUserKey ||
									site.matrixUserId === bareTarget),
						);
				return matchSiteOwner ? { ...site, ownerCustomBadges: badges } : site;
			});
		}
	}

	async updateMemberBadges(
		targetUserKey: string,
		badges: ChatCustomBadge[],
	): Promise<boolean> {
		if (!this.session.currentUser?.isAdmin) return false;
		const token = readStoredWalineToken();
		const httpOk = await saveMemberBadges(
			this.config.normalizedChatServer,
			this.room.currentRoom,
			targetUserKey,
			badges,
			token,
		);
		if (httpOk) {
			this.applyMemberCustomBadges(targetUserKey, badges);
			this.session.showNotice("头衔已更新");
			return true;
		}
		return false;
	}

	sendMessage(
		content: string,
		attachments: ImageAttachment[],
		mentionEntities: ChatMentionEntity[] = [],
		replyToUid = "",
		threadRootUid = "",
	): boolean {
		if (!this.session.currentUser) {
			this.session.showAuthModal = true;
			return false;
		}
		const packet: Record<string, unknown> = {
			type: "chat:send",
			content,
			attachments,
			mentionEntities,
		};
		if (replyToUid) packet.replyToUid = replyToUid;
		if (threadRootUid) packet.threadRootUid = threadRootUid;
		return this.sendPacket(packet);
	}

	loadHistory(buffer?: HistoryBuffer): Promise<boolean> {
		const { room } = this;
		if (room.pendingHistoryLoad) return room.pendingHistoryLoad.promise;
		if (!room.isRoomReady || !(buffer?.hasMore ?? room.hasMoreHistory)) {
			return Promise.resolve(false);
		}
		const oldestMsg = buffer?.oldest ?? room.messages[0];
		const oldestId = oldestMsg?.id || room.oldestHistoryId || 0;
		const beforeUid = oldestMsg?.msgUid || "";
		const beforeCreatedAt = oldestMsg?.createdAt || 0;
		if (!beforeUid && !oldestId) return Promise.resolve(false);
		const promise = room.startHistoryLoad(buffer);
		const ok = this.sendPacket({
			type: "chat:load_history",
			beforeId: oldestId,
			beforeUid: beforeUid || undefined,
			beforeCreatedAt: beforeCreatedAt > 0 ? beforeCreatedAt : undefined,
			...(buffer?.targetUid
				? { targetUid: buffer.targetUid, jumpTarget: true }
				: {}),
			...(buffer?.sinceCreatedAt
				? { sinceCreatedAt: buffer.sinceCreatedAt, jumpTarget: true }
				: {}),
		});
		if (!ok) {
			room.finishHistoryLoad();
		}
		return promise;
	}

	async loadHistoryForJump(
		target: { uid?: string; since?: number },
		stillCurrent: () => boolean,
	): Promise<boolean> {
		const { room } = this;
		if (room.pendingHistoryLoad) await room.pendingHistoryLoad.promise;
		if (!stillCurrent()) return false;
		const buffer: HistoryBuffer = {
			batches: [],
			oldest: room.messages[0],
			hasMore: room.hasMoreHistory,
			targetUid: target.uid,
			sinceCreatedAt: target.since,
		};
		const matchesTarget = (message: ChatMessageRecord) =>
			message.msgUid === target.uid || message.matrixEventId === target.uid;
		let found = Boolean(target.uid && room.messages.some(matchesTarget));
		let loaded = true;
		try {
			while (
				buffer.hasMore &&
				(target.uid
					? !found
					: (buffer.oldest?.createdAt ?? 0) > (target.since ?? 0))
			) {
				loaded = await this.loadHistory(buffer);
				if (!loaded || !stillCurrent()) break;
				const batch = buffer.batches.at(-1);
				found = Boolean(target.uid && batch?.some(matchesTarget));
			}
			if (!stillCurrent()) return false;
			if (buffer.batches.length > 0) {
				room.prependHistory(buffer.batches.reverse().flat());
				room.oldestHistoryId = room.messages[0]?.id ?? room.oldestHistoryId;
			}
			room.hasMoreHistory = buffer.hasMore;
			return loaded;
		} finally {
			room.isLoadingHistory = false;
		}
	}

	markRead(timestamp: number, msgUid?: string): boolean {
		const { session, room } = this;
		if (!room.isRoomReady || !Number.isFinite(timestamp) || timestamp <= 0) {
			return false;
		}
		if (
			session.connectionState !== "connected" ||
			!session.isChatPaneActive ||
			!session.isEffectiveFocused ||
			!isDocumentActivelyVisibleAndFocused()
		) {
			return false;
		}
		if (!session.currentUser) {
			room.persistUserLastSeen(room.currentRoom, "guest", timestamp);
			return true;
		}
		if (this.ws?.readyState !== WebSocket.OPEN) return false;
		const shouldSend =
			timestamp > this.lastMarkedServerReadAt ||
			(Boolean(msgUid) &&
				msgUid !== this.lastMarkedServerReadUid &&
				timestamp >= this.lastMarkedServerReadAt);
		if (!shouldSend) return true;
		this.reportFocusState();
		this.lastMarkedServerReadAt = Math.max(
			this.lastMarkedServerReadAt,
			timestamp,
		);
		if (msgUid) {
			this.lastMarkedServerReadUid = msgUid;
		}
		room.persistUserLastSeen(
			room.currentRoom,
			session.currentUser.userKey,
			timestamp,
		);
		this.ws.send(
			JSON.stringify({
				type: "chat:mark_read",
				timestamp,
				...(msgUid ? { msgUid } : {}),
			}),
		);
		return true;
	}

	recallMessage(msgUid: string): void {
		this.sendPacket({ type: "chat:recall", msgUid });
	}

	deleteMessage(msgUid: string): void {
		this.sendPacket({ type: "chat:delete", msgUid });
	}

	toggleReaction(msgUid: string, key: string): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({ type: "chat:reaction", msgUid, key });
	}

	editMessage(
		msgUid: string,
		content: string,
		mentionEntities: ChatMentionEntity[],
	): void {
		this.sendPacket({ type: "chat:edit", msgUid, content, mentionEntities });
	}

	pinMessage(msgUid: string, unpin?: boolean): void {
		this.sendPacket({ type: "chat:pin", msgUid, unpin });
	}

	votePoll(pollUid: string, answerId: string): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({ type: "chat:poll_vote", pollUid, answerId });
	}

	endPoll(pollUid: string): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({ type: "chat:poll_end", pollUid });
	}

	createPoll(question: string, answers: string[], maxSelections: number): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({
			type: "chat:poll_create",
			question,
			answers,
			maxSelections,
		});
	}

	sendTyping(typing: boolean): void {
		if (!this.session.currentUser || this.ws?.readyState !== WebSocket.OPEN) {
			return;
		}
		this.sendPacket({ type: "chat:typing", typing });
	}

	private clearPendingRoomActions(reason = "操作已取消"): void {
		for (const pending of this.pendingRoomActions.values()) {
			clearTimeout(pending.timer);
			pending.resolve({ ok: false, error: reason });
		}
		this.pendingRoomActions.clear();
	}

	private sendRoomAction(
		type: string,
		payload: Record<string, unknown>,
	): Promise<ChatRoomActionResult> {
		if (!this.session.currentUser?.isAdmin) {
			return Promise.resolve({ ok: false, error: "仅站长可执行此操作" });
		}
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
			return Promise.resolve({
				ok: false,
				error: navigator.onLine
					? "正在连接服务器，请稍候重试"
					: "网络已断开，无法同步更改",
			});
		}
		const requestId = `room_act_${Date.now()}_${++this.roomActionSeq}`;
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.pendingRoomActions.delete(requestId);
				resolve({ ok: false, error: "请求超时，请稍后重试" });
			}, 15000);
			this.pendingRoomActions.set(requestId, { resolve, timer });
			this.ws?.send(JSON.stringify({ type, requestId, ...payload }));
		});
	}

	setTopic(topic: string): Promise<ChatRoomActionResult> {
		const clean = topic
			.replace(/[\r\n]+/g, " ")
			.trim()
			.slice(0, 160);
		return this.sendRoomAction("chat:set_topic", { topic: clean });
	}

	setRoomName(roomName: string): Promise<ChatRoomActionResult> {
		const clean = roomName
			.replace(/[\r\n]+/g, " ")
			.trim()
			.slice(0, 80);
		if (!clean) {
			return Promise.resolve({ ok: false, error: "房间名称不能为空" });
		}
		return this.sendRoomAction("chat:set_room_name", { roomName: clean });
	}

	setRoomAvatar(avatar: string): Promise<ChatRoomActionResult> {
		const clean = avatar.trim().slice(0, 400);
		return this.sendRoomAction("chat:set_room_avatar", { avatar: clean });
	}

	setRoomJoinRule(joinRule: ChatRoomJoinRule): Promise<ChatRoomActionResult> {
		return this.sendRoomAction("chat:set_room_join_rule", { joinRule });
	}

	setRoomHistoryVisibility(
		historyVisibility: ChatRoomHistoryVisibility,
	): Promise<ChatRoomActionResult> {
		return this.sendRoomAction("chat:set_room_history_visibility", {
			historyVisibility,
		});
	}

	setRoomGuestAccess(
		guestAccess: ChatRoomGuestAccess,
	): Promise<ChatRoomActionResult> {
		return this.sendRoomAction("chat:set_room_guest_access", { guestAccess });
	}

	setRoomCanonicalAlias(
		canonicalAlias: string,
		altAliases?: string[],
	): Promise<ChatRoomActionResult> {
		return this.sendRoomAction("chat:set_room_canonical_alias", {
			canonicalAlias: canonicalAlias.trim(),
			...(altAliases ? { altAliases } : {}),
		});
	}

	setRoomPowerLevels(
		patch: ChatRoomPowerLevelPatch,
	): Promise<ChatRoomActionResult> {
		return this.sendRoomAction("chat:set_room_power_levels", { patch });
	}

	// ─── Music Actions ───────────────────────────────────────────────────────

	private sendTracedMusicControl(type: string, target?: string): boolean {
		const requestId = createChatRequestId();
		const playUid = this.music.musicState?.current?.uid;
		const sent = this.sendPacket({
			type: `music:${type}`,
			requestId,
			playUid,
			uid: target,
		});
		recordMusicEvent(`command-${type}`, playUid, {
			requestId,
			room: this.room.currentRoom,
			sent,
			target: target ?? "",
		});
		return sent;
	}

	skipTrack(): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		if (this.music.isSkippingTrack) return;
		if (this.sendTracedMusicControl("skip")) {
			this.music.startSkipPending();
		}
	}

	voteSkip(): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		if (this.music.isSkippingTrack) return;
		if (this.sendTracedMusicControl("vote_skip")) {
			this.music.startSkipPending();
		}
	}

	playQueued(uid: string): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		if (this.sendTracedMusicControl("play_queued", uid)) {
			this.music.startSkipPending();
			this.music.pendingPlayQueuedUid = uid;
		}
	}

	removeQueue(uid: string): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({ type: "music:remove", uid });
	}

	removeRotationTrack(track: RotationQueueItem): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({
			type: "music:remove_rotation",
			entryId: track.entryId,
			trackId: track.id,
		});
	}

	shuffleRotation(): void {
		if (!this.session.currentUser) {
			this.session.openAuthModal();
			return;
		}
		this.sendPacket({ type: "music:shuffle_rotation" });
	}

	reportDuration(playUid: string, durationSec: number): void {
		this.sendPacket({ type: "music:report_duration", playUid, durationSec });
	}

	trackEnded(playUid: string): void {
		this.sendPacket({ type: "music:ended", playUid });
	}

	reportError(playUid: string, sourceRevision: number): void {
		this.sendPacket({ type: "music:report_error", playUid, sourceRevision });
	}

	handlePlaybackStatusChange(status: MobilePlaybackStatus): void {
		this.music.patchMobilePlaybackStatus(status);
		const listening = Boolean(
			status.listenIntent &&
				!status.isMuted &&
				status.audioStatus !== "blocked",
		);
		if (
			listening &&
			!this.lastListeningState &&
			typeof window !== "undefined"
		) {
			window.dispatchEvent(new CustomEvent("lx-chat-music-preview-stop"));
		}
		this.lastListeningState = listening;
		const listenKey = `${this.room.currentRoom}:${listening}`;
		if (
			this.ws?.readyState === WebSocket.OPEN &&
			listenKey !== this.lastListenPacket
		) {
			this.ws.send(JSON.stringify({ type: "music:listen", listening }));
			this.lastListenPacket = listenKey;
		}
		if (!this.hasAppMounted) return;
		if (typeof status.listenIntent === "boolean") {
			this.music.isListeningIntent = status.listenIntent;
		}
		if (typeof status.volume === "number") {
			this.music.memoryVolume = status.volume;
		}
	}

	async searchOnline(
		keyword: string,
		options?: {
			signal?: AbortSignal;
			page?: number;
			provider?: "qq" | "netease" | "kugou" | "youtube";
		},
	): Promise<MusicSearchResponse> {
		return searchOnlineMusic(
			this.config.normalizedChatServer,
			keyword,
			options,
		);
	}

	private listenAfterSongRequest(roomId: string): void {
		const current = this.music.musicState?.current;
		if (
			!current ||
			roomId !== this.room.currentRoom ||
			current.requesterKey !== this.session.currentUser?.userKey
		) {
			return;
		}
		this.music.pendingSongListen = { room: roomId, playUid: current.uid };
		this.ensureMusicPanelLoaded();
	}

	enqueueTrack(track: ChatMusicTrack, anchor?: HTMLElement): Promise<boolean> {
		return this.sendSongRequest(track, { anchor });
	}

	randomEnqueue(playlistId: string): Promise<boolean> {
		if (this.music.pendingRandomRequestId) return Promise.resolve(false);
		return this.sendSongRequest(undefined, { randomPlaylistId: playlistId });
	}

	private async sendSongRequest(
		track: ChatMusicTrack | undefined,
		{
			anchor,
			fromOffer = false,
			offerId,
			choiceId,
			randomPlaylistId,
		}: {
			anchor?: HTMLElement;
			fromOffer?: boolean;
			offerId?: string;
			choiceId?: string;
			randomPlaylistId?: string;
		},
	): Promise<boolean> {
		const { session, room, music } = this;
		if (!session.currentUser) {
			session.openAuthModal();
			return false;
		}
		const targetRoom = room.currentRoom;
		const requestId = createChatRequestId();
		return new Promise<boolean>((resolve) => {
			const reportUnsent = (message: string) => {
				if (targetRoom !== room.currentRoom) return;
				if (fromOffer && music.songOfferOrigin && track) {
					music.rotationAction = { entryId: track.id, message };
				} else {
					session.showNotice(message, "error");
				}
			};
			let timer: number | undefined;
			const setWaiting = (waiting: boolean) => {
				window.clearTimeout(timer);
				if (!waiting) {
					timer = window.setTimeout(() => {
						finish(false);
						reportUnsent("点歌未收到回应，请先查看待播队列");
						recordMusicEvent("enqueue-timeout", requestId, {
							room: targetRoom,
						});
					}, 43_000);
				}
			};
			const finish = (ok: boolean) => {
				window.clearTimeout(timer);
				music.songRequests.delete(requestId);
				if (music.pendingRandomRequestId === requestId) {
					music.pendingRandomRequestId = null;
				}
				resolve(ok);
			};
			music.songRequests.set(requestId, {
				room: targetRoom,
				track,
				anchor,
				randomPlaylistId,
				fromOffer,
				finish,
				setWaiting,
			});
			setWaiting(false);
			if (randomPlaylistId) music.pendingRandomRequestId = requestId;
			const packet = {
				type: "music:enqueue",
				requestId,
				allowAlternatives: true,
				offerId,
				choiceId,
				randomPlaylistId,
				track: track && {
					id: track.id,
					provider: track.provider,
					sourceId: track.sourceId,
					sourcePlatform: track.sourcePlatform,
					playlistId: track.playlistId,
					position: track.position,
					title: track.title,
					artist: track.artist,
					album: track.album,
					cover: track.cover,
					durationSec: track.durationSec ?? 0,
				},
			};
			try {
				if (this.sendPacket(packet)) {
					recordMusicEvent("enqueue-sent", requestId, {
						room: targetRoom,
						title: track?.title ?? "",
						artist: track?.artist ?? "",
						sourceId: track?.sourceId ?? "",
						playlistId: track?.playlistId ?? randomPlaylistId ?? "",
					});
					return;
				}
			} catch (error) {
				console.warn("Unable to send song request", error);
			}
			finish(false);
			reportUnsent("连接暂时不可用，请重试");
			recordMusicEvent("enqueue-not-sent", requestId, { room: targetRoom });
		});
	}

	async shareMusicTrack(track: ChatMusicTrack): Promise<boolean> {
		const { session, room } = this;
		if (!session.currentUser) {
			session.openAuthModal();
			return false;
		}
		const targetRoom = room.currentRoom;
		const auth = session.currentAuth;
		const socket = this.ws;
		const key = JSON.stringify([
			targetRoom,
			session.currentUser.userKey,
			track.id || [track.title, track.artist],
		]);
		const revision = this.shareRoomRevision;
		const stillHere = () =>
			!this.isUnmounted &&
			revision === this.shareRoomRevision &&
			targetRoom === room.currentRoom &&
			auth === session.currentAuth &&
			socket === this.ws;
		if (this.sharingTracks.has(key)) return false;
		this.sharingTracks.add(key);
		session.showNotice(`正在准备分享《${track.title}》`, "share");
		const slow = window.setTimeout(() => {
			if (stillHere()) {
				session.showNotice(
					`正在为《${track.title}》查找并准备可试听的音频`,
					"share",
				);
			}
		}, 3200);
		let receiptKey = "";
		let receiptTimer: number | undefined;
		try {
			const content = await buildMusicSharePayload({
				chatServerUrl: this.config.normalizedChatServer,
				auth: auth ?? undefined,
				track,
			});
			if (!stillHere()) return false;
			window.clearTimeout(slow);
			const card = parseLxShareCard(content);
			if (card?.kind !== "music" || !card.sharedAudioUrl) {
				throw new Error("暂时没能生成可试听的分享链接");
			}
			const nextKey = JSON.stringify([targetRoom, card.sharedAudioUrl]);
			if (this.shareReceipts.has(nextKey)) return false;
			receiptKey = nextKey;
			const receipt = new Promise<boolean | null>((resolve) => {
				this.shareReceipts.set(receiptKey, resolve);
				receiptTimer = window.setTimeout(() => resolve(null), 6000);
			});
			if (!this.sendMessage(content, [], [])) {
				throw new Error("聊天连接暂时不可用");
			}
			const received = await receipt;
			if (!stillHere()) return false;
			if (received === false) throw new Error("分享音频已失效，请重试");
			if (received === null) {
				session.showNotice(
					"没有收到聊天室的发送回执，请先查看消息记录",
					"default",
				);
				return false;
			}
			session.showNotice(`已分享《${track.title}》到聊天室`, "share");
			return true;
		} catch (error) {
			if (stillHere()) {
				const reason =
					error instanceof Error ? error.message : "暂时没能准备好音频";
				session.showNotice(
					`《${track.title}》还没发出。${reason}`,
					"default",
					() => {
						if (stillHere()) void this.shareMusicTrack(track);
					},
				);
			}
			return false;
		} finally {
			window.clearTimeout(slow);
			window.clearTimeout(receiptTimer);
			this.shareReceipts.delete(receiptKey);
			this.sharingTracks.delete(key);
		}
	}

	private sendRotationRequest(
		track: RotationQueueItem,
		choiceId?: string,
	): void {
		const { session, music, room } = this;
		if (!session.currentUser) {
			session.openAuthModal();
			return;
		}
		if (music.rotationRequestId) return;
		const entryId = track.entryId ?? track.id;
		const offer = choiceId ? music.rotationAction?.offer : undefined;
		if (choiceId && !offer) return;
		const requestId = createChatRequestId();
		const playUid = music.musicState?.current?.uid ?? "";
		const command = offer
			? { type: "music:confirm_rotation", offerId: offer.token, choiceId }
			: {
					type: "music:play_rotation",
					entryId: track.entryId,
					trackId: track.id,
					track: {
						id: track.id,
						title: track.title,
						artist: track.artist,
						album: track.album,
						durationSec: track.durationSec,
						pic: track.pic,
						source: track.sourcePlatform,
						sourceTrackId: track.sourceTrackId,
						sourceId: track.sourceTrackId,
					},
				};
		const sent = this.sendPacket({
			...command,
			requestId,
			playUid,
		});
		if (!sent) {
			music.rotationAction = {
				entryId,
				offer,
				code: "SOURCE_TEMPORARY",
				message: "连接暂时不可用，请重试",
			};
			return;
		}
		recordMusicEvent(
			choiceId ? "command-confirm_rotation" : "command-play_rotation",
			track.id,
			{
				requestId,
				room: room.currentRoom,
				title: track.title,
				artist: track.artist ?? "",
			},
		);
		music.rotationOrigin = track;
		if (!choiceId) music.rotationOfferPlayUid = playUid;
		music.rotationAction = { entryId, offer, pending: true };
		music.rotationRequestId = requestId;
		music.setRotationRequestTimer(
			() => {
				music.clearRotationRequest();
				music.rotationAction = {
					entryId,
					offer,
					code: "SOURCE_TEMPORARY",
					message: "未收到切播结果，请检查当前播放后重试",
				};
			},
			track.entryId ? 43_000 : 6000,
		);
	}

	playRotationTrack(track: RotationQueueItem, anchor?: HTMLElement): void {
		if (!this.music.rotationRequestId) this.music.versionAnchor = anchor;
		this.sendRotationRequest(track);
	}

	private showVersionOffer(offer: RotationOffer): void {
		const { music } = this;
		const entryId = music.rotationAction?.entryId;
		if (!entryId) return;
		music.rotationOfferOpen = true;
		void tick().then(() => {
			if (music.rotationAction?.offer?.token !== offer.token) return;
			const focused = document.activeElement;
			if (focused === document.body || music.versionAnchor?.contains(focused)) {
				music.versionPopover
					?.querySelector<HTMLElement>("[data-version-choice]")
					?.focus({ preventScroll: true });
			}
		});
		music.setRotationOfferTimer(
			() => {
				if (
					music.rotationAction?.offer?.token !== offer.token ||
					music.rotationAction.pending
				) {
					return;
				}
				music.rotationAction = {
					entryId,
					code: "OFFER_EXPIRED",
					message: "可播版本已过期，请重新查找",
				};
			},
			Math.max(0, offer.expiresAt - music.serverNow()),
		);
	}

	submitVersionOffer(choiceId?: string): void {
		const { music, session } = this;
		if (music.rotationAction?.pending) return;
		if (!music.songOfferOrigin) {
			if (music.rotationOrigin) {
				this.sendRotationRequest(music.rotationOrigin, choiceId);
			}
			return;
		}
		const origin = music.songOfferOrigin;
		const offer = choiceId ? music.rotationAction?.offer : undefined;
		if (choiceId && !offer) return;
		if (!session.currentUser) {
			music.clearRotationAction();
			session.openAuthModal();
			return;
		}
		music.rotationAction = { entryId: origin.id, offer, pending: true };
		void this.sendSongRequest(origin, {
			anchor: music.versionAnchor,
			fromOffer: true,
			offerId: offer?.token,
			choiceId,
		});
	}

	searchForAnotherVersion(): void {
		const { music, session } = this;
		if (!music.rotationOrigin || music.rotationAction?.pending) return;
		const query = [music.rotationOrigin.title, music.rotationOrigin.artist]
			.filter(Boolean)
			.join(" ");
		music.clearRotationAction();
		session.showUserDetailModal = false;
		music.triggerFallbackSearch(query);
		session.mobileDrawer = "music";
		session.splitRoomOpen = false;
		this.ensureMusicPanelLoaded();
	}

	// ─── HTTP Polling Helpers ────────────────────────────────────────────────

	async refreshGlobalPresence(): Promise<void> {
		if (!this.config.normalizedChatServer || this.isUnmounted) return;
		const reqRoom = this.room.currentRoom;
		try {
			const separator = this.config.normalizedChatServer.includes("?")
				? "&"
				: "?";
			const response = await fetch(
				`${this.config.normalizedChatServer}/api/presence${separator}room=${encodeURIComponent(reqRoom)}&_t=${Date.now()}`,
				{ cache: "no-store" },
			);
			if (!response.ok) return;
			const rawText = await response.text();
			const cacheKey = `${reqRoom}:${rawText}`;
			if (cacheKey === this.lastPresenceRaw) return;
			const data = JSON.parse(rawText) as {
				members: ChatOnlineMember[];
				observers?: ChatOnlineMember[];
				totalCount: number;
			};
			if (
				!this.isUnmounted &&
				this.room.currentRoom === reqRoom &&
				Array.isArray(data.members)
			) {
				this.lastPresenceRaw = cacheKey;
				const currentKey = this.session.currentUser?.userKey;
				this.room.onlineMembers = data.members.map((m) =>
					currentKey && m.userKey === currentKey
						? { ...m, roomId: this.room.currentRoom }
						: m,
				);
				if (Array.isArray(data.observers)) {
					this.room.observers = uniqueObservers(data.observers);
				}
				this.room.totalOnlineCount = data.totalCount;
			}
		} catch {
			// Keep the most recent snapshot until the next refresh.
		}
	}

	async refreshMemberDirectory(): Promise<void> {
		if (!this.config.normalizedChatServer || this.isUnmounted) return;
		try {
			const separator = this.config.normalizedChatServer.includes("?")
				? "&"
				: "?";
			const response = await fetch(
				`${this.config.normalizedChatServer}/api/members${separator}_t=${Date.now()}`,
				{ cache: "no-store" },
			);
			if (!response.ok) return;
			const rawText = await response.text();
			if (rawText === this.lastMemberDirectoryRaw) return;
			const data = JSON.parse(rawText) as {
				members: Array<{
					userKey: string;
					authType: "waline" | "guest";
					name: string;
					avatar: string;
					url: string;
					badge: string;
					badgeType: ChatMentionCandidate["badgeType"];
					isAdmin: boolean;
					bio: string;
					status: string;
					location?: string;
					lastSeenAt: number;
				}>;
			};
			if (this.isUnmounted || !Array.isArray(data.members)) return;
			this.lastMemberDirectoryRaw = rawText;
			this.room.globalMemberDirectory = data.members.map((member) => ({
				userKey: member.userKey,
				authType: member.authType,
				name: member.name,
				avatar: member.avatar || "",
				url: member.url || "",
				badge: member.badge || "",
				badgeType: member.badgeType,
				isAdmin: Boolean(member.isAdmin),
				online: false,
				status: member.status || "",
				bio: member.bio || "",
				location: member.location || "",
				lastSeenAt: member.lastSeenAt || 0,
			}));
		} catch {
			// Keep previous snapshot
		}
	}

	async refreshSpectatorHistory(): Promise<void> {
		if (
			!this.config.normalizedChatServer ||
			this.isUnmounted ||
			!this.session.currentUser?.isAdmin
		) {
			this.room.spectatorHistory = [];
			return;
		}
		try {
			const separator = this.config.normalizedChatServer.includes("?")
				? "&"
				: "?";
			const response = await fetch(
				`${this.config.normalizedChatServer}/api/spectators/history${separator}limit=30&_t=${Date.now()}`,
				{ cache: "no-store" },
			);
			if (!response.ok) return;
			const data = (await response.json()) as {
				ok: boolean;
				records: ChatSpectatorRecord[];
			};
			if (!this.isUnmounted && Array.isArray(data.records)) {
				this.room.spectatorHistory = data.records;
			}
		} catch {
			// Keep previous snapshot
		}
	}

	// ─── App Lifecycle Mount ─────────────────────────────────────────────────

	mount(): () => void {
		const { session, room, music, theme, config } = this;
		this.isUnmounted = false;

		const detachThemeListeners = theme.attachListeners();

		const mobileLayoutQuery = window.matchMedia("(width < 768px)");
		const tabletLayoutQuery = window.matchMedia(
			"(768px <= width <= 1180px), (768px <= width <= 1366px) and (hover: none) and (pointer: coarse)",
		);
		session.isMobileLayout = mobileLayoutQuery.matches;
		session.isTabletLayout =
			!mobileLayoutQuery.matches && tabletLayoutQuery.matches;
		const handleMobileLayoutChange = () => {
			session.isMobileLayout = mobileLayoutQuery.matches;
			session.isTabletLayout =
				!mobileLayoutQuery.matches && tabletLayoutQuery.matches;
			session.mobileDrawer = "none";
			session.resetDrawerDrag();
			if (
				session.centerViewMode === "stats" &&
				(session.isMobileLayout ||
					(session.isTabletLayout && !session.statsModeExplicitInSession))
			) {
				session.centerViewMode = "chat";
				session.showStatsModal = true;
			}
		};
		mobileLayoutQuery.addEventListener("change", handleMobileLayoutChange);
		tabletLayoutQuery.addEventListener("change", handleMobileLayoutChange);

		window.__fireflyMusic?.stop?.();
		session.initBaseDocumentTitle();
		session.currentAuth = resolveInitialAuth();
		session.walineToken =
			session.currentAuth?.kind === "waline" ? session.currentAuth.token : "";
		if (!session.currentUser) {
			session.currentUser = readInitialCachedUser();
		}

		void consumeUrlWalineToken(config.walineServerUrl).then((res) => {
			if (res?.token) {
				if (
					!this.isUnmounted &&
					(session.currentAuth?.kind !== "waline" ||
						session.currentAuth.token !== res.token)
				) {
					this.authenticated({ kind: "waline", token: res.token });
				}
				return;
			}
			if (
				!this.isUnmounted &&
				session.currentAuth?.kind === "waline" &&
				!readStoredWalineToken()
			) {
				clearWalineAuth();
				session.currentAuth = resolveInitialAuth();
				session.walineToken =
					session.currentAuth?.kind === "waline"
						? session.currentAuth.token
						: "";
				this.connectRoom(room.currentRoom);
			}
		});

		this.hasAppMounted = true;
		session.refreshPushDisplay();

		const urlParams = new URLSearchParams(window.location.search);
		const paramRoom = urlParams.get("room")?.trim().toLowerCase() || "";
		const storedRoom = room.readStoredRoom();
		if (paramRoom && room.rooms.some((r) => r.id === paramRoom)) {
			room.currentRoom = paramRoom;
		} else if (storedRoom && room.rooms.some((r) => r.id === storedRoom)) {
			room.currentRoom = storedRoom;
		}
		room.persistStoredRoom(room.currentRoom);
		const paramMsg = urlParams.get("msg")?.trim() || "";
		if (paramMsg) {
			session.targetMessageUid = paramMsg;
		}

		session.isWindowFocused = isDocumentActivelyVisibleAndFocused();
		this.connectRoom(room.currentRoom);
		if (!session.isMobileLayout) {
			this.ensureMusicPanelLoaded();
		}
		this.secondaryStartupTimer = window.setTimeout(
			() => this.runSecondaryStartup(),
			600,
		);

		let presenceTick = 0;
		const presenceTimer = window.setInterval(() => {
			if (!document.hidden) {
				presenceTick += 1;
				this.sampleRoomClock(this.ws);
				if (session.connectionState !== "connected" || presenceTick % 3 === 0) {
					void this.refreshGlobalPresence();
				}
			}
		}, 15000);

		let memberTick = 0;
		const memberTimer = window.setInterval(() => {
			if (!document.hidden) {
				memberTick += 1;
				if (session.connectionState !== "connected" || memberTick % 4 === 0) {
					void this.refreshMemberDirectory();
					void this.refreshSpectatorHistory();
				}
			}
		}, 15000);

		const playlistTimer = window.setInterval(() => {
			if (!document.hidden) {
				music.bumpPlaylistRefresh();
			}
		}, 30000);

		const IDLE_AWAY_MS = 60 * 1000;
		let idleAwayTimer: number | null = null;
		let lastActivityResetAt = 0;
		let lastMouseX = -1;
		let lastMouseY = -1;

		const resetIdleTimer = (event?: Event) => {
			if (!isDocumentActivelyVisibleAndFocused()) return;
			if (event instanceof MouseEvent && event.type === "mousemove") {
				if (
					lastMouseX >= 0 &&
					Math.abs(event.clientX - lastMouseX) +
						Math.abs(event.clientY - lastMouseY) <
						4
				) {
					return;
				}
				lastMouseX = event.clientX;
				lastMouseY = event.clientY;
			}
			const now = Date.now();
			if (session.isIdleAway) {
				session.isIdleAway = false;
				this.reportFocusState();
			} else if (now - lastActivityResetAt < 1000) {
				return;
			}
			lastActivityResetAt = now;
			if (idleAwayTimer !== null) window.clearTimeout(idleAwayTimer);
			idleAwayTimer = window.setTimeout(() => {
				session.isIdleAway = true;
				this.reportFocusState();
			}, IDLE_AWAY_MS);
		};

		const syncFocusState = () => {
			const focused = isDocumentActivelyVisibleAndFocused();
			session.isWindowFocused = focused;
			this.reportFocusState();
			if (focused) {
				resetIdleTimer();
				session.restoreDocumentTitle();
			}
		};

		const handleWindowFocus = () => {
			session.restoreDocumentTitle();
			session.refreshPushDisplay();
			syncFocusState();
		};
		const handleWindowBlur = () => {
			session.isWindowFocused = false;
			this.reportFocusState();
		};
		const handlePageHide = () => {
			session.isWindowFocused = false;
			this.reportFocusState();
		};
		const handlePageFreeze = () => {
			session.isWindowFocused = false;
			this.reportFocusState();
		};
		const handlePageShowOrResume = () => {
			syncFocusState();
		};

		let focusSyncTimer: number | null = null;
		const stopFocusSyncTimer = () => {
			if (focusSyncTimer !== null) {
				window.clearInterval(focusSyncTimer);
				focusSyncTimer = null;
			}
		};
		const startFocusSyncTimer = () => {
			if (focusSyncTimer !== null || isDocumentHidden() || this.isUnmounted) {
				return;
			}
			focusSyncTimer = window.setInterval(() => {
				if (isDocumentHidden()) {
					if (session.isWindowFocused) {
						session.isWindowFocused = false;
						this.reportFocusState();
					}
					stopFocusSyncTimer();
					return;
				}
				if (typeof document.hasFocus === "function") {
					const focused = document.hasFocus();
					if (focused !== session.isWindowFocused) {
						session.isWindowFocused = focused;
						this.reportFocusState();
						if (focused) resetIdleTimer();
					}
				}
			}, 800);
		};

		const handleVisibility = () => {
			if (isDocumentHidden()) {
				stopFocusSyncTimer();
				session.isWindowFocused = false;
				this.reportFocusState();
			} else {
				session.isWindowFocused =
					typeof document.hasFocus === "function" ? document.hasFocus() : true;
				this.reportFocusState();
				if (session.isWindowFocused) resetIdleTimer();
				session.restoreDocumentTitle();
				startFocusSyncTimer();
				void this.refreshGlobalPresence();
				void this.refreshMemberDirectory();
				void this.refreshSpectatorHistory();
				if (this.ws && this.ws.readyState === WebSocket.OPEN) {
					this.sampleRoomClock(this.ws, true);
				} else if (!this.ws && !this.isUnmounted) {
					this.connectRoom(room.currentRoom);
				}
			}
		};
		syncFocusState();
		startFocusSyncTimer();

		const handleWalineStorageSync = (e: StorageEvent) => {
			if (this.isUnmounted) return;
			if (
				e.key !== "WALINE_USER" &&
				e.key !== "TOKEN" &&
				e.key !== "WALINE_ADMIN_TOKEN" &&
				e.key !== GUEST_TOKEN_STORAGE_KEY &&
				e.key !== CHAT_SESSION_USER_KEY
			) {
				return;
			}
			if (
				!e.newValue &&
				(e.key === "WALINE_USER" ||
					e.key === "TOKEN" ||
					e.key === GUEST_TOKEN_STORAGE_KEY ||
					e.key === CHAT_SESSION_USER_KEY)
			) {
				const activeAuth = resolveInitialAuth();
				if (!activeAuth && session.currentUser) {
					session.currentAuth = null;
					session.walineToken = "";
					session.currentUser = null;
					clearStoredChatUser();
					this.sendPacket({ type: "auth:logout" });
				}
				return;
			}
			if (e.key === CHAT_SESSION_USER_KEY && e.newValue) {
				try {
					const parsed = JSON.parse(e.newValue) as ChatSessionUser;
					if (parsed?.userKey) {
						session.currentUser = parsed;
					}
				} catch {
					// Ignore
				}
				return;
			}
			const nextToken = readStoredWalineToken();
			if (
				nextToken &&
				(session.currentAuth?.kind !== "waline" ||
					session.currentAuth.token !== nextToken)
			) {
				session.showAuthModal = false;
				this.authenticated({ kind: "waline", token: nextToken });
			}
		};

		const handlePushStorage = () => session.refreshPushDisplay();

		const onPreviewState = (event: Event) => {
			const playing = Boolean(
				(event as CustomEvent<{ playing?: boolean }>).detail?.playing,
			);
			if (playing) {
				music.musicPanelRef?.pauseListeningControl?.();
			}
		};

		document.addEventListener("visibilitychange", handleVisibility);
		document.addEventListener("freeze", handlePageFreeze);
		document.addEventListener("resume", handlePageShowOrResume);
		window.addEventListener("focus", handleWindowFocus);
		window.addEventListener("blur", handleWindowBlur);
		window.addEventListener("pagehide", handlePageHide);
		window.addEventListener("pageshow", handlePageShowOrResume);
		window.addEventListener("offline", this.handleNetworkOffline);
		window.addEventListener("online", this.handleNetworkOnline);
		window.addEventListener("storage", handleWalineStorageSync);
		window.addEventListener("storage", handlePushStorage);
		window.addEventListener("mousemove", resetIdleTimer, { passive: true });
		window.addEventListener("pointerdown", resetIdleTimer, { passive: true });
		window.addEventListener("keydown", resetIdleTimer, { passive: true });
		window.addEventListener("wheel", resetIdleTimer, { passive: true });
		window.addEventListener("touchstart", resetIdleTimer, { passive: true });
		window.addEventListener("lx-chat-music-preview-state", onPreviewState);

		return () => {
			detachThemeListeners();
			this.isUnmounted = true;
			updatePlaybackDiagnostic(null, null, "", false);
			room.dispose();
			music.dispose();
			session.dispose();
			privateMusic.resetSessionState();
			if (this.secondaryStartupTimer !== null) {
				window.clearTimeout(this.secondaryStartupTimer);
				this.secondaryStartupTimer = null;
			}
			window.clearInterval(presenceTimer);
			window.clearInterval(memberTimer);
			window.clearInterval(playlistTimer);
			stopFocusSyncTimer();
			if (idleAwayTimer !== null) window.clearTimeout(idleAwayTimer);
			document.removeEventListener("visibilitychange", handleVisibility);
			document.removeEventListener("freeze", handlePageFreeze);
			document.removeEventListener("resume", handlePageShowOrResume);
			window.removeEventListener("focus", handleWindowFocus);
			window.removeEventListener("blur", handleWindowBlur);
			window.removeEventListener("pagehide", handlePageHide);
			window.removeEventListener("pageshow", handlePageShowOrResume);
			window.removeEventListener("offline", this.handleNetworkOffline);
			window.removeEventListener("online", this.handleNetworkOnline);
			window.removeEventListener("storage", handleWalineStorageSync);
			window.removeEventListener("storage", handlePushStorage);
			window.removeEventListener("mousemove", resetIdleTimer);
			window.removeEventListener("pointerdown", resetIdleTimer);
			window.removeEventListener("keydown", resetIdleTimer);
			window.removeEventListener("wheel", resetIdleTimer);
			window.removeEventListener("touchstart", resetIdleTimer);
			window.removeEventListener("lx-chat-music-preview-state", onPreviewState);
			mobileLayoutQuery.removeEventListener("change", handleMobileLayoutChange);
			tabletLayoutQuery.removeEventListener("change", handleMobileLayoutChange);
			this.clearReconnectTimer();
			this.resetStatusUpdate();
			this.clearPendingRoomActions();
			this.closePendingSocket();
			if (this.ws) {
				try {
					this.ws.close(1000, "unmount");
				} catch {
					// Ignore
				}
				this.ws = null;
			}
		};
	}
}
