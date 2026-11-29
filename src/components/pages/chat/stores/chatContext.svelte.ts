import { getContext, setContext } from "svelte";
import type { ChatRoomMeta, InterconnectSite } from "@/types/chatConfig";
import type { ChatMusicTrack } from "../musicTypes";
import type { ChatEngine } from "./chatEngine.svelte";
import type { ChatMusicStore } from "./chatMusicStore.svelte";
import type { ChatRoomStore } from "./chatRoomStore.svelte";
import type { ChatSessionStore } from "./chatSession.svelte";
import type { ChatThemeStore } from "./chatTheme.svelte";

export interface ChatRuntimeConfig {
	chatServerUrl: string;
	normalizedChatServer: string;
	walineServerUrl: string;
	playlistOutApiUrl: string;
	rooms: ChatRoomMeta[];
	enableImageUpload: boolean;
	stickerPackUrls: string[];
	musicTracks: ChatMusicTrack[];
	initialMusicVolume: number;
	interconnectSites: InterconnectSite[];
	siteAvatar: string;
}

export interface ChatContextValue {
	readonly config: ChatRuntimeConfig;
	readonly theme: ChatThemeStore;
	readonly session: ChatSessionStore;
	readonly room: ChatRoomStore;
	readonly music: ChatMusicStore;
	readonly engine: ChatEngine;
}

const CHAT_CONTEXT_KEY: unique symbol = Symbol("firefly-chat-context");

export function setChatContext(ctx: ChatContextValue): ChatContextValue {
	return setContext(CHAT_CONTEXT_KEY, ctx);
}

export function useChat(): ChatContextValue {
	const ctx = getContext<ChatContextValue | undefined>(CHAT_CONTEXT_KEY);
	if (!ctx) {
		throw new Error(
			"useChat() must be called inside a component tree mounted under ChatApp.",
		);
	}
	return ctx;
}

export function tryUseChat(): ChatContextValue | null {
	return getContext<ChatContextValue | undefined>(CHAT_CONTEXT_KEY) ?? null;
}
