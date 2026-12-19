// 真实回复星座的几何投影与时间跨度弧线（仅基于真实 replyTo，绝不编造连线）

import { daysBetween } from "./store.js";

// 将 A1..A4 优雅地排布在夜空中央留白处（兼顾宽屏和 360px 窄屏）
export function layoutConstellation(messages, width, height) {
	if (!width || !height || !messages.length) {
		return { nodes: [], edges: [] };
	}

	const isNarrow = width < 640;
	// 预留底部千叶屋脊与上方月牙安全区，把最舒展的弧线留给 32 天距离
	const slotMap = {
		A1: isNarrow ? { rx: 0.19, ry: 0.54 } : { rx: 0.21, ry: 0.50 },
		A2: isNarrow ? { rx: 0.28, ry: 0.24 } : { rx: 0.32, ry: 0.27 },
		A3: isNarrow ? { rx: 0.78, ry: 0.34 } : { rx: 0.69, ry: 0.35 },
		A4: isNarrow ? { rx: 0.75, ry: 0.62 } : { rx: 0.81, ry: 0.57 },
	};

	const byId = new Map(messages.map((m) => [m.id, m]));
	const nodes = messages.map((m, idx) => {
		const fallbackRx = 0.22 + ((idx * 0.19) % 0.6);
		const fallbackRy = 0.28 + ((idx * 0.17) % 0.34);
		const slot = slotMap[m.id] || { rx: fallbackRx, ry: fallbackRy };
		return {
			id: m.id,
			message: m,
			x: Math.round(width * slot.rx),
			y: Math.round(height * slot.ry),
			isRoot: !m.replyTo || !byId.has(m.replyTo),
			index: idx,
		};
	});

	const nodeById = new Map(nodes.map((n) => [n.id, n]));
	const edges = [];

	for (const node of nodes) {
		const targetId = node.message.replyTo;
		if (!targetId || !nodeById.has(targetId) || targetId === node.id) continue;
		const from = nodeById.get(targetId);
		const days = daysBetween(from.message.ts, node.message.ts);
		const dx = node.x - from.x;
		const dy = node.y - from.y;
		const dist = Math.hypot(dx, dy);
		// 跨越天数越多，光弦越温柔上扬，形成能一眼感知「32 天回声」的抛物弧线
		const lift = days >= 1 ? Math.min(92, dist * 0.22 + 28) : Math.min(24, dist * 0.08);
		const nx = -dy / (dist || 1);
		const ny = dx / (dist || 1);
		const sign = ny <= 0 ? 1 : -1;
		const cx = (from.x + node.x) / 2 + nx * lift * sign * (days >= 1 ? 1 : 0.45);
		const cy = (from.y + node.y) / 2 - Math.abs(ny * lift * 0.65) - (days >= 1 ? 34 : 8);
		const d = `M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${node.x} ${node.y}`;
		// 二次贝塞尔 t=0.5 中点坐标，用来悬停低调的「32d」标牌
		const midX = 0.25 * from.x + 0.5 * cx + 0.25 * node.x;
		const midY = 0.25 * from.y + 0.5 * cy + 0.25 * node.y;
		edges.push({
			id: `${from.id}->${node.id}`,
			fromId: from.id,
			toId: node.id,
			d,
			midX,
			midY,
			days,
			isLongEcho: days >= 7,
		});
	}

	return { nodes, edges };
}

// 生成背景安静的微尘星点（确定性伪随机，不随重绘闪烁跳动）
export function buildAmbientDust(count = 42) {
	let seed = 20261219;
	const rand = () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 4294967296;
	};
	return Array.from({ length: count }, (_, i) => ({
		id: i,
		cx: Number((rand() * 100).toFixed(2)),
		cy: Number((rand() * 78).toFixed(2)),
		r: Number((0.6 + rand() * 1.15).toFixed(2)),
		alpha: Number((0.18 + rand() * 0.44).toFixed(2)),
	}));
}
