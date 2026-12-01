import { Fishing, FishingPhase, type Point } from "./fishing";
import type { KoiSchool, PondBounds } from "./koi";
import { getVoxelBundle, type Rgb, type VoxelBundle, type VoxelGrid } from "./voxels";

const PITCH_RAD = (50 * Math.PI) / 180;
export const BASE_YAW_RAD = (16 * Math.PI) / 180;
export const Y_SCALE = Math.sin(PITCH_RAD);
export const Z_SCALE = Math.cos(PITCH_RAD);

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const WATER_COLS: readonly Rgb[] = [
  [11, 30, 32],
  [15, 44, 46],
  [22, 62, 62],
  [32, 84, 80],
];

const LUT_SIZE = 1024;
const LUT_MASK = LUT_SIZE - 1;
const LUT_SCALE = LUT_SIZE / (Math.PI * 2);
const SIN_LUT = new Float32Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / LUT_SIZE) * Math.PI * 2);
}

function fastSin(rad: number): number {
  return SIN_LUT[Math.floor(rad * LUT_SCALE) & LUT_MASK];
}

function fastCos(rad: number): number {
  return SIN_LUT[(Math.floor(rad * LUT_SCALE) + (LUT_SIZE >> 2)) & LUT_MASK];
}

export interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  golden: boolean;
}

export interface Droplet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

interface SceneryProp {
  x: number;
  y: number;
  yaw: number;
  scale: number;
}

export function worldToScreen(
  wx: number,
  wy: number,
  wz: number,
  yawRad: number,
  cx: number,
  cy: number,
): { sx: number; sy: number; depth: number } {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const rx = wx * cosY - wy * sinY;
  const ry = wx * sinY + wy * cosY;
  return {
    sx: cx + rx,
    sy: cy + ry * Y_SCALE - wz * Z_SCALE,
    depth: ry * Z_SCALE + wz * Y_SCALE,
  };
}

export function screenToWorldPlane(
  sx: number,
  sy: number,
  yawRad: number,
  cx: number,
  cy: number,
): Point {
  const rx = sx - cx;
  const ry = (sy - cy) / Y_SCALE;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  return {
    x: rx * cosY + ry * sinY,
    y: -rx * sinY + ry * cosY,
  };
}

