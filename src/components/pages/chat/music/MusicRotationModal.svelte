<script lang="ts">
import { onDestroy } from "svelte";
import ChatModal from "../ChatModal.svelte";
import type { PlaylistSummary } from "../chatTypes";
import { formatPlatformLabel } from "../playlistClient";
import { stripSiteSuffix } from "../services/identity";
import { createVirtualWindowMemo } from "../virtualWindow";
import { resolveMusicThumbUrl } from "./musicHelpers";
import { useMusicPanel } from "./musicPanelState.svelte";

const mp = useMusicPanel();

const VIRTUAL_ROTATION_THRESHOLD = 12;
const rotationWindowMemo = createVirtualWindowMemo<PlaylistSummary>();

let rotationScrollTop = $state(0);
let rotationViewportH = $state(400);
let rotationRowPitch = $state(64);
let rotationScrollRaf: number | null = null;
let rotationRowsEl: HTMLDivElement | null = $state(null);

$effect(() => {
	const el = rotationRowsEl;
	if (!el) return;
	const measure = () => {
		const rows = el.querySelectorAll<HTMLElement>(".chat-rotation-row");
		if (rows.length >= 2) {
			const pitch = Math.round(
				rows[1].getBoundingClientRect().top -
					rows[0].getBoundingClientRect().top,
			);
			if (pitch > 0 && pitch !== rotationRowPitch) {
				rotationRowPitch = pitch;
			}
		} else if (rows.length === 1) {
			const gap = window.innerWidth >= 640 ? 8 : 6;
			const pitch = Math.round(rows[0].getBoundingClientRect().height + gap);
			if (pitch > 0 && pitch !== rotationRowPitch) {
				rotationRowPitch = pitch;
			}
		}
	};
	measure();
	const observer = new ResizeObserver(measure);
	observer.observe(el);
	return () => observer.disconnect();
});

function handleRotationScroll(e: Event) {
	const el = e.currentTarget as HTMLElement | null;
	if (!el) return;
	if (rotationScrollRaf !== null) return;
	rotationScrollRaf = requestAnimationFrame(() => {
		rotationScrollRaf = null;
		rotationScrollTop = el.scrollTop;
		if (el.clientHeight > 0) {
			rotationViewportH = el.clientHeight;
		}
	});
}

onDestroy(() => {
	if (rotationScrollRaf !== null) {
		window.cancelAnimationFrame(rotationScrollRaf);
	}
});

