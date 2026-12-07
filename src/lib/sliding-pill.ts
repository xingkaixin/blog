import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
  activeKey: K | null,
  options?: UseSlidingPillOptions<K>,
) {
  const enabled = options?.enabled ?? true;
  const initialKey = options?.initialKey ?? null;
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const buttonsRef = useRef(new Map<K, HTMLButtonElement>());
  const refCallbacksRef = useRef(new Map<K, (node: HTMLButtonElement | null) => void>());
  const activeKeyRef = useRef(activeKey);
  const controllerRef = useRef<DualEdgePillController | null>(null);
  const controllerPillRef = useRef<HTMLSpanElement | null>(null);
  const initializedRef = useRef(false);
  const [ready, setReady] = useState(false);

  activeKeyRef.current = activeKey;

  const destroyController = useCallback(() => {
    controllerRef.current?.destroy();
    controllerRef.current = null;
    controllerPillRef.current = null;
  }, []);

  const syncPill = useCallback((animate: boolean, overrideStartKey?: K | null) => {
    const track = trackRef.current;
    const pill = pillRef.current;
    if (!track || !pill) {
      return;
    }

    if (controllerPillRef.current !== pill) {
      controllerRef.current?.destroy();
      controllerRef.current = createDualEdgePill(pill);
      controllerPillRef.current = pill;
    }

    const key = activeKeyRef.current;
    const activeButton = key !== null ? (buttonsRef.current.get(key) ?? null) : null;
    const nextBox = activeButton ? measurePillBox(activeButton, track) : null;
    const trackRect = track.getBoundingClientRect();
    if (trackRect.width > 0 && trackRect.height > 0) {
      setReady((current) => (current ? current : true));
    }

    let overrideStartBox: PillBox | null | undefined;
    if (overrideStartKey !== undefined && overrideStartKey !== null && overrideStartKey !== key) {
      const startButton = buttonsRef.current.get(overrideStartKey) ?? null;
      overrideStartBox = startButton ? measurePillBox(startButton, track) : null;
    }

    controllerRef.current?.sync(nextBox, animate, overrideStartBox);
  }, []);

  useLayoutEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      const shouldAnimateInitial = enabled && initialKey !== null && initialKey !== activeKey;
      syncPill(shouldAnimateInitial, shouldAnimateInitial ? initialKey : undefined);
      return;
    }
    syncPill(enabled);
  }, [activeKey, enabled, initialKey, syncPill]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver !== "function") {
      return destroyController;
    }
    const observer = new ResizeObserver(() => {
      syncPill(false);
    });
    observer.observe(track);
    for (const button of buttonsRef.current.values()) {
      observer.observe(button);
    }
    return () => {
      observer.disconnect();
      destroyController();
    };
  }, [destroyController, syncPill]);

  const registerButton = useCallback((key: K) => {
    let callback = refCallbacksRef.current.get(key);
    if (!callback) {
      callback = (node: HTMLButtonElement | null) => {
        if (node) {
          buttonsRef.current.set(key, node);
        } else {
          buttonsRef.current.delete(key);
        }
      };
      refCallbacksRef.current.set(key, callback);
    }
    return callback;
  }, []);

  return { trackRef, pillRef, registerButton, ready };
}
