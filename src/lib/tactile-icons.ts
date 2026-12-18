const SVG_NS = "http://www.w3.org/2000/svg";

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function hasFinePointer(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function bindKeyActivate(el: HTMLElement, onActivate: () => void, signal: AbortSignal): void {
  el.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onActivate();
      }
    },
    { signal },
  );
}

function triggerTelegramSparks(host: HTMLElement): void {
  if (prefersReducedMotion()) {
    return;
  }
  const rays = host.querySelectorAll<SVGLineElement>(".ts-tg-ray");
  rays.forEach((ray, idx) => {
    const deg = Number(ray.dataset.angle ?? 0);
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rIn = 8;
    const rPeak = 18;
    const rOut = 21;
    const x1 = cos * rIn;
    const y1 = sin * rIn;
    const x2 = cos * rOut;
    const y2 = sin * rOut;
    ray.setAttribute("x1", x1.toFixed(2));
    ray.setAttribute("y1", y1.toFixed(2));
    ray.setAttribute("x2", x2.toFixed(2));
    ray.setAttribute("y2", y2.toFixed(2));
    const totalLen = Math.hypot(x2 - x1, y2 - y1);
    const dashLen = rPeak - rIn;
    ray.style.strokeDasharray = `${dashLen.toFixed(1)} ${(totalLen + dashLen).toFixed(1)}`;
    if (typeof ray.animate === "function") {
      ray.animate(
        [
          { strokeDashoffset: dashLen, opacity: 0, offset: 0 },
          { strokeDashoffset: dashLen * 0.1, opacity: 1, offset: 0.22 },
          { strokeDashoffset: -totalLen * 0.2, opacity: 1, offset: 0.58 },
          { strokeDashoffset: -(totalLen + 1.5), opacity: 0, offset: 1 },
        ],
        {
          duration: 360,
          delay: 20 + idx * 12,
          easing: "cubic-bezier(0.22, 0.85, 0.36, 1)",
        },
      );
    }
  });
}

function triggerCameraFlash(host: HTMLElement): void {
  if (prefersReducedMotion()) {
    return;
  }
  host.classList.remove("ts-cam-flashing");
  host.getBoundingClientRect();
  host.classList.add("ts-cam-flashing");
}

function wireStickerGroup(container: HTMLElement, signal: AbortSignal): void {
  const items = [...container.querySelectorAll<HTMLElement>(".ts-item")];
  if (items.length === 0) {
    return;
  }

  let tipTimer = 0;
  let warmTimer = 0;
  let isWarm = false;

  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(tipTimer);
      clearTimeout(warmTimer);
    },
    { once: true },
  );

  const showTip = (item: HTMLElement) => {
    clearTimeout(tipTimer);
    clearTimeout(warmTimer);
    if (isWarm) {
      items.forEach((other) => other.classList.toggle("show-tooltip", other === item));
      return;
    }
    tipTimer = window.setTimeout(() => {
      items.forEach((other) => other.classList.toggle("show-tooltip", other === item));
      isWarm = true;
    }, 340);
  };

  const hideTip = (item: HTMLElement) => {
    clearTimeout(tipTimer);
    item.classList.remove("show-tooltip");
    clearTimeout(warmTimer);
    warmTimer = window.setTimeout(() => {
      isWarm = false;
    }, 360);
  };

  for (const item of items) {
    const onActivateFx = () => {
      if (item.hasAttribute("data-spark-trigger")) {
        triggerTelegramSparks(item);
      }
      if (item.hasAttribute("data-camera-trigger")) {
        triggerCameraFlash(item);
      }
    };

    item.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType === "touch" && !hasFinePointer()) {
          return;
        }
        item.classList.add("is-hovered");
        showTip(item);
        onActivateFx();
      },
      { signal },
    );

    item.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType === "touch" && !hasFinePointer()) {
          return;
        }
        item.classList.remove("is-hovered");
        hideTip(item);
      },
      { signal },
    );

    item.addEventListener(
      "focus",
      () => {
        if (item.matches(":focus-visible")) {
          showTip(item);
          onActivateFx();
        }
      },
      { signal },
    );

    item.addEventListener(
      "blur",
      () => {
        item.classList.remove("is-hovered");
        hideTip(item);
      },
      { signal },
    );

    item.addEventListener(
      "click",
      () => {
        onActivateFx();
      },
      { signal },
    );
  }
}

