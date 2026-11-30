import { readStoredGuestToken, readStoredWalineToken } from "./auth";
import { normalizeServerUrl } from "./format";

export async function uploadChatImage(
	file: File,
	walineServerUrl: string,
): Promise<{ url: string }> {
	const base = normalizeServerUrl(walineServerUrl);
	if (!base) {
		throw new Error("未配置图片上传服务");
	}
	const allowedTypes = new Set([
		"image/jpeg",
		"image/png",
		"image/webp",
		"image/gif",
		"image/avif",
	]);
	if (!allowedTypes.has(file.type.toLowerCase())) {
		throw new Error("仅支持 JPG / PNG / WebP / GIF / AVIF 图片");
	}

	if (file.size > 5 * 1024 * 1024) {
		throw new Error("图片超过 5MB 限制");
	}

	const formData = new FormData();
	formData.append("file", file);

	const headers: Record<string, string> = {};
	const token = readStoredWalineToken();
	if (token) {
		headers.Authorization = `Bearer ${token}`;
	}

	const resp = await fetch(`${base}/api/upload`, {
		method: "POST",
		headers,
		body: formData,
	});
	const data = (await resp.json()) as {
		errno?: number;
		errmsg?: string;
		data?: { url?: string };
	};
	if (!resp.ok || data.errno !== 0 || !data.data?.url) {
		throw new Error(data.errmsg || "图片上传失败");
	}
	return { url: data.data.url };
}

export async function uploadChatMedia(
	file: File,
	chatServerUrl: string,
	customToken?: string,
): Promise<{
	url: string;
	name: string;
	size: number;
	type: "image" | "audio" | "video" | "file";
}> {
	const base = normalizeServerUrl(chatServerUrl);
	if (!base) {
		throw new Error("未配置多媒体上传服务");
	}

	if (file.size > 100 * 1024 * 1024) {
		throw new Error("文件大小超过 100MB 限制");
	}

	const token = customToken?.trim() || readStoredWalineToken();
	const headers: Record<string, string> = {
		"Content-Type": file.type || "application/octet-stream",
	};
	if (token) {
		headers.Authorization = `Bearer ${token}`;
	}

	const queryParam = token ? `&token=${encodeURIComponent(token)}` : "";
	const resp = await fetch(
		`${base}/api/upload?name=${encodeURIComponent(file.name)}${queryParam}`,
		{
			method: "POST",
			headers,
			body: file,
		},
	);

	const data = (await resp.json()) as {
		ok?: boolean;
		error?: string;
		url?: string;
		name?: string;
		size?: number;
		type?: "image" | "audio" | "video" | "file";
		data?: {
			url: string;
			name: string;
			size: number;
			type: "image" | "audio" | "video" | "file";
		};
	};

	const uploaded = data.data ?? data;
	if (!resp.ok || !data.ok || !uploaded.url) {
		throw new Error(data.error || "文件上传失败");
	}

	return {
		url: uploaded.url,
		name: uploaded.name || file.name,
		size: uploaded.size || file.size,
		type:
			uploaded.type ||
			(file.type.startsWith("image/")
				? "image"
				: file.type.startsWith("video/")
					? "video"
					: file.type.startsWith("audio/")
						? "audio"
						: "file"),
	};
}

export async function uploadChatAvatar(
	blob: Blob,
	chatServerUrl: string,
	auth?: { kind: "waline" | "guest"; token: string } | null,
): Promise<{ url: string }> {
	const base = normalizeServerUrl(chatServerUrl);
	if (!base) {
		throw new Error("未配置头像上传服务");
	}
	if (blob.size > 2 * 1024 * 1024) {
		throw new Error("头像图片超过 2MB 限制");
	}
	const token =
		auth?.token?.trim() || readStoredWalineToken() || readStoredGuestToken();
	if (!token) {
		throw new Error("请先登录后再上传头像");
	}
	const headers: Record<string, string> = {
		"Content-Type": blob.type || "image/webp",
		Authorization: `Bearer ${token}`,
	};
	// 不要加 X-Auth-Kind：桥接上传只认 Authorization；
	// 多一个自定义头会触发额外预检，旧后端没放行时浏览器只报 Failed to fetch。
	const resp = await fetch(`${base}/api/avatar/upload`, {
		method: "POST",
		headers,
		body: blob,
	});
	const data = (await resp.json()) as {
		ok?: boolean;
		error?: string;
		url?: string;
		data?: { url?: string };
	};
	const avatarUrl = data.data?.url || data.url;
	if (!resp.ok || !data.ok || !avatarUrl) {
		throw new Error(data.error || "头像上传失败");
	}
	return { url: avatarUrl };
}
