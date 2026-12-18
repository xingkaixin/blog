import type { Locale } from "@/lib/i18n";

export const FOOTER_CLOUD_PHRASES = {
  zh: ["颠倒世界", "上海出发", "下站见", "行开心"],
  en: ["UPSIDE DOWN", "FLY AGAIN", "SHANGHAI", "SEE YOU"],
} as const satisfies Record<Locale, readonly string[]>;

type CloudTheme = "light" | "dark" | "sunset";

type CloudPalette = {
  cloudShadow: number;
  cloudMid: number;
  cloudBright: number;
  cloudCrest: number;
  seed: number;
  seedAccent: number;
  plane: number;
  trail: number;
  star: number;
};

type CloudPuff = {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  spriteIdx: number;
  phase: number;
  speed: number;
};

type Star = {
  x: number;
  y: number;
  r: number;
  phase: number;
};

type WordParticle = {
  tx: number;
  ty: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hang: number;
  len: number;
  rot: number;
  spinVel: number;
  isAccent: boolean;
  phase: number;
};

type PlaneState = {
  x: number;
  y: number;
  baseY: number;
  vx: number;
  age: number;
  trail: Array<{ x: number; y: number; age: number }>;
};

const PALETTES: Record<CloudTheme, CloudPalette> = {
  light: {
    cloudShadow: 0x6aa3e0,
    cloudMid: 0xb1d4f7,
    cloudBright: 0xe5f2fe,
    cloudCrest: 0xffffff,
    seed: 0x0b3566,
    seedAccent: 0xc2402f,
    plane: 0xc2402f,
    trail: 0x064fa1,
    star: 0xffda54,
  },
  dark: {
    cloudShadow: 0x13263b,
    cloudMid: 0x234263,
    cloudBright: 0x456e99,
    cloudCrest: 0xa2c6e8,
    seed: 0xf7fbff,
    seedAccent: 0xffda54,
    plane: 0xff8c72,
    trail: 0xffefad,
    star: 0xfff7c2,
  },
  sunset: {
    cloudShadow: 0x4b1c54,
    cloudMid: 0xa83b68,
    cloudBright: 0xed8256,
    cloudCrest: 0xffe4ad,
    seed: 0xfffbf2,
    seedAccent: 0xffda54,
    plane: 0xc2402f,
    trail: 0xfff2c6,
    star: 0xfff4b4,
  },
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function rgbaHex(hex: number, alpha: number) {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

function cloudHorizonY(nx: number, h: number) {
  const arch =
    0.68 +
    0.11 * Math.sin(nx * Math.PI * 1.85 + 0.4) +
    0.065 * Math.cos(nx * Math.PI * 3.5) +
    0.06 * Math.pow(Math.abs(nx - 0.5) * 2, 1.5);
  return h * (1 - clamp(arch, 0.58, 0.87));
}

function readSiteCloudTheme(): CloudTheme {
  if (document.body.classList.contains("flight-evening")) {
    return "sunset";
  }
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function buildCloudSprites(pal: CloudPalette): HTMLCanvasElement[] {
  const pairs: ReadonlyArray<readonly [number, number]> = [
    [pal.cloudShadow, pal.cloudMid],
    [pal.cloudMid, pal.cloudBright],
    [pal.cloudBright, pal.cloudCrest],
    [pal.cloudCrest, pal.cloudCrest],
  ];
  const lobes = [
    { x: 64, y: 78, rx: 52, ry: 34 },
    { x: 152, y: 80, rx: 54, ry: 33 },
    { x: 108, y: 60, rx: 64, ry: 44 },
    { x: 84, y: 54, rx: 42, ry: 30 },
    { x: 134, y: 58, rx: 44, ry: 30 },
  ];

  return pairs.map(([baseCol, topCol], idx) => {
    const canvas = document.createElement("canvas");
    canvas.width = 220;
    canvas.height = 140;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return canvas;
    }

    for (const lobe of lobes) {
      const grad = ctx.createRadialGradient(
        lobe.x - 4,
        lobe.y - lobe.ry * 0.45,
        lobe.rx * 0.12,
        lobe.x,
        lobe.y + 6,
        lobe.rx,
      );
      grad.addColorStop(0, rgbaHex(topCol, 0.95));
      grad.addColorStop(0.55, rgbaHex(baseCol, idx === 3 ? 0.86 : 0.78));
      grad.addColorStop(1, rgbaHex(baseCol, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(lobe.x, lobe.y, lobe.rx, lobe.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  });
}

export function bindFlightFooterClouds(
  stage: HTMLElement,
  locale: Locale,
  reduce: MediaQueryList,
  signal: AbortSignal,
) {
  const backCanvas = stage.querySelector<HTMLCanvasElement>("[data-cloud-back]");
  const frontCanvas = stage.querySelector<HTMLCanvasElement>("[data-cloud-front]");
  const bctx = backCanvas?.getContext("2d");
  const fctx = frontCanvas?.getContext("2d");
  if (!backCanvas || !frontCanvas || !bctx || !fctx) {
    return;
  }
  const back = backCanvas;
  const front = frontCanvas;

  const baseCanvas = document.createElement("canvas");
  const baseCtx = baseCanvas.getContext("2d");
  const offscreen = document.createElement("canvas");
  const octx = offscreen.getContext("2d", { willReadFrequently: true });
  if (!baseCtx || !octx) {
    return;
  }

  const phrases = FOOTER_CLOUD_PHRASES[locale];
  let phraseIndex = 0;
  let theme: CloudTheme = readSiteCloudTheme();
  let sprites = buildCloudSprites(PALETTES[theme]);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let time = 0;
  let rafId = 0;
  let lastFrame = 0;
  let visible = false;

  const pointer = { x: -999, y: -999, vx: 0, vy: 0, active: false };
  let liveClouds: CloudPuff[] = [];
  let frontClouds: CloudPuff[] = [];
  let stars: Star[] = [];
  let particles: WordParticle[] = [];
  let plane: PlaneState | null = null;

  function bakeBaseLayer() {
    if (width < 40 || height < 40 || !baseCtx) {
      return;
    }
    const pal = PALETTES[theme];
    const rand = mulberry32(998877);
    const isNarrow = width < 520;

    baseCtx.save();
    baseCtx.setTransform(1, 0, 0, 1, 0, 0);
    baseCtx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
    baseCtx.scale(dpr, dpr);

    baseCtx.save();
    baseCtx.beginPath();
    baseCtx.moveTo(-10, height + 10);
    for (let x = -10; x <= width + 10; x += 14) {
      const nx = clamp(x / width, 0, 1);
      baseCtx.lineTo(x, cloudHorizonY(nx, height) + 34);
    }
    baseCtx.lineTo(width + 10, height + 10);
    baseCtx.closePath();

    const skyFill = baseCtx.createLinearGradient(0, height * 0.14, 0, height);
    skyFill.addColorStop(0, rgbaHex(pal.cloudBright, theme === "light" ? 0.58 : 0.35));
    skyFill.addColorStop(0.55, rgbaHex(pal.cloudMid, theme === "light" ? 0.82 : 0.7));
    skyFill.addColorStop(1, rgbaHex(pal.cloudShadow, 0.96));
    baseCtx.fillStyle = skyFill;
    baseCtx.fill();
    baseCtx.restore();

    const puffCount = isNarrow ? 115 : 205;
    const puffs: Array<{ x: number; y: number; scale: number; depth: number; spriteIdx: number }> =
      [];
    for (let i = 0; i < puffCount; i++) {
      const depth = rand();
      const nx = rand();
      const x = nx * (width + 100) - 50;
      const hy = cloudHorizonY(nx, height);
      const y = lerp(hy + 12, height + 18, Math.pow(depth, 0.88));
      const scale = (0.7 + rand() * 0.95) * lerp(1.15, 0.8, depth) * (isNarrow ? 0.78 : 1);
      const spriteIdx = depth < 0.3 ? 3 : depth < 0.58 ? 2 : depth < 0.82 ? 1 : 0;
      puffs.push({ x, y, scale, depth, spriteIdx });
    }
    puffs.sort((a, b) => a.depth - b.depth);

    for (const p of puffs) {
      const spr = sprites[p.spriteIdx];
      if (!spr) {
        continue;
      }
      const dw = spr.width * p.scale;
      const dh = spr.height * p.scale;
      baseCtx.globalAlpha = lerp(0.75, 0.94, 1 - p.depth * 0.25);
      baseCtx.drawImage(spr, p.x - dw * 0.5, p.y - dh * 0.5, dw, dh);
    }
    baseCtx.globalAlpha = 1;
    baseCtx.restore();
  }

  function rebuildScene() {
    const isNarrow = width < 520;
    const rand = mulberry32(20261218);
    liveClouds = [];
    frontClouds = [];
    stars = [];

    const count = isNarrow ? 28 : 48;
    for (let i = 0; i < count; i++) {
      const depth = rand();
      const nx = rand();
      const x = nx * (width + 80) - 40;
      const hy = cloudHorizonY(nx, height);
      const y = lerp(hy + 12, height - 10, depth);
      const puff: CloudPuff = {
        homeX: x,
        homeY: y,
        x,
        y,
        vx: 0,
        vy: 0,
        scale: (0.68 + rand() * 0.85) * (isNarrow ? 0.78 : 1),
        spriteIdx: depth < 0.4 ? 3 : depth < 0.75 ? 2 : 1,
        phase: rand() * Math.PI * 2,
        speed: 0.45 + rand() * 0.55,
      };
      if (depth > 0.82 && y > height - 52 && rand() < 0.45) {
        frontClouds.push(puff);
      } else {
        liveClouds.push(puff);
      }
    }

    const starCount = isNarrow ? 26 : 52;
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: rand() * width,
        y: height * (0.05 + rand() * 0.42),
        r: 0.9 + rand() * 1.6,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  function sampleWord(animateTransition: boolean, gustX?: number, gustY?: number) {
    if (width < 40 || height < 40 || !octx) {
      return;
    }
    const text = phrases[phraseIndex % phrases.length] ?? phrases[0];
    const isEn = locale === "en";
    const isNarrow = width < 520;

    offscreen.width = width;
    offscreen.height = height;
    octx.clearRect(0, 0, width, height);

    let fontSize = isNarrow ? (isEn ? 48 : 70) : isEn ? 98 : 130;
    if (!isEn && text.length >= 4) {
      fontSize *= 0.88;
    }
    if (text.length >= 6) {
      fontSize *= 0.82;
    }
    if (text.length >= 9) {
      fontSize *= 0.8;
    }

    const makeFont = (sz: number) =>
      isEn
        ? `900 ${sz}px "Outfit", "PingFang SC", sans-serif`
        : `400 ${sz}px "Smiley Sans Oblique", "PingFang SC", sans-serif`;

    octx.font = makeFont(fontSize);
    if ("letterSpacing" in octx) {
      octx.letterSpacing = isEn ? "0.02em" : "0.1em";
    }
    const measured = octx.measureText(text).width;
    const maxWidth = width * (isNarrow ? 0.86 : 0.74);
    if (measured > maxWidth && measured > 0) {
      fontSize = Math.floor(fontSize * (maxWidth / measured));
      octx.font = makeFont(fontSize);
    }

    const centerY = height * 0.54;
    octx.fillStyle = "#ffffff";
    octx.textAlign = "center";
    octx.textBaseline = "middle";
    octx.fillText(text, width * 0.5, centerY);

    const img = octx.getImageData(0, 0, width, height).data;
    const step = isNarrow ? 2 : 3;
    const pts: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        if ((img[(y * width + x) * 4 + 3] ?? 0) > 125) {
          pts.push({
            x: x + (Math.random() - 0.5) * step * 0.75,
            y: y + (Math.random() - 0.5) * step * 0.75,
          });
        }
      }
    }

    const maxPts = isNarrow ? 1100 : 2100;
    if (pts.length > maxPts) {
      for (let i = pts.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pts[i];
        pts[i] = pts[j];
        pts[j] = tmp;
      }
      pts.length = maxPts;
    }

    const prev = particles;
    const next: WordParticle[] = [];
    const cx = gustX ?? width * 0.5;
    const cy = gustY ?? centerY;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const reuse = prev.length > 0 ? prev[i % prev.length] : undefined;
      const particle: WordParticle = {
        tx: pt.x,
        ty: pt.y,
        x: animateTransition && reuse ? reuse.x : pt.x + (Math.random() - 0.5) * 3.5,
        y: animateTransition && reuse ? reuse.y : pt.y + (Math.random() - 0.5) * 3.5,
        vx: animateTransition && reuse ? reuse.vx : 0,
        vy: animateTransition && reuse ? reuse.vy : 0,
        hang: 0,
        len: 2.6 + Math.random() * 2.4,
        rot: (Math.random() - 0.5) * 1.4 - Math.PI * 0.35,
        spinVel: 0,
        isAccent: Math.random() < 0.08,
        phase: Math.random() * Math.PI * 2,
      };

      if (animateTransition) {
        const dx = particle.x - cx;
        const dy = particle.y - cy;
        const dist = Math.hypot(dx, dy) + 1;
        const falloff = clamp(1.3 - dist / (width * 0.65), 0.32, 1.25);
        const ang = Math.atan2(dy - 36, dx) + (Math.random() - 0.5) * 0.9;
        const spd = (150 + Math.random() * 230) * falloff;
        particle.vx = Math.cos(ang) * spd + 85;
        particle.vy = Math.sin(ang) * spd - (75 + Math.random() * 115);
        particle.hang = 0.68 + Math.random() * 0.68;
        particle.spinVel = (Math.random() - 0.5) * 6.5;
      }
      next.push(particle);
    }

    particles = next;
  }

  function launchPlane(targetY?: number) {
    if (reduce.matches || width < 40) {
      return;
    }
    const startY = targetY ? clamp(targetY + 10, height * 0.26, height * 0.64) : height * 0.5;
    plane = {
      x: -70,
      y: startY,
      baseY: startY,
      vx: Math.max(460, width * 0.6),
      age: 0,
      trail: [],
    };
  }

  function step(dt: number) {
    time += dt;
    const dampP = Math.pow(0.06, dt);
    pointer.vx *= dampP;
    pointer.vy *= dampP;

    if (plane) {
      plane.age += dt;
      plane.x += plane.vx * dt;
      plane.y = plane.baseY - Math.sin(plane.age * 3.8) * 24 - plane.age * 14;
      plane.trail.push({ x: plane.x - 16, y: plane.y + 2, age: 0 });
      for (let i = plane.trail.length - 1; i >= 0; i--) {
        const seg = plane.trail[i];
        seg.age += dt;
        if (seg.age > 1.2) {
          plane.trail.splice(i, 1);
        }
      }

      for (const p of particles) {
        const dx = p.x - plane.x;
        const dy = p.y - plane.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 9000) {
          const k = (1 - Math.sqrt(d2) / 95) * 330;
          p.vx += (Math.random() * 0.6 + 0.6) * k;
          p.vy += (dy > 0 ? 1 : -1) * k * 0.75 - 80;
          p.hang = Math.max(p.hang, 0.55 + Math.random() * 0.45);
        }
      }

      if (plane.x > width + 140 && plane.trail.length === 0) {
        plane = null;
      }
    }

    const dampC = Math.pow(0.14, dt);
    const updateCloud = (c: CloudPuff) => {
      const tx = c.homeX + Math.sin(time * 0.55 * c.speed + c.phase) * 16;
      const ty = c.homeY + Math.cos(time * 0.45 * c.speed + c.phase) * 6;
      if (pointer.active) {
        const dx = c.x - pointer.x;
        const dy = c.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 19600) {
          const d = Math.sqrt(d2) + 1;
          const frac = 1 - d / 140;
          c.vx += (pointer.vx * 2.4 + (dx / d) * 30) * frac * dt * 12;
          c.vy += (pointer.vy * 1.9 + (dy / d) * 24) * frac * dt * 12;
        }
      }
      if (plane) {
        const dx = c.x - plane.x;
        const dy = c.y - plane.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 19600) {
          const frac = 1 - Math.sqrt(d2) / 140;
          c.vx += 46 * frac * dt * 12;
          c.vy += (dy > 0 ? 1 : -1) * 36 * frac * dt * 12;
        }
      }
      c.vx = (c.vx + (tx - c.x) * 4.2 * dt) * dampC;
      c.vy = (c.vy + (ty - c.y) * 4.2 * dt) * dampC;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    };

    for (const c of liveClouds) {
      updateCloud(c);
    }
    for (const c of frontClouds) {
      updateCloud(c);
    }

    const dampPAirX = Math.pow(0.24, dt);
    const dampPAirY = Math.pow(0.26, dt);
    const dampPHome = Math.pow(0.032, dt);
    const dampSpin = Math.pow(0.18, dt);
    const ptrWake = pointer.active ? Math.hypot(pointer.vx, pointer.vy) : 0;

    for (const p of particles) {
      if (pointer.active) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 5776) {
          const d = Math.sqrt(d2) + 0.01;
          const frac = 1 - d / 76;
          p.vx += ((dx / d) * 68 + pointer.vx * 8.5) * frac * dt * 10;
          p.vy += ((dy / d) * 56 + pointer.vy * 6.5 - 24) * frac * dt * 10;
          if (ptrWake > 2.2) {
            p.hang = Math.max(p.hang, 0.28 + frac * 0.45);
            p.spinVel += (Math.random() - 0.5) * 4 * frac;
          }
        }
      }
      if (p.hang > 0) {
        p.hang -= dt;
        p.vx = (p.vx + (18 + Math.sin(time * 2.2 + p.phase) * 28) * dt) * dampPAirX;
        p.vy = (p.vy + (Math.cos(time * 1.8 + p.phase) * 18 - 6) * dt) * dampPAirY;
      } else {
        const swayX = Math.sin(time * 1.7 + p.phase + p.tx * 0.01) * 1.1;
        const swayY = Math.cos(time * 1.35 + p.phase) * 0.7;
        p.vx = (p.vx + (p.tx + swayX - p.x) * 13 * dt) * dampPHome;
        p.vy = (p.vy + (p.ty + swayY - p.y) * 13 * dt) * dampPHome;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spinVel * dt;
      p.spinVel *= dampSpin;
    }
  }

  function drawPuffs(ctx: CanvasRenderingContext2D, list: CloudPuff[], alpha: number) {
    ctx.globalAlpha = alpha;
    for (const c of list) {
      const spr = sprites[c.spriteIdx];
      if (!spr) {
        continue;
      }
      const dw = spr.width * c.scale;
      const dh = spr.height * c.scale;
      ctx.drawImage(spr, c.x - dw * 0.5, c.y - dh * 0.5, dw, dh);
    }
    ctx.globalAlpha = 1;
  }

  function renderPlane(ctx: CanvasRenderingContext2D, pal: CloudPalette) {
    if (!plane) {
      return;
    }

    if (plane.trail.length > 2) {
      ctx.save();
      ctx.setLineDash([5, 7]);
      ctx.lineCap = "round";
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgbaHex(pal.trail, 0.8);
      ctx.beginPath();
      ctx.moveTo(plane.trail[0].x, plane.trail[0].y);
      for (let i = 1; i < plane.trail.length; i++) {
        ctx.lineTo(plane.trail[i].x, plane.trail[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (plane.x < width + 60) {
      const pitch = Math.atan2(-Math.cos(plane.age * 3.8) * 90 - 14, plane.vx);
      ctx.save();
      ctx.translate(plane.x, plane.y);
      ctx.rotate(pitch);

      ctx.fillStyle = rgbaHex(pal.plane, 0.98);
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.quadraticCurveTo(8, -6.5, -16, -4.5);
      ctx.lineTo(-21, -11);
      ctx.lineTo(-15, -11);
      ctx.lineTo(-10, -4);
      ctx.lineTo(-18, 3);
      ctx.quadraticCurveTo(6, 5.5, 20, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffda54";
      ctx.beginPath();
      ctx.ellipse(2, 1.5, 11, 2.8, -0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = 2;
      const propH = 8 + Math.sin(time * 55) * 4;
      ctx.beginPath();
      ctx.moveTo(21, -propH);
      ctx.lineTo(21, propH);
      ctx.stroke();

      ctx.restore();
    }
  }

  function render() {
    if (width < 40 || height < 40 || !bctx || !fctx) {
      return;
    }
    const pal = PALETTES[theme];

    bctx.save();
    bctx.scale(dpr, dpr);
    bctx.clearRect(0, 0, width, height);

    fctx.save();
    fctx.scale(dpr, dpr);
    fctx.clearRect(0, 0, width, height);

    if (theme !== "light") {
      bctx.fillStyle = rgbaHex(pal.star, theme === "dark" ? 0.85 : 0.52);
      bctx.beginPath();
      for (const s of stars) {
        const tw = 0.5 + 0.5 * Math.sin(time * 1.5 + s.phase);
        const rad = s.r * (0.65 + tw * 0.5);
        bctx.moveTo(s.x + rad, s.y);
        bctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
      }
      bctx.fill();
    }

    const swayOffset = reduce.matches ? 0 : Math.sin(time * 1.35) * 2.5;
    bctx.drawImage(baseCanvas, swayOffset * 0.4, 0, width, height);
    drawPuffs(bctx, liveClouds, 0.74);

    bctx.globalAlpha = 0.96;
    bctx.beginPath();
    for (const p of particles) {
      if (p.isAccent) {
        continue;
      }
      const half = p.len * 0.55;
      const ca = Math.cos(p.rot) * half;
      const sa = Math.sin(p.rot) * half;
      bctx.moveTo(p.x - ca, p.y - sa);
      bctx.lineTo(p.x + ca, p.y + sa);
    }
    bctx.strokeStyle = rgbaHex(pal.seed, 1);
    bctx.lineWidth = 1.5;
    bctx.lineCap = "round";
    bctx.stroke();

    bctx.beginPath();
    for (const p of particles) {
      if (!p.isAccent) {
        continue;
      }
      const rad = p.hang > 0.06 ? 2.6 : 1.75;
      bctx.moveTo(p.x + rad, p.y);
      bctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    }
    bctx.fillStyle = rgbaHex(pal.seedAccent, 0.92);
    bctx.fill();
    bctx.globalAlpha = 1;

    drawPuffs(fctx, frontClouds, 0.5);
    renderPlane(fctx, pal);

    bctx.restore();
    fctx.restore();
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function syncLoop() {
    if (!visible || document.hidden || reduce.matches) {
      stopLoop();
      render();
      return;
    }
    if (!rafId) {
      lastFrame = performance.now();
      const tick = (now: number) => {
        if (!visible || document.hidden || reduce.matches || signal.aborted) {
          rafId = 0;
          return;
        }
        const dt = Math.min((now - lastFrame) / 1000, 0.05);
        lastFrame = now;
        step(dt);
        render();
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    const nextW = Math.round(rect.width);
    const nextH = Math.round(rect.height);
    if (nextW < 40 || nextH < 40) {
      return;
    }
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (nextW === width && nextH === height && nextDpr === dpr) {
      return;
    }
    width = nextW;
    height = nextH;
    dpr = nextDpr;
    for (const canvas of [back, front, baseCanvas]) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    rebuildScene();
    sampleWord(false);
    bakeBaseLayer();
    render();
  }

  function syncTheme() {
    const nextTheme = readSiteCloudTheme();
    if (nextTheme === theme) {
      return;
    }
    theme = nextTheme;
    sprites = buildCloudSprites(PALETTES[theme]);
    bakeBaseLayer();
    render();
  }

  stage.addEventListener(
    "pointermove",
    (e) => {
      if (reduce.matches) {
        return;
      }
      const r = stage.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (pointer.active) {
        pointer.vx = clamp((x - pointer.x) * 0.55 + pointer.vx * 0.45, -45, 45);
        pointer.vy = clamp((y - pointer.y) * 0.55 + pointer.vy * 0.45, -45, 45);
      }
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
    },
    { signal },
  );

  stage.addEventListener(
    "pointerleave",
    () => {
      pointer.active = false;
      pointer.vx *= 0.7;
      pointer.vy *= 0.7;
    },
    { signal },
  );

  stage.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".fh-return")) {
        return;
      }
      const r = stage.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      phraseIndex = (phraseIndex + 1) % phrases.length;
      if (reduce.matches) {
        sampleWord(false);
        render();
        return;
      }
      launchPlane(y);
      sampleWord(true, x, y);
    },
    { signal },
  );

  const backToTopBtn = stage.querySelector<HTMLButtonElement>("[data-back-to-top]");
  backToTopBtn?.addEventListener(
    "click",
    () => {
      if (!reduce.matches) {
        launchPlane(height * 0.46);
      }
    },
    { signal },
  );

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      syncLoop();
    },
    { rootMargin: "120px 0px" },
  );
  intersectionObserver.observe(stage);

  const themeObserver = new MutationObserver(syncTheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  themeObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });

  document.addEventListener("visibilitychange", syncLoop, { signal });
  reduce.addEventListener("change", syncLoop, { signal });

  signal.addEventListener("abort", () => {
    stopLoop();
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    themeObserver.disconnect();
  });

  resize();
  void document.fonts.ready.then(() => {
    if (!signal.aborted) {
      sampleWord(false);
      render();
    }
  });
}
