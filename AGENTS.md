# Agent 项目指南

所有构建、校验、类型检查与测试命令见 `package.json`（完整验证运行 `bun run isok`）。

## 按需查阅

- `CONTEXT.md`：文章、项目与照片的领域术语定义
- `docs/post-translation.md`：文章英文 AI 翻译的语气、忠实度与术语规范（新增或修改中文文章时默认同步更新英文版）
- `docs/photo-wall.md`：执行 `photos:*` 命令前的 R2/运维与并发安全说明

## Solid 2

- 修改 Solid 组件或响应式逻辑前，先读当前安装版本的 `node_modules/solid-js/CHEATSHEET.md`。
- 需要随状态更新的值，在 JSX、`createMemo` 或 `createEffect` 的第一个函数中读取。避免在组件初始化时解构或缓存这些值。
- 修改交互后，验证状态变化、重复操作和组件卸载，检查开发环境的响应式警告。

## 无法由自动化检查捕捉的约定

- **润色文章**：先指出原文位置、问题和建议改法，等用户明确指定后再修改正文。
- **字体子集**：`src/assets/fonts/` 不随 `bun run build` 更新；新文章标题、标签、相册名或节日 Logo 出现子集外字符时，手动运行 `bun run build && uv run scripts/subset-fonts.py && bun run build`。
- **线上部署**：`bun run deploy` 会修改线上环境，仅在用户明确要求时运行。`cf` 由 mise 全局安装，不加入项目依赖。验证部署产物用 `cf deploy --prebuilt --dry-run`，不要运行 `cf build` 或不带 `--prebuilt` 的 `cf deploy`。
- **UI 交付与复用**：有完整设计稿时一次交付完整改动，仅在用户明确要求时分阶段交付；优先复用 `src/components/ui/` 与 `src/lib/utils.ts` 的 `cn()`，仅存在真实变体时使用 `class-variance-authority`。
