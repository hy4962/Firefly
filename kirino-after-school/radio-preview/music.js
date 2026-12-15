export { tracks } from "../../tea-server/catalog.mjs";

// A slow response can span most of a lyric. Prefer recent low-latency samples.
export function roomClock() {
  let samples = [];
  return {
    reset() { samples = []; },
    anchor(started, serverNow, sent, received) {
      samples = samples.filter(s => received - s.time < 30000);
      if (sent !== undefined) {
        samples.push({ time: received, delay: received - sent, offset: serverNow - (sent + received) / 2 });
      }
      const best = samples.reduce((a, b) => a.delay < b.delay ? a : b,
        { delay: Infinity, offset: serverNow - received });
      return started - best.offset;
    },
  };
}

// Short original instrumentals keep the preview playable without a music API.
async function renderDemo({ id, key, beat, seconds }) {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * 24000), 24000);
  const chords = [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 7]];
  function note(pitch, at, volume, decay, type = "sine") {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = 440 * 2 ** ((key + pitch - 69) / 12);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(volume, at + 0.018);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(amp).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + decay);
  }
  for (let bar = 0; bar < 24; bar++) {
    const chord = chords[(bar + id) % 4];
    const start = bar * beat * 4;
    note(chord[0] - 12, start, 0.17, beat * 5);
    chord.forEach((pitch, i) => note(pitch, start + beat * i / 2, 0.074, beat * 4, "triangle"));
    for (const step of [0, 1.5, 2, 3]) {
      const tone = chord[(bar * id + Math.floor(step) + id) % 4];
      note(tone + 12, start + beat * step, 0.095, beat * 2.2);
    }
  }
  return ctx.startRendering();
}

export function player() {
  let ctx, master, source, started = 0, version = 0;
  const stream = new Audio();
  const buffers = new Map();
  function stop() {
    version++;
    stream.onerror = stream.onended = null;
    stream.pause();
    if (stream.hasAttribute("src")) {
      stream.removeAttribute("src");
      stream.load();
    }
    if (source) {
      source.onended = null;
      source.stop();
      source = null;
    }
  }
  return {
    stop,
    align(seconds) {
      if (!stream.seeking && stream.readyState >= 1) stream.currentTime = seconds;
    },
    async play(track, volume, ended, position, failed) {
      stop();
      const token = version;
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.connect(ctx.destination);
      }
      const resumed = ctx.resume();
      if (typeof track.id === "string") {
        stream.volume = volume;
        stream.src = `https://music.163.com/song/media/outer/url?id=${track.id}.mp3`;
        stream.onended = ended;
        stream.onerror = failed;
        stream.currentTime = position();
        await stream.play();
        if (token === version) stream.currentTime = position();
        return;
      }
      await resumed;
      if (!buffers.has(track.id)) {
        const clip = track.file
          ? await ctx.decodeAudioData(await (await fetch(track.file)).arrayBuffer())
          : await renderDemo(track);
        buffers.set(track.id, clip);
      }
      if (token !== version) return;
      master.gain.value = volume;
      source = ctx.createBufferSource();
      source.buffer = buffers.get(track.id);
      source.connect(master);
      source.onended = ended;
      const offset = position();
      source.start(0, offset);
      started = ctx.currentTime - offset;
    },
    volume(value) {
      stream.volume = value;
      if (master) master.gain.setTargetAtTime(value, ctx.currentTime, 0.015);
    },
    elapsed: () => source ? ctx.currentTime - started : stream.currentTime,
    close() {
      stop();
      ctx?.close();
    },
  };
}
