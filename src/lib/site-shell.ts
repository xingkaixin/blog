import { installAnalytics } from "@/lib/analytics";
import { observeArticleEngagement } from "@/lib/article-engagement";
import {
  ARTICLE_FOOTER_REVEAL_THRESHOLD,
  shouldTriggerArticleFooterReveal,
} from "@/lib/article-footer-trigger";
import { dayPartAt, nextDayPartDelayMs } from "@/lib/day-part";
import type { FooterScene } from "@/lib/footer-scene";
import type { HeroWinterSnowHandle } from "@/lib/hero-winter-snow";
import { refreshHolidayLogo, refreshSiteBrandDayPart } from "@/lib/holiday-logo-browser";
import { holidayDateAt } from "@/lib/holiday-logo-lookup";
import { LOCALE_COOKIE } from "@/lib/i18n";
import type { PondHandle } from "@/lib/koi-pond/pond";
import { popNumber } from "@/lib/number-transition";
import { installOverflowTooltip } from "@/lib/overflow-tooltip";
import { attachOverlayScrollbar, type OverlayScrollbarHandle } from "@/lib/overlay-scrollbar";
import { installPostTransitions } from "@/lib/post-transition";
import { mountScrollFades } from "@/lib/scroll-fade";
import { openSearch } from "@/lib/search-launcher";
import { seasonAt } from "@/lib/season";
import { acquireShellRecede, releaseShellRecede } from "@/lib/shell-recede";
import {
  SOUND_CHANGED_EVENT,
  SOUND_TOGGLE_EVENT,
  THEME_CHANGED_EVENT,
  THEME_TOGGLE_EVENT,
} from "@/lib/site-events";
import { installSiteShortcuts } from "@/lib/site-shortcuts";
import { skipToContent } from "@/lib/skip-to-content";
import { attachSmartHeader, type SmartHeaderController } from "@/lib/smart-header";
import { playSound, SOUND_STORAGE_KEY, syncSoundPreference, toggleSound } from "@/lib/sound-engine";
import {
  collectStamp,
  OPEN_STAMPS_EVENT,
  readStamps,
  STAMP_COLLECTED_EVENT,
  stamps,
  type StampId,
} from "@/lib/stamps";
import { mountTactileIcons, playStampPassport } from "@/lib/tactile-icons";

const STAMP_TOAST_MS = 3600;
const SCREENSAVER_IDLE_MS = 2 * 60 * 1000;

class MobileHeaderMenu extends HTMLElement {
  private controller: AbortController | null = null;

  connectedCallback() {
    this.controller?.abort();
    this.controller = new AbortController();
    const { signal } = this.controller;

    const trigger = this.querySelector<HTMLButtonElement>("[data-mobile-menu-trigger]");
    const panel = this.querySelector<HTMLDialogElement>("[data-mobile-menu-panel]");
    const firstItem = this.querySelector<HTMLElement>("[data-mobile-menu-first]");
    if (!trigger || !panel) {
      return;
    }

    const openLabel = this.dataset.openLabel ?? "打开导航";
    const closeLabel = this.dataset.closeLabel ?? "关闭导航";
    let restoreFocusOnClose = true;
    let silentClose = false;

    const openDrawer = () => {
      if (panel.open) {
        return;
      }
      restoreFocusOnClose = true;
      silentClose = false;
      trigger.setAttribute("aria-expanded", "true");
      trigger.setAttribute("aria-label", closeLabel);
      playSound("menu-open");
      panel.showModal();
      firstItem?.focus({ preventScroll: true });
    };

    const closeDrawer = (restoreFocus = true, silent = false) => {
      if (!panel.open) {
        return;
      }
      restoreFocusOnClose = restoreFocus;
      silentClose = silent;
      panel.close();
    };

    trigger.addEventListener(
      "click",
      () => {
        if (panel.open) {
          closeDrawer();
        } else {
          openDrawer();
        }
      },
      { signal },
    );

    panel.addEventListener(
      "close",
      () => {
        const shouldRestore = restoreFocusOnClose;
        const isSilent = silentClose;
        restoreFocusOnClose = true;
        silentClose = false;
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("aria-label", openLabel);
        if (!isSilent) {
          playSound("menu-close");
        }
        if (shouldRestore) {
          trigger.focus({ preventScroll: true });
        }
      },
      { signal },
    );

    panel.addEventListener(
      "click",
      (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) {
          return;
        }
        if (target === panel || target.closest("[data-mobile-menu-close]")) {
          closeDrawer(true);
          return;
        }
        if (target.closest("[data-mobile-menu-stamps]")) {
          closeDrawer(false, true);
          window.dispatchEvent(new Event(OPEN_STAMPS_EVENT));
          return;
        }
        if (target.closest("[data-mobile-menu-sound]")) {
          return;
        }
        if (target.closest("a")) {
          closeDrawer(false, true);
        }
      },
      { signal },
    );

