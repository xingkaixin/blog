# 照片墙

照片墙页面位于 `/photos/`。浏览器只读取公开的 AVIF、WebP 和 JSON Catalog，原始照片不会进入代码库或前端。

## 存储结构

公开 bucket（`R2_PHOTO_BUCKET`）：

```text
catalog/index.json
catalog/months/2026-04.<revision>.json
media/<photo-id>/<media-revision>/480.webp
media/<photo-id>/<media-revision>/960.webp
media/<photo-id>/<media-revision>/2048.webp
media/<photo-id>/<media-revision>/480.avif
media/<photo-id>/<media-revision>/960.avif
media/<photo-id>/<media-revision>/2048.avif
```

同一公开 bucket 的 `audio/` 路径用于首页唱片机的音乐，见 [首页唱片机与音乐](music.md)；`cover/` 与 `posts/images/` 路径用于文章封面与正文插图的 WebP / AVIF 变体（由 `posts:publish-images` 与 `migrate-mp-wexin` 上传，不存原始 PNG）。照片发布和回收只处理 `media/` 与 `catalog/` 路径，不管理音乐或文章图片。

私有 bucket（`R2_PHOTO_CONTROL_BUCKET`）只保存 `catalog/control.json`，不绑定公开域名、
不开启 `r2.dev`，也不通过 Worker 暴露。后台控制状态包含待回收对象路径，不属于公开数据。

- `photo-id` 是原始文件内容的 128 位 SHA-256 前缀，同一文件重复发布不会生成重复照片。
- 月份分片和图片使用不可变缓存；`catalog/index.json` 使用短缓存，并通过条件写避免并发发布互相覆盖。
- 新上传的图片在月份记录中保存 `mediaRevision`，每次重新发布使用新版本路径，同一次发布的提交重试复用已上传版本。
  月份分片每次写入也使用新路径，即使内容相同也不复用，以免已过期的回收任务删除新产物。
- 相册是 Catalog 中的逻辑关系，不依赖 R2 目录。把同一照片再次发布到另一个相册，只会更新索引。
- 当前发布器只生成公开展示版本，不上传原始文件。新发布的照片同时生成 `480 / 960 / 2048` 的 WebP 与 AVIF，并在月份记录的 `avifWidths` 中标记可用宽度；前端按 `avifWidths` 用 `<picture>` 优先下发 AVIF，旧照片无此字段时继续使用 WebP。

## 配置 R2

1. 创建独立的公开照片 bucket 和私有控制 bucket，并创建仅限这两个 bucket 的 Object Read & Write S3 API 凭据。
2. 只在照片 bucket 的 Public access 设置中绑定 `photos.xingkaixin.me`。私有控制 bucket 保持所有公开入口关闭；生产环境不要使用 `r2.dev` 地址。
3. 应用只读 CORS：

   ```bash
   cf r2 buckets cors update "$R2_PHOTO_BUCKET" --body @config/photo-r2-cors.json
   cf r2 buckets cors get "$R2_PHOTO_BUCKET"
   ```

4. 根据 `.env.example` 配置本地构建环境变量
   `PUBLIC_PHOTO_BASE_URL`。如果更换照片域名，还需要同步修改 `public/_headers` 中
   CSP 的 `connect-src` 与 `img-src`。
5. 在域名的 Cache Rules 中应用 [公开照片目录规则](../config/photo-cache-rule.json)。
   R2 的 JSON 默认不进入 CDN 缓存，仅设置对象的 `Cache-Control` 不够。规则只匹配
   `photos.xingkaixin.me/catalog/index.json` 和 `catalog/months/`，边缘缓存遵守对象缓存头，
   没有缓存头时绕过缓存，浏览器 TTL 也遵守对象缓存头。
   不要将规则扩展到整个 `catalog/`，也不要将索引 TTL 覆盖为一天或一年。
6. 为该域名开启 Smart Tiered Cache，减少不同边缘节点重复读取 R2。
   主站静态资源使用 Workers Assets 缓存，无需额外配置主站页面缓存。

`photo-cache-rule.json` 是单条规则的 API 请求体，属于 `http_request_cache_settings`
阶段。首次配置时创建该阶段的 zone ruleset 并将它放入 `rules`；已有 ruleset 时按
`ref` 更新或追加该规则，保留其他规则。它不会随 Workers 部署自动应用。

应用后，对同一个索引和月份分片 URL 连续发起普通 GET 请求。预热后应能观察到
`CF-Cache-Status: HIT`；索引仍返回 `max-age=60, stale-while-revalidate=86400`，
月份分片仍返回 `max-age=31536000, immutable`。浏览器的 `no-cache` 请求、过期
重验证和不同边缘节点可能返回其他状态，不能只检查一次请求。
回退时禁用这条 Cache Rule，并恢复 Smart Tiered Cache 原设置即可。

Cloudflare 的相关说明：

