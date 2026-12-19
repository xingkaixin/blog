import {
  addHighlight,
  createHighlightDraftFromRange,
  findHighlightIdsInRange,
  HIGHLIGHT_ATTR,
  HIGHLIGHTS_CHANGED_EVENT,
  normalizeHighlightPath,
  removeHighlights,
  syncHighlightsInScope,
} from "@/lib/article-highlights";
import { localeFromLang } from "@/lib/i18n";
import { postsMessages } from "@/lib/messages/posts";
import type { PostContentChangedDetail } from "@/lib/post-original-switch";
import {
  quoteCitation,
  renderQuoteCard,
  textFragmentUrl,
  type SelectedText,
} from "@/lib/quote-card";
import { acquireShellRecede, releaseShellRecede } from "@/lib/shell-recede";
import { POST_CONTENT_CHANGED_EVENT } from "@/lib/site-events";
import { playSound } from "@/lib/sound-engine";

function flashHighlightMarks(scope: HTMLElement, id: string) {
  const marks = scope.querySelectorAll<HTMLElement>(`mark[${HIGHLIGHT_ATTR}="${CSS.escape(id)}"]`);
  for (const mark of marks) {
    mark.setAttribute("data-highlight-flash", "");
  }
  window.setTimeout(() => {
    for (const mark of marks) {
      mark.removeAttribute("data-highlight-flash");
    }
  }, 850);
}

const FEEDBACK_MS = 1600;
const BLOCKS = "p, li, h2, h3, h4, blockquote, pre, td, th, figcaption";

function selectedBlocks(scope: HTMLElement, range: Range): SelectedText[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(BLOCKS))
    .filter((block) => !block.querySelector(BLOCKS) && range.intersectsNode(block))
    .map((block) => {
      const part = document.createRange();
      part.selectNodeContents(block);
      const text = part.toString();
      let from = 0;
      let to = text.length;
      if (block.contains(range.startContainer)) {
        part.setEnd(range.startContainer, range.startOffset);
        from = part.toString().length;
        part.selectNodeContents(block);
      }
      if (block.contains(range.endContainer)) {
        part.setEnd(range.endContainer, range.endOffset);
        to = part.toString().length;
      }
      return { text, from, to };
    })
    .filter(({ text, from, to }) => text.slice(from, to).trim());
}

const flashTimers = new WeakMap<HTMLButtonElement, number>();

function setLabelState(container: HTMLElement, activeState: string): string {
  let activeText = "";
  for (const part of container.querySelectorAll<HTMLElement>("[data-state]")) {
    const active = part.dataset.state === activeState;
    part.toggleAttribute("data-inactive", !active);
    if (active) {
      part.removeAttribute("aria-hidden");
      activeText = part.textContent?.trim() ?? "";
    } else {
      part.setAttribute("aria-hidden", "true");
    }
  }
  const button = container.closest<HTMLButtonElement>("[data-quote-secondary]");
  if (button && activeText) {
    button.setAttribute("aria-label", activeText);
  }
  return activeText;
}

function flash(
  button: HTMLButtonElement,
  state: "done" | "error",
  options?: { live?: HTMLElement | null; onLayoutChange?: () => void },
) {
  const label = button.querySelector<HTMLElement>("[data-label]")!;
  clearTimeout(flashTimers.get(button));
  button.dataset.feedback = state;
  const message = setLabelState(label, state);
  if (options?.live && message) {
    options.live.textContent = message;
  }
  options?.onLayoutChange?.();
  flashTimers.set(
    button,
    window.setTimeout(() => {
      delete button.dataset.feedback;
      setLabelState(label, "idle");
      options?.onLayoutChange?.();
    }, FEEDBACK_MS),
  );
}

class QuoteToolbar extends HTMLElement {
  private events?: AbortController;

