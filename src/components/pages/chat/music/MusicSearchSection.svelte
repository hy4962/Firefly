<script lang="ts">
import { formatClockSeconds } from "../services/format";
import MusicQueueSection from "./MusicQueueSection.svelte";
import MusicTrackRow from "./MusicTrackRow.svelte";
import { SEARCH_PROVIDERS } from "./musicHelpers";
import { useMusicPanel } from "./musicPanelState.svelte";

const mp = useMusicPanel();
const { config, session } = mp.chat;
</script>

<!-- Tab 2：歌曲 / 歌手搜索与待播队列 -->
<div class="px-3 pt-2.5 pb-2 shrink-0 space-y-2">
  <div class="flex items-center gap-1.5">
    <div
      class="relative flex-1 min-w-0"
      role="presentation"
      onclick={() => {
        if (!session.currentUser) session.openAuthModal();
      }}
    >
      <svg class="w-3.5 h-3.5 text-[var(--chat-meta-color)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="text"
        disabled={Boolean(session.currentUser && mp.isSearching)}
        aria-disabled={!session.currentUser ? "true" : undefined}
        bind:value={mp.searchQuery}
        placeholder={!session.currentUser ? "旁观模式不可点歌，登录后开启搜索" : mp.searchProvider === "youtube" ? "在 YouTube Music 搜索歌曲 / 歌手" : "搜索歌曲 / 歌手"}
        class="chat-music-search {session.currentUser ? 'is-focus-reveal' : 'border border-[var(--chat-divider-color)] bg-black/5 dark:bg-white/5 cursor-pointer text-[var(--chat-meta-color)]'}"
        onkeydown={(e) => {
          if (e.key === "Enter" && !e.isComposing) {
            mp.submitSearch();
          }
        }}
      />
      {#if mp.searchQuery.trim().length > 0 && session.currentUser}
        <button
          type="button"
          class="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center border-none bg-transparent text-[var(--chat-meta-color)] hover:text-(--primary) cursor-pointer"
          aria-label="清除搜索"
          onclick={() => mp.clearSearch()}
        >
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      {/if}
    </div>
    <button
      type="button"
      class="shrink-0 h-10 md:h-[32px] px-4 md:px-3 min-w-[58px] justify-center text-center rounded-full text-[14px] xl:text-[12px] font-medium transition-colors border border-[var(--primary)]/35 bg-[var(--primary)]/12 text-(--primary) hover:bg-[var(--primary)]/20 cursor-pointer {!session.currentUser ? 'active:scale-95' : 'disabled:opacity-45 disabled:cursor-not-allowed'}"
      disabled={Boolean(session.currentUser && (!mp.searchQuery.trim() || mp.isSearching))}
      aria-disabled={!session.currentUser ? "true" : undefined}
      onclick={() => {
        if (!session.currentUser) {
          session.openAuthModal();
          return;
        }
        mp.submitSearch();
      }}
    >
      {mp.isSearching ? "搜索中" : "搜索"}
    </button>
  </div>

  <!-- 音源切换条 -->
  <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5" role="tablist" aria-label="音源选择">
    {#each SEARCH_PROVIDERS as provider (provider.id)}
      {@const isActive = mp.searchProvider === provider.id}
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        class="shrink-0 px-3 py-1 rounded-full text-[12px] xl:text-[11px] font-medium transition-colors cursor-pointer border {provider.isOverseas ? '' : 'min-w-[54px] text-center justify-center'} {isActive ? provider.activeClass : provider.inactiveClass}"
        onclick={() => mp.switchSearchProvider(provider.id)}
      >
        {provider.label}
      </button>
    {/each}
  </div>
</div>

<div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 pb-3 space-y-3">
  <div>
    {#if mp.searchFallbackNotice}
      <div class="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center justify-between gap-2 mb-2">
        <div class="flex items-center gap-2">
          <svg class="w-4 h-4 shrink-0 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{mp.searchFallbackNotice}</span>
        </div>
        <button
          type="button"
          class="text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer bg-transparent border-none p-0 text-inherit"
          onclick={() => {
            mp.searchFallbackNotice = "";
            mp.switchSearchProvider("qq");
          }}
        >
          返回默认音源
        </button>
      </div>
    {/if}

    {#if !mp.submittedSearchQuery && !mp.isSearching && config.musicTracks.length === 0}
      <div class="text-center py-6 px-3 rounded-xl border border-dashed border-[var(--chat-divider-color)] space-y-1">
        <p class="text-[14px] xl:text-[12px] font-medium text-[var(--deep-text)] m-0">
          {session.currentUser ? "输入歌名或歌手后点击「搜索」" : "当前处于旁观模式"}
        </p>
        <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
          {session.currentUser ? "点歌后全房将同步播放与滚动歌词，可随时切换上方音源" : "加入聊天室或登录后即可搜索点歌与大家一起听~"}
        </p>
      </div>
    {:else}
      <div class="flex items-center justify-between mb-1 px-0.5">
        <span class="text-[13px] xl:text-[12px] font-medium text-[var(--chat-meta-color)]">
          {mp.submittedSearchQuery || mp.isSearching
            ? mp.isSearching
              ? "正在搜索..."
              : mp.searchFallbackNotice
                ? `YouTube Music 兜底 · 搜索结果 (${mp.displayedBrowseTracks.length})`
                : `${mp.currentProviderOption.label} · 搜索结果 (${mp.displayedBrowseTracks.length})`
            : `房间曲库 (${mp.displayedBrowseTracks.length})`}
        </span>
        {#if mp.submittedSearchQuery}
          <button
            type="button"
            class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] hover:text-(--primary) bg-transparent border-none p-0 cursor-pointer"
            onclick={() => mp.clearSearch()}
          >
            {config.musicTracks.length > 0 ? "返回曲库" : "清空"}
          </button>
        {/if}
      </div>

      {#if mp.isSearching}
        <div class="text-center py-8 px-3 rounded-xl border border-dashed border-[var(--chat-divider-color)] space-y-1.5">
          <div class="inline-block w-4 h-4 rounded-full border-2 border-[var(--primary)]/30 border-t-[var(--primary)] animate-spin"></div>
          <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">正在【{mp.currentProviderOption.label}】搜索「{mp.submittedSearchQuery}」...</p>
        </div>
      {:else if mp.searchError && mp.displayedBrowseTracks.length === 0}
        <div class="text-center py-5 px-3 rounded-xl border border-dashed border-red-400/40 space-y-2">
          <p class="text-[13px] xl:text-[12px] text-red-500 m-0">{mp.searchError}</p>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              class="px-3 py-1 rounded-full text-[13px] xl:text-[12px] border border-[var(--primary)]/35 bg-[var(--primary)]/12 text-(--primary) hover:bg-[var(--primary)]/20 cursor-pointer"
              onclick={() => mp.submitSearch(true)}
            >
              重试
            </button>
            {#each SEARCH_PROVIDERS.filter((p) => p.id !== mp.searchProvider) as alt (alt.id)}
              <button
                type="button"
                class="px-3 py-1 rounded-full text-[13px] xl:text-[12px] border {alt.inactiveClass} cursor-pointer"
                onclick={() => mp.switchSearchProvider(alt.id)}
              >
                换到 {alt.label}
              </button>
            {/each}
            <button
              type="button"
              class="px-3 py-1 rounded-full text-[13px] xl:text-[12px] border border-[var(--chat-divider-color)] bg-transparent text-[var(--chat-meta-color)] hover:text-[var(--deep-text)] cursor-pointer"
              onclick={() => mp.clearSearch()}
            >
              清空
            </button>
          </div>
        </div>
      {:else if mp.displayedBrowseTracks.length === 0}
        <div class="text-center py-6 px-3 rounded-xl border border-dashed border-[var(--chat-divider-color)] space-y-2">
          <p class="text-[14px] xl:text-[12px] font-medium text-[var(--deep-text)] m-0">
            {mp.submittedSearchQuery
              ? `【${mp.currentProviderOption.label}】已完成搜索，未返回与「${mp.submittedSearchQuery}」相关的歌曲`
              : "暂无可用曲目"}
          </p>
          <p class="text-[13px] xl:text-[12px] text-[var(--chat-meta-color)] m-0">
            可以尝试切换其他音源继续搜索：
          </p>
          {#if mp.submittedSearchQuery}
            <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
              {#each SEARCH_PROVIDERS.filter((p) => p.id !== mp.searchProvider) as alt (alt.id)}
                <button
                  type="button"
                  class="px-3 py-1 rounded-full text-[12px] font-medium border {alt.inactiveClass} cursor-pointer"
                  onclick={() => mp.switchSearchProvider(alt.id)}
                >
                  换用 {alt.label}
                </button>
              {/each}
              <button
                type="button"
                class="px-3 py-1 rounded-full text-[12px] border border-[var(--chat-divider-color)] bg-transparent text-[var(--chat-meta-color)] hover:text-(--primary) cursor-pointer"
                onclick={() => mp.clearSearch()}
              >
                清空搜索
              </button>
            </div>
          {/if}
        </div>
      {:else}
        <div class="space-y-0.5">
          {#each mp.displayedBrowseTracks as song (song.id)}
            <MusicTrackRow
              {song}
              subtitle={`${song.artist}${song.durationSec ? ` · ${formatClockSeconds(song.durationSec)}` : ""}`}
            />
          {/each}
        </div>
        {#if mp.searchError}
          <div class="text-center pt-2 text-[13px] xl:text-[12px] text-red-500">{mp.searchError}</div>
        {/if}
      {/if}
      {#if !mp.isSearching && mp.submittedSearchQuery && mp.hasMoreSearchResults}
        <div class="pt-2 flex justify-center">
          <button
            type="button"
            class="px-4 py-1.5 rounded-full text-[13px] xl:text-[12px] border border-[var(--chat-divider-color)] bg-transparent text-[var(--chat-meta-color)] hover:text-(--primary) hover:border-[var(--primary)]/40 disabled:opacity-50 transition-colors cursor-pointer"
            disabled={mp.isLoadingMore}
            onclick={() => void mp.loadMoreSearchResults()}
          >
            {mp.isLoadingMore ? "正在加载更多..." : "加载更多结果"}
          </button>
        </div>
      {/if}
    {/if}
  </div>

  <div class="border-t border-[var(--chat-divider-color)]"></div>

  <MusicQueueSection variant="search" />
</div>
