<script lang="ts">
import ChatAvatar from "../ChatAvatar.svelte";
import { positionChatFloating } from "../chatFloating";
import type { MusicHistoryEntry } from "../chatTypes";
import { formatClockSeconds } from "../services/format";
import { createVirtualWindowMemo } from "../virtualWindow";
import MusicTrackRow from "./MusicTrackRow.svelte";
import { useMusicPanel } from "./musicPanelState.svelte";

const mp = useMusicPanel();

const VIRTUAL_MUSIC_THRESHOLD = 12;
const VIRTUAL_MUSIC_OVERSCAN = 6;
const historyWindowMemo = createVirtualWindowMemo<MusicHistoryEntry>();

let historyScrollEl: HTMLDivElement | null = $state(null);
let historyScrollTop = $state(0);
let historyViewportH = $state(480);
let lastHistoryLoadCheck = Number.NEGATIVE_INFINITY;

$effect(() => {
	const el = historyScrollEl;
	if (!el) return;
	const observer = new ResizeObserver(() => {
		if (el.clientHeight > 0) historyViewportH = el.clientHeight;
	});
	observer.observe(el);
	return () => observer.disconnect();
});

function handleHistoryScroll(): void {
	if (!historyScrollEl) return;
	historyScrollTop = historyScrollEl.scrollTop;

	const now = performance.now();
	if (now - lastHistoryLoadCheck >= 150) {
		lastHistoryLoadCheck = now;
		const { scrollTop, scrollHeight, clientHeight } = historyScrollEl;
		if (scrollHeight - (scrollTop + clientHeight) < 260) {
			void mp.loadHistoryPage(mp.historyFilterType, true);
		}
	}
}

const historyVirtual = $derived.by(() => {
	const list = mp.activeHistoryEntries;
	const len = list.length;
	const rowH = Math.max(44, mp.playlistRowHeight);
	if (len <= VIRTUAL_MUSIC_THRESHOLD) {
		return historyWindowMemo(list, `${len}:0:${len}:${rowH}`, () => ({
			items: list,
			start: 0,
			topSpacerPx: 0,
			bottomSpacerPx: 0,
		}));
	}
	const viewH = Math.max(240, historyViewportH);
	const rawStart = Math.floor(historyScrollTop / rowH) - VIRTUAL_MUSIC_OVERSCAN;
	const STEP = 4;
	const steppedStart = Math.max(0, Math.floor(rawStart / STEP) * STEP);
	const visibleCount =
		Math.ceil(viewH / rowH) + VIRTUAL_MUSIC_OVERSCAN * 2 + STEP;
	const start = steppedStart;
	const end = Math.min(len, start + visibleCount);
	return historyWindowMemo(list, `${len}:${start}:${end}:${rowH}`, () => ({
		items: list.slice(start, end),
		start,
		topSpacerPx: start * rowH,
		bottomSpacerPx: Math.max(0, (len - end) * rowH),
	}));
});
</script>

