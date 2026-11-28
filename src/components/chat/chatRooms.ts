const INTERCONNECT_ROOM_IDS = new Set(["interconnect", "lobby"]);

export function isInterconnectRoom(roomId: string | null | undefined): boolean {
	return Boolean(roomId && INTERCONNECT_ROOM_IDS.has(roomId));
}

export function chatRoomLabel(
	roomId: string | null | undefined,
	fallback = "当前房间",
): string {
	if (isInterconnectRoom(roomId)) return "互联茶室";
	if (roomId === "chat") return "闲聊";
	return roomId ? `#${roomId}` : fallback;
}
