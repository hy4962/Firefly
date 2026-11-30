import type {
	FetchMusicHistoryParams,
	FetchMusicHistoryResponse,
} from "../chatTypes";
import type { ChatMusicTrack } from "../musicTypes";
import { normalizeServerUrl } from "./format";

export interface MusicSearchResponse {
	tracks: ChatMusicTrack[];
	hasMore: boolean;
	page: number;
}

export async function searchOnlineMusic(
	chatServerUrl: string,
	keyword: string,
	options?: {
		signal?: AbortSignal;
		limit?: number;
		page?: number;
		provider?: "qq" | "netease" | "kugou" | "youtube";
	},
): Promise<MusicSearchResponse> {
	const base =
		normalizeServerUrl(chatServerUrl) || "https://tea.0dm.cn";
	const q = keyword.trim();
	if (!q) return { tracks: [], hasMore: false, page: 1 };
	const limit = Math.min(30, Math.max(1, options?.limit ?? 15));
	const page = Math.max(1, options?.page ?? 1);

	const controller = new AbortController();
	const timeoutId = window.setTimeout(
		() => controller.abort("timeout"),
		options?.provider === "kugou" ? 13_000 : 10_000,
	);
	const onExternalAbort = () => controller.abort(options?.signal?.reason);
	if (options?.signal) {
		if (options.signal.aborted) {
			window.clearTimeout(timeoutId);
			controller.abort(options.signal.reason);
		} else {
			options.signal.addEventListener("abort", onExternalAbort, { once: true });
		}
	}

	try {
		const resp = await fetch(
			`${base}/api/music/search?q=${encodeURIComponent(q)}&limit=${limit}&page=${page}&provider=${options?.provider ?? "qq"}`,
			{ signal: controller.signal, cache: "no-store" },
		);
		const data = (await resp.json().catch(() => null)) as {
			ok?: boolean;
			error?: string;
			hasMore?: boolean;
			page?: number;
			tracks?: ChatMusicTrack[];
		} | null;
		if (!resp.ok || !data?.ok || !Array.isArray(data.tracks)) {
			throw new Error(data?.error || `搜索请求失败 (${resp.status})`);
		}
		const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
		return {
			tracks,
			hasMore: Boolean(data?.hasMore ?? tracks.length >= limit),
			page: typeof data?.page === "number" ? data.page : page,
		};
	} catch (err) {
		if (controller.signal.aborted && controller.signal.reason === "timeout") {
			throw new Error("搜索超时，请稍后重试");
		}
		throw err;
	} finally {
		window.clearTimeout(timeoutId);
		options?.signal?.removeEventListener("abort", onExternalAbort);
	}
}

export async function fetchMusicHistory(
	chatServerUrl: string,
	params: FetchMusicHistoryParams = {},
	options?: { signal?: AbortSignal },
): Promise<FetchMusicHistoryResponse> {
	const base =
		normalizeServerUrl(chatServerUrl) || "https://tea.0dm.cn";
	// 本站网关的房间 id 是 lobby，前端茶室房间 id 是 interconnect。
	const requestedRoom = params.roomId || "interconnect";
	const roomId = requestedRoom === "interconnect" ? "lobby" : requestedRoom;
	const type = params.type || "all";
	const sort = params.sort || "recent";
	const offset = Math.max(0, params.offset ?? 0);
	const limit = Math.min(100, Math.max(1, params.limit ?? 100));
	const requesterKey = params.requesterKey || "";

	const searchParams = new URLSearchParams({
		roomId,
		type,
		sort,
		offset: String(offset),
		limit: String(limit),
	});
	if (requesterKey && type !== "rotation") {
		searchParams.set("requesterKey", requesterKey);
	}

	const controller = new AbortController();
	const timeoutId = window.setTimeout(
		() => controller.abort("timeout"),
		10_000,
	);
	const onExternalAbort = () => controller.abort(options?.signal?.reason);
	if (options?.signal) {
		if (options.signal.aborted) {
			window.clearTimeout(timeoutId);
			controller.abort(options.signal.reason);
		} else {
			options.signal.addEventListener("abort", onExternalAbort, { once: true });
		}
	}

	try {
		const resp = await fetch(
			`${base}/api/music/history?${searchParams.toString()}`,
			{
				signal: controller.signal,
				cache: "no-store",
			},
		);
		const data = (await resp
			.json()
			.catch(() => null)) as FetchMusicHistoryResponse | null;
		if (!resp.ok || !data?.ok || !Array.isArray(data.items)) {
			throw new Error(data?.error || `获取历史记录失败 (${resp.status})`);
		}
		return data;
	} catch (err) {
		if (controller.signal.aborted && controller.signal.reason === "timeout") {
			throw new Error("加载历史记录超时，请稍后重试");
		}
		throw err;
	} finally {
		window.clearTimeout(timeoutId);
		options?.signal?.removeEventListener("abort", onExternalAbort);
	}
}
