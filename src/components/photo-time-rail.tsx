import { createMemo, onSettled, createEffect, createSignal } from "solid-js";
import { usePhotoLocale, usePhotoMessages } from "@/hooks/use-photo-messages";
import { formatCaptureMonth } from "@/lib/photo-captured-at";
import type { PhotoPeriod } from "@/lib/photo-catalog";

type PhotoTimeRailProps = {
  periods: PhotoPeriod[];
  activeMonth: string;
  albumId?: string | null;
  onSelect: (month: string) => void;
};

const DOCK_RADIUS_PX = 90;
const TICK_REST_PX = 6;
const TICK_ACTIVE_PX = 11;
const TICK_DOCK_GROWTH_PX = 18;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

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
  let labelMonthRef: HTMLSpanElement | null = null;
  let labelCountRef: HTMLSpanElement | null = null;
  const tickRefs: (HTMLSpanElement | null)[] = [];
  let previewIndexRef = 0;
  let pointerYRef: number | null = null;
  let activePointerIdRef: number | null = null;
  const [scrolling, setScrolling] = createSignal(false);
  const activeIndex = createMemo(() =>
    Math.max(
      0,
      props.periods.findIndex((period) => period.month === props.activeMonth),
    ),
  );

  const periodCount = (period: PhotoPeriod, albumId = props.albumId): number =>
    albumId ? (period.albumCounts[albumId] ?? 0) : period.count;

  const applyDockMagnification = (
    pointerY: number | null,
    highlightIndex: number,
    periods = props.periods,
  ) => {
    const rail = railRef;
    if (!rail || periods.length === 0) {
      return;
    }
    const reduced = prefersReducedMotion();
    const rect = pointerY !== null && !reduced ? rail.getBoundingClientRect() : null;
    const denom = Math.max(1, periods.length - 1);

    for (let i = 0; i < periods.length; i += 1) {
      const tick = tickRefs[i];
      if (!tick) {
        continue;
      }
      if (rect && pointerY !== null && rect.height > 0) {
        const tickY = rect.top + (i / denom) * rect.height;
        const k = Math.max(0, 1 - Math.abs(pointerY - tickY) / DOCK_RADIUS_PX);
        const width = TICK_REST_PX + TICK_DOCK_GROWTH_PX * Math.pow(k, 1.6);
        tick.style.width = `${width.toFixed(1)}px`;
      } else {
        tick.style.width = `${i === highlightIndex ? TICK_ACTIVE_PX : TICK_REST_PX}px`;
      }
    }
  };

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

  const positionIndicators = (
    ratio: number,
    targetIndex: number,
    periods = props.periods,
    albumId = props.albumId,
  ) => {
    const rail = railRef;
    const marker = markerRef;
    const labelPosition = labelPositionRef;
    const labelMonth = labelMonthRef;
    const labelCount = labelCountRef;
    if (!rail || !marker || !labelPosition || !labelMonth || !labelCount || periods.length === 0) {
      return;
    }

    const boundedIndex = Math.min(periods.length - 1, Math.max(0, targetIndex));
    const boundedRatio = Math.min(1, Math.max(0, ratio));
    const travel = Math.max(0, rail.clientHeight - marker.offsetHeight);
    const markerY = boundedRatio * travel;
    const labelY = Math.max(18, Math.min(rail.clientHeight - 18, boundedRatio * rail.clientHeight));
    const period = periods[boundedIndex];

    marker.style.transform = `translate3d(0, ${markerY}px, 0)`;
    labelPosition.style.transform = `translate3d(0, ${labelY}px, 0)`;
    labelMonth.textContent = formatCaptureMonth(period.month, locale);
    const count = periodCount(period, albumId);
    labelCount.textContent = count > 0 ? t.photos(count) : "";
    previewIndexRef = boundedIndex;
    applyDockMagnification(pointerYRef, boundedIndex, periods);
  };

  const updateVisual = (index: number, periods = props.periods, albumId = props.albumId) => {
    if (periods.length === 0) {
      return;
    }
    const boundedIndex = Math.min(periods.length - 1, Math.max(0, index));
    const ratio = periods.length === 1 ? 0 : boundedIndex / (periods.length - 1);
    positionIndicators(ratio, boundedIndex, periods, albumId);
  };

  createEffect(
    () => [activeIndex(), props.periods, props.albumId] as const,
    ([index, periods, albumId]) => {
      tickRefs.length = periods.length;
      if (activePointerIdRef === null) {
        updateVisual(index, periods, albumId);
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
    pointerYRef = event.pointerType === "mouse" ? event.clientY : null;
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
      pointerYRef = event.pointerType === "mouse" ? event.clientY : null;
      updateContinuouslyFromPointer(event);
    } else if (event.pointerType === "mouse") {
      pointerYRef = event.clientY;
      updateFromPointer(event);
    }
  };

  const handlePointerLeave = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!isPointerCaptured(event.currentTarget, event.pointerId)) {
      pointerYRef = null;
      updateVisual(activeIndex());
    }
  };

  const handlePointerUp = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (!isPointerCaptured(event.currentTarget, event.pointerId)) {
      return;
    }
    activePointerIdRef = null;
    pointerYRef = null;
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
    pointerYRef = null;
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
      class="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] right-1.5 top-24 z-10 flex w-9 justify-center md:right-4 md:w-12 lg:bottom-6 lg:right-6"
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
        class="group pointer-events-auto invisible relative h-full w-8 cursor-ns-resize touch-none rounded-full opacity-0 transition-[opacity,visibility] duration-(--duration-fast) ease-(--ease-smooth-out) hover:visible hover:opacity-100 focus-visible:visible focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 data-[dragging=true]:visible data-[dragging=true]:opacity-100 data-[revealed=true]:visible data-[revealed=true]:opacity-100 pointer-coarse:pointer-events-none pointer-coarse:data-[dragging=true]:pointer-events-auto pointer-coarse:data-[revealed=true]:pointer-events-auto md:w-10"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onKeyDown={handleKeyDown}
      >
        <span aria-hidden="true" class="absolute bottom-1 right-2.5 top-1 w-px bg-ink-200/70" />
        {props.periods.map((_, index) => (
          <span
            ref={(el) => {
              tickRefs[index] = el;
            }}
            aria-hidden="true"
            class={[
              "absolute right-1.5 h-[3px] -translate-y-1/2 rounded-full transition-[width,background-color] duration-120 ease-(--ease-smooth-out) motion-reduce:transition-none",
              index === activeIndex() ? "bg-accent" : "bg-ink-800/25",
            ]}
            style={{
              top: `${(index / (props.periods.length - 1)) * 100}%`,
              width: `${index === activeIndex() ? TICK_ACTIVE_PX : TICK_REST_PX}px`,
            }}
          />
        ))}
        {yearMarkers().map((period) => {
          const index = props.periods.indexOf(period);
          return (
            <span
              aria-hidden="true"
              class="absolute right-8 hidden -translate-y-1/2 rounded-full border border-line bg-paper/90 px-1.5 py-0.5 font-mono text-[0.6rem] tabular-nums text-ink-500 shadow-sm backdrop-blur-sm md:block"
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
          class="pointer-events-none absolute right-[7px] top-0 h-2.5 w-2.5 rounded-full border-2 border-paper bg-accent shadow-sm transition-transform duration-(--duration-quick) ease-(--ease-smooth-out) will-change-transform group-data-[dragging=true]:transition-none motion-reduce:transition-none"
        />
        <span
          ref={(el) => {
            labelPositionRef = el;
          }}
          aria-hidden="true"
          class="pointer-events-none absolute right-full top-0 mr-2.5 opacity-0 transition-[transform,opacity] duration-140 ease-(--ease-smooth-out) group-focus-within:opacity-100 group-hover:opacity-100 group-data-[dragging=true]:opacity-100 group-data-[dragging=true]:transition-opacity group-data-[revealed=true]:opacity-100 motion-reduce:transition-none"
        >
          <span class="inline-flex -translate-y-1/2 items-baseline gap-1.5 whitespace-nowrap rounded-full bg-ink-800 px-3 py-1.5 font-sans text-xs font-semibold tabular-nums text-paper shadow-[0_8px_22px_-8px_rgba(15,30,44,0.45)]">
            <span
              ref={(el) => {
                labelMonthRef = el;
              }}
            />
            <span
              ref={(el) => {
                labelCountRef = el;
              }}
              class="font-mono text-[11px] font-normal opacity-75 empty:hidden"
            />
          </span>
        </span>
      </div>
    </aside>
  );
}
