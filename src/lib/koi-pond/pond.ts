/**
 * 像素体素锦鲤池：纯 Canvas 2D 1x 整数像素管线，零 WebGL 依赖。
 * 统一承载首页垂钓池塘与全屏闲置屏保。
 */

import { playSound } from "@/lib/sound-engine";
import { Fishing, FishingPhase, type FishingStatus, type Point } from "./fishing";
import { KoiSchool } from "./koi";
import {
  BASE_YAW_RAD,
  PixelPondRenderer,
  screenToWorldPlane,
  type Droplet,
  type Ripple,
} from "./renderer";

export interface PondHandle {
  setFishing(active: boolean): void;
  destroy(): void;
}

export type PondFailure = "canvas2d";

export type PondResult = { ok: true; pond: PondHandle } | { ok: false; reason: PondFailure };

export interface PondOptions {
  /** false 时只渲染一帧静止水面：不自动落雨、不响应指针。用于 prefers-reduced-motion。 */
  animated: boolean;
  onFishingChange: (status: FishingStatus) => void;
  /** 首次由指针触发涟漪时回调一次，用于收起操作提示。 */
  onFirstDrop?: () => void;
}

const MAX_PIXELS = 85_000;
const MIN_FRAME_MS = 1000 / 32;
const MAX_PARALLAX_YAW = (5 * Math.PI) / 180;

