<script lang="ts">
import { onMount, tick } from "svelte";
import ChatAvatar from "../ChatAvatar.svelte";
import ChatMarkdownContent from "../ChatMarkdownContent.svelte";
import ChatShareModal, { preloadChatShareData } from "../ChatShareModal.svelte";
import ChatStickerPicker from "../ChatStickerPicker.svelte";
import ChatTooltip from "../ChatTooltip.svelte";
import {
	saveDevPanelWallpaperPreview,
	trackBgImgAspectRatio,
} from "../chatAppearance";
import { positionChatFloating } from "../chatFloating";
import {
	type ChatImageQuality,
	formatChatFileSize,
	loadChatImageQuality,
	prepareChatImageForSend,
	saveChatImageQuality,
} from "../chatImageCompress";
import {
	type ChatDraft,
	deleteChatMentionBeforeCaret,
	getChatMentionQuery,
	insertChatMention,
	readChatComposer,
	trimChatDraft,
	writeChatComposer,
} from "../chatMentions";
import type {
	ChatMentionCandidate,
	ChatMentionEntity,
	ChatMessageRecord,
	ImageAttachment,
} from "../chatTypes";
import {
	ensureLottieLibrary,
	preloadLottieData,
} from "../LottieSticker.svelte";
import {
	isExternalMatrixIdentity,
	resolveExternalOrigin,
	stripSiteSuffix,
} from "../services/identity";
import { uploadChatImage, uploadChatMedia } from "../services/upload";
import {
	formatChatReplyPreview,
	getChatAttachmentKind,
	LOTTIE_SPRITE_URL,
} from "../stickerLoader";
import { useChat } from "../stores/chatContext.svelte";
import { formatCandidateMentionName, formatOfflineTime } from "./windowHelpers";

interface Props {
	mergedMentionCandidates: ChatMentionCandidate[];
	localSiteName: string;
	replyingTo: ChatMessageRecord | null;
	editingMessage: ChatMessageRecord | null;
	onClearReply: () => void;
	onClearEdit: () => void;
	onDidSend: () => void;
	onResetOuterDrag: () => void;
}

const {
	mergedMentionCandidates,
	localSiteName,
	replyingTo,
	editingMessage,
	onClearReply,
	onClearEdit,
	onDidSend,
	onResetOuterDrag,
}: Props = $props();

const { config, theme, session, room, engine } = useChat();

let inputEl: HTMLDivElement | null = $state(null);
let mediaFileInputEl: HTMLInputElement | null = $state(null);
let dockEl: HTMLDivElement | null = $state(null);
let shareTriggerEl = $state<HTMLButtonElement | null>(null);

let inputText = $state("");
let inputMentionEntities = $state<ChatMentionEntity[]>([]);
let pendingImages = $state<ImageAttachment[]>([]);
let isUploadingImage = $state(false);
let isUploadingMedia = $state(false);
let isSendingAttachments = $state(false);
let isPreviewingMarkdown = $state(false);
let uploadError = $state("");
let uploadNote = $state("");
let imageQuality = $state<ChatImageQuality>("compressed");
let inputDragActive = $state(false);
let activePopover = $state<"none" | "emoji" | "share">("none");
let composerPickerMounted = $state(false);
let sharePopoverMounted = $state(false);
let mentionMenuOpen = $state(false);
let mentionQuery = $state("");
let mentionActiveIndex = $state(-1);

let typingTimer: ReturnType<typeof setTimeout> | null = null;
let lastTypingSentAt = 0;
let inputDragCounter = 0;
let mentionSavedRange: Range | null = null;
let lastMentionSeq = 0;
let lastDraftRoomId = "";
let pendingImageSources = new Map<
	string,
	{ file: File; prefer: "waline" | "chat" }
>();

const hasPendingImage = $derived(
	pendingImages.some((att) => att.type === "image"),
);

const inputBgUrl = $derived(
	theme.panelBgReady ? theme.effectivePanelBgUrls.input : "",
);

const filteredMentionCandidates = $derived.by<ChatMentionCandidate[]>(() => {
	const q = mentionQuery.trim().toLowerCase();
	if (!q) return mergedMentionCandidates;
	return mergedMentionCandidates.filter((c) => {
		if (c.userKey === "room") {
			return (
				"room".includes(q) ||
				"all".includes(q) ||
				"全体成员".includes(q) ||
				"所有人".includes(q)
			);
		}
		return (
			formatCandidateMentionName(c).toLowerCase().includes(q) ||
			c.userKey.toLowerCase().includes(q)
		);
	});
});

const repeatedMentionLabels = $derived.by(() => {
	const seen = new Set<string>();
	const repeated = new Set<string>();
	for (const candidate of filteredMentionCandidates) {
		const label = formatCandidateMentionName(candidate);
		if (seen.has(label)) repeated.add(label);
		seen.add(label);
	}
	return repeated;
});

const displayTypingUsers = $derived.by<string[]>(() => {
	const myName = session.currentUser?.name?.trim();
	return (room.typingUsers || []).filter(
		(name) => name && name.trim() !== myName,
	);
});

const typingDisplayText = $derived.by<string>(() => {
	const count = displayTypingUsers.length;
	if (count === 0) return "";
	if (count === 1) return `${displayTypingUsers[0]} 正在输入...`;
	if (count === 2) {
		return `${displayTypingUsers[0]}、${displayTypingUsers[1]} 正在输入...`;
	}
	return `${count} 人正在输入...`;
});

function getDraftStorageKey(rId: string): string {
	return `chat_input_draft:${rId || "chat"}`;
}

