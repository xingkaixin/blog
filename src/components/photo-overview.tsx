import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { ShuffleIcon } from "@phosphor-icons/react/dist/csr/Shuffle";
import { useEffect, useRef, type CSSProperties } from "react";
import { useRegisterPhotoThumbnail } from "@/components/photo-thumbnail-registry";
import { usePhotoLocale, usePhotoMessages } from "@/hooks/use-photo-messages";
import { formatCaptureMonth } from "@/lib/photo-captured-at";
import {
  PHOTO_THUMBNAIL_WIDTH,
  photoHasAvifWidth,
  photoVariantUrl,
  type PhotoRecord,
} from "@/lib/photo-catalog";
import type { AlbumOverviewItem, PhotoYearActivity } from "@/lib/photo-wall-model";
import { attachScrollFade } from "@/lib/scroll-fade";
import { useSlidingPill } from "@/lib/sliding-pill";
import { cn } from "@/lib/utils";

type PhotoOverviewProps = {
  baseUrl: string;
  albumCount: number;
  photoCount: number;
  items: AlbumOverviewItem[];
  yearActivity: PhotoYearActivity[];
  previousView?: "overview" | "timeline" | null;
  pillAnimationsEnabled?: boolean;
  onOpenAlbum: (albumId: string | null) => void;
  onOpenMonth: (month: string) => void;
  onRandomPhoto: (trigger?: HTMLElement | null) => void;
};

const PAGE_CLASS_NAME = "mx-auto w-[min(1120px,86%)] pt-2";
const FOCUS_RING_CLASS_NAME =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";
const ROLL_CARD_COUNT = 7;
const MAX_BAR_HEIGHT = 96;

