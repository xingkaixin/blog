#!/usr/bin/env bun

import path from "node:path";
import { parsePostSlug } from "../src/lib/published-post";
import {
  createR2PostMediaStore,
  FilePostMediaStore,
  publishPostMedia,
  type CoverPublishInput,
  type PostImagePublishInput,
  type PostMediaStore,
} from "./lib/post-media-publisher";

type CliOptions = {
  slug?: string;
  cover?: string;
  coverName?: string;
  outputDir?: string;
  images: string[];
};

function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = { images: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      continue;
    }
    if (
      token === "--slug" ||
      token === "--cover" ||
      token === "--cover-name" ||
      token === "--output"
    ) {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`参数 ${token} 缺少值`);
      }
      if (token === "--slug") {
        options.slug = parsePostSlug(value, "slug");
      } else if (token === "--cover") {
        options.cover = path.resolve(value);
      } else if (token === "--cover-name") {
        options.coverName = path.basename(value);
      } else {
        options.outputDir = path.resolve(value);
      }
      i += 1;
      continue;
    }
    if (token.startsWith("--")) {
      throw new Error(`未知参数: ${token}`);
    }
    options.images.push(path.resolve(token));
  }

  if (!options.cover && options.images.length === 0) {
    throw new Error(
      "用法: bun run posts:publish-images -- [--slug <slug>] [--cover <file>] [--cover-name <name>] [--output <dir>] [image1 image2 ...]",
    );
  }
  if (options.images.length > 0 && !options.slug) {
    throw new Error("发布文章插图时必须提供 --slug <slug>");
  }
  return options;
}

if (import.meta.main) {
  const options = parseCliArgs(process.argv.slice(2));
  const covers: CoverPublishInput[] = [];
  if (options.cover) {
    const coverFilename =
      options.coverName ??
      (options.slug
        ? `${options.slug}${path.extname(options.cover).toLowerCase()}`
        : path.basename(options.cover));
    covers.push({ sourceFile: options.cover, coverFilename });
  }
  const postImages: PostImagePublishInput[] = options.images.map((sourceFile) => ({
    sourceFile,
    slug: options.slug!,
  }));

  const store: PostMediaStore = options.outputDir
    ? new FilePostMediaStore(options.outputDir)
    : createR2PostMediaStore();
  try {
    const result = await publishPostMedia({ covers, postImages, store });
    console.log(
      `✅ 文章图片发布完成：封面 新增/更新 ${result.coversPublished}、复用 ${result.coversReused}；插图 新增/更新 ${result.postImagesPublished}、复用 ${result.postImagesReused}（上传对象 ${result.uploadedObjects}，跳过 ${result.skippedObjects}）`,
    );
  } finally {
    store.close?.();
  }
}