function saveRoomDraft(rId: string, draft: ChatDraft): void {
	if (typeof window === "undefined" || !rId || editingMessage) return;
	const key = getDraftStorageKey(rId);
	if (!draft.content.trim()) {
		try {
			localStorage.removeItem(key);
		} catch {}
	} else {
		try {
			localStorage.setItem(key, JSON.stringify({ version: 2, ...draft }));
		} catch {}
	}
}

function loadRoomDraft(rId: string): void {
	if (typeof window === "undefined" || !rId) return;
	try {
		const saved = localStorage.getItem(getDraftStorageKey(rId));
		if (saved?.trim()) {
			let draft: ChatDraft = { content: saved, mentionEntities: [] };
			try {
				const parsed = JSON.parse(saved);
				if (
					parsed?.version === 2 &&
					typeof parsed.content === "string" &&
					Array.isArray(parsed.mentionEntities)
				) {
					draft = parsed;
				}
			} catch {}
			setInputDraft(draft, false);
		} else if (inputEl && !editingMessage) {
			clearInput();
		}
	} catch {}
}

function clearRoomDraft(rId: string): void {
	if (typeof window === "undefined" || !rId) return;
	try {
		localStorage.removeItem(getDraftStorageKey(rId));
	} catch {}
}

export function focusInput(toEnd = true): void {
	if (!inputEl) return;
	inputEl.focus();
	if (toEnd) {
		const sel = window.getSelection();
		if (sel) {
			const range = document.createRange();
			range.selectNodeContents(inputEl);
			range.collapse(false);
			sel.removeAllRanges();
			sel.addRange(range);
		}
	}
}

function placeCaretAfter(node: Node): void {
	const sel = window.getSelection();
	if (!sel) return;
	const range = document.createRange();
	range.setStartAfter(node);
	range.collapse(true);
	sel.removeAllRanges();
	sel.addRange(range);
}

function triggerTyping(): void {
	const now = Date.now();
	if (now - lastTypingSentAt > 2500) {
		lastTypingSentAt = now;
		engine.sendTyping(true);
	}
	if (typingTimer) clearTimeout(typingTimer);
	typingTimer = setTimeout(() => {
		engine.sendTyping(false);
		lastTypingSentAt = 0;
	}, 4500);
}

function syncMentionTrigger(): void {
	const match = getChatMentionQuery(inputEl);
	mentionSavedRange = match?.range ?? null;
	mentionMenuOpen = Boolean(match && mergedMentionCandidates.length);
	mentionQuery = match?.query ?? "";
	mentionActiveIndex = -1;
	if (mentionMenuOpen) activePopover = "none";
}

function syncInputState(): void {
	if (!inputEl) return;
	const draft = readChatComposer(inputEl);
	inputText = draft.content;
	inputMentionEntities = draft.mentionEntities;
	const hasPills = inputEl.querySelector(".chat-mention-pill") !== null;
	const isEffectivelyEmpty = !inputText.trim() && !hasPills;
	if (isEffectivelyEmpty) {
		inputEl.dataset.empty = "true";
		if (
			inputEl.innerHTML === "<br>" ||
			inputEl.innerHTML === "<div><br></div>" ||
			inputEl.innerHTML === "<p><br></p>"
		) {
			inputEl.innerHTML = "";
		}
		if (typingTimer) clearTimeout(typingTimer);
		engine.sendTyping(false);
		lastTypingSentAt = 0;
	} else {
		delete inputEl.dataset.empty;
		triggerTyping();
	}
	saveRoomDraft(room.currentRoom, draft);
	syncMentionTrigger();
}

function insertAtCursor(snippet: string): void {
	if (!inputEl) {
		inputText += snippet;
		return;
	}
	focusInput(false);
	const sel = window.getSelection();
	if (sel && sel.rangeCount > 0 && inputEl.contains(sel.anchorNode)) {
		const range = sel.getRangeAt(0);
		range.deleteContents();
		const node = document.createTextNode(snippet);
		range.insertNode(node);
		placeCaretAfter(node);
	} else {
		const node = document.createTextNode(snippet);
		inputEl.appendChild(node);
		placeCaretAfter(node);
	}
	syncInputState();
}

function insertNewlineAtCursor(): void {
	if (!inputEl) return;
	focusInput(false);
	if (document.execCommand("insertLineBreak")) {
		syncInputState();
		return;
	}
	const sel = window.getSelection();
	if (!sel || sel.rangeCount === 0 || !inputEl.contains(sel.anchorNode)) return;
	const range = sel.getRangeAt(0);
	range.deleteContents();
	const br = document.createElement("br");
	range.insertNode(br);
	let next = br.nextSibling;
	while (next && next.nodeType === Node.TEXT_NODE && next.nodeValue === "") {
		next = next.nextSibling;
	}
	if (!next) {
		const dummy = document.createElement("br");
		br.after(dummy);
	}
	const rangeAfter = document.createRange();
	rangeAfter.setStartAfter(br);
	rangeAfter.collapse(true);
	sel.removeAllRanges();
	sel.addRange(rangeAfter);
	syncInputState();
}

function selectMentionCandidate(candidate: ChatMentionCandidate): void {
	if (!inputEl || !mentionSavedRange) return;
	insertChatMention(
		inputEl,
		formatCandidateMentionName(candidate),
		candidate.userKey,
		mentionSavedRange,
	);
	syncInputState();
}

export function setInputDraft(draft: ChatDraft, shouldFocus = true): void {
	if (!inputEl) return;
	writeChatComposer(inputEl, draft);
	syncInputState();
	if (shouldFocus) focusInput(true);
}

export function clearInput(): void {
	inputText = "";
	inputMentionEntities = [];
	if (inputEl) {
		inputEl.replaceChildren();
		inputEl.dataset.empty = "true";
	}
	mentionSavedRange = null;
	mentionMenuOpen = false;
	mentionQuery = "";
}

