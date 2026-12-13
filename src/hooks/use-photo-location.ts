import { createMemo, onSettled, createEffect, createSignal } from "solid-js";
import type { PhotoCatalogIndex } from "@/lib/photo-catalog";
import {
  applyPhotoNavigation,
  readPhotoLocation,
  type PhotoLocation,
  type PhotoNavigationPlan,
} from "@/lib/photo-location";

type SamePagePopStateWindow = Window & {
  siteSamePagePopState?: {
    consume: ((event: PopStateEvent) => boolean) | null;
  };
};

export function usePhotoLocation(index: () => PhotoCatalogIndex | null) {
  const [location, setLocation] = createSignal<PhotoLocation | null>(null);
  let pendingScroll: ScrollToOptions | null = null;
  let suppressNextRestore = false;
  const resolvedLocation = createMemo(() => {
    const catalog = index();
    return catalog
      ? (location() ??
          (typeof window !== "undefined" ? readPhotoLocation(window.location.href, catalog) : null))
      : null;
  });

  const syncFromUrl = (catalog = index()) => {
    if (!catalog) {
      setLocation(null);
      return;
    }
    const nextLocation = readPhotoLocation(window.location.href, catalog);
    if (nextLocation.href !== window.location.href) {
      history.replaceState(history.state, "", nextLocation.href);
    }
    setLocation(keepUnchanged(nextLocation));
  };

  onSettled(() => {
    const pathname = window.location.pathname;
    const syncHistory = (event: PopStateEvent): boolean => {
      pendingScroll = null;
      const suppressRestore = suppressNextRestore;
      suppressNextRestore = false;
      if (window.location.pathname !== pathname) {
        return false;
      }
      if (!suppressRestore) {
        pendingScroll = {
          left: event.state?.scrollX ?? 0,
          top: event.state?.scrollY ?? 0,
          behavior: "instant",
        };
      }
      syncFromUrl();
      return true;
    };
    const syncHash = () => {
      if (window.location.pathname === pathname) {
        syncFromUrl();
      }
    };

    const popStateController = (window as SamePagePopStateWindow).siteSamePagePopState;
    if (popStateController) {
      popStateController.consume = syncHistory;
      window.addEventListener("hashchange", syncHash);
      return () => {
        if (popStateController.consume === syncHistory) {
          popStateController.consume = null;
        }
        window.removeEventListener("hashchange", syncHash);
      };
    }

    const handlePopState = (event: PopStateEvent) => {
      if (syncHistory(event)) {
        // 同页历史由照片浏览会话消费，跨页历史继续交给 Astro。
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("popstate", handlePopState, true);
    window.addEventListener("hashchange", syncHash);
    return () => {
      window.removeEventListener("popstate", handlePopState, true);
      window.removeEventListener("hashchange", syncHash);
    };
  });

  createEffect(index, syncFromUrl);

  createEffect(resolvedLocation, (current) => {
    if (!current || !pendingScroll) {
      return undefined;
    }
    // 等新视图完成布局，避免旧总览的高度截断相册的滚动位置。
    const frame = window.requestAnimationFrame(() => {
      const position = pendingScroll;
      pendingScroll = null;
      if (position && window.location.href === current.href) {
        window.scrollTo(position);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  });

  const navigate = (
    plan: PhotoNavigationPlan,
    scroll: "top" | "preserve" | "manual" = "preserve",
  ) => {
    const catalog = index();
    if (!catalog) {
      return;
    }
    pendingScroll = null;
    const position = { scrollX: window.scrollX, scrollY: window.scrollY };
    history.replaceState({ ...history.state, ...position }, "");
    if (plan.history === "back") {
      suppressNextRestore = scroll === "manual";
      applyPhotoNavigation(plan, history);
      return;
    }
    applyPhotoNavigation(
      {
        ...plan,
        state: {
          ...plan.state,
          ...(scroll === "top" ? { scrollX: 0, scrollY: 0 } : position),
        },
      },
      history,
    );
    setLocation(keepUnchanged(readPhotoLocation(plan.href, catalog)));
    if (scroll === "top") {
      window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    }
  };

  return { location: resolvedLocation, navigate };
}

function keepUnchanged(next: PhotoLocation) {
  return (current: PhotoLocation | null) => (current?.href === next.href ? current : next);
}
