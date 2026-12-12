import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { PhotoArchiveHeader } from "@/components/photo-overview";
import { PhotoPeriodSection } from "@/components/photo-period";
import { PhotoTimeRail } from "@/components/photo-time-rail";
import { usePhotoMessages } from "@/hooks/use-photo-messages";
import { photoBackgroundStyle } from "@/lib/photo-background";
import type { PhotoMonthCatalog, PhotoPeriod, PhotoRecord } from "@/lib/photo-catalog";
import type { PhotoTimelineModel } from "@/lib/photo-wall-model";
import { attachScrollFade, keepItemClearOfFade } from "@/lib/scroll-fade";
import { useSlidingPill } from "@/lib/sliding-pill";
import { cn } from "@/lib/utils";

const ALL_ALBUMS_KEY = "__all__";
const ALBUM_CHIP_CLASS_NAME =
  "flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-ink-200 px-3.5 text-sm text-ink-800 transition-colors hover:border-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 aria-pressed:text-paper";

type PhotoTimelineProps = {
  baseUrl: string;
  model: PhotoTimelineModel;
  monthCatalogs: Record<string, PhotoMonthCatalog>;
  monthErrors: Record<string, string>;
  activeMonth: string;
  wallRef: RefObject<HTMLDivElement | null>;
  previousView?: "overview" | "timeline" | null;
  showRail?: boolean;
  isLeaving?: boolean;
  onReturn: () => void;
  onSelectAlbum: (albumId: string | null) => void;
  onLoadMonth: (period: PhotoPeriod) => void;
  onRetryMonth: (period: PhotoPeriod) => void;
  onOpenPhoto: (photo: PhotoRecord, trigger?: HTMLElement | null) => void;
  onJumpMonth: (month: string) => void;
};

