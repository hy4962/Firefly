import type {
	InterconnectSite,
	InterconnectSiteConfig,
} from "@/types/chatConfig";
import {
	chatPushUnavailableReason,
	disableChatPush,
	enableChatPush,
	isIOSDevice,
	prepareChatPush,
	readChatPushSettings,
	requestNotificationPermission,
	supportsChatPush,
	testChatPush,
	updateChatPushMode,
} from "../chatPush";
import { formatSwipeBackdropAlpha } from "../chatSwipeDismiss";
import type {
	ChatDesktopNotificationMode,
	ChatSessionUser,
	ChatUserDetailSeed,
	ConnectionState,
	PlaylistSummary,
} from "../chatTypes";
import { readInitialCachedUser, resolveInitialAuth } from "../services/auth";
import { getOrCreateVisitorId } from "../services/format";

export type StatsDisplayMode = "center" | "modal";
export type ChatNoticeTone = "default" | "error" | "success" | "share";
export type ChatAuthToken = { kind: "waline" | "guest"; token: string };

const STATS_MODE_STORAGE_KEY = "fireflyChatStatsMode";
const NOTIFICATION_MODE_STORAGE_KEY = "fireflyChatDesktopNotificationMode";
const NOTIFICATION_STORAGE_KEY = "fireflyChatDesktopNotification";

function loadStoredStatsDisplayMode(): StatsDisplayMode {
	if (typeof window === "undefined") return "center";
	try {
		const raw = localStorage.getItem(STATS_MODE_STORAGE_KEY);
		if (raw === "center" || raw === "modal") return raw;
	} catch {
		// Ignore
	}
	return "center";
}

function cleanDocumentTitle(title: string): string {
	return (title || "")
		.replace(/^(\[(?:有人提到了你|提到了你)\]\s*)+/gu, "")
		.trim();
}

export function isDocumentActivelyVisibleAndFocused(): boolean {
	if (typeof document === "undefined") return false;
	if (document.hidden || document.visibilityState !== "visible") return false;
	if (typeof document.hasFocus === "function" && !document.hasFocus()) {
		return false;
	}
	return true;
}

export function isDocumentHidden(): boolean {
	if (typeof document === "undefined") return false;
	return document.hidden || document.visibilityState !== "visible";
}

export function pushTestStorageKey(userKey: string): string {
	return `fireflyChatPushTestUntil:${userKey}`;
}

export class ChatSessionStore {
	readonly splitLayoutBreakpoint: number = 1100;
	readonly roomPanelId: string = "chat-room-panel";

	// Auth & session
	currentAuth: ChatAuthToken | null = $state.raw(resolveInitialAuth());
	currentUser: ChatSessionUser | null = $state(readInitialCachedUser());
	walineToken: string = $state(
		this.currentAuth?.kind === "waline" ? this.currentAuth.token : "",
	);
	connectionState: ConnectionState = $state("idle");
	isWindowFocused: boolean = $state(false);
	isIdleAway: boolean = $state(false);

	// Status sync
	pendingStatusUpdate: {
		requestId: string;
		userKey: string;
		status: string;
		sentOn?: WebSocket;
		saved?: boolean;
	} | null = $state.raw(null);
	statusSyncMessage: string = $state("");

	// Interconnect sites
	runtimeRemoteSites: InterconnectSiteConfig[] | null = $state(null);

	// Global toast / notice
	noticeText: string = $state("");
	noticeVisible: boolean = $state(false);
	noticeTone: ChatNoticeTone = $state("default");
	retryShare: (() => void) | null = $state(null);
	private noticeTimer: number | null = null;

	// Layout & drawers
	mobileDrawer: "none" | "room" | "music" = $state("none");
	isMobileLayout: boolean = $state(false);
	isTabletLayout: boolean = $state(false);
	stageContentRect: DOMRectReadOnly | undefined = $state(undefined);
	splitRoomOpen: boolean = $state(false);
	drawerDragTarget: "none" | "room" | "music" | "split-room" = $state("none");
	drawerDragX: number = $state(0);
	isDrawerDragging: boolean = $state(false);
	drawerDragProgress: number = $state(0);

