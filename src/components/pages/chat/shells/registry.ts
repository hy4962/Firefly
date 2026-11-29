import type { Component } from "svelte";
import DefaultChatShell from "./DefaultChatShell.svelte";
import FocusChatShell from "./FocusChatShell.svelte";

export type ChatShellComponent = Component<Record<string, never>>;

const shellRegistry: Map<string, ChatShellComponent> = new Map<
	string,
	ChatShellComponent
>([
	["default", DefaultChatShell as ChatShellComponent],
	["focus", FocusChatShell as ChatShellComponent],
]);

/**
 * 注册自定义布局外壳组件（配合 registerChatLayoutPreset 使用，即可一键切换整套 UI 壳）。
 */
export function registerChatShell(
	id: string,
	component: ChatShellComponent,
): void {
	const clean = id.trim();
	if (!clean) return;
	shellRegistry.set(clean, component);
}

/**
 * 按当前 layoutPreset 解析要渲染的布局外壳；未命中时安全回退至 default。
 */
export function resolveChatShell(id: string): ChatShellComponent {
	return (
		shellRegistry.get(id) ??
		shellRegistry.get("default") ??
		(DefaultChatShell as ChatShellComponent)
	);
}

export function getRegisteredShellIds(): string[] {
	return Array.from(shellRegistry.keys());
}
