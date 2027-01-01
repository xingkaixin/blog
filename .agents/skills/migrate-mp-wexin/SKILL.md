---
name: migrate-mp-wexin
description: 将 mp-wexin/2026 中标记为 published 的公众号文章迁移到博客。支持单篇迁移或按发布日期批量迁移。当用户说"迁移文章"、"migrate"、"导入"，或提到某篇文章的目录/slug 时触发。
metadata:
  version: "3.0.0"
---

# migrate-mp-wexin

将公众号文章迁移到本博客（默认源根目录：`/Users/Kevin/workspace/projects/personal/mp-wexin/2026`；如用户提供离线目录则以用户指定路径为准）。源目录保持只读，不修改源文。

## 工作流（逐篇顺序执行）

1. **筛选待迁移文章**：读取源目录 `meta.yaml`，只处理 `status: published` 且 `published_date` 非空、尚未在 `content/posts/` 中存在的文章。
2. **判断 slug 与封面**：
   - `slug`：纯英文/连字符目录名直接转小写并用连字符；含中文时按标题译为简洁英文连字符 slug。
   - `cover`：结合源目录、`cover.md` 与正文确定真实封面文件（不要默认把第一张正文插图当封面）；原扩展名由脚本自动保留。
3. **准备摘要与标签**：
   - 源目录有 `abstract.md` 时脚本自动读取；否则由当前 Agent 总结 1–3 句直白中文摘要（50–150 字）。
   - 根据正文选择 2–5 个标签。
4. **运行机械迁移脚本**（自动完成目标冲突检查、按内容哈希移除正文重复封面、本地转码封面与插图为 WebP/AVIF 变体并上传 R2、更新 `src/lib/generated/covers.json` 与 `post-images.json`、改写正文图片逻辑路径、移除与标题完全重复的首行 H1、生成规范 frontmatter；不向仓库写入任何 PNG/原图或 `public/` 图片产物，需要 `.env` 中的 R2 凭据）：
   ```bash
   bun scripts/migrate-mp-wexin.ts \
     --source "<SOURCE_DIR>" \
     --slug "<slug>" \
     --cover "<cover-relative-file>" \
     --tags "Tag1,Tag2" \
     [--summary "<摘要>"]
   ```
5. **处理非重复 H1**：若正文仍残留非标题重复的 H1（脚本刻意保留），人工判断降级为 `##` / `###`。
6. **评估博客专属可读性增强（默认认真评估，有结构/数据增益就补，不凑数）**：
   公众号排版受限无法嵌入构建期矢量图、交互对比与代码高亮增强，迁移后在**不改动原文观点、段落与事实**的前提下评估以下四项：
   - **区分插画与信息图**：公众号配图多为手绘概念插画，作用是建立直觉与阅读节奏；只要插画没有清晰表达出具体的判断分支、分层结构、状态流转或对照数值，就**不算**已覆盖，仍应评估补充构建期图块。
   - **补充或升级结构图（流程图 / 因果图 / 分层架构图）**：
     - 原文存在 `text` / ASCII 框图时，直接替换为对应构建期图块。
     - 原文虽无 ASCII 框图，但核心机制包含**多步分流/判定链路、双路径故障对比、状态/因果收敛，或 3 层及以上的架构/隔离分层**，且画成图明显比纯文字更易扫读时，主动补充 **1 张**（单篇一般不超过 1 张；纯观点随笔或简单线性步骤清单跳过）：
       - 流程/分流/状态/因果/时序图：使用 ` ```mermaid caption="..." `（节点重点区分用站点预置语义类名，如 `class B warn`、`class D risk`、`class ERR reject`、`class OK pass` 或 `teal`/`amber`/`accent`，不要在 `classDef` 里写 `var(--...)`）。
       - 分层架构/上下文堆叠/多级隔离图：使用 ` ```chart `（`type: stack`，配置 `groups` 与 `layers`；每层 `description` 保持简短，中文约 20 字内、英文约 40 字符内以免横向溢出）。
   - **按需补充数据对比或趋势图**：当原文包含**多组明确可对比的实测构成数据（两段堆叠）或成本/趋势拐点**、且现有配图未以数据图形式呈现时，补充 ` ```chart `（支持 `type: stacked-bar`、`line`）。
   - **合并前后对比双图**：仅当原文同时包含两张尺寸与构图一致、明确用于前后对照的插图（如界面改版前后、照片修图前后、同一视图优化前后）时，可合并为交互式对比图块：
     ```compare
     before: /posts/images/<slug>/before.png
     after: /posts/images/<slug>/after.png
     beforeLabel: 改版前
     afterLabel: 改版后
     caption: 改版前后对照
     ```
     支持可选 `initial`（5–95，默认 50）与 `feel`（`silky` / `heavy` / `magnetic`）。不为单图或构图不一致的两张图硬套。
   - **代码块语言与重点行**：为漏写语言标识的真实代码补全语言名；如需强调某关键行或改法对照，可使用围栏行高亮（如 ` ```ts {3} `）或行尾 `// [!code ++]` / `// [!code --]`。文件名无需强求，不虚构文件名。
   - **红线**：严禁编造原文没有的数字、步骤或架构细节；已有清晰信息图/数据图覆盖同一逻辑时不重复画；纯观点或简单清单文不硬画。
7. **同步生成英文译文**：按 `docs/post-translation.md` 创建 `content/posts-en/<slug>.md`（`sourceHash` 必须在第 5–6 步定稿后通过 `bun scripts/validate-post-translations.ts hash <slug>` 获取），并同步翻译 `mermaid` / `chart` / `compare` 内的标签与图注（`beforeLabel`、`afterLabel`、`caption` 等），最后运行 `bun scripts/validate-post-translations.ts check <slug>`。
8. **构建验证**：全部迁移完成后运行 `bun run build`（或 `bun run isok`），确认 R2 封面/插图映射、OG 图、图表 SVG、双语搜索索引与两语页面产物正常，再汇总成功/跳过/失败列表。
