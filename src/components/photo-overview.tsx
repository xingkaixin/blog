import CaretLeftSvg from "@phosphor-icons/core/regular/caret-left.svg?raw";
import CaretRightSvg from "@phosphor-icons/core/regular/caret-right.svg?raw";
import ShuffleSvg from "@phosphor-icons/core/regular/shuffle.svg?raw";
import { For, Show, untrack, createMemo, createEffect } from "solid-js";
import { useRegisterPhotoThumbnail } from "@/components/photo-thumbnail-registry";
import { Icon } from "@/components/ui/icon";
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

export function PhotoOverview(props: PhotoOverviewProps) {
  const t = usePhotoMessages();
  const rollCards = createMemo(() => props.items.slice(0, ROLL_CARD_COUNT));
  const rollLabels = createMemo(() => props.items.slice(ROLL_CARD_COUNT));

  return (
    <div class={PAGE_CLASS_NAME}>
      <div class="flex flex-wrap items-center gap-4 border-b border-line py-5">
        <ViewSwitch
          view="overview"
          previousView={props.previousView ?? null}
          pillAnimationsEnabled={props.pillAnimationsEnabled ?? true}
          onSwitchView={() => props.onOpenAlbum(null)}
        />
        <span class="text-sm text-ink-500">{t.intro(props.albumCount, props.photoCount)}</span>
        <button
          type="button"
          onClick={(event) => props.onRandomPhoto(event.currentTarget)}
          class={cn(
            "ml-auto inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-600 transition-colors hover:text-accent active:scale-[0.97]",
            FOCUS_RING_CLASS_NAME,
          )}
        >
          <Icon svg={ShuffleSvg} class="h-4 w-4" />
          {t.random}
        </button>
      </div>

      {rollCards().length > 0 && (
        <section aria-labelledby="photo-rolls-title" class="mt-9">
          <h2 id="photo-rolls-title" class="sr-only">
            {t.cityRolls}
          </h2>
          <div class="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            <For each={rollCards()} keyed={(item) => item.id}>
              {(item, index) => (
                <AlbumCard
                  baseUrl={props.baseUrl}
                  item={item()}
                  eager={index() < 3}
                  onOpen={() => props.onOpenAlbum(item().id)}
                />
              )}
            </For>
          </div>
        </section>
      )}

      {rollLabels().length > 0 && (
        <section aria-labelledby="photo-roll-labels-title" class="mt-16">
          <h2 id="photo-roll-labels-title" class="font-sans text-xl font-semibold text-ink-800">
            {t.otherRolls(rollLabels().length)}
          </h2>
          <ul class="mt-4 grid gap-x-8 border-t border-line sm:grid-cols-2 lg:grid-cols-4">
            <For each={rollLabels()} keyed={(item) => item.id}>
              {(item) => (
                <li class="border-b border-line">
                  <button
                    type="button"
                    onClick={() => props.onOpenAlbum(item().id)}
                    aria-label={t.openAlbum(item().title, item().count)}
                    class={cn(
                      "group flex min-h-13 w-full items-baseline gap-3 py-3.5 text-left",
                      FOCUS_RING_CLASS_NAME,
                    )}
                  >
                    <RollNumber roll={item().roll} class="w-6" />
                    <span class="text-base font-medium text-ink-800 transition-colors group-hover:text-accent">
                      {item().title}
                    </span>
                    <span aria-hidden="true" class="flex-1 border-b border-dotted border-ink-300" />
                    <span class="font-mono text-xs text-ink-500">
                      {item().latestMonth} · {item().count}
                    </span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </section>
      )}

      {props.yearActivity.length > 0 && (
        <YearActivity years={props.yearActivity} onOpenMonth={props.onOpenMonth} />
      )}
    </div>
  );
}

export function PhotoWallPending() {
  return (
    <div class={PAGE_CLASS_NAME}>
      <div class="h-[85px] border-b border-line" />
      <div class="min-h-[420px]" />
    </div>
  );
}

export function PhotoWallLoading() {
  const t = usePhotoMessages();
  return (
    <div class={PAGE_CLASS_NAME} role="status" aria-label={t.loadingAlbums}>
      <div aria-hidden="true" class="flex items-center gap-4 border-b border-line py-5">
        <span data-photo-skeleton class="block h-11 w-48 rounded-full" />
        <span data-photo-skeleton class="ml-auto block h-6 w-24 rounded-[4px]" />
      </div>

      <section aria-hidden="true" class="mt-9">
        <div class="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, () => (
            <div class="flex flex-col gap-3">
              <span data-photo-skeleton class="block aspect-[1.48] w-full rounded-[6px]" />
              <div class="flex items-baseline justify-between gap-3">
                <span data-photo-skeleton class="block h-6 w-24 rounded-[4px]" />
                <span data-photo-skeleton class="block h-4 w-16 rounded-[4px]" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function PhotoWallError(props: { message: string; onRetry: () => void }) {
  const t = usePhotoMessages();
  return (
    <div class={PAGE_CLASS_NAME}>
      <PhotoArchiveHeader />
      <div
        role="alert"
        class="mt-10 flex min-h-72 flex-col items-center justify-center gap-4 rounded-[8px] border border-line bg-surface px-6 text-center"
      >
        <div>
          <h2 class="text-lg font-medium text-ink-800">{t.loadFailed}</h2>
          <p class="mt-2 text-sm leading-7 text-ink-500">{props.message}</p>
        </div>
        <button
          type="button"
          onClick={props.onRetry}
          class={cn(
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

export function PhotoArchiveHeader(props: {
  title?: string;
  detail?: string;
  view?: "overview" | "timeline";
  previousView?: "overview" | "timeline" | null;
  pillAnimationsEnabled?: boolean;
  onSwitchView?: () => void;
}) {
  const t = usePhotoMessages();
  return (
    <header class="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p class="font-mono text-[11px] tracking-[0.18em] text-ink-500">
          {props.detail ?? t.readingArchive}
        </p>
        <h2 class="mt-2 font-sans text-3xl font-bold leading-tight tracking-tight text-ink-800 sm:text-4xl">
          {props.title ?? t.title}
        </h2>
      </div>
      {props.view && (
        <ViewSwitch
          view={props.view}
          previousView={props.previousView ?? null}
          pillAnimationsEnabled={props.pillAnimationsEnabled ?? true}
          onSwitchView={props.onSwitchView}
        />
      )}
    </header>
  );
}

function ViewSwitch(props: {
  view: "overview" | "timeline";
  previousView?: "overview" | "timeline" | null;
  pillAnimationsEnabled?: boolean;
  onSwitchView?: () => void;
}) {
  const t = usePhotoMessages();
  const { trackRef, pillRef, registerButton, ready } = useSlidingPill<"overview" | "timeline">(
    () => props.view,
    {
      initialKey: untrack(() => props.previousView) ?? null,
      enabled: props.pillAnimationsEnabled ?? true,
    },
  );
  return (
    <div
      ref={(el) => {
        trackRef.current = el;
      }}
      role="group"
      aria-label={t.viewSwitch}
      class="relative isolate flex self-start rounded-full border border-line bg-surface p-1 sm:self-auto"
    >
      <span
        ref={(el) => {
          pillRef.current = el;
        }}
        aria-hidden="true"
        class="sliding-pill absolute left-0 top-0 z-10 origin-center rounded-full bg-ink-800 opacity-0"
      />
      <ViewSwitchButton
        buttonRef={registerButton("overview")}
        pressed={props.view === "overview"}
        pillReady={ready()}
        label={t.byCity}
        onClick={props.view === "overview" ? undefined : props.onSwitchView}
      />
      <ViewSwitchButton
        buttonRef={registerButton("timeline")}
        pressed={props.view === "timeline"}
        pillReady={ready()}
        label={t.byDate}
        onClick={props.view === "timeline" ? undefined : props.onSwitchView}
      />
    </div>
  );
}

function ViewSwitchButton(props: {
  buttonRef: (node: HTMLButtonElement) => void;
  pressed: boolean;
  pillReady: boolean;
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      ref={props.buttonRef}
      type="button"
      aria-pressed={props.pressed ? "true" : "false"}
      onClick={() => props.onClick?.()}
      class={cn(
        "min-h-10 rounded-full px-4 text-sm text-ink-500 transition-colors hover:text-ink-800 aria-pressed:text-paper",
        props.pillReady ? "aria-pressed:bg-transparent" : "aria-pressed:bg-ink-800",
        FOCUS_RING_CLASS_NAME,
      )}
    >
      <span class="relative z-20">{props.label}</span>
    </button>
  );
}

function RollNumber(props: { roll: number; class?: string }) {
  return (
    <span class={cn("font-mono text-[11px] text-film", props.class)}>
      {String(props.roll).padStart(2, "0")}
    </span>
  );
}

function AlbumCard(props: {
  baseUrl: string;
  item: AlbumOverviewItem;
  eager: boolean;
  onOpen: () => void;
}) {
  const t = usePhotoMessages();

  return (
    <button
      type="button"
      onClick={props.onOpen}
      aria-label={t.openAlbum(props.item.title, props.item.count)}
      class={cn("group flex w-full flex-col text-left rounded-[6px]", FOCUS_RING_CLASS_NAME)}
    >
      <span class="block aspect-[1.48] w-full overflow-hidden rounded-[6px] bg-line">
        <span class="block h-full w-full transition-transform duration-500 ease-(--ease-smooth-out) group-hover:scale-[1.06]">
          <Show
            when={props.item.photos[0]}
            keyed
            fallback={
              <span
                aria-hidden="true"
                class={cn(
                  "block h-full w-full bg-ink-100",
                  props.item.status === "loading" && "animate-pulse motion-reduce:animate-none",
                )}
              />
            }
          >
            {(photo) => <FilmFrame baseUrl={props.baseUrl} photo={photo} eager={props.eager} />}
          </Show>
        </span>
      </span>
      <span class="mt-3 flex items-baseline justify-between gap-3">
        <span class="text-[20px] font-semibold tracking-tight text-ink-800 transition-colors group-hover:text-accent">
          {props.item.title}
        </span>
        <span class="shrink-0 text-sm text-ink-500">{t.photos(props.item.count)}</span>
      </span>
    </button>
  );
}

function FilmFrame(props: { baseUrl: string; photo: PhotoRecord; eager: boolean }) {
  const thumbnailRef = useRegisterPhotoThumbnail(props.photo.id);
  const avifSrc = photoHasAvifWidth(props.photo, PHOTO_THUMBNAIL_WIDTH)
    ? photoVariantUrl(props.baseUrl, props.photo, PHOTO_THUMBNAIL_WIDTH, "avif")
    : undefined;
  return (
    <picture
      class="block h-full w-full"
      style={{ "background-color": props.photo.placeholderColor }}
    >
      {avifSrc && <source srcset={avifSrc} type="image/avif" />}
      <img
        ref={thumbnailRef}
        crossorigin="anonymous"
        src={photoVariantUrl(props.baseUrl, props.photo, PHOTO_THUMBNAIL_WIDTH)}
        alt=""
        width={props.photo.width}
        height={props.photo.height}
        loading={props.eager ? "eager" : "lazy"}
        fetchpriority={props.eager ? "high" : "auto"}
        decoding="async"
        data-photo-id={props.photo.id}
        data-photo-reveal="pending"
        onLoad={(event) => event.currentTarget.setAttribute("data-photo-reveal", "ready")}
        class="block h-full w-full object-cover"
      />
    </picture>
  );
}

function YearActivity(props: { years: PhotoYearActivity[]; onOpenMonth: (month: string) => void }) {
  const t = usePhotoMessages();
  const locale = usePhotoLocale();
  let shellRef: HTMLDivElement | null = null;
  let scrollRef: HTMLDivElement | null = null;
  const peak = createMemo(() =>
    Math.max(...props.years.flatMap((year) => year.months.map((month) => month.count))),
  );

  createEffect(
    () => [props.years.length],
    () => {
      const el = scrollRef;
      if (!el) {
        return undefined;
      }
      const handle = attachScrollFade(el, { axis: "x", shell: shellRef });
      return () => handle.destroy();
    },
  );

  return (
    <section aria-labelledby="photo-activity-title" class="mt-22">
      <h2 id="photo-activity-title" class="font-serif text-[22px] font-semibold text-ink-800">
        {t.developLog}
      </h2>
      <div
        ref={(el) => {
          shellRef = el;
        }}
        data-scroll-fade-shell
        class="scroll-fade-shell mt-7"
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
            scrollRef = el;
          }}
          data-scroll-fade-x
          data-scroll-fade-managed
          class="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div
            class="grid min-w-max grid-cols-[repeat(var(--years),minmax(96px,1fr))] gap-3 pointer-coarse:grid-cols-[repeat(var(--years),minmax(168px,1fr))]"
            style={{ "--years": props.years.length }}
          >
            {props.years.map((year) => (
              <div class="flex flex-col gap-2.5">
                <div class="flex h-24 items-end gap-[3px] border-b border-ink-300">
                  {year.months.map((month) =>
                    month.count > 0 ? (
                      <button
                        type="button"
                        onClick={() => props.onOpenMonth(month.month)}
                        aria-label={t.monthCell(
                          formatCaptureMonth(month.month, locale),
                          month.count,
                        )}
                        title={`${formatMonth(month.month)} · ${t.photos(month.count)}`}
                        class="group flex h-full flex-1 items-end focus-visible:outline-none"
                      >
                        <span
                          class={cn(
                            "w-full rounded-t-[1px] transition-colors group-hover:bg-accent group-focus-visible:bg-accent",
                            month.count * 2 >= peak() ? "bg-accent" : "bg-ink-400",
                          )}
                          style={{
                            height: `${Math.min(MAX_BAR_HEIGHT, Math.round(Math.sqrt(month.count) * 10))}px`,
                          }}
                        />
                      </button>
                    ) : (
                      <span aria-hidden="true" class="h-0.5 flex-1 bg-ink-200" />
                    ),
                  )}
                </div>
                <div class="flex justify-between font-mono text-xs">
                  <span class="text-ink-800">{year.year}</span>
                  <span class="text-ink-500">{year.total > 0 ? t.photos(year.total) : "—"}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <button
          type="button"
          data-scroll-fade-next
          aria-label={t.scrollRight}
          class="scroll-fade-arrow scroll-fade-arrow-next"
        >
          <Icon svg={CaretRightSvg} class="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}

function formatMonth(month: string): string {
  return month.replace("-", ".");
}
