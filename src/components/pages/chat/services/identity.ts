import { interconnectSites as defaultInterconnectSites } from "@/config/interconnectConfig";
import type {
	InterconnectSite,
	InterconnectSiteConfig,
} from "@/types/chatConfig";
import { getDiceBearGlassAvatar } from "@/utils/avatar-utils";
import {
	extractCleanHostname,
	normalizeInterconnectSites,
} from "@/utils/interconnect";
import type {
	ChatActiveThreadItem,
	ChatCustomBadge,
	ChatMessageRecord,
	ChatMessageSourceResponse,
	ChatUserDetailProfile,
	ChatUserTracksPage,
} from "../chatTypes";
import { normalizeServerUrl, sanitizeChatUrl } from "./format";

export { getDiceBearGlassAvatar };

export function getAvatarInitials(name?: string, fallback = "?"): string {
	const cleaned = (name || "").replace(/\s+/g, "").trim();
	if (!cleaned) return fallback;
	return Array.from(cleaned).slice(0, 2).join("");
}

function rewriteDefaultAvatarQuery(rawUrl: string): string {
	const trimmed = rawUrl.trim();
	if (
		!trimmed.startsWith("http://") &&
		!trimmed.startsWith("https://") &&
		!trimmed.startsWith("/")
	) {
		return "";
	}
	try {
		const origin =
			typeof window !== "undefined"
				? window.location.origin
				: "https://example.invalid";
		const parsed = new URL(trimmed, origin);
		const proxiedTarget = parsed.searchParams.get("url");
		if (proxiedTarget) {
			const rewrittenInner = rewriteDefaultAvatarQuery(proxiedTarget);
			if (rewrittenInner && rewrittenInner !== proxiedTarget) {
				parsed.searchParams.set("url", rewrittenInner);
				return trimmed.startsWith("/")
					? `${parsed.pathname}${parsed.search}${parsed.hash}`
					: parsed.toString();
			}
			return trimmed;
		}

		const isAvatarService =
			parsed.hostname.includes("cravatar") ||
			parsed.hostname.includes("gravatar") ||
			parsed.hostname.includes("libravatar") ||
			parsed.hostname.includes("weavatar") ||
			parsed.pathname.includes("/avatar/");
		if (isAvatarService) {
			const dParam = (parsed.searchParams.get("d") || "").toLowerCase();
			const defaultParam = (
				parsed.searchParams.get("default") || ""
			).toLowerCase();
			const isUnwantedPattern = (val: string) =>
				val === "mp" ||
				val === "mm" ||
				val === "mystery" ||
				val === "identicon" ||
				val === "retro" ||
				val === "monsterid" ||
				val === "wavatar" ||
				val === "robohash";

			if (isUnwantedPattern(dParam) || (!dParam && !defaultParam)) {
				parsed.searchParams.set("d", "404");
				return parsed.toString();
			}
			if (isUnwantedPattern(defaultParam)) {
				parsed.searchParams.set("default", "404");
				return parsed.toString();
			}
		}
		return trimmed;
	} catch {
		return trimmed.replace(
			/([?&](?:d|default)=)(?:mp|mm|mystery|identicon|retro|monsterid|wavatar|robohash)(?=&|$)/gi,
			"$1404",
		);
	}
}

export function resolveChatAvatarUrl(raw?: string): string {
	if (!raw) return "";
	if (raw.includes("chat-api.lengxiqwq.com/api/interconnect/media/")) {
		return "";
	}
	const trimmed = raw.trim();
	try {
		const origin =
			typeof window !== "undefined"
				? window.location.origin
				: "https://example.invalid";
		const parsed = new URL(trimmed, origin);
		const dParam =
			parsed.searchParams.get("d") || parsed.searchParams.get("default");
		// Skip generic avatar placeholders so ChatAvatar can use its local fallback.
		const isAvatarService =
			parsed.hostname.includes("cravatar") ||
			parsed.hostname.includes("gravatar") ||
			parsed.hostname.includes("libravatar");
		if (isAvatarService) {
			const d = (dParam || "").toLowerCase();
			if (
				d === "mp" ||
				d === "mm" ||
				d === "mystery" ||
				d === "identicon" ||
				d === "retro" ||
				d === "monsterid" ||
				d === "wavatar" ||
				d === "robohash"
			) {
				return "";
			}
		}
	} catch {}
	return rewriteDefaultAvatarQuery(raw);
}

