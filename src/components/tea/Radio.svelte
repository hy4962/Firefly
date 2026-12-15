<script lang="ts">
	import { onMount } from "svelte";
	import { Play, Pause, SkipBack, SkipForward, Search, AudioLines, X } from "lucide-svelte";
	type Track = { name: string; artist: string; pic: string; cover?: string };
	type AudioState = {
		playlist: Track[];
		currentIndex: number;
		track: Track | null;
		isPlaying: boolean;
		progress: number;
		currentTimeStr: string;
		durationStr: string;
		initialized: boolean;
	};
	type Manager = {
		init(): void;
		getState(): AudioState;
		togglePlay(): void;
		playNext(): void;
		playPrev(): void;
		seek(fraction: number): void;
		playTrackByIndex(i: number): void;
	};
	export let close: () => void;
	let mgr: Manager | undefined;
	let state: AudioState | undefined;
	let query = "",
		error = "";
	const events = ["fm:init", "fm:track", "fm:time", "fm:play-state", "fm:error"];
	function sync(event?: Event) {
		state = mgr?.getState();
		if (event?.type === "fm:error") error = "这首歌暂时播不了，可以换一首。";
		if (state?.isPlaying) error = "";
	}
	onMount(() => {
		mgr = (window as Window & { __fireflyMusic?: Manager }).__fireflyMusic;
		events.forEach((e) => window.addEventListener(e, sync));
		mgr?.init();
		sync();
		return () => events.forEach((e) => window.removeEventListener(e, sync));
	});
	$: tracks = (state?.playlist || [])
		.map((t, i) => ({ ...t, i }))
		.filter((t) => (t.name + " " + t.artist).toLowerCase().includes(query.trim().toLowerCase()));
</script>

<div class="radio">
  <header><AudioLines size={19}/> 窗边电台 <small>仅自己收听</small><button aria-label="关闭电台" on:click={close}><X size={19}/></button></header>
  {#if state?.track}
    <div class="album">
      <img src={state.track.pic||state.track.cover||"/assets/images/kirino.webp"} alt="" referrerpolicy="no-referrer" on:error={e=>{const image=e.currentTarget as HTMLImageElement; if(!image.src.endsWith("/kirino.webp"))image.src="/assets/images/kirino.webp"}}/>
      <div><b>{state.track.name}</b><small>{state.track.artist}</small></div>
    </div>
    <div class="time">{state.currentTimeStr}<input aria-label="播放进度" type="range" min="0" max="100" step="0.1" value={state.progress} on:input={e=>mgr?.seek(e.currentTarget.valueAsNumber/100)}/>{state.durationStr}</div>
    <div class="controls">
      <button aria-label="上一首" on:click={()=>mgr?.playPrev()}><SkipBack size={19}/></button>
      <button class="play" aria-label={state.isPlaying?"暂停":"播放"} on:click={()=>mgr?.togglePlay()}>{#if state.isPlaying}<Pause size={21} fill="currentColor"/>{:else}<Play size={21} fill="currentColor"/>{/if}</button>
      <button aria-label="下一首" on:click={()=>mgr?.playNext()}><SkipForward size={19}/></button>
    </div>
    {#if error}<small>{error}</small>{/if}
    <label><Search size={16}/><input type="search" placeholder="在博客歌单里找歌" bind:value={query}/></label>
    <div class="tracks">
      {#each tracks as track (track.i)}
        <button class:selected={track.i===state?.currentIndex} on:click={()=>mgr?.playTrackByIndex(track.i)}>
          <span>{track.name}</span><small>{track.artist}</small>
        </button>
      {:else}<small>没有匹配的歌曲</small>{/each}
    </div>
  {:else}
    <p>{!mgr||state?.initialized?"歌单暂时不可用，请稍后再来。":"正在调频…"}</p>
  {/if}
</div>

<style>
.radio {
	display: grid;
	gap: 12px;
	min-width: 0;
}
header,
.album,
.time,
.controls,
label,
button {
	display: flex;
	align-items: center;
	gap: 10px;
}
header {
	font-size: 18px;
	font-weight: 750;
}
header button {
	margin-left: auto;
}
button {
	justify-content: center;
	color: inherit;
	cursor: pointer;
	border-radius: 50%;
	height: 34px;
	min-width: 34px;
}
button:hover,
.selected {
	background: var(--wash);
	color: var(--accent);
}
.album {
	gap: 16px;
}
.album div {
	min-width: 0;
}
.album img {
	width: 68px;
	height: 68px;
	border-radius: 14px;
	object-fit: cover;
}
small {
	display: block;
	font-weight: 400;
	font-size: 12px;
	color: var(--mute);
}
.time {
	font-size: 11px;
	font-variant-numeric: tabular-nums;
}
.time input {
	flex: 1;
	min-width: 0;
	accent-color: var(--accent);
}
.controls {
	justify-content: center;
	gap: 24px;
}
.play {
	height: 44px;
	width: 44px;
	color: white;
	background: var(--solid);
}
label {
	background: var(--wash);
	border-radius: 14px;
	padding: 9px 14px;
	font-size: 14px;
}
label input {
	flex: 1;
	min-width: 0;
	background: none;
	color: inherit;
	outline: none;
}
.tracks {
	max-height: 28dvh;
	overflow: auto;
	overscroll-behavior: contain;
}
.tracks button {
	width: 100%;
	border-radius: 9px;
	padding: 8px 10px;
	font-size: 14px;
	justify-content: space-between;
}
b,
span,
small {
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
b {
	display: block;
}
.tracks small {
	max-width: 42%;
}
</style>