export function PhotoOverview({
  baseUrl,
  albumCount,
  photoCount,
  items,
  yearActivity,
  previousView = null,
  pillAnimationsEnabled = true,
  onOpenAlbum,
  onOpenMonth,
  onRandomPhoto,
}: PhotoOverviewProps) {
  const t = usePhotoMessages();
  const rollCards = items.slice(0, ROLL_CARD_COUNT);
  const rollLabels = items.slice(ROLL_CARD_COUNT);

  return (
    <div className={PAGE_CLASS_NAME}>
      <div className="flex flex-wrap items-center gap-4 border-b border-line py-5">
        <ViewSwitch
          view="overview"
          previousView={previousView}
          pillAnimationsEnabled={pillAnimationsEnabled}
          onSwitchView={() => onOpenAlbum(null)}
        />
        <span className="text-sm text-ink-500">{t.intro(albumCount, photoCount)}</span>
        <button
          type="button"
          onClick={(event) => onRandomPhoto(event.currentTarget)}
          className={cn(
            "ml-auto inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-600 transition-colors hover:text-accent active:scale-[0.97]",
            FOCUS_RING_CLASS_NAME,
          )}
        >
          <ShuffleIcon aria-hidden="true" className="h-4 w-4" />
          {t.random}
        </button>
      </div>

      {rollCards.length > 0 && (
        <section aria-labelledby="photo-rolls-title" className="mt-9">
          <h2 id="photo-rolls-title" className="sr-only">
            {t.cityRolls}
          </h2>
          <div className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {rollCards.map((item, index) => (
              <AlbumCard
                key={item.id}
                baseUrl={baseUrl}
                item={item}
                eager={index < 3}
                onOpen={() => onOpenAlbum(item.id)}
              />
            ))}
          </div>
        </section>
      )}

      {rollLabels.length > 0 && (
        <section aria-labelledby="photo-roll-labels-title" className="mt-16">
          <h2 id="photo-roll-labels-title" className="font-sans text-xl font-semibold text-ink-800">
            {t.otherRolls(rollLabels.length)}
          </h2>
          <ul className="mt-4 grid gap-x-8 border-t border-line sm:grid-cols-2 lg:grid-cols-4">
            {rollLabels.map((item) => (
              <li key={item.id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => onOpenAlbum(item.id)}
                  aria-label={t.openAlbum(item.title, item.count)}
                  className={cn(
                    "group flex min-h-13 w-full items-baseline gap-3 py-3.5 text-left",
                    FOCUS_RING_CLASS_NAME,
                  )}
                >
                  <RollNumber roll={item.roll} className="w-6" />
                  <span className="text-base font-medium text-ink-800 transition-colors group-hover:text-accent">
                    {item.title}
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex-1 border-b border-dotted border-ink-300"
                  />
                  <span className="font-mono text-xs text-ink-500">
                    {item.latestMonth} · {item.count}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {yearActivity.length > 0 && <YearActivity years={yearActivity} onOpenMonth={onOpenMonth} />}
    </div>
  );
}

export function PhotoWallPending() {
  return (
    <div className={PAGE_CLASS_NAME}>
      <div className="h-[85px] border-b border-line" />
      <div className="min-h-[420px]" />
    </div>
  );
}

export function PhotoWallLoading() {
  const t = usePhotoMessages();
  return (
    <div className={PAGE_CLASS_NAME} role="status" aria-label={t.loadingAlbums}>
      <div aria-hidden="true" className="flex items-center gap-4 border-b border-line py-5">
        <span data-photo-skeleton className="block h-11 w-48 rounded-full" />
        <span data-photo-skeleton className="ml-auto block h-6 w-24 rounded-[4px]" />
      </div>

      <section aria-hidden="true" className="mt-9">
        <div className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="flex flex-col gap-3">
              <span data-photo-skeleton className="block aspect-[1.48] w-full rounded-[6px]" />
              <div className="flex items-baseline justify-between gap-3">
                <span data-photo-skeleton className="block h-6 w-24 rounded-[4px]" />
                <span data-photo-skeleton className="block h-4 w-16 rounded-[4px]" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function PhotoWallError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = usePhotoMessages();
  return (
    <div className={PAGE_CLASS_NAME}>
      <PhotoArchiveHeader />
      <div
        role="alert"
        className="mt-10 flex min-h-72 flex-col items-center justify-center gap-4 rounded-[8px] border border-line bg-surface px-6 text-center"
      >
        <div>
          <h2 className="text-lg font-medium text-ink-800">{t.loadFailed}</h2>
          <p className="mt-2 text-sm leading-7 text-ink-500">{message}</p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className={cn(
            "rounded-full bg-ink-800 px-5 py-2 text-sm font-medium text-paper active:scale-[0.97]",
            FOCUS_RING_CLASS_NAME,
          )}
        >
          {t.reload}
        </button>
      </div>
    </div>
  );
}

export function PhotoArchiveHeader({
  title,
  detail,
  view,
  previousView = null,
  pillAnimationsEnabled = true,
  onSwitchView,
}: {
  title?: string;
  detail?: string;
  view?: "overview" | "timeline";
  previousView?: "overview" | "timeline" | null;
  pillAnimationsEnabled?: boolean;
  onSwitchView?: () => void;
}) {
  const t = usePhotoMessages();
  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="font-mono text-[11px] tracking-[0.18em] text-ink-500">
          {detail ?? t.readingArchive}
        </p>
        <h2 className="mt-2 font-sans text-3xl font-bold leading-tight tracking-tight text-ink-800 sm:text-4xl">
          {title ?? t.title}
        </h2>
      </div>
      {view && (
        <ViewSwitch
          view={view}
          previousView={previousView}
          pillAnimationsEnabled={pillAnimationsEnabled}
          onSwitchView={onSwitchView}
        />
      )}
    </header>
  );
}

function ViewSwitch({
  view,
  previousView = null,
  pillAnimationsEnabled = true,
  onSwitchView,
}: {
  view: "overview" | "timeline";
  previousView?: "overview" | "timeline" | null;
  pillAnimationsEnabled?: boolean;
  onSwitchView?: () => void;
}) {
  const t = usePhotoMessages();
  const { trackRef, pillRef, registerButton, ready } = useSlidingPill<"overview" | "timeline">(
    view,
    {
      initialKey: previousView,
      enabled: pillAnimationsEnabled,
    },
  );
  return (
    <div
      ref={trackRef}
      role="group"
      aria-label={t.viewSwitch}
      className="relative isolate flex self-start rounded-full border border-line bg-surface p-1 sm:self-auto"
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className="sliding-pill absolute left-0 top-0 z-10 origin-center rounded-full bg-ink-800 opacity-0"
      />
      <ViewSwitchButton
        buttonRef={registerButton("overview")}
        pressed={view === "overview"}
        pillReady={ready}
        label={t.byCity}
        onClick={view === "overview" ? undefined : onSwitchView}
      />
      <ViewSwitchButton
        buttonRef={registerButton("timeline")}
        pressed={view === "timeline"}
        pillReady={ready}
        label={t.byDate}
        onClick={view === "timeline" ? undefined : onSwitchView}
      />
    </div>
  );
}

function ViewSwitchButton({
  buttonRef,
  pressed,
  pillReady,
  label,
  onClick,
}: {
  buttonRef: (node: HTMLButtonElement | null) => void;
  pressed: boolean;
  pillReady: boolean;
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "min-h-10 rounded-full px-4 text-sm text-ink-500 transition-colors hover:text-ink-800 aria-pressed:text-paper",
        pillReady ? "aria-pressed:bg-transparent" : "aria-pressed:bg-ink-800",
        FOCUS_RING_CLASS_NAME,
      )}
    >
      <span className="relative z-20">{label}</span>
    </button>
  );
}

function RollNumber({ roll, className }: { roll: number; className?: string }) {
  return (
    <span className={cn("font-mono text-[11px] text-film", className)}>
      {String(roll).padStart(2, "0")}
    </span>
  );
}

function AlbumCard({
  baseUrl,
  item,
  eager,
  onOpen,
}: {
  baseUrl: string;
  item: AlbumOverviewItem;
  eager: boolean;
  onOpen: () => void;
}) {
  const t = usePhotoMessages();
  const cover = item.status === "ready" ? item.photos[0] : undefined;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.openAlbum(item.title, item.count)}
      className={cn("group flex w-full flex-col text-left rounded-[6px]", FOCUS_RING_CLASS_NAME)}
    >
      <span className="block aspect-[1.48] w-full overflow-hidden rounded-[6px] bg-line">
        <span className="block h-full w-full transition-transform duration-500 ease-(--ease-smooth-out) group-hover:scale-[1.06]">
          <FilmFrame
            baseUrl={baseUrl}
            photo={cover}
            loading={item.status === "loading"}
            eager={eager}
            registerThumbnail
          />
        </span>
      </span>
      <span className="mt-3 flex items-baseline justify-between gap-3">
        <span className="text-[20px] font-semibold tracking-tight text-ink-800 transition-colors group-hover:text-accent">
          {item.title}
        </span>
        <span className="shrink-0 text-sm text-ink-500">{t.photos(item.count)}</span>
      </span>
    </button>
  );
}

function FilmFrame({
  baseUrl,
  photo,
  loading,
  eager,
  registerThumbnail = false,
}: {
  baseUrl: string;
  photo: PhotoRecord | undefined;
  loading: boolean;
  eager: boolean;
  registerThumbnail?: boolean;
}) {
  const thumbnailRef = useRegisterPhotoThumbnail(registerThumbnail ? photo?.id : undefined);
  if (!photo) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "block h-full w-full bg-ink-100",
          loading && "animate-pulse motion-reduce:animate-none",
        )}
      />
    );
  }
  const avifSrc = photoHasAvifWidth(photo, PHOTO_THUMBNAIL_WIDTH)
    ? photoVariantUrl(baseUrl, photo, PHOTO_THUMBNAIL_WIDTH, "avif")
    : undefined;
  return (
    <picture className="block h-full w-full">
      {avifSrc && <source srcSet={avifSrc} type="image/avif" />}
      <img
        ref={thumbnailRef}
        src={photoVariantUrl(baseUrl, photo, PHOTO_THUMBNAIL_WIDTH)}
        alt=""
        width={photo.width}
        height={photo.height}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        decoding="async"
        data-photo-id={registerThumbnail ? photo.id : undefined}
        className="block h-full w-full object-cover"
        style={{ backgroundColor: photo.placeholderColor }}
      />
    </picture>
  );
}