export function resolveChatAvatarFallbackUrl(raw?: string): string {
	if (!raw) return "";
	try {
		const avatar = new URL(raw);
		if (
			!["cravatar", "gravatar", "libravatar", "weavatar"].some((service) =>
				avatar.hostname.includes(service),
			)
		) {
			return "";
		}
		return sanitizeChatUrl(
			avatar.searchParams.get("d") || avatar.searchParams.get("default") || "",
			false,
		);
	} catch {
		return "";
	}
}

/** Upgrade common avatar CDN thumbnail URLs to their full-resolution original image URL. */
export function upgradeAvatarUrlToOriginal(rawUrl: string): string {
	const trimmed = rawUrl.trim();
	if (!trimmed) return "";
	if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
		return trimmed;
	}
	try {
		const origin =
			typeof window !== "undefined"
				? window.location.origin
				: "https://example.invalid";
		const parsed = new URL(trimmed, origin);
		const isRelative = trimmed.startsWith("/");

		const proxiedTarget = parsed.searchParams.get("url");
		if (proxiedTarget) {
			const upgradedInner = upgradeAvatarUrlToOriginal(proxiedTarget);
			if (upgradedInner && upgradedInner !== proxiedTarget) {
				parsed.searchParams.set("url", upgradedInner);
				return isRelative
					? `${parsed.pathname}${parsed.search}${parsed.hash}`
					: parsed.toString();
			}
			return trimmed;
		}

		const host = parsed.hostname.toLowerCase();
		let mutated = false;

		if (host.endsWith("qlogo.cn")) {
			if (parsed.searchParams.has("spec")) {
				parsed.searchParams.set("spec", "640");
				mutated = true;
			}
			if (parsed.searchParams.has("s") || parsed.pathname.includes("/g")) {
				parsed.searchParams.set("s", "640");
				mutated = true;
			}
		} else if (
			host.includes("cravatar") ||
			host.includes("gravatar") ||
			host.includes("libravatar") ||
			host.includes("weavatar")
		) {
			parsed.searchParams.set("s", "1024");
			parsed.searchParams.delete("size");
			mutated = true;
		} else if (host === "avatars.githubusercontent.com") {
			if (parsed.searchParams.has("s") || parsed.searchParams.has("size")) {
				parsed.searchParams.delete("s");
				parsed.searchParams.delete("size");
				mutated = true;
			}
		} else if (
			/^\/_matrix\/(?:client\/v1|media\/(?:v3|r0))\/media\/thumbnail\//i.test(
				parsed.pathname,
			)
		) {
			parsed.pathname = parsed.pathname.replace(/\/thumbnail\//i, "/download/");
			parsed.searchParams.delete("width");
			parsed.searchParams.delete("height");
			parsed.searchParams.delete("method");
			mutated = true;
		} else if (host.endsWith("hdslb.com")) {
			const cleanedPath = parsed.pathname.replace(
				/(\.(?:jpg|jpeg|png|webp|gif))@[^/]+$/i,
				"$1",
			);
			if (cleanedPath !== parsed.pathname) {
				parsed.pathname = cleanedPath;
				mutated = true;
			}
		}

		if (!mutated) return trimmed;
		return isRelative
			? `${parsed.pathname}${parsed.search}${parsed.hash}`
			: parsed.toString();
	} catch {
		return trimmed;
	}
}

export function resolveOriginalAvatarTarget(
	src?: string,
	alternateSrc?: string,
	name?: string,
	isUrlFailed?: (url: string) => boolean,
): { src: string; fallbackSrc?: string } {
	const primary = resolveChatAvatarUrl(src);
	const explicitAlt = resolveChatAvatarUrl(alternateSrc);
	const gravatarAlt = resolveChatAvatarFallbackUrl(src);
	const alternate =
		explicitAlt && explicitAlt !== primary ? explicitAlt : gravatarAlt;

	let effective = "";
	if (primary && !isUrlFailed?.(primary)) {
		effective = primary;
	} else if (alternate && !isUrlFailed?.(alternate)) {
		effective = alternate;
	} else if (primary) {
		effective = primary;
	} else if (alternate) {
		effective = alternate;
	}

	if (!effective) {
		const clean =
			stripSiteSuffix((name || "").trim()) ||
			(name || "").trim() ||
			"spectator";
		return { src: getDiceBearGlassAvatar(clean) };
	}

	const original = upgradeAvatarUrlToOriginal(effective);
	return original && original !== effective
		? { src: original, fallbackSrc: effective }
		: { src: effective };
}

