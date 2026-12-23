import { formatCodeLanguage } from "@/lib/code-language";
import { localeFromLang } from "@/lib/i18n";
import { postsMessages } from "@/lib/messages/posts";
import { attachStickyHorizontalBar } from "@/lib/overlay-scrollbar";
import { acquireShellRecede, releaseShellRecede } from "@/lib/shell-recede";
import { POST_CONTENT_CHANGED_EVENT } from "@/lib/site-events";
import { playSound } from "@/lib/sound-engine";

const FEEDBACK_MS = 1600;

const COPY_ICON =
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const CHECK_ICON =
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M5 12.5 9.5 17 19 7.5"/></svg>';
const ANCHOR_ICON =
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';

class PostEnhancements extends HTMLElement {
  private controller: AbortController | null = null;
  private contentController: AbortController | null = null;
  private closeTimer = 0;

  connectedCallback() {
    this.controller?.abort();
    this.controller = new AbortController();
    const { signal } = this.controller;

    const prose = document.querySelector<HTMLElement>(".article-prose");
    if (!prose) {
      return;
    }

    this.setupImageLightbox(prose, signal);
    this.enhanceContent(prose);
    document.addEventListener(
      POST_CONTENT_CHANGED_EVENT,
      () => {
        this.enhanceContent(prose);
      },
      { signal },
    );
  }

  disconnectedCallback() {
    clearTimeout(this.closeTimer);
    this.contentController?.abort();
    this.contentController = null;
    this.controller?.abort();
    this.controller = null;
  }

  private enhanceContent(prose: HTMLElement) {
    this.contentController?.abort();
    this.contentController = new AbortController();
    const { signal } = this.contentController;
    this.enhanceCodeBlocks(prose, signal);
    this.enhanceStickyScrollables(prose, signal);
    this.enhanceHeadingAnchors(prose, signal);
    this.enhanceCompareSliders(prose, signal);
    this.markZoomableImages(prose);
  }

  private enhanceStickyScrollables(prose: HTMLElement, signal: AbortSignal) {
    const cleanups: (() => void)[] = [];

    for (const shell of prose.querySelectorAll<HTMLElement>(".code-block-shell")) {
      const pre = shell.querySelector<HTMLElement>(":scope > pre");
      if (!pre || shell.querySelector(":scope > .osb-sticky-zone")) {
        continue;
      }
      const handle = attachStickyHorizontalBar(pre, shell);
      cleanups.push(() => handle.destroy());
    }

    for (const table of prose.querySelectorAll<HTMLTableElement>("table")) {
      let shell = table.parentElement?.classList.contains("table-scroll-shell")
        ? table.parentElement
        : null;
      if (!shell) {
        shell = document.createElement("div");
        shell.className = "table-scroll-shell";
        table.parentNode?.insertBefore(shell, table);
        shell.append(table);
      }
      if (!shell.querySelector(":scope > .osb-sticky-zone")) {
        const handle = attachStickyHorizontalBar(table, shell);
        cleanups.push(() => handle.destroy());
      }
    }

    signal.addEventListener(
      "abort",
      () => {
        for (const cleanup of cleanups) {
          cleanup();
        }
      },
      { once: true },
    );
  }

  private enhanceCompareSliders(prose: HTMLElement, signal: AbortSignal) {
    const stages = [...prose.querySelectorAll<HTMLElement>("[data-compare-stage]")];
    if (stages.length === 0) {
      return;
    }
    void import("@/lib/compare-slider").then(({ mountCompareSliders }) => {
      if (!signal.aborted) {
        mountCompareSliders(stages, signal);
      }
    });
  }

  private markZoomableImages(prose: HTMLElement) {
    const t = postsMessages[localeFromLang(document.documentElement.lang)].enhancements;
    for (const img of prose.querySelectorAll<HTMLImageElement>("img")) {
      if (img.closest("a, [data-compare-stage]")) {
        continue;
      }
      img.dataset.zoomable = "";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      const altText = img.alt.trim();
      img.setAttribute("aria-label", t.zoomImageAria(altText));
    }
  }

