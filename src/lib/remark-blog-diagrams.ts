import crypto from "node:crypto";
import { renderMermaidSVG } from "beautiful-mermaid";
import { extractDeclarativeChartLabel, renderDeclarativeChart } from "./chart-svg";
import { extractCompareLabel, renderCompareBlock } from "./compare-figure";
import { escapeXml } from "./xml-escaping";

type MdastNode = {
  type: string;
  lang?: string | null;
  meta?: string | null;
  value?: string;
  children?: MdastNode[];
};

const MERMAID_OPTIONS = {
  bg: "var(--surface)",
  fg: "var(--ink-800)",
  line: "var(--ink-400)",
  accent: "var(--ink-500)",
  muted: "var(--ink-500)",
  surface: "var(--diag-node-bg)",
  border: "var(--ink-200)",
  padding: 20,
  nodeSpacing: 26,
  layerSpacing: 42,
  transparent: true,
} as const;

function parseCaptionMeta(meta: string | null | undefined): string | undefined {
  if (!meta) {
    return undefined;
  }
  const match = /\bcaption=(?:"([^"]+)"|'([^']+)')/.exec(meta);
  const value = (match?.[1] ?? match?.[2])?.trim();
  return value || undefined;
}

function sanitizeMermaidSvg(
  rawSvg: string,
  source: string,
  figureNumber: number,
  ariaLabel: string,
): string {
  const hash = crypto.createHash("sha256").update(source, "utf8").digest("hex").slice(0, 8);
  const prefix = `mmd-${figureNumber}-${hash}-`;

  let svg = rawSvg
    .replace(/@import\s+url\([^)]*\);?\s*/g, "")
    .replace(/text\s*\{\s*font-family:[^}]+\}/g, "text { font-family: var(--font-sans); }")
    .replaceAll('rx="0" ry="0"', 'rx="6" ry="6"');

  const ids = new Set<string>();
  for (const match of svg.matchAll(/\bid="([^"]+)"/g)) {
    if (match[1]) {
      ids.add(match[1]);
    }
  }
  for (const id of ids) {
    const scoped = `${prefix}${id}`;
    svg = svg
      .replaceAll(`id="${id}"`, `id="${scoped}"`)
      .replaceAll(`url(#${id})`, `url(#${scoped})`)
      .replaceAll(`href="#${id}"`, `href="#${scoped}"`);
  }

  const viewBoxMatch = /\bviewBox="[^"]*\s+([\d.]+)\s+[\d.]+"/.exec(svg);
  const intrinsicWidth = viewBoxMatch ? Math.round(Number(viewBoxMatch[1])) : 640;
  const mobileMinWidth = Math.min(Math.max(intrinsicWidth, 240), 640);

  return svg
    .replace(/^<svg\b/, `<svg role="img" aria-label="${escapeXml(ariaLabel)}"`)
    .replace(
      /\bstyle="([^"]*)"/,
      (_match, styles: string) => `style="${styles};--diagram-min-w:${mobileMinWidth}px"`,
    );
}

function wrapFigureHtml(options: {
  content: string;
  figureNumber: number;
  kind: "mermaid" | "chart" | "compare";
  kindLabel: string;
  caption?: string;
}): string {
  const num = `FIG. ${String(options.figureNumber).padStart(2, "0")}`;
  const footer = options.caption
    ? `<figcaption class="article-figure-footer"><span class="article-figure-caption"><span class="article-figure-num">${num}</span><span>${escapeXml(options.caption)}</span></span><span class="article-figure-kind">${escapeXml(options.kindLabel)}</span></figcaption>`
    : "";

  return `<figure class="article-figure" data-figure-kind="${options.kind}"><div class="article-figure-stage">${options.content}</div>${footer}</figure>`;
}

function transformChildren(parent: MdastNode, state: { count: number }): void {
  const children = parent.children;
  if (!children) {
    return;
  }

  for (let i = 0; i < children.length; i += 1) {
    const node = children[i];
    if (node.type === "code") {
      const lang = (node.lang ?? "").trim().toLowerCase();
      if (lang === "mermaid") {
        const source = (node.value ?? "").trim();
        const caption = parseCaptionMeta(node.meta);
        const rawSvg = renderMermaidSVG(source, MERMAID_OPTIONS);
        state.count += 1;
        const svg = sanitizeMermaidSvg(rawSvg, source, state.count, caption ?? "Diagram");
        children[i] = {
          type: "html",
          value: wrapFigureHtml({
            content: svg,
            figureNumber: state.count,
            kind: "mermaid",
            kindLabel: "mermaid",
            caption,
          }),
        };
        continue;
      }

      if (lang === "chart") {
        const source = (node.value ?? "").trim();
        const rendered = renderDeclarativeChart(source);
        const caption = rendered.caption ?? parseCaptionMeta(node.meta);
        state.count += 1;
        children[i] = {
          type: "html",
          value: wrapFigureHtml({
            content: rendered.svg,
            figureNumber: state.count,
            kind: "chart",
            kindLabel: rendered.kindLabel,
            caption,
          }),
        };
        continue;
      }

      if (lang === "compare") {
        const source = (node.value ?? "").trim();
        const rendered = renderCompareBlock(source);
        const caption = rendered.caption ?? parseCaptionMeta(node.meta);
        state.count += 1;
        children[i] = {
          type: "html",
          value: wrapFigureHtml({
            content: rendered.html,
            figureNumber: state.count,
            kind: "compare",
            kindLabel: "compare",
            caption,
          }),
        };
        continue;
      }
    }

    transformChildren(node, state);
  }
}

export function remarkBlogDiagrams() {
  return (tree: MdastNode) => {
    transformChildren(tree, { count: 0 });
  };
}

function replaceFeedDiagramNodes(parent: MdastNode, postUrl?: string): void {
  const children = parent.children;
  if (!children) {
    return;
  }

  for (let i = 0; i < children.length; i += 1) {
    const node = children[i];
    if (node.type === "code") {
      const lang = (node.lang ?? "").trim().toLowerCase();
      if (lang === "mermaid" || lang === "chart" || lang === "compare") {
        const label =
          (lang === "chart"
            ? extractDeclarativeChartLabel(node.value ?? "")
            : lang === "compare"
              ? extractCompareLabel(node.value ?? "")
              : undefined) ?? parseCaptionMeta(node.meta);
        const noun = lang === "compare" ? "对比图" : "图表";
        const desc = label ? `${noun}：${escapeXml(label)}` : noun;
        const link = postUrl
          ? `（<a href="${escapeXml(postUrl)}">前往原文查看</a>）`
          : "（请前往原文查看）";
        children[i] = {
          type: "html",
          value: `<p><em>[${desc}${link}]</em></p>`,
        };
        continue;
      }
    }
    replaceFeedDiagramNodes(node, postUrl);
  }
}

export function remarkFeedDiagrams(postUrl?: string) {
  return (tree: MdastNode) => {
    replaceFeedDiagramNodes(tree, postUrl);
  };
}
