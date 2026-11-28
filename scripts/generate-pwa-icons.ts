#!/usr/bin/env bun

import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const LOGO_SVG_PATH = path.join(ROOT, "public", "logo.svg");
const PUBLIC_DIR = path.join(ROOT, "public");
const PAPER_BG = { r: 248, g: 250, b: 249, alpha: 1 };

type IconSpec = {
  filename: string;
  size: number;
  markRatio: number;
};

const ICON_SPECS: readonly IconSpec[] = [
  { filename: "apple-touch-icon.png", size: 180, markRatio: 0.78 },
  { filename: "icon-192.png", size: 192, markRatio: 0.78 },
  { filename: "icon-512.png", size: 512, markRatio: 0.78 },
  // Maskable icons require the mark inside the central 80% safe circle.
  { filename: "icon-512-maskable.png", size: 512, markRatio: 0.66 },
];

async function renderIcon(svgBuffer: Buffer, spec: IconSpec): Promise<void> {
  const markSize = Math.round(spec.size * spec.markRatio);
  const inset = Math.round((spec.size - markSize) / 2);

  const markPng = await sharp(svgBuffer, { density: 600 })
    .resize(markSize, markSize, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: spec.size,
      height: spec.size,
      channels: 4,
      background: PAPER_BG,
    },
  })
    .composite([{ input: markPng, top: inset, left: inset }])
    .flatten({ background: PAPER_BG })
    .png({ compressionLevel: 9, palette: false })
    .toFile(path.join(PUBLIC_DIR, spec.filename));
}

async function main(): Promise<void> {
  const svgBuffer = await fs.readFile(LOGO_SVG_PATH);
  await Promise.all(ICON_SPECS.map((spec) => renderIcon(svgBuffer, spec)));
  console.log(`✅ 生成 ${ICON_SPECS.length} 个 PWA 图标`);
}

if (import.meta.main) {
  await main();
}
