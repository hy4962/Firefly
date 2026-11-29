<script lang="ts">
import { untrack } from "svelte";
import ChatAvatar from "../ChatAvatar.svelte";
import ChatTooltip from "../ChatTooltip.svelte";
import { positionChatFloating } from "../chatFloating";
import type { PlaylistSummary, PlaylistTrackItem } from "../chatTypes";
import { formatPlatformLabel, toEnqueueableTrack } from "../playlistClient";
import { createVirtualWindowMemo } from "../virtualWindow";
import MusicTrackRow from "./MusicTrackRow.svelte";
import {
	formatPlaylistDate,
	resolveMusicThumbUrl,
	resolveSafeExternalUrl,
} from "./musicHelpers";
import { useMusicPanel } from "./musicPanelState.svelte";

const mp = useMusicPanel();
const { session } = mp.chat;

const VIRTUAL_MUSIC_THRESHOLD = 12;
const VIRTUAL_MUSIC_OVERSCAN = 6;
const playlistWindowMemo = createVirtualWindowMemo<PlaylistTrackItem>();

let playlistScrollEl: HTMLDivElement | null = $state(null);
let playlistMetaBoxEl: HTMLDivElement | null = $state(null);
let playlistMetaHeight = $state(0);
let playlistScrollTop = $state(0);
let playlistViewportH = $state(480);

const activePlaylistId = $derived(mp.selectedPlaylist?.id);

$effect(() => {
	const el = playlistScrollEl;
	if (!el) return;
	const observer = new ResizeObserver(() => {
		if (el.clientHeight > 0) playlistViewportH = el.clientHeight;
	});
	observer.observe(el);
	return () => observer.disconnect();
});

$effect(() => {
	const el = playlistMetaBoxEl;
	if (!el) return;
	const update = () => {
		playlistMetaHeight = el.offsetHeight;
	};
	update();
	const observer = new ResizeObserver(update);
	observer.observe(el);
	return () => observer.disconnect();
});

$effect(() => {
	void activePlaylistId;
	void mp.debouncedPlaylistFilter;
	untrack(() => {
		playlistScrollTop = 0;
		if (playlistScrollEl) playlistScrollEl.scrollTop = 0;
	});
});

function handlePlaylistScroll(e: Event): void {
	const el = e.currentTarget as HTMLDivElement | null;
	if (!el) return;
	playlistScrollTop = el.scrollTop;
}

const playlistVirtual = $derived.by(() => {
	const list = mp.filteredPlaylistTracks;
	const len = list.length;
	const rowH = Math.max(44, mp.playlistRowHeight);
	if (len <= VIRTUAL_MUSIC_THRESHOLD) {
		return playlistWindowMemo(list, `${len}:0:${len}:${rowH}`, () => ({
			items: list,
			start: 0,
			topSpacerPx: 0,
			bottomSpacerPx: 0,
		}));
	}
	const viewH = Math.max(240, playlistViewportH);
	const metaOffset = mp.isCompactPlaylistHeader ? playlistMetaHeight + 6 : 0;
	const relScrollTop = Math.max(0, playlistScrollTop - metaOffset);
	const rawStart = Math.floor(relScrollTop / rowH) - VIRTUAL_MUSIC_OVERSCAN;
	const STEP = 4;
	const steppedStart = Math.max(0, Math.floor(rawStart / STEP) * STEP);
	const visibleCount =
		Math.ceil(viewH / rowH) + VIRTUAL_MUSIC_OVERSCAN * 2 + STEP;
	const start = steppedStart;
	const end = Math.min(len, start + visibleCount);
	return playlistWindowMemo(list, `${len}:${start}:${end}:${rowH}`, () => ({
		items: list.slice(start, end),
		start,
		topSpacerPx: start * rowH,
		bottomSpacerPx: Math.max(0, (len - end) * rowH),
	}));
});
</script>

