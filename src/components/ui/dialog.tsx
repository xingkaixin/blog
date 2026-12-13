import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, onSettled, Show, untrack } from "solid-js";
import { cn } from "@/lib/utils";

type DialogProps = {
  open: boolean;
  title: string;
  description: string;
  class: string;
  style: JSX.CSSProperties;
  backdropClassName: string;
  backdropStyle?: JSX.CSSProperties;
  popupRef: (element: HTMLDivElement | null) => void;
  onDismiss: (reason: "outside" | "escape") => void;
  onCloseComplete?: () => void;
  finalFocus: () => HTMLElement | null | undefined;
  onKeyDown?: JSX.EventHandler<HTMLDivElement, KeyboardEvent>;
  searchSource?: "pointer" | "keyboard";
  children: JSX.Element;
};

export function Dialog(props: DialogProps) {
  let dialog!: HTMLDialogElement;
  let popup!: HTMLDivElement;
  let backdrop!: HTMLDivElement;
  const [mounted, setMounted] = createSignal(false);

  createEffect(
    () => props.open,
    (open) => {
      if (open) {
        setMounted(true);
        return;
      }
      if (!dialog?.isConnected) {
        return;
      }
      popup.setAttribute("data-ending-style", "");
      backdrop.setAttribute("data-ending-style", "");
      const finish = () => {
        if (props.open || !dialog.isConnected) {
          return;
        }
        const target = props.finalFocus();
        dialog.close();
        target?.focus({ preventScroll: true });
        props.popupRef(null);
        setMounted(false);
        props.onCloseComplete?.();
      };
      const animations =
        dialog
          .getAnimations?.({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations !== Infinity) ?? [];
      if (animations.length) {
        void Promise.allSettled(animations.map((a) => a.finished)).then(finish);
      } else {
        // 无动画时仍在 effect 内，只需取关闭瞬间的焦点目标。
        untrack(finish);
      }
    },
  );

  createEffect(
    () => mounted() && props.open,
    (open) => {
      if (!open) {
        return undefined;
      }
      popup.removeAttribute("data-ending-style");
      backdrop.removeAttribute("data-ending-style");
      popup.setAttribute("data-starting-style", "");
      backdrop.setAttribute("data-starting-style", "");
      dialog.showModal();
      props.popupRef(popup);
      const frame = requestAnimationFrame(() => {
        popup.getBoundingClientRect();
        popup.removeAttribute("data-starting-style");
        backdrop.removeAttribute("data-starting-style");
      });
      return () => cancelAnimationFrame(frame);
    },
  );

  onSettled(() => () => dialog?.close());
  return (
    <Show when={mounted()}>
      <dialog
        ref={(el) => {
          dialog = el;
        }}
        class="site-dialog fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0 text-inherit backdrop:bg-transparent"
        aria-label={props.title}
        aria-description={props.description}
        onCancel={(event) => {
          event.preventDefault();
          props.onDismiss("escape");
        }}
      >
        <div
          ref={(el) => {
            backdrop = el;
          }}
          class={cn(
            "dialog-backdrop fixed inset-0 z-40 bg-black/40 backdrop-blur-sm",
            props.backdropClassName,
          )}
          style={props.backdropStyle}
          onClick={() => props.onDismiss("outside")}
        />
        <div
          ref={(el) => {
            popup = el;
          }}
          class={cn("dialog-popup z-50 overscroll-contain", props.class)}
          style={props.style}
          data-command-palette={props.searchSource ? "" : undefined}
          data-search-source={props.searchSource}
          onKeyDown={props.onKeyDown}
        >
          {props.children}
        </div>
      </dialog>
    </Show>
  );
}
