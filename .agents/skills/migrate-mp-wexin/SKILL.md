---
name: migrate-mp-wexin
description: 将 mp-wexin/2026 中标记为 published 的公众号文章迁移到博客。支持单篇迁移或按发布日期批量迁移。当用户说"迁移文章"、"migrate"、"导入"，或提到某篇文章的目录/slug 时触发。
metadata:
  version: "2.0.0"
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
4. **运行机械迁移脚本**（自动完成目标冲突检查、封面复制与按内容哈希移除正文重复封面、其余插图复制与路径改写、移除与标题完全重复的首行 H1、生成规范 frontmatter）：
   ```bash
   bun scripts/migrate-mp-wexin.ts \
     --source "<SOURCE_DIR>" \
     --slug "<slug>" \
     --cover "<cover-relative-file>" \
     --tags "Tag1,Tag2" \
     [--summary "<摘要>"]
   ```
5. **处理非重复 H1**：若正文仍残留非标题重复的 H1（脚本刻意保留），人工判断降级为 `##` / `###`，除此外不改写源文内容。
6. **同步生成英文译文**：按 `docs/post-translation.md` 创建 `content/posts-en/<slug>.md`（`sourceHash` 通过 `bun scripts/validate-post-translations.ts hash <slug>` 获取），并运行 `bun scripts/validate-post-translations.ts check <slug>`。
7. **构建验证**：全部迁移完成后运行 `bun run build`（或 `bun run isok`），确认封面、插图、双语搜索索引与两语页面产物正常，再汇总成功/跳过/失败列表。
