import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { compile as svelteCompile } from "svelte/compiler";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4399);
const HOST = "127.0.0.1";

const MIME_MAP = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".webp": "image/webp",
	".png": "image/png",
	".svg": "image/svg+xml; charset=utf-8",
	".json": "application/json; charset=utf-8",
};

// 严格的内容安全策略：只允许回环本地资源与内联数据，物理阻断外网请求
const CSP_HEADER = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob:",
	"font-src 'self' data:",
	"connect-src 'self'",
	"media-src 'self' blob:",
	"object-src 'none'",
	"base-uri 'self'",
	"frame-ancestors 'none'",
].join("; ");

const sveltePlugin = {
	name: "svelte-compiler",
	setup(build) {
		build.onLoad({ filter: /\.svelte$/ }, async (args) => {
			const source = await fs.promises.readFile(args.path, "utf8");
			const rel = path.relative(__dirname, args.path);
			const result = svelteCompile(source, {
				filename: rel,
				css: "external",
				generate: "client",
				dev: false,
			});
			const warnings = (result.warnings || []).filter(
				(w) => w.code !== "a11y_missing_attribute",
			);
			for (const w of warnings) {
				console.warn(`[svelte:${rel}] ${w.message}`);
			}
			const js = result.js.code;
			let contents = js;
			if (result.css?.code) {
				// 借助虚拟 CSS 模块让 esbuild 统一合并到 /app.css
				const id = `svelte-css:${Buffer.from(args.path).toString("base64url")}.css`;
				cssCache.set(id, result.css.code);
				contents = `import "${id}";\n${js}`;
			}
			return {
				contents,
				loader: "js",
				watchFiles: [args.path],
			};
		});

		build.onResolve({ filter: /^svelte-css:/ }, (args) => ({
			path: args.path,
			namespace: "svelte-virtual-css",
		}));

		build.onLoad({ filter: /.*/, namespace: "svelte-virtual-css" }, (args) => ({
			contents: cssCache.get(args.path) || "",
			loader: "css",
		}));
	},
};

const cssCache = new Map();
let bundleCache = { js: "", css: "", builtAt: 0 };

async function buildBundle() {
	cssCache.clear();
	const outdir = path.join(__dirname, ".mem-out");
	const result = await esbuild.build({
		entryPoints: [path.join(__dirname, "src", "main.js")],
		bundle: true,
		format: "esm",
		target: ["es2022"],
		outdir,
		write: false,
		sourcemap: false,
		minify: false,
		conditions: ["browser", "svelte", "import", "default"],
		plugins: [sveltePlugin],
		logLevel: "silent",
	});
	let js = "";
	let css = "";
	for (const file of result.outputFiles) {
		if (file.path.endsWith(".js")) js += file.text;
		if (file.path.endsWith(".css")) css += file.text;
	}
	bundleCache = { js, css, builtAt: Date.now() };
	return bundleCache;
}

// 仅在开发模式下于每次刷新 JS/CSS 时自动检查源文件 mtime，热更新零心智负担
let lastSourceMtime = 0;
async function getMaxMtime(dir) {
	let max = 0;
	const entries = await fs.promises.readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			max = Math.max(max, await getMaxMtime(full));
		} else {
			const stat = await fs.promises.stat(full);
			max = Math.max(max, stat.mtimeMs);
		}
	}
	return max;
}

let building = null;
async function ensureFreshBundle() {
	const mtime = await getMaxMtime(path.join(__dirname, "src"));
	if (!bundleCache.builtAt || mtime > lastSourceMtime) {
		if (!building) {
			building = buildBundle()
				.then(() => {
					lastSourceMtime = mtime;
				})
				.finally(() => {
					building = null;
				});
		}
		await building;
	}
	return bundleCache;
}

function send(res, status, contentType, body) {
	res.writeHead(status, {
		"Content-Type": contentType,
		"Content-Security-Policy": CSP_HEADER,
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
		"Referrer-Policy": "no-referrer",
	});
	res.end(body);
}

const server = http.createServer(async (req, res) => {
	try {
		const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
		const pathname = decodeURIComponent(url.pathname);

		if (pathname === "/favicon.ico" || pathname === "/favicon.svg") {
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#FFF8E9"/><g fill="#FF90B4" stroke="#292433" stroke-width="2" transform="rotate(18 16 16)"><rect x="4" y="8" width="24" height="6" rx="2"/><rect x="4" y="18" width="24" height="6" rx="2"/></g></svg>`;
			send(res, 200, "image/svg+xml; charset=utf-8", svg);
			return;
		}

		if (pathname === "/" || pathname === "/index.html") {
			const html = await fs.promises.readFile(
				path.join(__dirname, "index.html"),
				"utf8",
			);
			send(res, 200, MIME_MAP[".html"], html);
			return;
		}

		if (pathname === "/app.js") {
			const bundle = await ensureFreshBundle();
			send(res, 200, MIME_MAP[".js"], bundle.js);
			return;
		}

		if (pathname === "/app.css") {
			const bundle = await ensureFreshBundle();
			send(res, 200, MIME_MAP[".css"], bundle.css);
			return;
		}

		if (pathname.startsWith("/assets/")) {
			const safeName = path.basename(pathname);
			const target = path.join(__dirname, "assets", safeName);
			const realBase = path.join(__dirname, "assets") + path.sep;
			if (!path.resolve(target).startsWith(path.resolve(realBase))) {
				send(res, 403, "text/plain; charset=utf-8", "禁止访问");
				return;
			}
			try {
				const data = await fs.promises.readFile(target);
				const ext = path.extname(target).toLowerCase();
				send(res, 200, MIME_MAP[ext] || "application/octet-stream", data);
			} catch {
				send(res, 404, "text/plain; charset=utf-8", "本地资源不存在");
			}
			return;
		}

		send(res, 404, "text/plain; charset=utf-8", "未找到页面");
	} catch (err) {
		console.error("[serial-preview] 构建或响应出错：", err);
		send(
			res,
			500,
			"text/plain; charset=utf-8",
			`预览服务出错：${err?.message || err}`,
		);
	}
});

// 预热编译一次，确保启动即报告任何编译问题
ensureFreshBundle()
	.then(() => {
		server.listen(PORT, HOST, () => {
			console.log(`放学后茶会 · 名场面样片已就绪（仅回环、零外网）：`);
			console.log(`  http://${HOST}:${PORT}/`);
			console.log(`  缺数据测试：http://${HOST}:${PORT}/?missing-demo=1`);
			console.log(`按 Ctrl+C 停止服务。`);
		});
	})
	.catch((err) => {
		console.error("初始化编译失败：", err);
		process.exit(1);
	});