function YearActivity({
  years,
  onOpenMonth,
}: {
  years: PhotoYearActivity[];
  onOpenMonth: (month: string) => void;
}) {
  const t = usePhotoMessages();
  const locale = usePhotoLocale();
  const shellRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const months = years.flatMap((year) => year.months);
  const peak = months.reduce((best, month) => (month.count > best.count ? month : best), months[0]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return undefined;
    }
    const handle = attachScrollFade(el, { axis: "x", shell: shellRef.current });
    return () => handle.destroy();
  }, [years.length]);

  return (
    <section aria-labelledby="photo-activity-title" className="mt-22">
      <h2 id="photo-activity-title" className="font-serif text-[22px] font-semibold text-ink-800">
        {t.developLog}
      </h2>
      <div ref={shellRef} data-scroll-fade-shell className="scroll-fade-shell mt-7">
        <button
          type="button"
          data-scroll-fade-prev
          aria-label={t.scrollLeft}
          className="scroll-fade-arrow scroll-fade-arrow-prev"
        >
          <CaretLeftIcon aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
        <div
          ref={scrollRef}
          data-scroll-fade-x
          data-scroll-fade-managed
          className="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div
            className="grid min-w-max grid-cols-[repeat(var(--years),minmax(96px,1fr))] gap-3 pointer-coarse:grid-cols-[repeat(var(--years),minmax(168px,1fr))]"
            style={{ "--years": years.length } as CSSProperties}
          >
            {years.map((year) => (
              <div key={year.year} className="flex flex-col gap-2.5">
                <div className="flex h-24 items-end gap-[3px] border-b border-ink-300">
                  {year.months.map((month) =>
                    month.count > 0 ? (
                      <button
                        key={month.month}
                        type="button"
                        onClick={() => onOpenMonth(month.month)}
                        aria-label={t.monthCell(
                          formatCaptureMonth(month.month, locale),
                          month.count,
                        )}
                        title={`${formatMonth(month.month)} · ${t.photos(month.count)}`}
                        className="group flex h-full flex-1 items-end focus-visible:outline-none"
                      >
                        <span
                          className={cn(
                            "w-full rounded-t-[1px] transition-colors group-hover:bg-accent group-focus-visible:bg-accent",
                            month.count * 2 >= peak.count ? "bg-accent" : "bg-ink-400",
                          )}
                          style={{
                            height: `${Math.min(MAX_BAR_HEIGHT, Math.round(Math.sqrt(month.count) * 10))}px`,
                          }}
                        />
                      </button>
                    ) : (
                      <span
                        key={month.month}
                        aria-hidden="true"
                        className="h-0.5 flex-1 bg-ink-200"
                      />
                    ),
                  )}
                </div>
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-ink-800">{year.year}</span>
                  <span className="text-ink-500">
                    {year.total > 0 ? t.photos(year.total) : "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <button
          type="button"
          data-scroll-fade-next
          aria-label={t.scrollRight}
          className="scroll-fade-arrow scroll-fade-arrow-next"
        >
          <CaretRightIcon aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}

function formatMonth(month: string): string {
  return month.replace("-", ".");
}