{#snippet collectiveCover()}
  <div class="w-full h-full bg-amber-100 flex items-center justify-center relative select-none">
    <svg class="w-5 h-5 text-amber-500 drop-shadow-[0_0_6px_rgba(245,158,11,0.65)] relative z-1" viewBox="0 0 24 24" fill="currentColor">
      <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" stroke="currentColor" stroke-width="0.5" stroke-linejoin="round" />
    </svg>
  </div>
{/snippet}

{#snippet playlistSummaryCard(pl: PlaylistSummary, showOwner = false)}
  <div class="chat-virtual-card flex items-center gap-2.5 p-2 rounded-xl border border-[var(--chat-divider-color)] bg-[var(--card-bg)]/45 hover:bg-[var(--card-bg)]/80 hover:border-(--primary)/30 transition-all shadow-xs">
    <button
      type="button"
      class="flex items-center gap-2.5 min-w-0 flex-1 text-left bg-transparent border-none p-0 cursor-pointer"
      onpointerenter={() => mp.schedulePlaylistDetailPrefetch(pl.id)}
      onpointerleave={() => mp.cancelPlaylistDetailPrefetch()}
      onclick={() => void mp.openPlaylistDetail(pl.id, false, pl)}
    >
      <div class="chat-music-thumb w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-(--primary)/12 flex items-center justify-center">
        {#if pl.id === "pl_collective_favorites"}
          {@render collectiveCover()}
        {:else if pl.coverUrl}
          <img src={resolveMusicThumbUrl(pl.coverUrl)} alt="" loading="lazy" decoding="async" class="w-full h-full object-cover" />
        {:else}
          <span class="text-sm text-(--primary)">♪</span>
        {/if}
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-[13.5px] xl:text-[13px] font-bold text-[var(--deep-text)] truncate">{pl.id === "pl_collective_favorites" ? "全站收藏" : pl.title}</span>
          {#if pl.isFallback}
            <span class="shrink-0 text-[10px] xl:text-[10px] font-semibold px-1.5 py-px rounded-full bg-(--primary)/15 text-[var(--chat-accent-text)]">
              歌单轮播
            </span>
          {/if}
          {#if pl.id === "pl_collective_favorites"}
            <span class="shrink-0 text-[10px] xl:text-[10px] font-semibold px-1.5 py-px rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)]">共享</span>
          {:else if pl.isFeatured}
            <span class="shrink-0 text-[10px] xl:text-[10px] font-semibold px-1.5 py-px rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)]">
              精选
            </span>
          {/if}
        </div>
        <div class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] truncate mt-0.5 flex items-center gap-1">
          {#if pl.id === "pl_collective_favorites"}
            <span>由大家共同收藏 · {pl.trackCount} 首</span>
          {:else}
            <span>{formatPlatformLabel(pl.platform)} · {pl.trackCount} 首</span>
          {/if}
          {#if showOwner && pl.ownerName && pl.id !== "pl_collective_favorites"}
            <span>·</span>
            <span class="inline-flex items-center gap-1 min-w-0">
              {#if pl.ownerAvatar}
                <ChatAvatar src={pl.ownerAvatar} name={pl.ownerName} size="2xs" lazy class="w-3! h-3! text-[7px]!" />
              {/if}
              <span class="truncate">{pl.ownerName}</span>
            </span>
          {:else if pl.updatedAt}
            <span>· {formatPlaylistDate(pl.updatedAt)}</span>
          {/if}
        </div>
      </div>
    </button>

    {#if pl.id !== "pl_collective_favorites" && mp.canManagePlaylist(pl)}
      <ChatTooltip text={mp.isRefreshingPlaylistId === pl.id ? "正在同步歌单..." : "从平台重新拉取歌单"} align="right">
        <button
          type="button"
          disabled={mp.isRefreshingPlaylistId === pl.id}
          class="chat-queue-icon-btn w-7! h-7! shrink-0 aspect-square"
          aria-label={`刷新 ${pl.title}`}
          onclick={() => void mp.handleRefreshPlaylist(pl)}
        >
          <svg class="w-3.5 h-3.5 {mp.isRefreshingPlaylistId === pl.id ? 'animate-spin' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </button>
      </ChatTooltip>
    {/if}
  </div>
{/snippet}

{#snippet importPlaylistCard()}
  <div class="rounded-xl border border-[var(--chat-divider-color)] bg-[var(--card-bg)]/45 p-3 space-y-2">
    <div class="flex items-center justify-between gap-2">
      <span class="text-[13.5px] xl:text-[13px] font-bold text-[var(--deep-text)]">导入外部歌单</span>
      <a
        href="https://playlistout.lengxiqwq.com"
        target="_blank"
        rel="noopener noreferrer"
        class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] hover:text-(--primary) no-underline transition-colors"
      >
        Powered by Playlist Out
      </a>
    </div>

    <form
      class="flex items-center gap-1.5"
      onsubmit={(e) => {
        e.preventDefault();
        void mp.handleImportSubmit();
      }}
    >
      <input
        type="text"
        class="chat-playlist-input flex-1 min-w-0"
        placeholder="粘贴歌单链接"
        aria-label="外部歌单链接"
        disabled={mp.isImportingPlaylist}
        bind:value={mp.importInput}
      />
      <button
        type="submit"
        disabled={mp.isImportingPlaylist || !mp.importInput.trim()}
        class="px-3 py-1.5 rounded-lg text-[13px] xl:text-[12px] font-semibold bg-(--primary) text-white border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
      >
        {mp.isImportingPlaylist ? "解析中" : "导入"}
      </button>
    </form>

    {#if mp.importError}
      <p class="text-[13px] xl:text-[12px] text-red-500 m-0">{mp.importError}</p>
    {/if}
    {#if mp.importStatusText}
      <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">{mp.importStatusText}</p>
    {/if}

    {#if mp.pendingAmbiguousImport}
      <div class="pt-1 space-y-1.5 border-t border-[var(--chat-divider-color)]">
        <div class="text-[13px] xl:text-[12px] font-medium text-[var(--deep-text)]">
          检测到多个可能匹配的平台，请选择：
        </div>
        <div class="space-y-1 max-h-40 overflow-y-auto custom-scrollbar">
          {#each mp.pendingAmbiguousImport.candidates as cand (`${cand.platform}-${cand.kind}-${cand.id}`)}
            <button
              type="button"
              disabled={mp.isImportingPlaylist}
              class="w-full flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--chat-divider-color)] bg-[var(--card-bg)]/60 hover:bg-(--primary)/10 text-left cursor-pointer"
              onclick={() =>
                void mp.handleImportSubmit({
                  type: cand.kind,
                  platform: cand.platform,
                })}
            >
              <div class="min-w-0 flex-1">
                <div class="text-[13.5px] xl:text-[13px] font-semibold text-[var(--deep-text)] truncate">{cand.title}</div>
                <div class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] truncate">
                  {formatPlatformLabel(cand.platform)}{cand.subtitle ? ` · ${cand.subtitle}` : ""}
                </div>
              </div>
              <span class="text-[12px] xl:text-[11px] font-semibold text-[var(--chat-accent-text)] shrink-0">选择</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}

    {#if mp.pendingUserImport}
      <div class="pt-1 space-y-1.5 border-t border-[var(--chat-divider-color)]">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[13px] xl:text-[12px] font-medium text-[var(--deep-text)] truncate">
            {mp.pendingUserImport.nickname} 的公开歌单（点选导入）
          </span>
          <button
            type="button"
            class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] bg-transparent border-none cursor-pointer p-0"
            onclick={() => (mp.pendingUserImport = null)}
          >
            收起
          </button>
        </div>
        <div class="space-y-1 max-h-44 overflow-y-auto custom-scrollbar">
          {#each mp.pendingUserImport.playlists as item (item.id || item.sourceUrl)}
            <button
              type="button"
              disabled={mp.isImportingPlaylist}
              class="w-full flex items-center justify-between gap-2 p-1.5 rounded-lg border border-[var(--chat-divider-color)] bg-[var(--card-bg)]/60 hover:bg-(--primary)/10 text-left cursor-pointer"
              onclick={() => void mp.handleImportUserCandidate(item)}
            >
              <div class="min-w-0 flex-1">
                <div class="text-[13.5px] xl:text-[13px] font-medium text-[var(--deep-text)] truncate">{item.name}</div>
                <div class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)]">{item.trackCount} 首</div>
              </div>
              <span class="text-[12px] xl:text-[11px] font-semibold text-[var(--chat-accent-text)] shrink-0">+ 导入</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </div>
{/snippet}

{#if mp.selectedPlaylist}
  {@const safeSourceUrl = resolveSafeExternalUrl(mp.selectedPlaylist.sourceUrl)}
  {@const hasPlaylistMoreMenuActions = mp.canManagePlaylist(mp.selectedPlaylist)}
  {#snippet playlistActionButtons()}
    {#if mp.selectedPlaylist}
      <div class="flex items-center gap-1.5 shrink-0">
        <div class="chat-playlist-action-wrap">
          <button
            type="button"
            disabled={mp.selectedPlaylist.tracks.length === 0 || mp.isRandomizing}
            class="chat-playlist-icon-btn {mp.isRandomizing ? 'opacity-75 cursor-wait!' : ''}"
            aria-label={mp.isRandomizing ? "正在随机点歌..." : "随机点一首"}
            onclick={() => mp.selectedPlaylist && void mp.handleRandomPlayFromPlaylist(mp.selectedPlaylist)}
          >
            {#if mp.isRandomizing}
              <svg class="w-3.5 h-3.5 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
                <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
              </svg>
            {:else}
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="16 3 21 3 21 8" />
                <line x1="4" y1="20" x2="21" y2="3" />
                <polyline points="21 16 21 21 16 21" />
                <line x1="15" y1="15" x2="21" y2="21" />
                <line x1="4" y1="4" x2="9" y2="9" />
              </svg>
            {/if}
          </button>
          <span data-chat-floating use:positionChatFloating={{ hover: "tooltip", gap: 7 }} class="chat-playlist-tooltip" role="tooltip">
            {mp.isRandomizing ? "正在随机点歌..." : "随机点一首"}
          </span>
        </div>

        {#if hasPlaylistMoreMenuActions}
          <div class="chat-playlist-action-wrap relative" data-playlist-more-wrap>
            <button
              type="button"
              class="chat-playlist-icon-btn {mp.showPlaylistMoreMenu ? 'is-active' : ''}"
              aria-label="更多歌单操作"
              aria-haspopup="menu"
              aria-expanded={mp.showPlaylistMoreMenu}
              onclick={() => (mp.showPlaylistMoreMenu = !mp.showPlaylistMoreMenu)}
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.75" />
                <circle cx="12" cy="12" r="1.75" />
                <circle cx="19" cy="12" r="1.75" />
              </svg>
            </button>
            {#if !mp.showPlaylistMoreMenu}
              <span data-chat-floating use:positionChatFloating={{ hover: "tooltip", gap: 7 }} class="chat-playlist-tooltip" role="tooltip">
                更多操作
              </span>
            {/if}

            {#if mp.showPlaylistMoreMenu}
              <div
                data-chat-floating
                use:positionChatFloating={{
                  placement: "bottom-end",
                  gap: 6,
                  onReferenceHidden: () => (mp.showPlaylistMoreMenu = false),
                }}
                class="chat-more-actions-popover z-40!"
                role="menu"
                aria-label="歌单操作"
              >
                {#if !mp.selectedPlaylist.isSystemProtected && mp.canManagePlaylist(mp.selectedPlaylist) && session.currentUser?.isAdmin}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={mp.isUpdatingFlagsId === mp.selectedPlaylist.id}
                    class="chat-more-action-item {mp.selectedPlaylist.isFeatured ? 'text-(--primary)' : ''}"
                    onclick={() => {
                      if (!mp.selectedPlaylist) return;
                      mp.showPlaylistMoreMenu = false;
                      void mp.handleTogglePlaylistFlag(mp.selectedPlaylist, "isFeatured");
                    }}
                  >
                    <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill={mp.selectedPlaylist.isFeatured ? "currentColor" : "none"} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" />
                    </svg>
                    <span>{mp.selectedPlaylist.isFeatured ? "取消房间精选" : "设为房间精选"}</span>
                  </button>
                {/if}

                {#if mp.canManagePlaylist(mp.selectedPlaylist)}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={mp.isRefreshingPlaylistId === mp.selectedPlaylist.id}
                    class="chat-more-action-item"
                    onclick={() => {
                      if (!mp.selectedPlaylist) return;
                      mp.showPlaylistMoreMenu = false;
                      void mp.handleRefreshPlaylist(mp.selectedPlaylist);
                    }}
                  >
                    <svg class="w-3.5 h-3.5 shrink-0 {mp.isRefreshingPlaylistId === mp.selectedPlaylist.id ? 'animate-spin' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polyline points="23 4 23 10 17 10" />
                      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                    </svg>
                    <span>{mp.isRefreshingPlaylistId === mp.selectedPlaylist.id ? "正在同步..." : "刷新同步"}</span>
                  </button>
                {/if}

                {#if !mp.selectedPlaylist.isSystemProtected && mp.canManagePlaylist(mp.selectedPlaylist) && mp.isOwnPlaylist(mp.selectedPlaylist)}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={mp.isDeletingPlaylistId === mp.selectedPlaylist.id}
                    class="chat-more-action-item text-red-500"
                    onclick={() => {
                      if (!mp.selectedPlaylist) return;
                      const confirmed = mp.confirmDeletePlaylistId === mp.selectedPlaylist.id;
                      if (confirmed) mp.showPlaylistMoreMenu = false;
                      void mp.handleDeletePlaylist(mp.selectedPlaylist);
                    }}
                  >
                    {#if mp.confirmDeletePlaylistId === mp.selectedPlaylist.id}
                      <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    {:else}
                      <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    {/if}
                    <span>
                      {#if mp.isDeletingPlaylistId === mp.selectedPlaylist.id}
                        正在删除...
                      {:else if mp.confirmDeletePlaylistId === mp.selectedPlaylist.id}
                        再次点击确认删除
                      {:else}
                        删除歌单
                      {/if}
                    </span>
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  {/snippet}

  {#snippet playlistMetaHeader()}
    {#if mp.selectedPlaylist}
      <div class="flex items-center justify-between gap-2.5">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <div class="chat-music-thumb w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-(--primary)/12 flex items-center justify-center">
            {#if mp.selectedPlaylist.id === "pl_collective_favorites"}
              {@render collectiveCover()}
            {:else if mp.selectedPlaylist.coverUrl}
              <img src={resolveMusicThumbUrl(mp.selectedPlaylist.coverUrl)} alt="" decoding="async" class="w-full h-full object-cover" />
            {:else}
              <span class="text-xs text-(--primary)">♪</span>
            {/if}
          </div>

          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="text-[13.5px] xl:text-[13px] font-bold text-[var(--deep-text)] truncate">
                {mp.selectedPlaylist.id === "pl_collective_favorites" ? "全站收藏" : mp.selectedPlaylist.title}
              </span>
              {#if mp.selectedPlaylist.isFallback}
                <span class="shrink-0 text-[10px] xl:text-[10px] font-semibold px-1.5 py-px rounded-full bg-(--primary)/15 text-[var(--chat-accent-text)]">
                  歌单轮播
                </span>
              {/if}
              {#if mp.selectedPlaylist.id === "pl_collective_favorites"}
                <span class="shrink-0 text-[10px] xl:text-[10px] font-semibold px-1.5 py-px rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)]">共享</span>
              {:else if mp.selectedPlaylist.isFeatured}
                <span class="shrink-0 text-[10px] xl:text-[10px] font-semibold px-1.5 py-px rounded-full bg-(--primary)/12 text-[var(--chat-accent-text)]">
                  精选
                </span>
              {/if}
            </div>
            <div class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] mt-0.5 flex items-center gap-1 min-w-0">
              {#if mp.selectedPlaylist.id === "pl_collective_favorites"}
                <span class="truncate">由大家共同收藏 · {mp.selectedPlaylist.tracks.length || mp.selectedPlaylist.trackCount || 0} 首</span>
              {:else}
                {#if safeSourceUrl && !mp.selectedPlaylist.isSystemProtected}
                  <ChatTooltip
                    text={`前往${formatPlatformLabel(mp.selectedPlaylist.platform)}原歌单`}
                    align="left"
                    class="inline-flex shrink-0"
                  >
                    <a
                      href={safeSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center px-1 py-0.5 -ml-1 rounded-md bg-transparent hover:bg-[var(--btn-plain-bg-hover)] hover:text-[var(--primary)] text-inherit cursor-pointer transition-colors no-underline"
                      aria-label={`前往${formatPlatformLabel(mp.selectedPlaylist.platform)}原歌单`}
                    >
                      <span>{formatPlatformLabel(mp.selectedPlaylist.platform)}</span>
                    </a>
                  </ChatTooltip>
                {:else}
                  <span class="shrink-0">{formatPlatformLabel(mp.selectedPlaylist.platform)}</span>
                {/if}
                <span class="shrink-0">· {mp.selectedPlaylist.tracks.length || mp.selectedPlaylist.trackCount || 0} 首</span>
                {#if mp.selectedPlaylist.ownerName}
                  <span class="shrink-0">·</span>
                  {#if mp.selectedPlaylist.ownerKey}
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 min-w-0 px-1 py-0.5 rounded-md border-none bg-transparent hover:bg-[var(--btn-plain-bg-hover)] hover:text-[var(--primary)] text-[12px] xl:text-[11px] text-[var(--chat-accent-text)] cursor-pointer transition-colors no-underline"
                      onclick={() =>
                        mp.selectedPlaylist &&
                        mp.openRequesterProfile(
                          mp.selectedPlaylist.ownerKey,
                          mp.selectedPlaylist.ownerName,
                        )}
                    >
                      <ChatAvatar
                        src={mp.resolveOwnerAvatar(mp.selectedPlaylist.ownerKey, mp.selectedPlaylist.ownerAvatar)}
                        name={mp.selectedPlaylist.ownerName}
                        size="2xs"
                        class="w-3.5! h-3.5! text-[8px]!"
                      />
                      <span class="truncate">{mp.selectedPlaylist.ownerName}</span>
                    </button>
                  {:else}
                    <span class="inline-flex items-center gap-1 min-w-0">
                      <ChatAvatar
                        src={mp.resolveOwnerAvatar(mp.selectedPlaylist.ownerKey, mp.selectedPlaylist.ownerAvatar)}
                        name={mp.selectedPlaylist.ownerName}
                        size="2xs"
                        class="w-3.5! h-3.5! text-[8px]!"
                      />
                      <span class="truncate">{mp.selectedPlaylist.ownerName}</span>
                    </span>
                  {/if}
                {/if}
                {#if mp.selectedPlaylist.retrievalMode === "preview"}
                  <span class="shrink-0">· 仅预览</span>
                {/if}
              {/if}
            </div>
          </div>
        </div>

        {@render playlistActionButtons()}
      </div>

      {#if mp.selectedPlaylist.id === "pl_collective_favorites"}
        <div class="flex items-center justify-between gap-2 pt-0.5">
          <div class="flex items-center gap-1.5 min-w-0">
            <div class="inline-flex items-center gap-0.5 rounded-lg bg-[var(--card-bg)]/60 p-0.5 border border-[var(--chat-divider-color)] shrink-0" role="group" aria-label="收藏成员筛选">
              <button
                type="button"
                class="px-2.5 py-1 text-[12px] xl:text-[11px] font-medium rounded-md border-none cursor-pointer transition-colors whitespace-nowrap
                  {mp.collectiveFilterUserKey === ''
                    ? 'bg-(--primary) text-white'
                    : 'bg-transparent text-[var(--chat-meta-color)] hover:text-[var(--deep-text)]'}"
                onclick={() => {
                  playlistScrollTop = 0;
                  mp.handleFilterCollective("", playlistScrollEl);
                }}
              >
                全部成员
              </button>
              {#if session.currentUser?.userKey}
                <button
                  type="button"
                  class="px-2.5 py-1 text-[12px] xl:text-[11px] font-medium rounded-md border-none cursor-pointer transition-colors whitespace-nowrap
                    {mp.collectiveFilterUserKey === session.currentUser.userKey
                      ? 'bg-(--primary) text-white'
                      : 'bg-transparent text-[var(--chat-meta-color)] hover:text-[var(--deep-text)]'}"
                  onclick={() => {
                    if (!session.currentUser?.userKey) return;
                    playlistScrollTop = 0;
                    mp.handleFilterCollective(session.currentUser.userKey, playlistScrollEl);
                  }}
                >
                  我的收藏
                </button>
              {/if}
            </div>
            <span class="w-3.5 h-3.5 shrink-0 inline-flex items-center justify-center" role="status" aria-label={mp.isLoadingPlaylistDetail ? "正在加载" : undefined}>
              {#if mp.isLoadingPlaylistDetail}
                <svg class="w-3.5 h-3.5 animate-spin text-(--primary)" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
                  <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
                </svg>
              {/if}
            </span>
          </div>

          {#if mp.selectedPlaylist.favoriters && mp.selectedPlaylist.favoriters.length > 0}
            <div class="relative shrink-0" data-collective-filter-wrap>
              <button
                type="button"
                aria-expanded={mp.showCollectiveUserDropdown}
                class="inline-flex items-center gap-1.5 max-w-36 px-2.5 py-1 text-[12px] xl:text-[11px] font-medium rounded-lg border cursor-pointer transition-colors
                  {mp.collectiveFilterUserKey && mp.collectiveFilterUserKey !== session.currentUser?.userKey
                    ? 'bg-(--primary) text-white border-transparent'
                    : 'bg-[var(--card-bg)]/60 text-[var(--chat-meta-color)] border-[var(--chat-divider-color)] hover:text-[var(--deep-text)]'}"
                onclick={() => (mp.showCollectiveUserDropdown = !mp.showCollectiveUserDropdown)}
              >
                <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
                <span class="truncate">{mp.activeFilterFavoriterName ? mp.activeFilterFavoriterName : "成员筛选"}</span>
              </button>

              {#if mp.showCollectiveUserDropdown}
                <div
                  data-chat-floating
                  use:positionChatFloating={{ placement: "bottom-end" }}
                  class="chat-requester-menu custom-scrollbar"
                  role="menu"
                  aria-label="按成员筛选"
                >
                  <button
                    type="button"
                    role="menuitem"
                    class="chat-requester-option {!mp.collectiveFilterUserKey ? 'active' : ''}"
                    onclick={() => {
                      playlistScrollTop = 0;
                      mp.handleFilterCollective("", playlistScrollEl);
                      mp.showCollectiveUserDropdown = false;
                    }}
                  >
                    <span class="truncate">全部成员收藏</span>
                    <span class="text-[12px] xl:text-[11px] opacity-70 tabular-nums shrink-0">{mp.selectedPlaylist.trackCount || mp.selectedPlaylist.tracks.length || 0}首</span>
                  </button>

                  {#if mp.selectedPlaylist.favoriters.length > 0}
                    <div class="my-1 border-t border-black/5 dark:border-white/10"></div>
                    {#each mp.selectedPlaylist.favoriters as favoriter (favoriter.userKey)}
                      <button
                        type="button"
                        role="menuitem"
                        class="chat-requester-option {mp.collectiveFilterUserKey === favoriter.userKey ? 'active' : ''}"
                        onclick={() => {
                          playlistScrollTop = 0;
                          mp.handleFilterCollective(favoriter.userKey, playlistScrollEl);
                          mp.showCollectiveUserDropdown = false;
                        }}
                      >
                        <span class="flex items-center gap-1.5 min-w-0 flex-1">
                          <ChatAvatar src={favoriter.userAvatar} name={favoriter.userName} size="2xs" />
                          <span class="truncate">{favoriter.userName}</span>
                        </span>
                        {#if favoriter.trackCount}
                          <span class="text-[11px] opacity-70 tabular-nums shrink-0">{favoriter.trackCount}首</span>
                        {/if}
                      </button>
                    {/each}
                  {/if}
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    {/if}
  {/snippet}

  <!-- 歌单详情视图 -->
  <div class="flex-1 min-h-0 flex flex-col">
    <div class="px-3 pt-2.5 pb-2 border-b border-[var(--chat-divider-color)] space-y-2 shrink-0">
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="chat-queue-icon-btn w-7! h-7! shrink-0"
          aria-label="返回歌单列表"
          onclick={() => {
            mp.selectedPlaylist = null;
            mp.isLoadingPlaylistDetail = false;
            mp.playlistTrackFilter = "";
            mp.confirmDeletePlaylistId = "";
          }}
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <div class="relative flex-1 min-w-0">
          <svg class="w-3.5 h-3.5 text-[var(--chat-meta-color)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            class="chat-music-search is-immersive py-1.5! pl-8! pr-7! text-xs!"
            placeholder="搜歌名或歌手"
            aria-label="歌单内搜索"
            bind:value={mp.playlistTrackFilter}
          />
          {#if mp.playlistTrackFilter.trim().length > 0}
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center border-none bg-transparent text-[var(--chat-meta-color)] hover:text-(--primary) cursor-pointer"
              aria-label="清除筛选"
              onclick={() => (mp.playlistTrackFilter = "")}
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          {/if}
        </div>
      </div>

      {#if !mp.isCompactPlaylistHeader}
        {@render playlistMetaHeader()}
      {/if}
    </div>

    <div
      bind:this={playlistScrollEl}
      class="chat-virtual-scroll flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 py-1.5"
      onscroll={handlePlaylistScroll}
    >
      {#if mp.isCompactPlaylistHeader}
        <div bind:this={playlistMetaBoxEl} class="pb-2 mb-1.5 border-b border-[var(--chat-divider-color)] space-y-2">
          {@render playlistMetaHeader()}
        </div>
      {/if}
      {#if mp.isLoadingPlaylistDetail && mp.selectedPlaylist.tracks.length === 0}
        {#if mp.selectedPlaylist.id !== "pl_collective_favorites"}
          <div class="flex flex-col items-center justify-center py-12 gap-2.5 text-[var(--chat-meta-color)]">
            <svg class="w-5 h-5 animate-spin text-(--primary)" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
              <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
            </svg>
            <span class="text-[13px] xl:text-[12px]">正在加载歌单曲目...</span>
          </div>
        {/if}
      {:else if mp.playlistsError && mp.selectedPlaylist.tracks.length === 0}
        <div class="text-center py-8 px-3 rounded-xl border border-dashed border-red-400/40 space-y-2">
          <p class="text-[13px] xl:text-[12px] text-red-500 m-0">{mp.playlistsError}</p>
          <button
            type="button"
            class="px-3 py-1 rounded-full text-[12px] xl:text-[11px] border border-red-400/40 bg-transparent text-red-500 hover:bg-red-500/10 cursor-pointer"
            onclick={() => mp.selectedPlaylist && void mp.openPlaylistDetail(mp.selectedPlaylist.id, true, mp.selectedPlaylist)}
          >
            重试加载
          </button>
        </div>
      {:else if mp.filteredPlaylistTracks.length === 0}
        <div class="text-center py-6 text-[13px] xl:text-[12px] text-[var(--chat-meta-color)]">
          {mp.playlistTrackFilter.trim() ? "没有匹配的歌曲" : "歌单暂无曲目"}
        </div>
      {:else}
        {#if playlistVirtual.topSpacerPx > 0}
          <div style="height: {playlistVirtual.topSpacerPx}px; flex-shrink: 0;" aria-hidden="true"></div>
        {/if}
        <div class="chat-music-track-list space-y-0.5" style="contain: layout style;">
          {#each playlistVirtual.items as item (`${mp.selectedPlaylist.id}-${item.position}`)}
            {@const track = toEnqueueableTrack(item, mp.selectedPlaylist.id)}
            {@const isCollective = mp.selectedPlaylist.id === "pl_collective_favorites"}
            <MusicTrackRow
              song={track}
              subtitle={item.artist}
              favoriters={isCollective ? item.favoritedUsers : undefined}
              favoriteCount={isCollective ? item.favCount : undefined}
              durationSec={item.durationSec}
            />
          {/each}
        </div>
        {#if playlistVirtual.bottomSpacerPx > 0}
          <div style="height: {playlistVirtual.bottomSpacerPx}px; flex-shrink: 0;" aria-hidden="true"></div>
        {/if}
      {/if}
    </div>
  </div>
{:else}
  <!-- 歌单目录视图 -->
  <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar chat-scrollbar-stable px-3 pb-4 pt-2 space-y-3">
    {#if mp.playlistsError}
      <div class="text-[13px] xl:text-[12px] text-red-500 px-1">{mp.playlistsError}</div>
    {/if}

    <section class="space-y-1.5">
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="text-[13px] xl:text-[12px] font-bold text-[var(--deep-text)]">精选歌单</span>
        {#if mp.featuredPlaylists.length > 0}
          <span class="text-[12px] xl:text-[11px] font-semibold text-[var(--chat-meta-color)] tabular-nums">{mp.featuredPlaylists.length}</span>
        {/if}
      </div>
      {#if mp.isLoadingPlaylists && mp.featuredPlaylists.length === 0}
        <div class="text-center py-4 text-[13px] xl:text-[12px] text-[var(--chat-meta-color)]">加载中...</div>
      {:else if mp.featuredPlaylists.length === 0}
        <div class="rounded-xl border border-dashed border-[var(--chat-divider-color)] bg-[var(--card-bg)]/30 p-3 text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] text-center">
          这个房间还没有精选歌单
        </div>
      {:else}
        <div class="space-y-1.5">
          {#each mp.featuredPlaylists as pl (pl.id)}
            {@render playlistSummaryCard(pl, Boolean(pl.ownerName))}
          {/each}
        </div>
      {/if}
    </section>

    <section class="space-y-1.5">
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="text-[13px] xl:text-[12px] font-bold text-[var(--deep-text)]">我的歌单</span>
        {#if mp.personalPlaylistAuth && mp.myPlaylists.length > 0}
          <span class="text-[12px] xl:text-[11px] font-semibold text-[var(--chat-meta-color)] tabular-nums">{mp.myPlaylists.length}</span>
        {/if}
      </div>
      {#if !mp.personalPlaylistAuth}
        <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0 px-2 py-1">
          {session.currentUser ? "正在确认聊天室身份…" : "旁观模式可浏览公开歌单。加入聊天室后可导入自己的歌单。"}
        </p>
      {:else}
        {@render importPlaylistCard()}
        {#if mp.myPlaylists.length === 0}
          <div class="rounded-xl border border-dashed border-[var(--chat-divider-color)] bg-[var(--card-bg)]/30 p-3 text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] text-center">
            还没有导入个人歌单，在上方粘贴歌单链接试试吧
          </div>
        {:else}
          <div class="space-y-1.5">
            {#each mp.myPlaylists as pl (pl.id)}
              {@render playlistSummaryCard(pl, false)}
            {/each}
          </div>
        {/if}
      {/if}
    </section>

    <section class="space-y-2">
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="text-[13px] xl:text-[12px] font-bold text-[var(--deep-text)]">成员歌单</span>
        {#if mp.membersPlaylists.length > 0}
          <span class="text-[12px] xl:text-[11px] font-semibold text-[var(--chat-meta-color)] tabular-nums">{mp.membersPlaylists.length}</span>
        {/if}
      </div>
      {#if mp.isLoadingPlaylists && mp.membersPlaylists.length === 0}
        <div class="text-center py-4 text-[13px] xl:text-[12px] text-[var(--chat-meta-color)]">加载中...</div>
      {:else if mp.memberPlaylistGroups.length === 0}
        <div class="rounded-xl border border-dashed border-[var(--chat-divider-color)] bg-[var(--card-bg)]/30 p-3 text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] text-center">
          还没有其他成员上传歌单
        </div>
      {:else}
        <div>
          {#each mp.memberPlaylistGroups as group, groupIndex (group.ownerKey)}
            <div class={groupIndex > 0 ? "mt-3" : ""}>
              <div class="flex items-center gap-2 px-1 pb-1">
                <button
                  type="button"
                  class="flex items-center gap-1.5 min-w-0 flex-1 bg-transparent border-none p-0 cursor-pointer text-left transition-opacity hover:opacity-80"
                  aria-label={`查看 ${group.ownerName} 的个人资料`}
                  onclick={() => mp.openRequesterProfile(group.ownerKey, group.ownerName)}
                >
                  <ChatAvatar src={mp.resolveOwnerAvatar(group.ownerKey, group.ownerAvatar)} name={group.ownerName} size="2xs" />
                  <span class="text-[13px] xl:text-[12px] font-semibold text-[var(--deep-text)] truncate">{group.ownerName}</span>
                </button>
                <span class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] tabular-nums shrink-0">{group.playlists.length} 张</span>
              </div>
              <div class="space-y-1.5 mt-1">
                {#each group.playlists as pl (pl.id)}
                  {@render playlistSummaryCard(pl, false)}
                {/each}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  </div>
{/if}
