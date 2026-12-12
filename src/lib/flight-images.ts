import type { ImageMetadata } from "astro";
import { getImage } from "astro:assets";
import buildingImg from "@/assets/flight/building.webp";
import chiangMaiImg from "@/assets/flight/chiang-mai.webp";
import chongqingImg from "@/assets/flight/chongqing.webp";
import harbinImg from "@/assets/flight/harbin.webp";
import kamakuraImg from "@/assets/flight/kamakura.webp";
import kyotoImg from "@/assets/flight/kyoto.webp";
import photographyImg from "@/assets/flight/photography.webp";
import planeImg from "@/assets/flight/plane.webp";
import shanghaiImg from "@/assets/flight/shanghai.webp";
import writingImg from "@/assets/flight/writing.webp";

export type ResponsiveFlightImage = {
  avifSrcSet: string;
  webpSrcSet: string;
  fallbackSrc: string;
  width: number;
  height: number;
  sizes: string;
};

async function buildResponsiveImage(
  src: ImageMetadata,
  widths: number[],
  sizes: string,
  avifQuality = 55,
  webpQuality = 78,
): Promise<ResponsiveFlightImage> {
  const uniqueWidths = [...new Set(widths.map((w) => Math.min(w, src.width)))].toSorted(
    (a, b) => a - b,
  );
  const [avifList, webpList] = await Promise.all([
    Promise.all(
      uniqueWidths.map(async (width) => {
        const result = await getImage({ src, width, format: "avif", quality: avifQuality });
        return `${result.src} ${width}w`;
      }),
    ),
    Promise.all(
      uniqueWidths.map(async (width) => {
        const result = await getImage({ src, width, format: "webp", quality: webpQuality });
        return { src: result.src, width };
      }),
    ),
  ]);

  return {
    avifSrcSet: avifList.join(", "),
    webpSrcSet: webpList.map((item) => `${item.src} ${item.width}w`).join(", "),
    fallbackSrc: webpList[webpList.length - 1].src,
    width: src.width,
    height: src.height,
    sizes,
  };
}

const cache = new Map<string, Promise<ResponsiveFlightImage>>();

function cached(
  key: string,
  src: ImageMetadata,
  widths: number[],
  sizes: string,
  avifQuality = 55,
  webpQuality = 78,
): Promise<ResponsiveFlightImage> {
  let promise = cache.get(key);
  if (!promise) {
    promise = buildResponsiveImage(src, widths, sizes, avifQuality, webpQuality);
    cache.set(key, promise);
  }
  return promise;
}

export const SHANGHAI_SIZES = "100vw";
export const PLANE_SIZES = "(max-aspect-ratio: 9/10) 68vw, 36vw";
export const MAST_OBJECT_SIZES = "(max-width: 760px) 37vw, min(36vw, 420px)";
export const TRAVEL_STOP_SIZES = "(max-aspect-ratio: 9/10) 76vw, 480px";

export function getShanghaiSkyImage(): Promise<ResponsiveFlightImage> {
  return cached("shanghai", shanghaiImg, [828, 1440, 1672], SHANGHAI_SIZES, 50, 76);
}

export function getPlaneImage(): Promise<ResponsiveFlightImage> {
  return cached("plane", planeImg, [640, 1024, 1536], PLANE_SIZES, 58, 78);
}

const mastArtSources = {
  writing: writingImg,
  building: buildingImg,
  photography: photographyImg,
} as const;

export function getMastObjectImage(
  scene: keyof typeof mastArtSources,
): Promise<ResponsiveFlightImage> {
  return cached(`mast:${scene}`, mastArtSources[scene], [400, 760], MAST_OBJECT_SIZES, 58, 80);
}

const travelSources = {
  kamakura: kamakuraImg,
  kyoto: kyotoImg,
  chongqing: chongqingImg,
  "chiang-mai": chiangMaiImg,
  harbin: harbinImg,
} as const;

export type TravelStopId = keyof typeof travelSources;

export function getTravelStopImage(id: TravelStopId): Promise<ResponsiveFlightImage> {
  return cached(`travel:${id}`, travelSources[id], [480, 960], TRAVEL_STOP_SIZES, 55, 78);
}
