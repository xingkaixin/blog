export const FOOT_BAR_SCROLL_THRESHOLD = 8;
export const FOOT_BAR_TOP_ZONE = 48;
export const FOOT_BAR_HOLD_MS = 320;

export type FootBarScrollSample = {
  scrollY: number;
  maxScroll: number;
  viewportHeight: number;
  now: number;
  locked: boolean;
};

export type FootBarScrollController = {
  update: (sample: FootBarScrollSample) => boolean;
  flush: (now: number, locked: boolean) => boolean;
  open: (now: number) => boolean;
  isFolded: () => boolean;
  pendingHoldMs: (now: number) => number | null;
};

/**
 * 底部胶囊滚动折叠状态机：
 * - 连续下滚 8px 收起，连续上滚 8px 或距顶 48px 内展开；
 * - 忽略超过一屏的跳变与两端回弹；
 * - 每次切换后锁定 320ms（大于 280ms 动画）防止折返漂移，期间仅保留最新目标并在解锁时生效。
 */
export function createFootBarScrollController(initialY = 0): FootBarScrollController {
  let folded = false;
  let lastY = Math.max(0, initialY);
  let anchorY = lastY;
  let holdUntil = 0;
  let queued: boolean | null = null;

  const commit = (next: boolean, now: number): boolean => {
    queued = null;
    if (next === folded) {
      return false;
    }
    folded = next;
    holdUntil = now + FOOT_BAR_HOLD_MS;
    return true;
  };

  const request = (next: boolean, now: number): boolean => {
    if (now < holdUntil) {
      queued = next === folded ? null : next;
      return false;
    }
    return commit(next, now);
  };

  return {
    update({ scrollY, maxScroll, viewportHeight, now, locked }: FootBarScrollSample): boolean {
      const clampedMax = Math.max(0, maxScroll);
      if (scrollY < 0 || (clampedMax > 0 && scrollY > clampedMax)) {
        return false;
      }

      const step = scrollY - lastY;
      if (viewportHeight > 0 && Math.abs(step) > viewportHeight) {
        lastY = scrollY;
        anchorY = scrollY;
        return false;
      }

      const prevDir = lastY - anchorY;
      if ((step > 0 && prevDir < 0) || (step < 0 && prevDir > 0)) {
        anchorY = lastY;
      }
      lastY = scrollY;

      if (locked || scrollY <= FOOT_BAR_TOP_ZONE) {
        anchorY = scrollY;
        return request(false, now);
      }

      const netDelta = scrollY - anchorY;
      if (netDelta >= FOOT_BAR_SCROLL_THRESHOLD) {
        anchorY = scrollY;
        return request(true, now);
      }
      if (netDelta <= -FOOT_BAR_SCROLL_THRESHOLD) {
        anchorY = scrollY;
        return request(false, now);
      }
      return false;
    },

    flush(now: number, locked: boolean): boolean {
      if (locked && folded) {
        return commit(false, now);
      }
      if (queued === null || now < holdUntil) {
        return false;
      }
      const next = locked ? false : queued;
      return commit(next, now);
    },

    open(now: number): boolean {
      queued = null;
      if (!folded) {
        return false;
      }
      folded = false;
      holdUntil = now + FOOT_BAR_HOLD_MS;
      return true;
    },

    isFolded: () => folded,

    pendingHoldMs(now: number): number | null {
      if (queued === null) {
        return null;
      }
      return Math.max(0, holdUntil - now);
    },
  };
}

let lastActiveTabIndex: number | null = null;