  private enhanceCodeBlocks(prose: HTMLElement, signal: AbortSignal) {
    const t = postsMessages[localeFromLang(document.documentElement.lang)].enhancements;
    for (const pre of prose.querySelectorAll<HTMLPreElement>("pre")) {
      const existingShell = pre.parentElement?.classList.contains("code-block-shell")
        ? pre.parentElement
        : null;
      let bar = existingShell?.querySelector<HTMLElement>(".code-block-bar") ?? null;

      if (bar?.querySelector(".code-block-copy")) {
        continue;
      }

      if (!existingShell) {
        const shell = document.createElement("div");
        shell.className = "code-block-shell";
        pre.parentNode?.insertBefore(shell, pre);

        bar = document.createElement("div");
        bar.className = "code-block-bar print:hidden";
        const meta = document.createElement("div");
        meta.className = "code-block-meta";

        const lang = formatCodeLanguage(pre.getAttribute("data-language"));
        if (lang) {
          const badge = document.createElement("span");
          badge.className = "code-block-lang";
          badge.textContent = lang;
          meta.append(badge);
        }

        bar.append(meta);
        shell.append(bar, pre);
      } else if (!bar) {
        bar = document.createElement("div");
        bar.className = "code-block-bar print:hidden";
        bar.append(document.createElement("div"));
        existingShell.insertBefore(bar, pre);
      }

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "code-block-copy";
      copyBtn.setAttribute("aria-label", t.copyCodeAria);
      copyBtn.innerHTML =
        `<span class="stable-label" aria-hidden="true">` +
        `<span data-copy-icon="idle">${COPY_ICON}</span>` +
        `<span data-copy-icon="done" data-inactive>${CHECK_ICON}</span>` +
        `</span>` +
        `<span class="stable-label">` +
        `<span data-copy-label="idle">${t.copy}</span>` +
        `<span data-copy-label="done" data-inactive aria-hidden="true">${t.copied}</span>` +
        `<span data-copy-label="error" data-inactive aria-hidden="true">${t.copyFailed}</span>` +
        `</span>`;

      const setCopyState = (state: "idle" | "done" | "error") => {
        const iconState = state === "done" ? "done" : "idle";
        for (const el of copyBtn.querySelectorAll<HTMLElement>("[data-copy-icon]")) {
          el.toggleAttribute("data-inactive", el.dataset.copyIcon !== iconState);
        }
        for (const el of copyBtn.querySelectorAll<HTMLElement>("[data-copy-label]")) {
          const active = el.dataset.copyLabel === state;
          el.toggleAttribute("data-inactive", !active);
          if (active) {
            el.removeAttribute("aria-hidden");
          } else {
            el.setAttribute("aria-hidden", "true");
          }
        }
      };

      let resetTimer = 0;
      copyBtn.addEventListener(
        "click",
        async () => {
          const code = pre.querySelector("code")?.textContent ?? pre.textContent ?? "";
          clearTimeout(resetTimer);
          try {
            await navigator.clipboard.writeText(code);
            copyBtn.dataset.copied = "";
            setCopyState("done");
            playSound("copy-ok");
          } catch {
            delete copyBtn.dataset.copied;
            setCopyState("error");
            playSound("copy-err");
          }
          resetTimer = window.setTimeout(() => {
            delete copyBtn.dataset.copied;
            setCopyState("idle");
          }, FEEDBACK_MS);
        },
        { signal },
      );

      bar.append(copyBtn);
    }
  }

