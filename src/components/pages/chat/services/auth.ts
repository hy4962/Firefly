import type { ChatSessionUser } from "../chatTypes";
import { isTeaBridgeBase } from "../teaBridge";
import { isMobileLikeBrowser, normalizeServerUrl } from "./format";
import { previewAvatarFromEmail } from "./identity";

export {
	checkEmailDeliverability,
	checkGuestRegistrationEmail,
	type EmailDeliverabilityResult,
	isTrustedFastPassDomain,
	isUndeliverableEmail,
	verifyEmailRemote,
} from "../../../../utils/email-validation";

export const GUEST_TOKEN_STORAGE_KEY: string = "fireflyChatGuestToken";
export const GUEST_EMAIL_STORAGE_KEY: string = "fireflyChatGuestMeta";
export const WALINE_USER_META_KEY: string = "WALINE_USER_META";
export const CHAT_SESSION_USER_KEY: string = "fireflyChatSessionUser";

export interface StoredGuestMeta {
	nickname: string;
	email: string;
	url: string;
}

function dispatchWalineUserStorageEvent(
	newValue: string | null,
	oldValue: string | null,
): void {
	if (typeof window === "undefined" || typeof StorageEvent === "undefined") {
		return;
	}
	try {
		window.dispatchEvent(
			new StorageEvent("storage", {
				key: "WALINE_USER",
				newValue,
				oldValue,
				storageArea: localStorage,
			}),
		);
	} catch {
		// Ignore synthetic StorageEvent errors
	}
}

export function readStoredWalineToken(): string {
	if (typeof localStorage !== "undefined") {
		try {
			const rawUser = localStorage.getItem("WALINE_USER");
			if (rawUser) {
				const parsed = JSON.parse(rawUser) as { token?: unknown };
				if (typeof parsed.token === "string" && parsed.token.trim()) {
					return parsed.token.trim();
				}
			}
			const adminToken = localStorage.getItem("WALINE_ADMIN_TOKEN");
			if (adminToken?.trim()) return adminToken.trim();
			const token = localStorage.getItem("TOKEN");
			if (token?.trim()) return token.trim();
		} catch {
			// Ignore invalid localStorage
		}
	}
	if (typeof window !== "undefined") {
		try {
			const urlToken = new URLSearchParams(window.location.search)
				.get("token")
				?.trim();
			if (urlToken) return urlToken;
		} catch {
			// Ignore invalid URL
		}
	}
	return "";
}

export function resolveWorkingAvatarUrl(
	rawAvatar?: string,
	email?: string,
	mailMd5?: string,
): string {
	let avatar = (rawAvatar || "").trim();
	if (avatar.includes("gravatar.com")) {
		avatar = avatar.replace(
			/https?:\/\/[a-zA-Z0-9._-]*gravatar\.com/i,
			"https://cravatar.cn",
		);
	}
	if (avatar) return avatar;

	const cleanEmail = (email || "").trim().toLowerCase();
	if (cleanEmail) {
		const qqMatch = cleanEmail.match(/^([1-9]\d{4,10})@qq\.com$/);
		if (qqMatch) {
			return `https://q1.qlogo.cn/g?b=qq&nk=${qqMatch[1]}&s=100`;
		}
	}
	if (mailMd5 && /^[a-f0-9]{32}$/i.test(mailMd5.trim())) {
		return "";
	}
	return "";
}

