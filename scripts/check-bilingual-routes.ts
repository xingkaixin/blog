#!/usr/bin/env bun

import fs from "node:fs";
import path from "node:path";
import { bilingualPaths, translatedPath } from "../src/lib/i18n";
import { sitemapNavigation } from "../src/lib/site-navigation";

function collectHtmlRoutes(distDirectory: string): Set<string> {
  const routes = new Set<string>();
  const entries = fs.readdirSync(distDirectory, { recursive: true, withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || entry.name !== "index.html") {
      continue;
    }
    const relativeDir = path.relative(distDirectory, entry.parentPath).replaceAll(path.sep, "/");
    routes.add(relativeDir === "" ? "/" : `/${relativeDir}/`);
  }
  return routes;
}

export function validateBuiltBilingualRoutes(distDirectory = path.resolve("dist")): string[] {
  if (!fs.existsSync(distDirectory)) {
    return [`dist directory not found: ${distDirectory}`];
  }

  const routes = collectHtmlRoutes(distDirectory);
  const issues: string[] = [];

  for (const zhRoute of bilingualPaths) {
    if (!routes.has(zhRoute)) {
      issues.push(`bilingualPaths entry missing Chinese page in dist: ${zhRoute}`);
    }
    const enRoute = translatedPath(zhRoute, "en");
    if (!enRoute || !routes.has(enRoute)) {
      issues.push(`bilingualPaths entry missing English page in dist: ${enRoute ?? zhRoute}`);
    }
  }

  for (const { href } of sitemapNavigation()) {
    if (!bilingualPaths.has(href)) {
      issues.push(
        `sitemapNavigation() entry "${href}" is missing from bilingualPaths in src/lib/i18n.ts`,
      );
    }
  }

  for (const route of routes) {
    if (!route.startsWith("/en/")) {
      continue;
    }
    if (route.startsWith("/en/tags/") && route !== "/en/tags/") {
      const slug = route.slice("/en/tags/".length, -1);
      let decodedSlug = slug;
      try {
        decodedSlug = decodeURIComponent(slug);
      } catch {
        // Keep raw slug if percent-decoding fails
      }
      if (/\p{Script=Han}/u.test(decodedSlug)) {
        issues.push(`English tag archive still contains Chinese characters in route: ${route}`);
      }
      continue;
    }
    const zhRoute = route === "/en/" ? "/" : route.slice(3);
    if (!routes.has(zhRoute)) {
      issues.push(`English page ${route} has no matching Chinese page at ${zhRoute}`);
    }
    if (translatedPath(zhRoute, "en") !== route) {
      issues.push(
        `English page ${route} is not recognized by translatedPath("${zhRoute}", "en") — register "${zhRoute}" in src/lib/i18n.ts bilingualPaths`,
      );
    }
  }

  return issues;
}

if (import.meta.main) {
  const issues = validateBuiltBilingualRoutes();
  if (issues.length > 0) {
    console.error(`❌ 双语路由一致性校验失败（${issues.length} 项）：`);
    for (const issue of issues) {
      console.error(`  - ${issue}`);
    }
    process.exit(1);
  }
  console.log("✅ 双语构建路由与 i18n 配置一致");
}
