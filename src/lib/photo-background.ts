import type { JSX } from "@solidjs/web";

const backgrounds = import.meta.glob<string>("../assets/photo-backgrounds/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

export function photoBackgroundStyle(albumId: string | null): JSX.CSSProperties {
  const source =
    backgrounds[`../assets/photo-backgrounds/${albumId}.webp`] ??
    backgrounds["../assets/photo-backgrounds/photography.webp"];
  return { "background-image": source ? `url("${source}")` : undefined };
}
