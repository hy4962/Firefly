const art = (name) => `/gallery/desktop-wallpaper/${name}.webp`;
export const tracks = [
  {
    title: "使一颗心免于哀伤",
    artist: "知更鸟 · 哼唱版",
    cover: "/assets/music/cover/109951169585655912.webp",
    file: "/assets/music/使一颗心免于哀伤-哼唱.mp3",
    seconds: 39,
  },
  { title: "橘子汽水", artist: "汽水社", cover: art("7"), beat: 0.45, key: 62 },
  { title: "海边的末班车", artist: "千叶线", cover: art("kuroneko-summer"), beat: 0.64, key: 57 },
  { title: "日落放映室", artist: "暮色电台", cover: art("sunset-1"), beat: 0.57, key: 60 },
  { title: "放课后的秘密", artist: "汽水社", cover: art("three"), beat: 0.49, key: 65 },
  { title: "交给风的信", artist: "千叶线", cover: art("9"), beat: 0.72, key: 59 },
  { title: "星屑糖", artist: "星见部", cover: art("madoka-mami"), beat: 0.4, key: 67 },
  { title: "晚安，明天见", artist: "暮色电台", cover: art("kirino-headpat"), beat: 0.76, key: 55 },
].map((track, id) => ({ ...track, id, seconds: track.seconds ?? track.beat * 96 }));

export const mixtape = [
  ["5257138", "屋顶", "周杰伦 / 温岚 / 吴宗宪", 319.039, "81BsxxhomJ4aJZYvEbyPkw==/109951165671182684"],
  ["1436709403", "夏天的风", "火羊瞌睡了", 221.75, "rFUKVdOjqxgwAT6Zi6qv7A==/109951164906689206"],
  ["1330348068", "起风了", "冯沁苑(买辣椒也用券)", 325.868, "diGAyEmpymX8G7JcnElncQ==/109951163699673355"],
  ["1359356908", "晚安", "颜人中", 289.184, "-rC55JsnmEWvafJQsAZaWw==/109951170473693123"],
].map(([id, title, artist, seconds, pic]) => ({
  id, title, artist, seconds, cover: `https://p1.music.126.net/${pic}.jpg`,
}));

export function safeTrack(t) {
  if (Number.isInteger(t?.id)) return tracks[t.id];
  if (typeof t?.id !== "string" || !/^[1-9]\d{0,11}$/.test(t.id) ||
      typeof t.title !== "string" || typeof t.artist !== "string" ||
      !Number.isFinite(t.seconds) || t.seconds < 10 || t.seconds > 1200) return;
  const cover = typeof t.cover === "string" && /^https:\/\/p\d+\.music\.126\.net\//.test(t.cover)
    ? t.cover.slice(0, 300) : tracks[0].cover;
  return { id: t.id, title: t.title.slice(0, 120), artist: t.artist.slice(0, 100), seconds: t.seconds, cover };
}
