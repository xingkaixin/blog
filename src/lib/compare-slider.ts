import type { CompareFeel } from "./compare-figure";
import { prefersReducedMotion, stepDampedSpring, type SpringState } from "./spring-motion";

type FeelConfig = {
  friction: number;
  bounce: number;
  snapRange: number;
  snapForce: number;
  handleOmega: number;
  handleZeta: number;
};

const FEEL_CONFIGS: Record<CompareFeel, FeelConfig> = {
  silky: {
    friction: 4.8,
    bounce: 0.42,
    snapRange: 0.035,
    snapForce: 18,
    handleOmega: 26,
    handleZeta: 0.58,
  },
  heavy: {
    friction: 2.3,
    bounce: 0.56,
    snapRange: 0.02,
    snapForce: 10,
    handleOmega: 17,
    handleZeta: 0.5,
  },
  magnetic: {
    friction: 8.5,
    bounce: 0.25,
    snapRange: 0.08,
    snapForce: 42,
    handleOmega: 34,
    handleZeta: 0.78,
  },
};

const MIN_POS = 0.02;
const MAX_POS = 0.98;
const MAX_HANDLE_STRETCH = 18;
const STALE_VELOCITY_MS = 80;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readFeel(stage: HTMLElement): FeelConfig {
  const value = stage.dataset.compareFeel;
  if (value === "heavy" || value === "magnetic") {
    return FEEL_CONFIGS[value];
  }
  return FEEL_CONFIGS.silky;
}

