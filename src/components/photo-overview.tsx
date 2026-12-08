import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { ShuffleIcon } from "@phosphor-icons/react/dist/csr/Shuffle";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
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

const PAGE_CLASS_NAME = "mx-auto max-w-340 px-4 pt-8 sm:px-6 lg:px-10 lg:pt-16";
const FOCUS_RING_CLASS_NAME =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";
const ROLL_CARD_COUNT = 6;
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
  const [featured, ...rest] = items;
  const rollCards = rest.slice(0, ROLL_CARD_COUNT);
  const rollLabels = rest.slice(ROLL_CARD_COUNT);

  return (
    <div className={PAGE_CLASS_NAME}>
      <section className="grid items-end gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="flex flex-col gap-7">
          <h1 className="font-serif text-[88px] font-black leading-[0.95] tracking-tight text-ink-800 sm:text-[136px]">
            {t.title}
          </h1>
          <p className="max-w-110 text-[17px] leading-[1.8] text-ink-600">
            {t.intro(albumCount, photoCount)}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onOpenAlbum(null)}
              className={cn(
                "inline-flex min-h-12 items-center rounded-full bg-ink-800 px-6 text-[15px] font-medium text-paper transition-transform active:scale-[0.97]",
                FOCUS_RING_CLASS_NAME,
              )}
            >
              {t.browseAll}
            </button>
            <button
              type="button"
              onClick={(event) => onRandomPhoto(event.currentTarget)}
              className={cn(
                "inline-flex min-h-12 items-center gap-2 rounded-full border border-ink-300 px-6 text-[15px] text-ink-800 transition-[transform,border-color] hover:border-ink-500 active:scale-[0.97]",
                FOCUS_RING_CLASS_NAME,
              )}
            >
              <ShuffleIcon aria-hidden="true" className="h-4 w-4" />
              {t.random}
            </button>
          </div>
        </div>
        {featured && (
          <FeaturedRoll baseUrl={baseUrl} item={featured} onOpen={() => onOpenAlbum(featured.id)} />
        )}
      </section>

      <div className="sticky top-[calc(60px+env(safe-area-inset-top,0px))] z-10 -mx-4 mt-16 border-y border-line bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:mt-24 lg:px-10">
        <ViewSwitch
          view="overview"
          previousView={previousView}
          pillAnimationsEnabled={pillAnimationsEnabled}
          onSwitchView={() => onOpenAlbum(null)}
        />
      </div>

      {rollCards.length > 0 && (
        <section aria-labelledby="photo-rolls-title" className="mt-12">
          <h2 id="photo-rolls-title" className="font-serif text-[28px] font-semibold text-ink-800">
            {t.cityRolls}
          </h2>
          <div className="mt-7 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {rollCards.map((item, index) => (
              <RollCard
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
        <section aria-labelledby="photo-roll-labels-title" className="mt-18">
          <h2
            id="photo-roll-labels-title"
            className="font-serif text-[22px] font-semibold text-ink-800"
          >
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
                  <span className="text-base text-ink-800 transition-colors group-hover:text-accent">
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
  const t = usePhotoMessages();
  return (
    <div className={PAGE_CLASS_NAME}>
      <section className="grid min-h-[420px] items-end gap-12 sm:min-h-[500px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="flex flex-col gap-7">
          <h1 className="font-serif text-[88px] font-black leading-[0.95] tracking-tight text-ink-800 sm:text-[136px]">
            {t.title}
          </h1>
          <div aria-hidden="true" className="h-[60px]" />
          <div aria-hidden="true" className="h-12" />
        </div>
      </section>
    </div>
  );
}

export function PhotoWallLoading() {
  const t = usePhotoMessages();
  return (
    <div className={PAGE_CLASS_NAME} role="status" aria-label={t.loadingAlbums}>
      <section className="grid items-end gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div className="flex flex-col gap-7">
          <h1 className="font-serif text-[88px] font-black leading-[0.95] tracking-tight text-ink-800 sm:text-[136px]">
            {t.title}
          </h1>
          <div aria-hidden="true" className="max-w-110 space-y-2.5 py-1">
            <span data-photo-skeleton className="block h-5 w-full rounded-[4px]" />
            <span data-photo-skeleton className="block h-5 w-3/4 rounded-[4px]" />
          </div>
          <div aria-hidden="true" className="flex flex-wrap gap-3">
            <span data-photo-skeleton className="block h-12 w-36 rounded-full" />
            <span data-photo-skeleton className="block h-12 w-32 rounded-full" />
          </div>
        </div>
        <div aria-hidden="true" className="flex w-full flex-col gap-5">
          <span data-photo-skeleton className="block h-4 w-24 rounded-[4px]" />
          <FilmStrip className="gap-2.5 p-3 sm:px-3.5">
            <span className="flex h-[220px] gap-2 sm:h-[320px]">
              {Array.from({ length: 4 }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    "relative flex min-w-0 flex-1 flex-col gap-2",
                    index === 3 && "max-sm:hidden",
                  )}
                >
                  <span data-photo-skeleton className="block h-3.5 w-8 rounded-[2px]" />
                  <span data-photo-skeleton className="block min-h-0 flex-1 rounded-[2px]" />
                </span>
              ))}
            </span>
          </FilmStrip>
          <div className="flex items-end justify-between gap-4">
            <span data-photo-skeleton className="block h-12 w-40 rounded-[4px] sm:h-16 sm:w-52" />
            <span data-photo-skeleton className="block h-4 w-32 rounded-[4px]" />
          </div>
        </div>
      </section>

      <div
        aria-hidden="true"
        className="sticky top-[calc(60px+env(safe-area-inset-top,0px))] z-10 -mx-4 mt-16 border-y border-line bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:mt-24 lg:px-10"
      >
        <span data-photo-skeleton className="block h-12 w-48 rounded-full" />
      </div>

      <section aria-hidden="true" className="mt-12">
        <span data-photo-skeleton className="block h-9 w-36 rounded-[4px]" />
        <div className="mt-7 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: ROLL_CARD_COUNT }, (_, index) => (
            <div key={index} className="flex flex-col gap-3.5">
              <FilmStrip className="gap-2 p-2.5">
                <span className="flex h-[168px] gap-1.5">
                  {Array.from({ length: 3 }, (_, frameIndex) => (
                    <span key={frameIndex} data-photo-skeleton className="min-w-0 flex-1" />
                  ))}
                </span>
              </FilmStrip>
              <div className="flex items-baseline justify-between gap-3">
                <span data-photo-skeleton className="block h-7 w-28 rounded-[4px]" />
                <span data-photo-skeleton className="block h-4 w-24 rounded-[4px]" />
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
        <h1 className="mt-3 font-serif text-[56px] font-black leading-none tracking-tight text-ink-800 sm:text-[80px]">
          {title ?? t.title}
        </h1>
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

