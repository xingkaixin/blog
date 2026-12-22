// @vitest-environment happy-dom

import { fileURLToPath } from "node:url";
import type { BuildConfig } from "bun";
import { createRoot, createSignal, flush, merge } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PhotoCatalogIndex,
  PhotoMonthCatalog,
  PhotoPeriod,
  PhotoRecord,
} from "@/lib/photo-catalog";
import { usePhotoBrowsingSession } from "./use-photo-browsing-session";

const photo: PhotoRecord = {
  id: "0123456789abcdef0123456789abcdef",
  capturedAt: "2026-04-25T21:12:30.244+07:00",
  width: 3024,
  height: 4032,
  albumIds: ["trip"],
  placeholderColor: "#4f5f6a",
};
const periods: PhotoPeriod[] = ["2026-05", "2026-04", "2026-03"].map((month) => ({
  month,
  count: 1,
  albumCounts: { trip: 1 },
  path: `catalog/months/${month}.0123456789abcdef01234567.json`,
}));
const months = Object.fromEntries(periods.map((period) => [period.month, monthCatalog(period)]));
const index: PhotoCatalogIndex = {
  schemaVersion: 3,
  generatedAt: "2026-08-07T12:00:00.000Z",
  albums: [{ id: "trip", title: "旅行" }],
  periods,
  photoMonths: Object.fromEntries(
    Object.values(months).map((month) => [month.photos[0].id, month.month]),
  ),
};

type BrowsingOptions = Parameters<typeof usePhotoBrowsingSession>[0];
type BrowsingSession = ReturnType<typeof usePhotoBrowsingSession>;

let dispose: () => void;
let session: BrowsingSession;
let update: ((value: BrowsingOptions) => void) | undefined;

function renderSession(options: BrowsingOptions) {
  if (update) {
    update(options);
  } else {
    dispose = createRoot((dispose) => {
      const [current, set] = createSignal(options);
      update = set;
      session = usePhotoBrowsingSession(merge(current));
      return dispose;
    });
  }
  flush();
}

beforeEach(() => {
  window.history.replaceState({}, "", "/photos/");
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  dispose();
  update = undefined;
  vi.restoreAllMocks();
});

