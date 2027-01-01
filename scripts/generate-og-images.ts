#!/usr/bin/env bun

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import satori, { type SatoriOptions } from "satori";
import sharp from "sharp";
import { formatCalendarDate } from "../src/lib/calendar-date";
import { resolveCover } from "../src/lib/covers";
import type { Locale } from "../src/lib/i18n";
import type { PublishedPost } from "../src/lib/published-post";
import { siteConfig, siteCopy } from "../src/lib/site";
import {
  fingerprint,
  reconcileArtifacts,
  withArtifactDirectoryLock,
  type ArtifactPlan,
} from "./lib/artifact-reconciler";
import { readEnglishPublishedPostDocuments, readPublishedPosts } from "./lib/post-catalog";

const ROOT = process.cwd();
const POSTS_DIR = path.join(ROOT, "content", "posts");
const POSTS_EN_DIR = path.join(ROOT, "content", "posts-en");
const OUTPUT_DIR = path.join(ROOT, "public", "og");
const LOGO_PATH = path.join(ROOT, "public", "logo.svg");
const SITE_ART_PATH = path.join(ROOT, "src", "assets", "og", "living-room-v2.webp");
const FONT_DIR = path.join(ROOT, "scripts", "assets", "fonts");
const CACHE_FILE = path.join(ROOT, ".cache", "og-manifest.json");
const COVER_CACHE_DIR = path.join(ROOT, ".cache", "og-covers");
// 每张 OG 图要经 satori 渲染 1200x630 SVG 再由 sharp 编码 PNG。冷缓存下全量并发的
// 峰值内存随文章数线性增长，固定窗口把它压成常量。66 篇冷构建实测（10 核）：
// 无上限 5.6s/900MB，8 并发 5.7s/656MB，6 并发 6.1s/546MB，4 并发 8.7s/501MB。
const RENDER_CONCURRENCY = 8;
const WIDTH = 1200;
const HEIGHT = 630;
const COVER = { x: 648, y: 152, w: 488, h: 326 };
const LOGO_SIZE = 34;

const FONT_FILES = [
  { file: "NotoSansSC-Regular.otf", weight: 400 },
  { file: "NotoSansSC-Bold.otf", weight: 700 },
] as const;

type Post = PublishedPost;

const colors = {
  paper: "#f8f7f2",
  ink: "#232820",
  inkMuted: "#65685f",
  accent: "#b84532",
  line: "#dcded5",
};

type Child = VNode | string;

type VNode = {
  type: string;
  props: { style?: Record<string, unknown>; src?: string; children?: Child | Child[] };
};

function el(type: string, props: VNode["props"], ...children: Child[]): VNode {
  if (children.length === 0) {
    return { type, props };
  }
  return { type, props: { ...props, children: children.length === 1 ? children[0] : children } };
}

function text(content: string, style: Record<string, unknown>) {
  return el("div", { style }, content);
}

function postFingerprintParts(
  post: Post,
  rendererFingerprint: string,
  coverSourceUrl: string,
  locale: Locale,
): Array<string | Buffer> {
  const renderInput = {
    locale,
    title: post.title,
    date: post.date,
    summary: post.summary,
    tags: post.tags,
    cover: post.cover,
    coverSourceUrl,
    siteTitle: siteCopy[locale].title,
  };
  return [rendererFingerprint, JSON.stringify(renderInput)];
}

const siteTaglines: Record<Locale, [string, string]> = {
  zh: ["AI 编程 · Agent 工程", "开发者工具 · 摄影与生活"],
  en: ["AI Coding · Agent Engineering", "Dev Tools · Photography & Life"],
};

function siteFingerprintParts(rendererFingerprint: string, locale: Locale): string[] {
  const renderInput = {
    title: siteCopy[locale].title,
    taglines: siteTaglines[locale],
  };
  return [rendererFingerprint, JSON.stringify(renderInput)];
}

let fontsCache: SatoriOptions["fonts"] | null = null;

function fonts() {
  fontsCache ??= FONT_FILES.map(({ file, weight }) => ({
    name: "Noto Sans SC",
    data: fs.readFileSync(path.join(FONT_DIR, file)),
    weight,
    style: "normal" as const,
  }));
  return fontsCache;
}

