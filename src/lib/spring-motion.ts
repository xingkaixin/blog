export type SpringState = {
  x: number;
  v: number;
};

export type PillBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const DESKTOP_PILL_OMEGA = 28;
const MOBILE_PILL_OMEGA = 24;
const TRAILING_EDGE_RATIO = 0.62;
const PILL_DAMPING_RATIO = 0.86;
const MAX_FRAME_DT = 0.05;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function isDesktopViewport(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(min-width: 768px)").matches
  );
}

export function getCssEasing(token: string, fallback: string): string {
  if (typeof document === "undefined") {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || fallback;
}

export function measurePillBox(element: HTMLElement, track: HTMLElement): PillBox | null {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return null;
  }
  const trackRect = track.getBoundingClientRect();
  return {
    x: rect.left - (trackRect.left + track.clientLeft) + track.scrollLeft,
    y: rect.top - (trackRect.top + track.clientTop) + track.scrollTop,
    width: rect.width,
    height: rect.height,
  };
}

// Analytical closed-form underdamped spring so motion is frame-rate independent and keeps velocity on interrupt.
export function stepDampedSpring(
  state: SpringState,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
  epsilon = 0.05,
): boolean {
  const u0 = state.x - target;
  const v0 = state.v;
  if (Math.abs(u0) <= epsilon && Math.abs(v0) <= epsilon * 2) {
    state.x = target;
    state.v = 0;
    return true;
  }

  const clampedZeta = Math.min(0.999, Math.max(0.01, zeta));
  const wd = omega * Math.sqrt(1 - clampedZeta * clampedZeta);
  const decay = Math.exp(-clampedZeta * omega * dt);
  const cos = Math.cos(wd * dt);
  const sin = Math.sin(wd * dt);
  const coeff = (v0 + clampedZeta * omega * u0) / wd;
  state.x = target + decay * (u0 * cos + coeff * sin);
  state.v =
    decay *
    ((coeff * wd - clampedZeta * omega * u0) * cos - (u0 * wd + clampedZeta * omega * coeff) * sin);

  if (Math.abs(state.x - target) <= epsilon && Math.abs(state.v) <= epsilon * 2) {
    state.x = target;
    state.v = 0;
    return true;
  }
  return false;
}

export type DualEdgePillController = {
  sync: (nextBox: PillBox | null, animate: boolean, overrideStartBox?: PillBox | null) => void;
  destroy: () => void;
};

