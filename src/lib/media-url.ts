import { siteConfig } from "./site";

export function mediaBaseUrl(): string {
  const fromVite =
    typeof import.meta !== "undefined" &&
    typeof import.meta.env === "object" &&
    import.meta.env !== null &&
    typeof import.meta.env.PUBLIC_PHOTO_BASE_URL === "string"
      ? import.meta.env.PUBLIC_PHOTO_BASE_URL
      : "";
  const fromProcess =
    typeof process !== "undefined" && typeof process.env?.PUBLIC_PHOTO_BASE_URL === "string"
      ? process.env.PUBLIC_PHOTO_BASE_URL
      : "";
  const configured = fromVite.trim() || fromProcess.trim() || siteConfig.photoUrl;
  return configured.replace(/\/+$/, "");
}

export function mediaOrigin(): string | null {
  const base = mediaBaseUrl();
  return base.startsWith("http") ? new URL(base).origin : null;
}

export function resolveMediaUrl(assetPath: string): string {
  if (/^https?:\/\//i.test(assetPath)) {
    return assetPath;
  }
  const normalized = assetPath.startsWith("/") ? assetPath : `/${assetPath}`;
  return `${mediaBaseUrl()}${normalized}`;
}
