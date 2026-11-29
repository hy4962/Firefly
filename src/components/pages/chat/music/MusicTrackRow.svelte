<script lang="ts">
import ChatAvatar from "../ChatAvatar.svelte";
import { positionChatFloating } from "../chatFloating";
import type { FavoriteUserItem } from "../chatTypes";
import type { ChatMusicTrack } from "../musicTypes";
import { formatClockSeconds } from "../services/format";
import { getTrackTitleArtistKey, resolveMusicThumbUrl } from "./musicHelpers";
import { useMusicPanel } from "./musicPanelState.svelte";

interface Props {
	song: ChatMusicTrack;
	subtitle: string;
	countBadge?: string;
	favoriters?: FavoriteUserItem[];
	favoriteCount?: number;
	durationSec?: number;
}

const {
	song,
	subtitle,
	countBadge,
	favoriters,
	favoriteCount,
	durationSec,
}: Props = $props();

const mp = useMusicPanel();
const { engine } = mp.chat;

const isCurrent = $derived(mp.isTrackCurrent(song));
const isQueued = $derived(mp.isTrackQueued(song));
const thumbCover = $derived(resolveMusicThumbUrl(song.cover));
const isFav = $derived(mp.isTrackFavorited(song));
const songLookupKey = $derived(
	song.id || getTrackTitleArtistKey(song.title, song.artist),
);
const isToggling = $derived(
	songLookupKey ? mp.favoriteTogglingTrackIds.has(songLookupKey) : false,
);
const hasSparkle = $derived(
	songLookupKey ? mp.favSparkleTrackIds.has(songLookupKey) : false,
);
</script>

<div
  class="chat-music-track-row flex items-center gap-3 md:gap-2.5 p-2.5 md:p-2 rounded-xl md:rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
  oncontextmenu={(event) => mp.handleTrackRowContextMenu(event, song)}
  onpointerdown={(event) => mp.handleTrackRowPointerDown(event, song)}
  onpointermove={(event) => mp.handleTrackRowPointerMove(event)}
  onpointerup={() => mp.cancelTrackLongPress()}
  onpointercancel={() => mp.cancelTrackLongPress()}