- [公开 bucket 与自定义域名](https://developers.cloudflare.com/r2/buckets/public-buckets/)
- [R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/)
- [R2 缓存与 Smart Tiered Cache](https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2/)
- [S3 API 与 JavaScript SDK](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/)

## 发布照片

发布一个目录：

```bash
bun run photos:publish -- ~/Pictures/Japan \
  --album japan-2026 \
  --album-title "日本旅行" \
  --timezone Asia/Tokyo
```

发布器优先使用照片自己的 EXIF 时区。只有相机没有写入时区时，才会使用
`--timezone`；两者都没有时会停止，而不是猜测系统时区。

再次发布同一照片可以追加相册：

```bash
bun run photos:publish -- ~/Pictures/Japan/favorite.heic \
  --album favorites \
  --album-title "喜欢"
```

移除照片时必须提供原始照片文件，并显式添加 `--confirm`。发布器会先从公开
Catalog 移除照片，再把旧 WebP 与不再被引用的月份文件统一记入产物回收队列。
回收器确认公开索引已撤下引用后，对象至少再保留 25 小时，确保仍持有旧 Catalog
缓存的访问者不会遇到 404。公开索引更新失败时不会开始计时；需要通过 `photos:migrate -- --confirm` 显式修复投影后再运行回收：

```bash
bun run photos:delete -- ~/Pictures/Japan/favorite.heic --confirm
```

发布与删除会顺带回收到期对象，也可以显式运行：

```bash
bun run photos:gc -- --confirm
bun run photos:gc -- --confirm --scan  # 额外扫描异常退出遗留的孤儿对象
```

被替换的月份分片和目录提交失败前已经上传的对象也会进入同一回收流程。回收进度与失败
对象保存在 Catalog/命令输出中；即使某个对象暂时删除失败，重复运行也会从未完成记录继续。

`--scan` 只列出 `media/` 与 `catalog/months/`，将超过两小时、未被引用且未在回收队列中的产物登记回收；仍保留完整的 25 小时宽限期。普通 GC 不扫描存储，也不修复公开索引。如果首次发布异常退出、尚无公开索引，扫描只建立控制文档；先运行 `photos:migrate -- --confirm`，再运行 GC 开始宽限期。删除后可立即重新发布同一照片，新旧版本使用不同路径。
扫描前先确认没有遗留的暂停发布进程；扫描后不要恢复旧发布进程，应重新运行发布命令生成新版本。

如果原始文件已经不存在，可以先从月份 Catalog 中确认照片 ID，再使用本地脚本或
Cloudflare 控制台处理；不要只删除 WebP，否则 Catalog 会留下坏链接。

支持 DNG、HEIC、HEIF、JPEG、PNG 与 WebP。发布器先流式计算内容 ID，只对尚未发布的照片建立源快照，并再次校验 ID；EXIF 和像素衍生物来自同一文件状态。源文件上限为 256 MiB，解码上限为一亿像素。
提交冲突时复用已上传的媒体版本，不重复解码或上传。
新增和复用通知只在 Catalog 提交完成后输出，失败的尝试不会报告成功。
在 macOS 上 HEIC 优先使用系统 `sips`，再回退到保留安全限制的 `heif-convert`；其他
系统需要能从 `PATH` 调用 `heif-convert`。每次外部解码最长运行 60 秒，解码中间文件在
单张照片处理完成后删除；源快照在该照片上传完成后立即清理，同时最多处理两张。

### 为存量照片补齐 AVIF

已有照片的原始文件如果不再保留，可以按月份从 R2 现有的 `2048.webp` 下采样补齐 `480.avif` 和 `960.avif`（`2048` 继续使用 WebP，避免同尺寸二次有损压缩）：

```bash
bun run photos:backfill-avif -- --confirm
```

该命令幂等且按月份逐月提交；已有 `480 / 960` AVIF 的照片会被跳过。列表、总览与灯箱底片条会使用补齐后的 `480.avif` / `960.avif`，灯箱大图仅在 `2048` 也具备 AVIF 时才切换为 AVIF。

### 发布器升级

从单 bucket 升级时，先停止所有照片发布、删除和回收进程，创建私有 bucket 并配置
`R2_PHOTO_CONTROL_BUCKET`，再执行 `bun run photos:migrate -- --confirm`。
迁移会校验并复制控制文档，读取确认私有副本与原文一致后才删除公开副本；不会搬迁图片。
私有副本已存在但内容不一致时会停止，必须先核对，不能覆盖它继续迁移。
这是停写迁移，不能与旧发布器并发执行；迁移后所有写入方必须使用新版配置。
完成后执行 `bun run photos:verify`，该命令要求公开控制文档返回 403 或 404。
仅修改代码或配置不会移除线上已有的公开副本。

月份 Catalog v2 保留对 v1 的读取兼容；没有 `mediaRevision` 的旧照片仍使用
`media/<photo-id>/<尺寸>.webp`，无需搬迁已有图片。先部署新版站点，再使用新版发布器；
旧版站点无法读取 v2 月份。所有发布和回收进程都应升级，停止旧版本进程后再运行新版命令。
控制文档在下次写入时升级为 v4，使旧发布器拒绝继续写入；新版仍能读取 v1、v2、v3 控制文档。
新回收记录的 `deleteAfter` 为 `null`，确认公开索引已更新后才写入回收时间。v1、v2 控制文档中的
待回收记录会重新确认公开索引并等待完整宽限期；v3 记录保留原有回收时间和领取状态。升级可能延后旧版本回收，但不会搬迁图片。

## 本地预览

本地目标和 R2 目标使用同一个发布器：

```bash
bun run photos:publish -- ~/Downloads/IMG_7616.heic ~/Downloads/IMG_7608.heic \
  --album preview \
  --album-title "预览" \
  --output .photo-preview

PHOTO_PREVIEW_DIRECTORY=.photo-preview bun run dev
```

`.photo-preview` 不属于 `public/`，已被 Git 忽略。若曾使用旧路径，先把整个 `public/photo-preview` 移到 `.photo-preview`，不要丢弃其中的控制文档。删除本地预览目录不会影响 R2。

本地条件写入使用对象旁的 `.lock` 文件互斥，等待约 5 秒仍未取得锁时会停止并报告锁的
完整路径，不会按文件年龄自动抢锁。若出现此错误，先等待当前写入结束后重试；若进程
异常退出留下锁文件，必须确认使用该本地目录的所有发布、删除、回收和迁移进程均已退出，
再只删除报错指出的锁文件并重试。不要在写入仍进行时删除锁，否则可能破坏并发保护。
R2 仍使用对象存储的条件写入，不使用这些本地锁文件。