	// Modals & overlays
	showProfileModal: boolean = $state(false);
	showAuthModal: boolean = $state(false);
	showUserDetailModal: boolean = $state(false);
	showPollCreateModal: boolean = $state(false);
	showRoomInfoModal: boolean = $state(false);
	showStatsModal: boolean = $state(false);
	showInterconnect: boolean = $state(false);
	statsOpenedFromRoomInfo: boolean = $state(false);
	centerViewMode: "chat" | "stats" = $state("chat");
	statsDisplayMode: StatsDisplayMode = $state(loadStoredStatsDisplayMode());
	statsModeExplicitInSession = false;
	statsUnreadCount: number = $state(0);
	userDetailSeed: ChatUserDetailSeed | null = $state(null);
	externalPlaylistRequest:
		| { playlistId: string; seq: number; summary?: Partial<PlaylistSummary> }
		| undefined = $state(undefined);
	mentionEvent: { name: string; userKey?: string; seq: number } | undefined =
		$state(undefined);
	targetMessageUid: string = $state("");

	// Browser Push state
	pushSaving: boolean = $state(false);
	pushTesting: boolean = $state(false);
	pushTestUntil: number = $state(0);
	pushTestSeconds: number = $state(0);
	pushNeedsMigration: boolean = $state(false);
	desktopNotificationMode: ChatDesktopNotificationMode = $state("off");
	desktopNotificationPermission: NotificationPermission = $state("default");

	private preparedPush:
		| Awaited<ReturnType<typeof prepareChatPush>>
		| undefined = undefined;
	private pushPreparation:
		| Promise<Awaited<ReturnType<typeof prepareChatPush>>>
		| undefined = undefined;
	private pushOperation: Promise<void> | undefined = undefined;
	private pushLoggingOut = false;
	private pendingPushMode:
		| {
				server: string;
				auth: ChatAuthToken;
				userKey: string;
				mode: ChatDesktopNotificationMode;
		  }
		| undefined = undefined;

	private baseDocumentTitle = "";
	private mentionSeq = 0;
	private externalPlaylistSeq = 0;
	private pushCooldownTimer: ReturnType<typeof setTimeout> | undefined =
		undefined;

	get isEffectiveFocused(): boolean {
		return this.isWindowFocused && !this.isIdleAway;
	}

	get isSplitLayout(): boolean {
		return (
			!this.isMobileLayout &&
			this.stageContentRect !== undefined &&
			this.stageContentRect.width < this.splitLayoutBreakpoint
		);
	}

	get isChatPaneActive(): boolean {
		return (
			this.mobileDrawer === "none" &&
			!(this.isSplitLayout && this.splitRoomOpen)
		);
	}

	get desktopNotificationEnabled(): boolean {
		return this.desktopNotificationMode !== "off";
	}

	get drawerBackdropOpacity(): string | undefined {
		return this.isDrawerDragging &&
			(this.drawerDragTarget === "room" || this.drawerDragTarget === "music")
			? formatSwipeBackdropAlpha(this.drawerDragProgress, 0.08, 0.92)
			: undefined;
	}

	get isPushLoggingOut(): boolean {
		return this.pushLoggingOut;
	}

	set isPushLoggingOut(value: boolean) {
		this.pushLoggingOut = value;
	}

	get currentPushOperation(): Promise<void> | undefined {
		return this.pushOperation;
	}

	clearPreparedPush(): void {
		this.preparedPush = undefined;
	}

	initBaseDocumentTitle(): void {
		if (typeof document !== "undefined") {
			this.baseDocumentTitle = cleanDocumentTitle(document.title);
		}
	}

	updateMentionDocumentTitle(): void {
		if (typeof document === "undefined") return;
		const clean =
			cleanDocumentTitle(this.baseDocumentTitle || document.title) || "聊天室";
		this.baseDocumentTitle = clean;
		if (!document.title.startsWith("[提到了你]")) {
			document.title = `[提到了你] ${clean}`;
		}
	}

	restoreDocumentTitle(): void {
		if (typeof document === "undefined") return;
		const clean =
			cleanDocumentTitle(this.baseDocumentTitle || document.title) || "聊天室";
		this.baseDocumentTitle = clean;
		if (document.title !== clean) {
			document.title = clean;
		}
	}

