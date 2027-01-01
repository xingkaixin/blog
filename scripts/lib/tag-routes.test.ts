import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { tagHref } from "../../src/lib/post-tags";
import { siteConfig } from "../../src/lib/site";
import { readPublishedPosts } from "./post-catalog";

it("builds tag archives whose paths and canonical URLs match encoded links", () => {
  const project = process.cwd();
  fs.mkdirSync(path.join(project, ".cache"), { recursive: true });
  // Keep scratch builds out of .astro so parallel astro sync runs never race on it.
  const root = fs.mkdtempSync(path.join(project, ".cache", "tag-routes-test-"));
  const tags = ["100%", "%25", "C/C++", "中文", "Claude Code", "A?#", ".", "..", "~31303025"];
  try {
    const pages = path.join(root, "src", "pages", "[...lang]", "tags");
    fs.mkdirSync(pages, { recursive: true });
    fs.copyFileSync(
      path.join(project, "src", "pages", "[...lang]", "tags", "[tag].astro"),
      path.join(pages, "[tag].astro"),
    );
    for (const directory of ["components", "hooks", "layouts", "lib"]) {
      fs.cpSync(path.join(project, "src", directory), path.join(root, "src", directory), {
        recursive: true,
      });
    }
    for (const directory of ["about", "flight", "footer", "fonts", "sounds"]) {
      fs.cpSync(
        path.join(project, "src/assets", directory),
        path.join(root, "src/assets", directory),
        {
          recursive: true,
        },
      );
    }
    fs.copyFileSync(path.join(project, "src", "index.css"), path.join(root, "src", "index.css"));
    fs.cpSync(path.join(project, "config"), path.join(root, "config"), { recursive: true });
    const post = readPublishedPosts(path.join(project, "content", "posts"))[0];
    const posts = ["one", "two"].map((slug) => ({ ...post, slug, tags }));
    const postsFile = path.join(root, "posts.ts");
    fs.writeFileSync(
      postsFile,
      `export async function getLocalizedPublishedPosts(locale) { return ${JSON.stringify(posts)}.map((post) => ({ slug: post.slug, locale, post, body: "", contentEntry: null })); }\n`,
    );
    const config = path.join(root, "astro.config.ts");
    const directories = {
      srcDir: path.join(root, "src"),
      outDir: path.join(root, "dist"),
      cacheDir: path.join(root, "cache"),
      publicDir: path.join(root, "public"),
    };
    fs.writeFileSync(
      config,
      [
        'import solid from "@astrojs/solid-js";',
        'import { passthroughImageService } from "astro/config";',
        `import config from ${JSON.stringify(pathToFileURL(path.join(project, "astro.config.ts")).href)};`,
        // Skip AVIF transcoding and agentMarkdown; this test only verifies tag archive routes and HTML metadata.
        `export default {...config, ...${JSON.stringify(directories)}, image: {service: passthroughImageService()}, integrations: [solid()], vite: {...config.vite, resolve: {alias: {"@/lib/astro-posts": ${JSON.stringify(postsFile)}, "@": ${JSON.stringify(path.join(root, "src"))}}}}};`,
      ].join("\n"),
    );
    const build = spawnSync(
      process.execPath,
      [
        path.join(project, "node_modules", ".bin", "astro"),
        "build",
        "--config",
        path.relative(project, config),
      ],
      { encoding: "utf8", timeout: 45000 },
    );
    expect(build.status, `${build.stdout}\n${build.stderr}`).toBe(0);
    for (const tag of tags) {
      const href = tagHref(tag);
      const file = path.join(root, "dist", decodeURI(href), "index.html");
      const html = fs.readFileSync(file, "utf8");
      expect(html).toContain(`rel="canonical" href="${siteConfig.url}${href}"`);
      expect(html).toContain(`标记为“${tag}”的 2 篇文章`);

      const enHref = tagHref(tag, "en");
      const enFile = path.join(root, "dist", decodeURI(enHref), "index.html");
      const enHtml = fs.readFileSync(enFile, "utf8");
      expect(enHtml).toContain(`rel="canonical" href="${siteConfig.url}${enHref}"`);
      expect(enHtml).toContain(`tagged “${tag}”`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}, 60000);