  connectedCallback() {
    const scope = document.querySelector<HTMLElement>("[data-quote-scope]");
    if (!scope) {
      return;
    }
    const toolbar = this.querySelector<HTMLElement>("[data-quote-toolbar]")!;
    const highlightButton = toolbar.querySelector<HTMLButtonElement>(
      '[data-quote-action="highlight"]',
    );
    const highlightLabel = highlightButton?.querySelector<HTMLElement>("[data-label]") ?? null;
    const liveRegion = this.querySelector<HTMLElement>("[data-quote-live]");
    const dialog = this.querySelector<HTMLDialogElement>("[data-quote-dialog]")!;
    const preview = this.querySelector<HTMLImageElement>("[data-quote-preview]")!;
    const copyImage = this.querySelector<HTMLButtonElement>("[data-quote-copy-image]")!;
    const { title = "", date = "", url = "", path = "", author = "" } = this.dataset;
    let activeTitle = title;
    let activePath = scope.dataset.highlightPath || path;
    const t = postsMessages[localeFromLang(document.documentElement.lang)].quoteToolbar;
    this.events = new AbortController();
    const signal = this.events.signal;
    syncHighlightsInScope(scope, activePath);
    window.addEventListener(
      HIGHLIGHTS_CHANGED_EVENT,
      (event) => {
        const detailPath = (event as CustomEvent<{ path?: string }>).detail?.path;
        if (!detailPath || detailPath === normalizeHighlightPath(activePath)) {
          syncHighlightsInScope(scope, activePath);
        }
      },
      { signal },
    );
    let quote = "";
    let range: Range | null = null;
    let card: Blob | null = null;
    let toolbarCloseTimer = 0;
    let toolbarCloseToken = 0;
    let dialogCloseTimer = 0;
    let dialogCloseToken = 0;
    let returnFocusTo: HTMLElement | null = null;
    copyImage.hidden = typeof ClipboardItem === "undefined";

    const prefersReducedMotion = () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const clearToolbarClose = () => {
      toolbarCloseToken += 1;
      clearTimeout(toolbarCloseTimer);
      toolbarCloseTimer = 0;
      delete toolbar.dataset.closing;
    };

    const hide = () => {
      if (toolbar.hidden) {
        clearToolbarClose();
        range = null;
        return;
      }
      if (prefersReducedMotion()) {
        clearToolbarClose();
        toolbar.hidden = true;
        range = null;
        return;
      }
      if (toolbar.hasAttribute("data-closing")) {
        return;
      }
      clearToolbarClose();
      const token = toolbarCloseToken;
      toolbar.dataset.closing = "";
      const finish = () => {
        if (token !== toolbarCloseToken || signal.aborted) {
          return;
        }
        delete toolbar.dataset.closing;
        toolbar.hidden = true;
        range = null;
      };
      toolbar.addEventListener(
        "transitionend",
        (event) => {
          if (event.target === toolbar) {
            clearTimeout(toolbarCloseTimer);
            toolbarCloseTimer = 0;
            finish();
          }
        },
        { once: true, signal },
      );
      toolbarCloseTimer = window.setTimeout(finish, 200);
    };
    const place = () => {
      if (!range) {
        return;
      }
      const rect = range.getBoundingClientRect();
      const width = toolbar.offsetWidth;
      const height = toolbar.offsetHeight;
      // 触屏的系统选区菜单在上方，工具条让到选区下面
      const below = matchMedia("(pointer: coarse)").matches || rect.top - height - 10 < 8;
      const top = below ? rect.bottom + 10 : rect.top - height - 10;
      const left = Math.max(
        8,
        Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 8),
      );
      toolbar.dataset.side = below ? "bottom" : "top";
      toolbar.style.transform = `translate(${left}px, ${top}px)`;
    };
    const evaluate = () => {
      const selection = getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        hide();
        return;
      }
      const current = selection.getRangeAt(0);
      const text = selection.toString().replace(/\s+/g, " ").trim();
      if (!scope.contains(current.commonAncestorContainer) || text.length < 2) {
        hide();
        return;
      }
      clearToolbarClose();
      quote = text;
      range = current;
      if (highlightLabel) {
        const hasHighlight = findHighlightIdsInRange(scope, current).length > 0;
        setLabelState(highlightLabel, hasHighlight ? "active" : "idle");
        highlightButton?.setAttribute("aria-label", hasHighlight ? t.unhighlight : t.highlight);
      }
      const wasHidden = toolbar.hidden;
      toolbar.hidden = false;
      place();
      if (wasHidden) {
        void toolbar.getBoundingClientRect();
      }
    };

    const clearDialogClose = () => {
      dialogCloseToken += 1;
      clearTimeout(dialogCloseTimer);
      dialogCloseTimer = 0;
      delete dialog.dataset.closing;
    };

    const restoreFocus = () => {
      const target = returnFocusTo;
      returnFocusTo = null;
      if (target && target.isConnected && target.getClientRects().length > 0) {
        target.focus({ preventScroll: true });
      }
    };

    const recedeHolder = Symbol("quote-dialog");

    const openDialog = () => {
      clearDialogClose();
      const active = document.activeElement;
      if (active instanceof HTMLElement && !dialog.contains(active)) {
        returnFocusTo = active;
      }
      acquireShellRecede(recedeHolder);
      if (!dialog.open) {
        playSound("shutter-open");
        dialog.showModal();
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
        clearToolbarClose();
        clearDialogClose();
        releaseShellRecede(recedeHolder);
      },
      { once: true },
    );
    const copyText = async (button: HTMLButtonElement, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        playSound("copy-ok");
        flash(button, "done", { live: liveRegion, onLayoutChange: place });
      } catch {
        playSound("copy-err");
        flash(button, "error", { live: liveRegion, onLayoutChange: place });
      }
    };

    document.addEventListener(
      POST_CONTENT_CHANGED_EVENT,
      (event) => {
        const detail = (event as CustomEvent<PostContentChangedDetail>).detail;
        if (!detail) {
          return;
        }
        getSelection()?.removeAllRanges();
        hide();
        activeTitle = detail.title;
        activePath = detail.highlightPath;
        syncHighlightsInScope(scope, activePath);
      },
      { signal },
    );
    document.addEventListener("pointerup", () => requestAnimationFrame(evaluate), { signal });
    document.addEventListener("keyup", evaluate, { signal });
    document.addEventListener(
      "selectionchange",
      () => {
        if (getSelection()?.isCollapsed ?? true) {
          hide();
        }
      },
      { signal },
    );
    window.addEventListener("scroll", place, { passive: true, signal });
    window.addEventListener("resize", place, { signal });
    // 按下工具条按钮时不能让浏览器清掉选区
    toolbar.addEventListener("pointerdown", (event) => event.preventDefault(), { signal });

    toolbar.addEventListener(
      "click",
      async (event) => {
        const button =
          event.target instanceof Element
            ? event.target.closest<HTMLButtonElement>("[data-quote-action]")
            : null;
        if (!button || !quote) {
          return;
        }
        const action = button.dataset.quoteAction;
        if (action === "copy") {
          await copyText(button, quoteCitation({ quote, title: activeTitle, author }, url));
        } else if (action === "link") {
          await copyText(button, textFragmentUrl(url, range ? selectedBlocks(scope, range) : []));
        } else if (action === "highlight" && range) {
          const existingIds = findHighlightIdsInRange(scope, range);
          if (existingIds.length > 0) {
            removeHighlights(activePath, existingIds);
            playSound("highlight-remove");
            getSelection()?.removeAllRanges();
            hide();
            return;
          }
          const draft = createHighlightDraftFromRange(scope, range);
          if (!draft) {
            return;
          }
          const created = addHighlight(activePath, draft);
          playSound("highlight-add");
          getSelection()?.removeAllRanges();
          hide();
          flashHighlightMarks(scope, created.id);
        } else if (action === "card") {
          button.disabled = true;
          try {
            const theme = document.documentElement.dataset.theme === "dark" ? "night" : "day";
            const cardQuote = quote;
            const canvas = await renderQuoteCard({
              quote: cardQuote,
              title: activeTitle,
              date,
              path: activePath,
              author,
              theme,
            });
            // CSP 的 img-src 只放行 data:，预览和下载不能用 blob URL
            preview.src = canvas.toDataURL("image/png");
            card = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
            preview.alt = t.cardPreviewAlt(cardQuote);
            openDialog();
          } catch {
            flash(button, "error");
          } finally {
            button.disabled = false;
          }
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
        if (event.target === dialog) {
          closeDialog();
        }
      },
      { signal },
    );
    this.querySelector("[data-quote-close]")!.addEventListener("click", closeDialog, { signal });
    this.querySelector("[data-quote-save]")!.addEventListener(
      "click",
      () => {
        const link = document.createElement("a");
        link.href = preview.src;
        link.download = `${path.split("/").filter(Boolean).at(-1) ?? "quote"}-quote.png`;
        link.click();
      },
      { signal },
    );
    copyImage.addEventListener(
      "click",
      async () => {
        if (!card) {
          return;
        }
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": card })]);
          playSound("copy-ok");
          flash(copyImage, "done");
        } catch {
          playSound("copy-err");
          flash(copyImage, "error");
        }
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.events?.abort();
  }
}

if (!customElements.get("quote-toolbar")) {
  customElements.define("quote-toolbar", QuoteToolbar);
}
