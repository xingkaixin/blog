#!/usr/bin/env bun

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter as parseAstroFrontmatter } from "@astrojs/internal-helpers/frontmatter";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { translatedPath } from "../src/lib/i18n";
import { POST_FILE_PATTERN } from "../src/lib/post-schema";
import { parseTranslationFrontmatter } from "../src/lib/post-translation-schema";
import { parsePostSlug } from "../src/lib/published-post";
import { siteConfig } from "../src/lib/site";
import { readPublishedPostDocuments } from "./lib/post-catalog";

const ROOT = process.cwd();
const POSTS_DIR = path.join(ROOT, "content", "posts");
const TRANSLATIONS_DIR = path.join(ROOT, "content", "posts-en");
const SITE_ORIGIN = new URL(siteConfig.url).origin;

type MdastNode = {
  type: string;
  depth?: number;
  lang?: string | null;
  url?: string;
  identifier?: string;
  value?: string;
  children?: MdastNode[];
};

export type MarkdownStructure = {
  hasH1: boolean;
  headingLevels: number[];
  imageUrls: string[];
  codeBlockLanguages: string[];
  externalLinkCounts: Map<string, number>;
  unlocalizedBilingualLinks: string[];
};

function walkMdast(node: MdastNode, visitor: (node: MdastNode) => void): void {
  visitor(node);
  for (const child of node.children ?? []) {
    walkMdast(child, visitor);
  }
}

function normalizeAutolinkUrl(node: MdastNode, url: string): string {
  const isBareAutolink =
    node.children?.length === 1 &&
    node.children[0].type === "text" &&
    node.children[0].value === url;
  // GFM autolinks exclude ASCII punctuation like ")" but include fullwidth CJK punctuation like "）".
  return isBareAutolink ? url.replace(/[）。，；：！？》】」』]+$/u, "") : url;
}

function classifyLinkUrl(
  url: string,
  externalLinkCounts: Map<string, number>,
  unlocalizedBilingualLinks: string[],
): void {
  const trimmed = url.trim();
  if (!trimmed) {
    return;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.origin !== SITE_ORIGIN) {
        externalLinkCounts.set(trimmed, (externalLinkCounts.get(trimmed) ?? 0) + 1);
      }
    } catch {
      externalLinkCounts.set(trimmed, (externalLinkCounts.get(trimmed) ?? 0) + 1);
    }
    return;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    try {
      const parsed = new URL(trimmed, "https://example.invalid");
      const localized = translatedPath(parsed.pathname, "en");
      if (localized && parsed.pathname !== localized) {
        unlocalizedBilingualLinks.push(trimmed);
      } else if (localized && parsed.hash.length > 1) {
        let decodedHash = parsed.hash.slice(1);
        try {
          decodedHash = decodeURIComponent(decodedHash);
        } catch {
          // keep raw hash if percent-decoding fails
        }
        if (/\p{Script=Han}/u.test(decodedHash)) {
          unlocalizedBilingualLinks.push(`${trimmed} (Chinese anchor on English route)`);
        }
      }
    } catch {
      // ignore malformed relative links
    }
  }
}

export function analyzeMarkdownStructure(markdown: string): MarkdownStructure {
  const tree = fromMarkdown(markdown, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  }) as unknown as MdastNode;

  const definitions = new Map<string, string>();
  walkMdast(tree, (node) => {
    if (node.type === "definition" && node.identifier && node.url) {
      definitions.set(node.identifier.toLowerCase(), node.url);
    }
  });

  let hasH1 = false;
  const headingLevels: number[] = [];
  const imageUrls: string[] = [];
  const codeBlockLanguages: string[] = [];
  const externalLinkCounts = new Map<string, number>();
  const unlocalizedBilingualLinks: string[] = [];

  walkMdast(tree, (node) => {
    if (node.type === "heading" && typeof node.depth === "number") {
      if (node.depth === 1) {
        hasH1 = true;
      } else {
        headingLevels.push(node.depth);
      }
      return;
    }

    if (node.type === "code") {
      codeBlockLanguages.push((node.lang ?? "").trim().toLowerCase());
      return;
    }

    if (node.type === "image" && node.url) {
      imageUrls.push(node.url);
      return;
    }

    if (node.type === "imageReference" && node.identifier) {
      const resolved = definitions.get(node.identifier.toLowerCase());
      if (resolved) {
        imageUrls.push(resolved);
      }
      return;
    }

    if (node.type === "link" && node.url) {
      classifyLinkUrl(
        normalizeAutolinkUrl(node, node.url),
        externalLinkCounts,
        unlocalizedBilingualLinks,
      );
      return;
    }

    if (node.type === "linkReference" && node.identifier) {
      const resolved = definitions.get(node.identifier.toLowerCase());
      if (resolved) {
        classifyLinkUrl(resolved, externalLinkCounts, unlocalizedBilingualLinks);
      }
      return;
    }

    if (node.type === "html" && node.value) {
      for (const match of node.value.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
        if (match[1]) {
          imageUrls.push(match[1]);
        }
      }
      for (const match of node.value.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)) {
        if (match[1]) {
          classifyLinkUrl(match[1], externalLinkCounts, unlocalizedBilingualLinks);
        }
      }
    }
  });

  return {
    hasH1,
    headingLevels,
    imageUrls,
    codeBlockLanguages,
    externalLinkCounts,
    unlocalizedBilingualLinks,
  };
}