export function persistWalineAuth(userData: {
	token: string;
	display_name?: string;
	email?: string;
	type?: string;
	avatar?: string;
	url?: string;
	label?: string;
	objectId?: string | number;
	mailMd5?: string;
}): void {
	if (typeof localStorage === "undefined") return;
	try {
		const prevValue = localStorage.getItem("WALINE_USER");
		let prevUser: Record<string, unknown> = {};
		if (prevValue) {
			try {
				prevUser = JSON.parse(prevValue);
			} catch {
				prevUser = {};
			}
		}
		const existingChatAvatar = readStoredChatUser()?.avatar;

		const normalizedAvatar = resolveWorkingAvatarUrl(
			userData.avatar ||
				existingChatAvatar ||
				(typeof prevUser.avatar === "string" ? prevUser.avatar : ""),
			userData.email ||
				(typeof prevUser.email === "string" ? prevUser.email : ""),
			userData.mailMd5 ||
				(typeof prevUser.mailMd5 === "string" ? prevUser.mailMd5 : ""),
		);

		const normalizedData = {
			...prevUser,
			...userData,
			avatar: normalizedAvatar,
		};

		const serialized = JSON.stringify(normalizedData);
		localStorage.setItem("WALINE_USER", serialized);
		localStorage.setItem("TOKEN", userData.token);
		if (userData.type === "administrator" || userData.type === "admin") {
			localStorage.setItem("WALINE_ADMIN_TOKEN", userData.token);
		} else {
			localStorage.removeItem("WALINE_ADMIN_TOKEN");
		}
		if (userData.display_name || userData.email || userData.url) {
			persistWalineCommentMeta({
				nickname: userData.display_name || "",
				email: userData.email || "",
				url: userData.url || "",
			});
		}
		dispatchWalineUserStorageEvent(serialized, prevValue);
	} catch {
		// Ignore storage limits
	}
}

export function syncChatUserToWalineStorage(user: ChatSessionUser): void {
	if (typeof localStorage === "undefined" || !user) return;
	try {
		const rawWaline = localStorage.getItem("WALINE_USER");
		let prevUser: Record<string, unknown> = {};
		if (rawWaline) {
			try {
				prevUser = JSON.parse(rawWaline);
			} catch {
				prevUser = {};
			}
		}
		const token =
			readStoredWalineToken() ||
			(typeof prevUser.token === "string" ? prevUser.token : "");
		if (!token && user.authType !== "waline") return;

		const normalizedAvatar = resolveWorkingAvatarUrl(
			user.avatar ||
				(typeof prevUser.avatar === "string" ? prevUser.avatar : ""),
			user.email || (typeof prevUser.email === "string" ? prevUser.email : ""),
			typeof prevUser.mailMd5 === "string" ? prevUser.mailMd5 : "",
		);

		const updatedWalineUser = {
			...prevUser,
			token: token || prevUser.token,
			display_name: user.name || prevUser.display_name || "",
			avatar: normalizedAvatar,
			url: user.url !== undefined ? user.url : prevUser.url || "",
			type: user.isAdmin ? "administrator" : prevUser.type || "guest",
		};

		const serialized = JSON.stringify(updatedWalineUser);
		if (serialized !== rawWaline) {
			localStorage.setItem("WALINE_USER", serialized);
			dispatchWalineUserStorageEvent(serialized, rawWaline);
		}
	} catch {
		// Ignore
	}
}

export function clearWalineAuth(): void {
	if (typeof localStorage === "undefined") return;
	try {
		const prevValue = localStorage.getItem("WALINE_USER");
		localStorage.removeItem("WALINE_USER");
		localStorage.removeItem("WALINE_ADMIN_TOKEN");
		localStorage.removeItem("TOKEN");
		const storedUser = readStoredChatUser();
		if (storedUser?.authType === "waline") {
			clearStoredChatUser();
		}
		dispatchWalineUserStorageEvent(null, prevValue);
	} catch {
		// Ignore
	}
}

