import { readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import react from "@astrojs/react";
import { agentMarkdown } from "@iannuttall/seo-graph-astro";
import tailwindcss from "@tailwindcss/vite";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";
import { photoPreviewPlugin } from "./scripts/lib/photo-preview";
import { rehypeBlogContent } from "./src/lib/rehype-blog-content";
import { remarkBlogDiagrams } from "./src/lib/remark-blog-diagrams";
import { shikiCodeEnhancements } from "./src/lib/shiki-code-enhancements";
import { siteConfig } from "./src/lib/site";

const AGENT_TEMPLATE_RE = /<template\b[^>]*\bdata-agent-content\b[^>]*>[\s\S]*?<\/template>/g;

/** agentMarkdown 已在 astro:build:done 消费完 <template data-agent-content> 生成 .md，从交付 HTML 中移除避免浪费字节。 */
function stripAgentTemplates(): AstroIntegration {
  return {
    name: "strip-agent-templates",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const root = fileURLToPath(dir);
        async function walk(current: string): Promise<void> {
          const entries = await readdir(current, { withFileTypes: true });
          await Promise.all(
            entries.map(async (entry) => {
              const target = resolve(current, entry.name);
              if (entry.isDirectory()) {
                await walk(target);
                return;
              }
              if (!entry.isFile() || !entry.name.endsWith(".html")) {
                return;
              }
              const html = await readFile(target, "utf8");
              if (!html.includes("data-agent-content")) {
                return;
              }
              const stripped = html.replace(AGENT_TEMPLATE_RE, "");
              if (stripped !== html) {
                await writeFile(target, stripped, "utf8");
              }
            }),
          );
        }
        await walk(root);
      },
    },
  };
}

const configuredPhotoUrl = process.env.PUBLIC_PHOTO_BASE_URL?.trim() || siteConfig.photoUrl;
const previewDirectory = process.env.PHOTO_PREVIEW_DIRECTORY?.trim();
const photoProxyTarget = configuredPhotoUrl.startsWith("http")
  ? configuredPhotoUrl
  : siteConfig.photoUrl;

export default defineConfig({
  site: siteConfig.url,
  output: "static",
  trailingSlash: "always",
  build: {
    inlineStylesheets: "always",
  },
  prefetch: {
    defaultStrategy: "hover",
  },
  integrations: [
    react(),
    agentMarkdown({
      cloudflareHeaders: false,
      llmsTxt: { title: siteConfig.title, summary: siteConfig.description },
      routeMigrationWarnings: false,
    }),
    stripAgentTemplates(),
  ],
  markdown: {
    shikiConfig: {
      theme: "css-variables",
      transformers: [shikiCodeEnhancements()],
    },
    processor: unified({
      remarkPlugins: [remarkBlogDiagrams],
      rehypePlugins: [rehypeBlogContent],
    }),
  },
  vite: {
    plugins: [
      tailwindcss(),
      photoPreviewPlugin(previewDirectory),
      {
        name: "client-chunk-consolidation",
        configEnvironment(name) {
          if (name !== "client") {
            return undefined;
          }
          return {
            build: {
              rolldownOptions: {
                output: {
                  codeSplitting: {
                    groups: [
                      {
                        name: "site-shell",
                        test: /src\/lib\/(?:site-shell|site-shortcuts|holiday-logo-browser|holiday-logo-lookup|search-launcher|site|stamps|published-post|i18n|site-events|day-part|analytics|project-hosts|smart-header|post-transition|skip-to-content|article-engagement|scroll-fade|overflow-tooltip|shell-recede|site-navigation)\.ts|config\/holiday-logos\.json/,
                        priority: 20,
                      },
                      {
                        name: "astro-router",
                        test: /astro\/dist\/(?:transitions|prefetch)/,
                        priority: 15,
                      },
                      {
                        name: "react-vendor",
                        test: /node_modules\/(?:react|react-dom|scheduler)\//,
                        priority: 10,
                      },
                    ],
                  },
                },
              },
            },
          };
        },
      },
    ],
    build: {
      // 字体保持独立文件，才能按 unicode-range 按需下载并被预加载；小于 4 KB 的子集默认会被内联进 CSS。
      assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
    },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: {
      // 开发服务器通过同源代理隔离远端缓存与跨域配置差异。
      proxy: previewDirectory
        ? undefined
        : {
            "/__photos": {
              target: photoProxyTarget,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/__photos/, ""),
            },
          },
    },
  },
});