function diffLinkMultisets(source: Map<string, number>, translated: Map<string, number>): string[] {
  const diffs: string[] = [];
  const allUrls = new Set([...source.keys(), ...translated.keys()]);
  for (const url of allUrls) {
    const sourceCount = source.get(url) ?? 0;
    const translatedCount = translated.get(url) ?? 0;
    if (sourceCount !== translatedCount) {
      diffs.push(`${url} (source: ${sourceCount}, translated: ${translatedCount})`);
    }
  }
  return diffs;
}

export function computePostSourceHash(source: string): string {
  return crypto.createHash("sha256").update(source, "utf8").digest("hex").slice(0, 16);
}

export function extractMarkdownImageUrls(markdown: string): string[] {
  return analyzeMarkdownStructure(markdown).imageUrls;
}

export function countFencedCodeBlocks(markdown: string): number {
  return analyzeMarkdownStructure(markdown).codeBlockLanguages.length;
}

export function hasBodyH1(markdown: string): boolean {
  return analyzeMarkdownStructure(markdown).hasH1;
}

function stripFencedCodeBlocks(markdown: string): string {
  const lines: string[] = [];
  let fenceMarker: string | null = null;
  let fenceLength = 0;

  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    const fence = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fence) {
      if (fenceMarker === null) {
        fenceMarker = fence[1][0];
        fenceLength = fence[1].length;
      } else if (
        trimmed.startsWith(fenceMarker.repeat(fenceLength)) &&
        trimmed.replace(new RegExp(`^${fenceMarker}+`), "").trim() === ""
      ) {
        fenceMarker = null;
        fenceLength = 0;
      }
      continue;
    }
    if (fenceMarker === null) {
      lines.push(line);
    }
  }

  return lines.join("\n");
}

export function hanCharacterRatio(markdown: string): number {
  const plain = stripFencedCodeBlocks(markdown)
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/\s+/g, "");
  if (plain.length === 0) {
    return 0;
  }
  const hanCount = plain.match(/\p{Script=Han}/gu)?.length ?? 0;
  return hanCount / plain.length;
}

export type TranslationValidationIssue = {
  slug: string;
  message: string;
};

