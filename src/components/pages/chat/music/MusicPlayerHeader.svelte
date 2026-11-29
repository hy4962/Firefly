<script lang="ts">
import ChatAvatar from "../ChatAvatar.svelte";
import ChatTooltip from "../ChatTooltip.svelte";
import MiniPlayerBar from "../MiniPlayerBar.svelte";
import { audioStatusLabel } from "../roomAudioPlayer";
import { formatClockSeconds } from "../services/format";
import { stripSiteSuffix } from "../services/identity";
import MusicQueueSection from "./MusicQueueSection.svelte";
import { getTrackArtistAndAlbum, resolveMusicThumbUrl } from "./musicHelpers";
import { useMusicPanel } from "./musicPanelState.svelte";

interface Props {
	onClose?: () => void;
}

const { onClose }: Props = $props();

const mp = useMusicPanel();
const { session, music, engine } = mp.chat;

const rotationTooltipText = "歌单轮播设置";

let isDraggingVolume = $state(false);
let volumeSliderEl: HTMLDivElement | null = $state(null);

function updateVolumeFromPointer(clientX: number) {
	if (!volumeSliderEl) return;
	const rect = volumeSliderEl.getBoundingClientRect();
	if (rect.width <= 0) return;
	const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
	mp.handleVolumeInput(Math.round(ratio * 100) / 100);
}

function handleVolumePointerDown(e: PointerEvent) {
	if (e.button !== 0 && e.pointerType === "mouse") return;
	e.preventDefault();
	isDraggingVolume = true;
	volumeSliderEl?.setPointerCapture(e.pointerId);
	updateVolumeFromPointer(e.clientX);
}

function handleVolumePointerMove(e: PointerEvent) {
	if (!isDraggingVolume) return;
	updateVolumeFromPointer(e.clientX);
}

function handleVolumePointerEnd(e: PointerEvent) {
	if (!isDraggingVolume) return;
	isDraggingVolume = false;
	if (volumeSliderEl?.hasPointerCapture(e.pointerId)) {
		volumeSliderEl.releasePointerCapture(e.pointerId);
	}
}

function handleVolumeKeyDown(e: KeyboardEvent) {
	if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
		e.preventDefault();
		mp.handleVolumeInput(Math.round(Math.max(0, mp.volume - 0.05) * 100) / 100);
	} else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
		e.preventDefault();
		mp.handleVolumeInput(Math.round(Math.min(1, mp.volume + 0.05) * 100) / 100);
	}
}
</script>

