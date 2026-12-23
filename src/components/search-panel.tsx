import MagnifyingGlassSvg from "@phosphor-icons/core/regular/magnifying-glass.svg?raw";
import { createMemo, onSettled, createEffect, createSignal } from "solid-js";
import { EmptyMapIllustration } from "@/components/empty-map-illustration";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { localeFromLang } from "@/lib/i18n";
import { chromeMessages } from "@/lib/messages/chrome";
import { attachOverlayScrollbar } from "@/lib/overlay-scrollbar";
import { attachScrollFade } from "@/lib/scroll-fade";
import { highlightSearchText, loadSearchIndex, type SearchIndexItem } from "@/lib/search";
import { buildSearchPalette, type SearchPaletteItem } from "@/lib/search-palette";
import { SOUND_CHANGED_EVENT, SOUND_TOGGLE_EVENT, THEME_TOGGLE_EVENT } from "@/lib/site-events";
import { siteShortcuts } from "@/lib/site-shortcuts";
import { isSoundEnabled, playSound } from "@/lib/sound-engine";
import { OPEN_STAMPS_EVENT } from "@/lib/stamps";
import { cn } from "@/lib/utils";

export type SearchOpenSource = "pointer" | "keyboard";

type SearchPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source?: SearchOpenSource;
  onSourceChange?: (source: SearchOpenSource) => void;
  triggerElement?: HTMLElement | null;
};

const SEARCH_ORIGIN_VARS = [
  "--search-origin-x",
  "--search-origin-y",
  "--search-origin-sx",
  "--search-origin-sy",
] as const;

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isDesktopSearchViewport(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(min-width: 640px)").matches;
}

function getCssEasing(token: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || fallback;
}

function clearSearchOriginVars(element: HTMLElement): void {
  for (const name of SEARCH_ORIGIN_VARS) {
    element.style.removeProperty(name);
  }
}

