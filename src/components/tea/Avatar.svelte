<script lang="ts">
	export let id: string;
	export let size = 42;
	const coats = ["#fff3d6", "#f7b978", "#736978", "#fffaf2", "#e4afa3", "#a6a4ad"];
	const skies = ["#a2d8cb", "#ffc7af", "#a9daf4", "#cecaee", "#ffdc88", "#b5d4af"];
	function hash(value: string) {
		let n = 2166136261;
		for (const c of value) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
		return n >>> 0;
	}
	$: n = hash(id);
	$: coat = coats[n % 6];
	$: ink = coat === coats[2] ? "#fff9ef" : "#453b3a";
</script>

<svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
  <circle cx="24" cy="24" r="24" fill={skies[(n >> 4 & 15) % 6]}/>
  <g transform={`rotate(${(n%17)-8} 24 26)`}>
    <path d="M8 26 9 11Q10 8 13 10L21 16H27L36 10Q39 9 39 12L40 26Q45 41 24 41Q4 41 8 26" fill={coat} stroke="#52433e" stroke-width="1.6"/>
    <path d="M12 18 12 13 17 17M32 17 36 13 37 19" fill="#ec9684"/>
    {#if n & 64}
      <path d="M18 17l2 5 2-5 2 6 2-6 2 5 2-5" fill="#804832" opacity=".45"/>
    {/if}
    <g fill="none" stroke={ink} stroke-width="1.9" stroke-linecap="round">
      {#if n & 8}<path d="M14 28q2-4 4 0m12 0q2-4 4 0"/>{:else}<path d="M16 26v2m16-2v2" stroke-width="3"/>{/if}
      <path d="M21 31q2 3 3-1 1 4 3 1" stroke-width="1.35"/>
    </g>
    <path stroke="#f68c84" stroke-width="3" stroke-linecap="round" d="M12 31h3m18 0h3"/>
    {#if n & 128}<path d="M24 15Q15 8 23 5Q30 6 24 15" fill="#8cbb70" stroke="#526d4d"/>{/if}
    {#if n & 256}<path d="M24 17Q31 8 34 14Q34 18 24 17" fill="#a3cd78" stroke="#526d4d"/>{/if}
  </g>
</svg>

<style>
svg {
	display: block;
	flex: none;
	border-radius: 50%;
	box-shadow:
		0 0 0 2px #fff,
		0 2px 5px #354b5326;
}
</style>