<!-- 顶部条：非歌词页签且在播放时显示迷你播放条，否则显示标题与收听开关 -->
<div class="chat-music-panel-topbar">
  {#if onClose}
    <button
      type="button"
      class="chat-tool-btn chat-panel-close-btn md:hidden"
      aria-label="关闭点歌台"
      onclick={onClose}
    >
      <svg class="w-[1.15rem] h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
  {/if}
  {#if mp.activeTab !== "player" && mp.currentPlay}
    <MiniPlayerBar
      currentPlay={mp.currentPlay}
      isListening={mp.isListening}
      audioStatus={mp.audioStatus}
      elapsedSec={mp.roomElapsed}
      durationSec={mp.effectiveDuration}
      canDirectSkip={mp.canDirectSkip}
      isSoloCoolingDown={false}
      soloCooldownRemainSec={mp.soloCooldownRemainSec}
      hasVotedSkip={mp.hasVotedSkip}
      voteCount={music.musicState?.voteCount ?? 0}
      voteThreshold={music.musicState?.voteThreshold ?? 2}
      isSkippingTrack={music.isSkippingTrack}
      currentLyric={mp.currentLyricText}
      currentLyricTiming={mp.currentLyricTiming}
      variant="panel"
      onOpenLyrics={() => mp.switchMusicTab("player")}
      onToggleListen={() => mp.toggleListen()}
      onSkipTrack={() => engine.skipTrack()}
      onVoteSkip={() => engine.voteSkip()}
    />
  {:else}
    <div class="chat-panel-header">
      <div class="chat-drawer-heading font-bold text-sm text-[var(--deep-text)] dark:text-white/90 flex items-center gap-2">
        <svg class="w-4 h-4 text-[var(--primary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <span>点歌台</span>
      </div>

      <button
        type="button"
        disabled={!mp.currentPlay}
        class="chat-listen-status text-xs md:text-[0.6875rem] px-3 md:px-2.5 py-0 rounded-full border font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed
          {mp.isListening && mp.currentPlay
            ? 'bg-(--primary)/14 border-(--primary)/30 text-[var(--chat-accent-text)] hover:bg-(--primary)/22'
            : 'bg-[var(--card-bg)]/60 border-[var(--chat-divider-color)] text-[var(--chat-meta-color)] hover:text-[var(--deep-text)] hover:bg-[var(--card-bg)]/85'}"
        aria-label={mp.listenAction}
        onclick={() => mp.toggleListen()}
      >
        {#if mp.audioStatus === "playing" && mp.currentPlay}
          <span class="chat-eq-bars" aria-hidden="true">
            <span class="chat-eq-bar"></span>
            <span class="chat-eq-bar"></span>
            <span class="chat-eq-bar"></span>
          </span>
          <span>收听中</span>
        {:else}
          <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z" />
          </svg>
          <span>{!mp.currentPlay ? "未在播放" : audioStatusLabel[mp.audioStatus]}</span>
        {/if}
      </button>
    </div>
  {/if}
</div>

<!-- 4-Tab 切换栏：歌词 / 搜索 / 歌单 / 历史 -->
<div class="chat-music-tabs grid grid-cols-4 gap-1.5 border-b border-[var(--chat-divider-color)] px-2.5 py-2 md:py-1.5 shrink-0" role="tablist" aria-label="点歌台视图切换">
  <button
    type="button"
    role="tab"
    aria-selected={mp.activeTab === "player"}
    class="flex items-center justify-center gap-1.5 py-2.5 md:py-2 px-1.5 text-[13.5px] xl:text-[13px] font-medium whitespace-nowrap transition-colors rounded-lg cursor-pointer border-none
      {mp.activeTab === 'player'
        ? 'bg-(--btn-plain-bg-hover) text-(--primary) font-semibold'
        : 'bg-transparent text-[var(--chat-meta-color)] hover:bg-(--btn-plain-bg-hover) hover:text-[var(--deep-text)]'}"
    onclick={() => mp.switchMusicTab("player")}
  >
    <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
    </svg>
    <span>歌词</span>
  </button>

  <button
    type="button"
    role="tab"
    aria-selected={mp.activeTab === "search"}
    class="flex items-center justify-center gap-1.5 py-2.5 md:py-2 px-1.5 text-[13.5px] xl:text-[13px] font-medium whitespace-nowrap transition-colors rounded-lg cursor-pointer border-none
      {mp.activeTab === 'search'
        ? 'bg-(--btn-plain-bg-hover) text-(--primary) font-semibold'
        : 'bg-transparent text-[var(--chat-meta-color)] hover:bg-(--btn-plain-bg-hover) hover:text-[var(--deep-text)]'}"
    onclick={() => mp.switchMusicTab("search")}
  >
    <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
    <span>搜索</span>
  </button>

  <button
    type="button"
    role="tab"
    aria-selected={mp.activeTab === "playlist"}
    class="flex items-center justify-center gap-1.5 py-2.5 md:py-2 px-1.5 text-[13.5px] xl:text-[13px] font-medium whitespace-nowrap transition-colors rounded-lg cursor-pointer border-none
      {mp.activeTab === 'playlist'
        ? 'bg-(--btn-plain-bg-hover) text-(--primary) font-semibold'
        : 'bg-transparent text-[var(--chat-meta-color)] hover:bg-(--btn-plain-bg-hover) hover:text-[var(--deep-text)]'}"
    onmouseenter={() => void mp.loadPlaylists()}
    onfocus={() => void mp.loadPlaylists()}
    onclick={() => mp.switchMusicTab("playlist")}
  >
    <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
    <span>歌单</span>
  </button>

  <button
    type="button"
    role="tab"
    aria-selected={mp.activeTab === "history"}
    class="flex items-center justify-center gap-1.5 py-2.5 md:py-2 px-1.5 text-[13.5px] xl:text-[13px] font-medium whitespace-nowrap transition-colors rounded-lg cursor-pointer border-none
      {mp.activeTab === 'history'
        ? 'bg-(--btn-plain-bg-hover) text-(--primary) font-semibold'
        : 'bg-transparent text-[var(--chat-meta-color)] hover:bg-(--btn-plain-bg-hover) hover:text-[var(--deep-text)]'}"
    onclick={() => mp.switchMusicTab("history")}
  >
    <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15.5 14" />
    </svg>
    <span>历史</span>
  </button>
</div>

<!-- Tab 1：歌词 & 正在播放视图 -->
{#if mp.activeTab === "player"}
  <div class="flex-1 min-h-0 flex flex-col">
    <div class="px-4 pt-3 pb-1.5 shrink-0">
      <div
        class="flex items-center gap-3 mb-2.5"
        oncontextmenu={(event) => mp.currentPlay?.track && mp.handleTrackRowContextMenu(event, mp.currentPlay.track)}
        onpointerdown={(event) => mp.currentPlay?.track && mp.handleTrackRowPointerDown(event, mp.currentPlay.track)}
        onpointermove={(event) => mp.handleTrackRowPointerMove(event)}
        onpointerup={() => mp.cancelTrackLongPress()}
        onpointercancel={() => mp.cancelTrackLongPress()}
      >
        <div class="chat-music-player-cover relative shrink-0 w-20 h-20 rounded-xl overflow-hidden shadow-sm border border-black/5 dark:border-white/10 bg-(--primary)/10 flex items-center justify-center">
          <svg class="w-8 h-8 text-(--primary) opacity-40 absolute" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
          </svg>
          {#if mp.currentPlay?.track.cover && !mp.coverLoadFailed}
            <img
              src={resolveMusicThumbUrl(mp.currentPlay.track.cover, 200)}
              alt={`${mp.currentPlay.track.title} 封面`}
              decoding="async"
              class="w-full h-full object-cover relative z-10"
              onerror={() => (mp.coverLoadFailed = true)}
            />
          {/if}
        </div>

        <div class="chat-music-player-details flex-1 min-w-0 h-20 flex flex-col justify-between py-0.5 select-text">
          <h3
            class="font-bold text-sm sm:text-base text-[var(--deep-text)] leading-snug truncate m-0 select-text cursor-text"
            title={mp.currentPlay ? mp.currentPlay.track.title : undefined}
          >
            {mp.currentPlay ? mp.currentPlay.track.title : "未在播放"}
          </h3>

          {#if mp.currentPlay}
            <div
              class="text-[13px] xl:text-[12px] font-medium text-[var(--chat-meta-color)] truncate min-w-0 leading-normal select-text cursor-text"
              title={getTrackArtistAndAlbum(mp.currentPlay.track)}
            >
              {getTrackArtistAndAlbum(mp.currentPlay.track)}
            </div>
          {:else}
            <div class="text-[13px] xl:text-[12px] font-medium text-[var(--chat-meta-color)] truncate min-w-0 leading-normal select-text cursor-text">
              {!music.musicState ? "正在连接电台..." : "暂无点播歌曲"}
            </div>
          {/if}

          {#if mp.currentPlay?.track.rotationReplacement}
            <p class="m-0 truncate text-xs text-[var(--chat-meta-color)]" title={mp.currentPlay.track.rotationReplacement.title}>
              替代《{mp.currentPlay.track.rotationReplacement.title}》
            </p>
          {/if}

          <div class="flex items-center gap-1.5 min-w-0">
            {#if mp.currentPlay}
              {@const isSystemFallback =
                mp.currentPlay.isFallback || mp.currentPlay.requesterKey === "system:fallback"}
              {@const cleanRequesterName = stripSiteSuffix(mp.currentPlay.requesterName) || mp.currentPlay.requesterName}
              {#if !isSystemFallback && mp.currentPlay.requesterKey}
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 min-w-0 max-w-[min(12rem,100%)] h-[22px] pl-[3px] pr-2 py-0 text-xs leading-none font-medium rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)] hover:bg-(--primary)/20 border-none cursor-pointer transition-colors active:scale-95"
                  onclick={() => mp.currentPlay && mp.openRequesterProfile(mp.currentPlay.requesterKey, cleanRequesterName)}
                  title={`查看点歌人 ${cleanRequesterName} 的个人资料`}
                >
                  <ChatAvatar src={mp.currentRequesterAvatar} name={cleanRequesterName} size="2xs" />
                  <span class="truncate leading-[1.2]">{cleanRequesterName}</span>
                </button>
              {:else if isSystemFallback}
                {@const playlistId = mp.currentPlay.track?.sourcePlaylistId || music.musicState?.fallbackPlaylistId}
                {@const playlistTitle = mp.currentPlay.track?.sourcePlaylistTitle || mp.currentPlay.requesterName.replace(/\s*[（(]轮播[）)]$/, "")}
                {@const isCollective = playlistId === "pl_collective_favorites"}
                {@const playlistCover = mp.currentRotationPlaylistCover}
                {#if playlistId}
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 min-w-0 max-w-[min(16rem,100%)] h-[22px] pl-[3px] pr-2 py-0 text-xs leading-none font-medium rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)] hover:bg-(--primary)/20 border-none cursor-pointer transition-colors active:scale-95"
                    onclick={() => mp.openPlaylistFromPlayer(playlistId)}
                    title={`查看歌单 ${playlistTitle}`}
                  >
                    {#if isCollective}
                      <div class="w-4 h-4 rounded-full overflow-hidden shrink-0 bg-amber-100 flex items-center justify-center relative select-none">
                        <svg class="w-2.5 h-2.5 text-amber-500 drop-shadow-[0_0_4px_rgba(245,158,11,0.65)]" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" stroke="currentColor" stroke-width="0.5" stroke-linejoin="round" />
                        </svg>
                      </div>
                    {:else}
                      <ChatAvatar src={playlistCover} name={playlistTitle} size="2xs" fallback="♪" />
                    {/if}
                    <span class="truncate leading-[1.2]">{mp.currentPlay.requesterName}</span>
                  </button>
                {:else}
                  <span class="inline-flex items-center gap-1.5 min-w-0 max-w-[min(16rem,100%)] h-[22px] pl-[3px] pr-2 py-0 text-xs leading-none font-medium rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)]">
                    {#if isCollective}
                      <div class="w-4 h-4 rounded-full overflow-hidden shrink-0 bg-amber-100 flex items-center justify-center relative select-none">
                        <svg class="w-2.5 h-2.5 text-amber-500" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" stroke="currentColor" stroke-width="0.5" stroke-linejoin="round" />
                        </svg>
                      </div>
                    {:else}
                      <ChatAvatar src={playlistCover} name={playlistTitle} size="2xs" fallback="♪" />
                    {/if}
                    <span class="truncate leading-[1.2]">{mp.currentPlay.requesterName}</span>
                  </span>
                {/if}
              {:else}
                <span class="inline-flex items-center gap-1.5 min-w-0 max-w-[min(12rem,100%)] h-[22px] pl-[3px] pr-2 py-0 text-xs leading-none font-medium rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)]">
                  <ChatAvatar src={mp.currentRequesterAvatar} name={cleanRequesterName} size="2xs" />
                  <span class="truncate leading-[1.2]">{cleanRequesterName}</span>
                </span>
              {/if}
            {:else}
              <span class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] opacity-40">--</span>
            {/if}
          </div>
        </div>
      </div>

      <!-- 播放进度时间与音量调节栏 -->
      <div class="flex items-center justify-between text-[var(--chat-meta-color)] h-6 mb-1.5">
        <div class="text-[11px] sm:text-xs font-medium font-mono flex items-center gap-1.5 shrink-0 h-full tabular-nums" aria-live="polite">
          <span class="text-[var(--deep-text)]">{formatClockSeconds(mp.currentPlay ? mp.roomElapsed : 0)}</span>
          <span class="opacity-40" aria-hidden="true">/</span>
          <span>{formatClockSeconds(mp.currentPlay ? mp.effectiveDuration : 0)}</span>
        </div>

        <div class="flex items-center gap-1.5 bg-transparent h-full">
          <button
            type="button"
            disabled={!mp.currentPlay}
            class="hover:text-(--primary) transition-colors p-0.5 rounded-md flex items-center border-none bg-transparent text-inherit cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            aria-label={mp.listenAction}
            onclick={() => mp.toggleListen()}
          >
            {#if !mp.isListening || mp.volume === 0}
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
              bind:this={volumeSliderEl}
              role="slider"
              tabindex="0"
              aria-label="音量"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(mp.volume * 100)}
              class="chat-slim-slider {isDraggingVolume ? 'chat-slim-slider--dragging' : ''}"
              style="--pct: {mp.volume};"
              onpointerdown={handleVolumePointerDown}
              onpointermove={handleVolumePointerMove}
              onpointerup={handleVolumePointerEnd}
              onpointercancel={handleVolumePointerEnd}
              onkeydown={handleVolumeKeyDown}
            >
              <div class="chat-slim-slider-fill"></div>
              <div class="chat-slim-slider-thumb"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 只读同步进度条 -->
      <div class="mb-2">
        <div class="chat-sync-progress" style="--pct: {mp.currentPlay ? mp.progressRatio : 0};" aria-label="当前歌曲同步进度">
          <div class="chat-sync-progress-fill"></div>
        </div>
      </div>

      <!-- 控制栏 -->
      <div class="grid grid-cols-[1fr_auto_1fr] items-center py-1 gap-1.5">
        <div class="grid grid-cols-2 justify-items-center min-w-0">
          <ChatTooltip text={mp.currentPlay && mp.sharingIds.includes(mp.currentPlay.track.id) ? "正在准备分享…" : "分享到茶室"}>
            <button
              type="button"
              disabled={!mp.currentPlay || mp.sharingIds.includes(mp.currentPlay.track.id)}
              class="inline-flex h-8 w-8 items-center justify-center rounded-lg active:scale-95 transition-colors border-none bg-transparent cursor-pointer text-[var(--chat-meta-color)] hover:text-(--primary) disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label={mp.currentPlay && mp.sharingIds.includes(mp.currentPlay.track.id) ? "正在准备分享" : "分享当前歌曲到茶室"}
              aria-busy={Boolean(mp.currentPlay && mp.sharingIds.includes(mp.currentPlay.track.id))}
              onclick={() => {
                if (mp.currentPlay?.track) void mp.shareFromPanel(mp.currentPlay.track);
              }}
            >
              {#if mp.currentPlay && mp.sharingIds.includes(mp.currentPlay.track.id)}
                <span aria-hidden="true" class="h-4 w-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"></span>
              {:else}
                <svg class="w-4.5 h-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
              {/if}
            </button>
          </ChatTooltip>

          <ChatTooltip text={mp.isCurrentFavorited ? "取消收藏" : "全站收藏"}>
            <div class="relative inline-flex items-center justify-center">
              <button
                type="button"
                disabled={Boolean(session.currentUser && !mp.currentPlay)}
                aria-busy={mp.isFavToggling}
                class="chat-current-favorite inline-flex h-8 w-8 items-center justify-center rounded-lg active:scale-95 transition-colors border-none bg-transparent cursor-pointer disabled:cursor-not-allowed {mp.isCurrentFavorited ? 'text-amber-400 hover:text-amber-500' : 'text-[var(--chat-meta-color)] hover:text-amber-400'}"
                data-favorited={mp.isCurrentFavorited}
                aria-label={mp.isCurrentFavorited ? "取消收藏当前歌曲" : "收藏当前歌曲"}
                onclick={() => void mp.toggleFavoriteCurrentTrack()}
              >
                <svg
                  class="chat-favorite-star w-5 h-5 transition-transform duration-150 {mp.isFavAnimating ? 'is-sparkling' : ''} {mp.isCurrentFavorited ? 'chat-fav-star-glow' : ''}"
                  data-favorited={mp.isCurrentFavorited}
                  viewBox="0 0 24 24"
                  fill={mp.isCurrentFavorited ? "currentColor" : "none"}
                  stroke="currentColor"
                  stroke-width={mp.isCurrentFavorited ? "1" : "1.8"}
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" />
                </svg>
              </button>
              {#if mp.isFavAnimating && mp.isCurrentFavorited}
                <span class="chat-fav-sparkle-burst" aria-hidden="true">
                  <span class="chat-fav-sparkle s-1">★</span>
                  <span class="chat-fav-sparkle s-2">✦</span>
                  <span class="chat-fav-sparkle s-3">★</span>
                  <span class="chat-fav-sparkle s-4">✦</span>
                  <span class="chat-fav-sparkle s-5">★</span>
                  <span class="chat-fav-sparkle s-6">✦</span>
                </span>
              {/if}
            </div>
          </ChatTooltip>
        </div>

        <button
          type="button"
          disabled={!mp.currentPlay}
          class="chat-play-btn {mp.audioStatus === 'playing' && mp.currentPlay ? 'playing' : ''} justify-self-center shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label={mp.listenAction}
          onclick={() => mp.toggleListen()}
        >
          {#if mp.audioStatus === "blocked"}
            <svg class="w-4 h-4 shrink-0 text-amber-500" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
            <span>恢复收听</span>
          {:else if mp.audioStatus === "error"}
            <svg class="w-4 h-4 shrink-0 text-red-500" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z" />
            </svg>
            <span>重试收听</span>
          {:else if mp.isListening && (mp.audioStatus === "loading" || mp.audioStatus === "preparing" || mp.audioStatus === "recovering")}
            <svg class="w-4 h-4 animate-spin shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" opacity="0.25"/><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2"/></svg>
            <span>{mp.audioStatus === "preparing" ? "准备同步" : "正在缓冲"}</span>
          {:else if mp.audioStatus === "playing" && mp.currentPlay}
            <span class="chat-eq-bars chat-eq-bars--light shrink-0" aria-hidden="true">
              <span class="chat-eq-bar"></span>
              <span class="chat-eq-bar"></span>
              <span class="chat-eq-bar"></span>
            </span>
            <span>正在收听</span>
          {:else}
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z" />
            </svg>
            <span>开始收听</span>
          {/if}
        </button>

        <div class="grid grid-cols-2 justify-items-center min-w-0">
          {#if !mp.currentPlay}
            <button
              type="button"
              disabled={Boolean(session.currentUser)}
              class="inline-flex h-8 w-8 items-center justify-center rounded-lg active:scale-95 transition-colors border-none bg-transparent {!session.currentUser ? 'cursor-pointer text-[var(--chat-meta-color)] hover:text-(--primary)' : 'text-[var(--chat-meta-color)] opacity-40 cursor-not-allowed!'}"
              aria-label="切歌"
              onclick={() => {
                if (!session.currentUser) session.openAuthModal();
              }}
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m5 5 10 7-10 7V5Zm14 0v14" />
              </svg>
            </button>
          {:else}
            {@const activeVotes = music.musicState?.voteCount ?? 0}
            {@const activeThreshold = music.musicState?.voteThreshold ?? 2}
            {@const mainSkipTooltipText =
              music.isSkippingTrack
                ? "正在切歌..."
                : mp.canDirectSkip
                  ? "下一曲"
                  : mp.hasVotedSkip
                    ? `取消投票（已投 ${activeVotes}/${activeThreshold} 票）`
                    : activeVotes > 0
                      ? `同意切歌（已有 ${activeVotes}/${activeThreshold} 票）`
                      : "投票切歌（0/2 票）"}
            <ChatTooltip text={mainSkipTooltipText}>
              {#if !session.currentUser}
                <button
                  type="button"
                  class="inline-flex h-8 w-8 items-center justify-center rounded-lg active:scale-95 transition-colors border-none bg-transparent cursor-pointer text-[var(--chat-meta-color)] hover:text-(--primary)"
                  aria-label="下一曲"
                  onclick={() => session.openAuthModal()}
                >
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m5 5 10 7-10 7V5Zm14 0v14" />
                  </svg>
                </button>
              {:else if mp.canDirectSkip}
                <button
                  type="button"
                  disabled={music.isSkippingTrack}
                  class="inline-flex h-8 w-8 items-center justify-center rounded-lg active:scale-95 transition-colors border-none bg-transparent cursor-pointer text-[var(--chat-meta-color)] hover:text-(--primary) disabled:opacity-75 disabled:cursor-wait!"
                  aria-label={music.isSkippingTrack ? "正在切歌..." : "下一曲"}
                  onclick={() => engine.skipTrack()}
                >
                  {#if music.isSkippingTrack}
                    <svg class="w-5 h-5 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
                    </svg>
                  {:else}
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m5 5 10 7-10 7V5Zm14 0v14" />
                    </svg>
                  {/if}
                </button>
              {:else}
                <button
                  type="button"
                  disabled={music.isSkippingTrack}
                  class="inline-flex h-8 w-8 items-center justify-center rounded-lg active:scale-95 transition-colors border-none bg-transparent cursor-pointer {mp.hasVotedSkip ? 'text-(--primary)' : 'text-[var(--chat-meta-color)] hover:text-(--primary)'} disabled:opacity-75 disabled:cursor-wait!"
                  aria-pressed={mp.hasVotedSkip}
                  aria-label={mainSkipTooltipText}
                  onclick={() => engine.voteSkip()}
                >
                  {#if music.isSkippingTrack}
                    <svg class="w-5 h-5 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
                    </svg>
                  {:else if mp.hasVotedSkip}
                    <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  {:else}
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m5 5 10 7-10 7V5Zm14 0v14" />
                    </svg>
                  {/if}
                </button>
              {/if}
            </ChatTooltip>
          {/if}
          <ChatTooltip text={rotationTooltipText}>
            <button
              type="button"
              class="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors border-none bg-transparent {!session.currentUser || mp.isWalineLoggedIn
                ? 'cursor-pointer text-[var(--chat-meta-color)] hover:text-(--primary) active:scale-95'
                : 'text-[var(--chat-meta-color)] opacity-40 cursor-not-allowed!'}"
              aria-disabled={session.currentUser && !mp.isWalineLoggedIn ? "true" : undefined}
              aria-label={rotationTooltipText}
              onclick={() => mp.openRotationSettings()}
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 6h10M18 6h2M4 12h2m4 0h10M4 18h8m4 0h4" />
                <circle cx="16" cy="6" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="14" cy="18" r="2" />
              </svg>
            </button>
          </ChatTooltip>
        </div>
      </div>
    </div>

    <!-- 歌词滚动 + 即将播放容器 -->
    <div class="flex-1 min-h-0 flex flex-col mx-2.5">
      {#if mp.playerPaneMode !== "queue"}
        <div
          class="min-h-0 flex flex-col border-t border-[var(--chat-divider-color)]"
          style="flex: 1 1 0%;"
        >
          {#if !mp.currentPlay}
            <div class="flex-1 flex flex-col items-center justify-center gap-3.5 py-4 text-center">
              <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
                {!music.musicState ? "正在连接房间同步电台..." : "暂无播放歌曲，点一首歌和大家一起听吧~"}
              </p>
              {#if music.musicState}
                <button
                  type="button"
                  class="chat-send-btn h-9! px-5! rounded-full! text-[13px]! max-md:text-[14px]! gap-1.5"
                  onclick={() => mp.switchMusicTab("search")}
                >
                  <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                  </svg>
                  <span>去点歌</span>
                </button>
              {/if}
            </div>
          {:else}
            <div
              bind:this={mp.lyricsContainer}
              class="chat-lyrics-scroll relative flex-1 min-h-0 overflow-y-auto custom-scrollbar chat-scroll-autohide {mp.lyricsScrolling ? 'is-scrolling' : ''} flex flex-col items-center gap-1 py-12 px-1 text-center select-text"
              role="listbox"
              aria-label="歌词"
              onwheel={() => {
                mp.lastUserScrollAt = Date.now();
                mp.programmaticLyricScrollUntil = 0;
                mp.triggerLyricsScroll();
              }}
              ontouchstart={() => {
                mp.lastUserScrollAt = Date.now();
                mp.programmaticLyricScrollUntil = 0;
                mp.triggerLyricsScroll();
              }}
              onscroll={() => {
                if (Date.now() > mp.programmaticLyricScrollUntil) {
                  mp.triggerLyricsScroll();
                }
              }}
            >
              {#if mp.lyricsStatus === "loading"}
                <div class="text-[var(--chat-meta-color)] text-[13px] xl:text-[12px] py-8">正在载入歌词...</div>
              {:else if mp.lyrics.length === 0}
                <div class="text-[var(--chat-meta-color)] text-[13px] xl:text-[12px] py-8">暂无同步歌词</div>
              {:else}
                {#each mp.lyrics as line, idx (`${idx}-${line.time}`)}
                  {@const isCurrentLine = idx === mp.activeLyricIndex}
                  <div
                    data-lyric-idx={idx}
                    role="option"
                    aria-selected={isCurrentLine}
                    class="w-full py-1 transition-all duration-300 leading-snug select-text cursor-text
                      {isCurrentLine ? 'text-[var(--chat-accent-text)] font-bold text-base' : 'text-sm text-[var(--chat-meta-color)]'}"
                  >
                    {line.text}
                  </div>
                {/each}
              {/if}
            </div>
          {/if}
        </div>
      {/if}

      <MusicQueueSection variant="player" />
    </div>
  </div>
{/if}
