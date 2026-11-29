import type { ChatConfig } from "@/types/chatConfig";
import { interconnectSites } from "./interconnectConfig";

// 聊天页的实际配置在 src/pages/chat.astro 内联传入 ChatApp；
// 这里提供房间、联邦友站与外观模块读取的壁纸目录。
export const chatConfig: ChatConfig = {
	serverURL: "https://tea.0dm.cn",
	rooms: [
		{
			id: "interconnect",
			name: "互联茶室",
			subtitle: "和其他站点的朋友一起聊天",
			avatar: "/assets/images/room-lobby.webp",
		},
		{
			id: "chat",
			name: "闲聊",
			subtitle: "随便聊聊日常与折腾",
			avatar: "/assets/images/room-chat.webp",
		},
	],
	enableImageUpload: true,
	interconnectSites,
	playlistOutApiURL: "https://playlistout-api.lengxiqwq.com",
	wallpapers: {
		defaultOpacity: 0.2,
		defaults: { left: "", center: "", right: "", input: "" },
		items: [],
	},
};
