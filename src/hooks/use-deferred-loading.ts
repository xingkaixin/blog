import { createEffect, createSignal } from "solid-js";

const SHOW_DELAY_MS = 300;
const MIN_VISIBLE_MS = 500;

export function useDeferredLoading(
  loading: () => boolean,
  options: { delayMs?: number; minVisibleMs?: number } = {},
) {
  const { delayMs = SHOW_DELAY_MS, minVisibleMs = MIN_VISIBLE_MS } = options;
  const [visible, setVisible] = createSignal(false);
  let shownAtRef: number | null = null;

  createEffect(
    () => [loading(), visible()],
    ([isLoading, isVisible]) => {
      if (isLoading) {
        if (isVisible) {
          return undefined;
        }
        const timer = window.setTimeout(() => {
          shownAtRef = Date.now();
          setVisible(true);
        }, delayMs);
        return () => window.clearTimeout(timer);
      }

      if (!isVisible) {
        shownAtRef = null;
        return undefined;
      }

      const elapsed = shownAtRef === null ? minVisibleMs : Date.now() - shownAtRef;
      const remaining = Math.max(0, minVisibleMs - elapsed);
      const timer = window.setTimeout(() => {
        shownAtRef = null;
        setVisible(false);
      }, remaining);
      return () => window.clearTimeout(timer);
    },
  );

  return visible;
}
