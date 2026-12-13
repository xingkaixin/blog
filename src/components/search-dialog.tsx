import { onSettled, createSignal } from "solid-js";
import { SearchPanel, type SearchOpenSource } from "@/components/search-panel";
import { OPEN_SEARCH_EVENT } from "@/lib/site-events";

export type OpenSearchOptions = {
  source?: SearchOpenSource;
  triggerElement?: HTMLElement | null;
};

type SearchDialogProps = {
  initialSource?: SearchOpenSource;
  initialTriggerElement?: HTMLElement | null;
};

export function SearchDialog(props: SearchDialogProps) {
  const [open, setOpen] = createSignal(true);
  const [source, setSource] = createSignal<SearchOpenSource>(props.initialSource ?? "keyboard");
  const [triggerElement, setTriggerElement] = createSignal<HTMLElement | null>(
    props.initialTriggerElement ?? null,
  );

  onSettled(() => {
    const handleOpen = (event: Event) => {
      const detail =
        event instanceof CustomEvent ? (event.detail as OpenSearchOptions | undefined) : undefined;
      setSource(detail?.source === "pointer" ? "pointer" : "keyboard");
      setTriggerElement(detail?.triggerElement ?? null);
      setOpen(true);
    };
    window.addEventListener(OPEN_SEARCH_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, handleOpen);
  });

  return (
    <SearchPanel
      open={open()}
      onOpenChange={setOpen}
      source={source()}
      onSourceChange={setSource}
      triggerElement={triggerElement()}
    />
  );
}
