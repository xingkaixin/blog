import { createEffect, createSignal } from "solid-js";

// iOS 键盘只缩小视觉视口，fixed 元素仍贴着布局视口底部，两者的差就是被键盘盖住的高度。
export function useKeyboardInset(active: () => boolean) {
  const [inset, setInset] = createSignal(0);

  createEffect(active, (isActive) => {
    const viewport = window.visualViewport;
    if (!isActive || !viewport) {
      setInset(0);
      return undefined;
    }

    const update = () => {
      setInset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      setInset(0);
    };
  });

  return inset;
}