    document.addEventListener("astro:before-swap", () => closeDrawer(false, true), { signal });
    matchMedia("(min-width: 64rem)").addEventListener(
      "change",
      (event) => {
        if (event.matches) {
          closeDrawer(false, true);
        }
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = null;
  }
}

class StampBook extends HTMLElement {
  private controller: AbortController | null = null;
  private stopReading: (() => void) | undefined;
  private scrollBar: OverlayScrollbarHandle | null = null;
  private timer = 0;

  connectedCallback() {
    const dialog = this.querySelector<HTMLDialogElement>("[data-stamp-dialog]");
    const scrollHost = this.querySelector<HTMLElement>("[data-stamp-scroll-host]");
    const scrollEl = this.querySelector<HTMLElement>("[data-stamp-scroll]");
    const toast = this.querySelector<HTMLElement>("[data-stamp-toast]");
    const toastSeal = this.querySelector<HTMLElement>("[data-stamp-toast-seal]");
    const toastName = this.querySelector<HTMLElement>("[data-stamp-toast-name]");
    if (!dialog || !toast || !toastSeal || !toastName) {
      return;
    }

    this.scrollBar?.destroy();
    this.scrollBar = scrollEl
      ? attachOverlayScrollbar(scrollEl, {
          host: scrollHost ?? scrollEl.parentElement,
          maxThumbRatio: 0.4,
          insetBlock: 10,
        })
      : null;

    this.controller = new AbortController();
    const { signal } = this.controller;

    let lastRenderedCount: number | null = null;
    const render = (animateIncrease = false) => {
      const collected = readStamps();
      for (const item of this.querySelectorAll<HTMLElement>("[data-stamp]")) {
        const date = collected[item.dataset.stamp as StampId];
        const hint = item.querySelector<HTMLElement>("[data-stamp-hint]");
        item.toggleAttribute("data-collected", Boolean(date));
        if (hint) {
          hint.textContent = date ?? hint.dataset.stampHint ?? "";
        }
      }
      const numericCount = stamps.filter((stamp) => collected[stamp.id]).length;
      const shouldPop =
        animateIncrease && lastRenderedCount !== null && numericCount > lastRenderedCount;
      lastRenderedCount = numericCount;
      const count = String(numericCount);
      for (const target of document.querySelectorAll<HTMLElement>("[data-stamp-count]")) {
        target.textContent = count;
        if (shouldPop) {
          popNumber(target);
        }
      }
    };

    const queue: string[] = [];
    let toastActive = false;
    let toastCloseTimer = 0;
    let toastCloseToken = 0;
    let dialogCloseTimer = 0;
    let dialogCloseToken = 0;
    let returnFocusTo: HTMLElement | null = null;

    const prefersReducedMotion = () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const clearToastClose = () => {
      toastCloseToken += 1;
      clearTimeout(toastCloseTimer);
      toastCloseTimer = 0;
      delete toast.dataset.closing;
    };

    const hideToast = (onHidden: () => void) => {
      clearToastClose();
      if (toast.hidden || prefersReducedMotion()) {
        toast.hidden = true;
        onHidden();
        return;
      }
      const token = toastCloseToken;
      toast.dataset.closing = "";
      const finish = () => {
        if (token !== toastCloseToken || signal.aborted) {
          return;
        }
        delete toast.dataset.closing;
        toast.hidden = true;
        onHidden();
      };
      toast.addEventListener(
        "transitionend",
        (event) => {
          if (event.target === toast) {
            clearTimeout(toastCloseTimer);
            toastCloseTimer = 0;
            finish();
          }
        },
        { once: true, signal },
      );
      toastCloseTimer = window.setTimeout(finish, 200);
    };

    const showNext = () => {
      clearToastClose();
      const seal = queue.shift();
      if (!seal) {
        toastActive = false;
        toast.hidden = true;
        return;
      }
      toastActive = true;
      toastSeal.textContent = seal;
      toastName.textContent = seal;
      toast.hidden = false;
      toast.getBoundingClientRect();
      this.timer = window.setTimeout(() => {
        hideToast(() => {
          if (queue.length > 0) {
            showNext();
          } else {
            toastActive = false;
          }
        });
      }, STAMP_TOAST_MS);
    };

    const restoreFocus = () => {
      const target = returnFocusTo;
      returnFocusTo = null;
      if (target && target.isConnected && target.getClientRects().length > 0) {
        target.focus({ preventScroll: true });
      }
    };

    const clearDialogClose = () => {
      dialogCloseToken += 1;
      clearTimeout(dialogCloseTimer);
      dialogCloseTimer = 0;
      delete dialog.dataset.closing;
    };

    const recedeHolder = Symbol("stamp-dialog");

    const openDialog = () => {
      clearDialogClose();
      const active = document.activeElement;
      if (active instanceof HTMLElement && !dialog.contains(active)) {
        returnFocusTo = active;
      }
      acquireShellRecede(recedeHolder);
      if (!dialog.open) {
        playSound("stamp-book-open");
        dialog.showModal();
        this.scrollBar?.sync(false);
        const passport = dialog.querySelector<HTMLElement>('[data-tactile-illo="passport"]');
        if (passport) {
          window.setTimeout(() => playStampPassport(passport, false), 140);
        }
      }
    };

    const closeDialog = () => {
      if (!dialog.open) {
        clearDialogClose();
        releaseShellRecede(recedeHolder);
        return;
      }
      playSound("menu-close");
      releaseShellRecede(recedeHolder);
      if (prefersReducedMotion()) {
        clearDialogClose();
        dialog.close();
        restoreFocus();
        return;
      }
      if (dialog.hasAttribute("data-closing")) {
        return;
      }
      clearDialogClose();
      const token = dialogCloseToken;
      dialog.dataset.closing = "";
      const finish = () => {
        if (token !== dialogCloseToken || signal.aborted) {
          return;
        }
        delete dialog.dataset.closing;
        if (dialog.open) {
          dialog.close();
        }
        restoreFocus();
      };
      dialog.addEventListener(
        "transitionend",
        (event) => {
          if (event.target === dialog) {
            clearTimeout(dialogCloseTimer);
            dialogCloseTimer = 0;
            finish();
          }
        },
        { once: true, signal },
      );
      dialogCloseTimer = window.setTimeout(finish, 200);
    };

    signal.addEventListener(
      "abort",
      () => {
        clearToastClose();
        clearDialogClose();
        releaseShellRecede(recedeHolder);
      },
      { once: true },
    );

    window.addEventListener(
      STAMP_COLLECTED_EVENT,
      (event) => {
        render(true);
        const id = (event as CustomEvent<StampId>).detail;
        playSound("stamp-collect", { requireUnlocked: true });
        queue.push(stamps.find((stamp) => stamp.id === id)!.seal);
        if (!toastActive) {
          showNext();
        }
      },
      { signal },
    );
    window.addEventListener("storage", () => render(), { signal });
    window.addEventListener(THEME_TOGGLE_EVENT, () => collectStamp("flip"), { signal });
    window.addEventListener(OPEN_STAMPS_EVENT, openDialog, { signal });
    document.addEventListener(
      "click",
      (event) => {
        if (event.target instanceof Element && event.target.closest("[data-open-stamps]")) {
          openDialog();
        }
      },
      { signal },
    );
    dialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        closeDialog();
      },
      { signal },
    );
    dialog.addEventListener(
      "close",
      () => {
        clearDialogClose();
        releaseShellRecede(recedeHolder);
        restoreFocus();
      },
      { signal },
    );
    dialog.addEventListener(
      "click",
      (event) => {
        const target = event.target as Element;
        if (target === dialog || target.closest("[data-stamp-close]")) {
          closeDialog();
        }
      },
      { signal },
    );

