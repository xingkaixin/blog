export type ScrollFadeAxis = "x" | "y";

export type ScrollFadeHandle = {
  sync: () => void;
  destroy: () => void;
};

type ScrollFadeOptions = {
  axis?: ScrollFadeAxis;
  shell?: HTMLElement | null;
};

const EDGE_EPSILON = 2;
const DEFAULT_CLEARANCE_PX = 48;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function setArrowState(button: HTMLButtonElement | null, visible: boolean): void {
  if (!button) {
    return;
  }
  button.disabled = !visible;
  button.tabIndex = visible ? 0 : -1;
}

export function attachScrollFade(
  track: HTMLElement,
  options: ScrollFadeOptions = {},
): ScrollFadeHandle {
  const axis = options.axis ?? "x";
  const shell = options.shell ?? null;
  const controller = new AbortController();
  const { signal } = controller;

  const prevButton = shell?.querySelector<HTMLButtonElement>("[data-scroll-fade-prev]") ?? null;
  const nextButton = shell?.querySelector<HTMLButtonElement>("[data-scroll-fade-next]") ?? null;

  const sync = () => {
    if (axis === "x") {
      const moreLeft = track.scrollLeft > EDGE_EPSILON;
      const moreRight = track.scrollLeft + track.clientWidth < track.scrollWidth - EDGE_EPSILON;
      track.toggleAttribute("data-more-left", moreLeft);
      track.toggleAttribute("data-more-right", moreRight);
      shell?.toggleAttribute("data-more-left", moreLeft);
      shell?.toggleAttribute("data-more-right", moreRight);
      setArrowState(prevButton, moreLeft);
      setArrowState(nextButton, moreRight);
      return;
    }

    const moreAbove = track.scrollTop > EDGE_EPSILON;
    const moreBelow = track.scrollTop + track.clientHeight < track.scrollHeight - EDGE_EPSILON;
    track.toggleAttribute("data-more-above", moreAbove);
    track.toggleAttribute("data-more-below", moreBelow);
    shell?.toggleAttribute("data-more-above", moreAbove);
    shell?.toggleAttribute("data-more-below", moreBelow);
  };

  const scrollStep = (direction: -1 | 1) => {
    const step = Math.max(140, Math.round(track.clientWidth * 0.65));
    const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
    if (typeof track.scrollBy === "function") {
      track.scrollBy({ left: direction * step, behavior });
    } else {
      track.scrollLeft += direction * step;
    }
  };

  track.addEventListener("scroll", sync, { passive: true, signal });
  if (axis === "x") {
    track.addEventListener(
      "focusin",
      (event) => {
        if (event.target instanceof HTMLElement && event.target.matches(":focus-visible")) {
          keepItemClearOfFade(track, event.target, DEFAULT_CLEARANCE_PX, "instant");
        }
      },
      { signal },
    );
  }
  prevButton?.addEventListener("click", () => scrollStep(-1), { signal });
  nextButton?.addEventListener("click", () => scrollStep(1), { signal });

  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(sync) : null;
  resizeObserver?.observe(track);
  for (const child of track.children) {
    if (child instanceof HTMLElement) {
      resizeObserver?.observe(child);
    }
  }

  sync();

  return {
    sync,
    destroy() {
      controller.abort();
      resizeObserver?.disconnect();
      track.removeAttribute("data-more-left");
      track.removeAttribute("data-more-right");
      track.removeAttribute("data-more-above");
      track.removeAttribute("data-more-below");
      shell?.removeAttribute("data-more-left");
      shell?.removeAttribute("data-more-right");
      shell?.removeAttribute("data-more-above");
      shell?.removeAttribute("data-more-below");
    },
  };
}

/**
 * Keeps an active chip/tab clear of horizontal scroll-edge fades so the chosen item stays fully visible.
 */
export function keepItemClearOfFade(
  track: HTMLElement,
  item: HTMLElement,
  clearance = DEFAULT_CLEARANCE_PX,
  behaviorOverride?: ScrollBehavior,
): void {
  if (track.scrollWidth <= track.clientWidth + EDGE_EPSILON) {
    return;
  }

  const trackRect = track.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  const leftClear = trackRect.left + clearance;
  const rightClear = trackRect.right - clearance;
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);

  let targetLeft: number | null = null;
  if (itemRect.left < leftClear) {
    targetLeft = Math.max(0, track.scrollLeft - (leftClear - itemRect.left));
  } else if (itemRect.right > rightClear) {
    targetLeft = Math.min(maxScroll, track.scrollLeft + (itemRect.right - rightClear));
  }

  if (targetLeft === null || Math.abs(targetLeft - track.scrollLeft) < 1) {
    return;
  }

  const behavior: ScrollBehavior = behaviorOverride ?? (prefersReducedMotion() ? "auto" : "smooth");
  if (typeof track.scrollTo === "function") {
    track.scrollTo({ left: targetLeft, behavior });
  } else {
    track.scrollLeft = targetLeft;
  }
}

export function mountScrollFades(root: ParentNode = document): () => void {
  const handles: ScrollFadeHandle[] = [];

  for (const track of root.querySelectorAll<HTMLElement>(
    ":is([data-scroll-fade-x], [data-scroll-fade-y]):not([data-scroll-fade-managed])",
  )) {
    const shell = track.closest<HTMLElement>("[data-scroll-fade-shell]");
    const axis = track.hasAttribute("data-scroll-fade-y") ? "y" : "x";
    handles.push(attachScrollFade(track, { axis, shell }));
  }

  return () => {
    for (const handle of handles) {
      handle.destroy();
    }
  };
}
