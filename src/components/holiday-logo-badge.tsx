import { createMemo } from "solid-js";
import { SealLogoSvg } from "@/components/seal-logo-svg";
import type { DayPart } from "@/lib/day-part";
import { holidayLogoUrl } from "@/lib/holiday-logos";
import type { LogoNodeId } from "@/lib/logo-orrery";

export function HolidayLogoBadge(props: {
  id: LogoNodeId;
  name: string;
  theme: string;
  night: boolean;
  dayPart: DayPart;
  motion: boolean;
  armed: boolean;
  interactive: boolean;
  coreRef?: (node: HTMLDivElement) => void;
  carrierRef: (node: HTMLButtonElement) => void;
  slingPathRef: (node: SVGPathElement) => void;
  onCarrierPointerDown: (event: PointerEvent & { currentTarget: HTMLButtonElement }) => void;
  onCarrierPointerMove: (event: PointerEvent & { currentTarget: HTMLButtonElement }) => void;
  onCarrierPointerEnd: (event: PointerEvent & { currentTarget: HTMLButtonElement }) => void;
  onLaunchClick?: () => void;
}) {
  const artwork = createMemo(() =>
    props.id === "seal" ? (
      <SealLogoSvg
        dayPart={props.dayPart}
        inverted={props.night}
        motion={props.motion}
        label={props.interactive ? `${props.name}，${props.theme}` : undefined}
      />
    ) : (
      <img
        src={holidayLogoUrl(props.id, props.night)}
        alt={props.interactive ? `${props.name}，${props.theme}` : ""}
        width={160}
        height={160}
        draggable={false}
      />
    ),
  );

  return (
    <div ref={props.coreRef} data-logo-core data-armed={props.armed ? "true" : undefined}>
      <span data-logo-pole="top" aria-hidden="true">
        {props.armed ? "松手换标 ↑" : "昼 · 正立"}
      </span>
      <svg data-logo-sling-svg viewBox="0 0 236 236" fill="none" aria-hidden="true">
        <circle data-sling-anchor cx="26" cy="118" r="3" />
        <circle data-sling-anchor cx="210" cy="118" r="3" />
        <path ref={props.slingPathRef} data-sling-cord d="M 26 118 Q 118 118 210 118" opacity="0" />
      </svg>
      <button
        ref={props.carrierRef}
        type="button"
        data-logo-core-carrier
        tabindex={props.interactive ? 0 : -1}
        aria-label={
          props.interactive ? `下拉弹射${props.name}到导航栏页眉，或点击立即切换` : undefined
        }
        onPointerDown={props.onCarrierPointerDown}
        onPointerMove={props.onCarrierPointerMove}
        onPointerUp={props.onCarrierPointerEnd}
        onPointerCancel={props.onCarrierPointerEnd}
        onLostPointerCapture={props.onCarrierPointerEnd}
        onClick={(event) => {
          // 仅键盘激活（detail === 0）直接触发换标，指针交互交由下方拖拽回弹判定。
          if (props.interactive && event.detail === 0) {
            props.onLaunchClick?.();
          }
        }}
      >
        <span data-logo-core-visual={props.interactive ? "day" : "night"}>{artwork()}</span>
      </button>
      <span data-logo-pole="bottom" aria-hidden="true">
        夜 · 颠倒
      </span>
    </div>
  );
}