    render();
    collectStamp("arrival");
    if (dayPartAt(new Date()) === "night") {
      collectStamp("night");
    }
    if (document.documentElement.hasAttribute("data-darkroom")) {
      collectStamp("darkroom");
    }
    if (document.querySelector("[data-flip-back]")) {
      collectStamp("lost");
    }
    const article = document.querySelector<HTMLElement>(".article-prose");
    if (article && !readStamps().reader) {
      this.stopReading = observeArticleEngagement(article, () => collectStamp("reader"));
    }
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = null;
    this.scrollBar?.destroy();
    this.scrollBar = null;
    this.stopReading?.();
    this.stopReading = undefined;
    clearTimeout(this.timer);
  }
}

function installBrandScheduler() {
  let midnightTimer: ReturnType<typeof setTimeout>;
  let dayPartTimer: ReturnType<typeof setTimeout>;

  function scheduleDayPart() {
    clearTimeout(dayPartTimer);
    const now = new Date();
    refreshSiteBrandDayPart(now);
    dayPartTimer = setTimeout(scheduleDayPart, nextDayPartDelayMs(now));
  }

  function updateHolidayLogo() {
    clearTimeout(midnightTimer);
    refreshHolidayLogo();
    scheduleDayPart();
    const now = new Date();
    const nextMidnight = Date.parse(`${holidayDateAt(now)}T00:00:00+08:00`) + 86_400_000;
    midnightTimer = setTimeout(updateHolidayLogo, nextMidnight - now.getTime());
  }

  updateHolidayLogo();
  document.addEventListener("astro:page-load", updateHolidayLogo);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      updateHolidayLogo();
    }
  });

  function refreshDayPart(event: Event) {
    const brand =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-site-brand]")
        : null;
    if (brand) {
      refreshSiteBrandDayPart();
    }
  }

  document.addEventListener("pointerover", refreshDayPart);
  document.addEventListener("focusin", refreshDayPart);
}