export function PhotoTimeline({
  baseUrl,
  model,
  monthCatalogs,
  monthErrors,
  activeMonth,
  wallRef,
  previousView = null,
  showRail = true,
  isLeaving = false,
  onReturn,
  onSelectAlbum,
  onLoadMonth,
  onRetryMonth,
  onOpenPhoto,
  onJumpMonth,
}: PhotoTimelineProps) {
  const t = usePhotoMessages();
  const [containerWidth, setContainerWidth] = useState(0);
  const {
    selectedAlbumId,
    selectedAlbum,
    albums,
    visiblePeriods,
    allPhotoCount,
    totalPhotoCount,
    timelineRange,
  } = model;
  const albumTitles = new Map(albums.map((album) => [album.id, album.title]));
  const selectedRoll = albums.findIndex((album) => album.id === selectedAlbumId) + 1;
  const albumShellRef = useRef<HTMLDivElement | null>(null);
  const {
    trackRef: albumTrackRef,
    pillRef: albumPillRef,
    registerButton: registerAlbumChip,
    ready: albumPillReady,
  } = useSlidingPill<string>(selectedAlbumId ?? ALL_ALBUMS_KEY, {
    enabled: !isLeaving,
  });

  useEffect(() => {
    const track = albumTrackRef.current;
    if (!track) {
      return undefined;
    }
    const handle = attachScrollFade(track, { axis: "x", shell: albumShellRef.current });
    return () => handle.destroy();
  }, [albumTrackRef, albums.length]);

  useEffect(() => {
    const track = albumTrackRef.current;
    const pressed = track?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (track && pressed) {
      keepItemClearOfFade(track, pressed);
    }
  }, [albumTrackRef, selectedAlbumId]);

  useLayoutEffect(() => {
    const wall = wallRef.current;
    if (!wall) {
      return undefined;
    }

    const updateWidth = (width: number) => {
      const roundedWidth = Math.round(width);
      setContainerWidth((current) =>
        Math.abs(current - roundedWidth) >= 2 ? roundedWidth : current,
      );
    };

    const style = window.getComputedStyle(wall);
    updateWidth(
      wall.clientWidth -
        (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0),
    );
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width !== undefined) {
        updateWidth(width);
      }
    });
    observer.observe(wall);
    return () => observer.disconnect();
  }, [wallRef]);

  return (
    <>
      <div className="mx-auto max-w-340 px-4 pt-4 sm:px-6 sm:pt-10 lg:px-10">
        {selectedAlbum ? (
          <>
            <nav
              aria-label={t.breadcrumb}
              className="flex items-center gap-2.5 text-sm text-ink-500"
            >
              <button
                type="button"
                onClick={onReturn}
                className="inline-flex min-h-11 items-center rounded-[6px] transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {t.backToRolls}
              </button>
              <span aria-hidden="true" className="text-ink-300">
                /
              </span>
              <span className="text-ink-800">{selectedAlbum.title}</span>
            </nav>
            <header className="relative mt-2 flex h-[200px] flex-col items-center justify-center gap-3 overflow-hidden rounded-[8px] border border-line bg-surface px-4 text-center sm:mt-4 sm:h-[320px]">
              <span
                aria-hidden="true"
                className="photo-sketch"
                style={{
                  ...photoBackgroundStyle(selectedAlbum.id),
                  backgroundPosition: "center 70%",
                }}
              />
              <p className="relative font-mono text-[11px] tracking-[0.18em] text-film">
                ROLL {String(selectedRoll).padStart(2, "0")}
              </p>
              <h2 className="relative font-serif text-[48px] font-black leading-none text-ink-800 sm:text-[72px]">
                {selectedAlbum.title}
              </h2>
              <p className="relative font-mono text-xs tracking-[0.12em] text-ink-600">
                {timelineRange && `${timelineRange} · `}
                {t.photos(totalPhotoCount)}
              </p>
            </header>
          </>
        ) : (
          <PhotoArchiveHeader
            title={t.allPhotos}
            detail={`${t.photos(totalPhotoCount)}${timelineRange ? ` · ${timelineRange}` : ""}`}
            view="timeline"
            previousView={previousView}
            pillAnimationsEnabled={!isLeaving}
            onSwitchView={onReturn}
          />
        )}

        {albums.length > 0 && (
          <div className="sticky top-[calc(var(--flight-bar)+env(safe-area-inset-top,0px))] z-10 -mx-4 mt-8 flex items-center gap-4 border-y border-line bg-paper/95 py-3 pl-4 backdrop-blur sm:-mx-6 sm:pl-6 lg:-mx-10 lg:pl-10">
            <div
              ref={albumShellRef}
              data-scroll-fade-shell
              className="scroll-fade-shell min-w-0 flex-1 pr-4 sm:pr-6 lg:pr-10"
            >
              <button
                type="button"
                data-scroll-fade-prev
                aria-label={t.scrollLeft}
                className="scroll-fade-arrow scroll-fade-arrow-prev"
              >
                <CaretLeftIcon aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
              <div
                ref={albumTrackRef}
                role="group"
                aria-label={t.filterCitiesLabel}
                data-scroll-fade-x
                data-scroll-fade-managed
                className="relative isolate flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <span
                  ref={albumPillRef}
                  aria-hidden="true"
                  className="sliding-pill absolute left-0 top-0 z-10 origin-center rounded-full bg-ink-800 opacity-0"
                />
                <button
                  ref={registerAlbumChip(ALL_ALBUMS_KEY)}
                  type="button"
                  aria-pressed={selectedAlbumId === null}
                  onClick={() => onSelectAlbum(null)}
                  className={cn(
                    ALBUM_CHIP_CLASS_NAME,
                    albumPillReady
                      ? "aria-pressed:border-transparent aria-pressed:bg-transparent"
                      : "aria-pressed:border-ink-800 aria-pressed:bg-ink-800",
                  )}
                >
                  <span className="relative z-20">{t.all}</span>
                  <span
                    className={cn(
                      "relative z-20 font-mono text-[11px] transition-colors",
                      selectedAlbumId === null ? "text-ink-300" : "text-ink-500",
                    )}
                  >
                    {allPhotoCount}
                  </span>
                </button>
                {albums.map((album) => {
                  const pressed = selectedAlbumId === album.id;
                  return (
                    <button
                      key={album.id}
                      ref={registerAlbumChip(album.id)}
                      type="button"
                      aria-pressed={pressed}
                      onClick={() => onSelectAlbum(album.id)}
                      className={cn(
                        ALBUM_CHIP_CLASS_NAME,
                        albumPillReady
                          ? "aria-pressed:border-transparent aria-pressed:bg-transparent"
                          : "aria-pressed:border-ink-800 aria-pressed:bg-ink-800",
                      )}
                    >
                      <span className="relative z-20">{album.title}</span>
                      <span
                        className={cn(
                          "relative z-20 font-mono text-[11px] transition-colors",
                          pressed ? "text-ink-300" : "text-ink-500",
                        )}
                      >
                        {album.count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                data-scroll-fade-next
                aria-label={t.scrollRight}
                className="scroll-fade-arrow scroll-fade-arrow-next right-4 sm:right-6 lg:right-10"
              >
                <CaretRightIcon aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div
          ref={wallRef}
          className={cn("min-w-0 py-8 sm:py-10", visiblePeriods.length > 1 && "pr-6 md:pr-12")}
        >
          {visiblePeriods.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-2.5 rounded-[10px] border border-dashed border-ink-200 px-6 text-center">
              <h2 className="text-[17px] font-medium text-ink-800">
                {selectedAlbumId ? t.emptyAlbum : t.empty}
              </h2>
              <p className="text-[13px] text-ink-500">{t.emptyHint}</p>
              {selectedAlbumId && (
                <button
                  type="button"
                  onClick={onReturn}
                  className="mt-1 min-h-10 rounded-[6px] text-[13px] font-medium text-ink-800 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  {t.backToWall}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-12 md:space-y-16">
              {visiblePeriods.map((period, indexInList) => (
                <PhotoPeriodSection
                  key={period.month}
                  baseUrl={baseUrl}
                  period={period}
                  cities={periodCities(period, albumTitles)}
                  monthCatalog={monthCatalogs[period.month]}
                  albumId={selectedAlbumId}
                  error={monthErrors[period.month]}
                  eager={indexInList === 0}
                  containerWidth={containerWidth}
                  onVisible={onLoadMonth}
                  onRetry={onRetryMonth}
                  onOpenPhoto={onOpenPhoto}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {showRail && visiblePeriods.length > 1 && (
        <PhotoTimeRail periods={visiblePeriods} activeMonth={activeMonth} onSelect={onJumpMonth} />
      )}
    </>
  );
}

function periodCities(period: PhotoPeriod, albumTitles: Map<string, string>): string {
  return Object.entries(period.albumCounts)
    .filter(([, count]) => count > 0)
    .map(([albumId]) => albumTitles.get(albumId))
    .filter(Boolean)
    .join(" · ");
}
