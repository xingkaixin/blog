import {
  untrack,
  Show,
  createMemo,
  onSettled,
  createEffect,
  createSignal,
  lazy,
  Loading,
} from "solid-js";
import "@/assets/fonts/noto-serif.css";
import "@/components/photo-background.css";
import "@/components/photo-wall.css";
import { PhotoThumbnailRegistryProvider } from "@/components/photo-thumbnail-registry";

const loadPhotoLightbox = () =>
  import("@/components/photo-lightbox").then((module) => ({ default: module.PhotoLightbox }));
const PhotoLightbox = lazy(loadPhotoLightbox);
import {
  PhotoOverview,
  PhotoWallError,
  PhotoWallLoading,
  PhotoWallPending,
} from "@/components/photo-overview";
import { PhotoTimeline } from "@/components/photo-timeline";
import { useActivePhotoMonth } from "@/hooks/use-active-photo-month";
import { useDeferredLoading } from "@/hooks/use-deferred-loading";
import { usePhotoBrowsingSession } from "@/hooks/use-photo-browsing-session";
import { usePhotoCatalogSession } from "@/hooks/use-photo-catalog-session";
import { PhotoLocaleContext } from "@/hooks/use-photo-messages";
import type { Locale } from "@/lib/i18n";
import { englishAlbumTitle, photoMessages } from "@/lib/messages/photos";
import type { PhotoMonthCatalog, PhotoPeriod, PhotoRecord } from "@/lib/photo-catalog";
import {
  buildOverviewItems,
  buildPhotoWallCatalogModel,
  type AlbumOverviewItem,
  type PhotoTimelineModel,
  type PhotoYearActivity,
} from "@/lib/photo-wall-model";
import { getCssEasing, isDesktopViewport, prefersReducedMotion } from "@/lib/sliding-pill";

type PhotoWallProps = {
  baseUrl: string;
  locale: Locale;
};

type OverviewSnapshot = {
  mode: "overview";
  albumCount: number;
  allPhotoCount: number;
  items: AlbumOverviewItem[];
  yearActivity: PhotoYearActivity[];
};

type TimelineSnapshot = {
  mode: "timeline";
  model: PhotoTimelineModel;
  monthCatalogs: Record<string, PhotoMonthCatalog>;
  monthErrors: Record<string, string>;
  activeMonth: string;
};

type ViewSnapshot = OverviewSnapshot | TimelineSnapshot;

type ViewCrossTransition = {
  id: number;
  leaving: ViewSnapshot;
  leavingScrollY: number;
};

const INITIAL_PERIOD_COUNT = 2;
const NOOP = () => {};
const NOOP_ALBUM = (_albumId: string | null) => {};
const NOOP_MONTH = (_month: string) => {};
const NOOP_PERIOD = (_period: PhotoPeriod) => {};
const NOOP_PHOTO = (_photo: PhotoRecord) => {};

