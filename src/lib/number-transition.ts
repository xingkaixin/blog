export type NumberTransitionHandle = {
  update: (nextText: string, direction?: number) => void;
  destroy: () => void;
};

const EASE_OUT = "cubic-bezier(0, 0, 0.2, 1)";
const EASE_STANDARD = "cubic-bezier(0.4, 0, 0.2, 1)";
const EASE_SMOOTH_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_ODOMETER = "cubic-bezier(0.22, 1.18, 0.36, 1)";

const SLOT_LINE_HEIGHT_EM = 1.25;

function shouldSkipMotion(): boolean {
  if (typeof document !== "undefined" && document.hidden) {
    return true;
  }
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function canWebAnimate(element: Element): boolean {
  return typeof element.animate === "function";
}

function cancelAnimations(animations: readonly Animation[]): void {
  for (const animation of animations) {
    try {
      animation.cancel();
    } catch {
      // Ignore already-finished animations
    }
  }
}

type OdometerPart = {
  key: string;
  char: string;
  isDigit: boolean;
  order: number;
};

function parseNumericParts(value: string): OdometerPart[] {
  const dotIndex = value.indexOf(".");
  const intPart = dotIndex === -1 ? value : value.slice(0, dotIndex);
  const fracPart = dotIndex === -1 ? "" : value.slice(dotIndex + 1);
  const parts: OdometerPart[] = [];

  for (let i = 0; i < intPart.length; i += 1) {
    const ch = intPart[i];
    const placeFromRight = intPart.length - 1 - i;
    parts.push({
      key: `i-${placeFromRight}`,
      char: ch,
      isDigit: ch >= "0" && ch <= "9",
      order: placeFromRight + fracPart.length,
    });
  }

  if (dotIndex !== -1) {
    parts.push({ key: "dot", char: ".", isDigit: false, order: -1 });
  }

  for (let i = 0; i < fracPart.length; i += 1) {
    const ch = fracPart[i];
    parts.push({
      key: `f-${i}`,
      char: ch,
      isDigit: ch >= "0" && ch <= "9",
      order: fracPart.length - 1 - i,
    });
  }

  return parts;
}

type OdometerSlot = {
  element: HTMLSpanElement;
  reel: HTMLSpanElement | null;
  digit: number;
  char: string;
};

/**
 * 逐位滚动（Odometer）：仅滚动变化的数位，符号/小数点静止，新增或消失高位平滑过渡宽度。
 * 视觉轨道标记 aria-hidden，独立 .sr-only 文本保证读屏与复制都拿到纯数值。
 */
export function createOdometer(target: HTMLElement, initialText: string): NumberTransitionHandle {
  let currentText = initialText;
  let disposed = false;
  const slots = new Map<string, OdometerSlot>();
  const pendingRemovals = new Set<number>();
  const charWidths = new Map<string, number>();

  const measureChar = (ch: string): number => {
    const probe = document.createElement("span");
    const style = getComputedStyle(target);
    probe.textContent = ch;
    probe.style.cssText =
      `position:fixed;visibility:hidden;pointer-events:none;white-space:pre;` +
      `font-family:${style.fontFamily};font-size:${style.fontSize};font-weight:${style.fontWeight};` +
      `line-height:${SLOT_LINE_HEIGHT_EM};font-variant-numeric:proportional-nums;`;
    document.body.append(probe);
    const width = Math.ceil(probe.getBoundingClientRect().width);
    probe.remove();
    if (width > 0) {
      return width + 1;
    }
    return ch === "." ? 6 : 12;
  };

  const widthOf = (ch: string): number => {
    const cached = charWidths.get(ch);
    if (cached !== undefined) {
      return cached;
    }
    const measured = measureChar(ch);
    charWidths.set(ch, measured);
    return measured;
  };

  const refreshCharWidths = () => {
    if (disposed || !target.isConnected) {
      return;
    }
    charWidths.clear();
    for (const slot of slots.values()) {
      if (slot.element.style.opacity !== "0") {
        slot.element.style.width = `${widthOf(slot.char)}px`;
      }
    }
  };

  target.classList.add("num-odo");
  const srValue = document.createElement("span");
  srValue.className = "sr-only";
  srValue.textContent = initialText;
  target.replaceChildren(srValue);

  const buildSlot = (part: OdometerPart, fromZeroWidth: boolean): OdometerSlot => {
    const element = document.createElement("span");
    element.className = part.isDigit ? "num-odo-slot is-digit" : "num-odo-slot";
    element.setAttribute("aria-hidden", "true");
    element.style.width = fromZeroWidth ? "0px" : `${widthOf(part.char)}px`;
    element.style.opacity = fromZeroWidth ? "0" : "1";

    let reel: HTMLSpanElement | null = null;
    let digit = -1;

    if (part.isDigit) {
      reel = document.createElement("span");
      reel.className = "num-odo-reel";
      // 3 段 0..9（中段 10..19 为停靠区），向任意方向滚动不超过一圈都不会越界。
      for (let i = 0; i < 30; i += 1) {
        const cell = document.createElement("span");
        cell.textContent = String(i % 10);
        reel.append(cell);
      }
      digit = Number(part.char);
      reel.style.transform = `translate3d(0, ${-(10 + digit) * SLOT_LINE_HEIGHT_EM}em, 0)`;
      element.append(reel);
    } else {
      const sep = document.createElement("span");
      sep.className = "num-odo-sep";
      sep.textContent = part.char;
      element.append(sep);
    }

    return { element, reel, digit, char: part.char };
  };

  for (const part of parseNumericParts(initialText)) {
    const slot = buildSlot(part, false);
    slots.set(part.key, slot);
    target.append(slot.element);
  }

  void document.fonts?.ready.then(refreshCharWidths);

  return {
    update(nextText, directionOverride) {
      if (disposed || nextText === currentText) {
        return;
      }

      const prevNum = Number.parseFloat(currentText);
      const nextNum = Number.parseFloat(nextText);
      const dir =
        directionOverride !== undefined
          ? Math.sign(directionOverride) || 1
          : Number.isFinite(prevNum) && Number.isFinite(nextNum)
            ? nextNum >= prevNum
              ? 1
              : -1
            : 1;

      currentText = nextText;
      srValue.textContent = nextText;

      const skip = shouldSkipMotion() || !canWebAnimate(target);
      const nextParts = parseNumericParts(nextText);
      const nextKeys = new Set(nextParts.map((part) => part.key));

      for (const [key, slot] of slots.entries()) {
        if (nextKeys.has(key)) {
          continue;
        }
        slots.delete(key);
        if (skip) {
          slot.element.remove();
        } else {
          slot.element.dataset.leaving = "";
          slot.element.style.width = "0px";
          slot.element.style.opacity = "0";
          const timer = window.setTimeout(() => {
            pendingRemovals.delete(timer);
            slot.element.remove();
          }, 380);
          pendingRemovals.add(timer);
        }
      }

      let cursor = srValue.nextSibling;
      for (const part of nextParts) {
        let slot = slots.get(part.key);
        if (!slot) {
          slot = buildSlot(part, !skip);
          slots.set(part.key, slot);
          target.insertBefore(slot.element, cursor);
          if (!skip) {
            void slot.element.getBoundingClientRect();
            slot.element.style.width = `${widthOf(part.char)}px`;
            slot.element.style.opacity = "1";
          }
        } else {
          if (slot.element !== cursor) {
            target.insertBefore(slot.element, cursor);
          }
          slot.char = part.char;
          slot.element.style.width = `${widthOf(part.char)}px`;
          slot.element.style.opacity = "1";

          if (part.isDigit && slot.reel) {
            const oldDigit = slot.digit;
            const newDigit = Number(part.char);
            if (oldDigit !== newDigit) {
              slot.digit = newDigit;
              const reel = slot.reel;
              const restTransform = `translate3d(0, ${-(10 + newDigit) * SLOT_LINE_HEIGHT_EM}em, 0)`;
              if (skip) {
                cancelAnimations(reel.getAnimations?.() ?? []);
                reel.style.transform = restTransform;
              } else {
                const steps =
                  dir > 0 ? (newDigit - oldDigit + 10) % 10 : (oldDigit - newDigit + 10) % 10;
                const targetIdx = dir > 0 ? 10 + oldDigit + steps : 10 + oldDigit - steps;
                const fromY = -(10 + oldDigit) * SLOT_LINE_HEIGHT_EM;
                const toY = -targetIdx * SLOT_LINE_HEIGHT_EM;
                cancelAnimations(reel.getAnimations?.() ?? []);
                const anim = reel.animate(
                  [
                    { transform: `translate3d(0, ${fromY}em, 0)` },
                    { transform: `translate3d(0, ${toY}em, 0)` },
                  ],
                  {
                    duration: 460,
                    delay: Math.max(0, part.order) * 40,
                    easing: EASE_ODOMETER,
                    fill: "forwards",
                  },
                );
                const activeSlot = slot;
                void anim.finished
                  .then(() => {
                    anim.cancel();
                    if (!disposed && activeSlot.digit === newDigit) {
                      reel.style.transform = restTransform;
                    }
                  })
                  .catch(() => {});
              }
            }
          }
        }
        cursor = slot.element.nextSibling;
      }
    },

    destroy() {
      disposed = true;
      for (const timer of pendingRemovals) {
        clearTimeout(timer);
      }
      pendingRemovals.clear();
      for (const slot of slots.values()) {
        if (slot.reel) {
          cancelAnimations(slot.reel.getAnimations?.() ?? []);
        }
      }
      slots.clear();
      target.classList.remove("num-odo");
      target.textContent = currentText;
    },
  };
}

/**
 * 上下滑动（Slide）：常态仅保留纯文本节点；变化时临时生成离场虚影并平滑过渡宽度，
 * 中途再次触发会立即打断并直奔最新值。
 */
export function createSlideNumber(
  target: HTMLElement,
  initialText?: string,
): NumberTransitionHandle {
  let currentText = initialText ?? target.textContent ?? "";
  let activeAnims: Animation[] = [];
  let leavingGhost: HTMLSpanElement | null = null;
  let widthTimer = 0;

  if (initialText !== undefined) {
    target.textContent = initialText;
  }
  target.classList.add("num-slide");

  const cleanup = () => {
    clearTimeout(widthTimer);
    widthTimer = 0;
    cancelAnimations(activeAnims);
    activeAnims = [];
    leavingGhost?.remove();
    leavingGhost = null;
    target.style.removeProperty("width");
  };

  return {
    update(nextText, direction = 1) {
      if (nextText === currentText) {
        return;
      }
      const prevText = currentText;
      currentText = nextText;

      cleanup();

      if (shouldSkipMotion() || !canWebAnimate(target)) {
        target.textContent = nextText;
        return;
      }

      const prevWidth = target.getBoundingClientRect().width;
      const entering = document.createElement("span");
      entering.className = "num-slide-active";
      entering.textContent = nextText;
      target.replaceChildren(entering);
      const nextWidth = entering.getBoundingClientRect().width;

      if (prevWidth > 0 && nextWidth > 0 && Math.abs(nextWidth - prevWidth) > 0.5) {
        target.style.width = `${prevWidth}px`;
        void target.getBoundingClientRect();
        target.style.width = `${nextWidth}px`;
      }

      // 通过 attr(data-ghost) 绘制离场旧值，不注入文本节点，保证 textContent、选区复制与读屏始终只有新值。
      const ghost = document.createElement("span");
      ghost.className = "num-slide-ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.dataset.ghost = prevText;
      target.append(ghost);
      leavingGhost = ghost;

      const shift = direction >= 0 ? -70 : 70;
      const outAnim = ghost.animate(
        [
          { transform: "translate3d(0, 0, 0)", opacity: 1, filter: "blur(0px)" },
          { transform: `translate3d(0, ${shift}%, 0)`, opacity: 0, filter: "blur(2px)" },
        ],
        { duration: 220, easing: EASE_STANDARD, fill: "forwards" },
      );
      const inAnim = entering.animate(
        [
          { transform: `translate3d(0, ${-shift}%, 0)`, opacity: 0, filter: "blur(2px)" },
          { transform: "translate3d(0, 0, 0)", opacity: 1, filter: "blur(0px)" },
        ],
        { duration: 260, easing: EASE_SMOOTH_OUT, fill: "both" },
      );

      activeAnims = [outAnim, inAnim];
      void Promise.allSettled([outAnim.finished, inAnim.finished]).then(() => {
        if (leavingGhost !== ghost) {
          return;
        }
        ghost.remove();
        leavingGhost = null;
        activeAnims = [];
        target.style.removeProperty("width");
        target.textContent = currentText;
      });
      widthTimer = window.setTimeout(() => {
        if (leavingGhost === ghost) {
          cleanup();
          target.textContent = currentText;
        }
      }, 340);
    },

    destroy() {
      cleanup();
      target.classList.remove("num-slide");
      target.textContent = currentText;
    },
  };
}

/**
 * 模糊切换（Blur Morph）：用于单位或格式改变的数值（如 1,580 words ↔ 3,120 chars）。
 * 常态保持纯文本，仅在过渡期间挂载离场虚影并缓动容器宽度。
 */
export function createBlurMorph(target: HTMLElement): NumberTransitionHandle {
  let currentText = target.textContent ?? "";
  let activeAnims: Animation[] = [];
  let leavingGhost: HTMLSpanElement | null = null;
  let settleTimer = 0;

  target.classList.add("num-morph");

  const cleanup = () => {
    clearTimeout(settleTimer);
    settleTimer = 0;
    cancelAnimations(activeAnims);
    activeAnims = [];
    leavingGhost?.remove();
    leavingGhost = null;
    target.style.removeProperty("width");
  };

  return {
    update(nextText) {
      if (nextText === currentText) {
        return;
      }
      const prevText = currentText;
      currentText = nextText;

      cleanup();

      if (shouldSkipMotion() || !canWebAnimate(target)) {
        target.textContent = nextText;
        return;
      }

      const prevWidth = target.getBoundingClientRect().width;
      const entering = document.createElement("span");
      entering.className = "num-morph-active";
      entering.textContent = nextText;
      target.replaceChildren(entering);
      const nextWidth = entering.getBoundingClientRect().width;

      if (prevWidth > 0 && nextWidth > 0 && Math.abs(nextWidth - prevWidth) > 0.5) {
        target.style.width = `${prevWidth}px`;
        void target.getBoundingClientRect();
        target.style.width = `${nextWidth}px`;
      }

      const ghost = document.createElement("span");
      ghost.className = "num-morph-ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.dataset.ghost = prevText;
      target.append(ghost);
      leavingGhost = ghost;

      const outAnim = ghost.animate(
        [
          { opacity: 1, filter: "blur(0px)", transform: "scale(1)" },
          { opacity: 0, filter: "blur(5px)", transform: "scale(0.94)" },
        ],
        { duration: 240, easing: EASE_OUT, fill: "forwards" },
      );
      const inAnim = entering.animate(
        [
          { opacity: 0, filter: "blur(5px)", transform: "scale(1.06)" },
          { opacity: 1, filter: "blur(0px)", transform: "scale(1)" },
        ],
        { duration: 260, delay: 110, easing: EASE_OUT, fill: "both" },
      );

      activeAnims = [outAnim, inAnim];
      void Promise.allSettled([outAnim.finished, inAnim.finished]).then(() => {
        if (leavingGhost !== ghost) {
          return;
        }
        ghost.remove();
        leavingGhost = null;
        activeAnims = [];
        target.style.removeProperty("width");
        target.textContent = currentText;
      });
      settleTimer = window.setTimeout(() => {
        if (leavingGhost === ghost) {
          cleanup();
          target.textContent = currentText;
        }
      }, 460);
    },

    destroy() {
      cleanup();
      target.classList.remove("num-morph");
      target.textContent = currentText;
    },
  };
}

/**
 * 轻量弹跳（Pop）：用于集章解锁等用户主动触发的即时计数反馈。
 */
export function popNumber(target: HTMLElement, peakScale = 1.21): void {
  if (shouldSkipMotion() || !canWebAnimate(target)) {
    return;
  }
  cancelAnimations(target.getAnimations?.() ?? []);
  target.animate(
    [
      { transform: "scale(1)" },
      { transform: `scale(${peakScale})`, color: "var(--accent)", offset: 0.3 },
      { transform: "scale(0.96)", offset: 0.68 },
      { transform: "scale(1)" },
    ],
    { duration: 420, easing: EASE_SMOOTH_OUT },
  );
}