export function previewAvatarFromEmail(email: string): string {
	const trimmed = email.trim().toLowerCase();
	const qqMatch = trimmed.match(/^([1-9]\d{4,10})@qq\.com$/);
	if (qqMatch) {
		return `https://q1.qlogo.cn/g?b=qq&nk=${qqMatch[1]}&s=100`;
	}
	return "";
}

export const userDetailCache: Map<
	string,
	{ profile: ChatUserDetailProfile; fetchedAt: number }
> = new Map();

export function invalidateUserDetailCache(userKey?: string): void {
	if (!userKey) {
		userDetailCache.clear();
		return;
	}
	const suffix = `:${userKey}`;
	for (const key of userDetailCache.keys()) {
		if (key.endsWith(suffix)) {
			userDetailCache.delete(key);
		}
	}
}

function normalizeUserTrackLog(
	item: ChatUserTracksPage["items"][number],
): ChatUserTracksPage["items"][number] {
	const log = item as typeof item & { id?: number };
	return { ...item, logId: item.logId ?? log.id };
}

export async function fetchUserDetailProfile(
	chatServerUrl: string,
	roomId: string,
	userKey: string,
	tracksLimit = 50,
	walineToken = "",
): Promise<ChatUserDetailProfile | null> {
	const base = normalizeServerUrl(chatServerUrl);
	const cleanKey = userKey.trim();
	if (!base || !cleanKey) return null;
	try {
		const headers: Record<string, string> = {};
		if (walineToken.trim()) {
			headers.Authorization = `Bearer ${walineToken.trim()}`;
		}
		const resp = await fetch(
			`${base}/api/rooms/member?room=${encodeURIComponent(roomId)}&userKey=${encodeURIComponent(cleanKey)}&tracksLimit=${encodeURIComponent(String(tracksLimit))}&_t=${Date.now()}`,
			{ headers, cache: "no-store" },
		);
		if (!resp.ok) return null;
		const data = (await resp.json()) as {
			ok?: boolean;
			profile?: ChatUserDetailProfile;
		};
		if (!data.ok || !data.profile) return null;
		return {
			...data.profile,
			recentTracks: (data.profile.recentTracks ?? []).map(
				normalizeUserTrackLog,
			),
		};
	} catch {
		return null;
	}
}

export async function fetchUserDetailTracks(
	chatServerUrl: string,
	roomId: string,
	userKey: string,
	beforeId: number,
	limit = 50,
): Promise<ChatUserTracksPage | null> {
	const base = normalizeServerUrl(chatServerUrl);
	const cleanKey = userKey.trim();
	if (!base || !cleanKey) return null;
	try {
		const resp = await fetch(
			`${base}/api/rooms/member/tracks?room=${encodeURIComponent(roomId)}&userKey=${encodeURIComponent(cleanKey)}&limit=${encodeURIComponent(String(limit))}&beforeId=${encodeURIComponent(String(beforeId))}&_t=${Date.now()}`,
			{ cache: "no-store" },
		);
		if (!resp.ok) return null;
		const data = (await resp.json()) as {
			ok?: boolean;
			items?: ChatUserTracksPage["items"];
			tracks?: ChatUserTracksPage["items"];
			hasMore?: boolean;
			nextBeforeId?: number;
		};
		const items = data.items ?? data.tracks;
		if (!data.ok || !Array.isArray(items)) return null;
		return {
			items: items.map(normalizeUserTrackLog),
			hasMore: Boolean(data.hasMore),
			nextBeforeId: Number(data.nextBeforeId || 0),
		};
	} catch {
		return null;
	}
}

