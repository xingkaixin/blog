import postImageData from "./generated/post-images.json";
import { resolveMediaUrl } from "./media-url";

export type ResponsivePostImage = {
  webp: string;
  mobile: string;
  desktop: string;
  avif: string;
  mobileAvif: string;
  desktopAvif: string;
  width: number;
  height: number;
};

const postImages: Record<string, ResponsivePostImage> = postImageData;

export function resolvePostImage(sourceUrl: string): ResponsivePostImage | null {
  const image = postImages[sourceUrl];
  if (!image) {
    return null;
  }
  return {
    ...image,
    webp: resolveMediaUrl(image.webp),
    mobile: resolveMediaUrl(image.mobile),
    desktop: resolveMediaUrl(image.desktop),
    avif: resolveMediaUrl(image.avif),
    mobileAvif: resolveMediaUrl(image.mobileAvif),
    desktopAvif: resolveMediaUrl(image.desktopAvif),
  };
}