function installSceneFooter() {
  let cleanup: (() => void) | null = null;
  let generation = 0;

  function teardown() {
    generation++;
    cleanup?.();
    cleanup = null;
  }

  document.addEventListener("astro:page-load", () => {
    teardown();
    const canvas = document.querySelector<HTMLCanvasElement>(".footer-art");
    const footer = canvas?.closest<HTMLElement>(".scene-footer");
    if (!canvas || !footer) {
      return;
    }
    const mounting = generation;

    if (footer.dataset.footerArtwork === "ink-wash") {
      let handle: {
        triggerReveal(): void;
        setVisible(on: boolean): void;
        destroy(): void;
      } | null = null;
      let visible = false;
      let revealed = false;
      let loading = false;

      const dock = document.querySelector<HTMLElement>("[data-mobile-foot-bar]");
      const checkReveal = () => {
        if (revealed) {
          return;
        }
        const rect = footer.getBoundingClientRect();
        const inset = dock?.offsetHeight ?? 0;
        if (
          shouldTriggerArticleFooterReveal({
            top: rect.top,
            bottom: rect.bottom,
            height: rect.height,
            viewportHeight: window.innerHeight - inset,
            scrollY: window.scrollY,
            scrollHeight: document.documentElement.scrollHeight - inset,
          })
        ) {
          revealed = true;
          handle?.triggerReveal();
        }
      };

      const ensureLoaded = () => {
        if (handle || loading) {
          return;
        }
        loading = true;
        void import("@/lib/article-footer-scene").then(({ mountArticleFooterScene }) => {
          if (mounting !== generation) {
            return;
          }
          const animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
          handle = mountArticleFooterScene(canvas, animate);
          handle.setVisible(visible);
          if (revealed) {
            handle.triggerReveal();
          } else {
            checkReveal();
          }
        });
      };

      // 提前 200px 预加载 WebGL 与压缩纹理，保证滑过 50% 时零等待起播
      const preloadObserver = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) {
            ensureLoaded();
            preloadObserver.disconnect();
          }
        },
        { rootMargin: "200px 0px" },
      );

      const revealObserver = new IntersectionObserver(
        ([entry]) => {
          visible = entry?.isIntersecting ?? false;
          handle?.setVisible(visible);
          if (visible) {
            ensureLoaded();
            checkReveal();
          }
        },
        { threshold: [0, 0.25, ARTICLE_FOOTER_REVEAL_THRESHOLD, 0.75, 1] },
      );

      const events = new AbortController();
      window.addEventListener("scroll", checkReveal, { passive: true, signal: events.signal });
      window.addEventListener("resize", checkReveal, { passive: true, signal: events.signal });

      preloadObserver.observe(footer);
      revealObserver.observe(footer);

      cleanup = () => {
        events.abort();
        preloadObserver.disconnect();
        revealObserver.disconnect();
        handle?.destroy();
        handle = null;
      };
      return;
    }

    const scene = footer.dataset.scene as FooterScene;
    let handle: { setActive(on: boolean): void; destroy(): void } | null = null;
    let visible = false;
    let loading = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        handle?.setActive(visible);
        if (!visible || handle || loading) {
          return;
        }
        loading = true;
        void import("@/lib/footer-scene").then(({ mountFooterScene }) => {
          if (mounting !== generation) {
            return;
          }
          const animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
          handle = mountFooterScene(canvas, scene, animate);
          handle.setActive(visible);
        });
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(footer);
    cleanup = () => {
      observer.disconnect();
      handle?.destroy();
      handle = null;
    };
  });
  document.addEventListener("astro:before-swap", teardown);
}

