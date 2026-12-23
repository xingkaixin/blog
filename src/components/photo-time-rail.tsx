import { createMemo, onSettled, createEffect, createSignal } from "solid-js";
import { usePhotoLocale, usePhotoMessages } from "@/hooks/use-photo-messages";
import { formatCaptureMonth } from "@/lib/photo-captured-at";
import type { PhotoPeriod } from "@/lib/photo-catalog";

type PhotoTimeRailProps = {
  periods: PhotoPeriod[];
  activeMonth: string;
  onSelect: (month: string) => void;
};

function pointerRatioFromElement(element: HTMLElement, clientY: number): number {
  const rect = element.getBoundingClientRect();
  if (rect.height <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
}

function periodIndexFromPointer(
  element: HTMLElement,
  clientY: number,
  periodCount: number,
): number {
  if (periodCount <= 1) {
    return 0;
  }
  return Math.round(pointerRatioFromElement(element, clientY) * (periodCount - 1));
}

function releasePointerCaptureSafely(element: HTMLElement, pointerId: number): void {
  if (
    typeof element.hasPointerCapture === "function" &&
    typeof element.releasePointerCapture === "function" &&
    element.hasPointerCapture(pointerId)
  ) {
    try {
      element.releasePointerCapture(pointerId);
    } catch {
      // Ignore synthetic or already-ended pointer captures
    }
  }
}

export function PhotoTimeRail(props: PhotoTimeRailProps) {
  const t = usePhotoMessages();
  const locale = usePhotoLocale();
  let railRef: HTMLDivElement | null = null;
  let markerRef: HTMLSpanElement | null = null;
  let labelPositionRef: HTMLSpanElement | null = null;
  let labelRef: HTMLSpanElement | null = null;
  let previewIndexRef = 0;
  let activePointerIdRef: number | null = null;
  const [scrolling, setScrolling] = createSignal(false);
  const activeIndex = createMemo(() =>
    Math.max(
      0,
      props.periods.findIndex((period) => period.month === props.activeMonth),
    ),
  );

  onSettled(() => {
    let timer = 0;
    const handleScroll = () => {
      setScrolling(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setScrolling(false), 1_000);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", handleScroll);
    };
  });

  const positionIndicators = (ratio: number, targetIndex: number, periods = props.periods) => {
    const rail = railRef;
    const marker = markerRef;
    const labelPosition = labelPositionRef;
    const label = labelRef;
    if (!rail || !marker || !labelPosition || !label || periods.length === 0) {
      return;
    }

    const boundedIndex = Math.min(periods.length - 1, Math.max(0, targetIndex));
    const boundedRatio = Math.min(1, Math.max(0, ratio));
    const travel = Math.max(0, rail.clientHeight - marker.offsetHeight);
    const markerY = boundedRatio * travel;
    const labelY = boundedRatio * rail.clientHeight;

    marker.style.transform = `translate3d(0, ${markerY}px, 0)`;
    labelPosition.style.transform = `translate3d(0, ${labelY}px, 0)`;
    label.textContent = formatCaptureMonth(periods[boundedIndex].month, locale);
    previewIndexRef = boundedIndex;
  };

  const updateVisual = (index: number, periods = props.periods) => {
    if (periods.length === 0) {
      return;
    }
    const boundedIndex = Math.min(periods.length - 1, Math.max(0, index));
    const ratio = periods.length === 1 ? 0 : boundedIndex / (periods.length - 1);
    positionIndicators(ratio, boundedIndex, periods);
  };

  createEffect(
    () => [activeIndex(), props.periods] as const,
    ([index, periods]) => {
      if (activePointerIdRef === null) {
        updateVisual(index, periods);
      }
    },
  );

  onSettled(() => {
    const rail = railRef;
    if (!rail || typeof ResizeObserver !== "function") {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      if (activePointerIdRef === null) {
        updateVisual(previewIndexRef);
      }
    });
    observer.observe(rail);
    return () => observer.disconnect();
  });

  const isPointerCaptured = (element: HTMLElement, pointerId: number): boolean =>
    activePointerIdRef === pointerId ||
    (typeof element.hasPointerCapture === "function" && element.hasPointerCapture(pointerId));

  const updateContinuouslyFromPointer = (
    event: PointerEvent & { currentTarget: HTMLDivElement },
  ) => {
    const ratio = pointerRatioFromElement(event.currentTarget, event.clientY);
    const targetIndex = Math.round(ratio * (props.periods.length - 1));
    positionIndicators(ratio, targetIndex);
  };

  const updateFromPointer = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    updateVisual(periodIndexFromPointer(event.currentTarget, event.clientY, props.periods.length));
  };

  const handlePointerDown = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    activePointerIdRef = event.pointerId;
    if (typeof event.currentTarget.setPointerCapture === "function") {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointer events in tests may not map to an active OS pointer
      }
    }
    event.currentTarget.dataset.dragging = "true";
    updateContinuouslyFromPointer(event);
  };

  const handlePointerMove = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (isPointerCaptured(event.currentTarget, event.pointerId)) {
      updateContinuouslyFromPointer(event);
    } else if (event.pointerType === "mouse") {
      updateFromPointer(event);
    }
  };

  const handlePointerLeave = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!isPointerCaptured(event.currentTarget, event.pointerId)) {
      updateVisual(activeIndex());
    }
  };

  const handlePointerUp = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!isPointerCaptured(event.currentTarget, event.pointerId)) {
      return;
    }
    activePointerIdRef = null;
    const targetIndex = periodIndexFromPointer(
      event.currentTarget,
      event.clientY,
      props.periods.length,
    );
    releasePointerCaptureSafely(event.currentTarget, event.pointerId);
    delete event.currentTarget.dataset.dragging;
    // Flush style so `transition-none` clears before snapping the thumb to the target tick.
    event.currentTarget.getBoundingClientRect();
    updateVisual(targetIndex);
    props.onSelect(props.periods[targetIndex].month);
  };

  const handlePointerCancel = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (activePointerIdRef === event.pointerId) {
      activePointerIdRef = null;
    }
    releasePointerCaptureSafely(event.currentTarget, event.pointerId);
    delete event.currentTarget.dataset.dragging;
    event.currentTarget.getBoundingClientRect();
    updateVisual(activeIndex());
  };

  const handleKeyDown = (event: KeyboardEvent & { currentTarget: HTMLDivElement }) => {
    let nextIndex = activeIndex();
    if (event.key === "ArrowUp") {
      nextIndex -= 1;
    } else if (event.key === "ArrowDown") {
      nextIndex += 1;
    } else if (event.key === "PageUp") {
      nextIndex -= 12;
    } else if (event.key === "PageDown") {
      nextIndex += 12;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = props.periods.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const boundedIndex = Math.min(props.periods.length - 1, Math.max(0, nextIndex));
    updateVisual(boundedIndex);
    props.onSelect(props.periods[boundedIndex].month);
  };

  // 月份按新到旧排列；取反让 ArrowUp（更新的月份）对应更大的 aria-valuenow
  const ariaValue = createMemo(() => props.periods.length - 1 - activeIndex());
  const yearMarkers = createMemo(() =>
    props.periods.filter(
      (period, index) =>
        index === 0 || props.periods[index - 1].month.slice(0, 4) !== period.month.slice(0, 4),
    ),
  );

  return (
    <aside
      aria-label={t.timeline}
      class="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] right-1 top-24 z-10 flex w-8 justify-center md:right-3 md:w-12 lg:bottom-6 lg:right-5"
    >
      <div
        ref={(el) => {
          railRef = el;
        }}
        role="slider"
        tabindex={0}
        aria-label={t.jumpToMonth}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={props.periods.length - 1}
        aria-valuenow={ariaValue()}
        aria-valuetext={formatCaptureMonth(props.periods[activeIndex()].month, locale)}
        data-revealed={scrolling() ? "true" : undefined}
        class="group pointer-events-auto invisible relative h-full w-7 cursor-ns-resize touch-none rounded-full opacity-0 transition-[opacity,visibility] duration-(--duration-fast) ease-(--ease-smooth-out) hover:visible hover:opacity-100 focus-visible:visible focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 data-[dragging=true]:visible data-[dragging=true]:opacity-100 data-[revealed=true]:visible data-[revealed=true]:opacity-100 pointer-coarse:pointer-events-none pointer-coarse:data-[dragging=true]:pointer-events-auto pointer-coarse:data-[revealed=true]:pointer-events-auto md:w-9"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onKeyDown={handleKeyDown}
      >
        <span
          aria-hidden="true"
          class="absolute bottom-1 left-1/2 top-1 w-px -translate-x-1/2 bg-ink-300"
        />
        {props.periods.map((_, index) => (
          <span
            aria-hidden="true"
            class="absolute left-1/2 h-px w-1.5 -translate-x-1/2 bg-ink-400"
            style={{ top: `${(index / (props.periods.length - 1)) * 100}%` }}
          />
        ))}
        {yearMarkers().map((period) => {
          const index = props.periods.indexOf(period);
          return (
            <span
              aria-hidden="true"
              class="absolute right-6 hidden -translate-y-1/2 rounded-full border border-line bg-paper/90 px-1.5 py-0.5 font-mono text-[0.6rem] text-ink-500 shadow-sm backdrop-blur-sm md:block"
              style={{ top: `${(index / (props.periods.length - 1)) * 100}%` }}
            >
              {period.month.slice(0, 4)}
            </span>
          );
        })}
        <span
          ref={(el) => {
            markerRef = el;
          }}
          aria-hidden="true"
          class="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-paper bg-accent shadow-sm transition-transform duration-(--duration-quick) ease-(--ease-smooth-out) will-change-transform group-data-[dragging=true]:transition-none motion-reduce:transition-none"
        />
        <span
          ref={(el) => {
            labelPositionRef = el;
          }}
          aria-hidden="true"
          class="absolute right-full top-0 mr-2 opacity-0 transition-[transform,opacity] duration-(--duration-quick) ease-(--ease-smooth-out) group-focus-within:opacity-100 group-hover:opacity-100 group-data-[dragging=true]:opacity-100 group-data-[dragging=true]:transition-opacity group-data-[revealed=true]:opacity-100 motion-reduce:transition-opacity"
        >
          <span
            ref={(el) => {
              labelRef = el;
            }}
            class="block -translate-y-1/2 whitespace-nowrap rounded-full border border-line bg-paper/95 px-2.5 py-1 font-mono text-[0.65rem] text-ink-700 shadow-sm backdrop-blur"
          />
        </span>
      </div>
    </aside>
  );
}