export function closePopovers(): void {
	activePopover = "none";
	mentionMenuOpen = false;
}

export function containsTarget(target: Node | null): boolean {
	return Boolean(target && dockEl?.contains(target));
}

function onSelectEmojiOrSticker(
	code: string,
	url?: string,
	lottieName?: string,
) {
	insertAtCursor(code);
	activePopover = "none";
	if (url && typeof window !== "undefined") {
		const preloadImg = new Image();
		preloadImg.src = url;
	}
	if (lottieName) {
		void preloadLottieData(lottieName, config.normalizedChatServer).catch(
			() => {},
		);
	}
}

function toggleImageQuality() {
	if (isSendingAttachments) return;
	imageQuality = imageQuality === "compressed" ? "original" : "compressed";
	saveChatImageQuality(imageQuality);
	uploadError = "";
	uploadNote = describePendingImages();
}

function describePendingImages(): string {
	const images = pendingImages.filter((att) => att.type === "image");
	if (images.length === 0) return "";
	let original = 0;
	let output = 0;
	for (const att of images) {
		original += pendingImageSources.get(att.url)?.file.size ?? att.size ?? 0;
		output += att.size ?? 0;
	}
	if (imageQuality === "original") {
		return `原图 ${images.length} 张 · ${formatChatFileSize(original)}`;
	}
	if (original <= output) {
		return `图片 ${images.length} 张 · ${formatChatFileSize(output)}`;
	}
	return `图片 ${images.length} 张 · ${formatChatFileSize(original)} → ${formatChatFileSize(output)}`;
}

async function uploadImageAttachment(
	file: File,
	prefer: "waline" | "chat",
	quality: ChatImageQuality = imageQuality,
): Promise<{
	attachment: ImageAttachment;
	originalSize: number;
	outputSize: number;
}> {
	const prepared = await prepareChatImageForSend(file, quality);
	const chatBase = (
		config.normalizedChatServer || "https://tea.0dm.cn"
	).trim();
	const useWaline =
		prefer === "waline" &&
		Boolean(config.walineServerUrl) &&
		prepared.file.size <= 5 * 1024 * 1024;

	if (useWaline) {
		const { url } = await uploadChatImage(
			prepared.file,
			config.walineServerUrl,
		);
		return {
			attachment: {
				type: "image",
				url,
				name: prepared.file.name,
				size: prepared.size,
				width: prepared.width,
				height: prepared.height,
			},
			originalSize: prepared.originalSize,
			outputSize: prepared.size,
		};
	}

	if (!chatBase) {
		throw new Error("未配置图片上传服务");
	}
	const res = await uploadChatMedia(
		prepared.file,
		chatBase,
		session.walineToken,
	);
	return {
		attachment: {
			type: "image",
			url: res.url,
			name: res.name || prepared.file.name,
			size: res.size || prepared.size,
			width: prepared.width,
			height: prepared.height,
		},
		originalSize: prepared.originalSize,
		outputSize: res.size || prepared.size,
	};
}

async function uploadPendingOriginals(): Promise<ImageAttachment[]> {
	const uploaded: ImageAttachment[] = [];
	for (const att of pendingImages) {
		const source =
			att.type === "image" ? pendingImageSources.get(att.url) : null;
		if (!source) {
			uploaded.push(att);
			continue;
		}
		const result = await uploadImageAttachment(
			source.file,
			source.prefer,
			"original",
		);
		uploaded.push({
			...result.attachment,
			width: result.attachment.width ?? att.width,
			height: result.attachment.height ?? att.height,
		});
	}
	return uploaded;
}

export async function processImageFiles(
	files: FileList | File[],
): Promise<void> {
	if (!session.currentUser) {
		session.openAuthModal();
		return;
	}
	if (!config.enableImageUpload || !config.walineServerUrl) {
		uploadError = "当前未启用图片上传服务";
		return;
	}
	const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
	if (list.length === 0) return;

	const MAX_FILE_SIZE = 100 * 1024 * 1024;
	const oversized = list.find((f) => f.size > MAX_FILE_SIZE);
	if (oversized) {
		uploadError = `图片“${oversized.name}”超过 100MB 上传限制`;
		return;
	}

	const remaining = Math.max(0, 3 - pendingImages.length);
	if (remaining === 0) {
		uploadError = "单条消息最多附带 3 张图片";
		return;
	}

	uploadError = "";
	uploadNote = "";
	isUploadingImage = true;
	try {
		for (const file of list.slice(0, remaining)) {
			const result = await uploadImageAttachment(file, "waline");
			pendingImages = [...pendingImages, result.attachment];
			pendingImageSources.set(result.attachment.url, {
				file,
				prefer: "waline",
			});
			uploadNote = describePendingImages();
		}
	} catch (err) {
		uploadError = err instanceof Error ? err.message : "图片上传失败";
	} finally {
		isUploadingImage = false;
	}
}

