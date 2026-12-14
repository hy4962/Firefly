import type { InterconnectSiteConfig } from "@/types/chatConfig";
import type {
	ChatActiveThreadItem,
	ChatCustomBadge,
	ChatMentionCandidate,
	ChatMentionEntity,
	ChatMessageRecord,
	ChatOnlineMember,
	ChatReadReceipt,
	ChatRoomMetaInfo,
	ChatSessionUser,
	RoomMusicState,
	RotationOffer,
} from "../chatTypes";
import { getOrCreateVisitorId, normalizeServerUrl } from "./format";

export interface RoomInitPacket {
	type: "room:init";
	interconnected?: boolean;
	interconnectSites?: InterconnectSiteConfig[];
	roomId: string;
	self: ChatSessionUser | null;
	mergedGuestHistory?: boolean;
	messages: ChatMessageRecord[];
	activeThreads?: ChatActiveThreadItem[];
	recentMentions?: ChatMessageRecord[];
	recentShares?: ChatMessageRecord[];
	oldestHistoryId?: number;
	hasMoreHistory?: boolean;
	lastReadAt?: number;
	unreadCount?: number;
	unreadUserCount?: number;
	pinnedUids?: string[];
	pinnedDetails?: ChatMessageRecord[];
	topic?: string;
	roomAvatar?: string;
	roomAvatars?: Record<string, string>;
	matrixRoomName?: string;
	matrixRoomNames?: Record<string, string>;
	roomMeta?: ChatRoomMetaInfo;
	readReceipts?: Record<string, ChatReadReceipt[]>;
	privateRecallMessages?: ChatMessageRecord[];
	members: ChatOnlineMember[];
	observers?: ChatOnlineMember[];
	mentionMembers?: ChatMentionCandidate[];
	observerCount: number;
	totalCount: number;
	totalChatters?: number;
	music: RoomMusicState;
	musicAudience?: MusicAudience;
}

export interface MusicAudience {
	onlineCount: number;
	listeningCount: number;
	skipAudienceCount?: number;
}

export type ServerPacket =
	| RoomInitPacket
	| {
			type: "auth:status_result";
			requestId: string;
			stage:
				| "saved"
				| "synced"
				| "save_failed"
				| "sync_failed"
				| "superseded"
				| "sync_unknown";
	  }
	| { type: "pong"; serverTime: number; id?: number }
	| {
			// 资料保存的真实结果：PUT /api/profile 回包之后才发，别再「发出去就提示成功」。
			type: "auth:profile_result";
			ok: boolean;
			error?: string;
	  }
	| {
			type: "auth:result";
			user: ChatSessionUser | null;
			mergedGuestHistory?: boolean;
			roomId?: string;
			lastReadAt?: number;
			unreadCount?: number;
			unreadUserCount?: number;
			readReceipts?: Record<string, ChatReadReceipt[]>;
			recentMentions?: ChatMessageRecord[];
	  }
	| {
			type: "member:merged";
			roomId: string;
			fromUserKeys: string[];
			user: ChatSessionUser;
	  }
	| {
			type: "member:badges_updated";
			roomId: string;
			userKey: string;
			customBadges: ChatCustomBadge[];
	  }
	| {
			type: "presence:update";
			roomId: string;
			members: ChatOnlineMember[];
			observers?: ChatOnlineMember[];
			mentionMembers?: ChatMentionCandidate[];
			observerCount: number;
			totalCount: number;
			totalChatters?: number;
			musicAudience?: MusicAudience;
	  }
	| {
			type: "chat:message" | "chat:updated";
			roomId: string;
			message: ChatMessageRecord;
	  }
	| {
			type: "chat:history_batch";
			roomId: string;
			messages: ChatMessageRecord[];
			privateRecallMessages?: ChatMessageRecord[];
			oldestHistoryId?: number;
			hasMoreHistory: boolean;
			jumpTarget?: boolean;
	  }
	| { type: "chat:deleted"; roomId: string; msgUid: string; recalled?: boolean }
	| {
			type: "chat:recalled";
			roomId: string;
			msgUid: string;
			notice?: ChatMessageRecord;
	  }
	| {
			type: "chat:recall_archive";
			roomId: string;
			message: ChatMessageRecord;
	  }
	| {
			type: "chat:reaction_updated";
			roomId: string;
			msgUid: string;
			key: string;
			reactions: Record<string, string[]>;
	  }
	| {
			type: "chat:edited";
			roomId: string;
			msgUid: string;
			content: string;
			mentionKeys?: string[];
			mentionEntities?: ChatMentionEntity[];
			isEdited?: boolean;
			editedAt?: number;
	  }
	| {
			type: "chat:pinned_update";
			roomId: string;
			pinnedUids: string[];
			pinnedDetails?: ChatMessageRecord[];
	  }
	| { type: "chat:topic_update"; roomId: string; topic: string }
	| { type: "chat:room_avatar_update"; roomId: string; avatar: string }
	| { type: "chat:room_name_update"; roomId: string; matrixRoomName: string }
	| {
			type: "chat:room_meta_update";
			roomId: string;
			roomMeta: ChatRoomMetaInfo;
	  }
	| {
			type: "chat:room_action_result";
			requestId: string;
			action: string;
			ok: boolean;
			error?: string;
			roomId?: string;
			roomMeta?: ChatRoomMetaInfo;
	  }
	| {
			type: "chat:typing";
			roomId: string;
			userKey?: string;
			userName?: string;
			users?: string[];
			typing?: boolean;
	  }
	| {
			type: "chat:poll_updated";
			roomId: string;
			msgUid: string;
			votes: Record<string, string[]>;
			ended?: boolean;
	  }
	| {
			type: "chat:receipt_update";
			roomId: string;
			reader: ChatReadReceipt;
	  }
	| ({ type: "music:state"; roomId: string } & RoomMusicState)
	| {
			type: "music:rotation_result";
			roomId: string;
			requestId: string;
			ok: boolean;
			code?: string;
			error?: string;
			offer?: RotationOffer;
	  }
	| {
			type: "music:request_wait";
			roomId: string;
			requestId: string;
			waiting: boolean;
	  }
	| {
			type: "music:request_result";
			roomId: string;
			requestId: string;
			ok: boolean;
			error?: string;
			code?: string;
			position?: number;
			playImmediately?: boolean;
			offer?: RotationOffer;
			randomTrack?: {
				title: string;
				artist: string;
				replacement?: { title: string };
			};
	  }
	| { type: "playlist:updated" | "playlists:updated"; roomId: string }
	| {
			type: "error";
			shareUrl?: string;
			code?: string;
			authKind?: "waline" | "guest";
			message: string;
	  };

export function buildWsUrl(
	serverUrl: string,
	roomId: string,
	auth?: { kind: "waline" | "guest"; token: string } | null,
	lastReadAt = 0,
	isFocused = true,
): string {
	const cleanBase = normalizeServerUrl(serverUrl);
	const wsBase = cleanBase
		.replace(/^https:\/\//i, "wss://")
		.replace(/^http:\/\//i, "ws://");
	const params = new URLSearchParams({ room: roomId });
	params.set("focused", isFocused ? "1" : "0");
	if (auth?.token) {
		params.set("authKind", auth.kind);
		params.set("token", auth.token);
	}
	const vid = getOrCreateVisitorId();
	if (vid) params.set("visitorId", vid);
	if (lastReadAt > 0) {
		params.set("lastReadAt", String(Math.floor(lastReadAt)));
	}
	return `${wsBase}/ws?${params.toString()}`;
}