export async function saveMemberBadges(
	chatServerUrl: string,
	roomId: string,
	targetUserKey: string,
	customBadges: ChatCustomBadge[],
	walineToken = "",
): Promise<boolean> {
	const base = normalizeServerUrl(chatServerUrl);
	const cleanKey = targetUserKey.trim();
	if (!base || !cleanKey) return false;
	try {
		const headers: Record<string, string> = {
			"Content-Type": "application/json",
		};
		if (walineToken.trim()) {
			headers.Authorization = `Bearer ${walineToken.trim()}`;
		}
		const resp = await fetch(`${base}/api/rooms/member/badges`, {
			method: "POST",
			headers,
			body: JSON.stringify({
				room: roomId,
				userKey: cleanKey,
				customBadges,
			}),
		});
		if (!resp.ok) return false;
		const data = (await resp.json()) as { ok?: boolean };
		return Boolean(data.ok);
	} catch {
		return false;
	}
}

export interface ExternalOriginInfo {
	cleanName: string;
	siteName: string;
	chatBadge: string;
	site?: InterconnectSite;
	host: string;
}

const SITE_SUFFIX_REGEX = /\s*(?:[·•・‧]\s*[^·•・‧]+|\s+\.\s+[^.]+)$/;

/**
 * 统一剥离昵称末尾的点号与站点后缀（安全保留如 Mr.Lee 等昵称内部英文点号）
 */
export function stripSiteSuffix(name?: string): string {
	let current = (name || "").trim();
	if (!current) return "";
	for (let i = 0; i < 3; i += 1) {
		const next = current.replace(SITE_SUFFIX_REGEX, "").trim();
		if (!next || next === current) break;
		current = next;
	}
	return current;
}

function getKnownInterconnectBadges(
	sites: InterconnectSite[] = defaultInterconnectSites,
): Set<string> {
	const badges = new Set<string>();
	for (const s of sites) {
		if (s.name) badges.add(s.name.trim().toLowerCase());
		if (s.badge) badges.add(s.badge.trim().toLowerCase());
		if (Array.isArray(s.aliases)) {
			for (const a of s.aliases) {
				const trimmed = a.trim().toLowerCase();
				if (trimmed) badges.add(trimmed);
			}
		}
	}
	return badges;
}

export function isExternalMatrixIdentity(
	entry: {
		source?: string;
		userKey?: string;
		badge?: string;
		site?: string;
	},
	customSites?: InterconnectSite[],
): boolean {
	if (!entry) return false;
	const sites =
		customSites && customSites.length > 0
			? customSites
			: defaultInterconnectSites;
	const key = (entry.userKey || "").trim();
	const badge = (entry.badge || "").trim();
	const site = (entry.site || "").trim();
	const badgeLower = badge.toLowerCase();
	const keyMatrixPart = key.startsWith("matrix:") ? key.slice(7) : key;
	const isMatrixKey =
		entry.source === "matrix" ||
		key.startsWith("matrix:") ||
		(keyMatrixPart.startsWith("@") && keyMatrixPart.includes(":"));

	if (!isMatrixKey) {
		if (!badge) return false;
		const knownBadges = getKnownInterconnectBadges(sites);
		return knownBadges.has(badgeLower);
	}

	const hostMatch = keyMatrixPart.match(/@.+?:([^/:]+)/);
	const host = hostMatch ? hostMatch[1].toLowerCase() : "";
	const self = sites.find((s) => s.isSelf);
	const selfHost = extractCleanHostname(self?.homeserver);
	const explicitSite = site || badge;

	if (explicitSite) {
		const matched = matchSiteByHint(explicitSite, sites, true);
		if (matched && !matched.isSelf) return true;
	}

	if (host && selfHost) {
		return host !== selfHost;
	}
	if (host) return true;
	if (explicitSite) {
		const matched = matchSiteByHint(explicitSite, sites, true);
		if (matched?.isSelf) return false;
	}

	return Boolean(entry.source === "matrix");
}

export function getLocalSiteName(sites: InterconnectSite[] = []): string {
	return sites.find((s) => s.isSelf)?.name?.trim() || "本站";
}

export function getLocalSiteChatBadge(sites: InterconnectSite[] = []): string {
	const self = sites.find((s) => s.isSelf);
	return (
		self?.chatName?.trim() ||
		self?.badge?.trim() ||
		self?.name?.trim() ||
		"本站"
	);
}

/** 本站 Matrix homeserver 域名，用于把本站用户与真正的远端来访者区分开。 */
export function getLocalHomeserver(
	sites: InterconnectSite[] = defaultInterconnectSites,
): string {
	return extractCleanHostname(sites.find((s) => s.isSelf)?.homeserver);
}