function mountCompareStage(stage: HTMLElement, signal: AbortSignal): void {
  const beforeLayer = stage.querySelector<HTMLElement>("[data-compare-before]");
  const divider = stage.querySelector<HTMLElement>("[data-compare-divider]");
  const handleWrap = stage.querySelector<HTMLElement>("[data-compare-handle-wrap]");
  const handle = stage.querySelector<HTMLButtonElement>("[data-compare-handle]");
  if (!beforeLayer || !divider || !handleWrap || !handle) {
    return;
  }

  const feel = readFeel(stage);
  const initialPct = Number(stage.dataset.compareInitial ?? 50);
  let pos = Number.isFinite(initialPct) ? clamp(initialPct / 100, MIN_POS, MAX_POS) : 0.5;
  let vel = 0;
  const handleOffset: SpringState = { x: 0, v: 0 };
  let dragging = false;
  let activePointerId: number | null = null;
  let lastClientX = 0;
  let lastPointerTime = 0;
  let lastFrameTime = 0;
  let rafId = 0;

  const paint = () => {
    const width = stage.clientWidth;
    const pct = pos * 100;
    stage.style.setProperty("--compare-pos", `${pct.toFixed(2)}%`);
    beforeLayer.style.clipPath = `inset(0 ${(100 - pct).toFixed(2)}% 0 0)`;
    if (width > 0) {
      const px = pos * width;
      const stretch = prefersReducedMotion() ? 0 : handleOffset.x;
      divider.style.left = "0";
      divider.style.transform = `translate3d(${px.toFixed(2)}px, 0, 0)`;
      handleWrap.style.left = "0";
      handleWrap.style.transform = `translate3d(${(px + stretch).toFixed(2)}px, 0, 0)`;
    }
    handle.setAttribute("aria-valuenow", String(Math.round(pct)));
  };

  const stop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTime = 0;
  };

  const tick = (now: number) => {
    rafId = 0;
    if (signal.aborted) {
      return;
    }
    const dt = lastFrameTime ? clamp((now - lastFrameTime) / 1000, 0.001, 0.05) : 1 / 60;
    lastFrameTime = now;

    if (!dragging) {
      vel *= Math.exp(-feel.friction * dt);
      const distMid = 0.5 - pos;
      if (Math.abs(distMid) < feel.snapRange && Math.abs(vel) < 0.35) {
        vel += distMid * feel.snapForce * dt;
      }
      pos += vel * dt;

      if (pos < MIN_POS) {
        pos = MIN_POS;
        if (vel < 0) {
          vel = -vel * feel.bounce;
          handleOffset.v -= vel * 220;
        }
      } else if (pos > MAX_POS) {
        pos = MAX_POS;
        if (vel > 0) {
          vel = -vel * feel.bounce;
          handleOffset.v -= vel * 220;
        }
      }
    }

    const handleSettled = stepDampedSpring(handleOffset, 0, feel.handleOmega, feel.handleZeta, dt);
    paint();

    const settlingToMid = Math.abs(0.5 - pos) < feel.snapRange && Math.abs(0.5 - pos) > 0.0005;
    if (
      (dragging || Math.abs(vel) > 0.002 || settlingToMid || !handleSettled) &&
      !prefersReducedMotion()
    ) {
      rafId = requestAnimationFrame(tick);
    } else {
      if (!dragging) {
        vel = 0;
      }
      handleOffset.x = 0;
      handleOffset.v = 0;
      lastFrameTime = 0;
      paint();
    }
  };

  const wake = () => {
    if (prefersReducedMotion()) {
      vel = 0;
      handleOffset.x = 0;
      handleOffset.v = 0;
      paint();
      return;
    }
    if (!rafId) {
      lastFrameTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  const releaseCapture = (pointerId: number) => {
    if (
      typeof stage.hasPointerCapture === "function" &&
      typeof stage.releasePointerCapture === "function" &&
      stage.hasPointerCapture(pointerId)
    ) {
      try {
        stage.releasePointerCapture(pointerId);
      } catch {
        // Ignore already-released pointer captures.
      }
    }
  };

  stage.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) {
        return;
      }
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const ratio = clamp((event.clientX - rect.left) / rect.width, MIN_POS, MAX_POS);
      dragging = true;
      activePointerId = event.pointerId;
      lastClientX = event.clientX;
      lastPointerTime = event.timeStamp;
      handle.dataset.dragging = "";
      if (typeof stage.setPointerCapture === "function") {
        try {
          stage.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic pointer events without an active capture target.
        }
      }
      const jumpPx = (ratio - pos) * rect.width;
      pos = ratio;
      vel = 0;
      handleOffset.x = clamp(-jumpPx * 0.16, -MAX_HANDLE_STRETCH, MAX_HANDLE_STRETCH);
      wake();
    },
    { signal },
  );

  stage.addEventListener(
    "pointermove",
    (event) => {
      if (!dragging || event.pointerId !== activePointerId) {
        return;
      }
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const elapsedMs = event.timeStamp - lastPointerTime;
      const dt = Math.max(0.004, elapsedMs / 1000);
      const instantVel = (event.clientX - lastClientX) / rect.width / dt;
      vel = elapsedMs > STALE_VELOCITY_MS ? instantVel : vel * 0.55 + instantVel * 0.45;
      pos = clamp((event.clientX - rect.left) / rect.width, MIN_POS, MAX_POS);
      handleOffset.x = clamp(vel * 8, -MAX_HANDLE_STRETCH, MAX_HANDLE_STRETCH);
      lastClientX = event.clientX;
      lastPointerTime = event.timeStamp;
      paint();
    },
    { signal },
  );

  const endDrag = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== activePointerId) {
      return;
    }
    dragging = false;
    activePointerId = null;
    delete handle.dataset.dragging;
    releaseCapture(event.pointerId);
    if (
      event.type === "pointercancel" ||
      event.type === "lostpointercapture" ||
      event.timeStamp - lastPointerTime > STALE_VELOCITY_MS
    ) {
      vel = 0;
    }
    wake();
  };

  stage.addEventListener("pointerup", endDrag, { signal });
  stage.addEventListener("pointercancel", endDrag, { signal });
  stage.addEventListener("lostpointercapture", endDrag, { signal });

  handle.addEventListener(
    "keydown",
    (event) => {
      const step = event.shiftKey ? 0.01 : 0.05;
      let nextPos: number | null = null;
      if (event.key === "ArrowLeft") {
        nextPos = clamp(pos - step, MIN_POS, MAX_POS);
      } else if (event.key === "ArrowRight") {
        nextPos = clamp(pos + step, MIN_POS, MAX_POS);
      } else if (event.key === "Home") {
        nextPos = MIN_POS;
      } else if (event.key === "End") {
        nextPos = MAX_POS;
      }
      if (nextPos === null) {
        return;
      }
      event.preventDefault();
      stop();
      pos = nextPos;
      vel = 0;
      handleOffset.x = 0;
      handleOffset.v = 0;
      paint();
    },
    { signal },
  );

  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => paint()) : null;
  observer?.observe(stage);

  signal.addEventListener(
    "abort",
    () => {
      stop();
      observer?.disconnect();
    },
    { once: true },
  );

  paint();
}

export function mountCompareSliders(stages: Iterable<HTMLElement>, signal: AbortSignal): void {
  for (const stage of stages) {
    mountCompareStage(stage, signal);
  }
}
