const variants = ["toss", "flip", "wave"] as const;
export type FlightTitleVariant = (typeof variants)[number];
const storageKey = "flight-title-motion";
let previous: string | null = null;

function pickMotion() {
  try {
    previous ??= sessionStorage.getItem(storageKey);
  } catch {
    // 禁用存储时，只在当前页面内避免重复。
  }
  const pool = variants.filter((variant) => variant !== previous);
  const next = pool[Math.floor(Math.random() * pool.length)];
  previous = next;
  try {
    sessionStorage.setItem(storageKey, next);
  } catch {
    // sessionStorage 可能只读。
  }
  return next;
}

type Pose = [
  ms: number,
  xEm?: number,
  yEm?: number,
  degrees?: number,
  scaleX?: number,
  scaleY?: number,
  easing?: string,
];

const lift = "cubic-bezier(0,0,.6,1)";
const fall = "cubic-bezier(.4,0,1,1)";
const spring = "cubic-bezier(.2,1.32,.35,1)";
const duration = 1900;

export function bindFlightTitle(
  title: HTMLElement,
  english: boolean,
  reduce: MediaQueryList,
  signal: AbortSignal,
) {
  const replay = title.querySelector<HTMLButtonElement>(".fh-replay")!;
  const glyphs = [...title.querySelectorAll<HTMLElement>(".fh-glyph")];
  const [first, second, third, last] = glyphs;
  const brush = title.querySelector(".fh-brush")!;
  const tips = title.querySelector(".fh-tips")!;

  function stop() {
    for (const animation of title.getAnimations({ subtree: true })) {
      animation.cancel();
    }
    last.removeAttribute("data-split");
  }

  function play(manual: boolean) {
    stop();
    const variant = pickMotion();
    if (manual) {
      title.dispatchEvent(
        new CustomEvent<{ variant: FlightTitleVariant }>("flight:title-motion", {
          bubbles: true,
          detail: { variant },
        }),
      );
    }

    function move(node: Element, poses: Pose[]) {
      const frames = poses.map(
        ([ms, x = 0, y = 0, angle = 0, sx = 1, sy = 1, easing = "ease-in-out"]) => ({
          offset: ms / duration,
          transform: `translate(${x}em, ${y}em) rotate(${angle}deg) scale(${sx}, ${sy})`,
          easing,
        }),
      );
      // 点击时跳过首屏留给飞机入场的时间。
      return node.animate(frames, { duration, delay: manual ? -460 : 0 });
    }

    if (variant === "wave") {
      const heights = [0.066, 0.072, 0.085, 0.225];
      glyphs.forEach((glyph, i) => {
        const t = 470 + i * 150;
        move(glyph, [
          [t],
          [t + 130, 0, 0.068, -3, 1.045, 0.86, lift],
          [t + 330, 0.002, -heights[i], 4, 0.95, 1.025, fall],
          [t + 510, 0.008, 0.041, 0, 1.045, 0.916, spring],
          [t + 700, 0, -0.022, -1, 0.99, 1.02],
          [t + 910],
        ]);
      });
      move(brush, [
        [460],
        [620, 0, 0.012, -0.7, 1.012, 0.97],
        [880, 0, -0.008, 0.35],
        [1100, 0, 0.014, 0.75, 1.01],
        [1250, 0, -0.009, -0.33],
        [1440, 0, 0.014, 0.67, 1.02, 0.94, spring],
        [1750],
      ]);
      return;
    }

    if (variant === "flip") {
      const target = english ? first : second;
      move(target, [
        [480],
        [660, 0, 0.055, -8, 1.02, 0.87],
        [870, 0, -0.022, 91, 0.78, 0.71],
        [1070, 0, -0.018, 186, 0.88, 0.89],
        [1170, 0, -0.014, 180, 0.92, 0.92],
        [1300, 0, -0.014, 180, 0.92, 0.92],
        [1500, 0, -0.025, 272, 0.78, 0.71],
        [1690, 0, 0.048, 363, 1.045, 0.89, spring],
        [1900, 0, 0, 360],
      ]);
      if (!english) {
        move(first, [
          [570],
          [860, -0.117, 0.01, -6, 0.96, 0.97],
          [1150, -0.055, 0, -3],
          [1490, -0.117, 0, -5, 0.96, 0.97],
          [1790],
        ]);
      }
      move(english ? second : third, [
        [590],
        [860, 0.111, 0.015, 6, 0.97, 0.965],
        [1160, 0.043, 0, 2],
        [1490, 0.112, 0.012, 5, 0.97, 0.97],
        [1810],
      ]);
      move(english ? third : last, [
        [630],
        [900, 0.097, 0, 4],
        [1200, 0.034, 0, 1],
        [1520, 0.09, 0, 4],
        [1870],
      ]);
      if (english) {
        move(last, [[660], [910, 0.115, 0, 4], [1210, 0.042, 0, 2], [1540, 0.1, 0, 3], [1890]]);
      }
      move(tips, [
        [850, 0, 0, 3],
        [1070, 0.025, -0.04, 12, 1.14, 1.14, spring],
        [1350, 0, 0, 3],
      ]);
      return;
    }

    if (english) {
      move(first, [
        [500],
        [700, 0.015, 0.055, 8, 1, 0.9],
        [960, -0.055, -0.03, -10, 0.97, 1.02],
        [1280, -0.04, 0, -4],
        [1550, -0.025, -0.01, -7],
        [1840],
      ]);
      move(second, [
        [580],
        [740, 0.03, 0.05, 4, 1.06, 0.85, lift],
        [990, 0.43, -0.47, 25, 0.94, 1.05, fall],
        [1190, 0.53, -0.12, -6],
        [1280, 0.53, 0.024, -10, 1.12, 0.68, lift],
        [1490, 0.4, -0.39, -24, 1, 1, fall],
        [1710, 0, 0.01, 3, 1.06, 0.94, spring],
        [1900],
      ]);
      move(third, [
        [570],
        [780, -0.04, 0.025, 4, 0.91, 0.9],
        [980, -0.19, 0.13, 0, 1.16, 0.52],
        [1180, -0.15, 0.1, 0, 1.1, 0.73],
        [1280, -0.15, 0.18, 0, 1.17, 0.38],
        [1490, -0.1, 0.07, -9, 1, 0.78],
        [1740, 0.02, 0, 4],
        [1900],
      ]);
      move(last, [[730], [990, 0.07, -0.008, 7], [1260, 0.11, 0, 9], [1560, 0.08, 0, 6], [1850]]);
    } else {
      last.setAttribute("data-split", "");
      move(second, [[460], [640, -0.01, 0.022, -4, 0.99, 0.96], [790, 0.018, -0.016, 3], [1080]]);
      move(third, [
        [490],
        [650, -0.03, 0.02, -5, 0.98, 0.95],
        [800, 0.039, -0.022, 6, 0.97, 1.02],
        [1010, -0.02, 0, -3],
        [1200],
        [1320, -0.018, 0.008, -3],
        [1620],
      ]);
      move(last, [
        [550],
        [710, 0.038, 0.058, 6, 1.035, 0.89],
        [850, 0.055, -0.008, -2, 0.985, 1.02],
        [1050, 0.046],
        [1280, 0.058, 0.025, 2, 1, 0.96],
        [1500, 0.045, 0, -2],
        [1760],
      ]);
      const cap = move(last.querySelector(".fh-cap")!, [
        [620],
        [740, 0, 0.049, -3, 1.05, 0.86, lift],
        [990, 0.135, -0.452, 17, 0.98, 1.03, fall],
        [1190, 0.035, -0.008, -5],
        [1280, 0.012, 0.205, -3, 1.14, 0.74, lift],
        [1500, -0.012, -0.25, -14, 0.97, 1.04, fall],
        [1690, 0, 0, 2],
        [1740, 0, 0.048, 0, 1.035, 0.93, spring],
        [1900],
      ]);
      cap.onfinish = () => last.removeAttribute("data-split");
      move(last.querySelector(".fh-legs")!, [
        [620],
        [740, 0, 0, 0, 1.035, 0.94],
        [840, 0, 0, 0, 0.96, 1.09],
        [1000, 0.008, 0, 0, 1.03, 0.96],
        [1190],
        [1280, 0, 0, 0, 1.11, 0.67, spring],
        [1410, 0, 0, 0, 0.96, 1.09],
        [1610],
        [1740, 0, 0, 0, 1.045, 0.936, spring],
        [1900],
      ]);
    }
    move(brush, [
      [1110],
      [1280, 0.015, 0.016, 0.9, 1.035, 0.84, spring],
      [1570],
      [1740, 0, 0.004, 0.26, 1.008, 0.95],
      [1900],
    ]);
  }

  const sync = () => {
    replay.hidden = reduce.matches;
    if (reduce.matches) {
      stop();
    }
  };
  replay.addEventListener("click", () => play(true), { signal });
  reduce.addEventListener("change", sync, { signal });
  signal.addEventListener("abort", stop, { once: true });
  sync();
  if (!reduce.matches) {
    play(false);
  }
}
