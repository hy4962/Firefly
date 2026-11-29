<script lang="ts">
import type {
	ChatArticleShareData,
	ChatFcircleShareData,
	ChatFriendShareData,
	ChatMomentShareData,
} from "./chatShareProtocol";
import {
	fetchShareThumbsCached,
	getCachedShareThumbs,
	resolveShareThumbUrl,
} from "./chatShareThumbs";
import { sanitizeChatUrl } from "./services/format";

interface Props {
	data:
		| ChatArticleShareData
		| ChatMomentShareData
		| ChatFriendShareData
		| ChatFcircleShareData;
	isSelf?: boolean;
}

const { data, isSelf = false }: Props = $props();
const safeUrl = $derived(sanitizeChatUrl(data.url, true));

let coverFallbackOriginal = $state(false);
let coverFailed = $state(false);
let localThumbs = $state<Record<string, string>>(getCachedShareThumbs());

$effect(() => {
	const raw = rawMediaSrc;
	coverFallbackOriginal = false;
	coverFailed = false;
	if (!raw.startsWith("/")) return;
	if (Object.keys(localThumbs).length > 0) return;
	void fetchShareThumbsCached().then((map) => {
		if (Object.keys(map).length > 0) localThumbs = map;
	});
});

const title = $derived(
	data.kind === "article" || data.kind === "fcircle"
		? data.title || "未命名文章"
		: data.kind === "friend"
			? data.name || "友链分享"
			: data.date || "动态分享",
);

const excerpt = $derived(
	data.kind === "article"
		? data.description
		: data.kind === "fcircle"
			? data.excerpt
			: data.kind === "friend"
				? data.description
				: data.content,
);

const badgeLabel = $derived(
	data.kind === "article"
		? "文章分享"
		: data.kind === "fcircle"
			? "友链朋友圈"
			: data.kind === "friend"
				? "友链分享"
				: "动态分享",
);

const rawMediaSrc = $derived(
	data.kind === "friend"
		? data.avatar || ""
		: data.kind === "fcircle"
			? data.friendAvatar || ""
			: data.cover || "",
);

const thumbPreset = $derived(
	data.kind === "friend" || data.kind === "fcircle"
		? "card-avatar"
		: "card-cover",
);

const mediaSrc = $derived.by(() => {
	if (!rawMediaSrc) return "";
	if (coverFallbackOriginal) return rawMediaSrc;
	return resolveShareThumbUrl(rawMediaSrc, thumbPreset, localThumbs);
});

const hasCover = $derived(Boolean(mediaSrc && !coverFailed));

function handleMediaError() {
	if (!coverFallbackOriginal && mediaSrc && mediaSrc !== rawMediaSrc) {
		coverFallbackOriginal = true;
		return;
	}
	coverFailed = true;
}
</script>

<a
  href={safeUrl || undefined}
  target="_blank"
  rel="noopener noreferrer"
  class="chat-article-card block select-none overflow-hidden rounded-2xl border transition-all duration-200 min-w-[240px] max-w-[380px] w-full text-left {isSelf ? 'chat-article-card--self' : 'chat-article-card--peer'}"
  aria-label={`${badgeLabel}：${title}`}
