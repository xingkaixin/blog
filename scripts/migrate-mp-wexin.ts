#!/usr/bin/env bun

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter as parseAstroFrontmatter } from "@astrojs/internal-helpers/frontmatter";
import { parsePostSlug } from "../src/lib/published-post";
import { parsePublishedPostDocument } from "./lib/post-catalog";
import {
  createR2PostMediaStore,
  defaultPostMediaPaths,
  FilePostMediaStore,
  publishPostMedia,
  readCoverManifest,
  readPostImageManifest,
  type PostMediaStore,
} from "./lib/post-media-publisher";

export type MigrateWechatOptions = {
  sourceDir: string;
  slug: string;
  cover: string;
  tags: string[];
  summary?: string;
  coverAlt?: string;
  rootDir?: string;
  mediaStore?: PostMediaStore;
  outputDir?: string;
};

export type MigrateWechatResult = {
  slug: string;
  postPath: string;
  coverFilename: string;
  publishedImages: string[];
  uploadedObjects: number;
  skippedObjects: number;
  removedCoverRefs: number;
  strippedDuplicateH1: boolean;
  publishedDate: string;
  title: string;
};

const SUPPORTED_COVER_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function parseMetaYaml(sourceDir: string): {
  status: string;
  title: string;
  publishedDate: string;
} {
  const metaPath = path.join(sourceDir, "meta.yaml");
  if (!fs.existsSync(metaPath)) {
    throw new Error(`meta.yaml not found: ${metaPath}`);
  }
  const raw = fs.readFileSync(metaPath, "utf8");
  const { frontmatter } = parseAstroFrontmatter(`---\n${raw}\n---\n`);
  const status = typeof frontmatter.status === "string" ? frontmatter.status.trim() : "";
  const title = typeof frontmatter.title === "string" ? frontmatter.title.trim() : "";
  const rawPublished = frontmatter.published_date;
  const publishedDate =
    rawPublished instanceof Date
      ? rawPublished.toISOString().slice(0, 10)
      : typeof rawPublished === "string"
        ? rawPublished.trim()
        : "";

  if (status !== "published") {
    throw new Error(`Expected meta.yaml status "published", got "${status || "(empty)"}"`);
  }
  if (!title) {
    throw new Error("meta.yaml is missing non-empty title");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedDate)) {
    throw new Error(
      `meta.yaml is missing valid YYYY-MM-DD published_date (got "${publishedDate || "(empty)"}")`,
    );
  }
  return { status, title, publishedDate };
}