let logoDataUriPromise: Promise<string> | null = null;

function logoDataUri() {
  logoDataUriPromise ??= sharp(LOGO_PATH, { density: 384 })
    .resize(LOGO_SIZE, LOGO_SIZE)
    .png()
    .toBuffer()
    .then((buffer) => `data:image/png;base64,${buffer.toString("base64")}`);
  return logoDataUriPromise;
}

const coverDataUriCache = new Map<string, Promise<string>>();

async function loadCoverBuffer(coverUrl: string): Promise<Buffer> {
  const filename = path.basename(new URL(coverUrl).pathname);
  const cachedFile = path.join(COVER_CACHE_DIR, filename);
  if (fs.existsSync(cachedFile)) {
    return fs.readFileSync(cachedFile);
  }
  const response = await fetch(coverUrl);
  if (!response.ok) {
    throw new Error(`无法拉取封面图用于生成 OG (${response.status}): ${coverUrl}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  fs.mkdirSync(COVER_CACHE_DIR, { recursive: true });
  const temporary = path.join(COVER_CACHE_DIR, `.${filename}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, buffer);
    fs.renameSync(temporary, cachedFile);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return buffer;
}

function coverDataUri(coverUrl: string): Promise<string> {
  let pending = coverDataUriCache.get(coverUrl);
  if (!pending) {
    pending = loadCoverBuffer(coverUrl)
      .then((source) =>
        sharp(source)
          .resize(COVER.w, COVER.h, { fit: "contain", background: colors.paper })
          .png()
          .toBuffer(),
      )
      .then((buffer) => `data:image/png;base64,${buffer.toString("base64")}`);
    coverDataUriCache.set(coverUrl, pending);
  }
  return pending;
}

function background(...content: Child[]) {
  return el(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        backgroundColor: colors.paper,
        fontFamily: "Noto Sans SC",
      },
    },
    ...content,
  );
}

function logo(src: string) {
  return el("img", {
    src,
    style: { width: LOGO_SIZE, height: LOGO_SIZE },
  });
}

function formatOgDate(date: string, locale: Locale): string {
  if (locale === "zh") {
    return formatCalendarDate(date);
  }
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function postLayout(post: Post, coverSrc: string, logoSrc: string, locale: Locale) {
  const titleFontSize =
    locale === "en"
      ? post.title.length > 72
        ? 34
        : post.title.length > 52
          ? 38
          : 44
      : post.title.length > 52
        ? 42
        : 48;
  return background(
    el(
      "div",
      {
        style: {
          position: "absolute",
          left: 64,
          top: 54,
          display: "flex",
          alignItems: "center",
          gap: 16,
        },
      },
      logo(logoSrc),
      text(siteCopy[locale].title, { fontSize: 23, color: colors.inkMuted }),
    ),
    el(
      "div",
      {
        style: {
          position: "absolute",
          left: 64,
          top: 152,
          width: 536,
          height: 326,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        },
      },
      text(post.title, {
        fontSize: titleFontSize,
        lineHeight: 1.32,
        fontWeight: 700,
        color: colors.ink,
      }),
    ),
    el("img", {
      src: coverSrc,
      style: {
        position: "absolute",
        left: COVER.x,
        top: COVER.y,
        width: COVER.w,
        height: COVER.h,
        objectFit: "contain",
      },
    }),
    el(
      "div",
      {
        style: {
          position: "absolute",
          left: 64,
          top: 536,
          width: 1072,
          paddingTop: 22,
          borderTop: `1px solid ${colors.line}`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          color: colors.inkMuted,
          fontSize: 20,
        },
      },
      text(formatOgDate(post.date, locale), {}),
      text(new URL(siteConfig.url).host, { color: colors.accent }),
    ),
  );
}

function siteLayout(artSrc: string, locale: Locale) {
  const [firstTagline, secondTagline] = siteTaglines[locale];
  return background(
    el("img", {
      src: artSrc,
      style: { position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT },
    }),
    el(
      "div",
      {
        style: {
          position: "absolute",
          left: 64,
          top: 72,
          width: 440,
          display: "flex",
          flexDirection: "column",
        },
      },
      text(siteConfig.author, {
        fontSize: 28,
        fontWeight: 700,
        letterSpacing: 1,
        color: colors.accent,
      }),
      text(siteCopy[locale].title, {
        // 英文站名更长，缩小字号并放宽到整栏，保持两行
        width: locale === "en" ? 440 : 350,
        marginTop: 42,
        fontSize: locale === "en" ? 60 : 78,
        lineHeight: 1.18,
        fontWeight: 700,
        color: colors.ink,
      }),
      text(firstTagline, {
        marginTop: 32,
        fontSize: 25,
        color: colors.inkMuted,
      }),
      text(secondTagline, {
        marginTop: 8,
        fontSize: 25,
        color: colors.inkMuted,
      }),
    ),
    text(new URL(siteConfig.url).host, {
      position: "absolute",
      left: 64,
      top: 554,
      fontSize: 22,
      color: colors.accent,
    }),
  );
}

async function renderToFile(layout: VNode, output: string) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const svg = await satori(layout, {
    width: WIDTH,
    height: HEIGHT,
    fonts: fonts(),
  });
  await sharp(Buffer.from(svg))
    .png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 })
    .toFile(output);
}

