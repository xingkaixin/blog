import { onSettled, createEffect, createSignal } from "solid-js";
import {
  createDualEdgePill,
  getCssEasing,
  isDesktopViewport,
  measurePillBox,
  prefersReducedMotion,
  type DualEdgePillController,
  type PillBox,
} from "./spring-motion";

export { getCssEasing, isDesktopViewport, prefersReducedMotion, type PillBox };

type UseSlidingPillOptions<K extends string> = {
  initialKey?: K | null;
  enabled?: boolean;
};

export function useSlidingPill<K extends string>(
  activeKey: () => K | null,
  options?: UseSlidingPillOptions<K>,
) {
  const enabled = options?.enabled ?? true;
  const initialKey = options?.initialKey ?? null;
  const trackRef = { current: null as HTMLDivElement | null };
  const pillRef = { current: null as HTMLSpanElement | null };
  const buttons = new Map<K, HTMLButtonElement>();

  let controllerRef: DualEdgePillController | null = null;
  let controllerPillRef: HTMLSpanElement | null = null;
  let initializedRef = false;
  const [ready, setReady] = createSignal(false);

  const destroyController = () => {
    controllerRef?.destroy();
    controllerRef = null;
    controllerPillRef = null;
  };

  const syncPill = (key: K | null, animate: boolean, overrideStartKey?: K | null) => {
    const track = trackRef.current;
    const pill = pillRef.current;
    if (!track || !pill) {
      return;
    }

    if (controllerPillRef !== pill) {
      controllerRef?.destroy();
      controllerRef = createDualEdgePill(pill);
      controllerPillRef = pill;
    }

    const activeButton = key !== null ? (buttons.get(key) ?? null) : null;
    const nextBox = activeButton ? measurePillBox(activeButton, track) : null;
    const trackRect = track.getBoundingClientRect();
    if (trackRect.width > 0 && trackRect.height > 0) {
      setReady((current) => (current ? current : true));
    }

    let overrideStartBox: PillBox | null | undefined;
    if (overrideStartKey !== undefined && overrideStartKey !== null && overrideStartKey !== key) {
      const startButton = buttons.get(overrideStartKey) ?? null;
      overrideStartBox = startButton ? measurePillBox(startButton, track) : null;
    }

    controllerRef?.sync(nextBox, animate, overrideStartBox);
  };

  createEffect(activeKey, (key) => {
    if (!initializedRef) {
      initializedRef = true;
      const shouldAnimateInitial = enabled && initialKey !== null && initialKey !== key;
      syncPill(key, shouldAnimateInitial, shouldAnimateInitial ? initialKey : undefined);
      return;
    }
    syncPill(key, enabled);
  });

  onSettled(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver !== "function") {
      return destroyController;
    }
    const observer = new ResizeObserver(() => {
      syncPill(activeKey(), false);
    });
    observer.observe(track);
    for (const button of buttons.values()) {
      observer.observe(button);
    }
    return () => {
      observer.disconnect();
      destroyController();
    };
  });

  const registerButton = (key: K) => (node: HTMLButtonElement) => {
    buttons.set(key, node);
  };
  return { trackRef, pillRef, registerButton, ready };
}