	showNotice(
		msg: string,
		tone?: ChatNoticeTone,
		retry: (() => void) | null = null,
	): void {
		this.retryShare = retry;
		this.noticeText = msg;
		this.noticeTone =
			tone ??
			(/(失败|不可用|异常|错误|无法|未找到|超时|拒绝|拦截|未授予|无效|不能|失效)/.test(
				msg,
			)
				? "error"
				: /(?:已分享|准备分享)/.test(msg)
					? "share"
					: /(成功|已加入|已点播|已导入|已刷新|已保存|已删除|已开启|已同步|已移出)/.test(
								msg,
							)
						? "success"
						: "default");
		this.noticeVisible = true;
		if (this.noticeTimer !== null) window.clearTimeout(this.noticeTimer);
		this.noticeTimer = window.setTimeout(
			() => {
				this.noticeVisible = false;
			},
			retry ? 12_000 : 3600,
		);
	}

	resetDrawerDrag(): void {
		this.isDrawerDragging = false;
		this.drawerDragTarget = "none";
		this.drawerDragX = 0;
		this.drawerDragProgress = 0;
	}

	openAuthModal(): void {
		this.showUserDetailModal = false;
		this.showProfileModal = false;
		this.showRoomInfoModal = false;
		this.showStatsModal = false;
		this.centerViewMode = "chat";
		this.splitRoomOpen = false;
		this.showAuthModal = true;
	}

	openStatsView(fromRoomInfo = false): void {
		this.statsOpenedFromRoomInfo = fromRoomInfo;
		const preferModal =
			this.isMobileLayout ||
			(this.isTabletLayout
				? !this.statsModeExplicitInSession || this.statsDisplayMode === "modal"
				: this.statsDisplayMode === "modal");
		if (preferModal) {
			this.centerViewMode = "chat";
			this.statsUnreadCount = 0;
			this.showStatsModal = true;
			return;
		}
		this.showStatsModal = false;
		if (fromRoomInfo) this.showRoomInfoModal = false;
		this.statsUnreadCount = 0;
		this.centerViewMode = "stats";
	}

	handleStatsLayoutModeChange(nextMode: StatsDisplayMode): void {
		this.statsModeExplicitInSession = true;
		this.statsDisplayMode = nextMode;
		if (!this.isTabletLayout && typeof window !== "undefined") {
			try {
				localStorage.setItem(STATS_MODE_STORAGE_KEY, nextMode);
			} catch {
				// Ignore
			}
		}
		if (nextMode === "modal") {
			this.centerViewMode = "chat";
			this.statsUnreadCount = 0;
			this.showStatsModal = true;
		} else {
			this.showStatsModal = false;
			this.statsUnreadCount = 0;
			this.centerViewMode = "stats";
		}
	}

	closeStatsView(): void {
		this.centerViewMode = "chat";
		this.statsUnreadCount = 0;
		this.showStatsModal = false;
		this.statsOpenedFromRoomInfo = false;
	}

	emitMentionEvent(name: string, userKey?: string): void {
		this.mentionSeq += 1;
		this.mentionEvent = {
			name,
			...(userKey ? { userKey } : {}),
			seq: this.mentionSeq,
		};
		this.mobileDrawer = "none";
		this.splitRoomOpen = false;
	}

	requestExternalPlaylist(
		playlistId: string,
		summary?: Partial<PlaylistSummary>,
	): void {
		this.showUserDetailModal = false;
		this.externalPlaylistSeq += 1;
		this.externalPlaylistRequest = {
			playlistId,
			seq: this.externalPlaylistSeq,
			summary,
		};
		this.mobileDrawer = "music";
		this.splitRoomOpen = false;
	}

	clearTargetMessage(): void {
		this.targetMessageUid = "";
		if (typeof window !== "undefined") {
			const url = new URL(window.location.href);
			if (url.searchParams.has("msg")) {
				url.searchParams.delete("msg");
				window.history.replaceState({}, "", url.toString());
			}
		}
	}

	private updatePushCooldown(): void {
		clearTimeout(this.pushCooldownTimer);
		const remaining = Math.max(0, this.pushTestUntil - Date.now());
		this.pushTestSeconds = Math.ceil(remaining / 1000);
		if (remaining > 0) {
			this.pushCooldownTimer = setTimeout(
				() => this.updatePushCooldown(),
				remaining % 1000 || 1000,
			);
		}
	}