export async function consumeUrlWalineToken(
	walineServerUrl: string,
): Promise<{ token: string } | null> {
	if (typeof window === "undefined") return null;
	let urlToken = "";
	try {
		const currentUrl = new URL(window.location.href);
		urlToken = currentUrl.searchParams.get("token")?.trim() || "";
		if (!urlToken) return null;
		currentUrl.searchParams.delete("token");
		window.history.replaceState(
			null,
			"",
			currentUrl.pathname +
				(currentUrl.searchParams.toString()
					? `?${currentUrl.searchParams.toString()}`
					: "") +
				currentUrl.hash,
		);
	} catch {
		return null;
	}

	try {
		localStorage.setItem("TOKEN", urlToken);
	} catch {
		// Ignore storage limits
	}

	const base = normalizeServerUrl(walineServerUrl);
	if (!base) {
		return { token: urlToken };
	}

	try {
		const resp = await fetch(`${base}/api/token`, {
			headers: { Authorization: `Bearer ${urlToken}` },
		});
		const payload = (await resp.json().catch(() => null)) as {
			errno?: number;
			data?: {
				display_name?: string;
				email?: string;
				type?: string;
				avatar?: string;
				url?: string;
				label?: string;
				objectId?: string | number;
				mailMd5?: string;
			};
		} | null;

		if (
			resp.ok &&
			payload &&
			payload.errno === 0 &&
			payload.data &&
			payload.data.objectId !== undefined
		) {
			persistWalineAuth({
				token: urlToken,
				display_name: payload.data.display_name,
				email: payload.data.email,
				type: payload.data.type,
				avatar: payload.data.avatar,
				url: payload.data.url,
				label: payload.data.label,
				objectId: payload.data.objectId,
				mailMd5: payload.data.mailMd5,
			});
			return { token: urlToken };
		}

		if (resp.status === 401 || (payload && payload.errno !== 0)) {
			clearWalineAuth();
			return null;
		}
	} catch {
		// Keep TOKEN so WS handshake or later fetch can still use it on transient network errors
	}

	return { token: urlToken };
}

export function readStoredGuestToken(): string {
	if (typeof localStorage === "undefined") return "";
	try {
		return localStorage.getItem(GUEST_TOKEN_STORAGE_KEY)?.trim() || "";
	} catch {
		return "";
	}
}

export function readWalineCommentMeta(): StoredGuestMeta {
	if (typeof localStorage === "undefined") {
		return { nickname: "", email: "", url: "" };
	}
	try {
		const raw = localStorage.getItem(WALINE_USER_META_KEY);
		if (!raw) return { nickname: "", email: "", url: "" };
		const parsed = JSON.parse(raw) as {
			nick?: unknown;
			mail?: unknown;
			link?: unknown;
		};
		return {
			nickname: typeof parsed.nick === "string" ? parsed.nick.trim() : "",
			email: typeof parsed.mail === "string" ? parsed.mail.trim() : "",
			url: typeof parsed.link === "string" ? parsed.link.trim() : "",
		};
	} catch {
		return { nickname: "", email: "", url: "" };
	}
}

export function persistWalineCommentMeta(meta: StoredGuestMeta): void {
	if (typeof localStorage === "undefined") return;
	try {
		const existing = readWalineCommentMeta();
		localStorage.setItem(
			WALINE_USER_META_KEY,
			JSON.stringify({
				nick: meta.nickname.trim() || existing.nickname,
				mail: meta.email.trim() || existing.email,
				link: meta.url.trim() || existing.url,
			}),
		);
	} catch {
		// Ignore
	}
}

export function persistGuestAuth(
	token: string,
	meta: StoredGuestMeta,
	options?: { skipCommentMeta?: boolean },
): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, token);
		localStorage.setItem(GUEST_EMAIL_STORAGE_KEY, JSON.stringify(meta));
		if (!options?.skipCommentMeta) {
			persistWalineCommentMeta(meta);
		}
	} catch {
		// Ignore
	}
}

export function clearGuestAuth(): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.removeItem(GUEST_TOKEN_STORAGE_KEY);
		const storedUser = readStoredChatUser();
		if (storedUser?.authType === "guest") {
			clearStoredChatUser();
		}
	} catch {
		// Ignore
	}
}

export function persistStoredChatUser(user: ChatSessionUser): void {
	if (typeof localStorage === "undefined") return;
	try {
		if (
			!user ||
			typeof user !== "object" ||
			typeof user.userKey !== "string" ||
			!user.userKey.trim() ||
			(user.authType !== "waline" && user.authType !== "guest")
		) {
			return;
		}
		localStorage.setItem(CHAT_SESSION_USER_KEY, JSON.stringify(user));
	} catch {
		// Ignore storage errors (quota, incognito, etc.)
	}
}

