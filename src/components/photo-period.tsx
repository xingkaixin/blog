import type { JSX } from "@solidjs/web";
import { For, createMemo, createEffect, untrack } from "solid-js";
import { useRegisterPhotoThumbnail } from "@/components/photo-thumbnail-registry";
import { usePhotoLocale, usePhotoMessages } from "@/hooks/use-photo-messages";
import { formatPhotoCapturedAt } from "@/lib/photo-captured-at";
import {
  PHOTO_THUMBNAIL_WIDTH,
  photoAvifSrcSet,
  photoVariantSrcSet,
  photoVariantUrl,
  type PhotoMonthCatalog,
  type PhotoPeriod,
  type PhotoRecord,
} from "@/lib/photo-catalog";
import { buildJustifiedRows } from "@/lib/photo-layout";

type PhotoPeriodSectionProps = {
  baseUrl: string;
  period: PhotoPeriod;
  cities: string;
  monthCatalog?: PhotoMonthCatalog;
  albumId: string | null;
  error?: string;
  eager: boolean;
  containerWidth: number;
  onVisible: (period: PhotoPeriod) => void;
  onRetry: (period: PhotoPeriod) => void;
  onOpenPhoto: (photo: PhotoRecord, trigger?: HTMLElement | null) => void;
};

type PhotoGridProps = {
  baseUrl: string;
  photos: PhotoRecord[];
  eager: boolean;
  containerWidth: number;
  onOpenPhoto: (photo: PhotoRecord, trigger?: HTMLElement | null) => void;
};

type PhotoFrameStyle = JSX.CSSProperties & {
  "--photo-width": string;
  "--photo-height": string;
};

type PlaceholderStyle = JSX.CSSProperties & {
  "--photo-mobile-rows": number;
  "--photo-desktop-rows": number;
};

// 接触印相面板的左右内边距（px），排版宽度要扣掉它
const SHEET_PADDING = 14;
const FRAME_GAP = 6;

function formatMonth(month: string): string {
  return month.replace("-", ".");
}

function formatFrameDate(capturedAt: string): string {
  return capturedAt.slice(5, 10).replace("-", ".");
}

function formatFrameClock(capturedAt: string): string {
  return capturedAt.slice(11, 16);
}

export function PhotoPeriodSection(props: PhotoPeriodSectionProps) {
  const t = usePhotoMessages();
  let sectionRef: HTMLElement | null = null;
  const requestVisible = () => props.onVisible(props.period);
  const expectedCount = createMemo(() =>
    props.albumId ? (props.period.albumCounts[props.albumId] ?? 0) : props.period.count,
  );
  const photos = createMemo(
    () =>
      props.monthCatalog?.photos.filter(
        (photo) => !props.albumId || photo.albumIds.includes(props.albumId),
      ) ?? [],
  );

  createEffect(
    () => [props.error, props.monthCatalog, props.period] as const,
    ([error, catalog]) => {
      const section = sectionRef;
      if (!section || catalog || error) {
        return undefined;
      }
      if (!("IntersectionObserver" in window)) {
        requestVisible();
        return undefined;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            requestVisible();
          }
        },
        { rootMargin: "1400px 0px" },
      );
      observer.observe(section);
      return () => observer.disconnect();
    },
  );

  return (
    <section
      ref={(el) => {
        sectionRef = el;
      }}
      id={`photo-month-${props.period.month}`}
      data-photo-month={props.period.month}
      class="scroll-mt-28"
    >
      <div class="mb-4 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
        <div class="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1">
          <h2 class="font-mono text-2xl font-medium tracking-tight text-ink-800 sm:text-[32px]">
            {formatMonth(props.period.month)}
          </h2>
          {props.cities && (
            <span class="font-serif text-lg font-semibold text-ink-700 sm:text-xl">
              {props.cities}
            </span>
          )}
        </div>
        <span class="font-mono text-xs text-ink-500">{t.photos(expectedCount())}</span>
      </div>

      <div class="flex flex-col gap-3 rounded-[6px] bg-surface p-1.5 md:px-3.5 md:pb-4 md:pt-3">
        <span aria-hidden="true" class="film-sprockets hidden md:block" />
        {props.monthCatalog ? (
          <PhotoGrid
            baseUrl={props.baseUrl}
            photos={photos()}
            eager={props.eager}
            containerWidth={props.containerWidth}
            onOpenPhoto={props.onOpenPhoto}
          />
        ) : props.error ? (
          <div class="flex min-h-48 flex-col items-center justify-center gap-3 px-5 text-center">
            <p class="text-sm text-ink-600">{t.monthFailed}</p>
            <button
              type="button"
              onClick={() => props.onRetry(props.period)}
              class="rounded-full border border-line bg-paper px-4 py-2 text-sm font-medium text-ink-700 transition-[transform,border-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-[0.97]"
            >
              {t.retry}
            </button>
          </div>
        ) : (
          <PhotoPeriodPlaceholder count={expectedCount()} />
        )}
      </div>
    </section>
  );
}