export function attachMobileFootBar(root: HTMLElement): () => void {
  const controller = createFootBarScrollController(window.scrollY);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktopQuery = window.matchMedia("(min-width: 1024px)");
  const capsule = root.querySelector<HTMLElement>("[data-foot-bar-capsule]");
  const pill = root.querySelector<HTMLElement>("[data-foot-bar-pill]");
  const tabs = [...root.querySelectorAll<HTMLAnchorElement>("[data-foot-tab]")];
  const tocBtn = root.querySelector<HTMLButtonElement>("[data-foot-toc]");

  let rafId = 0;
  let flushTimer = 0;
  let destroyed = false;

  const isFocusWithin = () => {
    const active = document.activeElement;
    return active instanceof Node && root.contains(active);
  };

  const syncDom = () => {
    root.dataset.folded = controller.isFolded() ? "true" : "false";
  };

  const scheduleFlush = () => {
    clearTimeout(flushTimer);
    flushTimer = 0;
    const delay = controller.pendingHoldMs(performance.now());
    if (delay === null) {
      return;
    }
    flushTimer = window.setTimeout(() => {
      flushTimer = 0;
      if (destroyed) {
        return;
      }
      if (controller.flush(performance.now(), isFocusWithin())) {
        syncDom();
      }
    }, delay + 4);
  };

  const positionPill = (animate: boolean) => {
    if (!pill || tabs.length === 0) {
      return;
    }
    const activeIndex = tabs.findIndex((tab) => tab.getAttribute("aria-current") === "page");
    if (activeIndex < 0) {
      pill.style.opacity = "0";
      return;
    }
    const widthPct = 100 / tabs.length;
    const targetTransform = `translate3d(${activeIndex * 100}%, 0, 0)`;
    pill.style.width = `calc(${widthPct}% - ${8 / tabs.length}px)`;
    pill.style.opacity = "1";

    const shouldSlide =
      animate &&
      !reducedMotion.matches &&
      lastActiveTabIndex !== null &&
      lastActiveTabIndex !== activeIndex &&
      lastActiveTabIndex < tabs.length;

    if (shouldSlide) {
      const fromTransform = `translate3d(${lastActiveTabIndex! * 100}%, 0, 0)`;
      pill.style.transition = "none";
      pill.style.transform = fromTransform;
      pill.getBoundingClientRect();
      pill.style.transition = "";
      pill.style.transform = targetTransform;
    } else {
      pill.style.transition = "none";
      pill.style.transform = targetTransform;
      pill.getBoundingClientRect();
      pill.style.transition = "";
    }
    lastActiveTabIndex = activeIndex;
  };

  const onScroll = () => {
    if (desktopQuery.matches || rafId !== 0) {
      return;
    }
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      if (destroyed) {
        return;
      }
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const changed = controller.update({
        scrollY: window.scrollY,
        maxScroll,
        viewportHeight: window.innerHeight,
        now: performance.now(),
        locked: isFocusWithin(),
      });
      if (changed) {
        syncDom();
      }
      scheduleFlush();
    });
  };

  const onFocusIn = () => {
    if (controller.open(performance.now())) {
      syncDom();
    }
    clearTimeout(flushTimer);
    flushTimer = 0;
  };

  const onCapsuleClick = (event: MouseEvent) => {
    if (controller.isFolded()) {
      event.preventDefault();
      event.stopPropagation();
      if (controller.open(performance.now())) {
        syncDom();
      }
      scheduleFlush();
      return;
    }

    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>("[data-foot-tab]")
        : null;
    if (target && target.getAttribute("aria-current") === "page") {
      event.preventDefault();
      window.scrollTo({
        top: 0,
        behavior: reducedMotion.matches ? "auto" : "smooth",
      });
    }
  };

  const onTocClick = () => {
    document.dispatchEvent(new CustomEvent("site:open-toc"));
  };

  syncDom();
  positionPill(true);

  window.addEventListener("scroll", onScroll, { passive: true });
  root.addEventListener("focusin", onFocusIn);
  capsule?.addEventListener("click", onCapsuleClick, true);
  tocBtn?.addEventListener("click", onTocClick);

  return () => {
    destroyed = true;
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    clearTimeout(flushTimer);
    flushTimer = 0;
    window.removeEventListener("scroll", onScroll);
    root.removeEventListener("focusin", onFocusIn);
    capsule?.removeEventListener("click", onCapsuleClick, true);
    tocBtn?.removeEventListener("click", onTocClick);
  };
}