/** 判断 Matrix 用户 ID 是否属于本站 homeserver。 */
export function isLocalMatrixUserKey(
	userKey: string,
	sites: InterconnectSite[] = defaultInterconnectSites,
): boolean {
	const homeserver = getLocalHomeserver(sites).toLowerCase();
	if (!homeserver) return false;
	return String(userKey || "").toLowerCase().includes(homeserver);
}

function getSiteIdentityKey(site: InterconnectSiteConfig): string {
	const siteHost = extractCleanHostname(site.siteUrl || site.url);
	const hsHost = extractCleanHostname(site.homeserver);
	const matrixId = (site.matrixUserId || "").trim().toLowerCase();
	if (site.isSelf) return "__self__";
	if (siteHost) return `site:${siteHost}`;
	if (matrixId) return `mx:${matrixId}`;
	if (hsHost) return `hs:${hsHost}:${(site.name || "").trim().toLowerCase()}`;
	return `name:${(site.name || "").trim().toLowerCase()}`;
}

export function mergeInterconnectSites(
	baseSites: InterconnectSite[] = defaultInterconnectSites,
	remoteSites?: InterconnectSiteConfig[] | null,
): InterconnectSite[] {
	const normalizedBase = normalizeInterconnectSites(
		baseSites.length > 0 ? baseSites : defaultInterconnectSites,
	);
	if (!Array.isArray(remoteSites) || remoteSites.length === 0) {
		return normalizedBase;
	}
	const selfSite = normalizedBase.find((s) => s.isSelf);
	const baseByKey = new Map<string, InterconnectSite>();
	for (const s of normalizedBase) {
		if (!s.isSelf) baseByKey.set(getSiteIdentityKey(s), s);
	}

	const mergedConfigs: InterconnectSiteConfig[] = selfSite ? [selfSite] : [];
	const seenKeys = new Set<string>(selfSite ? ["__self__"] : []);

	for (const remote of remoteSites) {
		if (!remote || typeof remote !== "object") continue;
		if (remote.isSelf) continue;
		const key = getSiteIdentityKey(remote);
		if (seenKeys.has(key)) continue;
		seenKeys.add(key);
		const existing = baseByKey.get(key);
		if (existing) {
			const mergedAliases = Array.from(
				new Set([...(existing.aliases ?? []), ...(remote.aliases ?? [])]),
			);
			mergedConfigs.push({
				...existing,
				...remote,
				name: remote.name || existing.name,
				owner: remote.owner || existing.owner,
				siteUrl: remote.siteUrl || existing.siteUrl,
				chatUrl: remote.chatUrl || existing.chatUrl,
				homeserver: remote.homeserver || existing.homeserver,
				avatar: remote.avatar || existing.avatar,
				desc: remote.desc || existing.desc,
				chatName: remote.chatName || remote.badge || existing.chatName,
				badge: remote.badge || remote.chatName || existing.badge,
				matrixUserId: remote.matrixUserId || existing.matrixUserId,
				matrixRelayUserId:
					remote.matrixRelayUserId || existing.matrixRelayUserId,
				matrixAccountType:
					remote.matrixAccountType || existing.matrixAccountType,
				color: remote.color || existing.color,
				aliases: mergedAliases,
				isSelf: false,
			});
		} else {
			mergedConfigs.push({ ...remote, isSelf: false });
		}
	}

	for (const s of normalizedBase) {
		if (s.isSelf) continue;
		const key = getSiteIdentityKey(s);
		if (!seenKeys.has(key)) {
			seenKeys.add(key);
			mergedConfigs.push(s);
		}
	}

	return normalizeInterconnectSites(mergedConfigs);
}

export async function fetchInterconnectSites(
	serverUrl: string,
): Promise<InterconnectSiteConfig[] | null> {
	const base = normalizeServerUrl(serverUrl);
	if (!base) return null;
	try {
		const res = await fetch(`${base}/api/interconnect/sites`, {
			method: "GET",
			cache: "no-store",
		});
		if (!res.ok) return null;
		const data = (await res.json().catch(() => null)) as {
			ok?: boolean;
			sites?: InterconnectSiteConfig[];
		} | null;
		if (!data?.ok || !Array.isArray(data.sites)) return null;
		return data.sites;
	} catch {
		return null;
	}
}

function extractHostname(rawUrl?: string): string {
	const trimmed = (rawUrl || "").trim();
	if (!trimmed) return "";
	try {
		return new URL(trimmed).hostname.toLowerCase();
	} catch {
		return "";
	}
}

