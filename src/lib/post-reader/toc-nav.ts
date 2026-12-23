import {
  HIGHLIGHT_ATTR,
  HIGHLIGHTS_CHANGED_EVENT,
  normalizeHighlightPath,
  readHighlights,
  removeHighlights,
} from "@/lib/article-highlights";
import { localeFromLang } from "@/lib/i18n";
import { postsMessages } from "@/lib/messages/posts";
import { attachOverlayScrollbar, type OverlayScrollbarHandle } from "@/lib/overlay-scrollbar";
import type { PostContentChangedDetail } from "@/lib/post-original-switch";
import type { TocItem } from "@/lib/post-toc";
import { POST_CONTENT_CHANGED_EVENT } from "@/lib/site-events";
import { getTocActiveOffset, resolveActiveTocId } from "@/lib/toc-active";

function activeHighlightPath(): string {
  const scope = document.querySelector<HTMLElement>("[data-quote-scope]");
  return scope?.dataset.highlightPath || location.pathname;
}

function orderedHighlightsForPage() {
  const saved = readHighlights(activeHighlightPath());
  if (saved.length <= 1) {
    return saved;
  }
  const scope = document.querySelector<HTMLElement>("[data-quote-scope]");
  if (!scope) {
    return saved;
  }
  const order = new Map<string, number>();
  for (const mark of scope.querySelectorAll<HTMLElement>(`mark[${HIGHLIGHT_ATTR}]`)) {
    const id = mark.getAttribute(HIGHLIGHT_ATTR);
    if (id && !order.has(id)) {
      order.set(id, order.size);
    }
  }
  return saved.toSorted(
    (a, b) =>
      (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

function renderHighlightBookmarks() {
  const toc = document.querySelector<HTMLElement>("[data-post-toc]");
  if (!toc) {
    return;
  }
  const highlights = orderedHighlightsForPage();
  toc.hidden = !toc.querySelector("[data-toc-depth]") && highlights.length === 0;
  for (const section of document.querySelectorAll<HTMLElement>("[data-toc-highlights]")) {
    const list = section.querySelector<HTMLElement>("[data-toc-highlight-list]");
    const count = section.querySelector<HTMLElement>("[data-toc-highlight-count]");
    if (!list || !count) {
      continue;
    }
    section.hidden = highlights.length === 0;
    count.textContent = String(highlights.length);
    list.replaceChildren(
      ...highlights.map((item) => {
        const li = document.createElement("li");
        li.className = "flex items-start gap-1";

        const jump = document.createElement("button");
        jump.type = "button";
        jump.dataset.highlightJump = item.id;
        jump.className =
          "min-w-0 flex-1 rounded-[6px] px-2 py-1 text-left text-[12px] leading-[18px] text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";
        const snippet = document.createElement("span");
        snippet.className = "line-clamp-2 border-l-2 border-accent/60 pl-2";
        snippet.textContent = item.text;
        jump.appendChild(snippet);

        const del = document.createElement("button");
        del.type = "button";
        del.dataset.highlightRemove = item.id;
        del.setAttribute(
          "aria-label",
          postsMessages[localeFromLang(document.documentElement.lang)].toc.removeHighlightAria(
            item.text.slice(0, 20),
          ),
        );
        del.className =
          "mt-1 shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-ink-100 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";
        del.textContent = "×";

        li.append(jump, del);
        return li;
      }),
    );
  }
  updateTocScrollMask();
  tocScrollbar?.sync(true);
}

function updateTocScrollMask() {
  const container = document.querySelector<HTMLElement>("[data-toc-scroll]");
  if (!container) {
    return;
  }
  const overflow = container.scrollHeight - container.clientHeight;
  container.toggleAttribute("data-more-above", overflow > 4 && container.scrollTop > 4);
  container.toggleAttribute(
    "data-more-below",
    overflow > 4 && container.scrollTop + container.clientHeight < container.scrollHeight - 4,
  );
}

function keepActiveLinkVisible(container: HTMLElement, link: HTMLElement) {
  const containerRect = container.getBoundingClientRect();
  const linkRect = link.getBoundingClientRect();
  const isVisible = linkRect.top >= containerRect.top && linkRect.bottom <= containerRect.bottom;
  if (isVisible) {
    return;
  }

  container.scrollTo({
    top:
      container.scrollTop +
      linkRect.top -
      containerRect.top -
      container.clientHeight / 2 +
      link.clientHeight / 2,
    behavior: "auto",
  });
  updateTocScrollMask();
  tocScrollbar?.sync(true);
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let dotAnimation: Animation | undefined;
let resizeObserver: ResizeObserver | undefined;
let tocScrollController: AbortController | undefined;
let tocScrollbar: OverlayScrollbarHandle | undefined;
let navigationTimer = 0;

function moveDot(link: HTMLElement, animate = true) {
  const track = link.closest("[data-toc-track]");
  const dot = track?.querySelector<HTMLElement>("[data-toc-dot]");
  if (!(track instanceof HTMLElement) || !dot || !track.offsetWidth) {
    return;
  }

  const toY = link.offsetTop + link.offsetHeight / 2 - dot.offsetHeight / 2;
  const transform = new DOMMatrixReadOnly(getComputedStyle(dot).transform);
  const fromX = transform.m41;
  const fromY = transform.m42;
  const ready = dot.style.opacity === "1";
  dotAnimation?.cancel();
  dot.style.transform = `translate(0px, ${toY}px)`;
  dot.style.opacity = "1";
  if (!animate || !ready || reducedMotion.matches || (fromY === toY && fromX === 0)) {
    return;
  }

  const arcWidth = Math.min(10, Math.abs(toY - fromY) * 0.3);
  const frames = Array.from({ length: 17 }, (_, index) => {
    const progress = index / 16;
    const x = fromX * (1 - progress) - 4 * arcWidth * progress * (1 - progress);
    const y = fromY + (toY - fromY) * progress;
    return { transform: `translate(${x}px, ${y}px)` };
  });
  const styles = getComputedStyle(track);
  // CSS minification can convert milliseconds to seconds; Web Animations requires milliseconds.
  const duration = styles.getPropertyValue("--duration-fast").trim();
  dotAnimation = dot.animate(frames, {
    duration: parseFloat(duration) * (duration.endsWith("ms") ? 1 : 1000),
    easing: styles.getPropertyValue("--ease-smooth-out").trim(),
  });
}

function alignDot() {
  const link = document.querySelector<HTMLElement>('[data-toc-track] [aria-current="location"]');
  if (link) {
    moveDot(link, false);
  }
}

function setActive(links: Element[], id: string, animate = true) {
  for (const link of links) {
    const isActive = link.getAttribute("data-toc-link") === id;
    if (isActive) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }

  const desktopNav = document.querySelector("[data-toc-scroll]");
  const activeLink = links.find((link) => link.getAttribute("data-toc-link") === id);
  if (
    desktopNav instanceof HTMLElement &&
    activeLink instanceof HTMLElement &&
    desktopNav.contains(activeLink)
  ) {
    moveDot(activeLink, animate);
    keepActiveLinkVisible(desktopNav, activeLink);
  }
}

let previousActiveId: string | null = null;
let animationFrame = 0;

function updateActiveHeading() {
  if (navigationTimer) {
    return;
  }
  const links = Array.from(document.querySelectorAll("[data-toc-link]"));
  if (!links.length) {
    return;
  }

  const ids = [
    ...new Set(
      links
        .map((link) => link.getAttribute("data-toc-link"))
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const headings = ids
    .map((id) => document.getElementById(id))
    .filter((heading): heading is HTMLElement => Boolean(heading));

  if (!headings.length) {
    return;
  }

  const visibleIds = headings
    .filter((heading) => heading.getBoundingClientRect().top <= getTocActiveOffset(heading))
    .map((heading) => heading.id);
  const isAtPageEnd =
    window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const activeId = resolveActiveTocId(
    headings.map((heading) => heading.id),
    visibleIds,
    isAtPageEnd,
  );

  if (activeId && activeId !== previousActiveId) {
    previousActiveId = activeId;
    setActive(links, activeId);
  }
}

function scheduleUpdate() {
  if (animationFrame) {
    return;
  }
  animationFrame = requestAnimationFrame(() => {
    animationFrame = 0;
    updateActiveHeading();
  });
}

function initialize() {
  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
  }
  clearTimeout(navigationTimer);
  navigationTimer = 0;
  dotAnimation?.cancel();
  resizeObserver?.disconnect();
  tocScrollbar?.destroy();
  tocScrollbar = undefined;
  tocScrollController?.abort();
  tocScrollController = new AbortController();
  const { signal } = tocScrollController;
  const track = document.querySelector("[data-toc-track]");
  const scrollContainer = document.querySelector<HTMLElement>("[data-toc-scroll]");
  const scrollHost = document.querySelector<HTMLElement>("[data-toc-scroll-host]");
  if (track || scrollContainer) {
    resizeObserver = new ResizeObserver(() => {
      alignDot();
      updateTocScrollMask();
      tocScrollbar?.sync(true);
    });
    if (track) {
      resizeObserver.observe(track);
    }
    if (scrollContainer) {
      resizeObserver.observe(scrollContainer);
    }
  }
  if (scrollContainer) {
    scrollContainer.addEventListener("scroll", updateTocScrollMask, {
      passive: true,
      signal,
    });
    tocScrollbar = attachOverlayScrollbar(scrollContainer, {
      host: scrollHost ?? scrollContainer.parentElement,
      maxThumbRatio: 0.4,
    });
  }
  previousActiveId = null;
  renderHighlightBookmarks();
  scheduleUpdate();
}

function finishNavigation() {
  clearTimeout(navigationTimer);
  navigationTimer = 0;
  scheduleUpdate();
}

window.addEventListener(
  "scroll",
  () => {
    if (navigationTimer) {
      clearTimeout(navigationTimer);
      navigationTimer = window.setTimeout(finishNavigation, 150);
    }
    scheduleUpdate();
  },
  { passive: true },
);
document.addEventListener("scrollend", finishNavigation);
window.addEventListener("wheel", finishNavigation, { passive: true });
window.addEventListener("touchstart", finishNavigation, { passive: true });
window.addEventListener("keydown", finishNavigation);
reducedMotion.addEventListener("change", alignDot);
function buildTocAnchor(item: TocItem, baseClass: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.setAttribute("data-astro-reload", "");
  a.setAttribute("data-toc-link", item.id);
  a.setAttribute("data-toc-depth", String(item.depth));
  a.href = `#${item.id}`;
  a.className = item.depth === 3 ? `${baseClass} ml-3` : baseClass;
  a.textContent = item.text;
  return a;
}

function replaceTocNavItems(items: readonly TocItem[]) {
  const desktopTrack = document.querySelector<HTMLElement>("[data-toc-track]");
  if (desktopTrack) {
    const nodes: Node[] = [
      ...desktopTrack.querySelectorAll("[data-toc-dot], [data-toc-link=main-content]"),
    ];
    for (const item of items) {
      nodes.push(
        buildTocAnchor(
          item,
          "toc-link block rounded-[6px] px-2.5 py-[7px] text-[13px] font-medium leading-5 text-ink-500 transition-[color,background-color] duration-(--duration-quick) hover:bg-ink-50 hover:text-ink-800",
        ),
      );
    }
    desktopTrack.replaceChildren(...nodes);
    desktopTrack.hidden = items.length === 0;
  }

  const sheetList = document.querySelector<HTMLElement>("[data-toc-sheet-list]");
  if (sheetList) {
    sheetList.replaceChildren(
      ...sheetList.querySelectorAll("[data-toc-link=main-content]"),
      ...items.map((item) => buildTocAnchor(item, "toc-link")),
    );
    sheetList.hidden = items.length === 0;
  }
}

document.addEventListener("astro:page-load", initialize);
document.addEventListener(POST_CONTENT_CHANGED_EVENT, (event) => {
  const detail = (event as CustomEvent<PostContentChangedDetail>).detail;
  if (!detail) {
    return;
  }
  replaceTocNavItems(detail.tocItems);
  initialize();
});
window.addEventListener(HIGHLIGHTS_CHANGED_EVENT, (event) => {
  const detailPath = (event as CustomEvent<{ path?: string }>).detail?.path;
  if (!detailPath || detailPath === normalizeHighlightPath(activeHighlightPath())) {
    renderHighlightBookmarks();
  }
});
document.addEventListener("astro:before-swap", () => {
  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
  }
  previousActiveId = null;
  clearTimeout(navigationTimer);
  navigationTimer = 0;
  dotAnimation?.cancel();
  resizeObserver?.disconnect();
  tocScrollbar?.destroy();
  tocScrollbar = undefined;
  tocScrollController?.abort();
  tocScrollController = undefined;
});
document.addEventListener("click", (event) => {
  const jumpButton =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-highlight-jump]")
      : null;
  if (jumpButton) {
    const id = jumpButton.dataset.highlightJump;
    const scope = document.querySelector<HTMLElement>("[data-quote-scope]");
    if (id && scope) {
      const marks = scope.querySelectorAll<HTMLElement>(
        `mark[${HIGHLIGHT_ATTR}="${CSS.escape(id)}"]`,
      );
      marks[0]?.scrollIntoView({
        behavior: reducedMotion.matches ? "auto" : "smooth",
        block: "center",
      });
      for (const mark of marks) {
        mark.setAttribute("data-highlight-flash", "");
      }
      window.setTimeout(() => {
        for (const mark of marks) {
          mark.removeAttribute("data-highlight-flash");
        }
      }, 900);
    }
    return;
  }

  const removeButton =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-highlight-remove]")
      : null;
  if (removeButton) {
    const id = removeButton.dataset.highlightRemove;
    if (id) {
      removeHighlights(activeHighlightPath(), [id]);
    }
    return;
  }

  const target = event.target instanceof Element ? event.target.closest("[data-toc-link]") : null;
  if (
    !(target instanceof HTMLAnchorElement) ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const id = target.getAttribute("data-toc-link");
  if (!id || !document.getElementById(id)) {
    return;
  }

  // Keep the clicked destination selected while native smooth scrolling passes other headings.
  clearTimeout(navigationTimer);
  navigationTimer = window.setTimeout(finishNavigation, 150);
  previousActiveId = id;
  setActive(Array.from(document.querySelectorAll("[data-toc-link]")), id, event.detail > 0);
});
initialize();