export async function processMediaFiles(
	files: FileList | File[],
): Promise<void> {
	if (!session.currentUser) {
		session.openAuthModal();
		return;
	}
	const list = Array.from(files);
	if (list.length === 0) return;

	const MAX_FILE_SIZE = 100 * 1024 * 1024;
	const oversized = list.find((f) => f.size > MAX_FILE_SIZE);
	if (oversized) {
		uploadError = `文件“${oversized.name}”超过 100MB 上传限制`;
		if (mediaFileInputEl) {
			mediaFileInputEl.value = "";
		}
		return;
	}

	const remaining = Math.max(0, 3 - pendingImages.length);
	if (remaining === 0) {
		uploadError = "单条消息最多附带 3 个附件";
		return;
	}

	uploadError = "";
	uploadNote = "";
	isUploadingMedia = true;
	const chatBase =
		config.normalizedChatServer || "https://tea.0dm.cn";
	try {
		for (const file of list.slice(0, remaining)) {
			const isImage = file.type.startsWith("image/");
			const prepared = isImage
				? await prepareChatImageForSend(file, imageQuality)
				: null;
			const res = await uploadChatMedia(
				prepared?.file ?? file,
				chatBase,
				session.walineToken,
			);
			const attachment: ImageAttachment = {
				type: res.type,
				url: res.url,
				name: prepared?.file.name || res.name,
				size: res.size || prepared?.size,
				width: prepared?.width,
				height: prepared?.height,
			};
			pendingImages = [...pendingImages, attachment];
			if (isImage) {
				pendingImageSources.set(attachment.url, { file, prefer: "chat" });
				uploadNote = describePendingImages();
			}
		}
	} catch (err) {
		uploadError = err instanceof Error ? err.message : "附件上传失败";
	} finally {
		isUploadingMedia = false;
		if (mediaFileInputEl) {
			mediaFileInputEl.value = "";
		}
	}
}

function removePendingImage(index: number) {
	const removed = pendingImages[index];
	if (removed) {
		pendingImageSources.delete(removed.url);
	}
	pendingImages = pendingImages.filter((_, i) => i !== index);
	uploadNote = describePendingImages();
}

async function handleSend() {
	if (isSendingAttachments) return;
	const { content: trimmed, mentionEntities } = trimChatDraft({
		content: inputText,
		mentionEntities: inputMentionEntities,
	});
	if (!trimmed && pendingImages.length === 0) return;
	if (!session.currentUser) {
		session.openAuthModal();
		return;
	}

	if (typingTimer) clearTimeout(typingTimer);
	engine.sendTyping(false);
	lastTypingSentAt = 0;

	if (editingMessage) {
		engine.editMessage(editingMessage.msgUid, trimmed, mentionEntities);
		onClearEdit();
		clearInput();
		loadRoomDraft(room.currentRoom);
		pendingImages = [];
		pendingImageSources = new Map();
		uploadNote = "";
		onClearReply();
		return;
	}

	let attachments = pendingImages;
	if (
		imageQuality === "original" &&
		pendingImages.some(
			(att) => att.type === "image" && pendingImageSources.has(att.url),
		)
	) {
		isSendingAttachments = true;
		uploadError = "";
		uploadNote = "正在上传原图…";
		try {
			attachments = await uploadPendingOriginals();
		} catch (err) {
			uploadError = err instanceof Error ? err.message : "原图上传失败";
			uploadNote = describePendingImages();
			return;
		} finally {
			isSendingAttachments = false;
		}
	}

	const replyToUid = replyingTo?.msgUid || "";
	engine.sendMessage(
		trimmed,
		attachments,
		mentionEntities,
		replyToUid || undefined,
	);
	onDidSend();
	clearInput();
	clearRoomDraft(room.currentRoom);
	pendingImages = [];
	pendingImageSources = new Map();
	isPreviewingMarkdown = false;
	onClearReply();
	uploadError = "";
	uploadNote = "";
	imageQuality = "compressed";
	saveChatImageQuality(imageQuality);
	activePopover = "none";
}

function handleShareBlogContent(payload: string) {
	if (!session.currentUser) {
		session.openAuthModal();
		return;
	}
	const replyToUid = replyingTo?.msgUid || "";
	engine.sendMessage(payload, [], [], replyToUid || undefined);
	onDidSend();
	onClearReply();
}

function toggleMarkdownPreview() {
	isPreviewingMarkdown = !isPreviewingMarkdown;
	if (!isPreviewingMarkdown) {
		void tick().then(() => {
			focusInput(false);
		});
	}
}

function handleKeydown(e: KeyboardEvent) {
	if (e.isComposing) return;

	if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P")) {
		e.preventDefault();
		toggleMarkdownPreview();
		return;
	}

	if (mentionMenuOpen && filteredMentionCandidates.length > 0) {
		const count = filteredMentionCandidates.length;
		if (e.key === "ArrowUp") {
			e.preventDefault();
			mentionActiveIndex = (mentionActiveIndex + 1) % count;
			return;
		}
		if (e.key === "ArrowDown") {
			e.preventDefault();
			mentionActiveIndex =
				mentionActiveIndex < 0 ? 0 : (mentionActiveIndex - 1 + count) % count;
			return;
		}
		const picked = filteredMentionCandidates[mentionActiveIndex];
		if (picked && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
			e.preventDefault();
			selectMentionCandidate(picked);
			return;
		}
		if (e.key === "Escape") {
			e.preventDefault();
			mentionMenuOpen = false;
			return;
		}
	}

	if (e.key === "Backspace" && deleteChatMentionBeforeCaret(inputEl)) {
		e.preventDefault();
		syncInputState();
		return;
	}

	if (e.key === "Escape") {
		if (isPreviewingMarkdown) {
			e.preventDefault();
			isPreviewingMarkdown = false;
			return;
		}
		if (editingMessage) {
			e.preventDefault();
			onClearEdit();
			clearInput();
			loadRoomDraft(room.currentRoom);
			return;
		}
		if (replyingTo) {
			e.preventDefault();
			onClearReply();
			return;
		}
	}

	if (e.key === "Enter" && !e.shiftKey) {
		e.preventDefault();
		void handleSend();
		return;
	}

	if (e.key === "Enter" && e.shiftKey) {
		e.preventDefault();
		insertNewlineAtCursor();
	}
}