function matchSiteByMatrixId(
	rawMatrixId: string,
	sites: InterconnectSite[],
): InterconnectSite | undefined {
	const cleanId = rawMatrixId.trim().toLowerCase();
	if (!cleanId.startsWith("@") || !cleanId.includes(":")) return undefined;
	for (const site of sites) {
		if (site.isSelf) continue;
		if (
			site.matrixUserId &&
			site.matrixUserId.trim().toLowerCase() === cleanId
		) {
			return site;
		}
		if (
			site.matrixRelayUserId &&
			site.matrixRelayUserId.trim().toLowerCase() === cleanId
		) {
			return site;
		}
		if (Array.isArray(site.aliases)) {
			for (const alias of site.aliases) {
				const cleanAlias = alias.trim().toLowerCase();
				if (
					cleanAlias.startsWith("@") &&
					cleanAlias.includes(":") &&
					cleanAlias === cleanId
				) {
					return site;
				}
			}
		}
	}
	return undefined;
}

function matchSiteByHostname(
	rawHost: string,
	sites: InterconnectSite[],
): InterconnectSite | undefined {
	const clean = extractCleanHostname(rawHost);
	if (!clean) return undefined;
	for (const site of sites) {
		if (site.isSelf) {
			const selfHost = extractCleanHostname(site.siteUrl || site.url);
			const selfHs = extractCleanHostname(site.homeserver);
			if (
				(selfHost &&
					(clean === selfHost || clean.endsWith(`.${selfHost}`))) ||
				(selfHs && (clean === selfHs || clean.endsWith(`.${selfHs}`)))
			) {
				return site;
			}
			continue;
		}
		if (site.homeserver) {
			const hsHost = extractCleanHostname(site.homeserver);
			if (
				hsHost &&
				(clean === hsHost ||
					clean.endsWith(`.${hsHost}`) ||
					hsHost.endsWith(`.${clean}`))
			) {
				return site;
			}
		}
		const siteUrlHost = extractCleanHostname(site.siteUrl || site.url);
		if (siteUrlHost) {
			if (
				clean === siteUrlHost ||
				clean.includes(siteUrlHost) ||
				siteUrlHost.includes(clean)
			) {
				return site;
			}
			const hostParts = clean.split(".").slice(-2).join(".");
			const siteParts = siteUrlHost.split(".").slice(-2).join(".");
			if (hostParts && hostParts === siteParts) {
				return site;
			}
		}
		const chatUrlHost = extractCleanHostname(site.chatUrl);
		if (chatUrlHost && (clean === chatUrlHost || clean.includes(chatUrlHost))) {
			return site;
		}
		if (Array.isArray(site.aliases)) {
			for (const alias of site.aliases) {
				const cleanAlias = alias.trim().toLowerCase();
				if (
					!cleanAlias ||
					cleanAlias.startsWith("@") ||
					!cleanAlias.includes(".")
				)
					continue;
				if (
					clean === cleanAlias ||
					clean.endsWith(`.${cleanAlias}`) ||
					cleanAlias.endsWith(`.${clean}`)
				) {
					return site;
				}
			}
		}
	}
	return undefined;
}

