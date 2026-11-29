<script lang="ts">
import ChatAvatar from "../ChatAvatar.svelte";
import ChatModal from "../ChatModal.svelte";
import ChatStickerPicker from "../ChatStickerPicker.svelte";
import { QUICK_REACTION_PRESETS } from "../chatReactions";
import {
	closeChatActionSheet,
	fadeChatSheetBackdrop,
} from "../chatSheetMotion";
import type {
	ChatMentionCandidate,
	ChatMessageRecord,
	ChatUserDetailSeed,
} from "../chatTypes";
import {
	formatChatReplyPreview,
	getChatAttachmentKind,
} from "../stickerLoader";
import { useChat } from "../stores/chatContext.svelte";
import {
	formatCandidateMentionName,
	type MobileActionTarget,
} from "./windowHelpers";

interface Props {
	isDraggingFiles: boolean;
	onCenterWallpaperDrop: (e: DragEvent) => void;
	mobileActionTarget: MobileActionTarget | null;
	onCloseMobileActions: () => void;
	activeThreadRootUid: string;
	activeThreadInitialRoot: ChatMessageRecord | null;
	threadJumpUid: string;
	onCloseThread: () => void;
	sourceModalMessage: ChatMessageRecord | null;
	onCloseSourceModal: () => void;
	mergedMentionCandidates: ChatMentionCandidate[];
	userNameMap: Map<string, string>;
	userProfileMap: Map<string, ChatUserDetailSeed>;
	onStartReply: (msg: ChatMessageRecord) => void;
	onStartEdit: (msg: ChatMessageRecord) => void;
	onOpenThread: (msg: ChatMessageRecord) => void;
	onViewSource: (msg: ChatMessageRecord) => void;
	onJumpToMessage: (uid: string, smooth?: boolean) => void;
}

const {
	isDraggingFiles,
	onCenterWallpaperDrop,
	mobileActionTarget,
	onCloseMobileActions,
	activeThreadRootUid,
	activeThreadInitialRoot,
	threadJumpUid,
	onCloseThread,
	sourceModalMessage,
	onCloseSourceModal,
	mergedMentionCandidates,
	userNameMap,
	userProfileMap,
	onStartReply,
	onStartEdit,
	onOpenThread,
	onViewSource,
	onJumpToMessage,
}: Props = $props();

const { config, session, room, music, engine } = useChat();

let mobileActionDialog = $state<HTMLDialogElement | null>(null);
let pressedActionBackdrop: HTMLButtonElement | null = null;
let mobileShowMoreReactions = $state(false);

let ChatThreadModalComp = $state<
	typeof import("../ChatThreadModal.svelte").default | null
>(null);
let ChatMessageSourceModalComp = $state<
	typeof import("../ChatMessageSourceModal.svelte").default | null
>(null);

$effect(() => {
	if (activeThreadRootUid && !ChatThreadModalComp) {
		void import("../ChatThreadModal.svelte")
			.then((mod) => {
				ChatThreadModalComp = mod.default;
			})
			.catch((err) => {
				console.error("[chat] Failed to load ChatThreadModal:", err);
				onCloseThread();
				session.showNotice("话题串弹窗加载失败，请检查网络后重试", "error");
			});
	}
});

$effect(() => {
	if (sourceModalMessage && !ChatMessageSourceModalComp) {
		void import("../ChatMessageSourceModal.svelte")
			.then((mod) => {
				ChatMessageSourceModalComp = mod.default;
			})
			.catch((err) => {
				console.error("[chat] Failed to load ChatMessageSourceModal:", err);
				onCloseSourceModal();
				session.showNotice("消息源弹窗加载失败，请检查网络后重试", "error");
			});
	}
});

$effect(() => {
	if (!mobileActionTarget) {
		pressedActionBackdrop = null;
		mobileShowMoreReactions = false;
	}
});

function openMobileActionDialog(dialog: HTMLDialogElement) {
	dialog.showModal();
	return {
		destroy() {
			if (dialog.open) dialog.close();
		},
	};
}

function closeMobileActions() {
	pressedActionBackdrop = null;
	mobileShowMoreReactions = false;
	onCloseMobileActions();
}