function wireDialIllustration(host: HTMLElement, signal: AbortSignal): void {
  const tickGroup = host.querySelector<SVGGElement>("[data-ti-dial-ticks]");
  if (!tickGroup) {
    return;
  }
  if (tickGroup.childElementCount === 0) {
    for (let i = 0; i < 36; i++) {
      const deg = i * 10;
      const isMajor = i % 3 === 0;
      const isGold = i === 0;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", "54");
      line.setAttribute("y1", isMajor ? "24.5" : "25.4");
      line.setAttribute("x2", "54");
      line.setAttribute("y2", isMajor ? "28.8" : "27.8");
      line.setAttribute("stroke", isGold ? "#ffda54" : isMajor ? "#e2ecf4" : "#7e95ab");
      line.setAttribute("stroke-width", isGold ? "1.9" : isMajor ? "1.3" : "0.85");
      line.setAttribute("stroke-linecap", "round");
      line.setAttribute("transform", `rotate(${deg} 54 51)`);
      tickGroup.appendChild(line);
    }
  }

  let angle = 0;
  let rafId = 0;
  let resetTimer = 0;

  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(rafId);
      clearTimeout(resetTimer);
    },
    { once: true },
  );

  const animateTo = (
    target: number,
    ms: number,
    easing: (t: number) => number,
    onDone?: () => void,
  ) => {
    cancelAnimationFrame(rafId);
    const start = angle;
    const t0 = performance.now();
    const step = (now: number) => {
      if (signal.aborted) {
        return;
      }
      const u = Math.min(1, (now - t0) / ms);
      angle = start + (target - start) * easing(u);
      tickGroup.style.transform = `rotate(${angle.toFixed(2)}deg)`;
      if (u < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
        onDone?.();
      }
    };
    rafId = requestAnimationFrame(step);
  };

  const reset = () => {
    clearTimeout(resetTimer);
    host.classList.remove("is-dial-active");
    animateTo(0, 280, easeOutCubic);
  };

  const play = (autoReset: boolean) => {
    if (prefersReducedMotion()) {
      return;
    }
    clearTimeout(resetTimer);
    host.classList.add("is-dial-active");
    animateTo(130, 340, easeInOutCubic, () => {
      animateTo(90, 240, easeOutCubic, () => {
        host.classList.remove("is-dial-active");
        if (autoReset) {
          resetTimer = window.setTimeout(reset, 700);
        }
      });
    });
  };

  host.addEventListener("mouseenter", () => play(false), { signal });
  host.addEventListener("mouseleave", reset, { signal });
  host.addEventListener(
    "focusin",
    () => {
      if (host.matches(":focus-visible")) {
        play(true);
      }
    },
    { signal },
  );
}

