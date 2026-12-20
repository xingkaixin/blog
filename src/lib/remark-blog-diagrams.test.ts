import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { describe, expect, it } from "vitest";
import { rehypeBlogContent } from "./rehype-blog-content";
import { remarkBlogDiagrams, remarkFeedDiagrams } from "./remark-blog-diagrams";
import { shikiCodeEnhancements } from "./shiki-code-enhancements";

async function renderMarkdown(markdown: string) {
  const processor = await createMarkdownProcessor({
    syntaxHighlight: "shiki",
    shikiConfig: {
      theme: "css-variables",
      transformers: [shikiCodeEnhancements()],
    },
    remarkPlugins: [remarkBlogDiagrams],
    rehypePlugins: [rehypeBlogContent],
  });
  return processor.render(markdown);
}

describe("remark blog diagrams & code enhancements", () => {
  it("renders mermaid fences as inline SVG figures without external font imports", async () => {
    const { code } = await renderMarkdown(
      [
        '```mermaid caption="网关校验流程"',
        "flowchart LR",
        '  A["Opus 4.8"] --> B["Haiku 4.5"]',
        "  class B warn",
        "```",
      ].join("\n"),
    );

    expect(code).toContain('class="article-figure" data-figure-kind="mermaid"');
    expect(code).toContain('class="pele pele-flowchart"');
    expect(code).toContain('aria-label="网关校验流程"');
    expect(code).toContain("--diagram-min-w:");
    expect(code).toContain("pele-node pele-shape-rect warn");
    expect(code).toContain("FIG. 01");
    expect(code).toContain("网关校验流程");
    expect(code).not.toContain("fonts.googleapis.com");
    expect(code).not.toContain("code-block-shell");
  });

  it("scopes SVG IDs across repeated identical mermaid blocks to avoid collisions", async () => {
    const { code } = await renderMarkdown(
      [
        "```mermaid",
        "flowchart LR",
        "  accTitle: 网关校验流程",
        "  A --> B",
        "```",
        "",
        "```mermaid",
        "flowchart LR",
        "  accTitle: 网关校验流程",
        "  A --> B",
        "```",
      ].join("\n"),
    );

    const svgIds = [...code.matchAll(/(?<![-\w])id="([^"]+)"/g)].map((m) => m[1]);
    expect(svgIds.length).toBeGreaterThanOrEqual(2);
    expect(new Set(svgIds).size).toBe(svgIds.length);
  });

  it("renders declarative stacked-bar, line, and stack charts to static SVG", async () => {
    const { code } = await renderMarkdown(
      [
        "```chart",
        "type: stacked-bar",
        "title: Token 对比",
        "caption: 实测对照",
        "series: [未命中, 命中]",
        "rows:",
        '  - { label: 方案 A, values: [6818, 13568], note: "-28.3%", highlight: true }',
        "```",
        "",
        "```chart",
        "type: line",
        "title: 写入成本",
        "caption: 写入费拐点",
        'x: ["1 次", "2 次", "3 次"]',
        'yUnit: "×"',
        'breakeven: { x: "2 次", y: 2.5, label: "平衡点 · 2 次" }',
        "series:",
        "  - { name: 30m, values: [1.25, 2.5, 3.75] }",
        "  - { name: 12h, values: [2.5, 2.5, 2.5], style: dashed }",
        "```",
        "",
        "```chart",
        "type: stack",
        "caption: 五层架构",
        "groups:",
        "  - { from: 0, to: 0, title: 静态区, tone: teal }",
        "layers:",
        "  - { code: L1, title: 绝对静态, description: System Prompt, tone: teal, status: 复用 }",
        "```",
      ].join("\n"),
    );

    expect(code).toContain('data-figure-kind="chart"');
    expect(code).toContain("FIG. 01");
    expect(code).toContain("FIG. 02");
    expect(code).toContain("FIG. 03");
    expect(code).toContain("平衡点 · 2 次");
    expect(code).toContain("System Prompt");
  });

  it("fails fast on unsupported chart types", async () => {
    await expect(renderMarkdown(["```chart", "type: pie", "```"].join("\n"))).rejects.toThrow(
      'Unsupported chart type "pie"',
    );
  });

  it("wraps code blocks at build time and supports line highlights and diff annotations", async () => {
    const { code } = await renderMarkdown(
      [
        "```ts {2}",
        "const a = 1;",
        "const b = 2;",
        "const oldVal = 3; // [!code --]",
        "const newVal = 4; // [!code ++]",
        "```",
      ].join("\n"),
    );

    expect(code).toContain('class="code-block-shell" data-code-shell="static"');
    expect(code).toContain('class="code-block-lang">ts</span>');
    expect(code).toContain("data-line-numbers");
    expect(code).toContain("is-highlight");
    expect(code).toContain("is-del");
    expect(code).toContain("is-add");
    expect(code).not.toContain("[!code");
  });

  it("marks added and removed lines in unified diff fences without flagging file headers", async () => {
    const { code } = await renderMarkdown(
      [
        "```diff",
        "--- a/tool.ts",
        "+++ b/tool.ts",
        " const limit = 3;",
        "-const runId = crypto.randomUUID();",
        "+const runId = await api.memo('ci.run', crypto.randomUUID(), ctx);",
        "---i;",
        "+++i;",
        "```",
      ].join("\n"),
    );

    const lines = [...code.matchAll(/<span class="([^"]*line[^"]*)">/g)].map((m) => m[1]);
    expect(lines[0]).not.toContain("is-del");
    expect(lines[1]).not.toContain("is-add");
    expect(lines[2]).not.toContain("is-add");
    expect(lines[2]).not.toContain("is-del");
    expect(lines[3]).toContain("is-del");
    expect(lines[4]).toContain("is-add");
    expect(lines[5]).toContain("is-del");
    expect(lines[6]).toContain("is-add");
  });

  it("renders compare fences into interactive before/after figures and degrades cleanly in feeds", async () => {
    const markdown = [
      "```compare",
      "before: https://example.com/before.webp",
      "after: https://example.com/after.webp",
      "beforeLabel: 原片直出",
      "afterLabel: 胶片调色",
      "caption: 京都调色前后对比",
      "initial: 40",
      "feel: magnetic",
      "```",
    ].join("\n");

    const { code } = await renderMarkdown(markdown);
    expect(code).toContain('class="article-figure" data-figure-kind="compare"');
    expect(code).toContain('data-compare-initial="40" data-compare-feel="magnetic"');
    expect(code).toContain("原片直出");
    expect(code).toContain("胶片调色");
    expect(code).toContain("FIG. 01");
    expect(code).toContain("京都调色前后对比");

    const feedProcessor = await createMarkdownProcessor({
      remarkPlugins: [[remarkFeedDiagrams, "https://xingkaixin.me/posts/demo/"]],
    });
    const feed = await feedProcessor.render(markdown);
    expect(feed.code).toContain("对比图：京都调色前后对比");
    expect(feed.code).toContain("https://xingkaixin.me/posts/demo/");
  });

  it("fails fast on invalid compare fences", async () => {
    await expect(
      renderMarkdown(
        [
          "```compare",
          "before: /posts/images/missing.png",
          "after: https://example.com/a.png",
          "```",
        ].join("\n"),
      ),
    ).rejects.toThrow("文章对比图没有对应的生成数据");

    await expect(
      renderMarkdown(
        [
          "```compare",
          "before: https://example.com/a.png",
          "after: https://example.com/b.png",
          "feel: rubber",
          "```",
        ].join("\n"),
      ),
    ).rejects.toThrow('Unsupported compare feel "rubber"');
  });
});
