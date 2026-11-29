import {
	applyChatAppearanceToDocument,
	type ChatAppearanceSettings,
	type ChatPanelSlot,
	type ChatWallpaperConfig,
	isChatPanelSlot,
	loadChatAppearanceSettings,
	loadDevPanelWallpaperPreviews,
	resolveSlotWallpaperSrc,
	saveDevPanelWallpaperPreview,
	setRuntimeChatWallpaperCatalog,
} from "../chatAppearance";

export interface ChatThemePresetMeta {
	id: string;
	label: string;
	description: string;
	previewAccent?: string;
}

export interface ChatLayoutPresetMeta {
	id: string;
	label: string;
	description: string;
}

export const CHAT_THEME_STORAGE_KEY: string = "fireflyChatThemePreset";
export const CHAT_LAYOUT_STORAGE_KEY: string = "fireflyChatLayoutPreset";
export const DEFAULT_CHAT_THEME_PRESET: string = "default";
export const DEFAULT_CHAT_LAYOUT_PRESET: string = "default";

const BUILTIN_THEME_PRESETS: ChatThemePresetMeta[] = [
	{
		id: "default",
		label: "默认浮光",
		description: "原版三栏毛玻璃工作台质感，完整保留默认视觉",
	},
	{
		id: "glass",
		label: "极光通透",
		description: "更高透明度的液态毛玻璃与柔和描边，突出壁纸层次",
	},
	{
		id: "minimal",
		label: "极简素雅",
		description: "纯净实色卡片与细线分隔，减少模糊干扰，专注阅读",
	},
];

const BUILTIN_LAYOUT_PRESETS: ChatLayoutPresetMeta[] = [
	{
		id: "default",
		label: "经典三栏",
		description: "左侧房间与成员、中间聊天流、右侧点歌台完整三栏布局",
	},
	{
		id: "focus",
		label: "沉浸双栏",
		description: "将左侧房间栏收起为按需抽屉，释放更多对话与点歌视野",
	},
];

const themeRegistry: Map<string, ChatThemePresetMeta> = new Map(
	BUILTIN_THEME_PRESETS.map((preset) => [preset.id, preset]),
);

const layoutRegistry: Map<string, ChatLayoutPresetMeta> = new Map(
	BUILTIN_LAYOUT_PRESETS.map((preset) => [preset.id, preset]),
);

export function registerChatThemePreset(preset: ChatThemePresetMeta): void {
	if (!preset.id.trim()) return;
	themeRegistry.set(preset.id.trim(), { ...preset, id: preset.id.trim() });
}

export function getChatThemePresets(): ChatThemePresetMeta[] {
	return Array.from(themeRegistry.values());
}

export function registerChatLayoutPreset(preset: ChatLayoutPresetMeta): void {
	if (!preset.id.trim()) return;
	layoutRegistry.set(preset.id.trim(), { ...preset, id: preset.id.trim() });
}

export function getChatLayoutPresets(): ChatLayoutPresetMeta[] {
	return Array.from(layoutRegistry.values());
}

function readStoredPreset(
	key: string,
	registry: Map<string, { id: string }>,
	fallback: string,
): string {
	if (typeof window === "undefined" || !window.localStorage) return fallback;
	try {
		const raw = localStorage.getItem(key)?.trim();
		if (raw && registry.has(raw)) return raw;
	} catch {
		// Ignore storage access errors
	}
	return fallback;
}

function writeStoredPreset(key: string, value: string): void {
	if (typeof window === "undefined" || !window.localStorage) return;
	try {
		localStorage.setItem(key, value);
	} catch {
		// Ignore storage access errors
	}
}

export class ChatThemeStore {
	appearance: ChatAppearanceSettings = $state(loadChatAppearanceSettings());
	themePreset: string = $state(
		readStoredPreset(
			CHAT_THEME_STORAGE_KEY,
			themeRegistry,
			DEFAULT_CHAT_THEME_PRESET,
		),
	);
	layoutPreset: string = $state(
		readStoredPreset(
			CHAT_LAYOUT_STORAGE_KEY,
			layoutRegistry,
			DEFAULT_CHAT_LAYOUT_PRESET,
		),
	);
	catalogRevision: number = $state(0);
	panelBgReady: boolean = $state(false);
	devPanelPreviews: Partial<Record<ChatPanelSlot, string>> = $state({});
	failedPanelBg: Record<ChatPanelSlot, boolean> = $state({
		left: false,
		center: false,
		right: false,
		input: false,
	});
	sideDragActive: { left: boolean; right: boolean } = $state({
		left: false,
		right: false,
	});

	private sideDragCounters: { left: number; right: number } = {
		left: 0,
		right: 0,
	};
	private preloadedImageUrls: Set<string> = new Set();
	private destroyed = false;