async function renderPost(post: Post, coverUrl: string, output: string, locale: Locale) {
  const [cover, logoSrc] = await Promise.all([coverDataUri(coverUrl), logoDataUri()]);
  await renderToFile(postLayout(post, cover, logoSrc, locale), output);
}

async function renderSite(output: string, locale: Locale) {
  const art = await sharp(SITE_ART_PATH).resize(WIDTH, HEIGHT).png().toBuffer();
  await renderToFile(siteLayout(`data:image/png;base64,${art.toString("base64")}`, locale), output);
}

async function generateOgImages() {
  const rendererFingerprint = fingerprint([
    fs.readFileSync(fileURLToPath(import.meta.url)),
    fs.readFileSync(fileURLToPath(new URL("../src/lib/calendar-date.ts", import.meta.url))),
    fs.readFileSync(fileURLToPath(import.meta.resolve("satori/package.json"))),
    fs.readFileSync(LOGO_PATH),
    fs.readFileSync(SITE_ART_PATH),
    siteConfig.url,
    siteConfig.author,
    ...FONT_FILES.map(({ file }) => fs.readFileSync(path.join(FONT_DIR, file))),
    JSON.stringify(sharp.versions),
  ]);
  const sitePlans = (["zh", "en"] as const).map((locale): ArtifactPlan => {
    const key = locale === "zh" ? "site" : "site-en";
    const output = path.join(OUTPUT_DIR, `${key}.png`);
    return {
      key,
      fingerprint: () => fingerprint(siteFingerprintParts(rendererFingerprint, locale)),
      outputs: [output],
      generate: () => renderSite(output, locale),
    };
  });
  const localizedPostPlans = (posts: Post[], locale: Locale): ArtifactPlan[] =>
    posts.map((post): ArtifactPlan => {
      const output =
        locale === "en"
          ? path.join(OUTPUT_DIR, "en", `${post.slug}.png`)
          : path.join(OUTPUT_DIR, `${post.slug}.png`);
      const coverUrl = resolveCover(post.cover).desktop;
      return {
        key: `post:${locale}:${post.slug}`,
        fingerprint: () =>
          fingerprint(postFingerprintParts(post, rendererFingerprint, coverUrl, locale)),
        outputs: [output],
        generate: () => renderPost(post, coverUrl, output, locale),
      };
    });

  const englishPosts = readEnglishPublishedPostDocuments(POSTS_DIR, POSTS_EN_DIR).map(
    ({ post }) => post,
  );
  const plans: ArtifactPlan[] = [
    ...sitePlans,
    ...localizedPostPlans(readPublishedPosts(POSTS_DIR), "zh"),
    ...localizedPostPlans(englishPosts, "en"),
  ];
  return reconcileArtifacts({
    outputDirectory: OUTPUT_DIR,
    manifestFile: CACHE_FILE,
    artifactExtension: ".png",
    plans,
    recursive: true,
    concurrency: RENDER_CONCURRENCY,
  });
}

const result = await withArtifactDirectoryLock(OUTPUT_DIR, generateOgImages);
console.log(
  `✅ OG 图片：生成 ${result.generated}，跳过 ${result.reused}，清理 ${result.removed}: ${OUTPUT_DIR}`,
);
