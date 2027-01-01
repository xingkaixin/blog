import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { readCoverManifest, readPostImageManifest } from "./lib/post-media-publisher";
import { migrateWechatPost } from "./migrate-mp-wexin";

async function writeImage(
  file: string,
  background: string,
  format: "jpeg" | "png",
  dimensions = { width: 32, height: 18 },
) {
  const image = sharp({
    create: {
      ...dimensions,
      channels: 3,
      background,
    },
  });
  await (format === "jpeg" ? image.jpeg() : image.png()).toFile(file);
}

async function createFixture(root: string): Promise<string> {
  const sourceDir = path.join(root, "source-article");
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.writeFileSync(
    path.join(sourceDir, "meta.yaml"),
    `title: "测试迁移文章"\nstatus: published\ncreated: 2026-10-01\npublished_date: 2026-11-15\n`,
  );
  fs.writeFileSync(path.join(sourceDir, "abstract.md"), "核心结论一句话。\n补充一句。");
  const coverPath = path.join(sourceDir, "cover-hero.jpg");
  await writeImage(coverPath, "#225588", "jpeg", { width: 40, height: 22 });
  fs.copyFileSync(coverPath, path.join(sourceDir, "dup-cover.jpg"));
  await writeImage(path.join(sourceDir, "diagram.png"), "#aa4422", "png", {
    width: 28,
    height: 20,
  });
  fs.writeFileSync(
    path.join(sourceDir, "README.md"),
    [
      "# 测试迁移文章",
      "",
      "![封面重复](dup-cover.jpg)",
      "",
      "正文段落。",
      "",
      "![架构图](diagram.png)",
      "",
      "```markdown",
      "![示例代码里的图片](not-a-real-file.png)",
      "```",
    ].join("\n"),
  );
  return sourceDir;
}

describe("migrate-mp-wexin helper", () => {
  it("publishes WebP/AVIF variants, deduplicates cover by hash, rewrites images, and leaves source and repo assets clean", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "migrate-wechat-test-"));
    try {
      const sourceDir = await createFixture(tmp);
      const repoDir = path.join(tmp, "repo");
      const mediaDir = path.join(tmp, "media-out");
      const beforeSource = fs.readFileSync(path.join(sourceDir, "README.md"), "utf8");

      const result = await migrateWechatPost({
        sourceDir,
        slug: "test-migration",
        cover: "cover-hero.jpg",
        tags: ["AI", "Engineering"],
        rootDir: repoDir,
        outputDir: mediaDir,
      });

      expect(result.publishedDate).toBe("2026-11-15");
      expect(result.removedCoverRefs).toBe(1);
      expect(result.strippedDuplicateH1).toBe(true);
      expect(result.coverFilename).toBe("test-migration.jpg");
      expect(result.publishedImages).toEqual(["/posts/images/test-migration/diagram.png"]);
      expect(result.uploadedObjects).toBe(12);

      // No raw or derived image files written into the git repository.
      expect(fs.existsSync(path.join(repoDir, "src/assets/cover"))).toBe(false);
      expect(fs.existsSync(path.join(repoDir, "src/assets/post-images"))).toBe(false);
      expect(fs.existsSync(path.join(repoDir, "public/cover"))).toBe(false);
      expect(fs.existsSync(path.join(repoDir, "public/posts"))).toBe(false);

      const covers = readCoverManifest(path.join(repoDir, "src/lib/generated/covers.json"));
      const postImages = readPostImageManifest(
        path.join(repoDir, "src/lib/generated/post-images.json"),
      );
      expect(covers["test-migration.jpg"]).toMatchObject({ width: 40, height: 22 });
      expect(postImages["/posts/images/test-migration/diagram.png"]).toMatchObject({
        width: 28,
        height: 20,
      });
      expect(postImages["/posts/images/test-migration/dup-cover.jpg"]).toBeUndefined();

      const post = fs.readFileSync(result.postPath, "utf8");
      expect(post).toContain('date: "2026-11-15"');
      expect(post).toContain("cover: test-migration.jpg");
      expect(post).not.toContain("# 测试迁移文章");
      expect(post).not.toContain("dup-cover.jpg");
      expect(post).toContain("![架构图](/posts/images/test-migration/diagram.png)");
      expect(post).toContain("![示例代码里的图片](not-a-real-file.png)");
      expect(fs.readFileSync(path.join(sourceDir, "README.md"), "utf8")).toBe(beforeSource);

      // Refuses overwriting an existing post.
      await expect(
        migrateWechatPost({
          sourceDir,
          slug: "test-migration",
          cover: "cover-hero.jpg",
          tags: ["AI"],
          rootDir: repoDir,
          outputDir: mediaDir,
        }),
      ).rejects.toThrow("Target post already exists");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("keeps non-duplicate leading H1 untouched for human/agent judgment", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "migrate-wechat-h1-"));
    try {
      const sourceDir = await createFixture(tmp);
      fs.writeFileSync(
        path.join(sourceDir, "README.md"),
        "# 不同的章节标题\n\n![架构图](diagram.png)\n",
      );
      const repoDir = path.join(tmp, "repo");
      const mediaDir = path.join(tmp, "media-out");

      const result = await migrateWechatPost({
        sourceDir,
        slug: "keep-h1",
        cover: "cover-hero.jpg",
        tags: ["AI"],
        rootDir: repoDir,
        outputDir: mediaDir,
      });

      expect(result.strippedDuplicateH1).toBe(false);
      expect(fs.readFileSync(result.postPath, "utf8")).toContain("# 不同的章节标题");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
