/**
 * 本地调试入口：把 Node 的 http 请求转成 Web Request，复用同一份 handler。
 *   BRIDGE_TOKEN=xxx node chat-bridge/dev.mjs
 */
import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { handleRequest } from "./handler.mjs";
import { handleJukeHttp, handleJukeSocket } from "./juke/gateway.mjs";
import { attachJukeWebSocket } from "./juke/websocket.mjs";

const PORT = Number(process.env.PORT || 8787);
const env = { ...process.env };

// CYAPI 联调凭据不进源码仓库：优先读环境变量，其次读挂载目录里的 .cyapi-key。
// 容器把宿主 /vol1/1000/Docker/tea-bridge 挂到 /app，所以生产只需放一个 .cyapi-key 文件。
if (!env.CYAPI_KEY) {
	try {
		const keyPath = fileURLToPath(new URL("./.cyapi-key", import.meta.url));
		const key = readFileSync(keyPath, "utf8").trim();
		if (key) env.CYAPI_KEY = key;
	} catch (_) {}
}

// 桥接账号令牌同理可换专号：挂载目录放 .bridge-token 即覆盖容器 env 里的旧值
//（env 保留作后备）。桥接不再借站长的 @heyuan 挂常驻 /sync，
// 免得 Synapse 把「桥接在线」当成站长在线。
try {
	const tokenPath = fileURLToPath(new URL("./.bridge-token", import.meta.url));
	const fileToken = readFileSync(tokenPath, "utf8").trim();
	if (fileToken) env.BRIDGE_TOKEN = fileToken;
} catch (_) {}

const server = http.createServer(async (req, res) => {
		const chunks = [];
		for await (const chunk of req) chunks.push(chunk);

		const requestUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
		if (
			requestUrl.pathname.startsWith("/api/music/") ||
			requestUrl.pathname.startsWith("/api/playlists") ||
			requestUrl.pathname.startsWith("/api/juke/health")
		) {
			await handleJukeHttp(req, res, requestUrl, Buffer.concat(chunks));
			return;
		}

		const request = new Request(`http://${req.headers.host || "localhost"}${req.url}`, {
			method: req.method,
			headers: req.headers,
			body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
		});

		try {
			const response = await handleRequest(request, env);
			res.writeHead(response.status, Object.fromEntries(response.headers));
			// SSE 是长连接，不能 arrayBuffer() 等到流结束才回包，
			// 否则客户端会一直卡在首字节。直接把 ReadableStream 泵给 Node。
			if ((response.headers.get("content-type") || "").includes("text/event-stream")) {
				if (!response.body) {
					res.end();
					return;
				}
				const reader = response.body.getReader();
				req.on("close", () => { try { reader.cancel(); } catch (_) {} });
				(async () => {
					try {
						while (true) {
							const { done, value } = await reader.read();
							if (done) break;
							if (!res.write(Buffer.from(value))) {
								await Promise.race([
									new Promise((r) => res.once("drain", r)),
									new Promise((r) => res.once("close", r)),
								]);
							}
						}
					} catch (_) {
					} finally {
						try { res.end(); } catch (_) {}
					}
				})();
				return;
			}
			res.end(Buffer.from(await response.arrayBuffer()));
		} catch (err) {
			res.writeHead(500, { "Content-Type": "application/json" });
			res.end(JSON.stringify({ ok: false, error: String(err.message || err) }));
		}
});

attachJukeWebSocket(server, "/juke/ws", handleJukeSocket);

server.listen(PORT, "0.0.0.0", () => {
	console.log(`tea bridge dev server: http://127.0.0.1:${PORT}`);
	console.log(`juke gateway websocket: ws://127.0.0.1:${PORT}/juke/ws`);
	if (!env.BRIDGE_TOKEN) console.log("⚠️  BRIDGE_TOKEN 为空，接口会返回 500");
});