function PhotoPeriodPlaceholder(props: { count: number }) {
  const t = usePhotoMessages();
  const style = (): PlaceholderStyle => ({
    "--photo-mobile-rows": Math.max(1, Math.ceil(props.count / 3)),
    "--photo-desktop-rows": Math.max(1, Math.ceil(props.count / 4)),
  });

  return (
    <div
      role="status"
      aria-label={t.loadingMonth}
      class="photo-period-placeholder grid grid-cols-3 gap-0.5 md:grid-cols-4 md:gap-1"
      style={style()}
    >
      {Array.from({ length: Math.min(12, Math.max(3, props.count)) }, () => (
        <span aria-hidden="true" class="aspect-square bg-ink-100 even:bg-ink-50" />
      ))}
    </div>
  );
}

function PhotoGrid(props: PhotoGridProps) {
  const t = usePhotoMessages();
  const locale = usePhotoLocale();
  const rows = createMemo(() => {
    const sheetWidth = props.containerWidth - SHEET_PADDING * 2;
    const targetRowHeight = Math.min(300, Math.max(200, sheetWidth / 5));
    return buildJustifiedRows(props.photos, {
      containerWidth: sheetWidth,
      targetRowHeight,
      gap: FRAME_GAP,
    });
  });
  // 片号按拍摄先后递增，最新一张号码最大
  const frameNumbers = createMemo(
    () => new Map(props.photos.map((photo, index) => [photo.id, props.photos.length - index])),
  );

  return (
    <div class="photo-gallery">
      {props.containerWidth === 0 ? (
        <PhotoPeriodPlaceholder count={props.photos.length} />
      ) : (
        <For each={rows()} keyed={(row) => row.items[0].photo.id}>
          {(row, rowIndex) => (
            <div class="photo-row">
              <For each={row().items} keyed={(item) => item.photo.id}>
                {(item, itemIndex) => (
                  <PhotoTile
                    baseUrl={props.baseUrl}
                    photo={item().photo}
                    style={{
                      "--photo-width": `${item().width}px`,
                      "--photo-height": `${item().height}px`,
                    }}
                    displayWidth={item().width}
                    eager={props.eager && rowIndex() === 0 && itemIndex() < 4}
                    label={t.viewPhoto(formatPhotoCapturedAt(item().photo.capturedAt, locale))}
                    frameNumber={frameNumbers().get(item().photo.id)}
                    onOpenPhoto={props.onOpenPhoto}
                  />
                )}
              </For>
            </div>
          )}
        </For>
      )}
    </div>
  );
}

function PhotoTile(props: {
  baseUrl: string;
  photo: PhotoRecord;
  style: PhotoFrameStyle;
  displayWidth: number;
  eager: boolean;
  label: string;
  frameNumber: number | undefined;
  onOpenPhoto: (photo: PhotoRecord, trigger?: HTMLElement | null) => void;
}) {
  const thumbnailRef = useRegisterPhotoThumbnail(untrack(() => props.photo.id));
  const sizes = () => `(max-width: 767px) 33vw, ${props.displayWidth}px`;
  const avifSrcSet = createMemo(() => photoAvifSrcSet(props.baseUrl, props.photo));

  return (
    <figure class="photo-frame" style={props.style}>
      <button
        ref={thumbnailRef}
        type="button"
        class="photo-tile group relative block overflow-hidden focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent active:opacity-90"
        style={{ "background-color": props.photo.placeholderColor }}
        data-photo-id={props.photo.id}
        aria-label={props.label}
        onClick={(event) => props.onOpenPhoto(props.photo, event.currentTarget)}
      >
        <picture class="block h-full w-full">
          {avifSrcSet() && <source srcset={avifSrcSet()} sizes={sizes()} type="image/avif" />}
          <img
            crossorigin="anonymous"
            src={photoVariantUrl(props.baseUrl, props.photo, PHOTO_THUMBNAIL_WIDTH)}
            srcset={photoVariantSrcSet(props.baseUrl, props.photo)}
            sizes={sizes()}
            alt=""
            width={props.photo.width}
            height={props.photo.height}
            loading={props.eager ? "eager" : "lazy"}
            fetchpriority={props.eager ? "high" : "auto"}
            decoding="async"
            draggable={false}
            data-photo-reveal="pending"
            onLoad={(event) => event.currentTarget.setAttribute("data-photo-reveal", "ready")}
            class="h-full w-full select-none object-cover"
          />
        </picture>
      </button>
      <figcaption
        aria-hidden="true"
        class="hidden gap-2 overflow-hidden whitespace-nowrap font-mono text-[10px] tracking-[0.06em] md:flex"
      >
        <span class="shrink-0 text-film">{String(props.frameNumber).padStart(2, "0")}</span>
        <span class="shrink-0 text-ink-500">{formatFrameDate(props.photo.capturedAt)}</span>
        <span data-photo-frame-clock class="shrink-0 text-ink-500">
          {formatFrameClock(props.photo.capturedAt)}
        </span>
      </figcaption>
    </figure>
  );
}