function handlePaste(e: ClipboardEvent) {
	const items = e.clipboardData?.files;
	if (items && items.length > 0) {
		const files = Array.from(items);
		const imageFiles = files.filter((f) => f.type.startsWith("image/"));
		const otherFiles = files.filter((f) => !f.type.startsWith("image/"));
		if (imageFiles.length > 0) {
			e.preventDefault();
			void processImageFiles(imageFiles);
			return;
		}
		if (otherFiles.length > 0) {
			e.preventDefault();
			void processMediaFiles(otherFiles);
			return;
		}
	}
	if (e.clipboardData) {
		e.preventDefault();
		const text = e.clipboardData.getData("text/plain");
		if (text) {
			insertAtCursor(text);
		}
	}
}

function handleInputBgDragEnter(e: DragEvent) {
	if (!import.meta.env.DEV) return;
	if (!e.dataTransfer?.types?.includes("Files")) return;
	e.preventDefault();
	e.stopPropagation();
	inputDragCounter += 1;
	inputDragActive = true;
	onResetOuterDrag();
}

function handleInputBgDragOver(e: DragEvent) {
	if (!import.meta.env.DEV) return;
	if (!e.dataTransfer?.types?.includes("Files")) return;
	e.preventDefault();
	e.stopPropagation();
	if (e.dataTransfer) {
		e.dataTransfer.dropEffect = "copy";
	}
	inputDragActive = true;
	onResetOuterDrag();
}

function handleInputBgDragLeave(e: DragEvent) {
	if (!import.meta.env.DEV) return;
	e.preventDefault();
	e.stopPropagation();
	inputDragCounter = Math.max(0, inputDragCounter - 1);
	if (inputDragCounter === 0) {
		inputDragActive = false;
	}
}

async function handleInputBgDrop(e: DragEvent) {
	if (!import.meta.env.DEV) return;
	e.preventDefault();
	e.stopPropagation();
	inputDragCounter = 0;
	inputDragActive = false;
	onResetOuterDrag();
	const files = Array.from(e.dataTransfer?.files || []);
	const imageFile = files.find((f) => f.type.startsWith("image/"));
	if (!imageFile) {
		session.showNotice("请拖入图片文件以预览输入框壁纸");
		return;
	}
	await saveDevPanelWallpaperPreview("input", imageFile);
	session.showNotice(`已更新输入框壁纸预览：${imageFile.name}`);
}

$effect(() => {
	const ev = session.mentionEvent;
	if (ev && ev.seq !== lastMentionSeq) {
		lastMentionSeq = ev.seq;
		const userKey = ev.userKey;
		if (!inputEl || !userKey) return;
		const candidate = mergedMentionCandidates.find(
			(member) => member.userKey === userKey,
		);
		const label = formatCandidateMentionName(
			candidate ?? { name: ev.name, userKey },
		);
		insertChatMention(inputEl, label, userKey);
		syncInputState();
	}
});

$effect(() => {
	const currentRId = room.currentRoom;
	const el = inputEl;
	if (el && currentRId !== lastDraftRoomId) {
		lastDraftRoomId = currentRId;
		if (!editingMessage) {
			loadRoomDraft(currentRId);
		}
	}
});

onMount(() => {
	imageQuality = loadChatImageQuality();
	const spriteImg = new Image();
	spriteImg.src = LOTTIE_SPRITE_URL;
	const idleLottieTimer = window.setTimeout(() => {
		void ensureLottieLibrary();
		preloadChatShareData();
		sharePopoverMounted = true;
	}, 900);
	return () => {
		window.clearTimeout(idleLottieTimer);
		if (typingTimer) clearTimeout(typingTimer);
	};
});
</script>

<!-- 统一底部输入停靠区 -->
<div
  bind:this={dockEl}
  class="chat-input-dock"
  ondragenter={handleInputBgDragEnter}
  ondragover={handleInputBgDragOver}
  ondragleave={handleInputBgDragLeave}
  ondrop={(e) => void handleInputBgDrop(e)}