	refreshPushDisplay(): void {
		const saved = readChatPushSettings();
		const permission: NotificationPermission =
			typeof Notification !== "undefined"
				? Notification.permission
				: saved &&
						saved.userKey === this.currentUser?.userKey &&
						saved.mode !== "off"
					? "granted"
					: "default";
		this.desktopNotificationPermission = permission;
		if (!this.pushSaving) {
			this.desktopNotificationMode =
				saved &&
				saved.userKey === this.currentUser?.userKey &&
				permission === "granted"
					? saved.mode
					: "off";
		}
		try {
			const userKey = this.currentUser?.userKey;
			this.pushTestUntil = userKey
				? Number(localStorage.getItem(pushTestStorageKey(userKey))) || 0
				: 0;
			this.updatePushCooldown();
			const legacyMode = localStorage.getItem(NOTIFICATION_MODE_STORAGE_KEY);
			this.pushNeedsMigration =
				!saved &&
				(legacyMode === "all" ||
					legacyMode === "mention" ||
					(!legacyMode &&
						localStorage.getItem(NOTIFICATION_STORAGE_KEY) === "true"));
		} catch {
			// Ignore
		}
	}

	preparePushSettings(
		chatServerUrl: string,
	): Promise<Awaited<ReturnType<typeof prepareChatPush>>> {
		this.pushPreparation ??= prepareChatPush(chatServerUrl)
			.then((prepared) => {
				this.preparedPush = prepared;
				return prepared;
			})
			.finally(() => {
				this.pushPreparation = undefined;
			});
		return this.pushPreparation;
	}

	syncPushForUser(chatServerUrl: string, userKey: string): void {
		this.refreshPushDisplay();
		const saved = readChatPushSettings();
		if (saved && saved.userKey !== userKey) {
			void (async () => {
				await this.pushOperation;
				const previous = readChatPushSettings();
				if (previous && previous.userKey !== this.currentUser?.userKey) {
					await disableChatPush(chatServerUrl, previous);
					this.preparedPush = undefined;
				}
				this.refreshPushDisplay();
			})().catch(() =>
				this.showNotice("旧账号的推送尚未关闭，请重试开启或关闭浏览器通知权限"),
			);
		} else if (
			!saved &&
			!this.preparedPush &&
			chatServerUrl &&
			supportsChatPush()
		) {
			void this.preparePushSettings(chatServerUrl).catch(() => {});
		}
	}

	private async savePushMode(
		server: string,
		auth: ChatAuthToken,
		userKey: string,
		mode: ChatDesktopNotificationMode,
	): Promise<void> {
		const saved = readChatPushSettings();
		const owned = saved?.userKey === userKey ? saved : null;
		const result = owned
			? await updateChatPushMode(server, userKey, mode)
			: "missing";
		if (result === "updated") return;
		if (mode === "off") {
			if (owned) {
				await disableChatPush(server, owned);
				this.preparedPush = undefined;
			}
			return;
		}
		if (saved && !owned) {
			await disableChatPush(server, saved);
			this.preparedPush = undefined;
		}
		const prepared =
			this.preparedPush ?? (await this.preparePushSettings(server));
		if (this.currentUser?.userKey !== userKey || !this.currentAuth) return;
		if (result === "missing" && owned && prepared.subscription) {
			await prepared.subscription.unsubscribe();
			prepared.subscription = null;
		}
		await enableChatPush(
			server,
			auth,
			userKey,
			getOrCreateVisitorId(),
			mode,
			prepared,
		);
	}

