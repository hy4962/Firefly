<script lang="ts">
import { useMusicPanel } from "./musicPanelState.svelte";

const mp = useMusicPanel();

function placeTrackContextMenu(node: HTMLDivElement) {
	const layer = document.getElementById("chat-modal-layer") ?? document.body;
	if (node.parentElement !== layer) {
		layer.appendChild(node);
	}
	const alignToViewport = () => {
		if (!mp.trackContextMenu || typeof window === "undefined") return;
		const rect = node.getBoundingClientRect();
		const menuW = rect.width || 192;
		const menuH = rect.height || 186;
		const pad = 10;
		const { rawX, rawY } = mp.trackContextMenu;
		const nextX =
			rawX + menuW + pad > window.innerWidth
				? Math.max(pad, rawX - menuW)
				: Math.max(pad, rawX);
		const nextY =
			rawY + menuH + pad > window.innerHeight
				? Math.max(pad, rawY - menuH)
				: Math.max(pad, rawY);
		if (nextX !== mp.trackContextMenu.x || nextY !== mp.trackContextMenu.y) {
			mp.trackContextMenu = { ...mp.trackContextMenu, x: nextX, y: nextY };
		}
	};
	alignToViewport();
	return {
		update() {
			alignToViewport();
		},
		destroy() {
			node.remove();
		},
	};
}

$effect(() => {
	if (!mp.trackContextMenu) {
		mp.trackContextMenuScrollTargets = null;
		return;
	}
	const onPointerDown = (e: PointerEvent) => {
		const target = e.target as HTMLElement | null;
		if (target?.closest("[data-track-context-menu]")) return;
		mp.closeTrackContextMenu();
	};
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Escape") mp.closeTrackContextMenu();
	};
	const onScroll = (e: Event) => {
		const target = e.target;
		if (mp.trackContextMenuScrollTargets && target) {
			if (!mp.trackContextMenuScrollTargets.has(target)) return;
		} else if (
			mp.lyricsContainer &&
			target instanceof Node &&
			(target === mp.lyricsContainer || mp.lyricsContainer.contains(target))
		) {
			return;
		}
		mp.closeTrackContextMenu();
	};
	window.addEventListener("pointerdown", onPointerDown, true);
	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("scroll", onScroll, true);
	return () => {
		window.removeEventListener("pointerdown", onPointerDown, true);
		window.removeEventListener("keydown", onKeyDown);
		window.removeEventListener("scroll", onScroll, true);
	};
});
</script>

{#if mp.trackContextMenu}
  {@const ctxTrack = mp.trackContextMenu.track}
  {@const ctxIsFav = mp.isTrackFavorited(ctxTrack)}
  {@const ctxIsQueued = mp.isTrackQueued(ctxTrack)}
  {@const ctxIsCurrent = mp.isTrackCurrent(ctxTrack)}
  {#key `${mp.trackContextMenu.rawX}-${mp.trackContextMenu.rawY}-${ctxTrack.id}`}
    <div
      use:placeTrackContextMenu
      data-track-context-menu
      role="menu"
      aria-label={`歌曲操作：${ctxTrack.title}`}
      class="pointer-events-auto fixed z-[1200] w-48 rounded-xl border border-[var(--skin-line)]/80 bg-[var(--skin-surface,#ffffff)]/95 backdrop-blur-md shadow-xl p-1.5 text-[13px] text-[var(--deep-text)] select-none"
      style="left: {mp.trackContextMenu.x}px; top: {mp.trackContextMenu.y}px;"
    >
      <div class="px-2.5 py-1.5 mb-1 border-b border-[var(--chat-divider-color)] min-w-0">
        <div class="font-bold text-xs truncate">{ctxTrack.title}</div>
        <div class="text-[11px] text-[var(--chat-meta-color)] truncate">{ctxTrack.artist || "未知歌手"}</div>
      </div>

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left border-none bg-transparent text-inherit hover:bg-(--primary)/12 hover:text-(--primary) cursor-pointer transition-colors"
        disabled={mp.sharingIds.includes(ctxTrack.id)}
        onclick={() => void mp.shareFromPanel(ctxTrack, true)}
      >
        <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        </svg>
        <span>{mp.sharingIds.includes(ctxTrack.id) ? "正在准备分享…" : "分享到聊天室"}</span>
      </button>

      {#if !ctxIsCurrent && !(ctxIsQueued && !mp.canToggleCatalogTrack(ctxTrack))}
        <button
          type="button"
          role="menuitem"
          class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left border-none bg-transparent text-inherit hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors"
          onclick={(e) => {
            const target = ctxTrack;
            mp.closeTrackContextMenu();
            mp.handleToggleQueueTrack(target, e.currentTarget);
          }}
        >
          {#if ctxIsQueued}
            <svg class="w-3.5 h-3.5 shrink-0 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>移出待播队列</span>
          {:else}
            <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>加入待播队列</span>
          {/if}
        </button>
      {/if}

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left border-none bg-transparent text-inherit hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors"
        onclick={() => {
          const target = ctxTrack;
          mp.closeTrackContextMenu();
          void mp.handleToggleFavoriteTrack(target);
        }}
      >
        <svg class="w-3.5 h-3.5 shrink-0 {ctxIsFav ? 'text-amber-400' : ''}" viewBox="0 0 24 24" fill={ctxIsFav ? "currentColor" : "none"} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polygon points="12 1.9 14.35 9.15 21.95 9.15 15.8 13.62 18.15 20.87 12 16.39 5.85 20.87 8.2 13.62 2.05 9.15 9.65 9.15" />
        </svg>
        <span>{ctxIsFav ? "取消收藏" : "收藏歌曲"}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left border-none bg-transparent text-inherit hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors"
        onclick={() => {
          const target = ctxTrack;
          mp.closeTrackContextMenu();
          void mp.copyTrackInfo(target);
        }}
      >
        <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
        <span>复制歌名与歌手</span>
      </button>
    </div>
  {/key}
{/if}
