export interface PlanePose {
  active: boolean;
  tx: number;
  ty: number;
  scale: number;
  opacity: number;
  blur: number;
}

export interface HomeParallaxFrame {
  s1Scene: PlanePose;
  s1Near: PlanePose;
  s2Scene: PlanePose & { clipLeftPct: number | null };
  s2Near: PlanePose;
  wipeDoorway: PlanePose;
  s3Scene: PlanePose;
  s4Scene: PlanePose;
  s4NearLeft: PlanePose;
  s4NearRight: PlanePose;
  s1FarOffset: { x: number; y: number };
  castOffset: { x: number; y: number };
}

const INACTIVE: PlanePose = { active: false, tx: 0, ty: 0, scale: 1, opacity: 0, blur: 0 };

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function smooth(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/**
 * Computes pure, reversible multi-plane 2.5D poses for HomeStory progress p in [0, 3].
 * Scene 2 activates strictly inside the doorway wipe window so it never flashes unclipped.
 */
export function computeHomeParallax(
  progress: number,
  pointerX: number,
  pointerY: number,
  reducedMotion: boolean,
): HomeParallaxFrame {
  const p = Math.max(0, Math.min(3, progress));
  const px = reducedMotion ? 0 : pointerX;
  const py = reducedMotion ? 0 : pointerY;

  const wipeStart = 0.44;
  const wipeEnd = 0.78;
  const w12 = clamp01((p - wipeStart) / (wipeEnd - wipeStart));
  const doorTx = lerp(82, -82, w12);
  const wipeActive = !reducedMotion && p > wipeStart - 0.01 && p < wipeEnd + 0.01;

  const s1Active = reducedMotion ? p < 0.6 : p < wipeEnd + 0.01;
  const s1t = clamp01(p / wipeEnd);
  const s1Drift = reducedMotion ? 0 : -s1t * 2.8;
  const s1Scene: PlanePose = s1Active
    ? {
        active: true,
        tx: s1Drift + px * 0.85,
        ty: py * 0.5,
        scale: reducedMotion ? 1 : 1 + s1t * 0.035,
        opacity: 1,
        blur: 0,
      }
    : INACTIVE;

  const s1Near: PlanePose = s1Active
    ? {
        active: true,
        tx: reducedMotion ? 0 : s1Drift * 4.2 - px * 3.1 + s1t * 3.2,
        ty: reducedMotion ? 0 : -s1t * 8.5 - py * 1.8,
        scale: reducedMotion ? 1 : 1.02 + s1t * 0.1,
        opacity: 1,
        blur: reducedMotion ? 0 : smooth(0.32, 0.56, p) * 5.2,
      }
    : INACTIVE;

  const wipeDoorway: PlanePose = wipeActive
    ? {
        active: true,
        tx: doorTx,
        ty: 0,
        scale: 1.06,
        opacity: 1,
        blur: 0,
      }
    : INACTIVE;

  const s2Active = reducedMotion ? p >= 0.6 && p < 1.6 : p >= wipeStart && p < 1.78;
  const s2t = clamp01((p - 0.7) / 0.85);
  const s2Leave = smooth(1.38, 1.76, p);
  const s2ClipLeftPct = !reducedMotion && p < wipeEnd ? clamp01((50 + doorTx) / 100) * 100 : null;
  const s2Scene: PlanePose & { clipLeftPct: number | null } = s2Active
    ? {
        active: true,
        tx: reducedMotion ? 0 : lerp(2.2, -2.0, s2t) + px * 0.85,
        ty: reducedMotion ? 0 : -s2Leave * 5 + py * 0.5,
        scale: reducedMotion ? 1 : 1.01 + s2t * 0.035,
        opacity: reducedMotion ? 1 : 1 - s2Leave,
        blur: 0,
        clipLeftPct: s2ClipLeftPct,
      }
    : { ...INACTIVE, clipLeftPct: null };

  const mapleOut = smooth(1.32, 1.72, p);
  const s2Near: PlanePose = s2Active
    ? {
        active: true,
        tx: reducedMotion ? 0 : lerp(4.0, -3.5, s2t) - mapleOut * 16 - px * 3.2,
        ty: reducedMotion ? 0 : -mapleOut * 14 - py * 1.9,
        scale: reducedMotion ? 1 : 1.02 + s2t * 0.08 + mapleOut * 0.14,
        opacity: reducedMotion ? 1 : 1 - smooth(1.58, 1.76, p),
        blur: reducedMotion ? 0 : mapleOut * 6.5,
      }
    : INACTIVE;

  const s3Active = reducedMotion ? p >= 1.6 && p < 2.6 : p >= 1.38 && p < 2.78;
  const s3Enter = smooth(1.38, 1.74, p);
  const s3t = clamp01((p - 1.6) / 0.9);
  const s3Exit = smooth(2.38, 2.76, p);
  const s3Scene: PlanePose = s3Active
    ? {
        active: true,
        tx: reducedMotion ? 0 : -s3t * 1.8 + px * 0.75,
        ty: reducedMotion ? 0 : (1 - s3Enter) * 5.5 + py * 0.45,
        scale: reducedMotion ? 1 : 1 + s3t * 0.055 + s3Exit * 0.075,
        opacity: reducedMotion ? 1 : s3Enter * (1 - s3Exit),
        blur: 0,
      }
    : INACTIVE;

  const s4Active = reducedMotion ? p >= 2.6 : p >= 2.38;
  const s4Enter = smooth(2.38, 2.78, p);
  const s4t = clamp01((p - 2.65) / 0.35);
  const s4Scene: PlanePose = s4Active
    ? {
        active: true,
        tx: px * 0.8,
        ty: reducedMotion ? 0 : lerp(3.2, 0, s4Enter) - s4t * 1.2 + py * 0.5,
        scale: reducedMotion ? 1 : lerp(0.97, 1.04, s4Enter) + s4t * 0.03,
        opacity: reducedMotion ? 1 : s4Enter,
        blur: 0,
      }
    : INACTIVE;

  const reedPart = reducedMotion ? 0 : lerp(11, -3.5, s4Enter) - s4t * 4.0;
  const reedBlur = reducedMotion ? 0 : (1 - s4Enter) * 5.0;
  const reedScale = reducedMotion ? 1 : 1.05 + (1 - s4Enter) * 0.12;
  const s4NearLeft: PlanePose = s4Active
    ? {
        active: true,
        tx: -reedPart - px * 3.0,
        ty: -py * 1.7,
        scale: reedScale,
        opacity: reducedMotion ? 1 : s4Enter,
        blur: reedBlur,
      }
    : INACTIVE;
  const s4NearRight: PlanePose = s4Active
    ? {
        active: true,
        tx: reedPart - px * 3.0,
        ty: -py * 1.7,
        scale: reedScale,
        opacity: reducedMotion ? 1 : s4Enter,
        blur: reedBlur,
      }
    : INACTIVE;

  return {
    s1Scene,
    s1Near,
    s2Scene,
    s2Near,
    wipeDoorway,
    s3Scene,
    s4Scene,
    s4NearLeft,
    s4NearRight,
    s1FarOffset: { x: px * 2.4, y: py * 1.6 },
    castOffset: { x: -px * 12, y: -py * 7 },
  };
}