function wireGravityIllustration(host: HTMLElement, signal: AbortSignal): void {
  const stage = host.querySelector<HTMLElement>("[data-ti-grav-stage]");
  const coin = host.querySelector<HTMLElement>("[data-ti-coin-3d]");
  const shadow = host.querySelector<HTMLElement>("[data-ti-coin-shadow]");
  if (!stage || !coin || !shadow) {
    return;
  }

  let angle = 0;
  let hovering = false;
  let settlingTarget: number | null = null;
  let rafId = 0;
  let lastTime = 0;

  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  const applyCoin = (deg: number) => {
    coin.style.transform = `rotateY(${deg}deg)`;
    const c = Math.abs(Math.cos((deg * Math.PI) / 180));
    shadow.style.transform = `scaleX(${(0.38 + 0.62 * c).toFixed(3)})`;
  };

  const tick = (now: number) => {
    if (signal.aborted) {
      return;
    }
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
    lastTime = now;

    if (hovering) {
      angle += 260 * dt;
      applyCoin(angle);
      rafId = requestAnimationFrame(tick);
      return;
    }

    if (settlingTarget !== null) {
      const rem = settlingTarget - angle;
      if (rem <= 0.8) {
        angle = 0;
        settlingTarget = null;
        applyCoin(0);
        rafId = 0;
        lastTime = 0;
        return;
      }
      angle += Math.max(rem * 9, 120) * dt;
      applyCoin(angle);
      rafId = requestAnimationFrame(tick);
    }
  };

  const enter = () => {
    if (prefersReducedMotion()) {
      return;
    }
    stage.classList.add("ti-grav-flipped");
    hovering = true;
    settlingTarget = null;
    if (!rafId) {
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  const leave = () => {
    stage.classList.remove("ti-grav-flipped");
    hovering = false;
    const mod = ((angle % 360) + 360) % 360;
    if (mod > 1) {
      settlingTarget = angle + (360 - mod);
      if (!rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    }
  };

  host.addEventListener("mouseenter", enter, { signal });
  host.addEventListener("mouseleave", leave, { signal });
  host.addEventListener(
    "focusin",
    () => {
      if (host.matches(":focus-visible")) {
        enter();
      }
    },
    { signal },
  );
  host.addEventListener("focusout", leave, { signal });
}

function wireShellIllustration(host: HTMLElement, signal: AbortSignal): void {
  const svg = host.querySelector<SVGSVGElement>("[data-ti-shell-svg]");
  if (!svg) {
    return;
  }

  let timer = 0;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });

  const play = () => {
    if (prefersReducedMotion()) {
      return;
    }
    clearTimeout(timer);
    svg.classList.remove("ti-shell-playing");
    void svg.getBoundingClientRect();
    svg.classList.add("ti-shell-playing");
    timer = window.setTimeout(() => svg.classList.remove("ti-shell-playing"), 1450);
  };

  host.addEventListener("mouseenter", play, { signal });
  host.addEventListener(
    "focusin",
    () => {
      if (host.matches(":focus-visible")) {
        play();
      }
    },
    { signal },
  );
}

function wireBookIllustration(host: HTMLElement, signal: AbortSignal): void {
  const stage = host.querySelector<HTMLElement>("[data-ti-book-stage]");
  if (!stage) {
    return;
  }

  let timer = 0;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });

  const open = () => {
    clearTimeout(timer);
    stage.classList.add("is-open");
  };
  const close = () => {
    clearTimeout(timer);
    stage.classList.remove("is-open");
  };

  host.addEventListener("mouseenter", open, { signal });
  host.addEventListener("mouseleave", close, { signal });
  host.addEventListener("focusin", open, { signal });
  host.addEventListener("focusout", close, { signal });
  host.addEventListener(
    "click",
    () => {
      if (!host.matches("a")) {
        open();
        timer = window.setTimeout(close, 1200);
      }
    },
    { signal },
  );
}

export function playStampPassport(host: HTMLElement, autoClose = false): void {
  host.dispatchEvent(new CustomEvent("tactile:play-passport", { detail: { autoClose } }));
}

function wirePassportIllustration(host: HTMLElement, signal: AbortSignal): void {
  const stage = host.querySelector<HTMLElement>("[data-ti-passport-stage]");
  if (!stage) {
    return;
  }

  let timers: number[] = [];
  let isOpen = false;

  const clearAll = () => {
    for (const id of timers) {
      clearTimeout(id);
    }
    timers = [];
  };

  const later = (fn: () => void, ms: number) => {
    timers.push(window.setTimeout(fn, ms));
  };

  const resetStamp = () => {
    stage.classList.remove("stamp-hover", "stamp-press", "stamp-lift");
  };

  const close = () => {
    clearAll();
    resetStamp();
    stage.classList.remove("is-open");
    isOpen = false;
    later(() => {
      if (!isOpen) {
        stage.classList.remove("is-stamped");
      }
    }, 340);
  };

  const play = (autoClose: boolean) => {
    if (prefersReducedMotion()) {
      stage.classList.add("is-open", "is-stamped");
      return;
    }
    clearAll();
    resetStamp();
    stage.classList.remove("is-stamped");
    stage.classList.add("is-open");
    isOpen = true;
    later(() => stage.classList.add("stamp-hover"), 240);
    later(() => {
      stage.classList.remove("stamp-hover");
      stage.classList.add("stamp-press");
    }, 450);
    later(() => stage.classList.add("is-stamped"), 550);
    later(() => {
      stage.classList.remove("stamp-press");
      stage.classList.add("stamp-lift");
    }, 660);
    later(resetStamp, 910);
    if (autoClose) {
      later(close, 1850);
    }
  };

  signal.addEventListener("abort", clearAll, { once: true });

  host.addEventListener("mouseenter", () => play(false), { signal });
  host.addEventListener("mouseleave", close, { signal });
  host.addEventListener("click", () => play(true), { signal });
  bindKeyActivate(host, () => play(true), signal);
  host.addEventListener(
    "tactile:play-passport",
    (event) => {
      const detail = (event as CustomEvent<{ autoClose?: boolean }>).detail;
      play(Boolean(detail?.autoClose));
    },
    { signal },
  );
}

