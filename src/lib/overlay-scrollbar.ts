export type ScrollbarSystemMode = "always" | "overlay";

export type OverlayScrollbarHandle = {
  sync: (easeLength?: boolean) => void;
  destroy: () => void;
};

export type OverlayScrollbarOptions = {
  host?: HTMLElement | null;
  maxThumbRatio?: number;
  minThumbLength?: number;
  lane?: boolean;
  insetBlock?: number;
};

const OVERFLOW_EPSILON = 2;
const HIDE_DELAY_MS = 800;
const LENGTH_EASE_RATE = 14;

const NOOP_HANDLE: OverlayScrollbarHandle = {
  sync: () => {},
  destroy: () => {},
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isTouchOnlyDevice(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: none) and (pointer: coarse)").matches
  );
}

/**
 * 计算滑块长度：按可视占比映射，并受 minLength 下限与 maxRatio 上限约束。
 */
export function computeThumbLength(
  clientSize: number,
  scrollSize: number,
  trackSize: number,
  maxRatio = 1,
  minLength = 32,
): number {
  if (trackSize <= 0 || scrollSize <= clientSize + OVERFLOW_EPSILON) {
    return 0;
  }
  const raw = (clientSize / scrollSize) * trackSize;
  const capped = Math.min(trackSize * maxRatio, raw);
  return Math.min(trackSize, Math.max(Math.min(minLength, trackSize), capped));
}

/**
 * 实测浏览器当前渲染的滚动条是否占布局宽度：占宽度按「始终」处理，否则按「滚动时」处理。
 */
export function detectSystemScrollbarMode(doc: Document = document): ScrollbarSystemMode {
  if (!doc.body) {
    return "overlay";
  }
  const probe = doc.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:fixed;top:-9999px;left:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden;pointer-events:none;";
  doc.body.append(probe);
  const classicWidth = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return classicWidth > 0 ? "always" : "overlay";
}

/**
 * 保留原生滚动，隐藏系统滚动条并在容器边缘叠加细淡自绘滑块。
 * 触屏设备与 Windows 高对比度模式自动退回原生滚动条。
 */