export function createPond(canvas: HTMLCanvasElement, options: PondOptions): PondResult {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    return { ok: false, reason: "canvas2d" };
  }

  const renderer = new PixelPondRenderer(ctx);
  const koi = new KoiSchool();
  const ripples: Ripple[] = [];
  const droplets: Droplet[] = [];

  function addRipple(x: number, y: number, maxR = 24, golden = false): void {
    if (ripples.length >= 24) {
      ripples.shift();
    }
    ripples.push({ x, y, r: 2, maxR, golden });
  }

  function spawnSplash(x: number, y: number): void {
    droplets.length = 0;
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const speed = 14 + Math.random() * 26;
      droplets.push({
        x,
        y,
        z: 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: 34 + Math.random() * 32,
      });
    }
  }

  const fishing = new Fishing(koi, addRipple, spawnSplash, options.onFishingChange);

  let yawRad = BASE_YAW_RAD;
  let targetYawRad = BASE_YAW_RAD;

  function resize(): boolean {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const pixelScale = cssW < 640 ? 2 : 3;
    let w = Math.max(120, Math.round(cssW / pixelScale));
    let h = Math.max(80, Math.round(cssH / pixelScale));
    if (w * h > MAX_PIXELS) {
      const s = Math.sqrt(MAX_PIXELS / (w * h));
      w = Math.max(120, Math.round(w * s));
      h = Math.max(80, Math.round(h * s));
    }
    if (!renderer.resize(w, h)) {
      return false;
    }
    canvas.width = w;
    canvas.height = h;
    fishing.constrain(renderer.pondBounds);
    return true;
  }

  const resizeObserver = new ResizeObserver(() => {
    if (resize() && !options.animated) {
      render(0, 1 / 60);
    }
  });
  resizeObserver.observe(canvas);
  resize();

  let nextRain = 1.4;
  function updateParticles(t: number, dt: number): void {
    if (t >= nextRain) {
      nextRain = t + 1.4 + Math.random() * 2.4;
      const { halfX, halfY } = renderer.pondBounds;
      addRipple(
        (Math.random() * 2 - 1) * halfX * 0.85,
        (Math.random() * 2 - 1) * halfY * 0.85,
        18 + Math.random() * 14,
        false,
      );
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].r += dt * 18;
      if (ripples[i].r >= ripples[i].maxR) {
        ripples.splice(i, 1);
      }
    }
    for (const d of droplets) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.vz -= 120 * dt;
    }
  }

  function render(t: number, dt: number): void {
    yawRad += (targetYawRad - yawRad) * (1 - Math.exp(-dt * 4));
    fishing.update(t, dt, renderer.pondBounds);
    renderer.render(t, yawRad, koi, fishing, ripples, droplets);
  }

  let elapsed = 0;
  let lastFrameMs = 0;
  let lastDrawMs = 0;
  let raf = 0;

  function frame(nowMs: number): void {
    raf = requestAnimationFrame(frame);
    if (lastDrawMs > 0 && nowMs - lastDrawMs < MIN_FRAME_MS) {
      return;
    }
    const dt = Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0.001), 0.05);
    lastFrameMs = nowMs;
    lastDrawMs = nowMs;
    elapsed += dt;

    updateParticles(elapsed, dt);
    render(elapsed, dt);
  }

  function start(): void {
    if (raf) {
      return;
    }
    const now = performance.now();
    lastFrameMs = now;
    lastDrawMs = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop(): void {
    if (!raf) {
      return;
    }
    cancelAnimationFrame(raf);
    raf = 0;
  }

  let onScreen = false;
  const visibilityObserver = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    syncRunning();
  });

  function syncRunning(): void {
    if (onScreen && document.visibilityState === "visible") {
      start();
    } else {
      stop();
    }
  }

  if (options.animated) {
    const { halfX, halfY } = renderer.pondBounds;
    for (let i = 0; i < 3; i++) {
      addRipple((i - 1) * halfX * 0.45, (Math.random() - 0.5) * halfY * 0.5, 20, false);
    }
    visibilityObserver.observe(canvas);
    document.addEventListener("visibilitychange", syncRunning);
  } else {
    render(0, 1 / 60);
  }

  let dragging = false;
  let pointerId: number | null = null;
  let lastPointerY: number | null = null;
  let lastDragPt: Point | null = null;
  let lastHoverRippleMs = 0;
  let notifiedFirstDrop = false;

  function eventToWorld(e: PointerEvent): Point {
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * renderer.width;
    const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * renderer.height;
    return screenToWorldPlane(sx, sy, yawRad, renderer.width * 0.5, renderer.height * 0.52);
  }

  function onPointerDown(e: PointerEvent): void {
    if (!e.isPrimary || e.button !== 0) {
      return;
    }
    const world = eventToWorld(e);
    if (fishing.state.phase !== FishingPhase.Idle) {
      lastPointerY = e.clientY;
      fishing.move(world.x, world.y, renderer.pondBounds);
      if (fishing.state.phase === FishingPhase.Bite) {
        fishing.strike();
      } else {
        addRipple(world.x, world.y, 16, false);
        playSound("pond-ripple");
      }
      return;
    }
    pointerId = e.pointerId;
    dragging = true;
    lastDragPt = world;
    canvas.setPointerCapture(e.pointerId);
    addRipple(world.x, world.y, 26, false);
    playSound("pond-ripple");
    if (!notifiedFirstDrop) {
      notifiedFirstDrop = true;
      options.onFirstDrop?.();
    }
  }

  function onPointerMove(e: PointerEvent): void {
    if (!e.isPrimary) {
      return;
    }
    if (e.pointerType === "mouse") {
      const rect = canvas.getBoundingClientRect();
      const normX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      targetYawRad = BASE_YAW_RAD + normX * MAX_PARALLAX_YAW;
    }

    const world = eventToWorld(e);
    if (fishing.state.phase !== FishingPhase.Idle) {
      if (e.pointerType === "mouse" && lastPointerY !== null && lastPointerY - e.clientY > 7) {
        fishing.strike();
      }
      lastPointerY = e.clientY;
      fishing.move(world.x, world.y, renderer.pondBounds);
      return;
    }

    if (dragging) {
      if (!lastDragPt || Math.hypot(world.x - lastDragPt.x, world.y - lastDragPt.y) > 9) {
        addRipple(world.x, world.y, 20, false);
        lastDragPt = world;
      }
      return;
    }

    if (e.pointerType === "mouse") {
      const now = performance.now();
      if (now - lastHoverRippleMs > 180) {
        lastHoverRippleMs = now;
        addRipple(world.x, world.y, 12, false);
      }
    }
  }

  function onPointerEnd(): void {
    if (pointerId !== null && canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
    pointerId = null;
    dragging = false;
    lastDragPt = null;
    lastPointerY = null;
  }

  function onPointerLeave(): void {
    onPointerEnd();
    targetYawRad = BASE_YAW_RAD;
  }

  function setFishing(active: boolean): void {
    if (!options.animated) {
      return;
    }
    onPointerEnd();
    fishing.setActive(active);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) {
      return;
    }
    if (e.key === "Escape") {
      setFishing(false);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (e.repeat) {
        return;
      }
      if (fishing.state.phase === FishingPhase.Idle) {
        setFishing(true);
      } else {
        fishing.strike();
      }
      return;
    }
    if (fishing.state.phase === FishingPhase.Idle) {
      return;
    }
    const direction = {
      ArrowLeft: [-10, 0],
      ArrowRight: [10, 0],
      ArrowUp: [0, -8],
      ArrowDown: [0, 8],
    }[e.key];
    if (direction) {
      e.preventDefault();
      const cosY = Math.cos(yawRad);
      const sinY = Math.sin(yawRad);
      const dx = direction[0] * cosY + direction[1] * sinY;
      const dy = -direction[0] * sinY + direction[1] * cosY;
      fishing.move(fishing.bobber.x + dx, fishing.bobber.y + dy, renderer.pondBounds);
    }
  }

  if (options.animated) {
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerEnd);
    canvas.addEventListener("pointercancel", onPointerEnd);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("keydown", onKeyDown);
  }

  return {
    ok: true,
    pond: {
      setFishing,
      destroy() {
        stop();
        onPointerEnd();
        visibilityObserver.disconnect();
        resizeObserver.disconnect();
        document.removeEventListener("visibilitychange", syncRunning);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerEnd);
        canvas.removeEventListener("pointercancel", onPointerEnd);
        canvas.removeEventListener("pointerleave", onPointerLeave);
        canvas.removeEventListener("keydown", onKeyDown);
      },
    },
  };
}