export function readStoredChatUser(): ChatSessionUser | null {
	if (typeof localStorage === "undefined") return null;
	try {
		const raw = localStorage.getItem(CHAT_SESSION_USER_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<ChatSessionUser>;
		if (
			parsed &&
			typeof parsed.userKey === "string" &&
			parsed.userKey.trim() &&
			(parsed.authType === "waline" || parsed.authType === "guest") &&
			typeof parsed.name === "string" &&
			parsed.name.trim()
		) {
			return parsed as ChatSessionUser;
		}
		return null;
	} catch {
		return null;
	}
}

export function clearStoredChatUser(): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.removeItem(CHAT_SESSION_USER_KEY);
	} catch {
		// Ignore
	}
}

export function readInitialCachedUser(): ChatSessionUser | null {
	if (typeof window === "undefined" || typeof localStorage === "undefined") {
		return null;
	}
	const currentAuth = resolveInitialAuth();
	if (!currentAuth) {
		clearStoredChatUser();
		return null;
	}

	const storedUser = readStoredChatUser();
	if (storedUser && storedUser.authType === currentAuth.kind) {
		return storedUser;
	}

	if (currentAuth.kind === "waline") {
		try {
			const rawWaline = localStorage.getItem("WALINE_USER");
			if (rawWaline) {
				const walineData = JSON.parse(rawWaline) as {
					token?: string;
					display_name?: string;
					email?: string;
					type?: string;
					avatar?: string;
					url?: string;
					label?: string;
					objectId?: string | number;
					mailMd5?: string;
				};
				const name =
					(typeof walineData.display_name === "string" &&
						walineData.display_name.trim()) ||
					"用户";
				const isAdmin =
					walineData.type === "administrator" || walineData.type === "admin";
				const rawAvatar =
					typeof walineData.avatar === "string" && walineData.avatar.trim()
						? walineData.avatar.trim()
						: "";
				return {
					userKey:
						walineData.objectId !== undefined
							? `waline:${walineData.objectId}`
							: "waline:me",
					authType: "waline",
					name,
					avatar: rawAvatar,
					url: typeof walineData.url === "string" ? walineData.url.trim() : "",
					badge: isAdmin
						? "站长"
						: (typeof walineData.label === "string" &&
								walineData.label.trim()) ||
							"用户",
					badgeType: isAdmin ? "host" : "accent",
					isAdmin,
					status: "",
					email:
						typeof walineData.email === "string" ? walineData.email.trim() : "",
				};
			}
		} catch {
			// Ignore
		}
	}

	if (currentAuth.kind === "guest") {
		const guestMeta = readStoredGuestMeta();
		if (guestMeta.nickname) {
			return {
				userKey: "guest",
				authType: "guest",
				name: guestMeta.nickname,
				avatar: guestMeta.email ? previewAvatarFromEmail(guestMeta.email) : "",
				url: guestMeta.url || "",
				badge: "访客",
				badgeType: "tag",
				isAdmin: false,
				status: "",
				email: guestMeta.email || "",
			};
		}
	}

	return null;
}

export function resolveCurrentUserEmail(user: ChatSessionUser | null): string {
	if (user?.email && typeof user.email === "string" && user.email.trim()) {
		return user.email.trim();
	}
	if (typeof localStorage === "undefined") return "";
	if (user?.authType === "waline") {
		try {
			const rawWaline = localStorage.getItem("WALINE_USER");
			if (rawWaline) {
				const parsed = JSON.parse(rawWaline) as { email?: unknown };
				if (typeof parsed.email === "string" && parsed.email.trim()) {
					return parsed.email.trim();
				}
			}
		} catch {
			// Ignore
		}
		const commentMeta = readWalineCommentMeta();
		if (commentMeta.email?.trim()) return commentMeta.email.trim();
	}
	if (user?.authType === "guest") {
		const guestMeta = readStoredGuestMeta();
		if (guestMeta.email?.trim()) return guestMeta.email.trim();
	}
	const fallbackMeta = readWalineCommentMeta();
	return fallbackMeta.email?.trim() || "";
}