function matchSiteByHint(
	hint: string,
	sites: InterconnectSite[],
	includeSelf = false,
): InterconnectSite | undefined {
	const clean = hint.trim().toLowerCase();
	if (!clean) return undefined;
	for (const s of sites) {
		if (s.isSelf && !includeSelf) continue;
		const name = (s.name || "").trim().toLowerCase();
		const chatName = (s.chatName || "").trim().toLowerCase();
		const badge = (s.badge || "").trim().toLowerCase();
		const owner = (s.owner || "").trim().toLowerCase();
		const hsHost = extractCleanHostname(s.homeserver);
		const siteHost = extractCleanHostname(s.siteUrl || s.url);
		const chatHost = extractCleanHostname(s.chatUrl);
		const aliases = Array.isArray(s.aliases)
			? s.aliases.map((a) => a.trim().toLowerCase()).filter(Boolean)
			: [];
		if (
			name === clean ||
			chatName === clean ||
			badge === clean ||
			owner === clean ||
			hsHost === clean ||
			siteHost === clean ||
			chatHost === clean ||
			aliases.includes(clean)
		) {
			return s;
		}
	}
	for (const s of sites) {
		if (s.isSelf && !includeSelf) continue;
		const name = (s.name || "").toLowerCase();
		const chatName = (s.chatName || "").toLowerCase();
		const badge = (s.badge || "").toLowerCase();
		const owner = (s.owner || "").toLowerCase();
		const hsHost = extractCleanHostname(s.homeserver);
		const siteHost = extractCleanHostname(s.siteUrl || s.url);
		const chatHost = extractCleanHostname(s.chatUrl);
		const aliases = Array.isArray(s.aliases)
			? s.aliases.map((a) => a.trim().toLowerCase()).filter(Boolean)
			: [];
		if (
			(name && (name.includes(clean) || clean.includes(name))) ||
			(chatName && (chatName.includes(clean) || clean.includes(chatName))) ||
			(badge && (badge.includes(clean) || clean.includes(badge))) ||
			(owner && (owner.includes(clean) || clean.includes(owner))) ||
			(hsHost && (hsHost.includes(clean) || clean.includes(hsHost))) ||
			(siteHost && (siteHost.includes(clean) || clean.includes(siteHost))) ||
			(chatHost && (chatHost.includes(clean) || clean.includes(chatHost))) ||
			aliases.some((a) => a.includes(clean) || clean.includes(a))
		) {
			return s;
		}
	}
	return undefined;
}

function matchSiteByUrl(
	rawUrl: string,
	sites: InterconnectSite[],
): InterconnectSite | undefined {
	const trimmed = (rawUrl || "").trim();
	if (!trimmed || trimmed.includes("matrix.to/")) {
		return undefined;
	}
	const targetHost = extractCleanHostname(trimmed);
	return targetHost ? matchSiteByHostname(targetHost, sites) : undefined;
}

export function normalizeDotSpacing(name: string): string {
	return stripSiteSuffix(name);
}

