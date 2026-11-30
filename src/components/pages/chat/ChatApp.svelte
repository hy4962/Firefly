<script lang="ts">
import { onMount, tick, untrack } from "svelte";
import {
	applyChatAppearanceToDocument,
	clearChatAppearanceFromDocument,
	loadChatAppearanceSettings,
} from "./chatAppearance";
import type { ChatRoomMeta, InterconnectSite } from "@/types/chatConfig";
import { updatePlaybackDiagnostic } from "./musicTrace";
import type { ChatMusicTrack } from "./musicTypes";
import { normalizeServerUrl } from "./services/format";
import { resolveChatShell } from "./shells/registry";
import {
	type ChatRuntimeConfig,
	setChatContext,
} from "./stores/chatContext.svelte";
import { ChatEngine } from "./stores/chatEngine.svelte";
import { ChatMusicStore } from "./stores/chatMusicStore.svelte";
import { ChatRoomStore } from "./stores/chatRoomStore.svelte";
import { ChatSessionStore } from "./stores/chatSession.svelte";
import { ChatThemeStore } from "./stores/chatTheme.svelte";
import { installTeaBridge } from "./teaBridge";

// fnOS tea-bridge 使用 /api/sync 长轮询；这里在客户端最早时机把 /ws 换成兼容套接字。
if (typeof window !== "undefined") installTeaBridge();

interface Props {
	chatServerUrl?: string;
	walineServerUrl?: string;
	playlistOutApiUrl?: string;
	rooms?: ChatRoomMeta[];
	enableImageUpload?: boolean;
	stickerPackUrls?: string[];
	musicTracks?: ChatMusicTrack[];
	initialMusicVolume?: number;
	interconnectSites?: InterconnectSite[];
	siteAvatar?: string;
}

const {
	chatServerUrl = "",
	walineServerUrl = "",
	playlistOutApiUrl = "https://playlistout-api.lengxiqwq.com",
	rooms = [{ id: "chat", name: "闲聊", subtitle: "随便聊聊日常与折腾" }],
	enableImageUpload = true,
	stickerPackUrls = [
		"/assets/stickers/qq",
		"/assets/stickers/bmoji",
		"/assets/stickers/miku",
	],
	musicTracks = [],
	initialMusicVolume = 0.8,
	interconnectSites = [],
	siteAvatar = "",
}: Props = $props();

const config: ChatRuntimeConfig = {
	get chatServerUrl() {
		return chatServerUrl;
	},
	get normalizedChatServer() {
		return normalizeServerUrl(chatServerUrl);
	},
	get walineServerUrl() {
		return walineServerUrl;
	},
	get playlistOutApiUrl() {
		return playlistOutApiUrl;
	},
	get rooms() {
		return rooms;
	},
	get enableImageUpload() {
		return enableImageUpload;
	},
	get stickerPackUrls() {
		return stickerPackUrls;
	},
	get musicTracks() {
		return musicTracks;
	},
	get initialMusicVolume() {
		return initialMusicVolume;
	},
	get interconnectSites() {
		return interconnectSites;
	},
	get siteAvatar() {
		return siteAvatar;
	},
};

const theme = new ChatThemeStore();
const session = new ChatSessionStore();
const room = new ChatRoomStore(untrack(() => rooms));
const music = new ChatMusicStore(untrack(() => initialMusicVolume));
const engine = new ChatEngine(config, theme, session, room, music);

setChatContext({ config, theme, session, room, music, engine });

const ActiveShell = $derived(resolveChatShell(theme.layoutPreset));

$effect(() => {
	room.rooms = rooms;
});

$effect(() => {
	if (session.currentUser?.isAdmin) {
		void engine.refreshSpectatorHistory();
	} else {
		room.spectatorHistory = [];
	}
});

$effect(() => {
	void session.currentUser?.userKey;
	void music.mobilePlaybackStatus.isMuted;
	void session.connectionState;
	void room.currentRoom;
	engine.reportAudioState();
});

$effect(() => {
	void room.currentRoom;
	void session.currentUser?.userKey;
	void session.connectionState;
	void session.isEffectiveFocused;
	engine.reportFocusState();
});

$effect(() => theme.preloadPanelBackgrounds());

$effect(() => {
	if (session.mobileDrawer !== "none") {
		theme.panelBgReady = true;
	}
	if (session.mobileDrawer === "music") {
		engine.ensureMusicPanelLoaded();
	}
	if (session.mobileDrawer === "room") {
		engine.runSecondaryStartup();
	}
});

$effect(() => {
	if (session.externalPlaylistRequest || music.musicState?.current) {
		engine.ensureMusicPanelLoaded();
	}
});

$effect(() => {
	if (music.musicPanelRef && engine.pendingOpenPlayerTab) {
		engine.pendingOpenPlayerTab = false;
		music.musicPanelRef.openPlayerTab?.();
	}
});

$effect(() => {
	if (!music.pendingSongListen) return;
	const { room: targetRoom, playUid } = music.pendingSongListen;
	if (
		targetRoom !== room.currentRoom ||
		music.musicState?.current?.uid !== playUid
	) {
		music.pendingSongListen = null;
	} else if (music.musicPanelRef) {
		music.pendingSongListen = null;
		void tick().then(() => {
			if (
				targetRoom === room.currentRoom &&
				music.musicState?.current?.uid === playUid
			) {
				music.musicPanelRef?.startListeningControl?.();
			}
		});
	}
});

$effect(() => {
	if (session.showAuthModal) {
		session.showUserDetailModal = false;
		session.showProfileModal = false;
		session.showRoomInfoModal = false;
		session.showStatsModal = false;
		session.centerViewMode = "chat";
		session.splitRoomOpen = false;
		engine.ensureModalLoaded("auth");
	}
});

$effect(() => {
	if (session.showPollCreateModal) engine.ensureModalLoaded("poll");
});
$effect(() => {
	if (session.showProfileModal) engine.ensureModalLoaded("profile");
});
$effect(() => {
	if (session.showUserDetailModal) engine.ensureModalLoaded("userDetail");
});
$effect(() => {
	if (session.showRoomInfoModal) engine.ensureModalLoaded("roomInfo");
});
$effect(() => {
	if (session.showStatsModal) engine.ensureModalLoaded("statsModal");
});
$effect(() => {
	if (session.centerViewMode === "stats") engine.ensureModalLoaded("statsView");
});

$effect(() => {
	updatePlaybackDiagnostic(
		music.musicState?.current ?? null,
		music.localAudioDiagnostic,
		room.activeMeta.name,
		session.connectionState === "connected",
	);
});

$effect(() => {
	if (
		music.rotationAction?.offer &&
		!music.musicState?.rotationQueue?.some(
			(item) => (item.entryId ?? item.id) === music.rotationAction?.entryId,
		)
	) {
		music.rotationOfferOpen = true;
	}
});

$effect(() => {
	const userKey = session.currentUser?.userKey;
	if (!engine.hasAppMounted || !userKey) return;
	untrack(() => {
		session.syncPushForUser(config.normalizedChatServer, userKey);
	});
});

onMount(() => {
	// Swup 切页不会执行 chat.astro 里的 head 内联脚本，必须由组件自己补上
	// data-chat-page 与整套外观变量，否则第一次从站内点进来会停留在博客外壳。
	const root = document.documentElement;
	root.setAttribute("data-chat-page", "true");
	applyChatAppearanceToDocument(loadChatAppearanceSettings(), false);
	const destroyEngine = engine.mount();
	return () => {
		destroyEngine();
		clearChatAppearanceFromDocument();
	};
});
</script>

<ActiveShell />
