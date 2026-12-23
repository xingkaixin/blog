import CaretLeftSvg from "@phosphor-icons/core/regular/caret-left.svg?raw";
import CaretRightSvg from "@phosphor-icons/core/regular/caret-right.svg?raw";
import { For, createMemo, createEffect, createSignal } from "solid-js";
import { PhotoArchiveHeader } from "@/components/photo-overview";
import { PhotoPeriodSection } from "@/components/photo-period";
import { PhotoTimeRail } from "@/components/photo-time-rail";
import { Icon } from "@/components/ui/icon";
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
  wallRef: { current: HTMLDivElement | null };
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

export function PhotoTimeline(props: PhotoTimelineProps) {
  const t = usePhotoMessages();
  const [containerWidth, setContainerWidth] = createSignal(0);

  const albumTitles = createMemo(
    () => new Map(props.model.albums.map((album) => [album.id, album.title])),
  );
  const selectedRoll = createMemo(
    () => props.model.albums.findIndex((album) => album.id === props.model.selectedAlbumId) + 1,
  );
  let albumShellRef: HTMLDivElement | null = null;
  const {
    trackRef: albumTrackRef,
    pillRef: albumPillRef,
    registerButton: registerAlbumChip,
    ready: albumPillReady,
  } = useSlidingPill<string>(() => props.model.selectedAlbumId ?? ALL_ALBUMS_KEY, {
    enabled: !(props.isLeaving ?? false),
  });

  createEffect(
    () => [props.model.albums.length],
    () => {
      const track = albumTrackRef.current;
      if (!track) {
        return undefined;
      }
      const handle = attachScrollFade(track, { axis: "x", shell: albumShellRef });
      return () => handle.destroy();
    },
  );

  createEffect(
    () => [props.model.selectedAlbumId],
    () => {
      const track = albumTrackRef.current;
      const pressed = track?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (track && pressed) {
        keepItemClearOfFade(track, pressed);
      }
    },
  );

  createEffect(
    () => [props.wallRef],
    () => {
      const wall = props.wallRef.current;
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
    },
  );

  return (
    <>
      <div class="mx-auto max-w-340 px-4 pt-4 sm:px-6 sm:pt-10 lg:px-10">
        {props.model.selectedAlbum ? (
          <>
            <nav aria-label={t.breadcrumb} class="flex items-center gap-2.5 text-sm text-ink-500">
              <button
                type="button"
                onClick={props.onReturn}
                class="inline-flex min-h-11 items-center rounded-[6px] transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {t.backToRolls}
              </button>
              <span aria-hidden="true" class="text-ink-300">
                /
              </span>
              <span class="text-ink-800">{props.model.selectedAlbum.title}</span>
            </nav>
            <header class="relative mt-2 flex h-[200px] flex-col items-center justify-center gap-3 overflow-hidden rounded-[8px] border border-line bg-surface px-4 text-center sm:mt-4 sm:h-[320px]">
              <span
                aria-hidden="true"
                class="photo-sketch"
                style={{
                  ...photoBackgroundStyle(props.model.selectedAlbum.id),
                  "background-position": "center 70%",
                }}
              />
              <p class="relative font-mono text-[11px] tracking-[0.18em] text-film">
                ROLL {String(selectedRoll()).padStart(2, "0")}
              </p>
              <h2 class="relative font-serif text-[48px] font-black leading-none text-ink-800 sm:text-[72px]">
                {props.model.selectedAlbum.title}
              </h2>
              <p class="relative font-mono text-xs tracking-[0.12em] text-ink-600">
                {props.model.timelineRange && `${props.model.timelineRange} · `}
                {t.photos(props.model.totalPhotoCount)}
              </p>
            </header>
          </>
        ) : (
          <PhotoArchiveHeader
            title={t.allPhotos}
            detail={`${t.photos(props.model.totalPhotoCount)}${props.model.timelineRange ? ` · ${props.model.timelineRange}` : ""}`}
            view="timeline"
            previousView={props.previousView ?? null}
            pillAnimationsEnabled={!(props.isLeaving ?? false)}
            onSwitchView={props.onReturn}
          />
        )}

        {props.model.albums.length > 0 && (
          <div class="sticky top-[calc(var(--flight-bar)+env(safe-area-inset-top,0px))] z-10 -mx-4 mt-8 flex items-center gap-4 border-y border-line bg-paper/95 py-3 pl-4 backdrop-blur sm:-mx-6 sm:pl-6 lg:-mx-10 lg:pl-10">
            <div
              ref={(el) => {
                albumShellRef = el;
              }}
              data-scroll-fade-shell
              class="scroll-fade-shell min-w-0 flex-1 pr-4 sm:pr-6 lg:pr-10"
            >
              <button
                type="button"
                data-scroll-fade-prev
                aria-label={t.scrollLeft}
                class="scroll-fade-arrow scroll-fade-arrow-prev"
              >
                <Icon svg={CaretLeftSvg} class="h-3.5 w-3.5" />
              </button>
              <div
                ref={(el) => {
                  albumTrackRef.current = el;
                }}
                role="group"
                aria-label={t.filterCitiesLabel}
                data-scroll-fade-x
                data-scroll-fade-managed
                class="relative isolate flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <span
                  ref={(el) => {
                    albumPillRef.current = el;
                  }}
                  aria-hidden="true"
                  class="sliding-pill absolute left-0 top-0 z-10 origin-center rounded-full bg-ink-800 opacity-0"
                />
                <button
                  ref={registerAlbumChip(ALL_ALBUMS_KEY)}
                  type="button"
                  aria-pressed={props.model.selectedAlbumId === null ? "true" : "false"}
                  onClick={() => props.onSelectAlbum(null)}
                  class={cn(
                    ALBUM_CHIP_CLASS_NAME,
                    albumPillReady()
                      ? "aria-pressed:border-transparent aria-pressed:bg-transparent"
                      : "aria-pressed:border-ink-800 aria-pressed:bg-ink-800",
                  )}
                >
                  <span class="relative z-20">{t.all}</span>
                  <span
                    class={cn(
                      "relative z-20 font-mono text-[11px] transition-colors",
                      props.model.selectedAlbumId === null ? "text-ink-300" : "text-ink-500",
                    )}
                  >
                    {props.model.allPhotoCount}
                  </span>
                </button>
                <For each={props.model.albums} keyed={(album) => album.id}>
                  {(album) => {
                    const pressed = () => props.model.selectedAlbumId === album().id;
                    return (
                      <button
                        ref={(button) => registerAlbumChip(album().id)(button)}
                        type="button"
                        aria-pressed={pressed() ? "true" : "false"}
                        onClick={() => props.onSelectAlbum(album().id)}
                        class={cn(
                          ALBUM_CHIP_CLASS_NAME,
                          albumPillReady()
                            ? "aria-pressed:border-transparent aria-pressed:bg-transparent"
                            : "aria-pressed:border-ink-800 aria-pressed:bg-ink-800",
                        )}
                      >
                        <span class="relative z-20">{album().title}</span>
                        <span
                          class={cn(
                            "relative z-20 font-mono text-[11px] transition-colors",
                            pressed() ? "text-ink-300" : "text-ink-500",
                          )}
                        >
                          {album().count}
                        </span>
                      </button>
                    );
                  }}
                </For>
              </div>
              <button
                type="button"
                data-scroll-fade-next
                aria-label={t.scrollRight}
                class="scroll-fade-arrow scroll-fade-arrow-next right-4 sm:right-6 lg:right-10"
              >
                <Icon svg={CaretRightSvg} class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div
          ref={(el) => {
            props.wallRef.current = el;
          }}
          class={cn(
            "min-w-0 py-8 sm:py-10",
            props.model.visiblePeriods.length > 1 && "pr-6 md:pr-12",
          )}
        >
          {props.model.visiblePeriods.length === 0 ? (
            <div class="flex min-h-56 flex-col items-center justify-center gap-2.5 rounded-[10px] border border-dashed border-ink-200 px-6 text-center">
              <h2 class="text-[17px] font-medium text-ink-800">
                {props.model.selectedAlbumId ? t.emptyAlbum : t.empty}
              </h2>
              <p class="text-[13px] text-ink-500">{t.emptyHint}</p>
              {props.model.selectedAlbumId && (
                <button
                  type="button"
                  onClick={props.onReturn}
                  class="mt-1 min-h-10 rounded-[6px] text-[13px] font-medium text-ink-800 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  {t.backToWall}
                </button>
              )}
            </div>
          ) : (
            <div class="space-y-12 md:space-y-16">
              {props.model.visiblePeriods.map((period, indexInList) => (
                <PhotoPeriodSection
                  baseUrl={props.baseUrl}
                  period={period}
                  cities={periodCities(period, albumTitles())}
                  monthCatalog={props.monthCatalogs[period.month]}
                  albumId={props.model.selectedAlbumId}
                  error={props.monthErrors[period.month]}
                  eager={indexInList === 0}
                  containerWidth={containerWidth()}
                  onVisible={props.onLoadMonth}
                  onRetry={props.onRetryMonth}
                  onOpenPhoto={props.onOpenPhoto}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {(props.showRail ?? true) && props.model.visiblePeriods.length > 1 && (
        <PhotoTimeRail
          periods={props.model.visiblePeriods}
          activeMonth={props.activeMonth}
          albumId={props.model.selectedAlbumId}
          onSelect={props.onJumpMonth}
        />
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
