<script lang="ts">
import ChatTooltip from "../ChatTooltip.svelte";
import type { ChatMessageRecord } from "../chatTypes";
import { useChat } from "../stores/chatContext.svelte";

interface Props {
	locatingUid?: string;
	onJumpToMessage: (msgUid: string, smooth?: boolean) => void;
}

const { locatingUid = "", onJumpToMessage }: Props = $props();

const { room, session, engine } = useChat();

let activePinIndex = $state(0);

const pinnedMessages = $derived.by(() => {
	if (!room.pinnedUids || room.pinnedUids.length === 0) return [];
	return room.pinnedUids
		.map(
			(uid) =>
				room.messages.find((m) => m.msgUid === uid) ??
				room.pinnedDetails.find((m) => m.msgUid === uid),
		)
		.filter((m): m is ChatMessageRecord => Boolean(m));
});

const currentPinnedMsg = $derived.by(() => {
	if (pinnedMessages.length === 0) return null;
	const safeIndex = activePinIndex % pinnedMessages.length;
	return pinnedMessages[safeIndex] ?? pinnedMessages[0];
});
</script>

{#if currentPinnedMsg}
  {@const locatingPin = locatingUid === currentPinnedMsg.msgUid}
  <div class="chat-pinned-banner">
    <button
      type="button"
      class="flex items-center gap-1.5 md:gap-2 truncate flex-1 chat-pinned-btn text-left bg-transparent border-none p-0 text-[var(--skin-text)] cursor-pointer min-w-0"
      aria-busy={locatingPin}
      onclick={() => onJumpToMessage(currentPinnedMsg.msgUid, true)}
    >
      {#if locatingPin}
        <svg class="w-3.5 h-3.5 shrink-0 text-[var(--primary)] motion-safe:animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
          <circle class="opacity-25" cx="12" cy="12" r="10" />
          <path stroke-linecap="round" d="M12 2a10 10 0 0 1 10 10" />
        </svg>
      {:else}
        <svg class="w-3.5 h-3.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="12" y1="17" x2="12" y2="22" />
          <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
        </svg>
      {/if}
      <span class="font-semibold text-xs shrink-0">{currentPinnedMsg.name}:</span>
      <span class="truncate text-xs text-[var(--chat-meta-color)]">
        {currentPinnedMsg.content || (currentPinnedMsg.attachments?.length > 0 ? "[多媒体附件]" : "消息")}
      </span>
    </button>
    <div class="flex items-center gap-1 md:gap-1.5 shrink-0 ml-1.5 md:ml-2">
      {#if pinnedMessages.length > 1}
        <span class="text-[11px] md:text-xs text-[var(--chat-meta-color)] tabular-nums px-0.5 select-none">
          {(activePinIndex % pinnedMessages.length) + 1}/{pinnedMessages.length}
        </span>
        <ChatTooltip text="查看下一条置顶">
          <button
            type="button"
            class="chat-pinned-action-btn"
            aria-label="查看下一条置顶"
            onclick={() => (activePinIndex = (activePinIndex + 1) % pinnedMessages.length)}
          >
            <svg class="chat-pinned-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </ChatTooltip>
      {/if}
      {#if session.currentUser?.isAdmin}
        <ChatTooltip text="取消置顶">
          <button
            type="button"
            class="chat-pinned-action-btn is-close"
            aria-label="取消置顶"
            onclick={() => engine.pinMessage(currentPinnedMsg.msgUid, true)}
          >
            <svg class="chat-pinned-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </ChatTooltip>
      {/if}
    </div>
  </div>
{/if}