function releaseMobileActions() {
	if (mobileActionDialog?.open) mobileActionDialog.close();
	closeMobileActions();
}
</script>

<!-- 视窗全屏拖拽放置提示层 -->
{#if isDraggingFiles}
  <div class="chat-drag-overlay" role="presentation">
    {#if import.meta.env.DEV}
      <div class="chat-drag-dual-wrap">
        <div class="chat-drag-box flex-1">
          <div class="w-11 h-11 rounded-2xl bg-[var(--skin-accent)]/15 text-[var(--skin-accent)] flex items-center justify-center mb-2 animate-bounce">
            <svg class="w-5.5 h-5.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>
          <span class="text-sm font-bold text-[var(--deep-text)]">添加为消息附件</span>
          <span class="text-xs text-[var(--chat-meta-color)] mt-1">拖放到聊天窗口其余区域</span>
        </div>
        <div
          class="chat-drag-box chat-drag-box--wallpaper flex-1"
          role="region"
          aria-label="设为中间聊天区壁纸预览"
          ondragover={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
          }}
          ondrop={(e) => onCenterWallpaperDrop(e)}
        >
          <div class="w-11 h-11 rounded-2xl bg-[var(--primary)]/18 text-[var(--primary)] flex items-center justify-center mb-2">
            <svg class="w-5.5 h-5.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
          </div>
          <span class="text-sm font-bold text-[var(--primary)]">设为聊天区壁纸预览</span>
          <span class="text-xs text-[var(--chat-meta-color)] mt-1">松开图片替换中间背景（本地开发）</span>
        </div>
      </div>
    {:else}
      <div class="chat-drag-box">
        <div class="w-12 h-12 rounded-2xl bg-[var(--skin-accent)]/15 text-[var(--skin-accent)] flex items-center justify-center mb-2 animate-bounce">
          <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>
        <span class="text-sm font-bold text-[var(--deep-text)]">拖拽文件到此处添加为附件</span>
        <span class="text-xs text-[var(--chat-meta-color)] mt-1">支持照片、音视频、文档或压缩包</span>
      </div>
    {/if}
  </div>
{/if}

<!-- 移动端：点击消息气泡弹出的底部大按钮操作抽屉 -->
{#if mobileActionTarget}
  {@const activeMsg = room.messages.find((m) => m.msgUid === mobileActionTarget?.message.msgUid) ?? mobileActionTarget.message}
  {@const activeIsPrivilegedRecall = Boolean(session.currentUser?.isAdmin && activeMsg.isRedacted)}
  {@const activeIsPinned = room.pinnedUids.includes(activeMsg.msgUid)}
  {@const previewText = formatChatReplyPreview(
    activeMsg.content,
    room.stickerMap,
    getChatAttachmentKind(activeMsg.attachments),
  )}
  <dialog
    bind:this={mobileActionDialog}
    use:openMobileActionDialog
    out:fadeChatSheetBackdrop
    class="chat-mobile-action-sheet-wrap"
    aria-label="消息操作菜单"
    oncancel={(e) => {
      e.preventDefault();
      closeMobileActions();
    }}
  >
    <button
      type="button"
      class="chat-mobile-action-sheet-backdrop"
      aria-label="关闭消息操作菜单"
      onpointerdown={(e) => (pressedActionBackdrop = e.currentTarget)}
      onpointercancel={() => (pressedActionBackdrop = null)}
      onclick={(e) => {
        if (e.detail === 0 || e.currentTarget === pressedActionBackdrop) {
          closeMobileActions();
        }
        pressedActionBackdrop = null;
      }}
    ></button>

    <div class="chat-mobile-action-sheet" out:closeChatActionSheet>
      <div class="w-9 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mb-2.5 shrink-0" aria-hidden="true"></div>

      <div class="flex items-center justify-between gap-2.5 px-1 pb-2.5 mb-2.5 border-b border-[var(--skin-line)]">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <ChatAvatar
            src={activeMsg.avatar}
            name={mobileActionTarget.senderDisplayName}
            size="sm"
          />
          <div class="min-w-0 flex-1">
            <div class="chat-sheet-primary text-xs font-bold text-[var(--skin-text)] truncate">
              {mobileActionTarget.senderDisplayName}
            </div>
            <div class="chat-sheet-meta text-xs text-[var(--chat-meta-color)] truncate mt-0.5">
              {previewText || "消息"}
            </div>
          </div>
        </div>
        <button
          type="button"
          class="chat-drawer-close-btn shrink-0"
          aria-label="关闭菜单"
          onclick={closeMobileActions}
        >
          <svg class="w-4.5 h-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {#if !activeIsPrivilegedRecall}
        <div class="flex items-center gap-1.5 mb-3 overflow-x-auto custom-scrollbar py-0.5">
          {#each QUICK_REACTION_PRESETS as em (em)}
            {@const isMyReaction = Boolean(session.currentUser?.userKey && activeMsg.reactions?.[em]?.includes(session.currentUser.userKey))}
            <button
              type="button"
              class="chat-mobile-sheet-emoji-btn shrink-0 {isMyReaction ? 'is-active' : ''}"
              aria-label={`回应表情 ${em}`}
              onclick={() => {
                const uid = activeMsg.msgUid;
                closeMobileActions();
                engine.toggleReaction(uid, em);
              }}
            >
              <span>{em}</span>
            </button>
          {/each}
          <button
            type="button"
            class="chat-mobile-sheet-emoji-btn chat-mobile-sheet-more-btn shrink-0 {mobileShowMoreReactions ? 'is-active' : ''}"
            aria-label="更多表情回应"
            onclick={() => {
              mobileShowMoreReactions = !mobileShowMoreReactions;
            }}
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>

        {#if mobileShowMoreReactions}
          <div class="mb-3 flex h-[min(260px,45dvh)] flex-col overflow-hidden rounded-xl border border-[var(--chat-divider-color)] bg-[var(--card-bg)]">
            <ChatStickerPicker
              variant="reaction"
              stickerPacks={room.stickerPacks}
              chatServerUrl={config.normalizedChatServer}
              onSelect={(em) => {
                const uid = activeMsg.msgUid;
                closeMobileActions();
                engine.toggleReaction(uid, em);
              }}
              onClose={() => {
                mobileShowMoreReactions = false;
              }}
            />
          </div>
        {/if}
      {/if}

      <div class="grid grid-cols-2 gap-2">
        {#if !activeIsPrivilegedRecall && activeMsg.kind === "user"}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const target = activeMsg;
              releaseMobileActions();
              onStartReply(target);
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="9 17 4 12 9 7" />
              <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
            </svg>
            <span>回复消息</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && session.currentUser?.isAdmin}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const uid = activeMsg.msgUid;
              const wasPinned = activeIsPinned;
              closeMobileActions();
              engine.pinMessage(uid, wasPinned);
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="12" y1="17" x2="12" y2="22" />
              <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
            </svg>
            <span>{activeIsPinned ? "取消置顶" : "置顶消息"}</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && activeMsg.content && activeMsg.content.trim()}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={async () => {
              const text = activeMsg.content;
              closeMobileActions();
              try {
                await navigator.clipboard.writeText(text);
                session.showNotice("已复制消息内容");
              } catch {
                session.showNotice("复制失败，请手动长按选择复制");
              }
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
            </svg>
            <span>复制文本</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && activeMsg.kind === "user"}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const target = activeMsg;
              releaseMobileActions();
              onOpenThread(target);
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 9h8" />
              <path d="M8 13h5" />
            </svg>
            <span>线程回复</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && mobileActionTarget.canEdit}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const m = activeMsg;
              releaseMobileActions();
              onStartEdit(m);
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            </svg>
            <span>编辑消息</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && mobileActionTarget.canRecall}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn is-warning"
            onclick={() => {
              const uid = activeMsg.msgUid;
              closeMobileActions();
              engine.recallMessage(uid);
            }}
          >
            <svg class="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
            </svg>
            <span>撤回消息</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && !mobileActionTarget.isSelf && activeMsg.name}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const name = activeMsg.name;
              const key = activeMsg.userKey;
              releaseMobileActions();
              engine.mentionUser(name, key);
            }}
          >
            <span class="w-4.5 h-4.5 inline-flex items-center justify-center font-bold text-[15px] text-[var(--skin-accent)] shrink-0">@</span>
            <span>提及 Ta</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && activeMsg.userKey}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const m = activeMsg;
              releaseMobileActions();
              engine.openUserProfile({
                userKey: m.userKey,
                name: m.name,
                avatar: m.avatar,
                url: m.url,
                site: m.site,
                siteUrl: m.siteUrl,
                badge: m.badge,
                badgeType: m.badgeType,
                customBadges: m.customBadges,
                isAdmin: m.isAdmin,
              });
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span>查看资料</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn"
            onclick={() => {
              const target = activeMsg;
              releaseMobileActions();
              onViewSource(target);
            }}
          >
            <svg class="w-4.5 h-4.5 text-[var(--skin-accent)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="16 18 22 12 16 6" />
              <polyline points="8 6 2 12 8 18" />
            </svg>
            <span>查看源码</span>
          </button>
        {/if}

        {#if !activeIsPrivilegedRecall && mobileActionTarget.canDelete}
          <button
            type="button"
            class="chat-mobile-sheet-action-btn is-danger"
            onclick={() => {
              const uid = activeMsg.msgUid;
              closeMobileActions();
              engine.deleteMessage(uid);
            }}
          >
            <svg class="w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
            <span>删除消息</span>
          </button>
        {/if}
      </div>
    </div>
  </dialog>
{/if}

{#if (activeThreadRootUid && !ChatThreadModalComp) || (sourceModalMessage && !ChatMessageSourceModalComp)}
  <ChatModal
    open={true}
    title={sourceModalMessage && !ChatMessageSourceModalComp ? "查看消息源码" : "线程回复"}
    mobile="full"
    onClose={() => {
      if (sourceModalMessage && !ChatMessageSourceModalComp) {
        onCloseSourceModal();
      } else {
        onCloseThread();
      }
    }}
  >
    <div class="flex items-center justify-center gap-2 py-10 text-sm text-[var(--chat-meta-color)]" role="status">
      <svg class="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" opacity="0.25"/><path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <span>正在加载...</span>
    </div>
  </ChatModal>
{/if}

{#if ChatThreadModalComp}
  <ChatThreadModalComp
    open={Boolean(activeThreadRootUid)}
    roomId={room.currentRoom}
    rootUid={activeThreadRootUid}
    initialRootMessage={activeThreadInitialRoot}
    targetMessageUid={threadJumpUid}
    onJumpToMessage={(uid) => {
      onCloseThread();
      onJumpToMessage(uid, true);
    }}
    roomMessages={room.messages}
    currentUser={session.currentUser}
    mentionCandidates={mergedMentionCandidates}
    formatMentionLabel={formatCandidateMentionName}
    isInterconnectRoom={room.currentRoom === "interconnect"}
    chatServerUrl={config.normalizedChatServer}
    interconnectSites={engine.effectiveInterconnectSites}
    stickerMap={room.stickerMap}
    userNameMap={userNameMap}
    userProfileMap={userProfileMap}
    readReceipts={room.readReceipts}
    clockOffsetMs={music.clockOffsetMs}
    onClose={onCloseThread}
    onSendMessage={(c, a, m, r, t) => engine.sendMessage(c, a, m, r, t)}
    onEditMessage={(uid, c, m) => engine.editMessage(uid, c, m)}
    onRecallMessage={(uid) => engine.recallMessage(uid)}
    onDeleteMessage={(uid) => engine.deleteMessage(uid)}
    onReaction={(uid, k) => engine.toggleReaction(uid, k)}
    onVotePoll={(p, a) => engine.votePoll(p, a)}
    onEndPoll={(p) => engine.endPoll(p)}
    onOpenUserProfile={(seed) => engine.openUserProfile(seed)}
    onViewSource={onViewSource}
    onRequireAuth={() => session.openAuthModal()}
  />
{/if}

{#if ChatMessageSourceModalComp}
  <ChatMessageSourceModalComp
    open={Boolean(sourceModalMessage)}
    message={sourceModalMessage}
    roomId={room.currentRoom}
    isInterconnectRoom={room.currentRoom === "interconnect"}
    chatServerUrl={config.normalizedChatServer}
    onClose={onCloseSourceModal}
    onNotify={(msg, tone) => session.showNotice(msg, tone)}
  />
{/if}
