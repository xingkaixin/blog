import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { migrateWechatPost } from "./migrate-mp-wexin";

function createFixture(root: string): string {
  const sourceDir = path.join(root, "source-article");
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.writeFileSync(
    path.join(sourceDir, "meta.yaml"),
    `title: "测试迁移文章"\nstatus: published\ncreated: 2026-10-01\npublished_date: 2026-11-15\n`,
  );
  fs.writeFileSync(path.join(sourceDir, "abstract.md"), "核心结论一句话。\n补充一句。");
  fs.writeFileSync(path.join(sourceDir, "cover-hero.jpg"), "COVER-JPEG-BYTES");
  fs.writeFileSync(path.join(sourceDir, "dup-cover.jpg"), "COVER-JPEG-BYTES");
  fs.writeFileSync(path.join(sourceDir, "diagram.png"), "DIAGRAM-PNG-BYTES");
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
  it("preserves cover ext, uses published_date, deduplicates cover by hash, rewrites images, and leaves source untouched", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "migrate-wechat-test-"));
    try {
      const sourceDir = createFixture(tmp);
      const repoDir = path.join(tmp, "repo");
      const beforeSource = fs.readFileSync(path.join(sourceDir, "README.md"), "utf8");

      const result = migrateWechatPost({
        sourceDir,
        slug: "test-migration",
        cover: "cover-hero.jpg",
        tags: ["AI", "Engineering"],
        rootDir: repoDir,
      });

      expect(result.publishedDate).toBe("2026-11-15");
      expect(result.removedCoverRefs).toBe(1);
      expect(result.strippedDuplicateH1).toBe(true);
      expect(path.basename(result.coverPath)).toBe("test-migration.jpg");
      expect(fs.existsSync(result.coverPath)).toBe(true);
      expect(
        fs.existsSync(path.join(repoDir, "src/assets/post-images/test-migration/diagram.png")),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(repoDir, "src/assets/post-images/test-migration/dup-cover.jpg")),
      ).toBe(false);

      const post = fs.readFileSync(result.postPath, "utf8");
      expect(post).toContain('date: "2026-11-15"');
      expect(post).toContain("cover: test-migration.jpg");
      expect(post).not.toContain("# 测试迁移文章");
      expect(post).not.toContain("dup-cover.jpg");
      expect(post).toContain("![架构图](/posts/images/test-migration/diagram.png)");
      expect(post).toContain("![示例代码里的图片](not-a-real-file.png)");
      expect(fs.readFileSync(path.join(sourceDir, "README.md"), "utf8")).toBe(beforeSource);

      // Refuses overwriting an existing post.
      expect(() =>
        migrateWechatPost({
          sourceDir,
          slug: "test-migration",
          cover: "cover-hero.jpg",
          tags: ["AI"],
          rootDir: repoDir,
        }),
      ).toThrow("Target post already exists");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("keeps non-duplicate leading H1 untouched for human/agent judgment", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "migrate-wechat-h1-"));
    try {
      const sourceDir = createFixture(tmp);
      fs.writeFileSync(
        path.join(sourceDir, "README.md"),
        "# 不同的章节标题\n\n![架构图](diagram.png)\n",
      );
      const repoDir = path.join(tmp, "repo");

      const result = migrateWechatPost({
        sourceDir,
        slug: "keep-h1",
        cover: "cover-hero.jpg",
        tags: ["AI"],
        rootDir: repoDir,
      });

      expect(result.strippedDuplicateH1).toBe(false);
      expect(fs.readFileSync(result.postPath, "utf8")).toContain("# 不同的章节标题");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
