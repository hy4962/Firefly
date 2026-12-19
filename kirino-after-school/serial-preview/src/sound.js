// 纯 Web Audio API 本地合成音效：零外部音频文件，静音安全，自动吞掉浏览器手势策略报错。

let ctx = null;

function ensureContext() {
	if (typeof window === "undefined") return null;
	if (!ctx) {
		const AudioCtor = window.AudioContext || window.webkitAudioContext;
		if (!AudioCtor) return null;
		ctx = new AudioCtor();
	}
	if (ctx.state === "suspended") {
		ctx.resume().catch(() => {});
	}
	return ctx;
}

function tone(freq, startOffset, duration, volume = 0.06, type = "sine") {
	const c = ensureContext();
	if (!c) return;
	const now = c.currentTime + startOffset;
	const osc = c.createOscillator();
	const gain = c.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, now);
	gain.gain.setValueAtTime(0.0001, now);
	gain.gain.linearRampToValueAtTime(volume, now + 0.014);
	gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
	osc.connect(gain).connect(c.destination);
	osc.start(now);
	osc.stop(now + duration + 0.02);
}

// 极短机械咔哒声（翻盖开合、拍立得开关、键帽按压共用）
function clickBurst(freq = 1400, duration = 0.045, volume = 0.08) {
	const c = ensureContext();
	if (!c) return;
	const now = c.currentTime;
	const bufferSize = Math.floor(c.sampleRate * duration);
	const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < bufferSize; i++) {
		data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize) ** 2.4;
	}
	const noise = c.createBufferSource();
	noise.buffer = buffer;

	const filter = c.createBiquadFilter();
	filter.type = "bandpass";
	filter.frequency.value = freq;
	filter.Q.value = 1.8;

	const gain = c.createGain();
	gain.gain.setValueAtTime(volume, now);
	gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

	noise.connect(filter).connect(gain).connect(c.destination);
	noise.start(now);
}

export function playIncomingMail(enabled) {
	if (!enabled) return;
	// 2000 年代日系翻盖机温柔三音和弦提示
	tone(659.25, 0, 0.22, 0.055, "triangle");
	tone(880.0, 0.11, 0.26, 0.055, "triangle");
	tone(1174.66, 0.23, 0.48, 0.065, "sine");
	tone(1760.0, 0.23, 0.34, 0.02, "sine");
}

export function playFlipOpen(enabled) {
	if (!enabled) return;
	clickBurst(1150, 0.042, 0.075);
	tone(320, 0.01, 0.09, 0.035, "sine");
}

export function playFlipClose(enabled) {
	if (!enabled) return;
	clickBurst(760, 0.05, 0.085);
	tone(210, 0.0, 0.08, 0.03, "triangle");
}

export function playKeyTap(enabled) {
	if (!enabled) return;
	clickBurst(1900 + Math.random() * 300, 0.018, 0.025);
}

export function playSendPop(enabled) {
	if (!enabled) return;
	tone(523.25, 0, 0.12, 0.05, "sine");
	tone(783.99, 0.06, 0.22, 0.055, "triangle");
}

export function playStarFly(enabled) {
	if (!enabled) return;
	tone(987.77, 0, 0.26, 0.05, "sine");
	tone(1318.51, 0.08, 0.38, 0.05, "sine");
	tone(1975.53, 0.16, 0.52, 0.025, "sine");
}

export function playLampSwitch(enabled, lit) {
	if (!enabled) return;
	clickBurst(lit ? 1750 : 1200, 0.038, 0.095);
	if (lit) {
		tone(440, 0.04, 0.36, 0.038, "sine");
		tone(659.25, 0.09, 0.45, 0.032, "sine");
	}
}

export function playSkyOpen(enabled) {
	if (!enabled) return;
	tone(392.0, 0, 0.6, 0.035, "sine");
	tone(587.33, 0.09, 0.72, 0.035, "sine");
	tone(783.99, 0.19, 0.9, 0.03, "sine");
}

export function playStarNote(enabled, index = 0) {
	if (!enabled) return;
	// E 大调五声音阶八音盒，不同消息对应固定星音
	const ratios = [0, 2, 4, 7, 9, 12];
	const semis = ratios[index % ratios.length];
	const base = 329.63 * 2 ** (semis / 12);
	tone(base, 0, 1.35, 0.065, "sine");
	tone(base * 2, 0, 0.7, 0.018, "sine");
	tone(base * 3, 0, 0.35, 0.008, "sine");
}

export function playCatPurr(enabled) {
	if (!enabled) return;
	tone(520, 0, 0.08, 0.035, "sine");
	tone(740, 0.05, 0.11, 0.03, "sine");
}