function wireSignatureIllustration(host: HTMLElement, signal: AbortSignal): void {
  const path = host.querySelector<SVGPathElement>("[data-ti-sig-path]");
  const pen = host.querySelector<SVGGElement>("[data-ti-sig-pen]");
  if (!path || !pen || typeof path.getTotalLength !== "function") {
    return;
  }

  const totalLen = path.getTotalLength();
  const startPt = path.getPointAtLength(0);
  const endPt = path.getPointAtLength(totalLen);
  path.style.strokeDasharray = `${totalLen}`;
  path.style.strokeDashoffset = "0";

  let rafId = 0;
  let playedOnView = false;

  signal.addEventListener("abort", () => cancelAnimationFrame(rafId), { once: true });

  const placePen = (x: number, y: number, rotDeg: number) => {
    pen.setAttribute(
      "transform",
      `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotDeg.toFixed(1)})`,
    );
  };
  placePen(endPt.x, endPt.y, 33);

  const play = () => {
    if (prefersReducedMotion()) {
      return;
    }
    cancelAnimationFrame(rafId);
    const moveMs = 110;
    const writeMs = 760;
    const t0 = performance.now();
    path.style.strokeDashoffset = `${totalLen}`;

    const step = (now: number) => {
      if (signal.aborted) {
        return;
      }
      const elapsed = now - t0;
      if (elapsed < moveMs) {
        const u = easeInOutSine(elapsed / moveMs);
        const x = endPt.x + (startPt.x - endPt.x) * u;
        const y = endPt.y + (startPt.y - endPt.y) * u - Math.sin(u * Math.PI) * 7;
        placePen(x, y, 33 + Math.sin(u * Math.PI) * 6);
        rafId = requestAnimationFrame(step);
        return;
      }
      const raw = Math.min(1, (elapsed - moveMs) / writeMs);
      const p = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      const pt = path.getPointAtLength(totalLen * p);
      path.style.strokeDashoffset = (totalLen * (1 - p)).toFixed(2);
      placePen(pt.x, pt.y, 33 + Math.sin(raw * Math.PI * 5) * 3.2);
      if (raw < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        path.style.strokeDashoffset = "0";
        placePen(endPt.x, endPt.y, 33);
        rafId = 0;
      }
    };
    rafId = requestAnimationFrame(step);
  };

  host.addEventListener("mouseenter", play, { signal });
  host.addEventListener("click", play, { signal });
  bindKeyActivate(host, play, signal);

  if (typeof IntersectionObserver === "function") {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !playedOnView) {
          playedOnView = true;
          play();
          observer.disconnect();
        }
      },
      { threshold: 0.45 },
    );
    observer.observe(host);
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  }
}

export function triggerEmptyMapDrop(svg: SVGSVGElement | null): void {
  if (!svg || prefersReducedMotion()) {
    return;
  }
  svg.classList.remove("ti-pin-dropping");
  void svg.getBoundingClientRect();
  svg.classList.add("ti-pin-dropping");
}

function wireEmptyMapIllustration(host: HTMLElement, signal: AbortSignal): void {
  const svg = host.querySelector<SVGSVGElement>("[data-ti-map-svg]");
  if (!svg) {
    return;
  }

  let timer = 0;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });

  const play = () => {
    clearTimeout(timer);
    triggerEmptyMapDrop(svg);
    timer = window.setTimeout(() => svg.classList.remove("ti-pin-dropping"), 920);
  };

  host.addEventListener("mouseenter", play, { signal });
  host.addEventListener("click", play, { signal });
  bindKeyActivate(host, play, signal);
}

export function mountTactileIcons(root: ParentNode = document): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  for (const group of root.querySelectorAll<HTMLElement>("[data-sticker-group]")) {
    wireStickerGroup(group, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="dial"]')) {
    wireDialIllustration(host, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="gravity"]')) {
    wireGravityIllustration(host, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="shell"]')) {
    wireShellIllustration(host, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="apibook"]')) {
    wireBookIllustration(host, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="passport"]')) {
    wirePassportIllustration(host, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="signature"]')) {
    wireSignatureIllustration(host, signal);
  }
  for (const host of root.querySelectorAll<HTMLElement>('[data-tactile-illo="emptymap"]')) {
    wireEmptyMapIllustration(host, signal);
  }

  return () => controller.abort();
}