export function readStoredGuestMeta(): StoredGuestMeta {
	if (typeof localStorage === "undefined") {
		return { nickname: "", email: "", url: "" };
	}
	const commentMeta = readWalineCommentMeta();
	try {
		const raw = localStorage.getItem(GUEST_EMAIL_STORAGE_KEY);
		if (!raw) return commentMeta;
		const parsed = JSON.parse(raw) as Partial<StoredGuestMeta>;
		return {
			nickname:
				(typeof parsed.nickname === "string" ? parsed.nickname.trim() : "") ||
				commentMeta.nickname,
			email:
				(typeof parsed.email === "string" ? parsed.email.trim() : "") ||
				commentMeta.email,
			url:
				(typeof parsed.url === "string" ? parsed.url.trim() : "") ||
				commentMeta.url,
		};
	} catch {
		return commentMeta;
	}
}

export function resolveInitialAuth(): {
	kind: "waline" | "guest";
	token: string;
} | null {
	const walineToken = readStoredWalineToken();
	if (walineToken) {
		return { kind: "waline", token: walineToken };
	}
	const guestToken = readStoredGuestToken();
	if (guestToken) {
		return { kind: "guest", token: guestToken };
	}
	return null;
}

export function buildWalineLoginUrl(walineServerUrl: string): string {
	const base = normalizeServerUrl(walineServerUrl);
	if (!base) return "";
	const redirect = typeof window !== "undefined" ? window.location.href : "";
	return `${base}/ui/login?lng=zh-CN${redirect ? `&redirect=${encodeURIComponent(redirect)}` : ""}`;
}

export function openWalineLoginPopup(
	walineServerUrl: string,
	onSuccess: (token: string) => void,
	onCancel?: () => void,
	onBlocked?: () => void,
): () => void {
	const base = normalizeServerUrl(walineServerUrl);
	const loginUrl = buildWalineLoginUrl(walineServerUrl);
	if (!base || !loginUrl) {
		onBlocked?.();
		onCancel?.();
		return () => {};
	}
	let walineOrigin = "";
	try {
		walineOrigin = new URL(base).origin;
	} catch {
		walineOrigin = "";
	}
	const initialToken = readStoredWalineToken();
	const width = 960;
	const height = 620;
	const left = Math.max(
		0,
		Math.floor((window.innerWidth - width) / 2 + (window.screenX || 0)),
	);
	const top = Math.max(
		0,
		Math.floor((window.innerHeight - height) / 2 + (window.screenY || 0)),
	);

	if (isMobileLikeBrowser()) {
		window.location.href = loginUrl;
		return () => {};
	}

	const popup = window.open(
		loginUrl,
		"waline_chat_login",
		`width=${width},height=${height},left=${left},top=${top},menubar=no,status=no,toolbar=no,scrollbars=yes,resizable=yes`,
	);

	if (!popup) {
		if (typeof navigator !== "undefined" && navigator.maxTouchPoints > 1) {
			window.location.href = loginUrl;
			return () => {};
		}
		onBlocked?.();
		onCancel?.();
		return () => {};
	}

	let finished = false;
	const cleanup = () => {
		window.removeEventListener("message", onMessage);
		window.removeEventListener("storage", onStorageOrVisible);
		document.removeEventListener("visibilitychange", onStorageOrVisible);
		window.clearInterval(pollTimer);
	};

	const checkStoredFallback = () => {
		if (finished) return false;
		const maybeToken = readStoredWalineToken();
		if (maybeToken && maybeToken !== initialToken) {
			finished = true;
			cleanup();
			try {
				if (!popup.closed) popup.close();
			} catch {
				// Ignore close failure
			}
			onSuccess(maybeToken);
			return true;
		}
		return false;
	};

	const onStorageOrVisible = () => {
		checkStoredFallback();
	};

	const onMessage = (event: MessageEvent) => {
		if (walineOrigin && event.origin !== walineOrigin) return;
		if (event.source && event.source !== popup) return;
		const payload = event.data as {
			type?: string;
			data?: {
				token?: string;
				display_name?: string;
				nick?: string;
				email?: string;
				type?: string;
				avatar?: string;
				url?: string;
				label?: string;
				objectId?: string | number;
				mailMd5?: string;
			};
		};
		if (
			payload &&
			typeof payload === "object" &&
			payload.type === "userInfo" &&
			payload.data?.token
		) {
			finished = true;
			cleanup();
			persistWalineAuth({
				token: payload.data.token,
				display_name: payload.data.display_name || payload.data.nick,
				email: payload.data.email,
				type: payload.data.type,
				avatar: payload.data.avatar,
				url: payload.data.url,
				label: payload.data.label,
				objectId: payload.data.objectId,
				mailMd5: payload.data.mailMd5,
			});
			try {
				if (!popup.closed) popup.close();
			} catch {
				// Ignore close failure
			}
			onSuccess(payload.data.token);
		}
	};

	window.addEventListener("message", onMessage);
	window.addEventListener("storage", onStorageOrVisible);
	document.addEventListener("visibilitychange", onStorageOrVisible);

	const pollTimer = window.setInterval(() => {
		if (checkStoredFallback()) return;
		if (popup.closed && !finished) {
			finished = true;
			cleanup();
			onCancel?.();
		}
	}, 600);

	return () => {
		finished = true;
		cleanup();
	};
}

