import type { FriendLink, FriendsPageConfig } from "../types/friendsConfig";

// 可以在src/content/spec/friends.md中编写友链页面下方的自定义内容

// 友链页面配置
export const friendsPageConfig: FriendsPageConfig = {
	// 页面标题，如果留空则使用 i18n 中的翻译
	title: "",

	// 页面描述文本，如果留空则使用 i18n 中的翻译
	description: "",

	// 是否显示底部自定义内容（friends.mdx 中的内容）
	showCustomContent: true,

	// 是否显示评论区，需要先在commentConfig.ts启用评论系统
	showComment: true,

	// 是否开启随机排序配置，如果开启，就会忽略权重，构建时进行一次随机排序
	randomizeSort: false,
};

// 友链配置
export const friendsConfig: FriendLink[] = [
	{
		title: "冷汐的杂货铺",
		imgurl: "https://weavatar.com/avatar/20ac1fc492bcd37c6f1e6435250a00a490403efd468f632c11fcbe87c1c3287b?s=256",
		desc: "你好谢谢小笼包再见",
		siteurl: "https://lengxiqwq.com",
		rss: "https://lengxiqwq.com/rss.xml",
		homepage: "https://lengxiqwq.com/assets/images/screenshot.png",
		tags: ["Blog"],
		weight: 10,
		enabled: true,
	},
	{
		title: "折腾进行时",
		// 本站头像改用本地公共副本（2026-11-24 换新图），与茶室页本条目共用同一份文件，换头像时两边同步
		imgurl: "/assets/images/kirino.webp",
		desc: "生命不息，折腾不止！",
		siteurl: "https://www.9ll.uk",
		rss: "/rss.xml", // 本站 RSS，使自己的文章进入朋友圈时间线并标记"本站主理人"
		homepage: "https://www.9ll.uk/gallery/blog/homepage.png", // 首页照片
		tags: ["Blog"],
		weight: 100, // 权重，数字越大排序越靠前
		enabled: true, // 是否启用
	},
	{
		title: "夏夜流萤",
		imgurl:
			"https://weavatar.com/avatar/d252655d40d6874417a720bad0a6c5f77f8f6a1fd2f882f8f338402dc37e4190?s=640",
		desc: "飞萤之火自无梦的长夜亮起，绽放在终竟的明天。",
		siteurl: "https://blog.cuteleaf.cn",
		tags: ["Blog"],
		weight: 10, // 权重，数字越大排序越靠前
		enabled: true, // 是否启用
	},
	{
		title: "霞の葉間",
		imgurl: "https://kasuha.com/avatar.webp",
		desc: "光と言葉の狭間",
		siteurl: "https://kasuha.com",
		tags: ["Blog"],
		weight: 20, // 权重，数字越大排序越靠前
		enabled: true, // 是否启用
	},
	{
		title: "UpXuu's blog",
		imgurl: "https://upxuu.com/images/me.jpg",
		desc: "逐光而上",
		siteurl: "https://upxuu.com",
		tags: ["Blog"],
		weight: 30,
		enabled: true,
	},
	{
		title: "朝朝听雨",
		imgurl: "https://rainzt.cn/zzty.png",
		desc: "物物而不物于物，念念而不念于念",
		siteurl: "https://rainzt.cn/",
		// RSS/Atom 地址（可选）：填了优先使用，不填则由朋友圈页面自动探测。
		// 例：rss: "/rss.xml" 或 rss: ["https://example.com/feed/", "/atom.xml"]
		// 填了 RSS 的文章会进入本站朋友圈时间线（/moments/），与博主互动联动。
		// homepage（可选）：首页照片/截图，用于展示，不填则不显示。
		tags: ["Blog"],
		weight: 10, // 权重，数字越大排序越靠前
		enabled: true, // 是否启用
	},
	// 加入的项目（博客社区与交流项目）
	{
		title: "博友圈",
		imgurl: "https://www.boyouquan.com/assets/images/sites/logo/logo-small.png",
		desc: "让我们跨越山海彼此相连，一起用文字打败时间！",
		siteurl: "https://www.boyouquan.com/home",
		tags: ["博客社区"],
		weight: 9,
		enabled: true,
	},
	{
		title: "博客星球",
		imgurl: "https://www.blogplanet.cn/img/bkxq.png",
		desc: "每一个博客都是一个独立星球！",
		siteurl: "https://www.blogplanet.cn/",
		tags: ["博客社区"],
		weight: 8,
		enabled: true,
	},
	{
		title: "八零圈",
		imgurl: "https://80tz.cn/assets/images/sites/logo/logo-small.svg",
		desc: "自由、共享，给原创博客写作一个空间！",
		siteurl: "https://www.80tz.cn/home",
		tags: ["博客社区"],
		weight: 7,
		enabled: true,
	},
	{
		title: "BlogsClub",
		// 站点防盗链（Referer 校验），本地托管头像并由友链页 referrerpolicy="no-referrer" 加载
		imgurl: "/assets/images/friends/blogsclub-favicon.png",
		desc: "BlogsClub是一个互联网独立博客俱乐部。",
		siteurl: "https://www.blogsclub.org/",
		// 聚合站更新量大，会霸占朋友圈时间线前排；友链保留，但不进 /moments/
		// 排除名单在 src/config/momentsConfig.ts 的 excludedSites（2026-10-20）
		tags: ["博客社区"],
		weight: 6,
		enabled: true,
	},
	{
		title: "中文独立博客聚合列表",
		imgurl:
			"https://blogroll.online/wp-content/uploads/2026/07/android-chrome-512x512-1.png",
		desc: "又一个博客聚合站",
		siteurl: "https://blogroll.online/",
		tags: ["博客社区"],
		weight: 5,
		enabled: true,
	},
	{
		title: "出门去野钓",
		imgurl: "https://chumendiao.com/wp-content/uploads/2026/09/favicon-512.png",
		desc: "野钓常见问题、新手钓鱼、应季钓鱼和装备选择。一个问题，一篇说清。",
		siteurl: "https://chumendiao.com/",
		// 对方站为 AI 批量垂类内容站，不填 rss，避免其文章进入本站朋友圈时间线
		tags: ["Blog"],
		weight: 4,
		enabled: true,
	},
	{
		title: "博客故事",
		imgurl: "https://bk.gs.cn/assets/img/logo.png",
		desc: "收录有故事的独立博客！",
		siteurl: "https://bk.gs.cn/",
		// 博客收录站，全站外链为 nofollow，不填 rss
		tags: ["博客社区"],
		weight: 3,
		enabled: true,
	},
	{
		title: "年华",
		imgurl: "https://q1.qlogo.cn/g?b=qq&nk=1323860289&s=640",
		desc: "分享生活和技术。",
		siteurl: "https://blog.amamo.top/",
		// 2026-10-04 核查：对方友链页是 dofollow（58 条 noopener noreferrer，无 nofollow/ugc），
		// 但我方当时尚未被挂上（全页搜 9ll 命中 0 次），等对方回链。不填 rss。
		tags: ["Blog"],
		weight: 2,
		enabled: true,
	},
	{
		title: "蒂诺星球",
		imgurl: "https://ink.tino.im/logo",
		desc: "开发者的数字花园。这里种着技术笔记与代码实验，也开着深夜的碎碎念。",
		siteurl: "https://ink.tino.im",
		// 2026-10-10 核查：对方友链页 dofollow（21 条链接全为 noopener noreferrer，无 nofollow/ugc），
		// 我方 https://9ll.uk 已挂在其友链列表内（已完成回链）。Halo + Joe2.0 主题的技术博客，
		// 内容为 Spring Boot / Nginx / CF 等后端实践。不填 rss，避免对方文章进入本站朋友圈时间线。
		tags: ["Blog"],
		weight: 1,
		enabled: true,
	},
	{
		title: "Jxe · 轻博客",
		imgurl: "https://jxe.me/logo.png",
		desc: "记录生活中的每一个瞬间，图文、视频与心情",
		siteurl: "https://jxe.me/",
		// 2026-10-10 核查：对方友链页 9 条卡片**全站统一 rel="noopener noreferrer nofollow"**（站点策略，非针对我方），
		// 我方 https://www.9ll.uk/ 已挂在其友链列表（分类「技术」，updated 3 days ago）＝已完成回链。
		// 自研 SPA + Cloudflare Workers 的轻博客（页面靠 JS 渲染，静态 HTML 里查不到友链），
		// 文章 9-17~10-09 共 10 篇，技术（CF/EdgeOne/R2）与生活随笔混排，动态在更新。不填 rss。
		tags: ["Blog"],
		weight: 0,
		enabled: true,
	},
	{
		title: "爱酷语",
		imgurl: "https://oss.ikuyu.com/site/avatars/biming.png",
		desc: "一份记录惊喜、进步与遗憾的生活札记",
		siteurl: "https://www.ikuyu.com/",
		// 2026-11-07 核查：Halo + halo-theme-ethereal 的个人博客，生活札记与技术排障混排，
		// RSS 5 篇（最新 10-25），节奏正常非批量内容站，robots 允许索引、无 noindex。
		// 对方 /links 唯一分组「默认」共 11 条，我方 https://www.9ll.uk/ 已在第 7 条＝已完成回链；
		// 全页 33 条外链统一 rel="noopener noreferrer"（dofollow，无 nofollow/ugc）。不填 rss。
		tags: ["Blog"],
		weight: -1,
		enabled: true,
	},
	{
		title: "Muyu の 小窝",
		imgurl: "https://muyuimg.cc.cd/file/blog/1788157305659_maomao.gif",
		desc: "永远相信美好的事情即将发生",
		siteurl: "https://muyudada.dpdns.org/",
		// 2026-11-24 友链页评论申请；对方 /friends/ 已挂 https://0dm.cn（rel=noopener noreferrer，dofollow）
		// 同为 Firefly fork 的个人博客，文章更新节奏正常、无 noindex；不填 rss
		tags: ["Blog"],
		weight: -2,
		enabled: true,
	},
	{
		title: "昭鸢笺",
		imgurl: "https://blog.mibase.top/img/miro.jpg",
		desc: "昭有明朗向远之意，鸢乘风而上，笺以载笔墨见闻",
		siteurl: "https://blog.mibase.top/",
		// 2026-11-24 核查：Hugo 个人技术博客，38 篇文章、2024-2026 持续更新，无 noindex；
		// 对方 /links 共 20 条友链全站统一 rel="noopener nofollow noreferrer"（站点策略），我方尚未被挂上。
		// 对方申请规则：先放它再私聊，邮箱 hi@mibase.top。不填 rss。
		tags: ["Blog"],
		weight: -3,
		enabled: true,
	},
	{
		title: "Levy的博客",
		imgurl: "https://levy.asia/_nuxt/avatar.DXs9uOgo.webp",
		desc: "技术、思考与生活碎片",
		siteurl: "https://levy.asia",
		rss: "https://levy.asia/rss.xml",
		// 2026-12-13 邮件申请，已核查：Nuxt 个人技术博客（Java/Go/Docker/LLM），2024 至今持续更新
		// （最新 12-11），原创内容非采集站，RSS 可用。对方 /links 为 SSR 共 32 条，全站统一
		// rel="noopener noreferrer nofollow"（站点策略，非针对我方）；我方 https://www.9ll.uk
		// 已挂在其友链页（链接与头像均已挂上）＝已完成回链。
		tags: ["Blog"],
		weight: -4,
		enabled: true,
	},
];

// 获取启用的友链并进行排序
export const getEnabledFriends = (): FriendLink[] => {
	const friends = friendsConfig.filter((friend) => friend.enabled);

	if (friendsPageConfig.randomizeSort) {
		return friends.sort(() => Math.random() - 0.5);
	}

	return friends.sort((a, b) => b.weight - a.weight);
};