const rotationChoicesVirtual = $derived.by(() => {
	const list = mp.filteredRotationChoices;
	const len = list.length;
	const rowH = Math.max(48, rotationRowPitch);
	if (len <= VIRTUAL_ROTATION_THRESHOLD) {
		return rotationWindowMemo(list, `${len}:0:${len}:${rowH}`, () => ({
			items: list,
			start: 0,
			topSpacerPx: 0,
			bottomSpacerPx: 0,
		}));
	}
	const rawStart = Math.floor(rotationScrollTop / rowH) - 6;
	const STEP = 2;
	const steppedStart = Math.max(0, Math.floor(rawStart / STEP) * STEP);
	const visibleCount = Math.ceil(rotationViewportH / rowH) + 12 + STEP;
	const start = steppedStart;
	const end = Math.min(len, start + visibleCount);
	return rotationWindowMemo(list, `${len}:${start}:${end}:${rowH}`, () => ({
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

<ChatModal
  open={mp.rotationExpanded && mp.isWalineLoggedIn}
  title="歌单轮播设置"
  subtitle="仅作用于当前房间，待播队列优先"
  size="lg"
  mobile="full"
  fillHeightOnDesktop={true}
  lockedMinHeight={540}
  topPriority
  onClose={() => mp.closeRotationSettings()}
>
  {#if mp.rotationLoading}
    <div class="flex flex-1 items-center justify-center gap-2 p-8 text-[13px] text-[var(--chat-meta-color)]" role="status">
      <svg class="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" /></svg>
      正在加载轮播设置…
    </div>
  {:else if mp.rotationLoadError}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p role="alert" class="m-0 text-[13px] text-red-500">{mp.rotationLoadError}</p>
      <button type="button" class="chat-dialog-action rounded-lg px-3 py-2 text-[13px] border border-[var(--chat-divider-color)]" onclick={() => void mp.loadRotationSettings()}>重试</button>
    </div>
  {:else}
    <form class="flex flex-1 flex-col min-h-0 overflow-hidden" onsubmit={(event) => { event.preventDefault(); void mp.handleSaveRotation(); }}>
      <div class="chat-rotation-body flex-1 min-h-0 flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-[var(--chat-divider-color)] overflow-hidden">
        <!-- 左栏：当前播放状态与轮播模式 -->
        <div class="w-full md:w-[320px] lg:w-[340px] shrink-0 flex flex-col md:overflow-y-auto custom-scrollbar p-3 sm:p-3.5 md:p-4 space-y-2.5 md:space-y-4 bg-[var(--skin-surface)]">
          <section aria-label="当前播放状态" class="hidden md:block rounded-xl border border-[var(--chat-divider-color)] bg-(--btn-regular-bg)/60 p-3.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-xs font-semibold text-[var(--deep-text)]">
                <svg class="w-3.5 h-3.5 text-(--primary)" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                </svg>
                <span>当前播放</span>
              </div>
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium {mp.currentPlay?.isFallback ? 'bg-(--primary)/15 text-(--primary)' : mp.currentPlay ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'bg-[var(--chat-meta-color)]/12 text-[var(--chat-meta-color)]'}">
                {mp.currentPlay?.isFallback ? "歌单轮播中" : mp.currentPlay ? "点播优先" : "暂未播放"}
              </span>
            </div>
            {#if mp.currentPlay?.isFallback}
              <div class="space-y-0.5">
                <p class="m-0 truncate text-[13px] font-semibold text-[var(--deep-text)]" title={`${mp.currentPlay.track.title} · ${mp.currentPlay.track.artist}`}>{mp.currentPlay.track.title} · {mp.currentPlay.track.artist}</p>
                <p class="m-0 truncate text-xs text-[var(--chat-meta-color)]">来源：{mp.currentPlay.requesterName.replace(/\s*[（(]轮播[）)]$/, "")}</p>
              </div>
              <p class="m-0 text-[11px] leading-relaxed text-[var(--chat-meta-color)]">待播队列为空时，电台自动在此轮播背景音乐。</p>
            {:else if mp.currentPlay}
              <div class="space-y-0.5">
                <p class="m-0 truncate text-[13px] font-semibold text-[var(--deep-text)]" title={`${mp.currentPlay.track.title} · ${mp.currentPlay.track.artist}`}>{mp.currentPlay.track.title} · {mp.currentPlay.track.artist}</p>
                <p class="m-0 truncate text-xs text-[var(--chat-meta-color)]">点播人：{stripSiteSuffix(mp.currentPlay.requesterName) || mp.currentPlay.requesterName}</p>
              </div>
              <p class="m-0 text-[11px] leading-relaxed text-[var(--chat-meta-color)]">当前播放房友点播，待播队列播完后将自动切回轮播。</p>
            {:else}
              <p class="m-0 text-xs leading-relaxed text-[var(--chat-meta-color)]">当前电台空闲中。开启轮播后，待播队列为空时将自动播放。</p>
            {/if}
          </section>

          <fieldset class="chat-rotation-options border-0 p-0 m-0 space-y-1.5 md:space-y-2" aria-labelledby="chat-rotation-mode-title" disabled={mp.rotationSaving}>
            <div class="flex items-center justify-between">
              <span id="chat-rotation-mode-title" class="chat-sheet-section-title text-[13.5px] sm:text-xs font-bold text-[var(--deep-text)]">轮播模式</span>
              <span class="hidden md:inline text-[11px] text-[var(--chat-meta-color)]">队列为空时策略</span>
            </div>
            <div class="grid grid-cols-3 gap-1.5 md:flex md:flex-col md:gap-2">
              {#each [
                { value: "playlist", title: "指定歌单", shortTitle: "指定歌单", detail: "仅在选中的一个或多个歌单中轮播" },
                { value: "all", title: "全部公开歌单", shortTitle: "全部公开", detail: "从房间所有公开歌单中随机挑选" },
                { value: "off", title: "关闭轮播", shortTitle: "关闭轮播", detail: "待播队列播放完毕后自动静止" },
              ] as option (option.value)}
                {@const isSelected = mp.rotationMode === option.value}
                <label class="chat-rotation-mode group relative flex flex-col md:flex-row items-center md:items-start justify-center md:justify-start gap-1 md:gap-3 rounded-xl border py-2 px-2.5 md:p-3 cursor-pointer text-center md:text-left transition-all duration-150 {isSelected ? 'border-(--primary) bg-(--primary)/10 shadow-xs' : 'border-[var(--chat-divider-color)] hover:border-(--primary)/40 hover:bg-(--btn-plain-bg-hover)'}">
                  <input type="radio" name="rotation-mode" value={option.value} bind:group={mp.rotationMode} class="sr-only md:not-sr-only md:mt-0.5 shrink-0 accent-(--primary)" />
                  <span class="min-w-0 flex-1 w-full">
                    <span class="chat-rotation-mode-title block text-[13.5px] sm:text-[13px] font-semibold truncate {isSelected ? 'text-(--primary)' : 'text-[var(--deep-text)]'}">
                      <span class="md:hidden">{option.shortTitle}</span>
                      <span class="hidden md:inline">{option.title}</span>
                    </span>
                    <span class="hidden md:block mt-0.5 text-[11px] leading-relaxed text-[var(--chat-meta-color)]">{option.detail}</span>
                  </span>
                </label>
              {/each}
            </div>
          </fieldset>
        </div>

        <!-- 右栏：歌单选择与预览 -->
        <div class="chat-rotation-results flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--chat-surface-soft)]/20">
          {#if mp.rotationMode === "playlist"}
            <div class="shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[var(--chat-divider-color)] bg-(--btn-regular-bg)/30">
              <div class="chat-rotation-toolbar flex items-center justify-between gap-2">
                <div class="chat-rotation-selection flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <span class="chat-sheet-section-title text-[14px] sm:text-xs font-bold text-[var(--deep-text)] whitespace-nowrap">
                    <span class="sm:hidden">选择歌单</span>
                    <span class="hidden sm:inline">选择轮播歌单</span>
                  </span>
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-medium {mp.validSelectedRotationIds.length > 0 ? 'bg-(--primary)/15 text-(--primary)' : 'bg-red-500/10 text-red-500'} whitespace-nowrap">
                    已选 {mp.validSelectedRotationIds.length} / {mp.rotationChoices.length}
                  </span>
                </div>
                <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {#if mp.rotationChoices.length > 3}
                    <div class="relative hidden md:block w-36">
                      <input
                        type="text"
                        bind:value={mp.rotationPlaylistSearch}
                        placeholder="搜索歌单..."
                        class="w-full h-7 pl-6 pr-2 text-xs rounded-lg border border-[var(--chat-divider-color)] bg-transparent text-[var(--skin-text)] focus:outline-none focus:border-(--primary) placeholder:text-[var(--chat-meta-color)]"
                      />
                      <svg class="w-3 h-3 absolute left-2 top-2 text-[var(--chat-meta-color)] pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                      </svg>
                    </div>
                  {/if}
                  {#if mp.rotationChoices.length > 1}
                    <button
                      type="button"
                      class="h-8 md:h-7 px-3 md:px-2.5 text-xs font-medium rounded-lg border border-[var(--chat-divider-color)] text-[var(--chat-meta-color)] hover:text-[var(--deep-text)] hover:bg-(--btn-plain-bg-hover) active:scale-95 transition-all"
                      onclick={() => (mp.rotationPlaylistIds = mp.rotationChoices.map((playlist) => playlist.id))}
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      class="h-8 md:h-7 px-3 md:px-2.5 text-xs font-medium rounded-lg border border-[var(--chat-divider-color)] text-[var(--chat-meta-color)] hover:text-red-500 hover:border-red-500/30 hover:bg-red-500/5 active:scale-95 transition-all"
                      onclick={() => (mp.rotationPlaylistIds = [])}
                    >
                      清空
                    </button>
                  {/if}
                </div>
              </div>

              {#if mp.rotationChoices.length > 3}
                <div class="chat-rotation-search relative w-full mt-2 md:hidden">
                  <input
                    type="text"
                    bind:value={mp.rotationPlaylistSearch}
                    placeholder="搜索歌单名称..."
                    class="w-full h-9 pl-8 pr-8 text-base rounded-xl border border-[var(--chat-divider-color)] bg-[var(--skin-surface)] text-[var(--skin-text)] focus:outline-none focus:border-(--primary) placeholder:text-[var(--chat-meta-color)] placeholder:text-xs"
                  />
                  <svg class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--chat-meta-color)] pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                  </svg>
                  {#if mp.rotationPlaylistSearch}
                    <button
                      type="button"
                      class="absolute right-2 top-2 p-1 text-[var(--chat-meta-color)] hover:text-[var(--deep-text)] rounded-full"
                      onclick={() => (mp.rotationPlaylistSearch = "")}
                      aria-label="清空搜索"
                    >
                      <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    </button>
                  {/if}
                </div>
              {/if}
            </div>

            <fieldset class="flex-1 min-h-0 border-0 p-0 m-0 flex flex-col overflow-hidden" disabled={mp.rotationSaving}>
              <div class="chat-rotation-list flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5 sm:p-3 md:p-4 space-y-1.5 sm:space-y-2" onscroll={handleRotationScroll}>
                {#if mp.filteredRotationChoices.length === 0}
                  <div class="flex flex-col items-center justify-center min-h-full md:h-full md:min-h-[220px] text-center p-6 text-[var(--chat-meta-color)] max-md:[overflow-wrap:anywhere]">
                    {#if mp.rotationPlaylistSearch.trim()}
                      <svg class="w-8 h-8 opacity-40 mb-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                      </svg>
                      <p class="m-0 text-xs">未找到包含“{mp.rotationPlaylistSearch}”的公开歌单</p>
                    {:else}
                      <svg class="w-8 h-8 opacity-40 mb-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>
                      </svg>
                      <p class="m-0 text-xs">暂无可选的公开歌单</p>
                    {/if}
                  </div>
                {:else}
                  {#if rotationChoicesVirtual.topSpacerPx > 0}
                    <div style="height: {rotationChoicesVirtual.topSpacerPx}px; flex-shrink: 0;" aria-hidden="true"></div>
                  {/if}
                  <div bind:this={rotationRowsEl} class="chat-rotation-rows space-y-1.5 sm:space-y-2" style="contain: layout style;">
                    {#each rotationChoicesVirtual.items as playlist (playlist.id)}
                      {@const isSelected = mp.rotationPlaylistIds.includes(playlist.id)}
                      <label class="chat-rotation-row group flex items-center gap-2.5 sm:gap-3 p-2 sm:p-2.5 rounded-xl border cursor-pointer transition-all duration-150 {isSelected ? 'border-(--primary) bg-(--primary)/10 shadow-xs' : 'border-[var(--chat-divider-color)] hover:border-(--primary)/30 hover:bg-(--btn-plain-bg-hover)'}">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onchange={() => mp.toggleRotationPlaylist(playlist.id)}
                          class="shrink-0 accent-(--primary) w-4 h-4 rounded cursor-pointer"
                        />
                        <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden shrink-0 bg-(--primary)/12 flex items-center justify-center border border-black/5 dark:border-white/5">
                          {#if playlist.id === "pl_collective_favorites"}
                            {@render collectiveCover()}
                          {:else if playlist.coverUrl}
                            <img src={resolveMusicThumbUrl(playlist.coverUrl)} alt="" loading="lazy" decoding="async" class="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
                          {:else}
                            <svg class="w-5 h-5 text-(--primary)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>
                            </svg>
                          {/if}
                        </div>
                        <div class="min-w-0 flex-1">
                          <span class="chat-sheet-primary block truncate text-[14px] sm:text-[13px] font-semibold text-[var(--deep-text)] group-hover:text-(--primary) transition-colors">{playlist.id === "pl_collective_favorites" ? "全站收藏" : playlist.title}</span>
                          <div class="chat-sheet-meta flex items-center gap-1.5 mt-0.5 text-xs text-[var(--chat-meta-color)]">
                            <span class="px-1.5 py-0.2 rounded text-[10px] font-medium bg-[var(--chat-divider-color)]/70 text-[var(--chat-meta-color)]">
                              {formatPlatformLabel(playlist.platform)}
                            </span>
                            <span>{playlist.trackCount} 首</span>
                            <span>·</span>
                            <span class="truncate">{playlist.id === "pl_collective_favorites" ? "全站成员" : playlist.ownerName || "房友"}</span>
                          </div>
                        </div>
                      </label>
                    {/each}
                  </div>
                  {#if rotationChoicesVirtual.bottomSpacerPx > 0}
                    <div style="height: {rotationChoicesVirtual.bottomSpacerPx}px; flex-shrink: 0;" aria-hidden="true"></div>
                  {/if}
                {/if}
              </div>
            </fieldset>
          {:else if mp.rotationMode === "all"}
            <div class="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[var(--chat-divider-color)] bg-(--btn-regular-bg)/30">
              <div class="chat-rotation-selection flex items-center gap-2 min-w-0">
                <span class="chat-sheet-section-title text-[13.5px] sm:text-xs font-bold text-[var(--deep-text)]">轮播歌曲来源</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium bg-(--primary)/15 text-(--primary) whitespace-nowrap">
                  已全选（共 {mp.rotationChoices.length} 个公开歌单）
                </span>
              </div>
            </div>
            <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5 sm:p-3 md:p-4 space-y-1.5 sm:space-y-2">
              <div class="rounded-xl border border-dashed border-(--primary)/40 bg-(--primary)/5 p-2.5 sm:p-3 mb-1.5 sm:mb-2 text-xs text-(--primary) flex items-center gap-2">
                <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>从以下所有已公开的歌单中随机挑选轮播：</span>
              </div>
              {#each mp.rotationChoices as playlist (playlist.id)}
                <div class="flex items-center gap-2.5 sm:gap-3 p-2 sm:p-2.5 rounded-xl border border-[var(--chat-divider-color)] bg-(--btn-regular-bg)/40 opacity-80">
                  <div class="w-9 h-9 sm:w-10 sm:h-10 rounded-lg overflow-hidden shrink-0 bg-(--primary)/12 flex items-center justify-center">
                    {#if playlist.id === "pl_collective_favorites"}
                      {@render collectiveCover()}
                    {:else if playlist.coverUrl}
                      <img src={resolveMusicThumbUrl(playlist.coverUrl)} alt="" loading="lazy" decoding="async" class="w-full h-full object-cover" />
                    {:else}
                      <svg class="w-5 h-5 text-(--primary)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>
                      </svg>
                    {/if}
                  </div>
                  <div class="min-w-0 flex-1">
                    <span class="chat-sheet-primary block truncate text-[14px] sm:text-[13px] font-semibold text-[var(--deep-text)]">{playlist.id === "pl_collective_favorites" ? "全站收藏" : playlist.title}</span>
                    <div class="chat-sheet-meta flex items-center gap-1.5 mt-0.5 text-xs text-[var(--chat-meta-color)]">
                      <span class="px-1.5 py-0.2 rounded text-[10px] font-medium bg-[var(--chat-divider-color)]/70 text-[var(--chat-meta-color)]">{formatPlatformLabel(playlist.platform)}</span>
                      <span>{playlist.trackCount} 首</span>
                      <span>·</span>
                      <span class="truncate">{playlist.id === "pl_collective_favorites" ? "全站成员" : playlist.ownerName || "全站成员"}</span>
                    </div>
                  </div>
                  <span class="px-2 py-0.5 text-[10px] sm:text-[11px] font-medium rounded-full bg-(--primary)/10 text-(--primary) shrink-0">已包含</span>
                </div>
              {:else}
                <p class="text-xs text-[var(--chat-meta-color)] p-4 text-center">暂无公开歌单</p>
              {/each}
            </div>
          {:else}
            <div class="flex-1 flex flex-col items-center justify-center text-center p-6 text-[var(--chat-meta-color)] space-y-3">
              <div class="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-(--btn-regular-bg) border border-[var(--chat-divider-color)] flex items-center justify-center text-[var(--chat-meta-color)]">
                <svg class="w-6 h-6 sm:w-7 sm:h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                </svg>
              </div>
              <div class="max-w-xs space-y-1">
                <h5 class="m-0 text-[15px] sm:text-sm font-bold text-[var(--deep-text)]">歌单轮播已关闭</h5>
                <p class="m-0 text-xs leading-relaxed text-[var(--chat-meta-color)]">
                  当前未开启轮播，电台在待播歌曲放完后将自动静止。
                </p>
              </div>
              <button
                type="button"
                class="chat-dialog-action mt-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-(--primary)/30 text-(--primary) hover:bg-(--primary)/10 active:scale-95 transition-all"
                onclick={() => (mp.rotationMode = "playlist")}
              >
                开启指定歌单轮播
              </button>
            </div>
          {/if}
        </div>
      </div>

      <div class="chat-rotation-actions shrink-0 flex items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 border-t border-[var(--chat-divider-color)] bg-[var(--skin-surface)]">
        <div class="chat-rotation-status min-w-0 flex-1 pr-1 sm:pr-2">
          {#if mp.rotationError}
            <p role="alert" class="m-0 text-xs text-red-500 truncate">{mp.rotationError}</p>
          {:else if mp.rotationMode === "playlist" && mp.validSelectedRotationIds.length === 0}
            <p class="m-0 text-xs text-amber-500 max-md:text-amber-700 max-md:dark:text-amber-400 truncate">⚠️ 请至少勾选一个歌单</p>
          {:else}
            <div class="hidden sm:flex items-center gap-2 text-[11px] text-[var(--chat-meta-color)]">
              <span class="inline-flex items-center gap-1 font-medium text-[var(--deep-text)] shrink-0">
                <svg class="w-3.5 h-3.5 text-amber-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>轮播提示</span>
              </span>
              <span class="truncate">房友点歌优先，点歌时自动切播</span>
            </div>
          {/if}
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            class="rounded-lg px-3.5 py-2 text-[13px] border border-[var(--chat-divider-color)] text-[var(--deep-text)] hover:bg-(--btn-plain-bg-hover) active:scale-95 transition-all"
            disabled={mp.rotationSaving}
            onclick={() => mp.closeRotationSettings()}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={mp.rotationSaving || !mp.canSaveRotation}
            class="chat-dialog-primary-action rounded-lg border-none bg-(--primary) px-4 py-2 text-[13px] font-semibold text-white shadow-xs hover:brightness-110 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            {mp.rotationSaving ? "保存中..." : "保存设置"}
          </button>
        </div>
      </div>
    </form>
  {/if}
</ChatModal>