  private enhanceHeadingAnchors(prose: HTMLElement, signal: AbortSignal) {
    const t = postsMessages[localeFromLang(document.documentElement.lang)].enhancements;
    for (const heading of prose.querySelectorAll<HTMLElement>("h2[id], h3[id]")) {
      if (heading.querySelector("[data-heading-anchor]")) {
        continue;
      }
      const id = heading.id;
      if (!id) {
        continue;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "heading-anchor print:hidden";
      button.dataset.headingAnchor = id;
      button.setAttribute("aria-label", t.copyHeadingLink);
      button.title = t.copyHeadingLink;
      button.innerHTML = ANCHOR_ICON;

      let resetTimer = 0;
      button.addEventListener(
        "click",
        async (event) => {
          event.preventDefault();
          const hash = `#${encodeURIComponent(id)}`;
          const url = `${location.origin}${location.pathname}${hash}`;
          history.replaceState(history.state, "", hash);
          clearTimeout(resetTimer);
          try {
            await navigator.clipboard.writeText(url);
            button.dataset.copied = "";
            button.innerHTML = CHECK_ICON;
            playSound("copy-ok");
          } catch {
            // 剪贴板不可用时至少已更新地址栏锚点
            playSound("copy-err");
          }
          resetTimer = window.setTimeout(() => {
            delete button.dataset.copied;
            button.innerHTML = ANCHOR_ICON;
          }, FEEDBACK_MS);
        },
        { signal },
      );

      heading.append(button);
    }
  }

  private setupImageLightbox(prose: HTMLElement, signal: AbortSignal) {
    const dialog = this.querySelector<HTMLDialogElement>("[data-post-lightbox]");
    const preview = this.querySelector<HTMLImageElement>("[data-lightbox-image]");
    const caption = this.querySelector<HTMLElement>("[data-lightbox-caption]");
    const closeButton = this.querySelector<HTMLButtonElement>("[data-lightbox-close]");
    if (!dialog || !preview || !caption || !closeButton) {
      return;
    }

    let returnFocusTo: HTMLElement | null = null;
    const recedeHolder = Symbol("post-lightbox");
    const prefersReducedMotion = () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const restoreFocus = () => {
      const target = returnFocusTo;
      returnFocusTo = null;
      if (target && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    };

    const finishClose = () => {
      clearTimeout(this.closeTimer);
      this.closeTimer = 0;
      releaseShellRecede(recedeHolder);
      if (dialog.open) {
        dialog.close();
      }
      delete dialog.dataset.closing;
    };

    const close = () => {
      if (!dialog.open) {
        delete dialog.dataset.closing;
        releaseShellRecede(recedeHolder);
        return;
      }
      playSound("menu-close");
      clearTimeout(this.closeTimer);
      releaseShellRecede(recedeHolder);
      if (prefersReducedMotion()) {
        finishClose();
        return;
      }
      if (dialog.hasAttribute("data-closing")) {
        return;
      }
      dialog.dataset.closing = "";
      dialog.addEventListener(
        "transitionend",
        (event) => {
          if (event.target === dialog && dialog.hasAttribute("data-closing")) {
            finishClose();
          }
        },
        { once: true, signal },
      );
      this.closeTimer = window.setTimeout(finishClose, 180);
    };

    const setOriginFromSource = (img: HTMLImageElement) => {
      const rect = img.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        dialog.style.removeProperty("--lightbox-origin-x");
        dialog.style.removeProperty("--lightbox-origin-y");
        dialog.style.removeProperty("--lightbox-from-x");
        dialog.style.removeProperty("--lightbox-from-y");
        return;
      }
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const originX = Math.min(80, Math.max(20, (cx / window.innerWidth) * 100));
      const originY = Math.min(80, Math.max(20, (cy / window.innerHeight) * 100));
      const fromX = Math.min(110, Math.max(-110, (cx - window.innerWidth / 2) * 0.35));
      const fromY = Math.min(110, Math.max(-110, (cy - window.innerHeight / 2) * 0.35));
      dialog.style.setProperty("--lightbox-origin-x", `${originX.toFixed(1)}%`);
      dialog.style.setProperty("--lightbox-origin-y", `${originY.toFixed(1)}%`);
      dialog.style.setProperty("--lightbox-from-x", `${fromX.toFixed(1)}px`);
      dialog.style.setProperty("--lightbox-from-y", `${fromY.toFixed(1)}px`);
    };

    const openImage = (img: HTMLImageElement, restoreOnClose: boolean) => {
      const fullSrc = img.getAttribute("src") || img.currentSrc;
      if (!fullSrc) {
        return;
      }
      clearTimeout(this.closeTimer);
      delete dialog.dataset.closing;
      returnFocusTo = restoreOnClose ? img : null;
      setOriginFromSource(img);
      preview.src = fullSrc;
      const altText = img.alt.trim();
      preview.alt = altText;
      caption.textContent = altText;
      caption.hidden = altText.length === 0;
      acquireShellRecede(recedeHolder);
      if (!dialog.open) {
        playSound("shutter-open");
        dialog.showModal();
      }
    };

    signal.addEventListener(
      "abort",
      () => {
        releaseShellRecede(recedeHolder);
      },
      { once: true },
    );

    prose.addEventListener(
      "click",
      (event) => {
        const img =
          event.target instanceof HTMLImageElement && event.target.hasAttribute("data-zoomable")
            ? event.target
            : null;
        if (img) {
          openImage(img, false);
        }
      },
      { signal },
    );

    prose.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Enter" && event.key !== " ") {
          return;
        }
        const img =
          event.target instanceof HTMLImageElement && event.target.hasAttribute("data-zoomable")
            ? event.target
            : null;
        if (img) {
          event.preventDefault();
          openImage(img, true);
        }
      },
      { signal },
    );

    closeButton.addEventListener("click", close, { signal });
    dialog.addEventListener(
      "click",
      (event) => {
        if (!(event.target instanceof Element) || !event.target.closest("[data-lightbox-close]")) {
          close();
        }
      },
      { signal },
    );
    dialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        close();
      },
      { signal },
    );
    dialog.addEventListener(
      "close",
      () => {
        clearTimeout(this.closeTimer);
        delete dialog.dataset.closing;
        releaseShellRecede(recedeHolder);
        restoreFocus();
      },
      { signal },
    );
  }
}

if (!customElements.get("post-enhancements")) {
  customElements.define("post-enhancements", PostEnhancements);
}