export function SearchPanel(props: SearchPanelProps) {
  const locale = localeFromLang(document.documentElement.lang);
  const t = chromeMessages[locale];
  const [query, setQuery] = createSignal("");
  const [posts, setPosts] = createSignal<SearchIndexItem[]>([]);
  const [status, setStatus] = createSignal<"idle" | "loading" | "loaded" | "failed">("idle");
  const [activeIndex, setActiveIndex] = createSignal(0);
  const [popupMounted, setPopupMounted] = createSignal(false);
  const [soundEnabled, setSoundEnabled] = createSignal(isSoundEnabled());
  let mountedRef = true;
  let popupRef: HTMLDivElement | null = null;
  let suppressReturnFocusRef = false;
  let wasOpenRef = false;
  let suppressCloseSoundRef = false;

  const itemAnimationsRef = new Map<HTMLElement, Animation>();
  let pendingFlipTopsRef: Map<string, number> | null = null;
  const keyboardInset = useKeyboardInset(() => props.open);

  const handlePopupRef = (node: HTMLDivElement | null) => {
    popupRef = node;
    setPopupMounted(node !== null);
  };

  const cancelItemAnimations = () => {
    for (const anim of itemAnimationsRef.values()) {
      anim.cancel();
    }
    itemAnimationsRef.clear();
  };

  onSettled(() => {
    mountedRef = true;
    const syncSound = () => setSoundEnabled(isSoundEnabled());
    window.addEventListener(SOUND_CHANGED_EVENT, syncSound);
    window.addEventListener("storage", syncSound);
    return () => {
      mountedRef = false;
      window.removeEventListener(SOUND_CHANGED_EVENT, syncSound);
      window.removeEventListener("storage", syncSound);
      cancelItemAnimations();
    };
  });

  createEffect(
    () => props.open,
    (open) => {
      if (open) {
        suppressReturnFocusRef = false;
        suppressCloseSoundRef = false;
        setSoundEnabled(isSoundEnabled());
        if (!wasOpenRef) {
          playSound("search-open");
        }
        wasOpenRef = true;
        return;
      }
      if (wasOpenRef && !suppressCloseSoundRef) {
        playSound("search-close");
      }
      wasOpenRef = false;
      suppressCloseSoundRef = false;
      pendingFlipTopsRef = null;
      cancelItemAnimations();
      setQuery("");
      setActiveIndex(0);
    },
  );

  createEffect(
    () => [props.open, status()] as const,
    ([open, state]) => {
      if (!open || state !== "idle") {
        return;
      }

      setStatus("loading");
      void loadSearchIndex(locale)
        .then((index) => {
          if (mountedRef) {
            setPosts(index);
            setStatus("loaded");
          }
        })
        .catch(() => {
          if (mountedRef) {
            setStatus("failed");
          }
        });
    },
  );

  createEffect(
    () => ({
      open: props.open,
      mounted: popupMounted(),
      source: props.source,
      trigger: props.triggerElement,
    }),
    ({ open, mounted, source, trigger }) => {
      const popup = popupRef;
      if (!open || !mounted || !popup) {
        return;
      }

      if (source !== "pointer" || !isDesktopSearchViewport() || !trigger || !trigger.isConnected) {
        clearSearchOriginVars(popup);
        return;
      }

      const triggerRect = trigger.getBoundingClientRect();
      if (triggerRect.width <= 0 || triggerRect.height <= 0) {
        clearSearchOriginVars(popup);
        return;
      }

      const hasStartingStyle = popup.hasAttribute("data-starting-style");
      popup.style.transition = "none";
      popup.style.transform = "none";
      const popupRect = popup.getBoundingClientRect();
      if (popupRect.width > 0 && popupRect.height > 0) {
        const dx =
          triggerRect.left + triggerRect.width / 2 - (popupRect.left + popupRect.width / 2);
        const dy =
          triggerRect.top + triggerRect.height / 2 - (popupRect.top + popupRect.height / 2);
        const sx = triggerRect.width / popupRect.width;
        const sy = triggerRect.height / popupRect.height;
        popup.style.setProperty("--search-origin-x", `${dx}px`);
        popup.style.setProperty("--search-origin-y", `${dy}px`);
        popup.style.setProperty("--search-origin-sx", `${sx}`);
        popup.style.setProperty("--search-origin-sy", `${sy}`);
      } else {
        clearSearchOriginVars(popup);
      }
      popup.style.removeProperty("transform");
      if (hasStartingStyle) {
        popup.getBoundingClientRect();
      }
      popup.style.removeProperty("transition");
    },
  );

  const groups = createMemo(() =>
    buildSearchPalette(query(), status() === "loaded" ? posts() : null, locale, soundEnabled()),
  );

  const items = createMemo(() => groups().flatMap((group) => group.items));
  let resultsHostRef: HTMLDivElement | null = null;
  let resultsRef: HTMLDivElement | null = null;
  let shouldScrollActiveRef = false;
  const itemIndexById = createMemo(() => new Map(items().map((item, index) => [item.id, index])));
  const currentIndex = createMemo(() => (activeIndex() < items().length ? activeIndex() : 0));
  const activeItem = createMemo(() => items()[currentIndex()]);

  createEffect(
    () => [props.open && popupMounted()] as const,
    ([open]) => {
      const list = resultsRef;
      const host = resultsHostRef;
      if (!open || !list || !host) {
        return undefined;
      }
      const scrollbar = attachOverlayScrollbar(list, {
        host,
        maxThumbRatio: 0.4,
        lane: true,
      });
      return () => scrollbar.destroy();
    },
  );

  createEffect(
    () => [items(), props.open && popupMounted()] as const,
    ([, open]) => {
      const list = resultsRef;
      if (!open || !list) {
        return undefined;
      }
      const handle = attachScrollFade(list, { axis: "y" });
      const syncOverflowingRows = () => {
        for (const el of list.querySelectorAll<HTMLElement>(".row-fade-text")) {
          el.toggleAttribute("data-overflowing", el.scrollWidth > el.clientWidth + 1);
        }
        handle.sync();
      };
      const frameId = window.requestAnimationFrame(syncOverflowingRows);
      window.addEventListener("resize", syncOverflowingRows, { passive: true });
      return () => {
        window.cancelAnimationFrame(frameId);
        window.removeEventListener("resize", syncOverflowingRows);
        handle.destroy();
      };
    },
  );

  createEffect(
    () => [groups(), props.open] as const,
    ([, open]) => {
      const beforeTopById = pendingFlipTopsRef;
      pendingFlipTopsRef = null;
      cancelItemAnimations();

      if (!open || !beforeTopById || beforeTopById.size === 0 || prefersReducedMotion()) {
        return;
      }

      const duration = isDesktopSearchViewport() ? 120 : 160;
      const easing = getCssEasing("--ease-smooth-out", "cubic-bezier(0.22, 1, 0.36, 1)");
      for (const element of resultsRef?.querySelectorAll<HTMLElement>('[role="option"]') ?? []) {
        if (typeof element.animate !== "function") {
          continue;
        }
        const beforeTop = beforeTopById.get(element.id);
        if (beforeTop === undefined) {
          continue;
        }
        const rect = element.getBoundingClientRect();
        if (rect.height === 0) {
          continue;
        }
        const dy = beforeTop - rect.top;
        if (Math.abs(dy) < 0.5) {
          continue;
        }
        const anim = element.animate(
          [{ transform: `translate3d(0, ${dy}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
          { duration, easing },
        );
        itemAnimationsRef.set(element, anim);
        void anim.finished
          .catch(() => {})
          .finally(() => {
            if (itemAnimationsRef.get(element) === anim) {
              itemAnimationsRef.delete(element);
            }
          });
      }
    },
  );

  createEffect(
    () => props.open && activeItem(),
    (item) => {
      if (!item || !shouldScrollActiveRef) {
        return;
      }
      shouldScrollActiveRef = false;
      document.getElementById(item.id)?.scrollIntoView({
        behavior: "instant",
        block: "nearest",
        inline: "nearest",
      });
    },
  );

  const switchToKeyboardSource = () => {
    popupRef?.setAttribute("data-search-source", "keyboard");
    props.onSourceChange?.("keyboard");
  };

  const closeImmediately = () => {
    switchToKeyboardSource();
    props.onOpenChange(false);
  };

  const captureItemTops = () => {
    if (prefersReducedMotion()) {
      pendingFlipTopsRef = null;
      return;
    }
    const tops = new Map<string, number>();
    for (const element of resultsRef?.querySelectorAll<HTMLElement>('[role="option"]') ?? []) {
      const rect = element.getBoundingClientRect();
      if (rect.height > 0) {
        tops.set(element.id, rect.top);
      }
    }
    pendingFlipTopsRef = tops;
  };

  const activate = (item: SearchPaletteItem | undefined, animate = false) => {
    if (!item) {
      return;
    }
    if (item.kind !== "link") {
      suppressCloseSoundRef = true;
      if (item.kind === "stamps") {
        suppressReturnFocusRef = true;
      }
      closeImmediately();
      window.dispatchEvent(
        item.kind === "theme"
          ? new CustomEvent(THEME_TOGGLE_EVENT, { detail: { animate } })
          : item.kind === "sound"
            ? new Event(SOUND_TOGGLE_EVENT)
            : new Event(OPEN_STAMPS_EVENT),
      );
      return;
    }
    switchToKeyboardSource();
    document.getElementById(item.id)?.click();
  };

  const handleInputKeyDown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    // 部分输入法在候选词确认时已结束组合状态，但键码仍是 229。
    if (items().length === 0 || event.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      shouldScrollActiveRef = true;
      playSound("search-tick");
      setActiveIndex((currentIndex() + 1) % items().length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      shouldScrollActiveRef = true;
      playSound("search-tick");
      setActiveIndex((currentIndex() - 1 + items().length) % items().length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      activate(activeItem());
    }
  };

  return (
    <Dialog
      open={props.open}
      onDismiss={(reason) => (reason === "escape" ? closeImmediately() : props.onOpenChange(false))}
      popupRef={handlePopupRef}
      searchSource={props.source ?? "keyboard"}
      title={t.commandPalette}
      description={t.search.description}
      backdropClassName="max-sm:h-[100lvh]"
      finalFocus={() => {
        if (suppressReturnFocusRef) {
          return null;
        }
        if (props.triggerElement?.isConnected) {
          return props.triggerElement;
        }
        return null;
      }}
      style={{ "--keyboard-inset": `${keyboardInset()}px` }}
      class="pointer-events-none fixed bottom-0 left-0 top-auto max-h-none w-full max-w-none translate-x-0 translate-y-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none sm:bottom-auto sm:left-1/2 sm:top-[16dvh] sm:w-[min(620px,calc(100vw-2rem))] sm:-translate-x-1/2"
    >
      <div
        style={{ transform: "translate3d(0, calc(var(--keyboard-inset, 0px) * -1), 0)" }}
        class="pointer-events-auto flex max-sm:h-[82dvh] max-h-[min(82dvh,calc(100dvh-var(--keyboard-inset)-3rem))] w-full flex-col overflow-hidden rounded-t-[16px] border border-line bg-surface pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-20px_60px_-32px_rgba(20,21,26,0.55)] sm:rounded-[16px] sm:pb-0 sm:shadow-[0_30px_70px_-34px_rgba(20,21,26,0.55)]"
      >
        <div class="flex shrink-0 justify-center pb-1 pt-2 sm:hidden" aria-hidden="true">
          <span class="h-1 w-9 rounded-full bg-ink-200" />
        </div>

        <div class="flex h-[52px] shrink-0 items-center gap-3 border-b border-line px-4">
          <Icon svg={MagnifyingGlassSvg} class="h-4 w-4 shrink-0 text-ink-600" />
          <input
            aria-label={t.search.inputLabel}
            aria-controls="command-palette-results"
            aria-activedescendant={activeItem()?.id}
            autocomplete="off"
            enterkeyhint="search"
            value={query()}
            onInput={(event) => {
              const list = resultsRef;
              if (list && list.scrollTop > 0) {
                pendingFlipTopsRef = null;
                list.scrollTop = 0;
              } else {
                captureItemTops();
              }
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={t.searchLong}
            class="min-w-0 flex-1 bg-transparent font-mono text-sm text-ink-800 outline-none placeholder:text-ink-400"
          />
          {query().trim() && (
            <span
              aria-hidden="true"
              class="shrink-0 font-mono text-[10px] tabular-nums text-ink-400 max-sm:min-w-[62px] max-sm:text-right max-sm:text-ink-500"
            >
              {t.search.results(items().length)}
            </span>
          )}
          <span aria-live="polite" class="sr-only">
            {query().trim() ? t.search.results(items().length) : ""}
          </span>
          <button
            type="button"
            onClick={() => props.onOpenChange(false)}
            class="h-11 shrink-0 text-sm text-ink-500 sm:hidden"
          >
            {t.search.cancel}
          </button>
        </div>

        <div
          ref={(el) => {
            resultsHostRef = el;
          }}
          class="relative flex min-h-0 flex-col max-sm:flex-1"
        >
          <div
            ref={(el) => {
              resultsRef = el;
            }}
            id="command-palette-results"
            role="listbox"
            aria-label={t.search.resultsLabel}
            data-scroll-fade-y
            data-scroll-fade-managed
            class="min-h-0 flex-1 scroll-py-9 overflow-y-auto sm:max-h-[430px]"
          >
            {groups().length > 0 ? (
              <div class="min-h-64 py-1.5 sm:pr-4">
                {groups().map((group) => (
                  <section aria-label={group.label} class="flex flex-col">
                    <p class="px-4 pb-1 pt-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-400 max-sm:text-[11px] max-sm:text-ink-500">
                      {group.label}
                    </p>
                    {group.items.map((item) => {
                      const itemIndex = itemIndexById().get(item.id) ?? 0;
                      const selected = () => itemIndex === currentIndex();
                      const selectOnPointerMove = (
                        event: PointerEvent & { currentTarget: HTMLElement },
                      ) => {
                        if (event.pointerType === "mouse") {
                          shouldScrollActiveRef = false;
                          setActiveIndex(itemIndex);
                        }
                      };
                      const itemClassName = () =>
                        cn(
                          "grid min-h-10 w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-[5px] px-4 py-3 text-left transition-colors sm:ml-2 sm:flex sm:w-auto sm:items-center sm:rounded-[8px] sm:px-3 sm:py-2",
                          selected()
                            ? "bg-ink-50 text-ink-800 shadow-[inset_2px_0_0_var(--accent)]"
                            : "text-ink-700 hover:bg-ink-50",
                        );
                      const snippet = item.kind === "link" ? item.snippet : undefined;
                      const content = (
                        <>
                          <span class="hidden w-4 shrink-0 self-start pt-0.5 font-mono text-[11px] text-ink-300 sm:block">
                            {item.glyph}
                          </span>
                          <span class="contents min-w-0 flex-1 sm:block">
                            <span
                              data-overflow-tooltip
                              data-overflow-tooltip-text={item.title}
                              class="row-fade-text col-span-2 text-sm max-sm:text-[15px] max-sm:leading-[22px] max-sm:font-medium max-sm:text-pretty max-sm:whitespace-normal max-sm:wrap-anywhere"
                            >
                              <HighlightedText text={item.title} query={query()} />
                            </span>
                            {snippet && (
                              <span
                                data-overflow-tooltip
                                data-overflow-tooltip-text={snippet}
                                class="row-fade-text col-start-2 row-start-2 text-xs text-ink-500 sm:mt-0.5 sm:text-ink-400"
                              >
                                <HighlightedText text={snippet} query={query()} />
                              </span>
                            )}
                          </span>
                          <span
                            class={cn(
                              "col-start-1 row-start-2 shrink-0 font-mono text-[11px] text-ink-500 empty:hidden sm:self-start sm:pt-0.5 sm:text-[10px] sm:text-ink-400",
                              item.kind === "theme" && "pointer-coarse:hidden",
                            )}
                          >
                            {item.hint}
                          </span>
                        </>
                      );

                      return item.kind === "link" ? (
                        <a
                          id={item.id}

                          href={item.href}
                          data-astro-reload={item.reload ? "" : undefined}
                          role="option"
                          aria-selected={selected() ? "true" : "false"}
                          class={itemClassName()}
                          onPointerMove={selectOnPointerMove}
                          onFocus={() => setActiveIndex(itemIndex)}
                          onClick={() => {
                            suppressCloseSoundRef = true;
                            playSound("search-confirm");
                            closeImmediately();
                          }}
                        >
                          {content}
                        </a>
                      ) : (
                        <button
                          id={item.id}

                          type="button"
                          role="option"
                          aria-selected={selected() ? "true" : "false"}
                          class={itemClassName()}
                          onPointerMove={selectOnPointerMove}
                          onFocus={() => setActiveIndex(itemIndex)}
                          onClick={(event) => activate(item, event.detail > 0)}
                        >
                          {content}
                        </button>
                      );
                    })}
                  </section>
                ))}
                {status() === "failed" && (
                  <div
                    role="alert"
                    class="mx-4 my-2 flex items-center justify-between gap-3 rounded-[6px] border border-line bg-ink-50 px-3 py-2"
                  >
                    <span class="text-xs text-ink-500">{t.search.postsFailed}</span>
                    <Button variant="ghost" onClick={() => setStatus("idle")}>
                      {t.retry}
                    </Button>
                  </div>
                )}
              </div>
            ) : status() === "loading" ? (
              <PaletteLoading label={t.search.loading} />
            ) : status() === "failed" ? (
              <div
                role="alert"
                class="flex min-h-64 flex-col items-center justify-center px-6 text-center"
              >
                <p class="text-base text-ink-800">{t.search.indexFailed}</p>
                <p class="mt-2 text-sm text-ink-500">{t.search.indexFailedHint}</p>
                <Button variant="secondary" class="mt-4" onClick={() => setStatus("idle")}>
                  {t.search.reload}
                </Button>
              </div>
            ) : status() === "loaded" ? (
              <div class="flex min-h-64 flex-col items-center justify-center px-6 py-6 text-center">
                <EmptyMapIllustration
                  label={locale === "en" ? "Replay empty map animation" : "重播折纸地图图钉动效"}
                />
                <p class="text-base text-ink-800">{t.search.noResults}</p>
                <p class="mt-2 text-sm text-ink-500">{t.search.noResultsHint}</p>
              </div>
            ) : null}
          </div>
        </div>

        <div class="hidden h-10 shrink-0 items-center gap-5 border-t border-line bg-ink-50 px-4 font-mono text-[10px] text-ink-400 sm:pointer-fine:flex">
          <span>⏎ {t.search.open}</span>
          <span>↑↓ {t.search.move}</span>
          <span>
            {siteShortcuts.theme.hint} {t.flipWorld}
          </span>
          <span class="ml-auto">esc {t.search.close}</span>
        </div>
      </div>
    </Dialog>
  );
}

function HighlightedText(props: { text: string; query: string }) {
  const segments = createMemo(() => highlightSearchText(props.text, props.query));
  return (
    <>
      {segments().map((segment) =>
        segment.matched ? (
          <mark class="rounded-[2px] bg-accent-soft px-0.5 text-accent">{segment.text}</mark>
        ) : (
          <span>{segment.text}</span>
        ),
      )}
    </>
  );
}

function PaletteLoading(props: { label: string }) {
  return (
    <div role="status" aria-label={props.label} class="space-y-2 px-4 py-4">
      <span class="block h-2.5 w-20 bg-ink-100" />
      {Array.from({ length: 6 }, () => (
        <span aria-hidden="true" class="block h-10 bg-ink-50 even:bg-ink-100/60" />
      ))}
    </div>
  );
}
