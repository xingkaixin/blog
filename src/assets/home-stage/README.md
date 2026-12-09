# 首页 2.5D 景深舞台素材

使用内置生图工具生成，画风与 `src/assets/footer/article-footer-master.png` 及 `src/assets/about/sofa-character.png` 保持一致（炭笔线稿 + 淡彩水彩）。所有母版为 1920×1080 WebP，页面由 Astro 通过 `<picture>` 输出响应式 AVIF（优先）与 WebP（回退）；首屏（`s1-*`）立即加载，其余幕在开始滚动或空闲后按需解码。

## 图层清单

- `s1-scene.webp`：客厅清晨底图（RGBA 透明窗玻璃挖空版：左侧保留浅灰绿粉墙给文案与大签名，右侧木窗 24 块玻璃挖透并保留木格与窗台陶土花瓶，承接 `travel-window/scenes/` 窗外远景）。
- `s1-near-canopy.webp`：客厅前景透明层（编织吊灯悬于 `XingKaiXin` 签名正前方构成 Z 轴夹层，右上与右下为龟背竹绿植）。
- `wipe-doorway.webp`：实木推拉门框与障子格转场柱（全高实心门脊覆盖 `x = 30.6%..69.4%`，用于客厅到暮色露台的单向 `clip-path` 遮罩切换）。
- `s2-scene.webp`：暮色露台底图（左下木地板承接挥手人物，右侧浅杏暮空承接卡片与列表）。
- `s2-near-maple.webp`：红枫前景透明层（锚定左上外缘，随滚动加速虚化掠出）。
- `s3-scene.webp`：深夜湖畔木屋书房底图（左侧暗墙承接片尾字幕，右侧夜窗承接书桌人物）。
- `s4-scene.webp`：月夜院子池塘底图（与文章页脚湖畔书屋同场景夜景版，顶部 40% 夜空承接标题文案）。
- `s4-near-reeds-left.webp` / `s4-near-reeds-right.webp`：左右拆分的暗夜垂柳与芦苇前景景框。