function installScreensaver() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) {
    return;
  }

  let timer = 0;
  let root: HTMLElement | null = null;
  let pond: PondHandle | null = null;
  let heroSnow: HeroWinterSnowHandle | null = null;
  let heroSnowHost: HTMLElement | null = null;
  let generation = 0;

  function isBusy(): boolean {
    return (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.querySelector('dialog[open], [role="dialog"]') !== null ||
      [...document.querySelectorAll("audio")].some((audio) => !audio.paused) ||
      document.activeElement?.matches("input, textarea, select, [contenteditable]") === true ||
      document.getSelection()?.isCollapsed === false
    );
  }

  function findWinterHero(): HTMLElement | null {
    if (seasonAt(new Date()) !== "winter") {
      return null;
    }
    if (window.scrollY >= window.innerHeight * 0.25) {
      return null;
    }
    return document.querySelector<HTMLElement>("[data-flight-home]");
  }

  function destroyHeroSnow() {
    heroSnow?.destroy();
    heroSnow = null;
    heroSnowHost = null;
  }

  function arm() {
    clearTimeout(timer);
    if (!root && !heroSnow?.isSnowing() && document.visibilityState === "visible") {
      timer = window.setTimeout(() => void show(), SCREENSAVER_IDLE_MS);
    }
  }

  async function show() {
    if (isBusy()) {
      arm();
      return;
    }

    const winterHero = findWinterHero();
    if (winterHero) {
      const mine = ++generation;
      if (heroSnow && heroSnowHost === winterHero) {
        heroSnow.startSnowing();
        return;
      }
      destroyHeroSnow();
      const { mountHeroWinterSnow } = await import("@/lib/hero-winter-snow");
      if (mine !== generation || !winterHero.isConnected || isBusy() || !findWinterHero()) {
        arm();
        return;
      }
      const mounted = mountHeroWinterSnow(winterHero);
      if (mounted) {
        heroSnow = mounted;
        heroSnowHost = winterHero;
        heroSnow.startSnowing();
        return;
      }
    }

    const template = document.querySelector<HTMLTemplateElement>("template[data-screensaver]");
    if (!template) {
      arm();
      return;
    }

    const mine = ++generation;
    const { createPond } = await import("@/lib/koi-pond/pond");
    if (mine !== generation) {
      return;
    }

    const fragment = template.content.cloneNode(true) as DocumentFragment;
    const element = fragment.querySelector<HTMLElement>(".screensaver");
    const water = fragment.querySelector<HTMLCanvasElement>(".screensaver-water");
    if (!element || !water) {
      return;
    }

    document.body.append(element);
    const result = createPond(water, {
      animated: true,
      onFishingChange: () => {},
    });
    if (!result.ok) {
      element.remove();
      return;
    }
    root = element;
    pond = result.pond;
  }

  function hide() {
    generation++;
    if (!root) {
      return;
    }
    const element = root;
    const leaving = pond;
    root = null;
    pond = null;
    element.dataset.leaving = "";
    void Promise.allSettled(element.getAnimations().map((animation) => animation.finished)).then(
      () => {
        leaving?.destroy();
        element.remove();
      },
    );
  }

  function wake() {
    hide();
    if (heroSnow?.isSnowing()) {
      heroSnow.stopSnowing();
    }
    arm();
  }

  function onPointerMove(event: PointerEvent) {
    if (event.movementX !== 0 || event.movementY !== 0) {
      wake();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (root) {
      event.preventDefault();
      event.stopPropagation();
    }
    wake();
  }

  const passive = { capture: true, passive: true };
  window.addEventListener("pointermove", onPointerMove, passive);
  window.addEventListener("pointerdown", wake, passive);
  window.addEventListener("wheel", wake, passive);
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("keydown", onKeyDown, { capture: true });
  document.addEventListener("visibilitychange", arm);
  document.addEventListener("astro:before-swap", () => {
    hide();
    destroyHeroSnow();
  });
  document.addEventListener("astro:page-load", arm);
  arm();
}

