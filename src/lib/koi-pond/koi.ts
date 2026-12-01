export interface PondBounds {
  readonly halfX: number;
  readonly halfY: number;
}

export interface KoiLure {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly biting: boolean;
}

interface KoiTrack {
  readonly cx: number;
  readonly cy: number;
  readonly ax: number;
  readonly ay: number;
  readonly wx: number;
  readonly wy: number;
  readonly px: number;
  readonly py: number;
  readonly scale: number;
  readonly palette: number;
}

const TRACKS: readonly KoiTrack[] = [
  {
    cx: -0.36,
    cy: -0.22,
    ax: 0.34,
    ay: 0.24,
    wx: 0.29,
    wy: 0.41,
    px: 0.2,
    py: 1.4,
    scale: 0.92,
    palette: 0,
  },
  {
    cx: 0.32,
    cy: -0.26,
    ax: 0.32,
    ay: 0.24,
    wx: 0.25,
    wy: 0.36,
    px: 2.1,
    py: 0.5,
    scale: 0.84,
    palette: 1,
  },
  {
    cx: 0.22,
    cy: 0.08,
    ax: 0.38,
    ay: 0.26,
    wx: 0.33,
    wy: 0.24,
    px: 4.3,
    py: 2.9,
    scale: 0.96,
    palette: 0,
  },
  {
    cx: -0.08,
    cy: 0.28,
    ax: 0.32,
    ay: 0.22,
    wx: 0.27,
    wy: 0.38,
    px: 1.2,
    py: 5.1,
    scale: 0.88,
    palette: 3,
  },
  {
    cx: -0.34,
    cy: 0.24,
    ax: 0.3,
    ay: 0.2,
    wx: 0.22,
    wy: 0.33,
    px: 3.4,
    py: 1.1,
    scale: 0.94,
    palette: 2,
  },
  {
    cx: 0.44,
    cy: 0.26,
    ax: 0.24,
    ay: 0.22,
    wx: 0.32,
    wy: 0.43,
    px: 5.5,
    py: 3.8,
    scale: 0.8,
    palette: 5,
  },
  {
    cx: 0.04,
    cy: -0.34,
    ax: 0.3,
    ay: 0.18,
    wx: 0.35,
    wy: 0.27,
    px: 0.7,
    py: 4.6,
    scale: 0.78,
    palette: 4,
  },
];

export const KOI_COUNT = TRACKS.length;

export interface KoiEntity {
  x: number;
  y: number;
  angle: number;
  phase: number;
  readonly palette: number;
  readonly scale: number;
  ox: number;
  oy: number;
}

export class KoiSchool {
  readonly fishes: KoiEntity[];
  private initialized = false;

  constructor() {
    this.fishes = TRACKS.map((track, index) => ({
      x: 0,
      y: 0,
      angle: index * 0.9,
      phase: (index * 1.37) % 8,
      palette: track.palette,
      scale: track.scale,
      ox: 0,
      oy: 0,
    }));
  }

  mouth(index: number): { x: number; y: number } {
    const fish = this.fishes[index];
    const reach = 12 * fish.scale;
    return {
      x: fish.x + Math.cos(fish.angle) * reach,
      y: fish.y + Math.sin(fish.angle) * reach,
    };
  }

  update(t: number, dt: number, bounds: PondBounds, lure?: KoiLure, hidden = -1): void {
    const spanX = bounds.halfX;
    const spanY = bounds.halfY;

    for (let i = 0; i < TRACKS.length; i++) {
      const track = TRACKS[i];
      const fish = this.fishes[i];

      const a0 = track.wx * t + track.px;
      const a1 = track.wy * t + track.py;
      const b0 = 2.13 * track.wx * t + track.py * 1.7;
      const b1 = 1.87 * track.wy * t + track.px * 2.1;

      const bx = (track.cx + track.ax * Math.sin(a0) + 0.06 * Math.sin(b0)) * spanX;
      const by = (track.cy + track.ay * Math.sin(a1) + 0.05 * Math.sin(b1)) * spanY;
      let vx = (track.ax * track.wx * Math.cos(a0) + 0.06 * 2.13 * track.wx * Math.cos(b0)) * spanX;
      let vy = (track.ay * track.wy * Math.cos(a1) + 0.05 * 1.87 * track.wy * Math.cos(b1)) * spanY;

      const attracted = lure?.index === i && hidden !== i;
      const reach = 11 * fish.scale;
      const tx = attracted ? lure.x - Math.cos(fish.angle) * reach - bx : 0;
      const ty = attracted ? lure.y - Math.sin(fish.angle) * reach - by : 0;
      const blend = 1 - Math.exp(-dt * (attracted ? 2.8 : 0.9));
      const dx = (tx - fish.ox) * blend;
      const dy = (ty - fish.oy) * blend;
      fish.ox += dx;
      fish.oy += dy;
      if (dt > 0) {
        vx += dx / dt;
        vy += dy / dt;
      }

      fish.x = bx + fish.ox;
      fish.y = by + fish.oy;

      const targetAngle = Math.atan2(vy, vx);
      if (!this.initialized) {
        fish.angle = targetAngle;
      } else {
        const diff = Math.atan2(
          Math.sin(targetAngle - fish.angle),
          Math.cos(targetAngle - fish.angle),
        );
        fish.angle += diff * (1 - Math.exp(-dt * 4.2));
      }

      const speed = Math.hypot(vx, vy);
      const tailRate = attracted && lure?.biting ? 15 : 5.4 + Math.min(4, speed * 0.08);
      fish.phase = (fish.phase + dt * tailRate) % 8;
    }

    this.initialized = true;
  }
}
