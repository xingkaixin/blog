import { render } from "@solidjs/web";
import { SearchDialog, type OpenSearchOptions } from "@/components/search-dialog";
import { OPEN_SEARCH_EVENT } from "@/lib/site-events";

export type { OpenSearchOptions };

const roots = new WeakSet<HTMLElement>();

export function openSearchDialog(container: HTMLElement, options?: OpenSearchOptions): void {
  if (!container.isConnected) {
    return;
  }

  const normalized: Required<OpenSearchOptions> = {
    source: options?.source === "pointer" ? "pointer" : "keyboard",
    triggerElement: options?.triggerElement ?? null,
  };

  if (roots.has(container)) {
    window.dispatchEvent(
      new CustomEvent<Required<OpenSearchOptions>>(OPEN_SEARCH_EVENT, { detail: normalized }),
    );
    return;
  }

  container.replaceChildren();
  const dispose = render(
    () => (
      <SearchDialog
        initialSource={normalized.source}
        initialTriggerElement={normalized.triggerElement}
      />
    ),
    container,
  );
  roots.add(container);
  document.addEventListener(
    "astro:before-swap",
    () => {
      dispose();
      roots.delete(container);
    },
    { once: true },
  );
}