function normalizeHeadingForCompare(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function stripDuplicateLeadingH1(body: string, title: string): { body: string; stripped: boolean } {
  const lines = body.split(/\r?\n/);
  const firstNonEmptyIndex = lines.findIndex((line) => line.trim().length > 0);
  if (firstNonEmptyIndex === -1) {
    return { body, stripped: false };
  }
  const match = /^#\s+(.+)$/.exec(lines[firstNonEmptyIndex].trim());
  if (!match) {
    return { body, stripped: false };
  }
  if (normalizeHeadingForCompare(match[1]) !== normalizeHeadingForCompare(title)) {
    return { body, stripped: false };
  }

  let nextIndex = firstNonEmptyIndex + 1;
  while (nextIndex < lines.length && lines[nextIndex].trim() === "") {
    nextIndex += 1;
  }
  const remaining = [...lines.slice(0, firstNonEmptyIndex), ...lines.slice(nextIndex)].join("\n");
  return { body: remaining, stripped: true };
}

function isLocalAssetRef(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) {
    return false;
  }
  if (/^(https?:|data:|mailto:|#|\/posts\/images\/)/i.test(trimmed)) {
    return false;
  }
  return true;
}

function resolveSourceAsset(sourceDir: string, ref: string): string {
  const cleaned = ref.split(/[?#]/)[0];
  let decoded = cleaned;
  try {
    decoded = decodeURIComponent(cleaned);
  } catch {
    decoded = cleaned;
  }
  const resolved = path.resolve(sourceDir, decoded);
  const relative = path.relative(sourceDir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Image reference escapes source directory: ${ref}`);
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`Referenced image not found in source directory: ${ref}`);
  }
  return resolved;
}

function yamlDoubleQuoted(value: string): string {
  return JSON.stringify(value);
}

export async function migrateWechatPost(
  options: MigrateWechatOptions,
): Promise<MigrateWechatResult> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const sourceDir = path.resolve(options.sourceDir);
  const slug = parsePostSlug(options.slug, "slug");

  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(`Source directory not found: ${sourceDir}`);
  }

  const { title, publishedDate } = parseMetaYaml(sourceDir);
  const readmePath = path.join(sourceDir, "README.md");
  if (!fs.existsSync(readmePath)) {
    throw new Error(`README.md not found: ${readmePath}`);
  }

  const postsDir = path.join(rootDir, "content", "posts");
  const postPath = path.join(postsDir, `${slug}.md`);
  const { coversFile, postImagesFile } = defaultPostMediaPaths(rootDir);

  if (fs.existsSync(postPath)) {
    throw new Error(`Target post already exists: ${postPath}`);
  }

  const existingCovers = Object.keys(readCoverManifest(coversFile)).filter(
    (name) => name.slice(0, -path.extname(name).length) === slug,
  );
  if (existingCovers.length > 0) {
    throw new Error(`Target cover already exists in covers manifest: ${existingCovers.join(", ")}`);
  }

  const existingPostImages = Object.keys(readPostImageManifest(postImagesFile)).filter((key) =>
    key.startsWith(`/posts/images/${slug}/`),
  );
  if (existingPostImages.length > 0) {
    throw new Error(
      `Target post images already exist in post-images manifest: ${existingPostImages.join(", ")}`,
    );
  }

  const coverSourcePath = resolveSourceAsset(sourceDir, options.cover);
  const coverExt = path.extname(coverSourcePath).toLowerCase();
  if (!SUPPORTED_COVER_EXTENSIONS.has(coverExt)) {
    throw new Error(`Unsupported cover extension "${coverExt}" for ${options.cover}`);
  }
  const coverHash = sha256File(coverSourcePath);
  const coverFilename = `${slug}${coverExt}`;

  const abstractPath = path.join(sourceDir, "abstract.md");
  const summarySource =
    options.summary?.trim() ||
    (fs.existsSync(abstractPath) ? fs.readFileSync(abstractPath, "utf8").trim() : "");
  const summary = summarySource.replace(/\s*\r?\n\s*/g, " ").trim();
  if (!summary) {
    throw new Error(
      "Missing summary: provide --summary or include abstract.md in source directory",
    );
  }

  const tags = options.tags.map((tag) => tag.trim()).filter(Boolean);
  if (tags.length === 0) {
    throw new Error("Missing tags: provide at least one tag via --tags");
  }

  const rawBody = fs.readFileSync(readmePath, "utf8");
  const { body: bodyAfterH1, stripped: strippedDuplicateH1 } = stripDuplicateLeadingH1(
    rawBody,
    title,
  );

  const stagedCopies = new Map<string, { source: string; hash: string }>();
  let removedCoverRefs = 0;

  function stageImageRef(ref: string): { kind: "cover" } | { kind: "image"; destUrl: string } {
    const resolved = resolveSourceAsset(sourceDir, ref);
    const hash = sha256File(resolved);
    if (hash === coverHash) {
      removedCoverRefs += 1;
      return { kind: "cover" };
    }
    const baseName = path.basename(resolved);
    const existing = stagedCopies.get(baseName);
    if (existing && existing.hash !== hash) {
      throw new Error(
        `Two distinct body images share basename "${baseName}": ${existing.source} vs ${resolved}`,
      );
    }
    stagedCopies.set(baseName, { source: resolved, hash });
    return { kind: "image", destUrl: `/posts/images/${slug}/${baseName}` };
  }

  const outLines: string[] = [];
  let fenceMarker: string | null = null;
  let fenceLength = 0;

  for (const line of bodyAfterH1.split(/\r?\n/)) {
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
      outLines.push(line);
      continue;
    }

    if (fenceMarker !== null) {
      outLines.push(line);
      continue;
    }

    let lineHadCoverRemoval = false;
    let updated = line.replace(
      /!\[([^\]]*)]\(([^)\s]+)(\s+["'][^"']*["'])?\)/g,
      (full, alt: string, url: string, titleSuffix: string | undefined) => {
        if (!isLocalAssetRef(url)) {
          return full;
        }
        const decision = stageImageRef(url);
        if (decision.kind === "cover") {
          lineHadCoverRemoval = true;
          return "";
        }
        return `![${alt}](${decision.destUrl}${titleSuffix ?? ""})`;
      },
    );

    updated = updated.replace(
      /<img\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>/gi,
      (full, before: string, quote: string, url: string, after: string) => {
        if (!isLocalAssetRef(url)) {
          return full;
        }
        const decision = stageImageRef(url);
        if (decision.kind === "cover") {
          lineHadCoverRemoval = true;
          return "";
        }
        return `<img${before}src=${quote}${decision.destUrl}${quote}${after}>`;
      },
    );

    if (lineHadCoverRemoval && updated.trim() === "") {
      continue;
    }
    outLines.push(updated);
  }

  const normalizedBody = outLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const coverAlt = options.coverAlt?.trim() || title;
  const frontmatterLines = [
    "---",
    `title: ${yamlDoubleQuoted(title)}`,
    `date: ${yamlDoubleQuoted(publishedDate)}`,
    `summary: ${yamlDoubleQuoted(summary)}`,
    "tags:",
    ...tags.map((tag) => `  - ${yamlDoubleQuoted(tag)}`),
    `cover: ${coverFilename}`,
    `coverAlt: ${yamlDoubleQuoted(coverAlt)}`,
    "---",
  ];
  const finalContent = `${frontmatterLines.join("\n")}\n\n${normalizedBody}\n`;

  const ownedStore: PostMediaStore | null = options.mediaStore
    ? null
    : options.outputDir
      ? new FilePostMediaStore(options.outputDir)
      : createR2PostMediaStore();
  const store = options.mediaStore ?? ownedStore!;

  let mediaResult;
  try {
    mediaResult = await publishPostMedia({
      covers: [{ sourceFile: coverSourcePath, coverFilename }],
      postImages: [...stagedCopies.entries()].map(([filename, { source }]) => ({
        sourceFile: source,
        slug,
        filename,
      })),
      store,
      rootDir,
    });
  } finally {
    ownedStore?.close?.();
  }

  const publishedImages = [...stagedCopies.keys()].map(
    (baseName) => `/posts/images/${slug}/${baseName}`,
  );

  fs.mkdirSync(postsDir, { recursive: true });
  fs.writeFileSync(postPath, finalContent, "utf8");

  // Validate against the repository's canonical frontmatter schema when writing into the default root.
  if (rootDir === process.cwd()) {
    parsePublishedPostDocument(slug, finalContent);
  }

  return {
    slug,
    postPath,
    coverFilename,
    publishedImages,
    uploadedObjects: mediaResult.uploadedObjects,
    skippedObjects: mediaResult.skippedObjects,
    removedCoverRefs,
    strippedDuplicateH1,
    publishedDate,
    title,
  };
}

function parseCliArgs(argv: string[]): MigrateWechatOptions {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${token}`);
    }
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    values.set(key, value);
    i += 1;
  }

  const sourceDir = values.get("source");
  const slug = values.get("slug");
  const cover = values.get("cover");
  const tagsRaw = values.get("tags") ?? "";
  if (!sourceDir || !slug || !cover) {
    throw new Error(
      "Usage: bun scripts/migrate-mp-wexin.ts --source <dir> --slug <slug> --cover <file> --tags <a,b> [--summary <text>] [--cover-alt <text>] [--output <dir>]",
    );
  }

  return {
    sourceDir,
    slug,
    cover,
    tags: tagsRaw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    summary: values.get("summary"),
    coverAlt: values.get("cover-alt"),
    outputDir: values.get("output"),
  };
}

if (import.meta.main) {
  const result = await migrateWechatPost(parseCliArgs(process.argv.slice(2)));
  console.log(
    `✅ 已迁移 ${result.slug}（date=${result.publishedDate}, cover=${result.coverFilename}, 插图=${result.publishedImages.length}, R2 上传=${result.uploadedObjects}/跳过=${result.skippedObjects}, 移除重复封面引用=${result.removedCoverRefs}, 移除重复首行H1=${result.strippedDuplicateH1}）`,
  );
}