export function PhotoWall(props: PhotoWallProps) {
  const { locale, baseUrl } = untrack(() => ({ ...props }));
  const t = photoMessages[locale];
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  const {
    state: catalogState,
    index: sourceIndex,
    months: monthCatalogs,
    monthErrors,
    reload: loadCatalog,
    requestMonth,
    retryMonth,
    resolvePhoto,
  } = usePhotoCatalogSession(normalizedBaseUrl);
  const index = createMemo(() => {
    const source = sourceIndex();
    if (!source || locale !== "en") {
      return source;
    }
    return {
      ...source,
      albums: source.albums.map((album) => ({ ...album, title: englishAlbumTitle(album.id) })),
    };
  });
  const browsing = usePhotoBrowsingSession({
    get index() {
      return index();
    },
    get months() {
      return monthCatalogs();
    },
    get monthErrors() {
      return monthErrors();
    },
    requestMonth,
    retryMonth,
    resolvePhoto,
  });
  const photoView = browsing.view;
  const selectedAlbumId = createMemo(() => {
    const view = photoView();
    return view.mode === "timeline" ? view.albumId : null;
  });
  const catalogModel = createMemo(() =>
    buildPhotoWallCatalogModel(index(), selectedAlbumId(), locale),
  );
  const overviewItems = createMemo(() =>
    photoView().mode === "overview"
      ? buildOverviewItems(catalogModel().overviewSummaries, monthCatalogs(), monthErrors())
      : [],
  );

  createEffect(
    () => catalogModel().visiblePeriods,
    (periods) => {
      for (const period of periods.slice(0, INITIAL_PERIOD_COUNT)) {
        requestMonth(period);
      }
    },
  );

  createEffect(
    () => [catalogModel().overviewPeriods, photoView().mode] as const,
    ([periods, mode]) => {
      if (mode !== "overview") {
        return;
      }
      for (const period of periods) {
        requestMonth(period);
      }
    },
  );

  const { activeMonth, wallRef, jumpToMonth } = useActivePhotoMonth(
    () => photoView().mode === "timeline",
    () => catalogModel().visiblePeriods,
    requestMonth,
  );
  const { selectionState: photoSelection, selectedPhoto, displayPhoto } = browsing;
  const [triggerElement, setTriggerElement] = createSignal<HTMLElement | null>(null);
  const handleOpenPhoto = (photo: PhotoRecord, trigger?: HTMLElement | null) => {
    setTriggerElement(trigger ?? null);
    browsing.openPhoto(photo);
  };
  const handleRandomPhoto = (trigger?: HTMLElement | null) => {
    setTriggerElement(trigger ?? null);
    browsing.openRandomPhoto();
  };
  const handleCloseComplete = () => {
    setTriggerElement(null);
  };

  let activeViewRef: HTMLDivElement | null = null;
  let leavingViewRef: HTMLDivElement | null = null;
  let leavingScrollOffsetRef: HTMLDivElement | null = null;
  const leavingWallRef = { current: null as HTMLDivElement | null };
  let lastSettledModeRef: "overview" | "timeline" | null = null;
  let settledEnterFromRef: "overview" | "timeline" | null = null;
  let committedSnapshotRef: ViewSnapshot | null = null;
  let transitionIdRef = 0;
  let activeFadeRef: Animation | null = null;
  let leavingFadeRef: Animation | null = null;
  const [crossTransition, setCrossTransition] = createSignal<ViewCrossTransition | null>(null);

  const failedOverviewPeriods = createMemo(() =>
    catalogModel().overviewPeriods.filter((period) => period.month in monthErrors()),
  );

  const showSkeleton = useDeferredLoading(() => catalogState().status === "loading");
  const isContentReady = createMemo(() => catalogState().status === "ready" && !showSkeleton());
  const catalogError = createMemo(() => {
    const state = catalogState();
    return state.status === "error" && !showSkeleton() ? state : null;
  });
  const selectionError = createMemo(() => {
    const state = photoSelection();
    return state.status === "error" ? state : null;
  });
  const isPending = createMemo(() => catalogState().status === "loading" && !showSkeleton());

  const currentSnapshot = createMemo<ViewSnapshot | null>(() => {
    if (!isContentReady()) {
      return null;
    }
    if (photoView().mode === "overview") {
      return {
        mode: "overview",
        albumCount: catalogModel().albumCount,
        allPhotoCount: catalogModel().allPhotoCount,
        items: overviewItems(),
        yearActivity: catalogModel().yearActivity,
      };
    }
    return {
      mode: "timeline",
      model: catalogModel(),
      monthCatalogs: monthCatalogs(),
      monthErrors: monthErrors(),
      activeMonth: activeMonth(),
    };
  });

  const modeSwitched = createMemo(
    () =>
      isContentReady() && lastSettledModeRef !== null && lastSettledModeRef !== photoView().mode,
  );
  const enterFrom = createMemo<"overview" | "timeline" | null>(() =>
    modeSwitched()
      ? photoView().mode === "timeline" && selectedAlbumId() !== null
        ? null
        : lastSettledModeRef
      : settledEnterFromRef,
  );

  createEffect(currentSnapshot, (snapshot) => {
    if (!snapshot) {
      return;
    }

    const prevMode = lastSettledModeRef;
    const prevSnapshot = committedSnapshotRef;
    lastSettledModeRef = snapshot.mode;
    committedSnapshotRef = snapshot;

    if (prevMode === null || prevMode === snapshot.mode) {
      return;
    }

    settledEnterFromRef =
      snapshot.mode === "timeline" && snapshot.model.selectedAlbumId !== null ? null : prevMode;

    if (!prevSnapshot || prefersReducedMotion() || typeof activeViewRef?.animate !== "function") {
      setCrossTransition(null);
      return;
    }

    if (activeFadeRef) {
      activeFadeRef.cancel();
      activeFadeRef = null;
    }
    if (leavingFadeRef) {
      leavingFadeRef.cancel();
      leavingFadeRef = null;
    }

    const duration = isDesktopViewport() ? 180 : 240;
    const easing = getCssEasing("--ease-smooth-out", "cubic-bezier(0.22, 1, 0.36, 1)");
    const enterAnim = activeViewRef.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration,
      easing,
    });
    activeFadeRef = enterAnim;
    void enterAnim.finished
      .catch(() => {})
      .finally(() => {
        if (activeFadeRef === enterAnim) {
          activeFadeRef = null;
        }
      });

    const nextId = transitionIdRef + 1;
    transitionIdRef = nextId;
    setCrossTransition({
      id: nextId,
      leaving: prevSnapshot,
      leavingScrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  });

  createEffect(crossTransition, (transition) => {
    if (!transition) {
      return undefined;
    }
    const leavingEl = leavingViewRef;
    const offsetEl = leavingScrollOffsetRef;
    if (!leavingEl || !offsetEl || typeof leavingEl.animate !== "function") {
      setCrossTransition(null);
      return undefined;
    }

    const syncOffset = () => {
      const currentY = typeof window !== "undefined" ? window.scrollY : 0;
      offsetEl.style.transform = `translate3d(0, ${-(transition.leavingScrollY - currentY)}px, 0)`;
    };
    syncOffset();

    const duration = isDesktopViewport() ? 180 : 240;
    const easing = getCssEasing("--ease-smooth-out", "cubic-bezier(0.22, 1, 0.36, 1)");
    const leaveAnim = leavingEl.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration,
      easing,
    });
    leavingFadeRef = leaveAnim;
    window.addEventListener("scroll", syncOffset, { passive: true });
    let cancelled = false;

    void leaveAnim.finished
      .catch(() => {})
      .finally(() => {
        window.removeEventListener("scroll", syncOffset);
        if (leavingFadeRef === leaveAnim) {
          leavingFadeRef = null;
        }
        if (!cancelled) {
          setCrossTransition((current) => (current?.id === transition.id ? null : current));
        }
      });

    return () => {
      cancelled = true;
      window.removeEventListener("scroll", syncOffset);
      leaveAnim.cancel();
    };
  });

  onSettled(() => {
    return () => {
      if (activeFadeRef) {
        activeFadeRef.cancel();
        activeFadeRef = null;
      }
      if (leavingFadeRef) {
        leavingFadeRef.cancel();
        leavingFadeRef = null;
      }
    };
  });

  // 总览的月份柱跳到全部照片时间线；等时间线渲染出月份锚点后再滚动。
  let pendingMonthRef: string | null = null;
  const openMonth = (month: string) => {
    pendingMonthRef = month;
    browsing.openTimeline(null);
  };
  createEffect(
    () => photoView().mode,
    (mode) => {
      const month = pendingMonthRef;
      if (mode === "timeline" && month) {
        pendingMonthRef = null;
        jumpToMonth(month);
      }
    },
  );

  return (
    <PhotoLocaleContext value={locale}>
      <PhotoThumbnailRegistryProvider active>
        <section data-photo-darkroom class="relative min-h-[calc(100svh-160px)] pb-20">
          {showSkeleton() && <PhotoWallLoading />}
          {isPending() && <PhotoWallPending />}
          <Show when={catalogError()}>
            {(error) => (
              <PhotoWallError message={error().message} onRetry={() => void loadCatalog()} />
            )}
          </Show>

          {isContentReady() && (
            <div
              ref={(el) => {
                activeViewRef = el;
              }}
              data-photo-wall-ready
            >
              {photoView().mode === "overview" && (
                <PhotoOverview
                  baseUrl={normalizedBaseUrl}
                  albumCount={catalogModel().albumCount}
                  photoCount={catalogModel().allPhotoCount}
                  items={overviewItems()}
                  yearActivity={catalogModel().yearActivity}
                  previousView={enterFrom()}
                  onOpenAlbum={browsing.openTimeline}
                  onOpenMonth={openMonth}
                  onRandomPhoto={handleRandomPhoto}
                />
              )}
              {photoView().mode === "timeline" && (
                <PhotoTimeline
                  baseUrl={normalizedBaseUrl}
                  model={catalogModel()}
                  monthCatalogs={monthCatalogs()}
                  monthErrors={monthErrors()}
                  activeMonth={activeMonth()}
                  wallRef={wallRef}
                  previousView={enterFrom()}
                  onReturn={browsing.returnToOverview}
                  onSelectAlbum={browsing.selectAlbum}
                  onLoadMonth={requestMonth}
                  onRetryMonth={retryMonth}
                  onOpenPhoto={handleOpenPhoto}
                  onJumpMonth={jumpToMonth}
                />
              )}
            </div>
          )}

          <Show when={crossTransition()} keyed>
            {({ leaving }) => (
              <div
                ref={(el) => {
                  leavingViewRef = el;
                }}
                inert
                aria-hidden="true"
                class="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <div
                  ref={(el) => {
                    leavingScrollOffsetRef = el;
                  }}
                >
                  <PhotoThumbnailRegistryProvider active={false}>
                    {leaving.mode === "overview" ? (
                      <PhotoOverview
                        baseUrl={normalizedBaseUrl}
                        albumCount={leaving.albumCount}
                        photoCount={leaving.allPhotoCount}
                        items={leaving.items}
                        yearActivity={leaving.yearActivity}
                        pillAnimationsEnabled={false}
                        onOpenAlbum={NOOP_ALBUM}
                        onOpenMonth={NOOP_MONTH}
                        onRandomPhoto={NOOP}
                      />
                    ) : (
                      <PhotoTimeline
                        baseUrl={normalizedBaseUrl}
                        model={leaving.model}
                        monthCatalogs={leaving.monthCatalogs}
                        monthErrors={leaving.monthErrors}
                        activeMonth={leaving.activeMonth}
                        wallRef={leavingWallRef}
                        showRail={false}
                        isLeaving
                        onReturn={NOOP}
                        onSelectAlbum={NOOP_ALBUM}
                        onLoadMonth={NOOP_PERIOD}
                        onRetryMonth={NOOP_PERIOD}
                        onOpenPhoto={NOOP_PHOTO}
                        onJumpMonth={NOOP_MONTH}
                      />
                    )}
                  </PhotoThumbnailRegistryProvider>
                </div>
              </div>
            )}
          </Show>

          {isContentReady() &&
            photoView().mode === "overview" &&
            failedOverviewPeriods().length > 0 &&
            photoSelection().status !== "error" && (
              <div
                role="alert"
                class="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-20 flex w-[min(420px,calc(100vw-1.5rem))] -translate-x-1/2 items-center justify-between gap-4 rounded-[8px] border border-line bg-surface px-4 py-3 shadow-lg lg:bottom-11"
              >
                <div class="min-w-0">
                  <p class="text-sm font-medium text-ink-800">{t.previewFailed}</p>
                  <p class="mt-1 truncate text-xs text-ink-500">{t.checkNetwork}</p>
                </div>
                <button
                  type="button"
                  onClick={() => failedOverviewPeriods().forEach(retryMonth)}
                  class="shrink-0 rounded-full border border-line bg-paper px-3.5 py-1.5 text-xs font-medium text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  {t.retryPreview}
                </button>
              </div>
            )}

          <Show when={selectionError()}>
            {(error) => (
              <div
                role="alert"
                class="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-20 flex w-[min(420px,calc(100vw-1.5rem))] -translate-x-1/2 items-center justify-between gap-4 rounded-[8px] border border-line bg-surface px-4 py-3 shadow-lg lg:bottom-11"
              >
                <div class="min-w-0">
                  <p class="text-sm font-medium text-ink-800">{t.photoOpenFailed}</p>
                  <p class="mt-1 truncate text-xs text-ink-500">{error().message}</p>
                </div>
                <button
                  type="button"
                  onClick={browsing.retryPhoto}
                  class="shrink-0 rounded-[6px] border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  {t.retry}
                </button>
              </div>
            )}
          </Show>

          {displayPhoto() && index() && browsing.navigation() && (
            <Loading fallback={null}>
              <PhotoLightbox
                baseUrl={normalizedBaseUrl}
                open={selectedPhoto() !== null}
                photo={displayPhoto()!}
                navigation={browsing.navigation()!}
                albums={index()!.albums}
                triggerElement={triggerElement()}
                onClose={browsing.closePhoto}
                onCloseComplete={handleCloseComplete}
                onSelect={browsing.selectPhoto}
                onRetryNavigation={browsing.retryNavigation}
              />
            </Loading>
          )}
        </section>
      </PhotoThumbnailRegistryProvider>
    </PhotoLocaleContext>
  );
}
