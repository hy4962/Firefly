# Dokploy 构建缓存与增量渲染

本仓库的 FNOS / Dokploy 静态部署使用 Nixpacks 构建，再将 `dist/` 打包到 Nginx。主题与私有内容仓库仍按原有流程同步。

## 配置

- `nixpacks.toml` 将依赖安装的输入限定在 package.json、pnpm-lock.yaml、pnpm-workspace.yaml 和 .npmrc，避免普通内容与主题修改触发重复安装。
- 安装阶段缓存 pnpm 11 的 store/v11 与 npm 下载目录；构建阶段缓存 node_modules/.astro。
- `FIREFLY_INCREMENTAL_BUILD=1` 仅在静态部署启用 Astro 7.3.2 的实验性增量构建。Cloudflare adapter 不启用。
- OG 分享图片根据标题、简介、发布时间、站点主题、作者及实际图标/头像文件内容生成缓存键；远程或不可读图片不参与缓存。
- 文章正文、列表、推荐、系列导航以及搜索和字体处理仍完整生成，避免跨文章依赖导致内容过期。首次构建没有热缓存是正常现象。

## 验证

检查 Dokploy 构建日志：安装阶段应出现 store/v11 挂载；未修改依赖配置时该阶段通常为 CACHED。构建阶段应挂载 /app/node_modules/.astro；未修改的 OG 路由出现 (restored)，图片处理出现 reused cache entry。检查最终 Nginx 镜像已部署，首页、文章、OG 图片、Pagefind 均可访问。

## 回退

在 Dokploy 环境变量设置 FIREFLY_INCREMENTAL_BUILD=0 后重新部署，可关闭页面级增量渲染而保留依赖缓存。若需要禁用全部构建缓存，恢复相关 Git 提交中的 nixpacks.toml、astro.config.mjs、package.json 及 OG 路由，再按正常部署流程构建。不要删除整个 Docker 镜像或卷来清理单个应用的缓存。

手工全量调试可使用 pnpm astro build --force（仅 Astro 阶段）；完整生产构建仍应走内容同步和 pnpm build。
