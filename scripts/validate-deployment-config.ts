#!/usr/bin/env bun

import fs from "node:fs";
import path from "node:path";
import config from "../cloudflare.config";
import { siteConfig } from "../src/lib/site";
import { assertPublicPhotoIsolation } from "./lib/photo-preview";

function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`);
}

function assertPublicAssetsSkipWorker(publicDirectory: string): void {
  const exclusions = config.worker.assets.runWorkerFirst
    .filter((pattern) => pattern.startsWith("!"))
    .map((pattern) => globToRegExp(pattern.slice(1)));
  const uncovered = fs
    .readdirSync(publicDirectory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== "_headers" && entry.name !== ".DS_Store")
    .map((entry) => `/${path.relative(publicDirectory, path.join(entry.parentPath, entry.name))}`)
    .filter((pathname) => !exclusions.some((exclusion) => exclusion.test(pathname)));
  if (uncovered.length > 0) {
    throw new Error(`runWorkerFirst 未排除以下静态资源：\n${uncovered.join("\n")}`);
  }
}

function extractAudioOrigins(rootDirectory: string): string[] {
  const recordPlayerPath = path.join(
    rootDirectory,
    "src",
    "components",
    "astro",
    "RecordPlayer.astro",
  );
  if (!fs.existsSync(recordPlayerPath)) {
    return [];
  }
  const source = fs.readFileSync(recordPlayerPath, "utf8");
  const origins = new Set<string>();
  for (const match of source.matchAll(/<audio\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>/gi)) {
    if (match[1]) {
      origins.add(new URL(match[1]).origin);
    }
  }
  return [...origins];
}

function assertCspAllowsOrigin(csp: string, directive: string, origin: string): void {
  const value = csp.split(`${directive} `)[1]?.split(";")[0] ?? "";
  if (!value.split(/\s+/).includes(origin)) {
    throw new Error(`Content-Security-Policy ${directive} must allow ${origin}`);
  }
}

export function validateDeploymentConfig(
  rootDirectory = process.cwd(),
  photoBaseUrl = process.env.PUBLIC_PHOTO_BASE_URL?.trim() || siteConfig.photoUrl,
): void {
  assertPublicPhotoIsolation(path.join(rootDirectory, "public"));
  assertPublicAssetsSkipWorker(path.join(rootDirectory, "public"));
  const siteOrigin = new URL(siteConfig.url).origin;
  const headers = fs.readFileSync(path.join(rootDirectory, "public", "_headers"), "utf8");
  const cors = JSON.parse(
    fs.readFileSync(path.join(rootDirectory, "config", "photo-r2-cors.json"), "utf8"),
  ) as { rules?: Array<{ allowed?: { origins?: string[] } }> };

  if (!cors.rules?.some((rule) => rule.allowed?.origins?.includes(siteOrigin))) {
    throw new Error(`R2 CORS must allow ${siteOrigin}`);
  }

  const csp = headers.split("\n").find((line) => line.includes("Content-Security-Policy:")) ?? "";
  for (const audioOrigin of extractAudioOrigins(rootDirectory)) {
    assertCspAllowsOrigin(csp, "media-src", audioOrigin);
  }

  if (photoBaseUrl.startsWith("/")) {
    return;
  }
  const photoOrigin = new URL(photoBaseUrl).origin;
  for (const directive of ["connect-src", "img-src"]) {
    assertCspAllowsOrigin(csp, directive, photoOrigin);
  }
}

if (import.meta.main) {
  validateDeploymentConfig();
  console.log("✅ 部署域名配置一致");
}
