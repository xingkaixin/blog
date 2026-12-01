import voxelPack from "./voxels.json";

export type Rgb = readonly [number, number, number];

export interface VoxelGrid {
  readonly w: number;
  readonly l: number;
  readonly z: number;
  readonly data: Uint8Array;
}

export interface VoxelBundle {
  readonly basePalette: readonly Rgb[];
  readonly speciesPalettes: readonly (readonly Rgb[])[];
  readonly outline: Rgb;
  readonly koi: readonly VoxelGrid[];
  readonly bottle: VoxelGrid;
  readonly bobber: VoxelGrid;
  readonly lotus: VoxelGrid;
  readonly lantern: VoxelGrid;
}

interface RawVoxelEntry {
  readonly full: readonly number[];
  readonly box: readonly number[];
  readonly rle: string;
}

const SPECIES_OVERRIDES: readonly (Record<number, Rgb> | null)[] = [
  null,
  {
    1: [70, 108, 122],
    2: [118, 162, 174],
    3: [188, 214, 218],
    4: [148, 42, 34],
    5: [212, 74, 48],
    6: [244, 124, 72],
    29: [84, 124, 138],
    30: [128, 172, 184],
    31: [194, 218, 222],
  },
  {
    1: [164, 110, 32],
    2: [228, 164, 48],
    3: [255, 222, 112],
    4: [184, 124, 34],
    5: [240, 180, 56],
    6: [255, 232, 134],
    7: [166, 128, 60],
    8: [242, 206, 122],
    29: [184, 124, 34],
    30: [240, 180, 56],
    31: [255, 232, 134],
  },
  {
    4: [24, 30, 34],
    5: [42, 50, 54],
    6: [74, 84, 88],
    29: [24, 30, 34],
    30: [42, 50, 54],
    31: [74, 84, 88],
  },
  {
    29: [138, 168, 165],
    30: [216, 228, 221],
    31: [250, 246, 232],
  },
  {
    1: [24, 32, 36],
    2: [44, 56, 60],
    3: [80, 96, 100],
    4: [34, 44, 48],
    5: [58, 72, 76],
    6: [96, 114, 116],
    7: [52, 66, 68],
    8: [96, 116, 116],
    29: [34, 44, 48],
    30: [58, 72, 76],
    31: [96, 114, 116],
  },
];

function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function unpackEntry(entry: RawVoxelEntry): VoxelGrid {
  const [w, l, z] = entry.full;
  const [x0, y0, z0, bw, bl, bz] = entry.box;
  const packed = decodeBase64(entry.rle);
  const flat = new Uint8Array(bw * bl * bz);
  let dst = 0;
  for (let i = 0; i < packed.length; i += 2) {
    const count = packed[i];
    const value = packed[i + 1];
    flat.fill(value, dst, dst + count);
    dst += count;
  }

  const data = new Uint8Array(w * l * z);
  let src = 0;
  for (let iz = 0; iz < bz; iz++) {
    for (let iy = 0; iy < bl; iy++) {
      const dstRow = ((z0 + iz) * l + (y0 + iy)) * w + x0;
      for (let ix = 0; ix < bw; ix++) {
        data[dstRow + ix] = flat[src++];
      }
    }
  }
  return { w, l, z, data };
}

let cached: VoxelBundle | null = null;

export function getVoxelBundle(): VoxelBundle {
  if (cached) {
    return cached;
  }
  const basePalette = voxelPack.palette.map(hexToRgb);
  const speciesPalettes = SPECIES_OVERRIDES.map((override) => {
    const copy = basePalette.slice();
    if (override) {
      for (const [key, rgb] of Object.entries(override)) {
        copy[Number(key)] = rgb;
      }
    }
    return copy;
  });

  cached = {
    basePalette,
    speciesPalettes,
    outline: hexToRgb(voxelPack.outline),
    koi: voxelPack.assets.koi.map(unpackEntry),
    bottle: unpackEntry(voxelPack.assets.bottle[0]),
    bobber: unpackEntry(voxelPack.assets.bobber[0]),
    lotus: unpackEntry(voxelPack.assets.lotus[0]),
    lantern: unpackEntry(voxelPack.assets.lantern[0]),
  };
  return cached;
}