export function validateSingleTranslation(
  slug: string,
  postsDir = POSTS_DIR,
  translationsDir = TRANSLATIONS_DIR,
): TranslationValidationIssue[] {
  const issues: TranslationValidationIssue[] = [];
  const sourcePath = path.join(postsDir, `${slug}.md`);
  const translationPath = path.join(translationsDir, `${slug}.md`);

  if (!fs.existsSync(sourcePath)) {
    return [{ slug, message: `source post missing: ${sourcePath}` }];
  }
  if (!fs.existsSync(translationPath)) {
    return [{ slug, message: `missing English translation: content/posts-en/${slug}.md` }];
  }

  const sourceRaw = fs.readFileSync(sourcePath, "utf8");
  const expectedHash = computePostSourceHash(sourceRaw);
  const sourceParsed = parseAstroFrontmatter(sourceRaw);

  const translationRaw = fs.readFileSync(translationPath, "utf8");
  let translationParsed: ReturnType<typeof parseAstroFrontmatter>;
  try {
    translationParsed = parseAstroFrontmatter(translationRaw);
  } catch (error) {
    return [
      {
        slug,
        message: `failed to parse frontmatter: ${error instanceof Error ? error.message : String(error)}`,
      },
    ];
  }

  try {
    const fm = parseTranslationFrontmatter(slug, translationParsed.frontmatter);
    if (fm.sourceHash !== expectedHash) {
      issues.push({
        slug,
        message: `sourceHash mismatch (got ${fm.sourceHash}, expected ${expectedHash})`,
      });
    }
  } catch (error) {
    issues.push({
      slug,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  const body = translationParsed.content.trim();
  if (body.length === 0) {
    issues.push({ slug, message: "translated body is empty" });
    return issues;
  }

  const sourceStructure = analyzeMarkdownStructure(sourceParsed.content);
  const translatedStructure = analyzeMarkdownStructure(body);

  if (translatedStructure.hasH1) {
    issues.push({ slug, message: "translated body must not contain an H1 heading (# )" });
  }

  if (
    JSON.stringify(sourceStructure.headingLevels) !==
    JSON.stringify(translatedStructure.headingLevels)
  ) {
    issues.push({
      slug,
      message: `heading hierarchy mismatch (source: [${sourceStructure.headingLevels.join(", ")}], translated: [${translatedStructure.headingLevels.join(", ")}])`,
    });
  }

  if (JSON.stringify(sourceStructure.imageUrls) !== JSON.stringify(translatedStructure.imageUrls)) {
    issues.push({
      slug,
      message: `image URLs mismatch (source: ${sourceStructure.imageUrls.length}, translated: ${translatedStructure.imageUrls.length})`,
    });
  }

  if (
    JSON.stringify(sourceStructure.codeBlockLanguages) !==
    JSON.stringify(translatedStructure.codeBlockLanguages)
  ) {
    issues.push({
      slug,
      message: `code block structure/languages mismatch (source: [${sourceStructure.codeBlockLanguages.join(", ")}], translated: [${translatedStructure.codeBlockLanguages.join(", ")}])`,
    });
  }

  const externalLinkDiffs = diffLinkMultisets(
    sourceStructure.externalLinkCounts,
    translatedStructure.externalLinkCounts,
  );
  if (externalLinkDiffs.length > 0) {
    issues.push({
      slug,
      message: `external link URLs mismatch: ${externalLinkDiffs.join("; ")}`,
    });
  }

  if (translatedStructure.unlocalizedBilingualLinks.length > 0) {
    issues.push({
      slug,
      message: `unlocalized bilingual internal links: ${translatedStructure.unlocalizedBilingualLinks.join(", ")}`,
    });
  }

  const hanRatio = hanCharacterRatio(body);
  if (hanRatio > 0.08) {
    issues.push({
      slug,
      message: `too many untranslated Chinese characters remaining (${(hanRatio * 100).toFixed(1)}%)`,
    });
  }

  return issues;
}

export function validateAllTranslations(
  postsDir = POSTS_DIR,
  translationsDir = TRANSLATIONS_DIR,
): TranslationValidationIssue[] {
  const issues: TranslationValidationIssue[] = [];
  const publishedDocs = readPublishedPostDocuments(postsDir);
  const publishedSlugs = new Set(publishedDocs.map(({ post }) => post.slug));

  if (!fs.existsSync(translationsDir)) {
    return publishedDocs.map(({ post }) => ({
      slug: post.slug,
      message: `missing English translation: content/posts-en/${post.slug}.md`,
    }));
  }

  const entries = fs.readdirSync(translationsDir, { withFileTypes: true });
  const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  if (directories.length > 0) {
    issues.push({
      slug: "<directory>",
      message: `Only flat .md files are supported under ${translationsDir}, found directories: ${directories.join(", ")}`,
    });
  }

  for (const entry of entries) {
    if (!entry.isFile() || !path.matchesGlob(entry.name, POST_FILE_PATTERN)) {
      continue;
    }
    const slug = parsePostSlug(entry.name.replace(/\.md$/, ""), "translation filename");
    if (!publishedSlugs.has(slug)) {
      const sourcePath = path.join(postsDir, `${slug}.md`);
      if (!fs.existsSync(sourcePath)) {
        issues.push({
          slug,
          message: "orphan English translation with no matching Chinese source",
        });
      }
    }
  }

  for (const { post } of publishedDocs) {
    issues.push(...validateSingleTranslation(post.slug, postsDir, translationsDir));
  }

  return issues;
}

export function listPendingSlugs(
  postsDir = POSTS_DIR,
  translationsDir = TRANSLATIONS_DIR,
): string[] {
  const publishedDocs = readPublishedPostDocuments(postsDir);
  const pending: string[] = [];

  for (const { post } of publishedDocs) {
    const issues = validateSingleTranslation(post.slug, postsDir, translationsDir);
    if (issues.length > 0) {
      pending.push(post.slug);
    }
  }

  return pending;
}

if (import.meta.main) {
  const [command = "check", ...args] = process.argv.slice(2);

  if (command === "hash") {
    const slug = args[0];
    if (!slug) {
      console.error("Usage: bun scripts/validate-post-translations.ts hash <slug>");
      process.exit(1);
    }
    const sourcePath = path.join(POSTS_DIR, `${slug}.md`);
    if (!fs.existsSync(sourcePath)) {
      console.error(`Post not found: ${sourcePath}`);
      process.exit(1);
    }
    console.log(computePostSourceHash(fs.readFileSync(sourcePath, "utf8")));
  } else if (command === "pending") {
    const pending = listPendingSlugs();
    for (const slug of pending) {
      console.log(slug);
    }
  } else if (command === "check") {
    const issues =
      args.length > 0
        ? args.flatMap((slug) => validateSingleTranslation(slug))
        : validateAllTranslations();
    if (issues.length > 0) {
      console.error(`❌ 英文翻译校验失败（${issues.length} 项问题）：`);
      for (const issue of issues) {
        console.error(`  - ${issue.slug}: ${issue.message}`);
      }
      process.exit(1);
    }
    const count = args.length > 0 ? args.length : readPublishedPostDocuments(POSTS_DIR).length;
    console.log(`✅ 英文翻译校验通过（${count} 篇）`);
  } else {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }
}
