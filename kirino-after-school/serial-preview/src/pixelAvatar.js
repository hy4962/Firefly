// 离线 Canvas 将真实本地头像量化为 4 色单色 LCD 像素图（保留明暗层次，不重绘人物，零外网）

const LCD_PALETTE = [
	[43, 66, 48], // 最深像素墨
	[76, 108, 79], // 暗灰绿
	[128, 160, 121], // 中灰绿
	[204, 224, 184], // 最浅底屏
];

const cache = new Map();

export function quantizeAvatarToLcd(src, grid = 22) {
	if (typeof window === "undefined" || !src) return Promise.resolve(null);
	const key = `${src}@${grid}`;
	if (cache.has(key)) return Promise.resolve(cache.get(key));

	return new Promise((resolve) => {
		const img = new Image();
		img.decoding = "async";
		img.onload = () => {
			try {
				const tiny = document.createElement("canvas");
				tiny.width = grid;
				tiny.height = grid;
				const tctx = tiny.getContext("2d", { willReadFrequently: true });
				tctx.fillStyle = "#dce9c8";
				tctx.fillRect(0, 0, grid, grid);
				const min = Math.min(img.naturalWidth || grid, img.naturalHeight || grid);
				const sx = ((img.naturalWidth || min) - min) / 2;
				const sy = ((img.naturalHeight || min) - min) / 2;
				tctx.drawImage(img, sx, sy, min, min, 0, 0, grid, grid);

				const pixels = tctx.getImageData(0, 0, grid, grid);
				const d = pixels.data;
				// 先做轻量对比度拉伸，让小屏里轮廓清晰
				let minL = 255;
				let maxL = 0;
				const lum = new Float32Array(grid * grid);
				for (let i = 0; i < grid * grid; i++) {
					const l = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
					lum[i] = l;
					if (l < minL) minL = l;
					if (l > maxL) maxL = l;
				}
				const span = Math.max(24, maxL - minL);
				// 2x2 Bayer 有序抖动，保留复古 LCD 的颗粒层次感
				const bayer = [0, 0.5, 0.75, 0.25];
				for (let y = 0; y < grid; y++) {
					for (let x = 0; x < grid; x++) {
						const i = y * grid + x;
						const norm = (lum[i] - minL) / span;
						const dither = (bayer[(y % 2) * 2 + (x % 2)] - 0.5) * 0.18;
						const idx = Math.max(0, Math.min(3, Math.round((norm + dither) * 3)));
						const [r, g, b] = LCD_PALETTE[idx];
						d[i * 4] = r;
						d[i * 4 + 1] = g;
						d[i * 4 + 2] = b;
						d[i * 4 + 3] = 255;
					}
				}
				tctx.putImageData(pixels, 0, 0);

				// 放大输出为像素网格 Data URL（无锯齿方块）
				const scale = 4;
				const out = document.createElement("canvas");
				out.width = grid * scale;
				out.height = grid * scale;
				const octx = out.getContext("2d");
				octx.imageSmoothingEnabled = false;
				octx.drawImage(tiny, 0, 0, out.width, out.height);

				const url = out.toDataURL("image/png");
				cache.set(key, url);
				resolve(url);
			} catch {
				resolve(null);
			}
		};
		img.onerror = () => resolve(null);
		img.src = src;
	});
}
