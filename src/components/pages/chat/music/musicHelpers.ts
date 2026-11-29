import type { RoomRotation } from "../chatTypes";
import type { ChatMusicTrack } from "../musicTypes";
import type { PlaylistAuth } from "../playlistClient";

export type MusicTab = "player" | "search" | "playlist" | "history";
export type HistorySortMode = "recent" | "count";
export type PlayerPaneMode = "split" | "lyrics" | "queue";
export type SearchProvider = "qq" | "netease" | "kugou" | "youtube";

export interface LyricLine {
	time: number;
	text: string;
}

export interface SearchProviderOption {
	id: SearchProvider;
	label: string;
	activeClass: string;
	inactiveClass: string;
	isOverseas: boolean;
}

export interface HistoryRequesterOption {
	key: string;
	name: string;
	avatar: string;
	badge: string;
	trackCount: number;
	totalRequests: number;
	isMe: boolean;
}

export const SEARCH_PROVIDERS: SearchProviderOption[] = [
	{
		id: "qq",
		label: "QQ音乐",
		activeClass: "border-[#1ecd96] text-[#1ecd96] bg-[#1ecd96]/15",
		inactiveClass:
			"border-[#1ecd96]/45 text-[var(--chat-meta-color)] hover:border-[#1ecd96] hover:text-[#1ecd96] hover:bg-[#1ecd96]/8",
		isOverseas: false,
	},
	{
		id: "kugou",
		label: "酷狗音乐",
		activeClass: "border-[#227df7] text-[#227df7] bg-[#227df7]/15",
		inactiveClass:
			"border-[#227df7]/45 text-[var(--chat-meta-color)] hover:border-[#227df7] hover:text-[#227df7] hover:bg-[#227df7]/8",
		isOverseas: false,
	},
	{
		id: "netease",
		label: "网易云音乐",
		activeClass: "border-[#ec4141] text-[#ec4141] bg-[#ec4141]/15",
		inactiveClass:
			"border-[#ec4141]/45 text-[var(--chat-meta-color)] hover:border-[#ec4141] hover:text-[#ec4141] hover:bg-[#ec4141]/8",
		isOverseas: false,
	},
	{
		id: "youtube",
		label: "YouTube Music",
		activeClass: "border-[#ea3323] text-[#ea3323] bg-[#ea3323]/15",
		inactiveClass:
			"border-[#ea3323]/45 text-[var(--chat-meta-color)] hover:border-[#ea3323] hover:text-[#ea3323] hover:bg-[#ea3323]/8",
		isOverseas: true,
	},
];

export function resolveMusicThumbUrl(raw?: string, size = 120): string {
	if (!raw) return "";
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return raw;
	}
	if (url.protocol === "http:") {
		url.protocol = "https:";
	}
	const px = Math.max(40, Math.min(300, Math.round(size)));
	if (url.hostname.endsWith(".126.net")) {
		url.searchParams.set("param", `${px}y${px}`);
		return url.href;
	}
	if (/^is\d+-ssl\.mzstatic\.com$/.test(url.hostname)) {
		return url.href.replace(/\/\d+x\d+bb(\.[a-zA-Z0-9]+)$/, `/${px}x${px}bb$1`);
	}
	if (url.hostname === "y.gtimg.cn") {
		const qqPx = px <= 200 ? 150 : px <= 300 ? 300 : 500;
		return url.href.replace(
			/T00([12])R\d+x\d+M000/,
			`T00$1R${qqPx}x${qqPx}M000`,
		);
	}
	if (url.hostname.endsWith(".kugou.com")) {
		url.pathname = url.pathname.replace(
			/\/stdmusic\/\d+\//,
			`/stdmusic/${px}/`,
		);
		return url.href;
	}
	if (
		url.hostname.endsWith("ytimg.com") ||
		url.hostname.endsWith("googleusercontent.com")
	) {
		if (/=[sw]\d+/.test(url.href)) {
			return url.href.replace(
				/=[sw]\d+(?:-h\d+)?[^?]*/,
				`=w${px}-h${px}-s-l90-rj`,
			);
		}
		return `${url.href}=w${px}-h${px}-s-l90-rj`;
	}
	if (
		url.hostname === "i.scdn.co" &&
		/^\/image\/ab67616d0000(?:b273|1e02)[a-f0-9]{24}$/i.test(url.pathname)
	) {
		url.pathname = url.pathname.replace(
			/^\/image\/ab67616d0000(?:b273|1e02)/i,
			"/image/ab67616d00004851",
		);
		return url.href;
	}
	return url.href;
}

export function getTrackTitleArtistKey(
	title?: string,
	artist?: string,
): string {
	if (!title) return "";
	const cleanTitle = title.toLowerCase().replace(/\s+/g, " ").trim();
	const cleanArtist = (artist || "").toLowerCase().replace(/\s+/g, " ").trim();
	return `${cleanTitle}:::${cleanArtist}`;
}