describe("usePhotoBrowsingSession", () => {
  it("loads adjacent months within the selected album", async () => {
    const sparsePeriods: PhotoPeriod[] = [
      "2026-08",
      "2026-07",
      "2026-06",
      "2026-05",
      "2026-04",
    ].map((month, index): PhotoPeriod => ({
      month,
      count: 1,
      albumCounts: index % 2 === 0 ? { trip: 1 } : {},
      path: `catalog/months/${month}.0123456789abcdef01234567.json`,
    }));
    const sparseMonths = Object.fromEntries(
      sparsePeriods.map((period) => [period.month, monthCatalog(period)]),
    );
    const selected = sparseMonths["2026-06"].photos[0];
    const sparseIndex = {
      ...index,
      periods: sparsePeriods,
      photoMonths: Object.fromEntries(
        Object.values(sparseMonths).map((month) => [month.photos[0].id, month.month]),
      ),
    };
    const requestMonth = vi.fn(async (_period: PhotoPeriod) => undefined);
    const options: BrowsingOptions = {
      index: sparseIndex,
      months: { "2026-06": sparseMonths["2026-06"] },
      monthErrors: {},
      requestMonth,
      retryMonth: vi.fn(),
      resolvePhoto: async (photoId) => sparseMonths[sparseIndex.photoMonths[photoId]].photos[0],
    };

    renderSession(options);
    session.openTimeline("trip");
    flush();
    session.openPhoto(selected);
    flush();

    const requestedMonths = requestMonth.mock.calls.map(([period]) => period.month);
    expect(requestedMonths).toEqual(["2026-08", "2026-04"]);
    expect(session.navigation()).toEqual({
      previous: undefined,
      next: undefined,
      position: 2,
      total: 3,
      strip: [selected],
      status: "loading",
    });

    renderSession({ ...options, months: sparseMonths });
    expect(session.navigation()).toMatchObject({
      previous: sparseMonths["2026-08"].photos[0],
      next: sparseMonths["2026-04"].photos[0],
      status: "ready",
    });
    session.selectPhoto(session.navigation()!.next!);
    flush();
    expect(session.navigation()).toMatchObject({ position: 3, total: 3, next: undefined });
    expect(window.location.hash).toContain(`photo=${sparseMonths["2026-04"].photos[0].id}`);
  });

  it("coordinates view, selection, URL, and adjacent loading", async () => {
    const requestMonth = vi.fn(async () => undefined);

    renderSession({
      index,
      months: { "2026-04": months["2026-04"] },
      monthErrors: {},
      requestMonth,
      retryMonth: vi.fn(),
      resolvePhoto: vi.fn().mockResolvedValue(photo),
    });
    session.openTimeline("trip");
    flush();
    expect(session.view()).toEqual({ mode: "timeline", albumId: "trip" });
    expect(window.location.hash).toBe("#album=trip");

    session.openPhoto(photo);
    flush();
    expect(session.selectedPhoto()).toEqual(photo);
    expect(window.location.hash).toBe(`#album=trip&photo=${photo.id}`);
    expect(requestMonth).toHaveBeenCalledWith(periods[0]);
    expect(requestMonth).toHaveBeenCalledWith(periods[2]);

    session.returnToOverview();
    flush();
    expect(session.view()).toEqual({ mode: "overview" });
    expect(session.selectedPhoto()).toBeNull();
    expect(session.displayPhoto()).toEqual(photo);
    expect(window.location.hash).toBe("");
  });

  it("resolves the open photo again when a stale month triggers a catalog refresh", async () => {
    const updated = { ...photo, width: 1200 };
    const options = {
      index,
      months,
      monthErrors: {},
      requestMonth: vi.fn(),
      retryMonth: vi.fn(),
      resolvePhoto: vi.fn().mockResolvedValue(updated),
    };
    renderSession(options);
    session.openPhoto(photo);
    flush();
    expect(session.selectedPhoto()).toEqual(photo);

    renderSession({ ...options, index: { ...index } });
    await vi.waitFor(() => expect(session.selectedPhoto()).toEqual(updated));
  });

  it("keeps same-page history in the session while Astro handles cross-page history", async () => {
    window.history.replaceState({ index: 0, scrollX: 0, scrollY: 0 }, "", "/about/");
    window.history.pushState({ index: 1, scrollX: 0, scrollY: 0 }, "", "/photos/");
    const removeRouter = await installAstroRouter();
    const fetchPage = vi.spyOn(window, "fetch").mockImplementation(() => new Promise(() => {}));
    try {
      const options: BrowsingOptions = {
        index,
        months,
        monthErrors: {},
        requestMonth: vi.fn(async () => undefined),
        retryMonth: vi.fn(),
        resolvePhoto: vi.fn().mockResolvedValue(photo),
      };
      renderSession(options);
      session.openTimeline("trip");
      flush();
      session.openPhoto(photo);
      flush();
      await travel(() => session.closePhoto(), "#album=trip");
      expect(fetchPage).not.toHaveBeenCalled();
      expect(session.selectedPhoto()).toBeNull();
      expect(session.view()).toEqual({ mode: "timeline", albumId: "trip" });

      await travel(() => history.forward(), `#album=trip&photo=${photo.id}`);
      await vi.waitFor(() => expect(session.selectedPhoto()).toEqual(photo));
      renderSession({ ...options, index: null });
      await travel(() => history.back(), "#album=trip");
      renderSession(options);
      expect(session.view()).toEqual({ mode: "timeline", albumId: "trip" });
      await travel(() => history.back(), "");
      expect(session.view()).toEqual({ mode: "overview" });
      expect(fetchPage).not.toHaveBeenCalled();

      history.back();
      await vi.waitFor(() => expect(window.location.pathname).toBe("/about/"));
      flush();
      expect(fetchPage).toHaveBeenCalledTimes(1);
      expect(fetchPage.mock.calls[0][0]).toBe(`${window.location.origin}/about/`);
      expect(session.view()).toEqual({ mode: "overview" });

      dispose();
      fetchPage.mockClear();
      window.history.replaceState({ index: 1, scrollX: 0, scrollY: 0 }, "", "/photos/");
      window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
      expect(fetchPage).toHaveBeenCalledTimes(1);
    } finally {
      removeRouter();
    }
  });

  it("resolves hash view on first ready render and blocks same-page popstate via early guard", async () => {
    const controller = new AbortController();
    const samePageController: { consume: ((event: PopStateEvent) => boolean) | null } = {
      consume: null,
    };
    const popStateWindow = window as Window & {
      siteSamePagePopState?: typeof samePageController;
    };
    popStateWindow.siteSamePagePopState = samePageController;
    window.addEventListener(
      "popstate",
      (event) => {
        if (samePageController.consume?.(event) === true) {
          event.stopImmediatePropagation();
        }
      },
      { capture: true, signal: controller.signal },
    );

    window.history.replaceState({ index: 0, scrollX: 0, scrollY: 0 }, "", "/about/");
    window.history.pushState({ index: 1, scrollX: 0, scrollY: 0 }, "", "/photos/#album=trip");
    const removeRouter = await installAstroRouter();
    const fetchPage = vi.spyOn(window, "fetch").mockImplementation(() => new Promise(() => {}));
    try {
      const options: BrowsingOptions = {
        index,
        months,
        monthErrors: {},
        requestMonth: vi.fn(async () => undefined),
        retryMonth: vi.fn(),
        resolvePhoto: vi.fn().mockResolvedValue(photo),
      };
      renderSession({ ...options, index: null });
      renderSession(options);
      expect(session.view()).toEqual({ mode: "timeline", albumId: "trip" });

      session.openPhoto(photo);
      flush();
      await travel(() => session.closePhoto(), "#album=trip");
      expect(fetchPage).not.toHaveBeenCalled();
      expect(session.selectedPhoto()).toBeNull();

      history.back();
      await vi.waitFor(() => expect(window.location.pathname).toBe("/about/"));
      flush();
      expect(fetchPage).toHaveBeenCalledTimes(1);
      expect(fetchPage.mock.calls[0][0]).toBe(`${window.location.origin}/about/`);

      dispose();
      expect(samePageController.consume).toBeNull();
    } finally {
      removeRouter();
      controller.abort();
      popStateWindow.siteSamePagePopState = undefined;
    }
  });
});

