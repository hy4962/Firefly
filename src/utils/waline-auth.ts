import { commentConfig } from "../config/commentConfig";
import type { GuestbookAuthUser } from "../types/guestbook-chat";

// Waline v3 uses VueUse storage: it also dispatches "storage" on the current tab.
const key = "WALINE_USER";
const server = commentConfig.waline?.serverURL ?? "";
const lang = commentConfig.waline?.lang ?? "zh-CN";
const redirectKey = "waline-login-return";

function userOf(value: unknown): GuestbookAuthUser | null {
	if (!value || typeof value !== "object") return null;
	const user = value as GuestbookAuthUser;
	if (
		typeof user.token !== "string" ||
		!user.token ||
		typeof user.display_name !== "string" ||
		!Number.isSafeInteger(user.objectId) ||
		user.objectId < 1 ||
		!["administrator", "guest"].includes(user.type)
	)
		return null;
	return user;
}

export function walineUser(): GuestbookAuthUser | null {
	try {
		return userOf(JSON.parse(localStorage.getItem(key) ?? "{}"));
	} catch {
		return null;
	}
}

export function setWalineUser(user: GuestbookAuthUser | null) {
	const oldValue = localStorage.getItem(key);
	const newValue = JSON.stringify(user ?? {});
	if (oldValue === newValue) return;
	localStorage.setItem(key, newValue);
	window.dispatchEvent(
		new StorageEvent("storage", {
			key,
			oldValue,
			newValue,
			storageArea: localStorage,
		}),
	);
}

export function watchWaline(change: (user: GuestbookAuthUser | null) => void) {
	let current = walineUser();
	const check = () => {
		const next = walineUser();
		if (JSON.stringify(next) === JSON.stringify(current)) return;
		current = next;
		change(next);
	};
	const stored = (event: StorageEvent) => {
		if (event.key === key || event.key === null) check();
	};
	window.addEventListener("storage", stored);
	window.addEventListener("pageshow", check);
	return () => {
		window.removeEventListener("storage", stored);
		window.removeEventListener("pageshow", check);
	};
}

// Web Storage is origin-scoped. When a reader follows a link to the other
// hostname, take them back to their signed-in host without copying credentials.
export function followWalineHost() {
	const host = location.hostname;
	if (!["0dm.cn", "www.0dm.cn"].includes(host)) return;
	const hint = () =>
		document.cookie.match(
			/(?:^|;\s*)waline_host=(www\.0dm\.cn|0dm\.cn)(?:;|$)/,
		)?.[1];
	const remember = (user: GuestbookAuthUser | null) => {
		if (!user && hint() !== host) return;
		document.cookie = `waline_host=${host}; Domain=0dm.cn; Path=/; Secure; SameSite=Lax; Max-Age=${user ? 2592000 : 0}`;
	};
	const follow = () => {
		const url = new URL(location.href);
		const other = hint();
		if (
			walineUser() ||
			!other ||
			other === host ||
			url.searchParams.has("token")
		)
			return;
		url.hostname = other;
		location.replace(url);
	};
	follow();
	remember(walineUser());
	watchWaline(remember);
	window.addEventListener("focus", follow);
}

async function verify(token: string) {
	const response = await fetch(new URL("api/token", server), {
		headers: { Authorization: `Bearer ${token}` },
		cache: "no-store",
		redirect: "error",
		signal: AbortSignal.timeout(12000),
	});
	if (!response.ok) throw Error("暂时无法连接 Waline，请稍后重试。");
	const { errno, data } = await response.json();
	const user = !errno && userOf({ ...data, token });
	if (!user) throw Error("Waline 登录已失效，请重新登录。");
	// Keep only the fields consumed by the comment client.
	const { display_name, email, url, avatar, objectId, type } = user;
	setWalineUser({ display_name, email, url, avatar, objectId, type, token });
}

export async function resumeWaline() {
	const url = new URL(location.href);
	const token = url.searchParams.get("token");
	if (!token) return;
	url.searchParams.delete("token");
	history.replaceState(history.state, "", url);
	const pending = sessionStorage.getItem(redirectKey);
	sessionStorage.removeItem(redirectKey);
	if (pending === url.pathname) await verify(token);
}

export async function loginWaline() {
	const url = new URL("ui/login", server);
	url.searchParams.set("lng", lang);
	// Waline also posts login results to the opener on mobile. A redirect alone
	// is not supported for every user role in the admin client.
	const popup = window.open(url, "_blank", "popup,width=980,height=680");
	if (!popup) {
		sessionStorage.setItem(redirectKey, location.pathname);
		url.searchParams.set("redirect", location.href);
		location.assign(url);
		return;
	}
	const token = await new Promise<string | null>((resolve) => {
		const finish = (result: string | null) => {
			window.removeEventListener("message", receive);
			clearInterval(timer);
			resolve(result);
		};
		const receive = (event: MessageEvent) => {
			if (event.origin !== url.origin || event.source !== popup) return;
			if (
				event.data?.type !== "userInfo" ||
				typeof event.data.data?.token !== "string"
			)
				return;
			finish(event.data.data.token);
			popup.close();
		};
		const timer = setInterval(() => {
			if (popup.closed) finish(null);
		}, 500);
		window.addEventListener("message", receive);
	});
	if (token) await verify(token);
}