export function normalizeMatchTitle(raw: string): string {
	return raw.toLowerCase().replace(/[\s\-_·.,'"!?！？，。、()（）]+/g, "");
}

export function getTrackArtistAndAlbum(track?: ChatMusicTrack | null): string {
	if (!track) return "";
	const artist = (track.artist || "").trim();
	const album = (track.album || "").trim();
	if (album && album !== artist) {
		return artist ? `${artist} - ${album}` : album;
	}
	return artist || "未知歌手";
}

export function dedupeTracksById(tracks: ChatMusicTrack[]): ChatMusicTrack[] {
	const seen = new Set<string>();
	const result: ChatMusicTrack[] = [];
	for (const track of tracks) {
		if (!track?.id || seen.has(track.id)) continue;
		seen.add(track.id);
		result.push(track);
	}
	return result;
}

export function formatPlaylistDate(ts: number): string {
	if (!ts) return "";
	const d = new Date(ts);
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	const hh = String(d.getHours()).padStart(2, "0");
	const mm = String(d.getMinutes()).padStart(2, "0");
	return `${m}-${day} ${hh}:${mm}`;
}

export function resolveSafeExternalUrl(raw?: string): string {
	const trimmed = (raw || "").trim();
	if (!trimmed) return "";
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") {
			return parsed.toString();
		}
	} catch {
		// Ignore non-URL source strings
	}
	return "";
}

export function playlistAuthKey(auth?: PlaylistAuth): string {
	return auth ? `${auth.kind}:${auth.token}` : "";
}

export function normalizeRotationPlaylistIds(
	setting: RoomRotation | null,
): string[] {
	if (setting?.mode !== "playlist") return [];
	const raw = Array.isArray(setting.playlistIds)
		? setting.playlistIds
		: setting.playlistId
			? [setting.playlistId]
			: [];
	return [
		...new Set(
			raw.filter((id) => typeof id === "string" && id.trim().length > 0),
		),
	];
}

const TRAILING_PAREN_RE = /^(.*?)\s*[(（](.+?)[)）]\s*$/;
const HAN_RE = /[\u4e00-\u9fff]/;
const NON_HAN_SCRIPT_RE = /[\u3040-\u30ff\uac00-\ud7afA-Za-z]/;
const KANA_RE = /[\u3040-\u30ff]/;

export function parseLrc(raw: string): LyricLine[] {
	const timeReg = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
	const offsetReg = /^\[offset:([+-]?\d+)\]$/i;
	const rawEntries: { time: number; rawText: string }[] = [];
	let offsetSec = 0;

	for (const rawLine of raw.split(/\r?\n/)) {
		const trimmedLine = rawLine.trim();
		const offsetMatch = trimmedLine.match(offsetReg);
		if (offsetMatch) {
			offsetSec = Number.parseInt(offsetMatch[1], 10) / 1000;
			continue;
		}

		const timestamps: number[] = [];
		timeReg.lastIndex = 0;
		let match: RegExpExecArray | null = timeReg.exec(rawLine);
		while (match !== null) {
			const min = Number.parseInt(match[1], 10);
			const sec = Number.parseInt(match[2], 10);
			const msRaw = match[3] ?? "0";
			const divisor = msRaw.length === 3 ? 1000 : msRaw.length === 2 ? 100 : 10;
			const ms = Number.parseInt(msRaw, 10) / divisor;
			timestamps.push(Math.max(0, min * 60 + sec + ms - offsetSec));
			match = timeReg.exec(rawLine);
		}
		if (timestamps.length === 0) continue;

		const rawText = rawLine.replace(timeReg, "").trim();
		if (!rawText) continue;

		for (const time of timestamps) {
			rawEntries.push({ time, rawText });
		}
	}

	let parenLineCount = 0;
	for (const entry of rawEntries) {
		const m = entry.rawText.match(TRAILING_PAREN_RE);
		if (m?.[1]?.trim() && m?.[2]?.trim()) {
			parenLineCount += 1;
		}
	}
	const isInlineBilingualTrack =
		rawEntries.length >= 4 && parenLineCount / rawEntries.length >= 0.4;

	const parsed: LyricLine[] = [];
	for (const entry of rawEntries) {
		let cleanText = entry.rawText;
		const splitMatch = cleanText.match(TRAILING_PAREN_RE);
		if (splitMatch?.[1]?.trim() && splitMatch?.[2]?.trim()) {
			const head = splitMatch[1].trim();
			const tail = splitMatch[2].trim();
			const isScriptTranslationPair =
				(NON_HAN_SCRIPT_RE.test(head) &&
					HAN_RE.test(tail) &&
					(!HAN_RE.test(head) ||
						(KANA_RE.test(head) && !KANA_RE.test(tail)))) ||
				(KANA_RE.test(head) && /[A-Za-z]{2,}/.test(tail) && !HAN_RE.test(tail));

			if (isInlineBilingualTrack || isScriptTranslationPair) {
				cleanText = head;
			}
		}

		if (cleanText) {
			parsed.push({ time: entry.time, text: cleanText });
		}
	}

	parsed.sort((a, b) => a.time - b.time);

	const deduped: LyricLine[] = [];
	for (const line of parsed) {
		const prev = deduped[deduped.length - 1];
		if (
			prev &&
			Math.abs(line.time - prev.time) < 0.01 &&
			NON_HAN_SCRIPT_RE.test(prev.text) &&
			!HAN_RE.test(prev.text) &&
			HAN_RE.test(line.text)
		) {
			continue;
		}
		deduped.push(line);
	}

	return deduped;
}