export async function registerGuestSession(
	chatServerUrl: string,
	input: StoredGuestMeta & { room?: string; allowSplitGuest?: boolean },
): Promise<{
	ok: boolean;
	token?: string;
	user?: ChatSessionUser;
	error?: string;
	code?: string;
	allowSplitGuest?: boolean;
}> {
	const base = normalizeServerUrl(chatServerUrl);
	if (!base) {
		return { ok: false, error: "聊天室后端地址未配置" };
	}
	if (isTeaBridgeBase(base)) {
		// 本站 fnOS 桥接用 /api/enter 开座位，而不是参考站 chat-server 的 /api/auth/guest。
		try {
			const resp = await fetch(`${base}/api/enter`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					nick: input.nickname,
					email: input.email,
					website: input.url,
				}),
			});
			const data = (await resp.json()) as {
				ok?: boolean;
				token?: string;
				user?: { id?: string; nick?: string; avatar?: string; admin?: boolean };
				error?: string;
			};
			if (!resp.ok || !data.ok || !data.token) {
				return { ok: false, error: data.error || "访客认证失败" };
			}
			const user: ChatSessionUser = {
				userKey: String(data.user?.id || ""),
				authType: "guest",
				name: String(data.user?.nick || input.nickname),
				avatar: String(data.user?.avatar || ""),
				url: input.url || "",
				site: "本站",
				badge: "",
				badgeType: "tag",
				isAdmin: Boolean(data.user?.admin),
			};
			persistGuestAuth(data.token, {
				nickname: input.nickname,
				email: input.email,
				url: input.url,
			});
			persistStoredChatUser(user);
			return { ok: true, token: data.token, user };
		} catch {
			return { ok: false, error: "网络异常，无法连接聊天室服务端" };
		}
	}
	try {
		const resp = await fetch(`${base}/api/auth/guest`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
		});
		const data = (await resp.json()) as {
			ok?: boolean;
			token?: string;
			user?: ChatSessionUser;
			error?: string;
			code?: string;
			allowSplitGuest?: boolean;
		};
		if (!resp.ok || !data.ok || !data.token || !data.user) {
			return {
				ok: false,
				error: data.error || "访客认证失败",
				code: data.code,
				allowSplitGuest: resp.status === 403 ? false : data.allowSplitGuest,
			};
		}
		persistGuestAuth(
			data.token,
			{
				nickname: input.nickname,
				email: input.email,
				url: input.url,
			},
			{
				skipCommentMeta: Boolean(data.user.isolated || input.allowSplitGuest),
			},
		);
		return { ok: true, token: data.token, user: data.user };
	} catch {
		return { ok: false, error: "网络异常，无法连接聊天室服务端" };
	}
}
