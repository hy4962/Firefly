/**
 * 本地 tea-bridge 协议适配层。
 *
 * 参考站 ChatApp 通过 WebSocket `/ws` 收发 packet；本站 fnOS 桥接使用
 * `/api/sync` 长轮询 + `/api/room` + `/api/send`。这里只替换指向本站桥接
 * 的 WebSocket 构造，其余连接（例如点歌台的 `/juke/ws`）仍走浏览器原生实现。
 */

const TEA_HOSTS = new Set(["tea.0dm.cn", "tea.9ll.uk"]);
const DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);
const isTeaHost = (hostname: string): boolean =>
	TEA_HOSTS.has(hostname) || DEV_HOSTS.has(hostname);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let nativeWebSocket: typeof WebSocket | null = null;

const IMAGE_MARKDOWN_RE = /!\[([^\]]*)\]\((https?:\/\/[^)\s]+|mxc:\/\/[^)\s]+)\)/g;

/** 把 Matrix 的 mxc:// 换成茶桥的 HTTP 代理地址，供 <img>/<video> 预览。 */
export function matrixMediaHttpUrl(mxcUrl: string, serverUrl: string): string {
	if (!/^mxc:\/\/[^\s/]+\/[^\s/]+$/.test(mxcUrl)) return "";
	return `${serverUrl.replace(/\/+$/, "")}/api/media?u=${encodeURIComponent(mxcUrl)}`;
}

/** 从预设图片或 /api/media?u=... 代理地址里还原 mxc://；普通外链返回空串。 */
export function mxcFromMediaUrl(raw: string): string {
	const value = String(raw || "").trim();
	if (/^mxc:\/\//.test(value)) return value;
	try {
		const href = typeof location !== "undefined" ? location.href : "https://example.invalid";
		const u = new URL(value, href).searchParams.get("u") || "";
		return /^mxc:\/\//.test(u) ? u : "";
	} catch {
		return "";
	}
}

/** 把 ChatApp 的 chat:send 包转成茶桥 /api/send 的请求体。 */
export function buildTeaSendBodies(packet: any): Array<Record<string, unknown>> {
	const attachments: any[] = Array.isArray(packet?.attachments) ? packet.attachments : [];
	const text = String(packet?.content || "");
	const replyTo = String(packet?.replyToUid || "");
	const threadRoot = String(packet?.threadRootUid || "");
	const txnId = String(packet?.txnId || "");
	const mentionIds = Array.isArray(packet?.mentionEntities)
		? packet.mentionEntities
				.map((entity: any) => String(entity?.userKey || ""))
				.filter((key: string) => /^@[^\s:]+:[^\s]+$/.test(key))
		: [];
	const bodies: Array<Record<string, unknown>> = [];
	// 从别处复制渲染好的图片时剪贴板可能只给 Markdown 文本。
	// 这里转成 m.image，别让其他 Matrix 客户端看到 ![]() 原文。
	const mdImages = [...text.matchAll(IMAGE_MARKDOWN_RE)]
		.map((m) => ({ raw: m[0], alt: m[1] || "图片", mxc: mxcFromMediaUrl(m[2]) }))
		.filter((img) => img.mxc);
	if (mdImages.length) {
		let caption = text;
		for (const img of mdImages) caption = caption.replace(img.raw, " ");
		caption = caption.replace(/\s+/g, " ").trim();
		mdImages.forEach((img, i) => {
			bodies.push({
				text: i === 0 ? caption : "",
				imageUrl: img.mxc,
				filename: img.alt,
				replyTo: i === 0 ? replyTo : "",
				threadRoot: i === 0 ? threadRoot : "",
				txnId: i === 0 ? txnId : "",
				mentions: i === 0 ? mentionIds : [],
			});
		});
		return bodies;
	}
	if (!attachments.length) {
		bodies.push({ text, replyTo, threadRoot, txnId, mentions: mentionIds });
		return bodies;
	}
	attachments.forEach((att, i) => {
		const first = i === 0;
		const mxc = mxcFromMediaUrl(String(att?.url || ""));
		const base = {
			text: first ? text : "",
			filename: String(att?.name || ""),
			replyTo: first ? replyTo : "",
			threadRoot: first ? threadRoot : "",
			txnId: first ? txnId : "",
			mentions: first ? mentionIds : [],
			info: {
				w: Number(att?.width) || 0,
				h: Number(att?.height) || 0,
				size: Number(att?.size) || 0,
				mimetype: String(att?.mimeType || ""),
			},
		};
		if (att?.type === "image" && mxc) {
			bodies.push({ ...base, imageUrl: mxc });
		} else if (att?.type === "video" && mxc) {
			bodies.push({ ...base, videoUrl: mxc });
		} else if (att?.type === "audio" && mxc) {
			bodies.push({ ...base, audioUrl: mxc });
		} else if (att?.type === "file" && mxc) {
			bodies.push({ ...base, fileUrl: mxc });
		} else {
			// HTTP attachments are still forwarded as a link rather than dropped.
			bodies.push({
				...base,
				text: [base.text, String(att?.url || "")].filter(Boolean).join("\n"),
			});
		}
	});
	return bodies;
}

function isTeaBridgeSocket(url: string): boolean {
	try {
		const u = new URL(url, typeof location === "undefined" ? "https://localhost/" : location.href);
		return isTeaHost(u.hostname) && /\/ws\/?$/.test(u.pathname);
	} catch {
		return false;
	}
}

/** 供 chatClient 判断是否需要走本地 tea-bridge 的认证接口。 */
export function isTeaBridgeBase(url: string): boolean {
	try {
		const u = new URL(url, typeof location === "undefined" ? "https://localhost/" : location.href);
		return isTeaHost(u.hostname);
	} catch {
		return false;
	}
}

function mapReactionMap(value: any): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	if (!Array.isArray(value)) return out;
	for (const item of value) {
		const key = String(item?.key || "").trim();
		if (!key) continue;
		const senders: string[] = Array.isArray(item?.senders)
			? item.senders.map((sender: unknown) => String(sender)).filter(Boolean)
			: [];
		out[key] = [...new Set<string>(senders)];
	}
	return out;
}