let installed = false;

export function installSiteShell(): void {
  if (installed) {
    return;
  }
  installed = true;

  if (!customElements.get("mobile-header-menu")) {
    customElements.define("mobile-header-menu", MobileHeaderMenu);
  }
  if (!customElements.get("stamp-book")) {
    customElements.define("stamp-book", StampBook);
  }

  // Safari on iOS only applies :active on touch when the document listens for touchstart.
  document.addEventListener("touchstart", () => {}, { passive: true });

  document.addEventListener("click", skipToContent, true);
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }
    const langLink = target.closest<HTMLElement>("[data-language-switch]");
    if (langLink) {
      document.cookie = `${LOCALE_COOKIE}=${langLink.dataset.languageSwitch}; path=/; max-age=31536000; samesite=lax`;
      return;
    }
    const searchButton = target.closest<HTMLElement>("[data-search-trigger]");
    if (searchButton) {
      void openSearch({ source: "pointer", triggerElement: searchButton });
      return;
    }
    if (target.closest("[data-search-reload]")) {
      window.location.reload();
      return;
    }
    if (target.closest("[data-sound-toggle]")) {
      window.dispatchEvent(new Event(SOUND_TOGGLE_EVENT));
      return;
    }
    if (target.closest("[data-theme-toggle]")) {
      window.dispatchEvent(new Event(THEME_TOGGLE_EVENT));
      return;
    }
    if (target.closest("[data-back-to-top]")) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" });
      return;
    }
  });

  // WebMCP 仅在支持 modelContext 的浏览器/Agent 中按需加载，避免全站首屏拉取项目与搜索模块。
  if (
    "modelContext" in document &&
    (document as Document & { modelContext?: unknown }).modelContext
  ) {
    void import("@/lib/webmcp")
      .then(({ registerBlogWebMcpTools }) => registerBlogWebMcpTools(document))
      .catch((error) => {
        console.error("Failed to register WebMCP tools", error);
      });
  }

  const syncSoundButtons = () => {
    const enabled = syncSoundPreference();
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-sound-toggle]")) {
      button.setAttribute("aria-pressed", String(enabled));
      const label = enabled ? button.dataset.soundMuteLabel : button.dataset.soundUnmuteLabel;
      if (label) {
        button.setAttribute("aria-label", label);
        if (button.hasAttribute("title")) {
          button.title = label;
        }
      }
    }
  };

  syncSoundButtons();
  window.addEventListener(SOUND_TOGGLE_EVENT, () => {
    toggleSound();
    syncSoundButtons();
  });
  window.addEventListener(SOUND_CHANGED_EVENT, syncSoundButtons);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === SOUND_STORAGE_KEY) {
      syncSoundButtons();
    }
  });
  window.addEventListener(THEME_CHANGED_EVENT, (event) => {
    const nextTheme = (event as CustomEvent<{ theme?: string }>).detail?.theme;
    if (nextTheme === "dark" || nextTheme === "light") {
      playSound(nextTheme === "dark" ? "flip-to-dark" : "flip-to-light");
    }
  });

  installPostTransitions();
  installSiteShortcuts(window);
  installBrandScheduler();
  installSceneFooter();
  installAnalytics();

  const runWhenIdle = (task: () => void) => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(task, { timeout: 1500 });
    } else {
      globalThis.setTimeout(task, 1);
    }
  };
  runWhenIdle(() => {
    installScreensaver();
    installOverflowTooltip();
  });

  let headerController: SmartHeaderController | null = null;
  let scrollFadeCleanup: (() => void) | null = null;
  let overlayHeaderCleanup: (() => void) | null = null;
  let tactileIconsCleanup: (() => void) | null = null;

  function setupSmartHeader() {
    syncSoundButtons();
    headerController?.destroy();
    headerController = null;
    scrollFadeCleanup?.();
    scrollFadeCleanup = mountScrollFades(document);
    tactileIconsCleanup?.();
    tactileIconsCleanup = mountTactileIcons(document);
    overlayHeaderCleanup?.();
    overlayHeaderCleanup = null;

    const overlayHeader = document.querySelector<HTMLElement>("header[data-header-overlay]");
    if (overlayHeader) {
      const syncOverlay = () => {
        const isHome = Boolean(document.querySelector("[data-flight-home]"));
        const threshold = isHome ? window.innerHeight * 0.18 : 70;
        overlayHeader.toggleAttribute("data-header-solid", window.scrollY > threshold);
      };
      syncOverlay();
      window.addEventListener("scroll", syncOverlay, { passive: true });
      window.addEventListener("resize", syncOverlay, { passive: true });
      overlayHeaderCleanup = () => {
        window.removeEventListener("scroll", syncOverlay);
        window.removeEventListener("resize", syncOverlay);
      };
    }

    const header = document.querySelector<HTMLElement>("header[data-smart-header]");
    if (!header) {
      return;
    }

    const thresholdTarget = document.querySelector<HTMLElement>("[data-post-header]");
    headerController = attachSmartHeader({
      header,
      thresholdTarget,
      isLocked: () =>
        document.documentElement.hasAttribute("data-agent-view") ||
        Boolean(header.querySelector('.t-dropdown.is-open, button[aria-expanded="true"]')),
    });
  }

  document.addEventListener("astro:page-load", setupSmartHeader);
  document.addEventListener("astro:before-swap", () => {
    headerController?.destroy();
    headerController = null;
    scrollFadeCleanup?.();
    scrollFadeCleanup = null;
    overlayHeaderCleanup?.();
    overlayHeaderCleanup = null;
    tactileIconsCleanup?.();
    tactileIconsCleanup = null;
  });
}