>
  {#if data.kind === "friend"}
    <!-- 友链分享：左图右字紧凑横向排版 -->
    <div class="chat-article-body p-3 flex items-center gap-3 min-w-0">
      <div class="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[var(--btn-plain-bg-hover)] border border-[var(--skin-line)]/50 flex items-center justify-center">
        {#if hasCover}
          <img
            src={mediaSrc}
            alt={title}
            width="56"
            height="56"
            loading="lazy"
            decoding="async"
            class="w-full h-full object-cover block"
            onerror={handleMediaError}
          />
        {:else}
          <svg class="w-6 h-6 text-[var(--primary)]/70" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        {/if}
      </div>

      <div class="flex-1 min-w-0 flex flex-col justify-center gap-1">
        <strong class="chat-article-title text-sm font-bold leading-snug line-clamp-1 transition-colors">
          {title}
        </strong>
        {#if excerpt}
          <p class="chat-article-excerpt text-xs line-clamp-2 leading-relaxed m-0 break-words opacity-90">
            {excerpt}
          </p>
        {/if}
      </div>
    </div>

    <div class="px-3 py-2 border-t border-[var(--skin-line)]/40 flex items-center justify-between gap-2 min-w-0">
      <span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-bold leading-none tracking-wide shrink-0 bg-[var(--primary)]/15 text-[var(--primary)]">
        <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
        <span>{badgeLabel}</span>
      </span>

      {#if data.host}
        <span class="chat-article-host text-[11px] leading-none truncate font-medium opacity-75">
          {data.host}
        </span>
      {/if}
    </div>
  {:else if data.kind === "fcircle"}
    <!-- 友链朋友圈：博主头像/名称/日期 + 文章标题与摘要 -->
    <div class="chat-article-body p-3.5 pb-3 flex flex-col gap-2 min-w-0">
      <div class="flex items-center gap-2 min-w-0">
        <div class="w-6 h-6 rounded-lg overflow-hidden shrink-0 bg-[var(--btn-plain-bg-hover)] border border-[var(--skin-line)]/50 flex items-center justify-center">
          {#if hasCover}
            <img
              src={mediaSrc}
              alt={data.friendName}
              width="24"
              height="24"
              loading="lazy"
              decoding="async"
              class="w-full h-full object-cover block"
              onerror={handleMediaError}
            />
          {:else}
            <svg class="w-3.5 h-3.5 text-sky-500/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 11a9 9 0 0 1 9 9" />
              <path d="M4 4a16 16 0 0 1 16 16" />
              <circle cx="5" cy="19" r="1" />
            </svg>
          {/if}
        </div>
        <span class="text-xs font-semibold text-[var(--skin-text)] truncate opacity-90">
          {data.friendName}
        </span>
        {#if data.date}
          <span class="text-[10.5px] text-[var(--chat-meta-color)] opacity-75 shrink-0 ml-auto tabular-nums">
            {data.date}
          </span>
        {/if}
      </div>

      <strong class="chat-article-title text-sm md:text-[14.5px] font-bold leading-snug line-clamp-2 transition-colors">
        {title}
      </strong>

      {#if excerpt}
        <p class="chat-article-excerpt text-xs line-clamp-2 leading-relaxed m-0 break-words opacity-90">
          {excerpt}
        </p>
      {/if}
    </div>

    <div class="px-3.5 py-2.5 border-t border-[var(--skin-line)]/40 flex items-center justify-between gap-2 min-w-0">
      <span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-bold leading-none tracking-wide shrink-0 bg-sky-500/15 text-sky-600 dark:text-sky-400">
        <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 11a9 9 0 0 1 9 9" />
          <path d="M4 4a16 16 0 0 1 16 16" />
          <circle cx="5" cy="19" r="1" />
        </svg>
        <span>{badgeLabel}</span>
      </span>

      {#if data.host}
        <span class="chat-article-host text-[11px] leading-none truncate font-medium opacity-75">
          {data.host}
        </span>
      {/if}
    </div>
  {:else}
    {#if hasCover}
      <div class="chat-article-cover relative w-full aspect-2/1 overflow-hidden bg-[var(--btn-plain-bg-hover)] shrink-0">
        <img
          src={mediaSrc}
          alt=""
          loading="lazy"
          decoding="async"
          class="w-full h-full object-cover block"
          onerror={handleMediaError}
        />
        <div class="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent pointer-events-none opacity-60"></div>
      </div>
    {/if}

    <div class="chat-article-body p-3.5 pb-3 flex flex-col gap-1.5 min-w-0">
      <strong class="chat-article-title text-sm md:text-[14.5px] font-bold leading-snug line-clamp-2 transition-colors">
        {title}
      </strong>

      {#if excerpt}
        <p class="chat-article-excerpt text-xs line-clamp-3 leading-relaxed m-0 break-words opacity-90">
          {excerpt}
        </p>
      {/if}
    </div>

    <div class="px-3.5 py-2.5 border-t border-[var(--skin-line)]/40 flex items-center justify-between gap-2 min-w-0">
      <span
        class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10.5px] font-bold leading-none tracking-wide shrink-0 {data.kind === 'article'
          ? 'bg-[var(--primary)]/15 text-[var(--primary)]'
          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}"
      >
        {#if data.kind === "article"}
          <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
        {:else}
          <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
          </svg>
        {/if}
        <span>{badgeLabel}</span>
      </span>

      {#if data.host}
        <span class="chat-article-host text-[11px] leading-none truncate font-medium opacity-75">
          {data.host}
        </span>
      {/if}
    </div>
  {/if}
</a>

<style>
  .chat-article-card,
  .chat-article-card:hover,
  .chat-article-card:focus,
  .chat-article-card:visited,
  .chat-article-card:active {
    text-decoration: none !important;
  }

  /* 彻底消除任何继承的下划线 */
  .chat-article-card :global(*) {
    text-decoration: none !important;
  }

  .chat-article-card {
    background-color: var(--skin-surface, #ffffff) !important;
    border: 1px solid var(--skin-line, rgba(0, 0, 0, 0.12));
    box-shadow: 0 4px 16px -2px rgba(0, 0, 0, 0.06);
    color: var(--skin-text);
    /* 彻底杜绝卡片自身位移移动 */
    transform: none !important;
  }

  .chat-article-card:hover {
    border-color: var(--primary);
    box-shadow: 0 8px 24px -4px rgba(var(--primary-rgb, 100, 100, 100), 0.18);
    /* 确保悬停时不产生任何位移 */
    transform: none !important;
  }

  .chat-article-title {
    color: var(--skin-text);
  }

  .chat-article-card:hover .chat-article-title {
    color: var(--primary);
  }

  .chat-article-excerpt,
  .chat-article-host {
    color: var(--chat-meta-color);
  }

  :global(.dark) .chat-article-card {
    background-color: var(--skin-surface, #1e1e20) !important;
    border: 1px solid var(--skin-line, rgba(255, 255, 255, 0.12));
    box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.35);
  }

  :global(.dark) .chat-article-card:hover {
    box-shadow: 0 8px 28px -4px rgba(var(--primary-rgb, 100, 100, 100), 0.3);
  }
</style>