	async setDesktopNotificationMode(
		chatServerUrl: string,
		mode: ChatDesktopNotificationMode,
	): Promise<void> {
		const auth = this.currentAuth;
		const userKey = this.currentUser?.userKey;
		const server = chatServerUrl;
		if (
			!auth ||
			!userKey ||
			!server ||
			this.pushLoggingOut ||
			(this.pushSaving && mode === this.desktopNotificationMode)
		) {
			return;
		}
		const unavailable = mode === "off" ? null : chatPushUnavailableReason();
		if (unavailable) {
			this.showNotice(unavailable);
			return;
		}
		if (mode !== "off" && typeof Notification !== "undefined") {
			if (Notification.permission === "denied") {
				this.showNotice(
					"浏览器已拦截通知权限，请在地址栏网站权限中设为允许后重试",
				);
				return;
			}
			if (Notification.permission === "default") {
				const perm = await requestNotificationPermission();
				this.desktopNotificationPermission = perm;
				if (perm !== "granted") {
					if (perm === "denied") {
						this.showNotice(
							"浏览器已拦截通知权限，请在地址栏网站权限中设为允许后重试",
						);
					} else {
						this.showNotice("未授予通知权限，无法启用浏览器推送");
					}
					this.refreshPushDisplay();
					return;
				}
			}
		}
		this.desktopNotificationMode = mode;
		this.pendingPushMode = { server, auth, userKey, mode };
		if (this.pushSaving) return;
		this.pushSaving = true;
		const saveLatestMode = async () => {
			while (this.pendingPushMode) {
				const requested = this.pendingPushMode;
				this.pendingPushMode = undefined;
				if (this.currentUser?.userKey !== requested.userKey) continue;
				try {
					await this.savePushMode(
						requested.server,
						requested.auth,
						requested.userKey,
						requested.mode,
					);
					try {
						localStorage.removeItem(NOTIFICATION_MODE_STORAGE_KEY);
						localStorage.removeItem(NOTIFICATION_STORAGE_KEY);
					} catch {
						// Ignore
					}
				} catch (error) {
					if (
						this.pendingPushMode ||
						this.currentUser?.userKey !== requested.userKey
					) {
						continue;
					}
					const reason = error instanceof Error ? error.message : "";
					if (
						(typeof Notification !== "undefined" &&
							Notification.permission === "denied") ||
						(error instanceof Error && error.name === "NotAllowedError")
					) {
						this.showNotice("浏览器未授予通知权限，请检查地址栏网站权限");
					} else if (reason === "worker") {
						this.showNotice("浏览器推送脚本未能启动，请刷新后重试");
					} else if (reason === "push-api") {
						this.showNotice(
							isIOSDevice()
								? "iOS 需在 Safari 点击【分享】->【添加到主屏幕】打开后使用推送"
								: "当前浏览器环境未开放后台推送接口",
						);
					} else if (reason === "endpoint") {
						this.showNotice("当前浏览器的推送服务暂未适配");
					} else if (error instanceof Error && error.name === "AbortError") {
						this.showNotice(
							"无法连接到浏览器的推送服务（FCM），请检查网络后重试",
						);
					} else {
						this.showNotice("同步推送设置失败，请重试");
					}
				}
			}
		};
		this.pushOperation = saveLatestMode().finally(() => {
			this.pendingPushMode = undefined;
			this.pushOperation = undefined;
			this.pushSaving = false;
			this.refreshPushDisplay();
		});
	}

	async sendTestPush(chatServerUrl: string): Promise<void> {
		const auth = this.currentAuth;
		const userKey = this.currentUser?.userKey;
		if (
			!auth ||
			!userKey ||
			this.pushSaving ||
			this.pushTesting ||
			this.pushTestUntil > Date.now()
		) {
			return;
		}
		this.pushTesting = true;
		try {
			const { status, cooldownMs } = await testChatPush(
				chatServerUrl,
				auth,
				userKey,
			);
			const until = Date.now() + cooldownMs;
			try {
				localStorage.setItem(pushTestStorageKey(userKey), String(until));
			} catch {
				// Ignore
			}
			if (this.currentUser?.userKey !== userKey) return;
			this.pushTestUntil = until;
			this.updatePushCooldown();
			if (status === "sent") {
				this.showNotice("测试推送已发出，请查看系统通知");
			}
			if (status === "failed") {
				this.showNotice("测试推送未发出，请检查订阅状态");
			}
		} catch {
			this.showNotice("测试推送未发出，请检查订阅状态后重试");
		} finally {
			this.pushTesting = false;
		}
	}

	async toggleDesktopNotification(chatServerUrl: string): Promise<void> {
		if (!this.currentUser) {
			this.openAuthModal();
			return;
		}
		const next = { off: "mention", mention: "all", all: "off" } as const;
		await this.setDesktopNotificationMode(
			chatServerUrl,
			next[this.desktopNotificationMode],
		);
	}

	dispose(): void {
		if (this.noticeTimer !== null) {
			window.clearTimeout(this.noticeTimer);
			this.noticeTimer = null;
		}
		clearTimeout(this.pushCooldownTimer);
	}
}

export type InterconnectSiteList = InterconnectSite[];
