import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { glob } from "astro/loaders";
import { defineCollection } from "astro:content";
import { createPostFrontmatterSchema, POST_FILE_PATTERN } from "@/lib/post-schema";
import { postTranslationFrontmatterSchema } from "@/lib/post-translation-schema";
import { parsePostSlug } from "@/lib/published-post";

const coversManifestPath = fileURLToPath(new URL("./lib/generated/covers.json", import.meta.url));

function hasPublishedCover(cover: string): boolean {
  const manifest = JSON.parse(fs.readFileSync(coversManifestPath, "utf8")) as Record<
    string,
    unknown
  >;
  return Object.hasOwn(manifest, cover);
}

const postFrontmatterSchema = createPostFrontmatterSchema(hasPublishedCover);

const posts = defineCollection({
  // 平铺匹配，与 readPublishedPosts 的发现规则保持一致；子目录由后者显式报错拦下。
  loader: glob({
    pattern: POST_FILE_PATTERN,
    base: "./content/posts",
    generateId: ({ entry }) => parsePostSlug(entry.replace(/\.md$/, ""), "post filename"),
  }),
  schema: postFrontmatterSchema,
});

const postsEn = defineCollection({
  loader: glob({
    pattern: POST_FILE_PATTERN,
    base: "./content/posts-en",
    generateId: ({ entry }) => parsePostSlug(entry.replace(/\.md$/, ""), "translation filename"),
  }),
  schema: postTranslationFrontmatterSchema,
});

export const collections = { posts, postsEn };