async function travel(action: () => void, hash: string) {
  action();
  await vi.waitFor(() => expect(window.location.hash).toBe(hash));
  flush();
}

async function installAstroRouter(): Promise<() => void> {
  const configuration: BuildConfig = {
    entrypoints: [fileURLToPath(new URL("./transitions/router.js", import.meta.resolve("astro")))],
    target: "browser",
    format: "iife",
    define: {
      "import.meta.env.SSR": "false",
      "import.meta.env.DEV": "false",
      "import.meta.url": "window.location.href",
    },
    plugins: [
      {
        name: "astro-test-adapter",
        setup(builder) {
          builder.onResolve({ filter: /^virtual:astro:adapter-config\/client$/ }, () => ({
            path: "adapter",
            namespace: "astro-test",
          }));
          builder.onLoad({ filter: /.*/, namespace: "astro-test" }, () => ({
            contents: "export const internalFetchHeaders = new Map();",
            loader: "js",
          }));
        },
      },
    ],
  };
  const compiled = await Bun.build(configuration);
  if (!compiled.success) {
    throw new AggregateError(compiled.logs, "Failed to compile the installed Astro router");
  }
  const enabled = document.createElement("meta");
  enabled.name = "astro-view-transitions-enabled";
  document.head.append(enabled);
  const controller = new AbortController();
  const addListener = window.addEventListener.bind(window);
  const registration = vi
    .spyOn(window, "addEventListener")
    .mockImplementation((type, listener, options) => {
      addListener(type, listener, {
        ...(typeof options === "boolean" ? { capture: options } : options),
        signal: controller.signal,
      });
    });
  try {
    window.eval(await compiled.outputs[0].text());
  } finally {
    registration.mockRestore();
  }
  return () => {
    controller.abort();
    enabled.remove();
  };
}

function monthCatalog(period: PhotoPeriod): PhotoMonthCatalog {
  return {
    schemaVersion: 2,
    month: period.month,
    photos: [
      {
        ...photo,
        id: period.month === "2026-04" ? photo.id : period.month.replace("-", "").padStart(32, "0"),
        capturedAt: `${period.month}-25T21:12:30.244+07:00`,
        albumIds: Object.keys(period.albumCounts),
      },
    ],
  };
}
