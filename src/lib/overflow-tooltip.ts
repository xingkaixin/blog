const OPEN_DELAY_MS = 350;
const WARM_WINDOW_MS = 400;
const VIEWPORT_PADDING = 12;
const OFFSET_Y = 8;

function isElementTruncated(target: HTMLElement): boolean {
  const collapsedLabel = target.querySelector<HTMLElement>("[data-collapsed-label]");
  if (collapsedLabel && collapsedLabel.offsetWidth === 0) {
    return true;
  }

  if (target.hasAttribute("data-overflow-tooltip-force")) {
    return true;
  }

  const midHead = target.querySelector<HTMLElement>("[data-mid-head]");
  if (midHead) {
    const midTail = target.querySelector<HTMLElement>("[data-mid-tail]");
    return (
      midHead.scrollWidth > midHead.clientWidth + 1 ||
      (midTail !== null && midTail.scrollWidth > midTail.clientWidth + 1)
    );
  }

  return (
    target.scrollWidth > target.clientWidth + 1 || target.scrollHeight > target.clientHeight + 1
  );
}

function readTooltipText(target: HTMLElement): string {
  const explicit = target.dataset.overflowTooltipText?.trim();
  if (explicit) {
    return explicit;
  }
  const aria = target.getAttribute("aria-label")?.trim();
  if (aria && target.querySelector("[data-collapsed-label]")) {
    return aria;
  }
  return (target.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function installOverflowTooltip(): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  let tooltip: HTMLDivElement | null = null;
  let activeTarget: HTMLElement | null = null;
  let openTimer = 0;
  let warmTimer = 0;
  let warm = false;

  const ensureTooltip = (): HTMLDivElement => {
    if (tooltip && tooltip.isConnected) {
      return tooltip;
    }
    tooltip = document.createElement("div");
    tooltip.className = "overflow-tooltip";
    tooltip.setAttribute("role", "presentation");
    tooltip.setAttribute("aria-hidden", "true");
    tooltip.hidden = true;
    document.body.append(tooltip);
    return tooltip;
  };

  const hide = (coolImmediately = false) => {
    clearTimeout(openTimer);
    openTimer = 0;
    activeTarget = null;
    if (tooltip) {
      tooltip.classList.remove("is-visible", "is-below");
      tooltip.hidden = true;
    }
    clearTimeout(warmTimer);
    if (coolImmediately) {
      warm = false;
      warmTimer = 0;
    } else if (warm) {
      warmTimer = window.setTimeout(() => {
        warm = false;
        warmTimer = 0;
      }, WARM_WINDOW_MS);
    }
  };

  const show = (target: HTMLElement) => {
    if (!target.isConnected || !isElementTruncated(target)) {
      hide();
      return;
    }

    const text = readTooltipText(target);
    if (!text) {
      hide();
      return;
    }

    const el = ensureTooltip();
    el.textContent = text;
    el.classList.toggle("overflow-tooltip-mono", target.dataset.overflowTooltip === "mono");
    el.classList.remove("is-visible", "is-below");
    el.style.left = "0px";
    el.style.top = "0px";
    el.hidden = false;

    const targetRect = target.getBoundingClientRect();
    const tipRect = el.getBoundingClientRect();
    const maxLeft = Math.max(
      VIEWPORT_PADDING,
      window.innerWidth - tipRect.width - VIEWPORT_PADDING,
    );
    const left = Math.max(VIEWPORT_PADDING, Math.min(targetRect.left, maxLeft));

    let top = targetRect.top - tipRect.height - OFFSET_Y;
    let below = false;
    if (top < VIEWPORT_PADDING) {
      top = Math.min(
        window.innerHeight - tipRect.height - VIEWPORT_PADDING,
        targetRect.bottom + OFFSET_Y,
      );
      below = true;
    }

    const arrowX = Math.max(12, Math.min(targetRect.left - left + 16, tipRect.width - 18));
    el.style.setProperty("--arrow-x", `${arrowX}px`);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.classList.toggle("is-below", below);
    el.classList.add("is-visible");
    warm = true;
  };

  const triggerTarget = (target: HTMLElement, immediate: boolean) => {
    if (target === activeTarget && tooltip && !tooltip.hidden) {
      return;
    }
    if (!isElementTruncated(target)) {
      hide();
      return;
    }

    clearTimeout(openTimer);
    clearTimeout(warmTimer);
    activeTarget = target;

    if (immediate || warm) {
      show(target);
      return;
    }

    openTimer = window.setTimeout(() => {
      openTimer = 0;
      if (activeTarget === target) {
        show(target);
      }
    }, OPEN_DELAY_MS);
  };

  document.addEventListener(
    "pointerover",
    (event) => {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) {
        return;
      }
      const target = event.target.closest<HTMLElement>("[data-overflow-tooltip]");
      if (!target || target === activeTarget) {
        return;
      }
      triggerTarget(target, false);
    },
    { signal },
  );

  document.addEventListener(
    "pointerout",
    (event) => {
      if (!activeTarget || !(event.target instanceof Element)) {
        return;
      }
      const leaving = event.target.closest<HTMLElement>("[data-overflow-tooltip]");
      if (leaving !== activeTarget) {
        return;
      }
      const entering =
        event.relatedTarget instanceof Element
          ? event.relatedTarget.closest<HTMLElement>("[data-overflow-tooltip]")
          : null;
      if (entering === activeTarget) {
        return;
      }
      hide();
    },
    { signal },
  );

  document.addEventListener(
    "focusin",
    (event) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches(":focus-visible")) {
        return;
      }
      const target =
        event.target.closest<HTMLElement>("[data-overflow-tooltip]") ??
        event.target.querySelector<HTMLElement>("[data-overflow-tooltip]");
      if (target) {
        triggerTarget(target, true);
      }
    },
    { signal },
  );

  document.addEventListener(
    "focusout",
    () => {
      if (activeTarget) {
        hide(true);
      }
    },
    { signal },
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && activeTarget) {
        hide(true);
      }
    },
    { signal },
  );

  // Strip browser-inserted newlines when copying across flex-split middle-ellipsis spans.
  document.addEventListener(
    "copy",
    (event) => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
        return;
      }
      const container = selection.getRangeAt(0).commonAncestorContainer;
      const element = container instanceof Element ? container : container.parentElement;
      if (!element?.closest("[data-mid-ellipsis]")) {
        return;
      }
      const selected = selection.toString();
      if (!selected.includes("\n") && !selected.includes("\r")) {
        return;
      }
      event.clipboardData?.setData("text/plain", selected.replace(/\r?\n/g, ""));
      event.preventDefault();
    },
    { signal },
  );

  window.addEventListener("scroll", () => hide(true), { capture: true, passive: true, signal });
  window.addEventListener("resize", () => hide(true), { passive: true, signal });
  document.addEventListener("astro:before-swap", () => hide(true), { signal });

  return () => {
    hide(true);
    controller.abort();
    tooltip?.remove();
    tooltip = null;
  };
}
