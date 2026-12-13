import { untrack, createMemo, onSettled, createSignal } from "solid-js";
import type {
  PhotoCatalogIndex,
  PhotoMonthCatalog,
  PhotoPeriod,
  PhotoRecord,
} from "@/lib/photo-catalog";
import {
  PhotoCatalogBrowser,
  PhotoCatalogNotFoundError,
  resolveCatalogPhoto,
} from "@/lib/photo-catalog-browser";

export type PhotoCatalogSessionState =
  | { status: "loading" }
  | { status: "ready"; index: PhotoCatalogIndex }
  | { status: "error"; message: string };

type MonthCatalogs = Record<string, PhotoMonthCatalog>;
type MonthErrors = Record<string, string>;

function readableError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function usePhotoCatalogSession(baseUrl: string) {
  const browser = new PhotoCatalogBrowser(baseUrl);
  const [state, setState] = createSignal<PhotoCatalogSessionState>({ status: "loading" });
  const [months, setMonths] = createSignal<MonthCatalogs>({});
  const [monthErrors, setMonthErrors] = createSignal<MonthErrors>({});
  let monthsRef: MonthCatalogs = {};
  const pendingRef = new Map<string, Promise<PhotoMonthCatalog>>();
  let requestControllerRef: AbortController | null = null;

  const reset = () => {
    requestControllerRef?.abort();
    pendingRef.clear();
    const controller = new AbortController();
    const emptyMonths: MonthCatalogs = {};
    requestControllerRef = controller;
    monthsRef = emptyMonths;
    setMonths(emptyMonths);
    setMonthErrors({});
    return controller;
  };

  const reload = async () => {
    const controller = reset();
    setState({ status: "loading" });

    try {
      const index = await browser.loadIndex(controller.signal);
      if (!controller.signal.aborted) {
        setState({ status: "ready", index });
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      console.error("加载照片 Catalog 失败", error);
      setState({ status: "error", message: readableError(error) });
    }
  };

  onSettled(() => {
    void reload();
    return () => requestControllerRef?.abort();
  });

  const index = createMemo(() => {
    const current = state();
    return current.status === "ready" ? current.index : null;
  });
  const loadMonth = (period: PhotoPeriod): Promise<PhotoMonthCatalog> => {
    const loaded = monthsRef[period.month];
    if (loaded) {
      return Promise.resolve(loaded);
    }
    const pending = pendingRef.get(period.path);
    if (pending) {
      return pending;
    }
    const request = (async () => {
      const controller = requestControllerRef;
      try {
        const catalog = untrack(index);
        if (!catalog || !controller) {
          throw new Error("照片主 Catalog 尚未加载");
        }
        const month = await browser.loadMonth(catalog, period, controller.signal);
        if (controller.signal.aborted) {
          return month;
        }
        const nextMonths = { ...monthsRef, [period.month]: month };
        monthsRef = nextMonths;
        setMonths(nextMonths);
        setMonthErrors((current) => {
          if (!(period.month in current)) {
            return current;
          }
          const next = { ...current };
          delete next[period.month];
          return next;
        });
        return month;
      } catch (error) {
        if (
          error instanceof PhotoCatalogNotFoundError &&
          controller &&
          !controller.signal.aborted
        ) {
          try {
            const latest = await browser.loadIndex(controller.signal);
            const replacement = latest.periods.find((item) => item.month === period.month);
            if (!controller.signal.aborted && replacement?.path !== period.path) {
              reset();
              setState({ status: "ready", index: latest });
            }
          } catch (refreshError) {
            if (!controller.signal.aborted) {
              console.error("刷新照片 Catalog 失败", refreshError);
            }
          }
        }
        if (controller && !controller.signal.aborted) {
          console.error(`加载照片月份 ${period.month} 失败`, error);
          setMonthErrors((current) => ({
            ...current,
            [period.month]: readableError(error),
          }));
        }
        throw error;
      }
    })().finally(() => {
      if (pendingRef.get(period.path) === request) {
        pendingRef.delete(period.path);
      }
    });
    pendingRef.set(period.path, request);
    return request;
  };

  const requestMonth = (period: PhotoPeriod) => {
    void loadMonth(period).catch(() => undefined);
  };

  const retryMonth = (period: PhotoPeriod) => {
    setMonthErrors((current) => {
      const next = { ...current };
      delete next[period.month];
      return next;
    });
    requestMonth(period);
  };

  const resolvePhoto = (photoId: string): Promise<PhotoRecord | null> => {
    const catalog = untrack(index);
    if (!catalog) {
      return Promise.reject(new Error("照片主 Catalog 尚未加载"));
    }
    return resolveCatalogPhoto(catalog, photoId, loadMonth);
  };

  return {
    state,
    index,
    months,
    monthErrors,
    reload,
    loadMonth,
    requestMonth,
    retryMonth,
    resolvePhoto,
  };
}
