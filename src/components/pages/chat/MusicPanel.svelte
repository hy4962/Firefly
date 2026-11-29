<script lang="ts">
import { onMount, untrack } from "svelte";
import MusicHistorySection from "./music/MusicHistorySection.svelte";
import MusicPlayerHeader from "./music/MusicPlayerHeader.svelte";
import MusicPlaylistsSection from "./music/MusicPlaylistsSection.svelte";
import MusicRotationModal from "./music/MusicRotationModal.svelte";
import MusicSearchSection from "./music/MusicSearchSection.svelte";
import MusicTrackContextMenu from "./music/MusicTrackContextMenu.svelte";
import {
	MusicPanelController,
	setMusicPanelContext,
} from "./music/musicPanelState.svelte";
import { useChat } from "./stores/chatContext.svelte";

interface Props {
	onClose?: () => void;
}

const { onClose }: Props = $props();

const chat = useChat();
const mp = setMusicPanelContext(new MusicPanelController(chat));

let musicPanelEl: HTMLElement | null = $state(null);

export function toggleListenControl(): void {
	mp.toggleListen();
}

export function startListeningControl(): void {
	if (!mp.isListening) mp.startOrResumeAudio();
}

export function pauseListeningControl(): void {
	if (mp.isListening || mp.listenIntent) mp.muteLocally();
}

export function openPlayerTab(): void {
	mp.activeTab = "player";
}

onMount(() => mp.mountLifecycle());

// 歌单与历史共用列表行距，跨手机断点时同步虚拟滚动估算
$effect(() => {
	const el = musicPanelEl;
	if (!el) return;
	const phoneQuery = window.matchMedia("(width < 768px)");
	const syncRowH = () => {
		const nextH =
			Number.parseFloat(
				getComputedStyle(el).getPropertyValue("--chat-track-row-pitch"),
			) || mp.desktopPlaylistRowHeight;
		if (nextH > 0 && nextH !== mp.playlistRowHeight) {
			mp.playlistRowHeight = nextH;
		}
	};
	syncRowH();
	phoneQuery.addEventListener("change", syncRowH);
	return () => phoneQuery.removeEventListener("change", syncRowH);
});

$effect(() => mp.syncAudioElement(chat.music.chatAudio));

$effect(() => {
	const loudness = mp.volume;
	mp.player?.setVolume(loudness);
});

$effect(() => {
	mp.syncCurrentPlayToPlayer();
});

$effect(() => mp.syncUserFavorites());
$effect(() => mp.syncCurrentTrackFavoriteStatus());

$effect(() => {
	mp.syncEnqueuingAndSwitching();
});

$effect(() => {
	void chat.music.musicState?.soloCooldownUntil;
	void chat.music.clockOffsetMs;
	mp.refreshSoloCooldown();
});

// 智能默认队列标签：无点播且有轮播时默认展示轮播，有点播时优先展示点播
$effect(() => {
	if (mp.hasUserManuallySwitchedQueueTab) return;
	const qLen = mp.queue.length;
	const rLen = mp.rotationQueue.length;
	if (qLen === 0 && rLen > 0) {
		mp.queueTab = "rotation";
	} else if (qLen > 0) {
		mp.queueTab = "request";
	}
});

$effect(() => {
	mp.syncExternalRequests();
});

$effect(() => {
	mp.syncPlaylistAuthReset();
});

$effect(() => {
	mp.syncPlaylistFilterDebounce();
});

$effect(() => {
	mp.syncSearchClearWhenEmpty();
});

$effect(() => {
	if (
		mp.rotationExpanded &&
		(mp.roomId !== mp.rotationDialogRoom ||
			mp.chatServerUrl !== mp.rotationDialogServer)
	) {
		mp.closeRotationSettings();
	}
});

$effect(() => {
	void mp.roomId;
	void mp.chatServerUrl;
	void mp.personalPlaylistAuth;
	void chat.music.playlistRefreshSeq;
	if (mp.activeTab === "playlist") {
		void mp.loadPlaylists();
	}
});

// 仅在歌单标签可见时限制并发预载歌单详情
$effect(() => {
	if (mp.activeTab !== "playlist" || !mp.chatServerUrl) return;
	const ids = [
		...new Set(
			[...mp.featuredPlaylists, ...mp.myPlaylists, ...mp.membersPlaylists]
				.map((playlist) => playlist.id)
				.filter(Boolean),
		),
	];
	const requestRoom = mp.roomId;
	const requestServer = mp.chatServerUrl;
	const auth = mp.personalPlaylistAuth;
	let cancelled = false;
	let next = 0;
	async function preload() {
		while (!cancelled && next < ids.length) {
			const id = ids[next++];
			if (
				!id ||
				mp.activeTab !== "playlist" ||
				mp.roomId !== requestRoom ||
				mp.chatServerUrl !== requestServer
			) {
				return;
			}
			try {
				await mp.getOrFetchPlaylistDetail(id, auth);
			} catch {
				// 点击时仍可正常重试
			}
		}
	}
	void preload();
	void preload();
	return () => {
		cancelled = true;
	};
});

$effect(() => {
	if (mp.activeTab === "history") {
		const tab = mp.historyFilterType;
		void mp.historySort;
		void mp.selectedRequesterKey;
		void mp.roomId;
		untrack(() => {
			void mp.loadHistoryPage(tab, false);
		});
	}
});

$effect(() => {
	mp.syncPlaybackStatusToEngine();
});
</script>

<aside
  bind:this={musicPanelEl}
  class="chat-music-panel flex flex-col h-full w-full min-h-0 overflow-hidden select-none"
  aria-label="点歌台"
>
  <MusicPlayerHeader {onClose} />

  {#if mp.activeTab === "search"}
    <MusicSearchSection />
  {:else if mp.activeTab === "playlist"}
    <MusicPlaylistsSection />
  {:else if mp.activeTab === "history"}
    <MusicHistorySection />
  {/if}

  <MusicRotationModal />
  <MusicTrackContextMenu />
</aside>