function mapMessage(m: any, id: number): any {
	const attachments = m.image
		? [{ url: m.image, width: m.imageW || 0, height: m.imageH || 0, type: "image", isSticker: Boolean(m.emoticon) }]
		: m.video
			? [{ url: m.video, thumbnailUrl: m.poster || "", width: m.videoInfo?.w || 0, height: m.videoInfo?.h || 0, type: "video" }]
			: m.audio
				? [{ url: m.audio, name: m.filename || "", size: m.fileInfo?.size || 0, duration: m.fileInfo?.duration || 0, type: "audio" }]
				: m.file
					? [{ url: m.file, name: m.filename || "", size: m.fileInfo?.size || 0, type: "file" }]
					: [];
	return {
		id,
		msgUid: String(m.id || `${m.ts}-${id}`),
		matrixEventId: String(m.id || ""),
		kind: m.kind === "poll" || m.poll ? "poll" : "user",
		msgType: "text",
		userKey: String(m.sender || ""),
		matrixSender: String(m.sender || ""),
		name: String(m.nick || m.sender || "茶友"),
		avatar: String(m.avatar || ""),
		url: "",
		site: String(m.site || ""),
		badge: "",
		badgeType: "tag",
		isAdmin: false,
		content: String(m.text || ""),
		attachments,
		createdAt: Number(m.ts) || Date.now(),
		reactions: mapReactionMap(m.reactions),
		replyTo: m.reply
			? {
					msgUid: String(m.reply.id || ""),
					userKey: "",
					name: String(m.reply.who || ""),
					content: String(m.reply.text || ""),
				}
			: null,
		threadRootUid: String(m.threadRoot || ""),
		...(m.poll
			? {
					poll: {
						question: String(m.poll.question || m.text || ""),
						answers: Array.isArray(m.poll.answers) ? m.poll.answers : [],
						maxSelections: Math.max(1, Number(m.poll.maxSelections) || 1),
						votes: m.poll.votes && typeof m.poll.votes === "object" ? m.poll.votes : {},
						ended: Boolean(m.poll.ended),
					},
				}
			: {}),
	};
}

function mapMember(m: any): any {
	return {
		userKey: String(m.id || ""),
		authType: "guest",
		name: String(m.nick || m.id || ""),
		avatar: String(m.avatar || ""),
		url: "",
		site: String(m.site || ""),
		badge: String(m.badge || ""),
		badgeType: "tag",
		isAdmin: false,
		status: "",
		bio: "",
		isFocused: false,
		online: Boolean(m.online),
	};
}

const EMPTY_MUSIC = {
	current: null,
	queue: [],
	rotationQueue: [],
	requesterOnline: false,
	voteCount: 0,
	voteThreshold: 3,
	serverTime: Date.now(),
};

function applyEdits(messages: any[], edits: any[]): any[] {
	if (!edits?.length) return messages;
	const byTarget = new Map(edits.map((edit) => [String(edit?.msgUid || ""), edit]));
	return messages.map((message) => {
		const edit = byTarget.get(String(message.msgUid || ""));
		return edit
			? {
					...message,
					content: String(edit.content || message.content || ""),
					isEdited: true,
					editedAt: Number(edit.editedAt || Date.now()),
					mentionKeys: Array.isArray(edit.mentionKeys) ? edit.mentionKeys : [],
				}
			: message;
	});
}

class TeaBridgeSocket extends EventTarget {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSING = 2;
	static readonly CLOSED = 3;

	readonly CONNECTING = 0;
	readonly OPEN = 1;
	readonly CLOSING = 2;
	readonly CLOSED = 3;

