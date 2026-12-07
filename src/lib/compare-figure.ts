import { parseFrontmatter } from "@astrojs/internal-helpers/frontmatter";
import { resolvePostImage, type ResponsivePostImage } from "./post-images";
import { escapeXml } from "./xml-escaping";

export type CompareFeel = "silky" | "heavy" | "magnetic";

export type RenderedCompare = {
  html: string;
  caption?: string;
};

const VALID_FEELS = new Set<CompareFeel>(["silky", "heavy", "magnetic"]);
const SAFE_IMAGE_URL = /^(?:https?:\/\/|\/|\.\/|\.\.\/)/i;

function parseCompareYaml(source: string): Record<string, unknown> {
  const { frontmatter } = parseFrontmatter(`---\n${source}\n---\n`);
  return frontmatter as Record<string, unknown>;
}

function readOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function assertSafeImageUrl(url: string, field: "before" | "after"): void {
  if (!SAFE_IMAGE_URL.test(url)) {
    throw new Error(`对比图 ${field} 图片地址不受支持: ${url}`);
  }
}

function renderCompareMedia(
  url: string,
  alt: string,
): { html: string; responsive: ResponsivePostImage | null } {
  const responsive = resolvePostImage(url);
  if (!responsive) {
    if (url.startsWith("/posts/images/")) {
      throw new Error(`文章对比图没有对应的生成数据: ${url}`);
    }
    return {
      responsive: null,
      html: `<img src="${escapeXml(url)}" alt="${escapeXml(alt)}" loading="lazy" decoding="async" draggable="false" />`,
    };
  }

  const html = [
    "<picture>",
    `<source srcset="${escapeXml(responsive.mobileAvif)}" media="(max-width: 767px)" type="image/avif" />`,
    `<source srcset="${escapeXml(responsive.desktopAvif)}" media="(min-width: 768px)" type="image/avif" />`,
    `<source srcset="${escapeXml(responsive.mobile)}" media="(max-width: 767px)" type="image/webp" />`,
    `<source srcset="${escapeXml(responsive.desktop)}" media="(min-width: 768px)" type="image/webp" />`,
    `<img src="${escapeXml(responsive.webp)}" alt="${escapeXml(alt)}" width="${responsive.width}" height="${responsive.height}" loading="lazy" decoding="async" draggable="false" />`,
    "</picture>",
  ].join("");

  return { html, responsive };
}

export function extractCompareLabel(source: string): string | undefined {
  try {
    const raw = parseCompareYaml(source);
    return readOptionalString(raw.caption);
  } catch {
    return undefined;
  }
}

export function renderCompareBlock(source: string): RenderedCompare {
  const raw = parseCompareYaml(source);
  const beforeUrl = readOptionalString(raw.before);
  const afterUrl = readOptionalString(raw.after);
  if (!beforeUrl || !afterUrl) {
    throw new Error("compare 图块必须同时提供 before 与 after 图片地址");
  }
  assertSafeImageUrl(beforeUrl, "before");
  assertSafeImageUrl(afterUrl, "after");

  const beforeLabel = readOptionalString(raw.beforeLabel) ?? "Before";
  const afterLabel = readOptionalString(raw.afterLabel) ?? "After";
  const beforeAlt = readOptionalString(raw.beforeAlt) ?? beforeLabel;
  const afterAlt = readOptionalString(raw.afterAlt) ?? afterLabel;
  const caption = readOptionalString(raw.caption);

  const rawFeel = readOptionalString(raw.feel) ?? "silky";
  if (!VALID_FEELS.has(rawFeel as CompareFeel)) {
    throw new Error(`Unsupported compare feel "${rawFeel}"`);
  }
  const feel = rawFeel as CompareFeel;

  const rawInitial = typeof raw.initial === "number" ? raw.initial : Number(raw.initial ?? 50);
  const initial = Number.isFinite(rawInitial)
    ? Math.min(95, Math.max(5, Math.round(rawInitial)))
    : 50;

  const beforeMedia = renderCompareMedia(beforeUrl, beforeAlt);
  const afterMedia = renderCompareMedia(afterUrl, afterAlt);
  const sized = beforeMedia.responsive ?? afterMedia.responsive;
  const stageStyle = sized
    ? `--compare-pos: ${initial}%; aspect-ratio: ${sized.width} / ${sized.height}`
    : `--compare-pos: ${initial}%`;
  const sliderAria = `${beforeLabel} / ${afterLabel}`;

  const html = [
    `<div class="article-compare-stage" data-compare-stage data-compare-initial="${initial}" data-compare-feel="${feel}" style="${stageStyle}">`,
    `<div class="article-compare-layer article-compare-after" data-compare-after>${afterMedia.html}</div>`,
    `<div class="article-compare-layer article-compare-before" data-compare-before>${beforeMedia.html}</div>`,
    `<span class="article-compare-tag article-compare-tag-before" aria-hidden="true">${escapeXml(beforeLabel)}</span>`,
    `<span class="article-compare-tag article-compare-tag-after" aria-hidden="true">${escapeXml(afterLabel)}</span>`,
    `<div class="article-compare-divider" data-compare-divider aria-hidden="true"></div>`,
    `<div class="article-compare-handle-wrap" data-compare-handle-wrap>`,
    `<button type="button" class="article-compare-handle" data-compare-handle role="slider" aria-label="${escapeXml(sliderAria)}" aria-valuemin="2" aria-valuemax="98" aria-valuenow="${initial}">`,
    `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" /></svg>`,
    `</button>`,
    `</div>`,
    `</div>`,
  ].join("");

  return { html, caption };
}