export function resolveExternalOrigin(
	member: {
		name: string;
		userKey?: string;
		matrixSender?: string;
		source?: string;
		badge?: string;
		site?: string;
		siteUrl?: string;
		url?: string;
	},
	sites: InterconnectSite[] = [],
): ExternalOriginInfo {
	const rawName = (member.name || "").trim();
	const cleanName = stripSiteSuffix(rawName) || rawName;
	const rawUserKey = (member.userKey || "").trim();
	const baseUserKey = rawUserKey.split("#")[0] || rawUserKey;
	const relayMatch = rawUserKey.match(/#relay:([^:#]+)(?::([^#]*))?/i);
	const relaySiteKey = relayMatch ? relayMatch[1].trim() : "";

	const senderCandidate = (member.matrixSender || "").trim();
	const userKeyMatrixPart = baseUserKey.startsWith("matrix:")
		? baseUserKey.slice(7)
		: baseUserKey;
	const baseMatrixId =
		senderCandidate.startsWith("@") && senderCandidate.includes(":")
			? senderCandidate
			: userKeyMatrixPart.startsWith("@") && userKeyMatrixPart.includes(":")
				? userKeyMatrixPart
				: "";

	const hostMatch =
		baseMatrixId.match(/@.+?:([^/:]+)/) ||
		baseUserKey.match(/@.+?:([^/:]+)/) ||
		baseUserKey.match(/matrix:([^/:]+)/);
	const host = hostMatch ? hostMatch[1].toLowerCase() : "";

	let matchedSite: InterconnectSite | undefined;
	const genericBadges = new Set([
		"互联茶友",
		"茶友",
		"站长",
		"访客",
		"认证",
		"外部站点",
	]);
	const rawExplicitSite = (member.site || "").trim();
	const explicitSite = genericBadges.has(rawExplicitSite)
		? ""
		: rawExplicitSite;
	const explicitSiteUrl = (member.siteUrl || "").trim();
	const explicitBadge =
		member.badge && !genericBadges.has(member.badge.trim())
			? member.badge.trim()
			: "";

	if (explicitSiteUrl) {
		matchedSite = matchSiteByUrl(explicitSiteUrl, sites);
	}
	if (!matchedSite && member.url) {
		matchedSite = matchSiteByUrl(member.url, sites);
	}
	if (!matchedSite && baseMatrixId) {
		matchedSite = matchSiteByMatrixId(baseMatrixId, sites);
	}
	if (!matchedSite && relaySiteKey) {
		matchedSite = matchSiteByHint(relaySiteKey, sites);
	}
	if (!matchedSite && explicitSite) {
		matchedSite = matchSiteByHint(explicitSite, sites, true);
	}
	if (!matchedSite && explicitBadge) {
		matchedSite = matchSiteByHint(explicitBadge, sites, true);
	}

	const hasExplicitRelaySite = Boolean(
		explicitSite ||
			explicitSiteUrl ||
			relaySiteKey ||
			baseUserKey.toLowerCase().includes("@aiprate:matrix.rainzt.cn"),
	);
	if (!matchedSite && hasExplicitRelaySite) {
		const isAiovtueRelay =
			relaySiteKey.toLowerCase() === "aiovtue" ||
			explicitSite.toLowerCase() === "aiovtue" ||
			explicitBadge.toLowerCase() === "aiovtue" ||
			baseUserKey.toLowerCase().includes("@aiprate:matrix.rainzt.cn");
		if (isAiovtueRelay) {
			matchedSite = matchSiteByHint("aiovtue", sites);
		}
	}

	if (!matchedSite && !hasExplicitRelaySite && host) {
		matchedSite = matchSiteByHostname(host, sites);
	}

	const serverAddress =
		host ||
		extractHostname(explicitSiteUrl) ||
		(!member.url?.includes("matrix.to/") ? extractHostname(member.url) : "");

	const siteName =
		matchedSite?.name ||
		matchedSite?.chatName ||
		matchedSite?.badge ||
		serverAddress ||
		explicitSite ||
		"外部站点";

	const chatBadge =
		matchedSite?.chatName ||
		matchedSite?.badge ||
		matchedSite?.name ||
		serverAddress ||
		explicitSite ||
		"";

	return {
		cleanName,
		siteName,
		chatBadge,
		site: matchedSite,
		host: serverAddress,
	};
}

export async function fetchMessageSource(
	serverUrl: string,
	roomId: string,
	msgUid: string,
): Promise<ChatMessageSourceResponse> {
	const base = normalizeServerUrl(serverUrl);
	if (!base) {
		throw new Error("未配置聊天室服务端地址");
	}
	const params = new URLSearchParams({
		room: roomId || "interconnect",
		msgUid,
	});
	const res = await fetch(`${base}/api/message/source?${params.toString()}`, {
		method: "GET",
		cache: "no-store",
	});
	const data = (await res
		.json()
		.catch(() => null)) as ChatMessageSourceResponse | null;
	if (!res.ok || !data?.ok) {
		throw new Error(data?.error || `获取消息源码失败 (${res.status})`);
	}
	return data;
}

export interface ChatThreadDetailResponse {
	ok: boolean;
	room: string;
	rootUid: string;
	rootMessage: ChatMessageRecord | null;
	replies: ChatMessageRecord[];
	error?: string;
}

export async function fetchThreadMessages(
	serverUrl: string,
	roomId: string,
	rootUid: string,
): Promise<ChatThreadDetailResponse> {
	const base = normalizeServerUrl(serverUrl);
	if (!base) {
		throw new Error("未配置聊天室服务端地址");
	}
	const params = new URLSearchParams({
		room: roomId || "interconnect",
		rootUid,
	});
	const res = await fetch(`${base}/api/chat/thread?${params.toString()}`, {
		method: "GET",
		cache: "no-store",
	});
	const data = (await res
		.json()
		.catch(() => null)) as ChatThreadDetailResponse | null;
	if (!res.ok || !data?.ok) {
		throw new Error(data?.error || `获取线程回复失败 (${res.status})`);
	}
	return data;
}

export async function fetchActiveThreads(
	serverUrl: string,
	roomId: string,
): Promise<ChatActiveThreadItem[]> {
	const base = normalizeServerUrl(serverUrl);
	if (!base) return [];
	const params = new URLSearchParams({
		room: roomId || "interconnect",
	});
	const res = await fetch(`${base}/api/chat/threads?${params.toString()}`, {
		method: "GET",
		cache: "no-store",
	});
	const data = (await res.json().catch(() => null)) as {
		ok?: boolean;
		threads?: ChatActiveThreadItem[];
	} | null;
	if (!res.ok || !data?.ok || !Array.isArray(data.threads)) return [];
	return data.threads;
}
