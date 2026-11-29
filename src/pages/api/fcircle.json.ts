import type { APIRoute } from "astro";

export const prerender = true;

/**
 * GET /api/fcircle.json
 *
 * 本站暂未配置友链朋友圈数据源；返回空数组让茶室分享面板正常降级，
 * 避免请求落到 404 的 index.html 上导致 JSON 解析报错。
 * 后续接入 fcircle 数据时，替换为真实的聚合结果即可。
 */
export const GET: APIRoute = async () =>
	new Response(JSON.stringify([]), {
		headers: {
			"Content-Type": "application/json; charset=utf-8",
		},
	});