>
  <div class="chat-music-thumb w-10 h-10 md:w-8 md:h-8 rounded-lg md:rounded-md overflow-hidden shrink-0 relative bg-(--primary)/10 flex items-center justify-center">
    <span class="text-xs text-(--primary)/70 select-none" aria-hidden="true">♪</span>
    {#if thumbCover}
      {#key thumbCover}
        <img
          src={thumbCover}
          alt=""
          loading="lazy"
          decoding="async"
          class="absolute inset-0 w-full h-full object-cover"
          onerror={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      {/key}
    {/if}
    {#if isCurrent}
      <div class="absolute inset-0 bg-black/45 flex items-center justify-center" aria-hidden="true">
        <span class="chat-eq-bars chat-eq-bars--light">
          <span class="chat-eq-bar"></span>
          <span class="chat-eq-bar"></span>
          <span class="chat-eq-bar"></span>
        </span>
      </div>
    {/if}
  </div>

  <div class="min-w-0 flex-1">
    <div class="text-[13.5px] xl:text-[13px] font-bold truncate {isCurrent ? 'text-[var(--chat-accent-text)]' : 'text-[var(--deep-text)]'}">
      {song.title}
    </div>
    <div class="flex items-center gap-1 min-w-0 text-[12px] xl:text-[11px] text-[var(--chat-meta-color)] mt-0.5">
      <span class="truncate min-w-0">{subtitle}</span>
      {#if durationSec}
        <span class="shrink-0 whitespace-nowrap">· {formatClockSeconds(durationSec)}</span>
      {/if}
      {#if favoriters && favoriters.length > 0}
        {@const count = Math.max(favoriteCount ?? 0, favoriters.length)}
        {@const favoriteRowKey = `${songLookupKey}:${song.title}`}
        <span aria-hidden="true" class="shrink-0">·</span>
        <span class="chat-read-receipts-wrap shrink-0" data-favoriters-wrap>
          <button
            type="button"
            class="whitespace-nowrap bg-transparent border-none p-0 text-inherit hover:text-(--primary) cursor-pointer text-left"
            aria-label={`查看收藏《${song.title}》的成员`}
            aria-expanded={mp.openFavoritersKey === favoriteRowKey}
            onclick={() => {
              mp.openFavoritersKey =
                mp.openFavoritersKey === favoriteRowKey ? "" : favoriteRowKey;
            }}
          >{count === 1 ? (favoriters[0].userName || "成员") : `${count} 人收藏`}</button>
          {#if mp.openFavoritersKey === favoriteRowKey}
            <div
              data-chat-floating
              use:positionChatFloating={{
                placement: "top",
                onReferenceHidden: () => {
                  mp.openFavoritersKey = "";
                },
              }}
              class="chat-read-receipts-popover"
              role="group"
              aria-label="收藏成员"
            >
              <div class="text-[0.6875rem] font-semibold text-[var(--deep-text)] px-1 pb-1 mb-1 border-b border-[var(--chat-divider-color)] flex items-center justify-between gap-2">
                <span>收藏成员</span>
                <span class="text-[0.625rem] font-normal text-[var(--chat-meta-color)] tabular-nums">{count} 人</span>
              </div>
              <div class="chat-read-receipts-list custom-scrollbar space-y-0.5">
                {#each favoriters as person (person.userKey)}
                  <button
                    type="button"
                    class="chat-reaction-user-btn"
                    disabled={!person.userKey}
                    onclick={() => {
                      mp.openFavoritersKey = "";
                      engine.openUserProfile({
                        userKey: person.userKey,
                        name: person.userName || "成员",
                        avatar: person.userAvatar,
                      });
                    }}
                  >
                    <ChatAvatar src={person.userAvatar} name={person.userName || "成员"} size="xs" class="w-4! h-4! text-[8px]! shrink-0" />
                    <span class="truncate flex-1 text-left">{person.userName || "成员"}</span>
                    <svg class="w-3 h-3 shrink-0 opacity-45" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </span>
      {/if}
    </div>
  </div>

  <!-- 歌曲收藏按钮 -->
  <div class="relative inline-flex items-center justify-center shrink-0">
    <button
      type="button"
      aria-busy={isToggling}
      class="chat-queue-icon-btn {countBadge ? 'w-10! h-10! md:w-9! md:h-9!' : 'w-9! h-9! md:w-7! md:h-7!'} rounded-xl! md:rounded-lg! shrink-0 aspect-square border-none bg-transparent transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed {isFav ? 'text-amber-400 hover:text-amber-500' : 'text-[var(--chat-meta-color)] hover:text-amber-400'}"
      aria-label={isFav ? `取消收藏 ${song.title}` : `收藏 ${song.title}`}
      onclick={(e) => {
        e.stopPropagation();
        void mp.handleToggleFavoriteTrack(song);
      }}
    >
      <svg
        class="chat-favorite-star w-4 h-4 md:w-3.5 md:h-3.5 transition-transform duration-150 {hasSparkle ? 'is-sparkling' : ''} {isFav ? 'chat-fav-star-glow' : ''}"
        data-favorited={isFav}
        viewBox="0 0 24 24"
        fill={isFav ? "currentColor" : "none"}
        stroke="currentColor"
        stroke-width={isFav ? "1" : "1.8"}
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" />
      </svg>
    </button>
    {#if hasSparkle}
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

  {#if isCurrent}
    <span
      class="{countBadge ? 'w-10 h-10 md:w-9 md:h-9 flex-col gap-0.5' : 'w-9 h-9 md:w-7 md:h-7'} rounded-xl md:rounded-lg inline-flex items-center justify-center bg-(--primary)/12 text-[var(--chat-accent-text)] shrink-0 aspect-square"
      aria-label="播放中"
    >
      <span class="chat-eq-bars" aria-hidden="true">
        <span class="chat-eq-bar"></span>
        <span class="chat-eq-bar"></span>
        <span class="chat-eq-bar"></span>
      </span>
      {#if countBadge}
        <span class="text-[11px] leading-none font-semibold tabular-nums">{countBadge}</span>
      {/if}
    </span>
  {:else if isQueued && !mp.canToggleCatalogTrack(song)}
    <span
      class="{countBadge ? 'w-10 h-10 md:w-9 md:h-9 flex-col gap-0.5' : 'w-9 h-9 md:w-7 md:h-7'} rounded-xl md:rounded-lg inline-flex items-center justify-center text-[var(--chat-meta-color)] shrink-0 aspect-square"
      aria-label="已入列"
    >
      <svg class="w-4 h-4 md:w-3.5 md:h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12" />
      </svg>
      {#if countBadge}
        <span class="text-[11px] leading-none font-semibold tabular-nums">{countBadge}</span>
      {/if}
    </span>
  {:else if isQueued}
    <button
      type="button"
      class="chat-queue-icon-btn {countBadge ? 'w-10! h-10! md:w-9! md:h-9! flex-col gap-0.5' : 'w-9! h-9! md:w-7! md:h-7!'} rounded-xl! md:rounded-lg! shrink-0 aspect-square text-red-500/85 hover:text-red-500!"
      aria-label={`移除 ${song.title}`}
      onclick={(event) =>
        mp.handleToggleQueueTrack(
          song,
          event.currentTarget.parentElement ?? event.currentTarget,
        )}
    >
      <svg class="w-4 h-4 md:w-3.5 md:h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true">
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      {#if countBadge}
        <span class="text-[11px] leading-none font-semibold tabular-nums">{countBadge}</span>
      {/if}
    </button>
  {:else if mp.isEnqueuingTrack(song)}
    <button
      type="button"
      disabled
      class="chat-queue-icon-btn {countBadge ? 'w-10! h-10! md:w-9! md:h-9! flex-col gap-0.5' : 'w-9! h-9! md:w-7! md:h-7!'} rounded-xl! md:rounded-lg! shrink-0 aspect-square text-[var(--chat-accent-text)] bg-(--primary)/10 opacity-75 cursor-wait!"
      aria-label={`正在点歌 ${song.title}...`}
    >
      <svg class="w-4 h-4 md:w-3.5 md:h-3.5 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" opacity="0.25" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
      </svg>
      {#if countBadge}
        <span class="text-[11px] leading-none font-semibold tabular-nums">{countBadge}</span>
      {/if}
    </button>
  {:else}
    <button
      type="button"
      class="chat-queue-icon-btn {countBadge ? 'w-10! h-10! md:w-9! md:h-9! flex-col gap-0.5' : 'w-9! h-9! md:w-7! md:h-7!'} rounded-xl! md:rounded-lg! shrink-0 aspect-square text-[var(--chat-accent-text)] bg-(--primary)/10 hover:bg-(--primary)/20!"
      aria-label={`点歌 ${song.title}`}
      onclick={(event) =>
        mp.handleToggleQueueTrack(
          song,
          event.currentTarget.parentElement ?? event.currentTarget,
        )}
    >
      <svg class="w-4 h-4 md:w-3.5 md:h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true">
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      {#if countBadge}
        <span class="text-[11px] leading-none font-semibold tabular-nums">{countBadge}</span>
      {/if}
    </button>
  {/if}
</div>