export class PixelPondRenderer {
  private readonly bundle: VoxelBundle;
  private w = 0;
  private h = 0;
  private imgData!: ImageData;
  private solidIdx!: Uint8Array;
  private solidPal!: Uint8Array;
  private solidDepth!: Float32Array;
  private glassIdx!: Uint8Array;
  private glassDepth!: Float32Array;
  private shadowMask!: Uint8Array;
  private lantern: SceneryProp = { x: -78, y: -24, yaw: 0.35, scale: 1 };
  private lotuses: SceneryProp[] = [];
  private bounds: PondBounds = { halfX: 90, halfY: 56 };

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.bundle = getVoxelBundle();
  }

  get width(): number {
    return this.w;
  }

  get height(): number {
    return this.h;
  }

  get pondBounds(): PondBounds {
    return this.bounds;
  }

  resize(w: number, h: number): boolean {
    if (this.w === w && this.h === h) {
      return false;
    }
    this.w = w;
    this.h = h;
    this.imgData = this.ctx.createImageData(w, h);
    const count = w * h;
    this.solidIdx = new Uint8Array(count);
    this.solidPal = new Uint8Array(count);
    this.solidDepth = new Float32Array(count);
    this.glassIdx = new Uint8Array(count);
    this.glassDepth = new Float32Array(count);
    this.shadowMask = new Uint8Array(count);

    const cx = w * 0.5;
    const cy = h * 0.52;
    this.bounds = {
      halfX: Math.max(48, w * 0.42),
      halfY: Math.max(36, (h / Y_SCALE) * 0.39),
    };

    const propScale = w < 220 ? 0.85 : 1.0;
    const lan = screenToWorldPlane(cx - w * 0.37, cy - h * 0.28, BASE_YAW_RAD, cx, cy);
    this.lantern = { x: lan.x, y: lan.y, yaw: 0.35, scale: propScale };

    const lotusAnchors: readonly (readonly [number, number, number])[] =
      w < 240
        ? [
            [0.35, -0.27, 1.9],
            [-0.34, 0.28, 0.4],
          ]
        : [
            [0.36, -0.28, 2.3],
            [-0.36, 0.29, 0.35],
            [0.32, 0.22, 4.4],
          ];
    this.lotuses = lotusAnchors.map(([fx, fy, yaw]) => {
      const pt = screenToWorldPlane(cx + w * fx, cy + h * fy, BASE_YAW_RAD, cx, cy);
      return { x: pt.x, y: pt.y, yaw, scale: propScale };
    });

    return true;
  }

  private stampVoxel(
    grid: VoxelGrid,
    screenX: number,
    screenY: number,
    baseDepth: number,
    yawRad: number,
    paletteId: number,
    scale: number,
    castShadow: boolean,
    shadowOffsetY: number,
    rollRad = 0,
  ): void {
    const { w: gw, l: gl, z: gz, data } = grid;
    const cosT = Math.cos(yawRad);
    const sinT = Math.sin(yawRad);
    const invScale = 1 / scale;
    const hasRoll = Math.abs(rollRad) > 0.001;
    const cosR = hasRoll ? Math.cos(rollRad) : 1;
    const sinR = hasRoll ? Math.sin(rollRad) : 0;

    // 奇数宽度偏移 0.5 像素，避免旋转到 0° / 180° 时出现 1px 抖动
    const pxC = Math.floor(screenX) + (gw % 2 === 1 ? 0.5 : 0);
    const pyC = Math.floor(screenY);

    const maxHoriz = Math.ceil(Math.hypot(gw, gl) * 0.55 * scale) + 2;
    const maxVertDown = Math.ceil(maxHoriz * Y_SCALE) + 2;
    const maxVertUp = Math.ceil(maxHoriz * Y_SCALE + gz * Z_SCALE * scale) + 3;
    const rollPad = hasRoll ? Math.ceil(Math.hypot(maxHoriz, maxVertUp)) + 2 : 0;

    const sx0 = Math.max(0, Math.floor(pxC - (hasRoll ? rollPad : maxHoriz)));
    const sx1 = Math.min(this.w - 1, Math.ceil(pxC + (hasRoll ? rollPad : maxHoriz)));
    const sy0 = Math.max(0, Math.floor(pyC - (hasRoll ? rollPad : maxVertUp)));
    const sy1 = Math.min(this.h - 1, Math.ceil(pyC + (hasRoll ? rollPad : maxVertDown)));
    if (sx0 > sx1 || sy0 > sy1) {
      return;
    }

    const substeps = Math.max(2, Math.ceil((Z_SCALE * scale) / Y_SCALE));
    const invY = 1 / Y_SCALE;
    const halfW = gw * 0.5;
    const halfL = gl * 0.5;
    const w1 = this.w;
    const h1 = this.h;
    const solidIdx = this.solidIdx;
    const solidPal = this.solidPal;
    const solidDepth = this.solidDepth;
    const glassIdx = this.glassIdx;
    const glassDepth = this.glassDepth;
    const shadowMask = this.shadowMask;

    if (castShadow) {
      const shY0 = Math.max(0, Math.floor(pyC + shadowOffsetY - maxVertDown));
      const shY1 = Math.min(h1 - 1, Math.ceil(pyC + shadowOffsetY + maxVertDown));
      const midZ = Math.floor(gz * 0.45) * gl * gw;
      for (let sy = shY0; sy <= shY1; sy++) {
        const ry = (sy + 0.5 - (pyC + shadowOffsetY)) * invY * invScale;
        const rowOff = sy * w1;
        for (let sx = sx0; sx <= sx1; sx++) {
          const rx = (sx + 0.5 - pxC) * invScale;
          const ix = Math.floor(rx * cosT + ry * sinT + halfW);
          const iy = Math.floor(-rx * sinT + ry * cosT + halfL);
          if (ix >= 0 && ix < gw && iy >= 0 && iy < gl && data[midZ + iy * gw + ix] > 0) {
            shadowMask[rowOff + sx] = 1;
          }
        }
      }
    }

    for (let z = 0; z < gz; z++) {
      const zPlane = z * gl * gw;
      for (let s = 0; s < substeps; s++) {
        const zEff = (z + s / substeps) * scale;
        const zShift = zEff * Z_SCALE;
        const dZ = zEff * Y_SCALE;
        const sliceY0 = hasRoll ? sy0 : Math.max(sy0, Math.floor(pyC - zShift - maxVertDown));
        const sliceY1 = hasRoll ? sy1 : Math.min(sy1, Math.ceil(pyC - zShift + maxVertDown));
        for (let sy = sliceY0; sy <= sliceY1; sy++) {
          const dy = sy + 0.5 - pyC;
          const rowOff = sy * w1;
          if (!hasRoll) {
            const ryScreen = (dy + zShift) * invY;
            const ry = ryScreen * invScale;
            const depthBase = baseDepth + ryScreen * Z_SCALE + dZ;
            for (let sx = sx0; sx <= sx1; sx++) {
              const rx = (sx + 0.5 - pxC) * invScale;
              const ix = Math.floor(rx * cosT + ry * sinT + halfW);
              const iy = Math.floor(-rx * sinT + ry * cosT + halfL);
              if (ix >= 0 && ix < gw && iy >= 0 && iy < gl) {
                const val = data[zPlane + iy * gw + ix];
                if (val === 0) {
                  continue;
                }
                const idx = rowOff + sx;
                if (val === 18 || val === 19 || val === 20) {
                  if (depthBase >= glassDepth[idx]) {
                    glassDepth[idx] = depthBase;
                    glassIdx[idx] = val;
                  }
                } else if (depthBase >= solidDepth[idx]) {
                  solidDepth[idx] = depthBase;
                  solidIdx[idx] = val;
                  solidPal[idx] = paletteId;
                }
              }
            }
          } else {
            for (let sx = sx0; sx <= sx1; sx++) {
              const dx = sx + 0.5 - pxC;
              const ux = dx * cosR + dy * sinR;
              const uy = -dx * sinR + dy * cosR;
              const rx = ux * invScale;
              const ryScreen = (uy + zShift) * invY;
              const ry = ryScreen * invScale;
              const ix = Math.floor(rx * cosT + ry * sinT + halfW);
              const iy = Math.floor(-rx * sinT + ry * cosT + halfL);
              if (ix >= 0 && ix < gw && iy >= 0 && iy < gl) {
                const val = data[zPlane + iy * gw + ix];
                if (val === 0) {
                  continue;
                }
                const idx = rowOff + sx;
                const depthBase = baseDepth + ryScreen * Z_SCALE + dZ;
                if (val === 18 || val === 19 || val === 20) {
                  if (depthBase >= glassDepth[idx]) {
                    glassDepth[idx] = depthBase;
                    glassIdx[idx] = val;
                  }
                } else if (depthBase >= solidDepth[idx]) {
                  solidDepth[idx] = depthBase;
                  solidIdx[idx] = val;
                  solidPal[idx] = paletteId;
                }
              }
            }
          }
        }
      }
    }
  }

  private drawPixelLine(
    pxData: Uint8ClampedArray,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
  ): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    const w1 = this.w;
    const h1 = this.h;
    const invAlpha = 1 - alpha;

    while (true) {
      if (ix0 >= 0 && ix0 < w1 && iy0 >= 0 && iy0 < h1) {
        const o = (iy0 * w1 + ix0) * 4;
        pxData[o] = pxData[o] * invAlpha + r * alpha;
        pxData[o + 1] = pxData[o + 1] * invAlpha + g * alpha;
        pxData[o + 2] = pxData[o + 2] * invAlpha + b * alpha;
      }
      if (ix0 === ix1 && iy0 === iy1) {
        break;
      }
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  private drawQuadBezierPixel(
    pxData: Uint8ClampedArray,
    p0: Point,
    p1: Point,
    p2: Point,
    r: number,
    g: number,
    b: number,
    alpha: number,
    thick: number,
  ): void {
    const steps = 26;
    let lx = p0.x;
    let ly = p0.y;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const q = 1 - t;
      const nx = q * q * p0.x + 2 * q * t * p1.x + t * t * p2.x;
      const ny = q * q * p0.y + 2 * q * t * p1.y + t * t * p2.y;
      this.drawPixelLine(pxData, lx, ly, nx, ny, r, g, b, alpha);
      if (thick > 1) {
        this.drawPixelLine(pxData, lx, ly + 1, nx, ny + 1, r * 0.72, g * 0.72, b * 0.72, alpha);
      }
      lx = nx;
      ly = ny;
    }
  }

  private paintBackground(
    pxData: Uint8ClampedArray,
    t: number,
    yawRad: number,
    cx: number,
    cy: number,
    ripples: readonly Ripple[],
  ): void {
    const w1 = this.w;
    const h1 = this.h;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const invY = 1 / Y_SCALE;
    const invW = 1 / Math.max(1, w1 * 0.55);
    const invH = 1 / Math.max(1, h1 * 0.6);
    const maxCol = WATER_COLS.length - 1;

    const t1 = t * 1.05;
    const t2 = -t * 0.82;
    const t3 = t * 0.58;
    const g1 = t * 1.55;
    const g2 = -t * 1.25;

    for (let sy = 0; sy < h1; sy++) {
      const ry = (sy - cy) * invY;
      const ny = (sy - cy) * invH;
      const ny2 = ny * ny;
      const bRow = (sy & 3) * 4;
      const rowOff = sy * w1 * 4;
      const rySin = ry * sinY;
      const ryCos = ry * cosY;

      for (let sx = 0; sx < w1; sx++) {
        const rx = sx - cx;
        const wx = rx * cosY + rySin;
        const wy = -rx * sinY + ryCos;

        const nx = rx * invW;
        const edgeFade = Math.min(1.15, Math.sqrt(nx * nx + ny2));
        const wave =
          fastSin(wx * 0.085 + t1) * 0.13 +
          fastCos(wy * 0.105 + t2) * 0.13 +
          fastSin((wx + wy) * 0.055 + t3) * 0.09;
        const depthVal = Math.max(0, Math.min(0.99, (1 - edgeFade * 0.52) * 0.68 + wave + 0.22));
        const scaled = depthVal * maxCol;
        const baseIdx = Math.floor(scaled);
        const bayer = BAYER4[bRow + (sx & 3)] * 0.0625;
        const colIdx = Math.min(maxCol, baseIdx + (scaled - baseIdx > bayer ? 1 : 0));
        const col = WATER_COLS[colIdx];

        let r = col[0];
        let g = col[1];
        let b = col[2];

        const glint = fastSin(wx * 0.21 + g1) * fastSin(wy * 0.27 + g2);
        if (glint > 0.945 && edgeFade < 0.95) {
          r = Math.min(255, r + 42);
          g = Math.min(255, g + 62);
          b = Math.min(255, b + 54);
        }

        const o = rowOff + sx * 4;
        pxData[o] = r;
        pxData[o + 1] = g;
        pxData[o + 2] = b;
        pxData[o + 3] = 255;
      }
    }

    // 石灯在水面的暖色抖动倒影，只扫局部包围盒以省 CPU
    const lan = worldToScreen(this.lantern.x, this.lantern.y, 13, yawRad, cx, cy);
    const glowCx = lan.sx;
    const glowCy = lan.sy + 14;
    const rxGlow = 28;
    const ryGlow = 21;
    const gx0 = Math.max(0, Math.floor(glowCx - rxGlow));
    const gx1 = Math.min(w1 - 1, Math.ceil(glowCx + rxGlow));
    const gy0 = Math.max(0, Math.floor(glowCy - ryGlow));
    const gy1 = Math.min(h1 - 1, Math.ceil(glowCy + ryGlow));
    for (let sy = gy0; sy <= gy1; sy++) {
      const bRow = (sy & 3) * 4;
      const dy = (sy - glowCy) * 1.35;
      for (let sx = gx0; sx <= gx1; sx++) {
        const dl = Math.hypot(sx - glowCx, dy);
        if (dl < rxGlow) {
          const bayer = BAYER4[bRow + (sx & 3)] * 0.0625;
          if ((1 - dl / rxGlow) * 0.55 > bayer) {
            const o = (sy * w1 + sx) * 4;
            pxData[o] = Math.min(255, pxData[o] + 42);
            pxData[o + 1] = Math.min(255, pxData[o + 1] + 30);
            pxData[o + 2] = Math.max(0, pxData[o + 2] - 4);
          }
        }
      }
    }

    for (const rip of ripples) {
      const fade = 1 - rip.r / rip.maxR;
      if (fade <= 0.05) {
        continue;
      }
      const c: Rgb = rip.golden ? [255, 224, 140] : [168, 226, 214];
      const steps = Math.max(20, Math.round(rip.r * 3.5));
      const al = fade * 0.72;
      const invAl = 1 - al;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const pt = worldToScreen(
          rip.x + Math.cos(a) * rip.r,
          rip.y + Math.sin(a) * rip.r,
          0.5,
          yawRad,
          cx,
          cy,
        );
        const sx = Math.round(pt.sx);
        const sy = Math.round(pt.sy);
        if (sx >= 0 && sx < w1 && sy >= 0 && sy < h1) {
          const o = (sy * w1 + sx) * 4;
          pxData[o] = pxData[o] * invAl + c[0] * al;
          pxData[o + 1] = pxData[o + 1] * invAl + c[1] * al;
          pxData[o + 2] = pxData[o + 2] * invAl + c[2] * al;
        }
      }
    }
  }

  private compositeVoxelsAndOutlines(pxData: Uint8ClampedArray): void {
    const w1 = this.w;
    const h1 = this.h;
    const solidIdx = this.solidIdx;
    const solidPal = this.solidPal;
    const solidDepth = this.solidDepth;
    const glassIdx = this.glassIdx;
    const glassDepth = this.glassDepth;
    const shadowMask = this.shadowMask;
    const { basePalette, speciesPalettes, outline } = this.bundle;

    for (let sy = 0; sy < h1; sy++) {
      const row = sy * w1;
      for (let sx = 0; sx < w1; sx++) {
        const idx = row + sx;
        const o = idx * 4;

        if (shadowMask[idx] && solidIdx[idx] === 0 && glassIdx[idx] === 0) {
          pxData[o] = (pxData[o] * 0.62) | 0;
          pxData[o + 1] = (pxData[o + 1] * 0.68) | 0;
          pxData[o + 2] = (pxData[o + 2] * 0.72) | 0;
        }

        const sval = solidIdx[idx];
        const gval = glassIdx[idx];
        if (sval === 0 && gval === 0) {
          const touch =
            (sx > 0 && (solidIdx[idx - 1] > 0 || glassIdx[idx - 1] > 0)) ||
            (sx + 1 < w1 && (solidIdx[idx + 1] > 0 || glassIdx[idx + 1] > 0)) ||
            (sy > 0 && (solidIdx[idx - w1] > 0 || glassIdx[idx - w1] > 0)) ||
            (sy + 1 < h1 && (solidIdx[idx + w1] > 0 || glassIdx[idx + w1] > 0));
          if (touch) {
            pxData[o] = outline[0];
            pxData[o + 1] = outline[1];
            pxData[o + 2] = outline[2];
          }
          continue;
        }

        let r = pxData[o];
        let g = pxData[o + 1];
        let b = pxData[o + 2];

        if (sval > 0) {
          const pal = speciesPalettes[solidPal[idx]] ?? basePalette;
          const col = pal[sval] ?? basePalette[sval];
          r = col[0];
          g = col[1];
          b = col[2];

          const d = solidDepth[idx];
          let maxD = d;
          if (sx > 0 && solidIdx[idx - 1] > 0 && solidDepth[idx - 1] > maxD) {
            maxD = solidDepth[idx - 1];
          }
          if (sx + 1 < w1 && solidIdx[idx + 1] > 0 && solidDepth[idx + 1] > maxD) {
            maxD = solidDepth[idx + 1];
          }
          if (sy > 0 && solidIdx[idx - w1] > 0 && solidDepth[idx - w1] > maxD) {
            maxD = solidDepth[idx - w1];
          }
          if (sy + 1 < h1 && solidIdx[idx + w1] > 0 && solidDepth[idx + w1] > maxD) {
            maxD = solidDepth[idx + w1];
          }
          if (maxD - d > 7.5) {
            r = (r * 0.62) | 0;
            g = (g * 0.62) | 0;
            b = (b * 0.62) | 0;
          }
        }

        if (gval > 0 && (sval === 0 || glassDepth[idx] >= solidDepth[idx] - 0.5)) {
          const gc = basePalette[gval];
          const alpha = gval === 20 ? 0.9 : gval === 18 ? 0.76 : 0.42;
          r = (r * (1 - alpha) + gc[0] * alpha) | 0;
          g = (g * (1 - alpha) + gc[1] * alpha) | 0;
          b = (b * (1 - alpha) + gc[2] * alpha) | 0;
        }

        pxData[o] = r;
        pxData[o + 1] = g;
        pxData[o + 2] = b;
      }
    }
  }

  render(
    elapsed: number,
    yawRad: number,
    koi: KoiSchool,
    fishing: Fishing,
    ripples: readonly Ripple[],
    droplets: Droplet[],
  ): void {
    if (this.w === 0 || this.h === 0) {
      return;
    }
    this.solidIdx.fill(0);
    this.solidDepth.fill(-1e9);
    this.glassIdx.fill(0);
    this.glassDepth.fill(-1e9);
    this.shadowMask.fill(0);

    const cx = this.w * 0.5;
    const cy = this.h * 0.52;
    const pxData = this.imgData.data;

    this.paintBackground(pxData, elapsed, yawRad, cx, cy, ripples);

    const fState = fishing.state;
    const hiddenFish =
      fState.phase === FishingPhase.Reeling && fState.catch.kind === "koi" ? fState.fish : -1;

    for (let i = 0; i < koi.fishes.length; i++) {
      if (i === hiddenFish) {
        continue;
      }
      const fish = koi.fishes[i];
      const frame = Math.floor(fish.phase) & 7;
      const pt = worldToScreen(fish.x, fish.y, 0, yawRad, cx, cy);
      this.stampVoxel(
        this.bundle.koi[frame],
        pt.sx,
        pt.sy,
        pt.depth - 8,
        yawRad - fish.angle,
        fish.palette,
        fish.scale,
        true,
        5,
      );
    }

    for (const lotus of this.lotuses) {
      const bob = Math.sin(elapsed * 1.35 + lotus.x * 0.1) * 0.6;
      const pt = worldToScreen(lotus.x, lotus.y, 1 + bob, yawRad, cx, cy);
      this.stampVoxel(
        this.bundle.lotus,
        pt.sx,
        pt.sy,
        pt.depth + 4,
        yawRad + lotus.yaw,
        0,
        lotus.scale,
        true,
        3,
      );
    }

    const lanPt = worldToScreen(this.lantern.x, this.lantern.y, 1, yawRad, cx, cy);
    this.stampVoxel(
      this.bundle.lantern,
      lanPt.sx,
      lanPt.sy,
      lanPt.depth + 6,
      yawRad + this.lantern.yaw,
      0,
      this.lantern.scale,
      true,
      2,
    );

    let lineEnd: Point | null = null;
    if (fState.phase !== FishingPhase.Idle && fState.phase !== FishingPhase.Reeling) {
      const sink =
        fState.phase === FishingPhase.Bite
          ? -4.5 + Math.sin(elapsed * 26) * 1.6
          : fState.phase === FishingPhase.Nibble
            ? Math.sin(elapsed * 18) * 1.8
            : Math.sin(elapsed * 3.2) * 0.9;
      const bPt = worldToScreen(fishing.bobber.x, fishing.bobber.y, 1 + sink, yawRad, cx, cy);
      this.stampVoxel(
        this.bundle.bobber,
        bPt.sx,
        bPt.sy,
        bPt.depth + 14,
        yawRad,
        0,
        0.72,
        false,
        0,
      );
      lineEnd = { x: bPt.sx, y: bPt.sy - 14 * Z_SCALE };
    } else if (fState.phase === FishingPhase.Reeling) {
      const motion = fState.motion;
      const rawP = Math.min(1, fishing.stateTime / motion.duration);
      const p =
        rawP < 0.16 ? (rawP / 0.16) * (rawP / 0.16) * 0.11 : 0.11 + ((rawP - 0.16) / 0.84) * 0.89;
      const q = 1 - p;

      const startPt = worldToScreen(fState.origin.x, fState.origin.y, 2, yawRad, cx, cy);
      const basketPt = { x: this.w - 22, y: this.h - 16 };
      const gx = startPt.sx + (basketPt.x - startPt.sx) * p;
      const gy = startPt.sy + (basketPt.y - startPt.sy) * p;

      const heightScale = Math.max(0.65, Math.min(1.25, this.h / 180));
      const apex = motion.apex * heightScale;
      const lift = 4 * p * q * apex;
      const sideX = Math.sin(p * Math.PI) * motion.sideCurve;
      let ex = gx + sideX;
      let ey = gy - lift;

      const dLiftDp = 4 * (1 - 2 * p) * apex;
      const vxArc = basketPt.x - startPt.sx + Math.cos(p * Math.PI) * Math.PI * motion.sideCurve;
      const vyArc = basketPt.y - startPt.sy - dLiftDp;
      const arcTilt = Math.atan2(vyArc, Math.max(24, Math.abs(vxArc)));

      const shR = Math.max(3, Math.round(12 - lift * 0.08));
      const shRY = Math.max(2, Math.round(shR * Y_SCALE * 0.6));
      for (
        let sy = Math.max(0, Math.round(gy) - shRY);
        sy <= Math.min(this.h - 1, Math.round(gy) + shRY);
        sy++
      ) {
        for (
          let sx = Math.max(0, Math.round(gx) - shR);
          sx <= Math.min(this.w - 1, Math.round(gx) + shR);
          sx++
        ) {
          const nd = ((sx - gx) / shR) ** 2 + ((sy - gy) / shRY) ** 2;
          if (nd <= 1) {
            this.shadowMask[sy * this.w + sx] = 1;
          }
        }
      }

      const tSec = fishing.stateTime;
      if (motion.kind === "bottle") {
        const damp = Math.exp(-1.55 * rawP);
        const swing =
          Math.sin(tSec * motion.swingFreq + motion.swingPhase) * motion.swingAmp * damp;
        ex += Math.sin(swing) * 5;
        ey += Math.cos(swing) * 2;
        const lazyYaw =
          yawRad +
          motion.baseYaw +
          motion.yawDrift * (p + 0.18 * Math.sin(p * Math.PI * 2)) +
          swing * 0.45;
        const rollRad = -1.08 + swing + arcTilt * 0.16;
        const scale = 1.0 + Math.sin(p * Math.PI) * 0.18;
        this.stampVoxel(this.bundle.bottle, ex, ey, 900, lazyYaw, 0, scale, false, 0, rollRad);

        const corkOff = 11 * scale;
        const lx = Math.cos(lazyYaw) * corkOff;
        const ly = Math.sin(lazyYaw) * corkOff * Y_SCALE;
        lineEnd = {
          x: ex + lx * Math.cos(rollRad) - ly * Math.sin(rollRad),
          y: ey + lx * Math.sin(rollRad) + ly * Math.cos(rollRad) - 4,
        };
      } else {
        const burst = 0.55 + 0.85 * Math.exp(-(((rawP - motion.burstTime) / 0.16) ** 2));
        const thrash =
          (Math.sin(tSec * motion.thrashFreq1 + motion.thrashPhase) * 0.42 +
            Math.sin(tSec * motion.thrashFreq2 + motion.thrashPhase * 1.7) * 0.22) *
          burst *
          (1 - rawP * 0.45);
        ex += Math.sin(tSec * motion.thrashFreq1) * 2.2 * burst;
        ey += Math.cos(tSec * motion.thrashFreq2) * 1.4 * burst;

        const startYaw = yawRad - motion.startAngle;
        const flightYaw = Math.atan2(basketPt.y - startPt.sy, basketPt.x - startPt.sx);
        const deltaYaw = Math.atan2(Math.sin(flightYaw - startYaw), Math.cos(flightYaw - startYaw));
        const easeHeading = Math.min(1, p * 2.2);
        const koiYaw =
          startYaw + deltaYaw * easeHeading * easeHeading * (3 - 2 * easeHeading) + thrash;
        const rollRad = Math.max(-0.85, Math.min(0.85, arcTilt * 0.85)) + thrash * 0.35;
        const scale = 0.96 + Math.sin(p * Math.PI) * 0.2;
        const frame = Math.floor(tSec * (14 + 10 * burst)) & 7;
        const palette = fState.catch.kind === "koi" ? fState.catch.palette : 0;
        this.stampVoxel(
          this.bundle.koi[frame],
          ex,
          ey,
          900,
          koiYaw,
          palette,
          scale,
          false,
          0,
          rollRad,
        );

        const mouthOff = 12 * scale;
        const mx = Math.cos(koiYaw) * mouthOff;
        const my = Math.sin(koiYaw) * mouthOff * Y_SCALE;
        lineEnd = {
          x: ex + mx * Math.cos(rollRad) - my * Math.sin(rollRad),
          y: ey + mx * Math.sin(rollRad) + my * Math.cos(rollRad) - 3,
        };
      }

      if (rawP > 0.08 && rawP < 0.58 && Math.random() < 0.45 && droplets.length < 28) {
        const wPt = screenToWorldPlane(gx, gy, yawRad, cx, cy);
        droplets.push({
          x: wPt.x + (Math.random() - 0.5) * 6,
          y: wPt.y + (Math.random() - 0.5) * 6,
          z: Math.max(4, lift * 0.9),
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10,
          vz: -4 + Math.random() * 10,
        });
      }
    }

    this.compositeVoxelsAndOutlines(pxData);

    if (fState.phase !== FishingPhase.Idle && lineEnd) {
      const tension =
        fState.phase === FishingPhase.Bite || fState.phase === FishingPhase.Reeling ? 1 : 0;
      const butt = { x: this.w - 10, y: this.h + 6 };
      const tip = { x: butt.x + (lineEnd.x - butt.x) * 0.58, y: lineEnd.y - 24 - tension * 8 };
      const mid = { x: (butt.x + tip.x) * 0.5 - tension * 10, y: (butt.y + tip.y) * 0.5 - 4 };
      this.drawQuadBezierPixel(pxData, butt, mid, tip, 212, 174, 108, 1, 2);

      const lineMid = {
        x: (tip.x + lineEnd.x) * 0.5,
        y: (tip.y + lineEnd.y) * 0.5 + 10 * (1 - tension),
      };
      this.drawQuadBezierPixel(pxData, tip, lineMid, lineEnd, 232, 246, 240, 0.8, 1);
    }

    for (let i = droplets.length - 1; i >= 0; i--) {
      const d = droplets[i];
      if (d.z < 0) {
        droplets.splice(i, 1);
        continue;
      }
      const pt = worldToScreen(d.x, d.y, d.z, yawRad, cx, cy);
      const sx = Math.round(pt.sx);
      const sy = Math.round(pt.sy);
      if (sx >= 0 && sx < this.w && sy >= 0 && sy < this.h) {
        const o = (sy * this.w + sx) * 4;
        pxData[o] = 224;
        pxData[o + 1] = 248;
        pxData[o + 2] = 250;
      }
    }

    this.ctx.putImageData(this.imgData, 0, 0);
  }
}
