export type Room = "local" | "lobby";
export type Guest = { name: string; user: string };
export type Line = {
	id: string;
	sender: string;
	name: string;
	time: number;
	body: string;
	reply?: string;
};
export type Snapshot = { me: Guest | null; events: Line[]; room: string };
const api = "https://tea.0dm.cn";
const errors: Record<string, string> = {
	INVALID_NAME: "昵称可用中英文、数字、短横线或下划线，最多 16 字，请避开站务称呼。",
	SIGN_IN: "访客身份已过期，请重新设置昵称。",
	INVALID_BODY: "消息需要 1 到 800 个字符。",
	OLD_REPLY: "引用的消息已不在最近记录里，请取消引用再试。",
	M_FORBIDDEN: "暂时没有发言权限，请联系站长确认房间邀请。",
	LOBBY_DENIED: "大厅拒绝了当前站点的加入请求。",
	LOBBY_JOIN_FORBIDDEN: "大厅暂未允许本站加入。",
	INVITE_REQUIRED: "本站的服务账号正在等候大厅邀请。",
	LOBBY_CHANGED: "大厅地址有变，正在等待站长核对。",
};
export class TeaError extends Error {
	constructor(
		public code: string,
		wait = 5,
	) {
		super(
			code === "M_LIMIT_EXCEEDED"
				? `休息一下，${wait} 秒后再试。`
				: (errors[code] ?? "暂时连不上茶室，请稍后重试。"),
		);
	}
}
export const readOnlyPreview = () =>
	import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(location.hostname);
export async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
	const preview = readOnlyPreview();
	if (preview && body) throw new Error("本地预览只读，请在博客正式域名下发言。");
	const timeout = AbortSignal.timeout(32000);
	const response = await fetch(api + path, {
		method: body ? "POST" : "GET",
		credentials: preview ? "omit" : "include",
		signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
		headers: body ? { "Content-Type": "application/json" } : {},
		body: JSON.stringify(body),
		cache: "no-store",
	}).catch(() => {
		throw new TeaError("OFFLINE");
	});
	const data = await response.json().catch(() => {
		throw new TeaError("OFFLINE");
	});
	if (!response.ok) throw new TeaError(data.error, data.wait);
	return data;
}
export const clock = (time: number) =>
	new Date(time).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
export const day = (time: number) =>
	new Date(time).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
export function color(id: string) {
	let n = 0;
	for (const c of id) n = (31 * n + c.charCodeAt(0)) | 0;
	return ["#a94e31", "#316868", "#745986", "#375675", "#9a6020"][Math.abs(n) % 5];
}