function FeaturedRoll({
  baseUrl,
  item,
  onOpen,
}: {
  baseUrl: string;
  item: AlbumOverviewItem;
  onOpen: () => void;
}) {
  const t = usePhotoMessages();
  const frames = item.status === "ready" ? item.photos : Array.from({ length: 4 }, () => undefined);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.openAlbum(item.title, item.count)}
      className={cn(
        "group flex w-full flex-col gap-5 rounded-[8px] text-left",
        FOCUS_RING_CLASS_NAME,
      )}
    >
      <span className="font-mono text-[11px] tracking-[0.16em] text-accent">
        ● {item.latestMonth}
      </span>
      <FilmStrip className="gap-2.5 p-3 sm:px-3.5">
        <span className="flex h-[220px] gap-2 sm:h-[320px]">
          {frames.map((photo, index) => (
            <span
              key={photo?.id ?? index}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col gap-2",
                index === 3 && "max-sm:hidden",
              )}
            >
              <span aria-hidden="true" className="font-mono text-[10px] tracking-[0.1em] text-film">
                {index === 0 && "▸ "}
                {String(index + 1).padStart(2, "0")}
                {index % 2 === 1 && "A"}
              </span>
              <span className="relative min-h-0 flex-1">
                <FilmFrame
                  baseUrl={baseUrl}
                  photo={photo}
                  loading={item.status === "loading"}
                  eager
                  registerThumbnail
                />
                {index === 1 && (
                  <span
                    aria-hidden="true"
                    className="absolute -inset-x-2 -inset-y-2.5 -rotate-3 rounded-[48%_52%_46%_54%] border-[2.5px] border-accent"
                  />
                )}
              </span>
            </span>
          ))}
        </span>
      </FilmStrip>
      <span className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <span className="flex items-baseline gap-4">
          <span className="font-serif text-[48px] font-black leading-none text-ink-800 transition-colors group-hover:text-accent sm:text-[64px]">
            {item.title}
          </span>
          <span className="font-mono text-xs text-ink-500">
            ROLL {String(item.roll).padStart(2, "0")}
          </span>
        </span>
        <span className="font-mono text-[13px] text-ink-600">
          {item.latestMonth} · {t.photos(item.count)} →
        </span>
      </span>
    </button>
  );
}

function RollCard({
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
  const frames = item.status === "ready" ? item.photos : Array.from({ length: 3 }, () => undefined);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.openAlbum(item.title, item.count)}
      className={cn(
        "group flex w-full flex-col gap-3.5 rounded-[8px] text-left",
        FOCUS_RING_CLASS_NAME,
      )}
    >
      <FilmStrip className="gap-2 p-2.5 transition-transform duration-(--duration-fast) ease-(--ease-smooth-out) group-hover:-translate-y-0.5">
        <span className="flex h-[168px] gap-1.5">
          {frames.map((photo, index) => (
            <span key={photo?.id ?? index} className="min-w-0 flex-1">
              <FilmFrame
                baseUrl={baseUrl}
                photo={photo}
                loading={item.status === "loading"}
                eager={eager}
                registerThumbnail
              />
            </span>
          ))}
        </span>
      </FilmStrip>
      <span className="flex items-baseline justify-between gap-3">
        <span className="flex items-baseline gap-3">
          <RollNumber roll={item.roll} />
          <span className="font-serif text-[30px] font-black leading-none text-ink-800 transition-colors group-hover:text-accent">
            {item.title}
          </span>
        </span>
        <span className="font-mono text-xs text-ink-500">
          {item.latestMonth} · {t.photos(item.count)}
        </span>
      </span>
    </button>
  );
}

function FilmStrip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn("flex flex-col rounded-[6px] bg-surface", className)}>
      <span aria-hidden="true" className="film-sprockets" />
      {children}
      <span aria-hidden="true" className="film-sprockets" />
    </span>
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