export function attachOverlayScrollbar(
  viewport: HTMLElement,
  options: OverlayScrollbarOptions = {},
): OverlayScrollbarHandle {
  if (isTouchOnlyDevice()) {
    return NOOP_HANDLE;
  }

  const host = options.host ?? viewport.parentElement;
  if (!host) {
    return NOOP_HANDLE;
  }

  const maxRatio = options.maxThumbRatio ?? 1;
  const minLength = options.minThumbLength ?? 32;
  const controller = new AbortController();
  const { signal } = controller;

  viewport.setAttribute("data-overlay-scroll", "");

  const zone = document.createElement("div");
  zone.className = options.lane ? "osb-zone osb-zone-lane" : "osb-zone";
  zone.setAttribute("aria-hidden", "true");
  if (options.insetBlock !== undefined) {
    zone.style.setProperty("--osb-inset-block", `${options.insetBlock}px`);
  }

  const track = document.createElement("div");
  track.className = "osb-track";
  const thumb = document.createElement("div");
  thumb.className = "osb-thumb";
  zone.append(track, thumb);
  host.append(zone);

  let mode: ScrollbarSystemMode = detectSystemScrollbarMode();
  let hovering = false;
  let dragging = false;
  let dragStartY = 0;
  let dragStartScroll = 0;
  let hideTimer = 0;
  let currentLen = 0;
  let targetLen = 0;
  let lengthRaf = 0;
  let lastFrameTime = 0;
  let scrollRaf = 0;

  const scheduleHide = () => {
    clearTimeout(hideTimer);
    if (mode === "always" || hovering || dragging) {
      zone.removeAttribute("data-idle");
      return;
    }
    hideTimer = window.setTimeout(() => {
      if (!hovering && !dragging && mode === "overlay") {
        zone.setAttribute("data-idle", "");
      }
    }, HIDE_DELAY_MS);
  };

  const wake = () => {
    zone.removeAttribute("data-idle");
    scheduleHide();
  };

  const syncSystemMode = () => {
    mode = detectSystemScrollbarMode();
    zone.dataset.sbMode = mode;
    if (mode === "always") {
      clearTimeout(hideTimer);
      zone.removeAttribute("data-idle");
    } else if (!hovering && !dragging) {
      zone.setAttribute("data-idle", "");
    }
  };

  const applyThumbPosition = (trackHeight: number, maxScroll: number) => {
    const travel = Math.max(0, trackHeight - currentLen);
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, viewport.scrollTop / maxScroll)) : 0;
    thumb.style.height = `${currentLen.toFixed(1)}px`;
    thumb.style.transform = `translate3d(0, ${(ratio * travel).toFixed(1)}px, 0)`;
  };

  const sync = (easeLength = false) => {
    const ch = viewport.clientHeight;
    const sh = viewport.scrollHeight;
    const maxScroll = sh - ch;
    const trackHeight = track.clientHeight || Math.max(0, ch - (options.insetBlock ?? 2) * 2 - 6);
    const nextLen = computeThumbLength(ch, sh, trackHeight, maxRatio, minLength);

    if (nextLen <= 0) {
      zone.setAttribute("data-empty", "");
      cancelAnimationFrame(lengthRaf);
      lengthRaf = 0;
      currentLen = 0;
      targetLen = 0;
      return;
    }

    zone.removeAttribute("data-empty");
    targetLen = nextLen;

    if (!easeLength || currentLen === 0 || prefersReducedMotion()) {
      cancelAnimationFrame(lengthRaf);
      lengthRaf = 0;
      currentLen = targetLen;
      applyThumbPosition(trackHeight, maxScroll);
      return;
    }

    if (!lengthRaf) {
      lastFrameTime = 0;
      const step = (now: number) => {
        lengthRaf = 0;
        const dt = lastFrameTime ? Math.min(0.05, (now - lastFrameTime) / 1000) : 1 / 60;
        lastFrameTime = now;
        const diff = targetLen - currentLen;
        const liveTrack = track.clientHeight || trackHeight;
        const liveMax = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        if (Math.abs(diff) < 0.35) {
          currentLen = targetLen;
          applyThumbPosition(liveTrack, liveMax);
          return;
        }
        currentLen += diff * (1 - Math.exp(-LENGTH_EASE_RATE * dt));
        applyThumbPosition(liveTrack, liveMax);
        lengthRaf = requestAnimationFrame(step);
      };
      lengthRaf = requestAnimationFrame(step);
    }
  };

  viewport.addEventListener(
    "scroll",
    () => {
      wake();
      if (!scrollRaf) {
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          sync(false);
        });
      }
    },
    { passive: true, signal },
  );

  zone.addEventListener(
    "pointerenter",
    () => {
      hovering = true;
      wake();
    },
    { signal },
  );
  zone.addEventListener(
    "pointerleave",
    () => {
      hovering = false;
      scheduleHide();
    },
    { signal },
  );

  thumb.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
      dragStartY = event.clientY;
      dragStartScroll = viewport.scrollTop;
      zone.setAttribute("data-dragging", "");
      if (typeof thumb.setPointerCapture === "function") {
        try {
          thumb.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic events in tests may not bind an active pointer
        }
      }
      wake();
    },
    { signal },
  );

  thumb.addEventListener(
    "pointermove",
    (event) => {
      if (!dragging) {
        return;
      }
      const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      const trackHeight = track.clientHeight || Math.max(1, viewport.clientHeight - 10);
      const travel = Math.max(1, trackHeight - currentLen);
      viewport.scrollTop = dragStartScroll + ((event.clientY - dragStartY) / travel) * maxScroll;
    },
    { signal },
  );

  const endDrag = (event: PointerEvent) => {
    if (!dragging) {
      return;
    }
    dragging = false;
    zone.removeAttribute("data-dragging");
    if (
      typeof thumb.hasPointerCapture === "function" &&
      typeof thumb.releasePointerCapture === "function" &&
      thumb.hasPointerCapture(event.pointerId)
    ) {
      try {
        thumb.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore already-released capture
      }
    }
    scheduleHide();
  };

  thumb.addEventListener("pointerup", endDrag, { signal });
  thumb.addEventListener("pointercancel", endDrag, { signal });
  thumb.addEventListener("lostpointercapture", endDrag, { signal });

  track.addEventListener(
    "click",
    (event) => {
      if (event.target === thumb) {
        return;
      }
      const rect = track.getBoundingClientRect();
      const clickY = event.clientY - rect.top;
      const thumbRect = thumb.getBoundingClientRect();
      const thumbMid = thumbRect.top - rect.top + thumbRect.height / 2;
      const direction = clickY > thumbMid ? 1 : -1;
      const behavior: ScrollBehavior = prefersReducedMotion() ? "instant" : "smooth";
      if (typeof viewport.scrollBy === "function") {
        viewport.scrollBy({ top: direction * viewport.clientHeight * 0.9, behavior });
      } else {
        viewport.scrollTop += direction * viewport.clientHeight * 0.9;
      }
    },
    { signal },
  );

  const onWindowChange = () => {
    syncSystemMode();
    sync(false);
  };
  window.addEventListener("resize", onWindowChange, { passive: true, signal });
  window.addEventListener("focus", onWindowChange, { passive: true, signal });

  const resizeObserver =
    typeof ResizeObserver === "function" ? new ResizeObserver(() => sync(true)) : null;
  resizeObserver?.observe(viewport);
  for (const child of viewport.children) {
    if (child instanceof HTMLElement) {
      resizeObserver?.observe(child);
    }
  }

  syncSystemMode();
  sync(false);

  return {
    sync,
    destroy() {
      controller.abort();
      resizeObserver?.disconnect();
      clearTimeout(hideTimer);
      cancelAnimationFrame(lengthRaf);
      cancelAnimationFrame(scrollRaf);
      viewport.removeAttribute("data-overlay-scroll");
      zone.remove();
    },
  };
}