<!-- Tab 4：历史记录 -->
<div class="px-3 pt-2 pb-2.5 flex flex-col gap-2 shrink-0 relative">
  <div class="flex items-center justify-between gap-2">
    <div class="flex items-center gap-1.5 min-w-0">
      <div class="inline-flex items-center gap-0.5 rounded-lg bg-[var(--card-bg)]/60 p-0.5 border border-[var(--chat-divider-color)]" role="group" aria-label="历史排序方式">
        <button
          type="button"
          class="px-3 py-1.5 md:px-2 md:py-0.5 text-[13px] xl:text-[12px] font-medium rounded-md border-none cursor-pointer transition-colors whitespace-nowrap
            {mp.historySort === 'recent'
              ? 'bg-(--primary) text-white'
              : 'bg-transparent text-[var(--chat-meta-color)] hover:text-[var(--deep-text)]'}"
          onclick={() => (mp.historySort = "recent")}
        >
          按时间
        </button>
        <button
          type="button"
          class="px-3 py-1.5 md:px-2 md:py-0.5 text-[13px] xl:text-[12px] font-medium rounded-md border-none cursor-pointer transition-colors whitespace-nowrap
            {mp.historySort === 'count'
              ? 'bg-(--primary) text-white'
              : 'bg-transparent text-[var(--chat-meta-color)] hover:text-[var(--deep-text)]'}"
          onclick={() => (mp.historySort = "count")}
        >
          按次数
        </button>
      </div>
      <span class="w-3.5 h-3.5 shrink-0 inline-flex items-center justify-center" role="status" aria-label={mp.isCurrentHistoryLoading ? "正在加载" : undefined}>
        {#if mp.isCurrentHistoryLoading}
          <svg class="w-3.5 h-3.5 animate-spin text-(--primary)" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
            <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
          </svg>
        {/if}
      </span>
    </div>

    <div class="flex items-center gap-2 shrink-0">
      <span class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] font-medium tabular-nums hidden sm:inline">
        共 {mp.activeHistoryTotal} 首
      </span>

      <div class="relative shrink-0" data-history-filter-wrap>
        <button
          type="button"
          aria-expanded={mp.showRequesterFilter}
          class="inline-flex items-center gap-1.5 max-w-40 px-3 py-1.5 md:px-2 md:py-1 text-[13px] xl:text-[12px] font-medium rounded-lg border cursor-pointer transition-colors
            {mp.historyFilterType !== 'all' || mp.selectedRequesterKey
              ? 'bg-(--primary) text-white border-transparent shadow-xs'
              : 'bg-[var(--card-bg)]/60 text-[var(--chat-meta-color)] border-[var(--chat-divider-color)] hover:text-[var(--deep-text)]'}"
          onclick={() => (mp.showRequesterFilter = !mp.showRequesterFilter)}
        >
          {#if mp.selectedRequester}
            <ChatAvatar src={mp.selectedRequester.avatar} name={mp.selectedRequester.name} size="2xs" />
            <span class="truncate">{mp.selectedRequester.name}</span>
          {:else}
            <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            <span class="truncate">{mp.historyFilterType === "rotation" ? "轮播" : mp.historyFilterType === "request" ? "点播" : "全部"}</span>
          {/if}
          <svg class="w-2.5 h-2.5 shrink-0 opacity-70 transition-transform {mp.showRequesterFilter ? 'rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>

        {#if mp.showRequesterFilter}
          <div data-chat-floating use:positionChatFloating={{ placement: "bottom-end" }} class="chat-requester-menu custom-scrollbar" role="group" aria-label="筛选历史类型或点歌人">
            <div class="px-1 pb-2">
              <div class="flex w-full items-center gap-0.5 rounded-lg bg-[var(--card-bg)]/60 p-0.5 border border-[var(--chat-divider-color)]" role="group" aria-label="历史类型">
                {#each [{ value: "all", label: "全部" }, { value: "request", label: "点播" }, { value: "rotation", label: "轮播" }] as filter (filter.value)}
                  <button
                    type="button"
                    class="flex-1 min-w-0 px-3 py-1.5 md:px-2 md:py-0.5 text-[13px] xl:text-[12px] font-medium rounded-md border-none cursor-pointer transition-colors whitespace-nowrap {mp.historyFilterType === filter.value ? 'bg-(--primary) text-white' : 'bg-transparent text-[var(--chat-meta-color)] hover:text-[var(--deep-text)]'}"
                    aria-pressed={mp.historyFilterType === filter.value}
                    onclick={() => {
                      historyScrollTop = 0;
                      mp.switchHistoryFilter(
                        filter.value as "all" | "request" | "rotation",
                        "",
                        historyScrollEl,
                      );
                    }}
                  >{filter.label}</button>
                {/each}
              </div>
            </div>
            <button
              type="button"
              role="menuitem"
              class="chat-requester-option {!mp.selectedRequesterKey ? 'active' : ''}"
              onclick={() => {
                historyScrollTop = 0;
                mp.switchHistoryFilter(mp.historyFilterType, "", historyScrollEl);
                mp.showRequesterFilter = false;
              }}
            >
              <span>全部点歌人</span>
            </button>

            {#if mp.historyRequesters.length > 0}
              <div class="my-1 border-t border-black/5 dark:border-white/10"></div>
              <div class="px-2.5 py-1 text-[11px] text-[var(--chat-meta-color)] font-medium">按点歌人筛选</div>
              {#each mp.historyRequesters as person (person.key)}
                <button
                  type="button"
                  role="menuitem"
                  class="chat-requester-option {mp.historyFilterType === 'request' && mp.selectedRequesterKey === person.key ? 'active' : ''}"
                  onclick={() => {
                    historyScrollTop = 0;
                    mp.switchHistoryFilter("request", person.key, historyScrollEl);
                    mp.showRequesterFilter = false;
                  }}
                >
                  <span class="flex items-center gap-1.5 min-w-0 flex-1">
                    <ChatAvatar src={person.avatar} name={person.name} size="2xs" />
                    <span class="truncate">{person.name}</span>
                    {#if person.badge}
                      <span class="shrink-0 text-[10px] xl:text-[10px] px-1 py-px rounded bg-black/5 dark:bg-white/10 text-[var(--chat-meta-color)]">{person.badge}</span>
                    {/if}
                    {#if person.isMe}
                      <span class="shrink-0 text-[10px] xl:text-[10px] px-1 py-px rounded bg-(--primary)/15 text-[var(--chat-accent-text)]">我</span>
                    {/if}
                  </span>
                  <span class="text-[12px] xl:text-[11px] opacity-70 tabular-nums shrink-0">{person.trackCount}首</span>
                </button>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>

<div
  bind:this={historyScrollEl}
  class="chat-virtual-scroll flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 py-1.5"
  onscroll={handleHistoryScroll}
>
  {#if mp.activeHistoryEntries.length === 0 && mp.isCurrentHistoryLoading}
    <!-- 加载反馈位于排序栏，避免在列表中插入占位内容。 -->
  {:else if mp.activeHistoryEntries.length === 0}
    <div class="text-center py-8 px-3 rounded-xl border border-dashed border-[var(--chat-divider-color)] space-y-2">
      {#if mp.historyFilterType === "rotation"}
        <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
          房间里还没有歌单轮播记录
        </p>
        <span class="text-[12px] xl:text-[11px] text-[var(--chat-meta-color)]/70">
          开启歌单轮播后，播放过的歌曲将自动记录在此
        </span>
      {:else if mp.historyFilterType === "request" && mp.selectedRequester}
        <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
          {mp.selectedRequester.name} 还没有点歌记录
        </p>
        <button
          type="button"
          class="chat-queue-toggle-btn"
          onclick={() => {
            historyScrollTop = 0;
            mp.switchHistoryFilter("all", "", historyScrollEl);
          }}
        >
          查看全部
        </button>
      {:else if mp.historyFilterType === "request"}
        <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
          房间里还没有历史点歌记录
        </p>
        <button
          type="button"
          class="chat-queue-toggle-btn"
          onclick={() => mp.switchMusicTab("search")}
        >
          去点歌
        </button>
      {:else}
        <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
          房间里还没有任何播放记录
        </p>
        <button
          type="button"
          class="chat-queue-toggle-btn"
          onclick={() => mp.switchMusicTab("search")}
        >
          去点歌
        </button>
      {/if}
    </div>
  {:else}
    {#if historyVirtual.topSpacerPx > 0}
      <div style="height: {historyVirtual.topSpacerPx}px; flex-shrink: 0;" aria-hidden="true"></div>
    {/if}
    <div class="chat-music-track-list space-y-0.5" style="contain: layout style;">
      {#each historyVirtual.items as entry (`${entry.track.id}-${mp.historyFilterType}-${mp.historySort}-${mp.selectedRequesterKey}`)}
        {@const subtitle = [
          entry.track.artist,
          entry.track.durationSec ? formatClockSeconds(entry.track.durationSec) : "",
          entry.lastRequesterName || "",
          entry.track.rotationReplacement
            ? `替代《${entry.track.rotationReplacement.title}》`
            : "",
        ].filter(Boolean).join(" · ")}
        <MusicTrackRow
          song={entry.track}
          {subtitle}
          countBadge={`${entry.requestCount}次`}
        />
      {/each}
    </div>
    {#if historyVirtual.bottomSpacerPx > 0}
      <div style="height: {historyVirtual.bottomSpacerPx}px; flex-shrink: 0;" aria-hidden="true"></div>
    {/if}

    {#if mp.isCurrentHistoryLoadingMore}
      <div class="py-3 flex items-center justify-center gap-2 text-xs text-[var(--chat-meta-color)]">
        <svg class="w-3.5 h-3.5 animate-spin text-(--primary)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
        <span>正在加载更多歌曲...</span>
      </div>
    {:else if !mp.currentHistoryHasMore && mp.activeHistoryEntries.length >= 20}
      <div class="py-2.5 text-center text-[11px] text-[var(--chat-meta-color)]/70">
        已加载全部 {mp.activeHistoryEntries.length} 首歌曲
      </div>
    {/if}
  {/if}
</div>
