# 文章英文翻译准则

每篇已发布中文文章（`content/posts/<slug>.md`）对应一份英文译文（`content/posts-en/<slug>.md`）。路径、frontmatter 契约、`sourceHash`、标题层级、图片 URL、代码块语言、外部链接与双语站内链接均由 `bun scripts/validate-post-translations.ts check <slug>` 自动校验（获取哈希：`bun scripts/validate-post-translations.ts hash <slug>`）。

以下为无法由脚本判定的翻译判断准则：

## 1. 风格与忠实度

- **直白、自然、克制的美式技术博客 / 随笔英文**。
- 保留作者的第一人称口吻（`I` / `we`）和短句节奏；不写成学术论文腔，不堆砌华丽修辞。
- 避免典型 AI 翻译套话（如 "In today's rapidly evolving landscape", "It is worth noting that", "Let's delve into", "In conclusion"）。
- **不增删内容**：保留原文所有段落、例子、数据、日期、引用与观点；不自行补充背景解释或总结段。
- **不添加 AI 声明**：页面模板已统一渲染 AI 翻译提示栏与原文切换按钮，正文不要加 "This post is AI-translated..."。
- `title` 结尾不加句号；`coverAlt` 若中文仅为 slug/文件名占位符，改写为简洁英文封面描述。

## 2. 术语与专有名词

- 保留原文已有的英文产品名、模型名、工具名、框架名、协议、命令与缩写（`Claude Code`、`Codex`、`MCP`、`WebMCP`、`Astro`、`Cloudflare Workers`、`Harness`、`Spec`、`Agent`、`LLM`、`Token`、`Prompt`、`Vibe Coding`、`Git`、`CLI`、`CI`、`PR`）。
- 常见中文技术词惯用译法：
  - 大模型 → `LLM` / `large language model`
  - 上下文 / 上下文窗口 / 上下文压缩 → `context` / `context window` / `context compaction`
  - 提示词 → `prompt`；幻觉 → `hallucination`
  - 代码审查 → `code review`；回归测试 → `regression test`；基准测试 / 评测 → `benchmark` / `eval`
  - 脚手架 / 工程底座 / 运行外壳 → `harness`（视语境）
  - 博客作者名保留 `XingKaiXin`。
- 影视、书籍、地名用标准英文名（《最后生还者》→ _The Last of Us_，《足球教练》→ _Ted Lasso_，《新闻编辑室》→ _The Newsroom_，清迈 → Chiang Mai，契迪龙寺 → Wat Chedi Luang，塔佩门 → Tha Phae Gate，宁曼路 → Nimman Road，松德寺 → Wat Suan Dok，静心湖 → Ang Kaew Lake，上海话 → Shanghainese）。
- 中文口语、俗语按语义自然意译；原文专门讨论某个中文词/方言/中文 Prompt 示例时，在英文解释旁用括号保留原中文词。
- 代码块内命令、代码逻辑、配置键名和终端输出原样保留，仅可翻译面向读者的长中文解释性注释；行内代码原样保留。
- `mermaid` 与 `chart` 图块属于面向读者的可视化内容：保留图块类型、结构、数值、CSS token 样式类与节点 ID，将节点文案、标题、轴标签、状态词与 `caption` 自然译为简洁英文。
