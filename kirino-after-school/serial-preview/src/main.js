import "./tokens.css";
import { mount } from "svelte";
import { loadLocalFixture } from "./store.js";
import App from "./App.svelte";

const target = document.getElementById("app");
const fixture = loadLocalFixture(new URLSearchParams(window.location.search));

if (!fixture.ok) {
	// 缺数据时显式报错，绝不回落任何真实接口或线上房间
	target.innerHTML = `
		<main style="min-height:100dvh;display:grid;place-items:center;padding:24px;background:#FFF8E9;color:#292433;">
			<section style="max-width:460px;width:100%;background:#FFFEFA;border:3px solid #292433;border-radius:18px;padding:24px;box-shadow:5px 5px 0 #292433;">
				<p style="margin:0 0 8px;font-family:ui-monospace,monospace;font-size:12px;color:#7C7288;">LOCAL DEMO ERROR</p>
				<h1 style="margin:0 0 10px;font-size:22px;">本地样例未加载</h1>
				<p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#5C5368;">${fixture.reason}</p>
				<a href="/" style="display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;border:2px solid #292433;background:#FFC45D;color:#292433;font-weight:800;text-decoration:none;box-shadow:2px 2px 0 #292433;">回到正常本地演示</a>
			</section>
		</main>
	`;
} else {
	mount(App, { target });
}