/**
 * 文章长代码块 / 宽表格的吸底横向滚动条：
 * 仅在发生横向溢出时显现；当区块底边仍在视口下方时通过 position: sticky 吸附在视口底部，
 * 并切换为不透明浅灰 + 表面色 2px 描边避免透字。
 */
export function attachStickyHorizontalBar(
  scrollTarget: HTMLElement,
  shell: HTMLElement,
): OverlayScrollbarHandle {
  if (isTouchOnlyDevice()) {
    return NOOP_HANDLE;
  }

  const controller = new AbortController();
  const { signal } = controller;

  scrollTarget.setAttribute("data-overlay-scroll-x", "");

  const zone = document.createElement("div");
  zone.className = "osb-sticky-zone";
  zone.setAttribute("aria-hidden", "true");
  const track = document.createElement("div");
  track.className = "osb-sticky-track";
  const thumb = document.createElement("div");
  thumb.className = "osb-sticky-thumb";
  track.append(thumb);
  zone.append(track);
  shell.append(zone);

  let mode: ScrollbarSystemMode = detectSystemScrollbarMode();
  let hovering = false;
  let dragging = false;
  let dragStartX = 0;
  let dragStartScroll = 0;
  let hideTimer = 0;
  let currentThumbW = 0;
  let rafId = 0;

  const scheduleHide = () => {
    clearTimeout(hideTimer);
    if (mode === "always" || hovering || dragging) {
      zone.removeAttribute("data-idle");
      return;
    }
    hideTimer = window.setTimeout(() => {
      if (!hovering && !dragging && mode === "overlay") {
        zone.setAttribute("data-idle", "");
      }
    }, HIDE_DELAY_MS);
  };

  const wake = () => {
    zone.removeAttribute("data-idle");
    scheduleHide();
  };

  const syncSystemMode = () => {
    mode = detectSystemScrollbarMode();
    zone.dataset.sbMode = mode;
    if (mode === "always") {
      clearTimeout(hideTimer);
      zone.removeAttribute("data-idle");
    } else if (!hovering && !dragging) {
      zone.setAttribute("data-idle", "");
    }
  };

  const sync = () => {
    const cw = scrollTarget.clientWidth;
    const sw = scrollTarget.scrollWidth;
    const trackW = track.clientWidth || Math.max(0, cw - 16);
    const nextW = computeThumbLength(cw, sw, trackW, 0.72, 36);

    if (nextW <= 0) {
      zone.setAttribute("data-empty", "");
      zone.removeAttribute("data-stuck");
      return;
    }

    zone.removeAttribute("data-empty");
    currentThumbW = nextW;
    const maxScroll = Math.max(1, sw - cw);
    const travel = Math.max(0, trackW - currentThumbW);
    const x = Math.min(1, Math.max(0, scrollTarget.scrollLeft / maxScroll)) * travel;
    thumb.style.width = `${currentThumbW.toFixed(1)}px`;
    thumb.style.transform = `translate3d(${x.toFixed(1)}px, -50%, 0)`;

    const shellRect = shell.getBoundingClientRect();
    const viewBottom = window.innerHeight - 6;
    const stuck = shellRect.bottom > viewBottom + 4 && shellRect.top < viewBottom - 56;
    zone.toggleAttribute("data-stuck", stuck);
  };

  const scheduleSync = () => {
    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        sync();
      });
    }
  };

  scrollTarget.addEventListener(
    "scroll",
    () => {
      wake();
      scheduleSync();
    },
    { passive: true, signal },
  );
  window.addEventListener("scroll", scheduleSync, { passive: true, signal });
  window.addEventListener(
    "resize",
    () => {
      syncSystemMode();
      scheduleSync();
    },
    { passive: true, signal },
  );
  window.addEventListener(
    "focus",
    () => {
      syncSystemMode();
      scheduleSync();
    },
    { passive: true, signal },
  );

  zone.addEventListener(
    "pointerenter",
    () => {
      hovering = true;
      wake();
    },
    { signal },
  );
  zone.addEventListener(
    "pointerleave",
    () => {
      hovering = false;
      scheduleHide();
    },
    { signal },
  );

  thumb.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
      dragStartX = event.clientX;
      dragStartScroll = scrollTarget.scrollLeft;
      zone.setAttribute("data-dragging", "");
      if (typeof thumb.setPointerCapture === "function") {
        try {
          thumb.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic events without active pointer
        }
      }
      wake();
    },
    { signal },
  );

  thumb.addEventListener(
    "pointermove",
    (event) => {
      if (!dragging) {
        return;
      }
      const maxScroll = Math.max(0, scrollTarget.scrollWidth - scrollTarget.clientWidth);
      const trackW = track.clientWidth || Math.max(1, scrollTarget.clientWidth - 16);
      const travel = Math.max(1, trackW - currentThumbW);
      scrollTarget.scrollLeft =
        dragStartScroll + ((event.clientX - dragStartX) / travel) * maxScroll;
    },
    { signal },
  );

  const endDrag = (event: PointerEvent) => {
    if (!dragging) {
      return;
    }
    dragging = false;
    zone.removeAttribute("data-dragging");
    if (
      typeof thumb.hasPointerCapture === "function" &&
      typeof thumb.releasePointerCapture === "function" &&
      thumb.hasPointerCapture(event.pointerId)
    ) {
      try {
        thumb.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore already-released capture
      }
    }
    scheduleHide();
  };

  thumb.addEventListener("pointerup", endDrag, { signal });
  thumb.addEventListener("pointercancel", endDrag, { signal });
  thumb.addEventListener("lostpointercapture", endDrag, { signal });

  track.addEventListener(
    "click",
    (event) => {
      if (event.target === thumb) {
        return;
      }
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const behavior: ScrollBehavior = prefersReducedMotion() ? "instant" : "smooth";
      if (typeof scrollTarget.scrollTo === "function") {
        scrollTarget.scrollTo({
          left: ratio * (scrollTarget.scrollWidth - scrollTarget.clientWidth),
          behavior,
        });
      } else {
        scrollTarget.scrollLeft = ratio * (scrollTarget.scrollWidth - scrollTarget.clientWidth);
      }
    },
    { signal },
  );

  const resizeObserver =
    typeof ResizeObserver === "function" ? new ResizeObserver(scheduleSync) : null;
  resizeObserver?.observe(scrollTarget);
  resizeObserver?.observe(shell);

  syncSystemMode();
  sync();

  return {
    sync,
    destroy() {
      controller.abort();
      resizeObserver?.disconnect();
      clearTimeout(hideTimer);
      cancelAnimationFrame(rafId);
      scrollTarget.removeAttribute("data-overlay-scroll-x");
      zone.remove();
    },
  };
}