>
  <div class="chat-panel-bg-layer" aria-hidden="true">
    {#if inputBgUrl}
      <img
        src={inputBgUrl}
        alt=""
        loading="eager"
        fetchpriority="low"
        decoding="async"
        class="chat-panel-bg-img"
        use:trackBgImgAspectRatio={inputBgUrl}
        style:display={theme.failedPanelBg.input ? "none" : undefined}
        onerror={() => theme.markPanelBgFailed("input")}
      />
    {/if}
    <div class="chat-panel-bg-scrim"></div>
  </div>
  {#if import.meta.env.DEV && inputDragActive}
    <div class="chat-panel-dev-drop-overlay" role="presentation">
      <div class="chat-panel-dev-drop-box">
        <span class="text-xs font-bold text-[var(--skin-accent)]">松开替换为输入框壁纸</span>
        <span class="text-[11px] text-[var(--chat-meta-color)]">仅本地开发预览</span>
      </div>
    </div>
  {/if}
  {#if composerPickerMounted}
    <div
      data-chat-floating
      use:positionChatFloating={{
        enabled: activePopover === "emoji",
        placement: "top-start",
        gap: 8,
        canFlip: false,
        hideWhenReferenceHidden: false,
      }}
      class="chat-emoji-popover chat-sticker-popover chat-composer-picker"
    >
      <ChatStickerPicker
        variant="composer"
        open={activePopover === "emoji"}
        stickerPacks={room.stickerPacks}
        chatServerUrl={config.normalizedChatServer}
        onSelect={onSelectEmojiOrSticker}
        onClose={() => {
          activePopover = "none";
          focusInput(false);
        }}
      />
    </div>
  {/if}

  {#if sharePopoverMounted}
    <div
      data-chat-floating
      use:positionChatFloating={{
        enabled: activePopover === "share",
        reference: shareTriggerEl,
        placement: "top-start",
        gap: 8,
        canFlip: false,
        hideWhenReferenceHidden: false,
      }}
      class="chat-share-popover"
    >
      <ChatShareModal
        open={activePopover === "share"}
        onClose={() => {
          activePopover = "none";
          focusInput(false);
        }}
        onShare={handleShareBlogContent}
      />
    </div>
  {/if}

  <!-- @ 选人弹窗 -->
  {#if mentionMenuOpen}
    <div data-chat-floating use:positionChatFloating={{ placement: "top-start", gap: 8 }} class="chat-mention-autocomplete custom-scrollbar" role="listbox" aria-label="选择要 @ 的成员">
      {#if filteredMentionCandidates.length === 0}
        <div class="px-2.5 py-2 text-[11px] text-[var(--chat-meta-color)]">
          没有找到匹配的成员
        </div>
      {:else}
        {#each filteredMentionCandidates as person, idx (person.userKey)}
          {@const isRoomMention = person.userKey === "room"}
          {@const isExt = !isRoomMention && isExternalMatrixIdentity(person)}
          {@const extOrigin = isExt ? resolveExternalOrigin({ name: person.name, userKey: person.userKey, badge: person.badge, site: person.site, siteUrl: person.siteUrl, url: person.url }, engine.effectiveInterconnectSites) : null}
          {@const displayPersonName = isRoomMention
            ? "全体成员"
            : isExt
              ? (extOrigin?.cleanName || stripSiteSuffix(person.name) || person.name)
              : (stripSiteSuffix(person.name) || person.name)}
          {@const personBadgeLabel = isRoomMention
            ? "全体成员"
            : isExt
              ? (extOrigin?.chatBadge || extOrigin?.siteName || extOrigin?.host || "外部站点")
              : localSiteName}
          {@const personBadgeType = isRoomMention ? "host" : "tag"}
          <button
            type="button"
            role="option"
            aria-selected={idx === mentionActiveIndex}
            title={isRoomMention ? "全体成员提醒" : `${formatCandidateMentionName(person)} (${person.userKey})`}
            class="chat-mention-ac-item {idx === mentionActiveIndex ? 'active' : ''}"
            onmouseenter={() => (mentionActiveIndex = idx)}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => selectMentionCandidate(person)}
          >
            <div class="chat-mention-col-user">
              <div class="relative shrink-0">
                {#if isRoomMention}
                  <div class="w-5 h-5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center text-[10px] font-bold">
                    @
                  </div>
                {:else}
                  <ChatAvatar
                    src={person.avatar}
                    name={displayPersonName}
                    size="xs"
                    grayscale={!person.online}
                    mutedTone={!person.online}
                  />
                {/if}
                {#if person.online}
                  {@const mentionFallback = !isRoomMention && person.presenceMode === "fallback"}
                  {@const mentionAway = !isRoomMention && !mentionFallback && person.isFocused === false}
                  <span
                    class="chat-ac-status-dot {mentionFallback ? 'fallback' : mentionAway ? 'away' : 'online'}"
                    aria-hidden="true"
                  ></span>
                {/if}
              </div>
              <div class="min-w-0">
                <div class="text-xs font-medium truncate text-[var(--deep-text)] dark:text-white/90">
                  {displayPersonName}
                </div>
                {#if repeatedMentionLabels.has(formatCandidateMentionName(person))}
                  <div class="truncate text-[10px] text-[var(--chat-meta-color)]">{person.userKey}</div>
                {/if}
              </div>
              {#if person.customBadges && person.customBadges.length > 0}
                {#each person.customBadges as b (b.text)}
                  <span
                    class="chat-role-badge chat-role-badge--{b.color} scale-90 origin-left shrink-0"
                    style={b.color === 'site' && extOrigin?.site?.color ? `--site-badge-color: ${extOrigin.site.color};` : undefined}
                  >
                    {b.text}
                  </span>
                {/each}
              {/if}
            </div>

            <div class="chat-mention-col-site">
              <span class="chat-role-badge chat-role-badge--{personBadgeType} scale-90 origin-left truncate max-w-full text-left">
                {personBadgeLabel}
              </span>
            </div>

            <div class="chat-mention-col-status">
              {#if isRoomMention}
                <span class="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap text-left">
                  全体成员
                </span>
              {:else if person.online}
                {@const mentionFallbackLabel = person.presenceMode === "fallback"}
                {@const mentionAwayLabel = !mentionFallbackLabel && person.isFocused === false}
                <span
                  class="text-[11px] font-medium whitespace-nowrap text-left {mentionFallbackLabel
                    ? 'text-[var(--chat-meta-color)]'
                    : mentionAwayLabel
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'}"
                >
                  {mentionAwayLabel ? "离开" : "在线"}
                </span>
              {:else}
                <span class="text-[11px] text-[var(--chat-meta-color)] opacity-80 whitespace-nowrap text-left">
                  {formatOfflineTime(person.lastSeenAt)}
                </span>
              {/if}
            </div>
          </button>
        {/each}
      {/if}
    </div>
  {/if}

  <!-- 正在输入浮动提示条 -->
  {#if displayTypingUsers.length > 0}
    <div class="chat-typing-dock-indicator">
      <span class="chat-typing-dots">
        <span class="chat-typing-dot"></span>
        <span class="chat-typing-dot"></span>
        <span class="chat-typing-dot"></span>
      </span>
      <span>{typingDisplayText}</span>
    </div>
  {/if}

  <!-- 统一一体化毛玻璃输入卡片 -->
  <div class="chat-composer">
    {#if editingMessage}
      <div class="chat-reply-bar">
        <div class="chat-reply-bar-main">
          <span class="chat-reply-bar-label font-bold text-[var(--skin-accent)]">编辑消息</span>
          <span class="chat-reply-bar-text">{editingMessage.content}</span>
        </div>
        <button
          type="button"
          class="chat-reply-bar-close"
          aria-label="取消编辑"
          onclick={() => {
            onClearEdit();
            clearInput();
            loadRoomDraft(room.currentRoom);
          }}
        >
          ×
        </button>
      </div>
    {/if}

    {#if replyingTo}
      <div class="chat-reply-bar">
        <div class="chat-reply-bar-main">
          <span class="chat-reply-bar-label">回复 {stripSiteSuffix(replyingTo.name) || "用户"}</span>
          <span class="chat-reply-bar-text">
            {formatChatReplyPreview(
              replyingTo.content,
              room.stickerMap,
              getChatAttachmentKind(replyingTo.attachments),
            )}
          </span>
        </div>
        <button
          type="button"
          class="chat-reply-bar-close"
          aria-label="取消回复"
          onclick={onClearReply}
        >
          ×
        </button>
      </div>
    {/if}

    {#if pendingImages.length > 0 || isUploadingImage || isUploadingMedia || uploadError}
      <div class="chat-attachment-bar flex flex-wrap items-center gap-2 border-b border-black/5 dark:border-white/10">
        {#each pendingImages as att, idx (att.url)}
          {#if att.type === "image"}
            <div class="relative w-14 h-14 rounded-lg overflow-hidden border border-[var(--chat-divider-color)] bg-black/10 shrink-0">
              <img src={att.url} alt="待发送图片" decoding="async" class="w-full h-full object-cover" />
              <button
                type="button"
                aria-label="移除图片"
                class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/65 text-white border-none text-[10px] leading-none flex items-center justify-center cursor-pointer"
                onclick={() => removePendingImage(idx)}
              >
                ×
              </button>
            </div>
          {:else}
            <div class="relative flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--skin-line)] bg-[var(--btn-regular-bg)] max-w-[14rem] shrink-0">
              <span class="text-base shrink-0">
                {att.type === "audio" ? "🎵" : att.type === "video" ? "🎬" : "📎"}
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-medium truncate text-[var(--skin-text)]">{att.name || "附件"}</div>
                {#if att.size}
                  <div class="text-[10px] text-[var(--chat-meta-color)]">
                    {att.size > 1024 * 1024 ? `${(att.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(att.size / 1024)} KB`}
                  </div>
                {/if}
              </div>
              <button
                type="button"
                aria-label="移除附件"
                class="w-4 h-4 rounded-full bg-black/40 hover:bg-black/70 text-white border-none text-[10px] leading-none flex items-center justify-center cursor-pointer ml-1"
                onclick={() => removePendingImage(idx)}
              >
                ×
              </button>
            </div>
          {/if}
        {/each}
        {#if isUploadingImage || isUploadingMedia}
          <span class="text-xs text-[var(--chat-accent-text)] animate-pulse">附件上传中...</span>
        {/if}
        {#if uploadError}
          <span class="text-xs text-red-500">{uploadError}</span>
        {/if}
        {#if hasPendingImage || uploadNote}
          <div class="chat-attach-meta">
            <span class="chat-upload-note">{uploadError || isUploadingImage ? "" : uploadNote}</span>
            {#if hasPendingImage}
              <label class="chat-original-check">
                <input
                  type="checkbox"
                  checked={imageQuality === "original"}
                  disabled={isUploadingImage || isSendingAttachments}
                  onchange={() => toggleImageQuality()}
                />
                <span>原图发送</span>
              </label>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    {#if isPreviewingMarkdown}
      <div
        class="chat-input-preview-box custom-scrollbar"
        tabindex="0"
        role="region"
        aria-label="Markdown 实时预览区域"
        onkeydown={(e) => {
          if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P")) {
            e.preventDefault();
            toggleMarkdownPreview();
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            toggleMarkdownPreview();
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void handleSend();
          }
        }}
      >
        <div class="chat-input-preview-header">
          <span class="chat-input-preview-badge">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            Markdown 实时预览
          </span>
          <div class="flex items-center gap-2">
            <span class="hidden md:inline text-[0.6875rem] text-[var(--chat-meta-color)]">
              按 Enter 直接发送 · 按 Esc / Ctrl+P 返回编辑
            </span>
            <button
              type="button"
              class="chat-input-preview-close"
              onclick={toggleMarkdownPreview}
              title="返回编辑"
            >
              返回编辑
            </button>
          </div>
        </div>
        <div class="chat-input-preview-body">
          {#if inputText.trim().length > 0}
            <ChatMarkdownContent
              content={inputText}
              stickerMap={room.stickerMap}
              mentionEntities={inputMentionEntities}
              currentUserKey={session.currentUser?.userKey}
              chatServerUrl={config.normalizedChatServer}
            />
          {:else}
            <div class="text-xs text-[var(--chat-meta-color)] italic py-3 select-none">
              当前暂无文字内容。在输入框编写 Markdown 语法后可在此实时预览效果。
            </div>
          {/if}
        </div>
      </div>
    {/if}

    <div
      bind:this={inputEl}
      contenteditable="true"
      role="textbox"
      aria-label="聊天消息"
      aria-multiline="true"
      tabindex="0"
      data-empty={!inputText.trim() ? "true" : undefined}
      data-placeholder={session.currentUser
        ? `以 ${session.currentUser.name} 的身份在 #${room.activeMeta.name} 说点什么...`
        : `在 #${room.activeMeta.name} 中说点什么（发送前需先登录）...`}
      class="chat-input-box custom-scrollbar {isPreviewingMarkdown ? 'hidden' : ''}"
      oninput={syncInputState}
      onclick={syncInputState}
      onblur={() => {
        if (!inputText.trim() && !inputEl?.querySelector(".chat-mention-pill")) {
          if (inputEl) {
            inputEl.innerHTML = "";
            inputEl.dataset.empty = "true";
          }
        }
      }}
      onkeyup={(e) => {
        if (
          e.key !== "ArrowUp" &&
          e.key !== "ArrowDown" &&
          e.key !== "Enter" &&
          e.key !== "Tab" &&
          e.key !== "Escape"
        ) {
          syncInputState();
        }
      }}
      onkeydown={handleKeydown}
      onpaste={handlePaste}
    ></div>

    <div class="chat-input-toolbar flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5 md:gap-1 shrink-0">
        <ChatTooltip text="表情与贴纸" align="left">
          <button
            type="button"
            class="chat-tool-btn {activePopover === 'emoji' ? 'text-[var(--primary)] bg-[var(--btn-plain-bg-hover)]' : ''}"
            aria-label="表情与贴纸"
            aria-expanded={activePopover === "emoji"}
            aria-haspopup="dialog"
            onclick={() => {
              if (!session.currentUser) {
                session.openAuthModal();
                return;
              }
              composerPickerMounted = true;
              activePopover = activePopover === "emoji" ? "none" : "emoji";
            }}
          >
            <svg class="w-5 h-5 md:w-[1.15rem] md:h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 14s1.5 2 4 2 4-2 4-2" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
          </button>
        </ChatTooltip>

        <input
          bind:this={mediaFileInputEl}
          type="file"
          multiple
          class="hidden"
          onchange={(e) => {
            if (e.currentTarget.files) {
              void processMediaFiles(e.currentTarget.files);
            }
          }}
        />
        <ChatTooltip text="发送图片或附件">
          <button
            type="button"
            class="chat-tool-btn"
            aria-label="发送图片或附件"
            disabled={isUploadingImage || isUploadingMedia}
            onclick={() => {
              if (!session.currentUser) {
                session.openAuthModal();
                return;
              }
              mediaFileInputEl?.click();
            }}
          >
            <svg class="w-5 h-5 md:w-[1.15rem] md:h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
          </button>
        </ChatTooltip>

        <ChatTooltip text="分享文章、说说、友链与朋友圈">
          <button
            bind:this={shareTriggerEl}
            type="button"
            class="chat-tool-btn {activePopover === 'share' ? 'text-[var(--primary)] bg-[var(--btn-plain-bg-hover)]' : ''}"
            aria-label="分享文章、说说、友链与朋友圈"
            aria-expanded={activePopover === "share"}
            aria-haspopup="dialog"
            onpointerenter={() => {
              preloadChatShareData();
              sharePopoverMounted = true;
            }}
            onfocus={() => {
              preloadChatShareData();
              sharePopoverMounted = true;
            }}
            onclick={() => {
              if (!session.currentUser) {
                session.openAuthModal();
                return;
              }
              preloadChatShareData();
              sharePopoverMounted = true;
              activePopover = activePopover === "share" ? "none" : "share";
            }}
          >
            <svg class="w-5 h-5 md:w-[1.15rem] md:h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2" />
              <path d="M18 14h-8" />
              <path d="M15 18h-5" />
              <rect width="8" height="4" x="10" y="6" rx="1" />
            </svg>
          </button>
        </ChatTooltip>

        <ChatTooltip text="发起投票">
          <button
            type="button"
            class="chat-tool-btn"
            aria-label="发起投票"
            onclick={() => {
              if (!session.currentUser) {
                session.openAuthModal();
                return;
              }
              session.showPollCreateModal = true;
            }}
          >
            <svg class="w-5 h-5 md:w-[1.15rem] md:h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 3v18h18" />
              <rect x="7" y="10" width="3" height="8" rx="1" />
              <rect x="13" y="5" width="3" height="13" rx="1" />
              <rect x="19" y="13" width="3" height="5" rx="1" />
            </svg>
          </button>
        </ChatTooltip>

        <ChatTooltip text={isPreviewingMarkdown ? "切回编辑 (Ctrl+P)" : "预览 Markdown (Ctrl+P)"}>
          <button
            type="button"
            class="chat-tool-btn {isPreviewingMarkdown ? 'text-[var(--primary)] bg-[var(--btn-plain-bg-hover)]' : ''}"
            aria-label={isPreviewingMarkdown ? "切回文本编辑" : "预览 Markdown"}
            onclick={toggleMarkdownPreview}
          >
            {#if isPreviewingMarkdown}
              <svg class="w-5 h-5 md:w-[1.15rem] md:h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            {:else}
              <svg class="w-5 h-5 md:w-[1.15rem] md:h-[1.15rem]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            {/if}
          </button>
        </ChatTooltip>
      </div>

      <div class="flex items-center gap-1.5 md:gap-2 shrink-0">
        <span class="hidden xl:inline text-[0.6875rem] text-[var(--chat-meta-color)] select-none">
          {#if session.currentUser}
            Enter 发送 · Shift+Enter 换行 · 支持 Markdown 与粘贴图片
          {:else}
            发送消息前需先登录或填写访客信息
          {/if}
        </span>
        <button
          type="button"
          class="chat-send-btn h-9.5! md:h-8! px-4.5! md:px-4! text-[13.5px]! md:text-xs! rounded-xl! md:rounded-lg! shrink-0"
          disabled={isUploadingImage || isUploadingMedia || isSendingAttachments}
          onclick={() => void handleSend()}
        >
          <span>{isSendingAttachments ? "上传中" : "发送"}</span>
          <svg class="w-4 h-4 md:w-3.5 md:h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</div>