	get themePresets(): ChatThemePresetMeta[] {
		return getChatThemePresets();
	}

	get layoutPresets(): ChatLayoutPresetMeta[] {
		return getChatLayoutPresets();
	}

	get effectivePanelBgUrls(): Record<ChatPanelSlot, string> {
		void this.catalogRevision;
		return {
			left: resolveSlotWallpaperSrc(
				"left",
				this.appearance,
				this.devPanelPreviews,
			),
			center: resolveSlotWallpaperSrc(
				"center",
				this.appearance,
				this.devPanelPreviews,
			),
			right: resolveSlotWallpaperSrc(
				"right",
				this.appearance,
				this.devPanelPreviews,
			),
			input: resolveSlotWallpaperSrc(
				"input",
				this.appearance,
				this.devPanelPreviews,
			),
		};
	}

	syncToDocument(): void {
		if (typeof document === "undefined") return;
		const root = document.documentElement;
		root.setAttribute("data-chat-theme", this.themePreset);
		root.setAttribute("data-chat-layout", this.layoutPreset);
	}

	setThemePreset(id: string): void {
		const next = themeRegistry.has(id) ? id : DEFAULT_CHAT_THEME_PRESET;
		this.themePreset = next;
		writeStoredPreset(CHAT_THEME_STORAGE_KEY, next);
		this.syncToDocument();
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("chat-theme-preset-change", { detail: { id: next } }),
			);
		}
	}

	setLayoutPreset(id: string): void {
		const next = layoutRegistry.has(id) ? id : DEFAULT_CHAT_LAYOUT_PRESET;
		this.layoutPreset = next;
		writeStoredPreset(CHAT_LAYOUT_STORAGE_KEY, next);
		this.syncToDocument();
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("chat-layout-preset-change", { detail: { id: next } }),
			);
		}
	}

	updateAppearance(
		patch: Partial<ChatAppearanceSettings>,
		persist = true,
	): void {
		const next: ChatAppearanceSettings = {
			...this.appearance,
			...patch,
		};
		this.appearance = next;
		applyChatAppearanceToDocument(next, persist, this.devPanelPreviews);
		this.resetFailedPanelBg();
		if (typeof window !== "undefined") {
			window.dispatchEvent(
				new CustomEvent("chatAppearanceChange", { detail: next }),
			);
		}
	}

	markPanelBgFailed(slot: ChatPanelSlot): void {
		this.failedPanelBg = { ...this.failedPanelBg, [slot]: true };
	}

	resetFailedPanelBg(): void {
		this.failedPanelBg = {
			left: false,
			center: false,
			right: false,
			input: false,
		};
	}

	enablePanelBackgroundsSoon(): void {
		if (this.panelBgReady || this.destroyed) return;
		if (
			typeof window !== "undefined" &&
			typeof window.requestAnimationFrame === "function"
		) {
			window.requestAnimationFrame(() => {
				if (!this.destroyed) this.panelBgReady = true;
			});
		} else {
			this.panelBgReady = true;
		}
	}

	preloadPanelBackgrounds(): (() => void) | undefined {
		if (!this.panelBgReady) return undefined;
		const urls = Object.values(this.effectivePanelBgUrls);
		const pending = urls.filter(
			(u) => Boolean(u) && !this.preloadedImageUrls.has(u),
		);
		if (pending.length === 0) return undefined;
		const run = () => {
			if (typeof Image === "undefined") return;
			for (const url of pending) {
				if (this.preloadedImageUrls.has(url)) continue;
				this.preloadedImageUrls.add(url);
				const img = new Image();
				img.decoding = "async";
				img.fetchPriority = "low";
				img.src = url;
			}
		};
		if (typeof window !== "undefined" && "requestIdleCallback" in window) {
			const id = window.requestIdleCallback(run, { timeout: 1200 });
			return () => window.cancelIdleCallback(id);
		}
		const timer = setTimeout(run, 100);
		return () => clearTimeout(timer);
	}

	handleSidePanelDragEnter(slot: "left" | "right", e: DragEvent): void {
		if (!import.meta.env.DEV) return;
		if (!e.dataTransfer?.types?.includes("Files")) return;
		e.preventDefault();
		e.stopPropagation();
		this.sideDragCounters[slot] += 1;
		this.sideDragActive = { ...this.sideDragActive, [slot]: true };
	}

	handleSidePanelDragOver(slot: "left" | "right", e: DragEvent): void {
		if (!import.meta.env.DEV) return;
		if (!e.dataTransfer?.types?.includes("Files")) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.dataTransfer) {
			e.dataTransfer.dropEffect = "copy";
		}
		if (!this.sideDragActive[slot]) {
			this.sideDragActive = { ...this.sideDragActive, [slot]: true };
		}
	}

	handleSidePanelDragLeave(slot: "left" | "right", e: DragEvent): void {
		if (!import.meta.env.DEV) return;
		e.preventDefault();
		e.stopPropagation();
		this.sideDragCounters[slot] = Math.max(0, this.sideDragCounters[slot] - 1);
		if (this.sideDragCounters[slot] === 0) {
			this.sideDragActive = { ...this.sideDragActive, [slot]: false };
		}
	}

	async handleSidePanelDrop(
		slot: "left" | "right",
		e: DragEvent,
		notify?: (msg: string) => void,
	): Promise<void> {
		if (!import.meta.env.DEV) return;
		e.preventDefault();
		e.stopPropagation();
		this.sideDragCounters[slot] = 0;
		this.sideDragActive = { ...this.sideDragActive, [slot]: false };
		const files = Array.from(e.dataTransfer?.files || []);
		const imageFile = files.find((f) => f.type.startsWith("image/"));
		if (!imageFile) {
			notify?.("请拖入图片文件以预览面板壁纸");
			return;
		}
		await saveDevPanelWallpaperPreview(slot, imageFile);
		notify?.(
			slot === "left"
				? `已更新左侧面板壁纸预览：${imageFile.name}`
				: `已更新右侧面板壁纸预览：${imageFile.name}`,
		);
	}

	attachListeners(): () => void {
		this.destroyed = false;
		this.syncToDocument();

		const handleChatAppearanceSync = (e: Event) => {
			const ce = e as CustomEvent<ChatAppearanceSettings | undefined>;
			this.appearance = ce.detail
				? { ...ce.detail }
				: loadChatAppearanceSettings();
			this.resetFailedPanelBg();
		};

		const handleCatalogChange = (e: Event) => {
			const ce = e as CustomEvent<ChatWallpaperConfig | undefined>;
			if (ce.detail) {
				setRuntimeChatWallpaperCatalog(ce.detail);
			}
			this.catalogRevision += 1;
			this.appearance = loadChatAppearanceSettings();
			this.resetFailedPanelBg();
		};

		const handleDevBgPreviewChange = (e: Event) => {
			if (!import.meta.env.DEV) return;
			const ce = e as CustomEvent<{
				slot?: ChatPanelSlot | "all";
				url?: string;
				cleared?: boolean;
			}>;
			const slot = ce.detail?.slot;
			if (ce.detail?.cleared) {
				if (slot === "all" || !slot) {
					for (const oldUrl of Object.values(this.devPanelPreviews)) {
						if (oldUrl?.startsWith("blob:")) URL.revokeObjectURL(oldUrl);
					}
					this.devPanelPreviews = {};
					this.resetFailedPanelBg();
				} else {
					const oldUrl = this.devPanelPreviews[slot];
					if (oldUrl?.startsWith("blob:")) URL.revokeObjectURL(oldUrl);
					const next = { ...this.devPanelPreviews };
					delete next[slot];
					this.devPanelPreviews = next;
					this.failedPanelBg = { ...this.failedPanelBg, [slot]: false };
				}
				return;
			}
			if (isChatPanelSlot(slot) && ce.detail?.url) {
				const oldUrl = this.devPanelPreviews[slot];
				if (oldUrl?.startsWith("blob:") && oldUrl !== ce.detail.url) {
					URL.revokeObjectURL(oldUrl);
				}
				this.devPanelPreviews = {
					...this.devPanelPreviews,
					[slot]: ce.detail.url,
				};
				this.failedPanelBg = { ...this.failedPanelBg, [slot]: false };
			}
		};

		window.addEventListener("chatAppearanceChange", handleChatAppearanceSync);
		window.addEventListener(
			"chat-wallpapers-catalog-change",
			handleCatalogChange,
		);

		if (import.meta.env.DEV) {
			void loadDevPanelWallpaperPreviews().then((loaded) => {
				if (!this.destroyed && Object.keys(loaded).length > 0) {
					this.devPanelPreviews = loaded;
					this.resetFailedPanelBg();
				}
			});
			window.addEventListener(
				"chat-bg-preview-change",
				handleDevBgPreviewChange,
			);
		}

		return () => {
			this.destroyed = true;
			window.removeEventListener(
				"chatAppearanceChange",
				handleChatAppearanceSync,
			);
			window.removeEventListener(
				"chat-wallpapers-catalog-change",
				handleCatalogChange,
			);
			if (import.meta.env.DEV) {
				window.removeEventListener(
					"chat-bg-preview-change",
					handleDevBgPreviewChange,
				);
				for (const oldUrl of Object.values(this.devPanelPreviews)) {
					if (oldUrl?.startsWith("blob:")) URL.revokeObjectURL(oldUrl);
				}
			}
		};
	}
}
