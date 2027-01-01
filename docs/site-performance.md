# 访问性能与外部运维约束

主站使用 Cloudflare Workers Static Assets，照片使用 R2 自定义域名。Cloudflare 域名规则与 Workers 部署分开管理。

## 缓存与 Workers 验收

- `/_astro/`（Workers Static Assets）以及 R2 公开域名下的 `cover/`、`posts/images/` 使用一年 `immutable` 缓存：修改内容必须生成新文件名，不得覆盖同一 URL。
- 不启用 Worker 整体响应缓存或全站 Cache Everything，避免 HTML 与 Markdown（`Vary: Accept`）混用。
- Astro 开发服务器和 `bun run preview` 不模拟 Worker、`_headers` 或 `_redirects`；部署后必须在线上验证 HTML/Markdown 内容协商、HEAD、旧文章重定向、404 与缓存头。
- R2 公开目录的 Cache Rule 与 Smart Tiered Cache 见 [照片墙](photo-wall.md#配置-r2)。

## 监测与统计规则

- 主站仅使用 Umami，禁用 Cloudflare Web Analytics。[blog-analytics-rule.json](../config/blog-analytics-rule.json) 在 Cloudflare 控制台独立配置 `disable_rum: true`（Worker 部署不会自动应用），部署后需确认首页及站内跳转仅上报 Umami、无 Cloudflare beacon。
- 排除自访通过 `https://xingkaixin.me/analytics/`（`umami.disabled`），仅影响当前浏览器当前域名。
- `article-read` 事件会改变跳出率口径，不能与上线前数据直接对比。
- 外部分享使用 UTM（如 `utm_source=x&utm_medium=social`、`wechat`、`github`），站内链接不加 UTM；Sitemap 和文章 `lastmod` 严禁填入部署时间或虚构时间。
- 实测访问速度须用大陆电信/联通/移动真实网络区分首次与回访，代理或境外节点不能代表大陆三网速度。

## 字体子集重跑条件

`src/assets/fonts/` 由 `scripts/subset-fonts.py`（依赖本机 Google Chrome + fontTools）手动裁剪，不随 `bun run build` 更新：

```bash
bun run build && uv run scripts/subset-fonts.py && bun run build
```

出现以下变化时必须重跑（输出可复现，无 diff 则无需提交）：

- 新文章标题、标签、相册名或节日 Logo 名称出现子集外汉字；
- 页面正文新增 ASCII / Latin-1 之外的符号；
- 新增字重、`font-variant-*`、`font-feature-settings`、竖排、`hyphens: auto` 或修改 `siteConfig.author`；
- 升级字体包或替换 `scripts/assets/fonts/dancing-script.ttf`。

验证字体加载时检查浏览器 Resource Timing 的 `renderBlockingStatus`，测网络字体前先在测试中去掉 `local()` 避免命中本机得意黑；同时检查直达文章、首页跳转与禁用 JS 回退。
