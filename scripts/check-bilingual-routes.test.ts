import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bilingualPaths } from "../src/lib/i18n";
import { validateBuiltBilingualRoutes } from "./check-bilingual-routes";

function touchRoute(distDir: string, route: string): void {
  const clean = route.replace(/^\/|\/$/g, "");
  const target = clean ? path.join(distDir, clean, "index.html") : path.join(distDir, "index.html");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, "<!doctype html><html></html>");
}

describe("built bilingual route validator", () => {
  it("passes when built routes match bilingualPaths and post details", () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "bilingual-routes-"));
    try {
      for (const route of bilingualPaths) {
        touchRoute(distDir, route);
        touchRoute(distDir, route === "/" ? "/en/" : `/en${route}`);
      }
      touchRoute(distDir, "/posts/demo-post/");
      touchRoute(distDir, "/en/posts/demo-post/");
      touchRoute(distDir, "/tags/");
      touchRoute(distDir, "/en/tags/");
      touchRoute(distDir, "/tags/AI编程/");
      touchRoute(distDir, "/en/tags/AI Coding/");

      expect(validateBuiltBilingualRoutes(distDir)).toEqual([]);
    } finally {
      fs.rmSync(distDir, { recursive: true, force: true });
    }
  });

  it("rejects an English page missing from bilingualPaths and a missing /en/ counterpart", () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "bilingual-routes-"));
    try {
      for (const route of bilingualPaths) {
        touchRoute(distDir, route);
        if (route !== "/rss/") {
          touchRoute(distDir, route === "/" ? "/en/" : `/en${route}`);
        }
      }
      touchRoute(distDir, "/archive/");
      touchRoute(distDir, "/en/archive/");
      touchRoute(distDir, "/en/tags/AI编程/");

      const issues = validateBuiltBilingualRoutes(distDir);
      expect(issues).toEqual(
        expect.arrayContaining([
          expect.stringContaining("/en/rss/"),
          expect.stringContaining("/en/archive/"),
          expect.stringContaining("/en/tags/AI编程/"),
        ]),
      );
    } finally {
      fs.rmSync(distDir, { recursive: true, force: true });
    }
  });
});
