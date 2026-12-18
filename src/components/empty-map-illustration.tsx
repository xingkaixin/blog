import { createUniqueId, onSettled } from "solid-js";
import emptyMapRaw from "@/components/tactile/empty-map.svg?raw";
import { triggerEmptyMapDrop } from "@/lib/tactile-icons";

type EmptyMapIllustrationProps = {
  label?: string;
};

export function EmptyMapIllustration(props: EmptyMapIllustrationProps) {
  const uid = createUniqueId();
  const svgMarkup = emptyMapRaw.replaceAll("__ID__", `ti-smap-${uid}`);
  let hostRef: HTMLButtonElement | null = null;
  let timer = 0;

  const play = () => {
    clearTimeout(timer);
    const svg = hostRef?.querySelector<SVGSVGElement>("[data-ti-map-svg]") ?? null;
    triggerEmptyMapDrop(svg);
    timer = window.setTimeout(() => {
      svg?.classList.remove("ti-pin-dropping");
    }, 920);
  };

  onSettled(() => {
    play();
    return () => clearTimeout(timer);
  });

  return (
    <button
      ref={(el) => {
        hostRef = el;
      }}
      type="button"
      onMouseEnter={play}
      onClick={play}
      aria-label={props.label ?? "Replay empty map animation"}
      class="mb-2 inline-grid cursor-pointer place-items-center rounded-xl border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      innerHTML={svgMarkup}
    />
  );
}