	readyState = 0;
	url: string;
	protocol = "";
	binaryType = "blob";
	onopen: ((event: Event) => void) | null = null;
	onmessage: ((event: MessageEvent) => void) | null = null;
	onclose: ((event: CloseEvent) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;

	private base: string;
	private room: string;
	private token = "";
	private since = "";
	// 首屏 /api/history 已经渲染到的最新时间点。首轮 sync 没有 since 时上游会回放
	// 最近 50 条时间线（安静时段能倒回两三个小时），这些旧消息只能用来补
	// 「历史缓存比实时流落后」的那一段，早于这个时间点的一律丢掉。
	private historyFloor = 0;
	private msgSeq = 0;
	private closed = false;
	private jukeSocket: WebSocket | null = null;
	// 点歌台 socket 还在 CONNECTING 时直接 send 会抛 InvalidStateError
	//（切房间 / 重连窗口里 chat 侧照样在推 music:* 包）。先入队，open 后补发。
	private jukeOutbox: string[] = [];
	private seenRedactions = new Set<string>();
	private pinnedKey = "";
	private typingSnapshot = "";
	private receiptSnapshot = "";
	private pollVotes = new Map<string, Record<string, string[]>>();
	constructor(url: string) {
		super();
		this.url = url;
		const u = new URL(url, typeof location === "undefined" ? "https://localhost/" : location.href);
		this.base = `${u.protocol === "wss:" ? "https" : "http"}://${u.host}`;
		this.room = u.searchParams.get("room") || "lobby";
		this.token = u.searchParams.get("token") || readStoredAuthToken();
		this.addEventListener("open", (e) => this.onopen?.(e));
		this.addEventListener("message", (e) => this.onmessage?.(e as MessageEvent));
		this.addEventListener("close", (e) => this.onclose?.(e as CloseEvent));
		this.addEventListener("error", (e) => this.onerror?.(e));
		this.openJukeSocket();
		// ChatEngine 在 new WebSocket() 返回后才挂 message 监听；
		// connect() 若同步命中缓存，room:init 会先于监听发出并被丢掉。
		// 推迟到微任务，确保首个快照一定有人接收。
		queueMicrotask(() => {
			if (!this.closed) void this.connect();
		});
	}

	private openJukeSocket() {
		if (!nativeWebSocket) return;
		this.jukeSocket?.close();
		// 新连接对应（可能）新房间，旧房间积压的包不能补发到新房间。
		this.jukeOutbox = [];
		const wsBase = this.base.replace(/^http/, "ws");
		// 带上 token：网关要靠它去 Matrix / 留言板核实站长身份，
		// 不带的话改轮播、改别人歌单这类站长操作一律被拒。
		const tokenQuery = this.token ? `&token=${encodeURIComponent(this.token)}` : "";
		const socket = new nativeWebSocket(
			`${wsBase}/juke/ws?room=${encodeURIComponent(this.backendRoomId())}${tokenQuery}`,
		);
		this.jukeSocket = socket;
		socket.addEventListener("open", () => {
			socket.send(
				JSON.stringify({
					type: "auth",
					user: this.readStoredUser(),
					token: this.token || undefined,
				}),
			);
			const pending = this.jukeOutbox;
			this.jukeOutbox = [];
			for (const payload of pending) {
				try {
					socket.send(payload);
				} catch {
					// 连接刚好又断了：丢掉这包，后续状态会由 music:state 全量刷新。
				}
			}
		});
		socket.addEventListener("message", (event) => {
			if (typeof event.data !== "string") return;
			try {
				const packet = JSON.parse(event.data);
				if (packet?.type?.startsWith("music:")) this.emit(this.mapJukeRoomIn(packet));
			} catch {
				// 非 JSON 心跳帧忽略。
			}
		});
	}

	private sendJuke(payload: string) {
		const socket = this.jukeSocket;
		if (!socket) return;
		if (socket.readyState === 1) {
			socket.send(payload);
			return;
		}
		// 0 = CONNECTING：排队等 open；CLOSING/CLOSED：直接丢，重连后靠全量同步。
		if (socket.readyState === 0 && this.jukeOutbox.length < 50) {
			this.jukeOutbox.push(payload);
		}
	}

	/** 茶室房间 id 与 juke 网关房间 id 不同：interconnect → lobby。 */
	private mapJukeRoomIn(packet: any): any {
		if (!packet || typeof packet !== "object") return packet;
		const backend = this.backendRoomId();
		if (String(packet.roomId || "") === backend && backend !== this.room) {
			return { ...packet, roomId: this.room };
		}
		return packet;
	}

	/** 发送点歌指令时把前端房间 id 还原成网关认识的 id。 */
	private mapJukeRoomOut(packet: any): any {
		if (!packet || typeof packet !== "object") return packet;
		if (String(packet.roomId || "") === this.room && this.room !== this.backendRoomId()) {
			return { ...packet, roomId: this.backendRoomId() };
		}
		return packet;
	}

	private backendRoomId(): string {
		return this.room === "interconnect" ? "lobby" : this.room;
	}

	private emit(packet: Record<string, unknown>) {
		if (this.closed) return;
		this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(packet) }));
	}

	private async getJson(path: string): Promise<any> {
		const res = await fetch(`${this.base}${path}`, { credentials: "omit", headers: this.authHeaders() });
		if (!res.ok) throw new Error(`${res.status} ${path}`);
		return res.json();
	}

	private authHeaders(): Record<string, string> {
		return this.token ? { Authorization: `Bearer ${this.token}` } : {};
	}

	private async connect() {
		try {
			// 不要让 /api/sync 卡住首屏：联邦房间的首次 sync 可能几十秒才回，
			// 先把 /api/history 的最近消息渲染出来，再开长轮询补增量。
			// 首屏只等聊天记录：/api/room 与 /api/pins 冷启动要翻联邦历史，
			// 以前 Promise.all 让三者里最慢的一个卡住首屏；现在成员、置顶、
			// 房间 meta 在首屏后用后台补丁补上，pollMembers 每 12 秒还会自愈。
			const cap = (p: Promise<any>, ms: number) =>
				Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
			const historyData = await cap(
				this.getJson(
					`/api/history?room=${encodeURIComponent(this.backendRoomId())}&limit=50`,
				).catch(() => null),
				7000,
			);
			if (this.closed) return;
			let self: any = null;
			if (this.token && typeof localStorage !== "undefined") {
				try {
					self = JSON.parse(localStorage.getItem("fireflyChatSessionUser") || "null");
				} catch {
					self = null;
				}
			}
			// localStorage 里存的聊天用户可能是旧账号（先访客入座、后又用留言板登录，
			// 或换过邮箱），发消息用的却是当前 token 的账号 —— userKey 对不上时，
			// 自己的消息会被判成「别人说的」，气泡全贴左边。
			// 桥接在 history / sync 外层回了 self.id（token 的真实身份），以它为准。
			let authorityId = String(historyData?.self?.id || "");
			let rawMessages = Array.isArray(historyData?.messages)
				? historyData.messages
				: [];
			let historyFallback = rawMessages.length > 0;
			let historyHasOlder = Boolean(historyData?.hasOlder);
			let syncEdits: any[] = [];
			// 历史接口也空时，再退回一次快速 sync；正常不会走到这里。
			if (rawMessages.length === 0) {
				const syncData = await this.getJson(
					`/api/sync?room=${encodeURIComponent(this.backendRoomId())}&timeout=1000&bootstrap=1`,
				).catch(() => null);
				this.since = String(syncData?.next || "");
				rawMessages = Array.isArray(syncData?.messages)
					? syncData.messages
					: [];
				syncEdits = Array.isArray(syncData?.edits) ? syncData.edits : [];
				authorityId = authorityId || String(syncData?.self?.id || "");
				historyFallback = false;
			}
			if (self && authorityId && String(self.userKey || "") !== authorityId) {
				self = { ...self, userKey: authorityId };
			}
			const messages = applyEdits(
				rawMessages.map((m: any) => mapMessage(m, ++this.msgSeq)),
				syncEdits,
			);
			// 记下首屏已经渲染到的时间点：首轮 sync 的回放要用它做闸门。
			this.historyFloor = Number(messages.at(-1)?.createdAt) || 0;
			for (const message of messages) {
				if (message.kind === "poll" && message.poll) {
					this.pollVotes.set(message.msgUid, message.poll.votes || {});
				}
			}
			this.readyState = this.OPEN;
			this.dispatchEvent(new Event("open"));
			this.emit({
				type: "room:init",
				roomId: this.room,
				self,
				messages,
				hasMoreHistory: historyFallback
					? historyHasOlder
					: messages.length >= 40,
				oldestHistoryId: messages[0]?.id || 0,
				members: [],
				observers: [],
				observerCount: 0,
				totalCount: 0,
				totalChatters: 0,
				pinnedUids: [],
				pinnedDetails: [],
				music: EMPTY_MUSIC,
				serverTime: Date.now(),
				topic: "",
				roomAvatar: "",
				matrixRoomName: "",
				roomMeta: undefined,
			});
			if (self && this.jukeSocket?.readyState === 1) {
				this.jukeSocket.send(
					JSON.stringify({ type: "auth", user: self, token: this.token || undefined }),
				);
			}
			void this.loadRoomMeta();
			void this.poll();
			void this.pollMembers();
		} catch (err) {
			this.readyState = this.CLOSED;
			this.dispatchEvent(new Event("error"));
			this.dispatchEvent(new CloseEvent("close", { code: 1006, reason: String(err), wasClean: false }));
		}
	}

	private async poll() {
		while (!this.closed) {
			try {
				const bootstrap = !this.since;
				const query = new URLSearchParams({
					room: this.backendRoomId(),
					// 首轮只取游标，别让长轮询把首屏后的增量拖住；
					// 拿到 since 后再切回 25s 长轮询。
					timeout: this.since ? "25000" : "1000",
				});
				if (this.since) query.set("since", this.since);
				const data = await this.getJson(`/api/sync?${query.toString()}`);
				if (data?.next) this.since = String(data.next);
				for (const m of data?.messages || []) {
					const message = mapMessage(m, ++this.msgSeq);
					// 没带 since 的那一轮拿回来的是整段回放（极限能到两三个小时前），
					// 当成「新消息」逐个塞进时间线就会在聊天中途凭空插进一堆旧消息。
					// 只留比首屏历史更新的部分：既挡掉回放，又能补上历史缓存落后的那一段。
					if (bootstrap && message.createdAt <= this.historyFloor) continue;
					if (
						message.kind === "poll" &&
						this.pollVotes.has(message.msgUid)
					) {
						this.pollVotes.set(message.msgUid, message.poll?.votes || {});
						this.emit({
							type: "chat:poll_updated",
							roomId: this.room,
							msgUid: message.msgUid,
							votes: message.poll?.votes || {},
							ended: Boolean(message.poll?.ended),
						});
					} else {
						if (message.kind === "poll") {
							this.pollVotes.set(message.msgUid, message.poll?.votes || {});
						}
						this.emit({
							type: "chat:message",
							roomId: this.room,
							message,
						});
					}
				}
				for (const [uid, reaction] of Object.entries(data?.reactions || {})) {
					this.emit({
						type: "chat:reaction_updated",
						roomId: this.room,
						msgUid: uid,
						reactions: mapReactionMap(reaction),
					});
				}
				for (const edit of data?.edits || []) {
					const msgUid = String(edit?.msgUid || "");
					if (!msgUid) continue;
					this.emit({
						type: "chat:edited",
						roomId: this.room,
						msgUid,
						content: String(edit.content || ""),
						editedAt: Number(edit.editedAt || Date.now()),
						mentionKeys: Array.isArray(edit.mentionKeys) ? edit.mentionKeys : [],
						mentionEntities: [],
					});
				}
				const typing = Array.isArray(data?.typing) ? data.typing.map(String) : [];
				const typingKey = typing.join("\u0000");
				if (typingKey !== this.typingSnapshot) {
					this.typingSnapshot = typingKey;
					this.emit({
						type: "chat:typing",
						roomId: this.room,
						users: typing,
					});
				}
				const receipts = data?.receipts && typeof data.receipts === "object"
					? data.receipts
					: {};
				const receiptKey = JSON.stringify(receipts);
				if (receiptKey !== this.receiptSnapshot) {
					this.receiptSnapshot = receiptKey;
					for (const [msgUid, value] of Object.entries(receipts)) {
						const readers = Array.isArray((value as any)?.readers)
							? (value as any).readers
							: [];
						for (const reader of readers) {
							this.emit({
								type: "chat:receipt_update",
								roomId: this.room,
								reader: {
									userKey: String(reader.id || reader.userKey || ""),
									name: String(reader.nick || reader.name || reader.id || "茶友"),
									avatar: String(reader.avatar || ""),
									msgUid,
									ts: Number(reader.ts || Date.now()),
								},
							});
						}
					}
				}
				for (const redaction of data?.redactions || []) {
					const msgUid = String(redaction?.id || "");
					if (!msgUid || this.seenRedactions.has(msgUid)) continue;
					this.seenRedactions.add(msgUid);
					this.emit({ type: "chat:recalled", roomId: this.room, msgUid });
				}
			} catch {
				await sleep(2000);
			}
			await sleep(120);
		}
	}

	// 首屏之后补齐房间成员、置顶与房间 meta：这些都能晚到，
	// 任何一个慢都不再拖住聊天记录的首屏。
	private async loadRoomMeta() {
		const cap = (p: Promise<any>, ms: number) =>
			Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
		const [roomData, pinData] = await Promise.all([
			cap(
				this.getJson(`/api/room?room=${encodeURIComponent(this.backendRoomId())}`).catch(
					() => null,
				),
				4000,
			),
			cap(
				this.getJson(`/api/pins?room=${encodeURIComponent(this.backendRoomId())}`).catch(
					() => ({ pins: [] }),
				),
				4000,
			),
		]);
		if (this.closed) return;
		if (roomData) {
			const members = Array.isArray(roomData.members) ? roomData.members.map(mapMember) : [];
			this.emit({
				type: "presence:update",
				roomId: this.room,
				members,
				observers: [],
				observerCount: 0,
				totalCount: Number(roomData.online || members.length || 0),
				totalChatters: Number(roomData.totalChatters || 0),
			});
			const desc = String(roomData.room?.desc || "");
			this.emit({ type: "chat:topic_update", roomId: this.room, topic: desc });
			this.emit({
				type: "chat:room_avatar_update",
				roomId: this.room,
				avatar: String(roomData.room?.avatar || ""),
			});
			this.emit({
				type: "chat:room_name_update",
				roomId: this.room,
				matrixRoomName: String(roomData.room?.name || ""),
			});
			this.emit({
				type: "chat:room_meta_update",
				roomId: this.room,
				roomMeta: {
					name: String(roomData.room?.name || this.room),
					subtitle: desc,
					avatar: String(roomData.room?.avatar || ""),
				},
			});
		}
		this.pinnedKey = this.emitPinned(pinData);
	}

	private emitPinned(pinData: any): string {
		const pinnedDetails = Array.isArray(pinData?.pins)
			? pinData.pins.map((message: any) => mapMessage(message, ++this.msgSeq))
			: [];
		const uids = pinnedDetails.map((message: any) => String(message.msgUid));
		this.emit({
			type: "chat:pinned_update",
			roomId: this.room,
			pinnedUids: uids,
			pinnedDetails,
		});
		return uids.join("|");
	}

	private async pollMembers() {
		while (!this.closed) {
			try {
				const data = await this.getJson(
					`/api/room?room=${encodeURIComponent(this.backendRoomId())}`,
				);
				const members = Array.isArray(data?.members) ? data.members.map(mapMember) : [];
				this.emit({
					type: "presence:update",
					roomId: this.room,
					members,
					observers: [],
					observerCount: 0,
					totalCount: Number(data?.online || members.length || 0),
					totalChatters: Number(data?.totalChatters || 0),
				});
			} catch {
				// 成员列表暂时拿不到时保留上一次快照。
			}
			// 置顶后台构建可能比首屏补丁晚完成：每 12 秒顺带校一次，
			// 名单变了才补发，避免无意义重渲染。
			try {
				const pinData = await this.getJson(
					`/api/pins?room=${encodeURIComponent(this.backendRoomId())}`,
				);
				const probe = (Array.isArray(pinData?.pins) ? pinData.pins : [])
					.map((p: any) => String(p.id || ""))
					.join("|");
				if (probe !== this.pinnedKey) {
					this.pinnedKey = this.emitPinned(pinData);
				}
			} catch {
				// 置顶拿不到时保留上一次快照。
			}
			await sleep(12_000);
		}
	}

	send(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
		if (this.closed || typeof data !== "string") return;
		let packet: any;
		try {
			packet = JSON.parse(data);
		} catch {
			return;
		}
		switch (packet?.type) {
			case "chat:send": {
				let queue = Promise.resolve();
				const send = (body: Record<string, unknown>) => {
					queue = queue.then(() => this.post("/api/send", body));
				};
				for (const body of buildTeaSendBodies(packet)) send(body);
				break;
			}
			case "chat:typing":
				void this.post("/api/typing", {
					active: Boolean(packet.isTyping ?? packet.typing),
				});
				break;
			case "chat:receipt":
			case "chat:mark_read":
				if (packet.msgUid) {
					void this.post("/api/receipt", {
						eventId: String(packet.msgUid),
					});
				}
				break;
			case "chat:reaction":
				void this.post("/api/reaction", {
					eventId: String(packet.msgUid || ""),
					key: String(packet.key || packet.emoji || ""),
				});
				break;
			case "chat:load_history":
				void this.loadHistory(packet);
				break;
			case "chat:recall":
			case "chat:delete":
				void this.recallMessage(String(packet.msgUid || ""));
				break;
			case "chat:edit":
				void this.editMessage(packet);
				break;
			case "chat:pin":
				void this.pinMessage(packet);
				break;
			case "chat:poll_create":
				void this.createPoll(packet);
				break;
			case "chat:poll_vote":
				void this.votePoll(packet);
				break;
			case "chat:poll_end":
				void this.endPoll(packet);
				break;
			case "chat:set_topic":
			case "chat:set_room_name":
			case "chat:set_room_avatar":
			case "chat:set_room_join_rule":
			case "chat:set_room_history_visibility":
			case "chat:set_room_guest_access":
			case "chat:set_room_canonical_alias":
			case "chat:set_room_power_levels":
				void this.roomAction(packet);
				break;
			case "auth:update_profile":
				void this.updateProfile(packet);
				break;
			case "auth:sync": {
				const token = String(packet?.token || "").trim();
				if (token) this.token = token;
				const user = this.readStoredUser();
				if (this.jukeSocket?.readyState === 1) {
					this.jukeSocket.send(
						JSON.stringify({ type: "auth", user, token: this.token || undefined }),
					);
				}
				this.emit({
					type: "auth:result",
					user,
					roomId: this.room,
				});
				break;
			}
			case "auth:logout":
				this.token = "";
				this.emit({ type: "auth:result", user: null });
				break;
			case "room:switch":
				this.room = String(packet.roomId || "lobby");
				this.since = "";
				this.msgSeq = 0;
				this.pinnedKey = "";
				this.seenRedactions.clear();
				this.typingSnapshot = "";
				this.receiptSnapshot = "";
				this.pollVotes.clear();
				this.openJukeSocket();
				void this.connect();
				break;
			default:
				// 点歌台包交给本地 juke 网关，其余（presence:audio 等）无需转发。
				if (typeof packet?.type === "string" && packet.type.startsWith("music:")) {
					this.sendJuke(JSON.stringify(this.mapJukeRoomOut(packet)));
				}
				break;
		}
	}

	private async loadHistory(packet: any) {
		const beforeUid = String(packet?.beforeUid || "");
		if (!beforeUid) {
			this.emit({
				type: "chat:history_batch",
				roomId: this.room,
				messages: [],
				hasMoreHistory: false,
			});
			return;
		}
		try {
			const query = new URLSearchParams({
				room: this.backendRoomId(),
				event: beforeUid,
			});
			const data = await this.getJson(`/api/around?${query.toString()}`);
			const beforeCreatedAt = Number(packet?.beforeCreatedAt || 0);
			const seen = new Set<string>();
			const messages = (Array.isArray(data?.messages) ? data.messages : [])
				.map((message: any) => mapMessage(message, ++this.msgSeq))
				.filter((message: any) => {
					if (!message.msgUid || seen.has(message.msgUid)) return false;
					seen.add(message.msgUid);
					return !beforeCreatedAt || message.createdAt < beforeCreatedAt;
				});
			this.emit({
				type: "chat:history_batch",
				roomId: this.room,
				messages,
				hasMoreHistory: Boolean(data?.hasOlder),
				oldestHistoryId: messages[0]?.id || 0,
			});
		} catch {
			this.emit({
				type: "chat:history_batch",
				roomId: this.room,
				messages: [],
				hasMoreHistory: false,
			});
		}
	}

	private async recallMessage(msgUid: string) {
		if (!msgUid) return;
		await this.post("/api/recall", { eventId: msgUid });
	}

	private async editMessage(packet: any) {
		const msgUid = String(packet?.msgUid || "");
		const content = String(packet?.content || "");
		if (!msgUid || !content.trim()) return;
		try {
			const data = await this.postJson("/api/edit", {
				eventId: msgUid,
				content,
			});
			if (!data?.ok) return;
			this.emit({
				type: "chat:edited",
				roomId: this.room,
				msgUid,
				content,
				editedAt: Number(data.editedAt || Date.now()),
				mentionKeys: packet?.mentionEntities?.map(
					(entity: any) => String(entity?.userKey || ""),
				) ?? [],
				mentionEntities: packet?.mentionEntities ?? [],
			});
		} catch {
			// The Matrix edit endpoint is optional; keep the composer usable on failure.
		}
	}

	private async pinMessage(packet: any) {
		const msgUid = String(packet?.msgUid || "");
		if (!msgUid) return;
		try {
			const data = await this.postJson("/api/pin", {
				eventId: msgUid,
				unpin: Boolean(packet?.unpin),
			});
			if (!data?.ok) return;
			this.emit({
				type: "chat:pinned_update",
				roomId: this.room,
				pinnedUids: Array.isArray(data.pinnedUids) ? data.pinnedUids : [],
			});
		} catch {
			// Ignore transient failures; a later sync snapshot will restore the room state.
		}
	}

	private async createPoll(packet: any) {
		const question = String(packet?.question || "").trim();
		const answers = Array.isArray(packet?.answers)
			? packet.answers.map((answer: unknown) => String(answer || "").trim()).filter(Boolean)
			: [];
		if (!question || answers.length < 2) return;
		try {
			const data = await this.postJson("/api/poll/create", {
				question,
				answers,
				maxSelections: Number(packet?.maxSelections) || 1,
			});
			const user = this.readStoredUser();
			const poll = {
				question: String(data?.question || question),
				answers: Array.isArray(data?.answers) ? data.answers : [],
				maxSelections: Math.max(1, Number(data?.maxSelections) || 1),
				votes: {},
				ended: false,
			};
			const message = {
				id: ++this.msgSeq,
				msgUid: String(data?.id || ""),
				matrixEventId: String(data?.id || ""),
				kind: "poll",
				msgType: "text",
				userKey: String(user?.userKey || ""),
				matrixSender: String(user?.userKey || ""),
				name: String(user?.name || "茶友"),
				avatar: String(user?.avatar || ""),
				url: String(user?.url || ""),
				site: String(user?.site || ""),
				badge: String(user?.badge || ""),
				badgeType: String(user?.badgeType || "tag"),
				isAdmin: Boolean(user?.isAdmin),
				content: poll.question,
				attachments: [],
				createdAt: Number(data?.ts || Date.now()),
				reactions: {},
				poll,
			};
			this.pollVotes.set(message.msgUid, {});
			this.emit({ type: "chat:message", roomId: this.room, message });
		} catch {
			this.emit({
				type: "error",
				code: "POLL_CREATE_FAILED",
				message: "投票没有创建成功，请稍后重试",
			});
		}
	}

	private async votePoll(packet: any) {
		const pollUid = String(packet?.pollUid || "");
		const answerId = String(packet?.answerId || "");
		if (!pollUid || !answerId) return;
		try {
			await this.postJson("/api/poll/vote", { pollUid, answerId });
			const user = this.readStoredUser();
			const votes = { ...(this.pollVotes.get(pollUid) || {}) };
			for (const [key, users] of Object.entries(votes)) {
				votes[key] = users.filter((key) => key !== user?.userKey);
			}
			votes[answerId] = [
				...(votes[answerId] || []),
				String(user?.userKey || ""),
			].filter(Boolean);
			this.pollVotes.set(pollUid, votes);
			this.emit({
				type: "chat:poll_updated",
				roomId: this.room,
				msgUid: pollUid,
				votes,
				ended: false,
			});
		} catch {
			this.emit({
				type: "error",
				code: "POLL_VOTE_FAILED",
				message: "投票没有提交成功，请重试",
			});
		}
	}

	private async endPoll(packet: any) {
		const pollUid = String(packet?.pollUid || "");
		if (!pollUid) return;
		try {
			await this.postJson("/api/poll/end", { pollUid });
			this.emit({
				type: "chat:poll_updated",
				roomId: this.room,
				msgUid: pollUid,
				votes: this.pollVotes.get(pollUid) || {},
				ended: true,
			});
		} catch {
			this.emit({
				type: "error",
				code: "POLL_END_FAILED",
				message: "结束投票失败，请重试",
			});
		}
	}

	private async roomAction(packet: any) {
		const requestId = String(packet?.requestId || "");
		try {
			const data = await this.postJson("/api/room/action", {
				action: packet?.type,
				topic: packet?.topic,
				roomName: packet?.roomName,
				avatar: packet?.avatar,
				joinRule: packet?.joinRule,
				historyVisibility: packet?.historyVisibility,
				guestAccess: packet?.guestAccess,
				canonicalAlias: packet?.canonicalAlias,
				altAliases: packet?.altAliases,
				patch: packet?.patch,
			});
			this.emit({
				type: "chat:room_action_result",
				requestId,
				action: packet?.type,
				ok: Boolean(data?.ok),
				roomId: this.room,
			});
			if (packet?.type === "chat:set_topic") {
				this.emit({ type: "chat:topic_update", roomId: this.room, topic: String(packet.topic || "") });
			} else if (packet?.type === "chat:set_room_name") {
				this.emit({
					type: "chat:room_name_update",
					roomId: this.room,
					matrixRoomName: String(packet.roomName || ""),
				});
			} else if (packet?.type === "chat:set_room_avatar") {
				this.emit({
					type: "chat:room_avatar_update",
					roomId: this.room,
					avatar: String(packet.avatar || ""),
				});
			}
		} catch (error) {
			this.emit({
				type: "chat:room_action_result",
				requestId,
				action: packet?.type,
				ok: false,
				error: error instanceof Error ? error.message : "房间设置更新失败",
				roomId: this.room,
			});
		}
	}

	private async updateProfile(packet: any) {
		const stored = this.readStoredUser();
		const requestId = String(packet?.requestId || "");
		const nick = String(packet?.nickname || stored?.name || "").trim();
		if (!nick) {
			if (requestId) {
				this.emit({
					type: "auth:status_result",
					requestId,
					stage: "save_failed",
				});
			}
			this.emit({ type: "auth:profile_result", ok: false, error: "昵称不能为空" });
			return;
		}
		// 头像要分清「没打算改」和「主动清空」：packet 里带了 avatar 键就照它走，
		// 哪怕空串；否则沿用本地。以前用 `||` 兜底，清空头像永远清不掉。
		const avatarInput =
			Boolean(packet) && Object.hasOwn(packet, "avatar")
				? String(packet.avatar || "")
				: String(stored?.avatar || "");
		try {
			const data = await this.postJson("/api/profile", {
				nick,
				signature: String(packet?.bio || stored?.bio || ""),
				website: String(packet?.url || stored?.url || ""),
				...(Boolean(packet) && Object.hasOwn(packet, "avatar")
					? { avatarUrl: avatarInput }
					: {}),
				status: String(packet?.status || stored?.status || ""),
				emailNotify: Boolean(packet?.notifyEmail ?? stored?.notifyEmail),
			});
			if (!data?.ok) throw new Error(String(data?.error || "profile update failed"));
			if (requestId) {
				this.emit({
					type: "auth:status_result",
					requestId,
					stage: "saved",
				});
				this.emit({
					type: "auth:status_result",
					requestId,
					stage: "synced",
				});
			}
			// 后端只在真的动过头像时才回 avatar；没回就用本地值，别拿空串把头像抹了。
			const avatarFromServer =
				data?.user && Object.hasOwn(data.user, "avatar")
					? String(data.user.avatar || "")
					: String(avatarInput || "");
			const user = {
				...stored,
				userKey: String(data?.user?.id || stored?.userKey || ""),
				name: String(data?.user?.nick || nick),
				avatar: avatarFromServer,
				url: String(packet?.url || stored?.url || ""),
				bio: String(packet?.bio || stored?.bio || ""),
				status: String(data?.user?.status || packet?.status || stored?.status || ""),
			};
			this.emit({ type: "auth:result", user, roomId: this.room });
			this.emit({ type: "auth:profile_result", ok: true });
		} catch (error) {
			const message =
				error instanceof Error && error.message && error.message !== "profile update failed"
					? error.message
					: "资料没保存上，稍后再试";
			if (requestId) {
				this.emit({
					type: "auth:status_result",
					requestId,
					stage: "save_failed",
				});
			}
			this.emit({ type: "auth:profile_result", ok: false, error: message });
		}
	}

	private readStoredUser(): any {
		if (typeof localStorage === "undefined") return null;
		try {
			return JSON.parse(localStorage.getItem("fireflyChatSessionUser") || "null");
		} catch {
			return null;
		}
	}

	private async postJson(path: string, body: Record<string, unknown>): Promise<any> {
		const query = new URLSearchParams({ room: this.backendRoomId() });
		const response = await fetch(`${this.base}${path}?${query.toString()}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...this.authHeaders() },
			credentials: "omit",
			body: JSON.stringify(body),
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok || data?.ok === false) {
			throw new Error(String(data?.error || `${response.status} ${path}`));
		}
		return data;
	}

	private async post(path: string, body: Record<string, unknown>) {
		try {
			await this.postJson(path, body);
		} catch {
			// 发送失败由随后到达的 sync 结果体现，这里不打断 UI。
		}
	}

	close(code = 1000, reason = "") {
		if (this.closed) return;
		this.closed = true;
		this.readyState = this.CLOSED;
		this.jukeSocket?.close();
		this.dispatchEvent(new CloseEvent("close", { code, reason, wasClean: true }));
	}
}

function readStoredAuthToken(): string {
	if (typeof localStorage === "undefined") return "";
	try {
		const guest = localStorage.getItem("fireflyChatGuestToken")?.trim() || "";
		if (guest) return guest;
		const raw = localStorage.getItem("WALINE_USER");
		if (!raw) return "";
		const user = JSON.parse(raw);
		return typeof user?.token === "string" ? user.token.trim() : "";
	} catch {
		return "";
	}
}

export function installTeaBridge(): void {
	if (typeof window === "undefined") return;
	const globals = window as unknown as { WebSocket: typeof WebSocket };
	const native = globals.WebSocket;
	if ((native as any)?.__teaBridgePatched) return;
	nativeWebSocket = native;
	const patched = function (url: string, protocols?: string | string[]) {
		if (isTeaBridgeSocket(url)) return new TeaBridgeSocket(url);
		return protocols ? new native(url, protocols) : new native(url);
	} as unknown as typeof WebSocket;
	Object.assign(patched, {
		CONNECTING: 0,
		OPEN: 1,
		CLOSING: 2,
		CLOSED: 3,
		__teaBridgePatched: true,
	});
	globals.WebSocket = patched;
}
