# Dokploy 构建缓存与增量渲染

本仓库的 FNOS / Dokploy 静态部署使用 Nixpacks 构建，再将 `dist/` 打包到 Nginx。主题仍由 Dokploy 原生浅克隆，私有内容仓库使用构建期独立 Git 对象缓存。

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

## 私有文章仓库增量拉取

`FIREFLY_CONTENT_GIT_CACHE=1` 复用 Nixpacks 已挂载的 `node_modules/.cache` 中的独立 bare Git 对象库；每次同步仍联系上游，失败中止部署，不读取旧版本作为兜底。新 checkout 包含当前 commit 的完整文件快照，删除的文章不会残留。Git 缓存不含凭据配置、不进入最终静态镜像，也不复用 BlogStudio 工作区。日志 `Git cache=warm; unchanged/updated; commit=...; fetch=...` 用于验证。设置 `CONTENT_SYNC_DISABLE_GIT_CACHE=1` 即可退回原浅克隆流程。

Dokploy v0.31.12 的自定义 Git provider 在 Nixpacks 启动前固定清除旧 checkout 并执行 `git clone --depth 1`；保持原部署架构时不改 Dokploy 内部代码，也不擅自更改仓库地址。主题仓库仍使用原来的浅克隆。

## 主题仓库体积优化

Dokploy 原生浅克隆方式保持不变。仅用于归档、不会参与站点构建的 `gallery-originals/`（约 360 MiB，156 个文件）完整保存在 [archive/gallery-originals 分支](https://github.com/hy4962/Firefly/tree/archive/gallery-originals/gallery-originals)。生产 HY 分支不再携带这批未压缩原图，线上仍使用 `public/gallery/` 和 `public/images/` 中现有素材，不改变相册功能及图片地址。无历史重写、无原图丢失。

需要查看原图可直接打开归档分支，或使用 `git fetch origin archive/gallery-originals` 后以 `git worktree add --detach ../Firefly-gallery-originals FETCH_HEAD` 建立独立工作区。新增原图请维护归档分支，生产分支只提交实际供网站使用的压缩版。如需恢复旧部署方式，可回退本次提交；归档分支不要删除。

私有内容同步回归测试：`node --test scripts/sync-content-git.test.mjs`（使用临时本地 Git 仓库，无网络或凭据依赖）。