export function createDualEdgePill(pill: HTMLElement): DualEdgePillController {
  const left: SpringState = { x: 0, v: 0 };
  const right: SpringState = { x: 0, v: 0 };
  const top: SpringState = { x: 0, v: 0 };
  const height: SpringState = { x: 0, v: 0 };

  let target: PillBox | null = null;
  let visible = false;
  let sameRow = true;
  let movingRight = true;
  let rafId = 0;
  let lastTime = 0;
  let fadeAnim: Animation | null = null;

  const stopMotion = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTime = 0;
  };

  const stopFade = () => {
    if (fadeAnim) {
      fadeAnim.cancel();
      fadeAnim = null;
    }
  };

  const paint = (x: number, y: number, w: number, h: number) => {
    pill.style.width = `${Math.max(8, w)}px`;
    pill.style.height = `${Math.max(1, h)}px`;
    pill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  const snapTo = (box: PillBox) => {
    left.x = box.x;
    left.v = 0;
    right.x = box.x + box.width;
    right.v = 0;
    top.x = box.y;
    top.v = 0;
    height.x = box.height;
    height.v = 0;
    paint(box.x, box.y, box.width, box.height);
  };

  const runFade = (box: PillBox, entering: boolean) => {
    if (prefersReducedMotion() || typeof pill.animate !== "function") {
      return;
    }
    const duration = isDesktopViewport() ? 170 : 250;
    const easing = getCssEasing("--ease-in-out", "cubic-bezier(0.77, 0, 0.175, 1)");
    const fromTransform = `translate3d(${box.x}px, ${box.y}px, 0) scale(${entering ? 0.92 : 1})`;
    const toTransform = `translate3d(${box.x}px, ${box.y}px, 0) scale(${entering ? 1 : 0.92})`;
    const anim = pill.animate(
      [
        { opacity: entering ? 0 : 1, transform: fromTransform },
        { opacity: entering ? 1 : 0, transform: toTransform },
      ],
      { duration, easing },
    );
    fadeAnim = anim;
    void anim.finished
      .catch(() => {})
      .finally(() => {
        if (fadeAnim === anim) {
          fadeAnim = null;
        }
      });
  };

  const tick = (now: number) => {
    rafId = 0;
    if (!target) {
      lastTime = 0;
      return;
    }

    const dt = lastTime ? Math.min(MAX_FRAME_DT, Math.max(0.001, (now - lastTime) / 1000)) : 1 / 60;
    lastTime = now;

    const fastOmega = isDesktopViewport() ? DESKTOP_PILL_OMEGA : MOBILE_PILL_OMEGA;
    const slowOmega = fastOmega * TRAILING_EDGE_RATIO;
    const leftOmega = sameRow ? (movingRight ? slowOmega : fastOmega) : fastOmega;
    const rightOmega = sameRow ? (movingRight ? fastOmega : slowOmega) : fastOmega;

    const leftDone = stepDampedSpring(left, target.x, leftOmega, PILL_DAMPING_RATIO, dt);
    const rightDone = stepDampedSpring(
      right,
      target.x + target.width,
      rightOmega,
      PILL_DAMPING_RATIO,
      dt,
    );
    const topDone = stepDampedSpring(top, target.y, fastOmega, PILL_DAMPING_RATIO, dt);
    const heightDone = stepDampedSpring(height, target.height, fastOmega, PILL_DAMPING_RATIO, dt);

    const clampedLeft = Math.min(left.x, right.x - 8);
    paint(clampedLeft, top.x, right.x - clampedLeft, height.x);

    if (!leftDone || !rightDone || !topDone || !heightDone) {
      rafId = requestAnimationFrame(tick);
    } else {
      snapTo(target);
      lastTime = 0;
    }
  };

  const sync = (nextBox: PillBox | null, animate: boolean, overrideStartBox?: PillBox | null) => {
    stopFade();

    if (!nextBox) {
      const fadeBox = visible
        ? { x: left.x, y: top.x, width: Math.max(8, right.x - left.x), height: height.x }
        : null;
      stopMotion();
      target = null;
      visible = false;
      pill.style.opacity = "0";
      if (animate && fadeBox) {
        paint(fadeBox.x, fadeBox.y, fadeBox.width, fadeBox.height);
        runFade(fadeBox, false);
      }
      return;
    }

    const canAnimate =
      animate && !prefersReducedMotion() && typeof requestAnimationFrame === "function";

    if (!visible && !overrideStartBox) {
      stopMotion();
      target = nextBox;
      visible = true;
      snapTo(nextBox);
      pill.style.opacity = "1";
      if (canAnimate) {
        runFade(nextBox, true);
      }
      return;
    }

    if (!canAnimate) {
      stopMotion();
      target = nextBox;
      visible = true;
      snapTo(nextBox);
      pill.style.opacity = "1";
      return;
    }

    if (overrideStartBox && !rafId) {
      snapTo(overrideStartBox);
      visible = true;
    }

    const startWidth = right.x - left.x;
    if (
      !rafId &&
      Math.abs(left.x - nextBox.x) < 0.5 &&
      Math.abs(top.x - nextBox.y) < 0.5 &&
      Math.abs(startWidth - nextBox.width) < 0.5 &&
      Math.abs(height.x - nextBox.height) < 0.5
    ) {
      target = nextBox;
      snapTo(nextBox);
      pill.style.opacity = "1";
      return;
    }

    sameRow = Math.abs(nextBox.y - top.x) <= Math.max(height.x, nextBox.height) * 0.5;
    movingRight = nextBox.x + nextBox.width * 0.5 >= (left.x + right.x) * 0.5;
    target = nextBox;
    visible = true;
    pill.style.opacity = "1";

    if (!rafId) {
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  return {
    sync,
    destroy: () => {
      stopMotion();
      stopFade();
    },
  };
}
