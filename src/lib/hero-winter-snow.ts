import type { FlightTitleVariant } from "@/lib/flight-title-motion";
import { playSound } from "@/lib/sound-engine";

export interface HeroWinterSnowHandle {
  startSnowing(): void;
  stopSnowing(): void;
  isSnowing(): boolean;
  hasSnow(): boolean;
  destroy(): void;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// 从零到满雪的自然堆积时长（秒）
const ACCUMULATE_SECONDS = 32;
// 手动点击标题动效的起播偏移，与 src/lib/flight-title-motion.ts 保持一致
const MANUAL_TITLE_OFFSET_MS = 460;

const GLYPH_CAPS: Record<string, string> = {
  颠: `<svg class="glyph-snow" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M12 24 C16 11 32 6 48 11 C54 13 58 10 66 8 C80 5 94 11 96 22 C97 29 90 33 82 29 C73 25 65 28 56 26 C46 24 38 30 27 28 C18 26 10 30 12 24 Z"/><path class="snow-fill-belly" d="M15 26 C26 22 38 22 50 21 C64 20 76 21 92 25 C89 31 82 32 74 28 C64 25 56 28 46 26 C36 25 28 31 18 28 Z"/><path class="snow-fill-top" d="M22 16 C32 9 44 10 54 14 C64 9 78 8 88 15 C78 13 66 14 55 18 C43 14 32 14 22 16 Z"/><path class="snow-outline" d="M12 24 C16 11 32 6 48 11 C54 13 58 10 66 8 C80 5 94 11 96 22"/></svg>`,
  倒: `<svg class="glyph-snow" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M10 25 C14 13 26 11 35 16 C44 9 60 8 71 14 C78 8 92 9 96 21 C98 28 91 32 84 28 C76 24 68 29 56 26 C46 24 38 29 29 27 C21 25 8 31 10 25 Z"/><path class="snow-fill-belly" d="M14 26 C24 22 34 23 44 21 C56 19 69 20 82 22 C87 23 91 24 93 26 C89 31 82 30 74 26 C64 25 56 28 44 26 C34 25 25 30 16 28 Z"/><path class="snow-fill-top" d="M18 18 C25 13 33 14 39 17 C49 11 61 11 71 15 C79 11 87 12 91 17 C83 15 76 16 69 19 C58 15 47 16 38 20 C30 17 24 17 18 18 Z"/><path class="snow-outline" d="M10 25 C14 13 26 11 35 16 C44 9 60 8 71 14 C78 8 92 9 96 21"/></svg>`,
  世: `<svg class="glyph-snow" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M14 25 C19 12 31 10 40 16 C46 7 60 6 68 15 C75 10 89 11 94 22 C96 29 89 33 81 29 C73 25 65 29 55 26 C45 24 38 30 28 28 C20 26 12 30 14 25 Z"/><path class="snow-fill-belly" d="M17 26 C28 22 39 22 50 20 C62 19 75 21 90 25 C87 31 80 31 72 27 C62 25 54 28 44 26 C34 25 27 30 19 28 Z"/><path class="snow-fill-top" d="M22 17 C29 12 36 14 42 17 C49 10 60 10 66 16 C75 12 83 13 88 18 C80 16 73 17 66 20 C57 14 49 15 41 20 C34 17 28 16 22 17 Z"/><path class="snow-outline" d="M14 25 C19 12 31 10 40 16 C46 7 60 6 68 15 C75 10 89 11 94 22"/></svg>`,
  界: `<svg class="glyph-snow" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M18 24 C23 11 40 6 58 7 C76 8 89 13 92 23 C94 30 86 33 78 29 C69 25 60 29 48 26 C38 24 30 30 22 28 C17 27 16 27 18 24 Z"/><path class="snow-fill-belly" d="M21 26 C33 21 48 20 64 21 C76 22 84 24 89 26 C86 31 79 31 70 27 C60 25 52 28 42 26 C34 25 28 30 22 28 Z"/><path class="snow-fill-top" d="M28 16 C38 10 54 9 68 11 C77 12 83 15 86 19 C76 16 64 15 52 15 C41 15 34 16 28 16 Z"/><path class="snow-outline" d="M18 24 C23 11 40 6 58 7 C76 8 89 13 92 23"/></svg>`,
  D: `<svg class="glyph-snow" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M6 25 C11 11 32 7 56 9 C76 11 89 16 92 25 C93 31 85 33 76 29 C64 24 51 28 36 26 C24 24 14 31 8 28 Z"/><path class="snow-fill-belly" d="M10 26 C26 21 48 20 70 22 C80 23 86 25 89 27 C85 32 77 30 66 27 C52 25 40 28 28 26 C18 25 14 30 10 26 Z"/><path class="snow-outline" d="M6 25 C11 11 32 7 56 9 C76 11 89 16 92 25"/></svg>`,
  o: `<svg class="glyph-snow is-xheight" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M14 26 C21 11 39 7 54 8 C72 9 85 15 88 25 C89 31 81 33 73 29 C62 24 52 28 40 26 C29 24 20 31 15 28 Z"/><path class="snow-fill-belly" d="M18 26 C32 21 48 20 66 22 C76 23 82 25 85 27 C81 31 74 30 64 27 C52 25 42 28 32 26 C24 25 20 29 18 26 Z"/><path class="snow-outline" d="M14 26 C21 11 39 7 54 8 C72 9 85 15 88 25"/></svg>`,
  w: `<svg class="glyph-snow is-xheight" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M6 25 C11 12 24 11 33 17 C42 10 56 10 65 17 C74 11 88 12 94 24 C95 30 88 32 80 28 C71 24 62 29 50 26 C39 24 31 29 21 27 C13 26 5 30 6 25 Z"/><path class="snow-fill-belly" d="M10 26 C22 22 36 22 50 22 C64 22 78 22 90 26 C87 31 80 30 72 27 C60 25 50 28 38 26 C26 25 18 30 10 26 Z"/><path class="snow-outline" d="M6 25 C11 12 24 11 33 17 C42 10 56 10 65 17 C74 11 88 12 94 24"/></svg>`,
  n: `<svg class="glyph-snow is-xheight" viewBox="0 0 100 42" aria-hidden="true"><path class="snow-fill-mid" d="M10 26 C17 11 36 7 56 8 C74 9 87 15 90 25 C91 31 83 33 75 29 C64 24 52 28 38 26 C26 24 16 31 11 28 Z"/><path class="snow-fill-belly" d="M14 26 C28 21 48 20 68 22 C78 23 84 25 87 27 C83 31 76 30 66 27 C52 25 42 28 30 26 C21 25 17 29 14 26 Z"/><path class="snow-outline" d="M10 26 C17 11 36 7 56 8 C74 9 87 15 90 25"/></svg>`,
  upside: `<svg class="glyph-snow is-upside-word" viewBox="0 0 360 72" aria-hidden="true"><path class="snow-fill-mid" d="M8 22 C16 8 34 6 48 14 C56 18 56 26 48 26 C36 25 24 27 12 28 C6 28 5 26 8 22 Z"/><path class="snow-fill-belly" d="M12 24 C24 20 38 20 50 23 C48 28 38 28 28 26 C20 25 16 28 12 24 Z"/><path class="snow-fill-mid" d="M84 44 C94 31 118 29 138 35 C154 29 178 30 192 38 C202 30 220 28 232 37 C236 44 228 48 218 44 C202 40 184 46 164 43 C144 40 124 47 104 45 C92 44 81 49 84 44 Z"/><path class="snow-fill-belly" d="M90 45 C124 39 172 39 226 43 C223 48 214 48 202 45 C180 42 154 46 128 44 C108 43 98 48 90 45 Z"/><path class="snow-fill-mid" d="M240 20 C248 8 268 7 280 16 C284 22 278 27 268 24 C258 22 250 25 242 24 C238 24 238 23 240 20 Z"/><path class="snow-fill-belly" d="M244 22 C256 18 268 19 278 22 C275 26 268 26 260 24 C252 22 248 25 244 22 Z"/><path class="snow-fill-mid" d="M294 44 C306 31 334 29 352 40 C356 46 348 50 338 46 C324 42 310 47 298 46 C292 46 291 47 294 44 Z"/><path class="snow-fill-belly" d="M298 45 C314 40 334 40 349 44 C346 49 338 49 328 46 C316 43 306 47 298 45 Z"/></svg>`,
};

const PREFIX_SNOW_ZH = `<svg class="fh-prefix-snow" viewBox="0 0 420 50" aria-hidden="true"><g><path class="snow-fill-mid" d="M18 32 C26 15 48 10 68 15 C82 11 98 15 102 27 C104 34 96 38 86 34 C74 30 62 35 48 32 C34 30 24 37 18 32 Z"/><path class="snow-fill-belly" d="M23 33 C42 27 68 26 97 31 C94 37 86 37 76 33 C62 30 48 34 36 33 C28 32 26 35 23 33 Z"/><path class="snow-outline" d="M18 32 C26 15 48 10 68 15 C82 11 98 15 102 27"/></g><g><path class="snow-fill-mid" d="M118 30 C128 14 154 9 180 12 C196 14 206 20 208 29 C209 36 200 39 190 35 C176 30 160 35 144 32 C132 30 122 36 118 30 Z"/><path class="snow-fill-belly" d="M124 31 C146 26 176 25 203 31 C199 37 190 37 178 33 C162 30 146 34 134 32 C128 31 126 34 124 31 Z"/><path class="snow-outline" d="M118 30 C128 14 154 9 180 12 C196 14 206 20 208 29"/></g><g><path class="snow-fill-mid" d="M236 33 C246 18 270 14 292 20 C302 23 308 28 306 34 C304 40 294 40 284 36 C272 32 258 37 244 36 C236 35 234 36 236 33 Z"/><path class="snow-fill-belly" d="M242 34 C260 29 282 29 302 34 C298 39 290 39 280 36 C268 33 254 36 242 34 Z"/><path class="snow-outline" d="M236 33 C246 18 270 14 292 20 C302 23 308 28 306 34"/></g><g><path class="snow-fill-mid" d="M326 29 C334 14 352 12 364 18 C376 11 398 11 410 23 C414 30 406 36 396 32 C384 28 370 33 356 30 C344 28 332 35 326 29 Z"/><path class="snow-fill-belly" d="M332 30 C354 25 382 24 406 29 C402 35 394 35 384 31 C370 28 354 32 340 30 C335 29 334 32 332 30 Z"/><path class="snow-outline" d="M326 29 C334 14 352 12 364 18 C376 11 398 11 410 23"/></g></svg>`;

const PREFIX_SNOW_EN = `<svg class="fh-prefix-snow" viewBox="0 0 460 56" aria-hidden="true"><path class="snow-fill-mid" d="M10 20 C20 6 44 5 58 14 C64 20 58 26 48 23 C36 20 22 25 12 24 C8 24 7 23 10 20 Z"/><path class="snow-fill-belly" d="M14 22 C28 18 44 18 56 21 C53 26 44 26 34 23 C24 21 18 25 14 22 Z"/><path class="snow-fill-mid" d="M74 36 C86 24 114 23 134 30 C142 18 164 11 184 18 C190 24 186 30 176 28 C162 25 148 34 134 36 C116 38 96 42 78 40 C72 39 71 39 74 36 Z"/><path class="snow-fill-belly" d="M80 37 C106 32 140 28 180 26 C176 31 164 31 150 34 C128 38 104 40 80 37 Z"/><path class="snow-fill-mid" d="M196 36 C210 24 236 23 254 31 C264 15 288 8 308 16 C316 22 312 28 302 26 C286 23 270 33 256 37 C236 40 214 42 200 40 C194 39 193 39 196 36 Z"/><path class="snow-fill-belly" d="M202 38 C228 33 264 28 304 25 C300 30 288 30 272 34 C248 39 224 41 202 38 Z"/><path class="snow-fill-mid" d="M326 35 C340 23 368 22 386 32 C398 16 424 14 446 28 C452 34 446 40 436 37 C420 33 400 39 380 37 C360 35 342 41 330 39 C324 38 323 38 326 35 Z"/><path class="snow-fill-belly" d="M332 37 C364 32 406 30 442 35 C438 40 428 40 416 37 C394 34 364 38 332 37 Z"/></svg>`;

// 严格按 src/assets/flight/plane.webp (1536x1024) 顶部轮廓拟合的机身积雪层
const PLANE_SNOW_SVG = `<svg class="fh-plane-snow" viewBox="0 0 1536 1024" aria-hidden="true">
  <g class="plane-snow-part" data-snow-part="hair">
    <path class="snow-fill-mid" d="M478 96 C486 64 510 32 544 21 C562 15 574 26 584 23 C602 10 634 8 656 26 C672 22 698 28 716 52 C724 64 720 79 706 78 C688 76 675 60 656 64 C638 68 628 52 606 54 C584 56 574 68 552 64 C530 60 518 82 500 94 C490 100 476 104 478 96 Z"/>
    <path class="snow-fill-belly" d="M484 95 C504 86 522 64 548 60 C570 57 584 48 608 46 C630 44 642 58 662 56 C680 54 696 68 712 72 C704 81 686 78 666 68 C646 72 628 56 606 58 C582 60 572 72 548 68 C524 64 512 88 494 98 C488 100 482 99 484 95 Z"/>
    <path class="snow-fill-top" d="M510 56 C524 34 546 24 566 28 C584 22 612 12 640 24 C664 26 688 32 702 48 C682 40 660 36 638 36 C614 26 586 34 566 40 C544 36 524 46 510 56 Z"/>
    <path class="snow-outline" d="M478 96 C486 64 510 32 544 21 C562 15 574 26 584 23 C602 10 634 8 656 26 C672 22 698 28 716 52"/>
  </g>
  <g class="plane-snow-part" data-snow-part="scarf">
    <path class="snow-fill-mid" d="M142 152 C164 134 198 127 236 134 C272 141 300 160 320 188 C324 195 316 202 308 197 C286 180 262 164 232 158 C202 152 174 156 152 163 C142 165 136 158 142 152 Z"/>
    <path class="snow-fill-belly" d="M148 159 C174 148 206 146 238 152 C268 158 292 174 314 192 C310 198 304 197 296 191 C272 174 248 162 222 158 C194 154 168 160 150 164 Z"/>
    <path class="snow-fill-mid" d="M46 244 C64 228 90 220 116 222 C122 223 122 233 114 235 C92 235 72 240 56 250 C48 254 41 249 46 244 Z"/>
  </g>
  <g class="plane-snow-part" data-snow-part="tail">
    <path class="snow-fill-mid" d="M120 392 C128 358 150 335 178 334 C206 333 234 358 256 392 C261 400 253 408 244 404 C226 393 210 375 186 373 C164 371 148 386 132 398 C124 403 118 399 120 392 Z"/>
    <path class="snow-fill-belly" d="M126 394 C144 378 162 365 186 366 C210 367 228 386 248 398 C244 405 236 404 226 396 C208 382 192 374 174 375 C156 376 142 390 130 399 Z"/>
    <path class="snow-fill-top" d="M142 358 C156 341 174 337 196 343 C214 348 230 364 242 380 C224 366 206 354 184 352 C166 350 154 356 142 358 Z"/>
    <path class="snow-outline" d="M120 392 C128 358 150 335 178 334 C206 333 234 358 256 392"/>
  </g>
  <g class="plane-snow-part" data-snow-part="hstab">
    <path class="snow-fill-mid" d="M18 622 C38 602 74 581 112 570 C119 568 122 578 115 583 C84 596 52 612 28 628 C20 632 13 627 18 622 Z"/>
    <path class="snow-fill-belly" d="M24 624 C50 607 82 591 114 579 C114 584 110 587 98 592 C72 604 46 618 28 629 Z"/>
  </g>
  <g class="plane-snow-part" data-snow-part="left-wing">
    <path class="snow-fill-mid" d="M42 842 C82 809 156 773 252 738 C362 698 486 658 604 621 C664 602 718 589 758 584 C768 583 772 596 762 602 C724 615 680 622 630 638 C576 655 540 676 482 692 C424 708 386 728 324 748 C258 770 218 792 152 815 C106 831 74 848 52 855 C42 858 34 849 42 842 Z"/>
    <path class="snow-fill-belly" d="M50 848 C96 824 152 802 224 776 C296 750 364 720 448 693 C532 666 610 634 694 612 C724 604 748 598 764 596 C756 608 712 618 648 638 C584 658 544 679 484 695 C424 711 384 732 322 752 C256 774 214 796 150 818 C106 833 74 850 52 856 Z"/>
    <path class="snow-fill-top" d="M78 820 C148 784 248 746 364 704 C480 662 604 624 736 592 C642 624 514 666 382 712 C258 755 154 794 78 820 Z"/>
    <path class="snow-outline" d="M42 842 C82 809 156 773 252 738 C362 698 486 658 604 621 C664 602 718 589 758 584"/>
  </g>
  <g class="plane-snow-part" data-snow-part="windshield">
    <path class="snow-fill-mid" d="M786 306 C806 276 832 259 858 258 C884 257 908 274 926 298 C930 305 922 312 914 308 C896 294 878 282 856 283 C834 284 814 297 798 312 C790 317 781 312 786 306 Z"/>
    <path class="snow-fill-belly" d="M794 307 C814 290 834 278 858 278 C882 278 900 290 918 304 C912 310 904 306 892 297 C876 286 862 284 846 286 C828 288 812 299 798 312 Z"/>
    <path class="snow-outline" d="M786 306 C806 276 832 259 858 258 C884 257 908 274 926 298"/>
  </g>
  <g class="plane-snow-part" data-snow-part="cowling">
    <path class="snow-fill-mid" d="M966 333 C1012 318 1068 304 1126 297 C1158 293 1188 293 1212 298 C1220 301 1218 314 1208 316 C1176 318 1142 322 1106 328 C1064 335 1024 344 980 347 C968 348 958 337 966 333 Z"/>
    <path class="snow-fill-belly" d="M976 342 C1022 335 1068 326 1114 320 C1150 315 1182 312 1210 311 C1208 317 1196 319 1172 321 C1132 325 1094 333 1054 340 C1020 346 994 349 976 347 Z"/>
    <path class="snow-fill-top" d="M990 328 C1038 314 1092 303 1146 300 C1170 299 1188 300 1200 303 C1168 306 1126 310 1082 318 C1044 325 1014 330 990 328 Z"/>
    <path class="snow-outline" d="M966 333 C1012 318 1068 304 1126 297 C1158 293 1188 293 1212 298"/>
  </g>
  <g class="plane-snow-part" data-snow-part="right-wing">
    <path class="snow-fill-mid" d="M1208 292 C1256 266 1326 238 1396 214 C1442 199 1482 193 1506 202 C1514 206 1512 217 1502 220 C1474 222 1438 228 1396 242 C1344 259 1290 278 1230 302 C1216 307 1200 298 1208 292 Z"/>
    <path class="snow-fill-belly" d="M1218 297 C1276 274 1338 250 1404 230 C1446 218 1478 212 1504 214 C1500 221 1484 224 1456 229 C1412 238 1362 256 1304 277 C1268 290 1240 300 1220 304 Z"/>
    <path class="snow-fill-top" d="M1236 280 C1292 254 1364 228 1438 208 C1462 202 1482 201 1496 205 C1462 210 1412 224 1354 244 C1304 261 1264 274 1236 280 Z"/>
    <path class="snow-outline" d="M1208 292 C1256 266 1326 238 1396 214 C1442 199 1482 193 1506 202"/>
  </g>
  <g class="plane-snow-part" data-snow-part="spats">
    <path class="snow-fill-mid" d="M674 880 C694 855 724 834 758 827 C766 826 769 836 762 841 C736 850 712 864 690 884 C682 890 670 886 674 880 Z"/>
    <path class="snow-fill-mid" d="M1152 745 C1176 734 1208 734 1236 746 C1243 750 1240 760 1231 759 C1208 753 1184 753 1160 757 C1151 758 1146 749 1152 745 Z"/>
  </g>
</svg>`;

const PLANE_PART_ORDER = [
  "hair",
  "left-wing",
  "right-wing",
  "cowling",
  "tail",
  "scarf",
  "windshield",
  "hstab",
  "spats",
] as const;

type AmbientFlake = {
  layer: 0 | 1 | 2;
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
};

type BurstParticle =
  | {
      kind: "clump";
      x: number;
      y: number;
      vx: number;
      vy: number;
      rx: number;
      ry: number;
      rot: number;
      vrot: number;
      gravity: number;
      drag: number;
      age: number;
      life: number;
    }
  | {
      kind: "powder";
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      gravity: number;
      drag: number;
      swayPhase: number;
      age: number;
      life: number;
    };

type BurstOptions = {
  amount: number;
  clumpCount?: number;
  powderCount?: number;
  vxBase?: number;
  vyBase?: number;
  spreadX?: number;
  spreadY?: number;
  gravity?: number;
  yRatio?: number;
};

function parseSvgElement(markup: string): SVGElement | null {
  const tpl = document.createElement("template");
  tpl.innerHTML = markup.trim();
  return tpl.content.firstElementChild as SVGElement | null;
}

function applyCapStyle(el: SVGElement | null, amount: number, multiHeight = false): void {
  if (!el) {
    return;
  }
  const a = clamp01(amount);
  if (a <= 0.01) {
    el.style.setProperty("--cap-opacity", "0");
    el.style.setProperty("--cap-sx", "0.96");
    el.style.setProperty("--cap-sy", multiHeight ? "0.94" : "0.72");
    el.style.setProperty("--cap-dy", "-2px");
    return;
  }
  const op = smooth(a / 0.72);
  const sx = lerp(0.96, 1.01, smooth(a));
  // 多字或大小写混排的雪帽不做大幅纵向压扁，避免高字母上的雪被拉进字腹
  const sy = multiHeight ? lerp(0.94, 1.02, smooth(a)) : lerp(0.72, 1.04, smooth(a));
  const dy = lerp(-2, 0, smooth(a));
  el.style.setProperty("--cap-opacity", op.toFixed(3));
  el.style.setProperty("--cap-sx", sx.toFixed(3));
  el.style.setProperty("--cap-sy", sy.toFixed(3));
  el.style.setProperty("--cap-dy", `${dy.toFixed(1)}px`);
}

function applyPlanePartStyle(el: Element, amount: number, staggerIndex: number): void {
  const delay = staggerIndex * 0.05;
  const local = clamp01((amount - delay) / (1 - delay));
  const node = el as SVGElement;
  if (local <= 0.01) {
    node.style.setProperty("--part-opacity", "0");
    node.style.setProperty("--part-dy", "-5px");
    return;
  }
  // 机身机翼与发顶轮廓含斜线/弧线，保持等比不压扁，避免半积雪时偏离轮廓
  const op = smooth(local / 0.76);
  const dy = lerp(-5, 0, smooth(local));
  node.style.setProperty("--part-opacity", op.toFixed(3));
  node.style.setProperty("--part-dy", `${dy.toFixed(1)}px`);
}

export function mountHeroWinterSnow(flightHome: HTMLElement): HeroWinterSnowHandle | null {
  const sky = flightHome.querySelector<HTMLElement>("#sky");
  const title = flightHome.querySelector<HTMLElement>("#title");
  const poster = flightHome.querySelector<HTMLElement>(".fh-poster");
  const prefixEl = flightHome.querySelector<HTMLElement>(".fh-prefix");
  const upsideEl = flightHome.querySelector<HTMLElement>(".fh-upside-word");
  const trail = flightHome.querySelector<SVGElement>("#trail");
  const pilot = flightHome.querySelector<HTMLButtonElement>("#pilot");
  const prop = pilot?.querySelector<SVGElement>(".fh-prop");
  const glyphs = [...flightHome.querySelectorAll<HTMLElement>(".fh-glyph")];
  if (!sky || !title || !poster || !prefixEl || !pilot || glyphs.length < 4) {
    return null;
  }
  const skyEl = sky;
  const posterEl = poster;
  const prefix = prefixEl;
  const pilotEl = pilot;

  const isEn = flightHome.dataset.locale === "en";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const { signal } = controller;

  const injectedNodes: Element[] = [];
  const timers = new Set<number>();

  const schedule = (ms: number, fn: () => void) => {
    const id = window.setTimeout(
      () => {
        timers.delete(id);
        if (!signal.aborted) {
          fn();
        }
      },
      Math.max(0, ms),
    );
    timers.add(id);
  };

  // 1. 注入微霜冷调层与远/前景雪花 Canvas
  const frostEl = document.createElement("div");
  frostEl.className = "fh-frost";
  frostEl.setAttribute("aria-hidden", "true");

  const bgCanvas = document.createElement("canvas");
  bgCanvas.className = "fh-snow-canvas fh-snow-bg";
  bgCanvas.setAttribute("aria-hidden", "true");

  const fgCanvas = document.createElement("canvas");
  fgCanvas.className = "fh-snow-canvas fh-snow-fg";
  fgCanvas.setAttribute("aria-hidden", "true");

  if (trail) {
    skyEl.insertBefore(frostEl, trail);
    skyEl.insertBefore(bgCanvas, trail);
  } else {
    skyEl.prepend(frostEl, bgCanvas);
  }
  skyEl.append(fgCanvas);
  injectedNodes.push(frostEl, bgCanvas, fgCanvas);

  const bgCtxRaw = bgCanvas.getContext("2d");
  const fgCtxRaw = fgCanvas.getContext("2d");
  if (!bgCtxRaw || !fgCtxRaw) {
    for (const node of injectedNodes) {
      node.remove();
    }
    return null;
  }
  const bgCtx = bgCtxRaw;
  const fgCtx = fgCtxRaw;

  // 2. 注入标题逐字雪帽与机身轮廓雪帽
  const prefixCap = parseSvgElement(isEn ? PREFIX_SNOW_EN : PREFIX_SNOW_ZH);
  if (prefixCap) {
    prefix.append(prefixCap);
    injectedNodes.push(prefixCap);
  }

  let upsideCap: SVGElement | null = null;
  if (isEn && upsideEl) {
    upsideCap = parseSvgElement(GLYPH_CAPS.upside);
    if (upsideCap) {
      upsideEl.append(upsideCap);
      injectedNodes.push(upsideCap);
    }
  }

  const glyphKeys = isEn ? ["D", "o", "w", "n"] : ["颠", "倒", "世", "界"];
  const glyphCaps: (SVGElement | null)[] = [];
  let splitJieCap: SVGElement | null = null;

  glyphs.forEach((glyphEl, idx) => {
    const key = glyphKeys[idx];
    const markup = key ? GLYPH_CAPS[key] : undefined;
    const cap = markup ? parseSvgElement(markup) : null;
    if (cap) {
      glyphEl.append(cap);
      injectedNodes.push(cap);
    }
    glyphCaps.push(cap);

    if (!isEn && key === "界") {
      const capHolder = glyphEl.querySelector<HTMLElement>(".fh-cap");
      const splitSvg = markup ? parseSvgElement(markup) : null;
      if (capHolder && splitSvg) {
        capHolder.append(splitSvg);
        injectedNodes.push(splitSvg);
        splitJieCap = splitSvg;
      }
    }
  });

  const planeSnowSvg = parseSvgElement(PLANE_SNOW_SVG);
  if (planeSnowSvg) {
    if (prop) {
      pilotEl.insertBefore(planeSnowSvg, prop);
    } else {
      pilotEl.append(planeSnowSvg);
    }
    injectedNodes.push(planeSnowSvg);
  }
  const planeParts = planeSnowSvg
    ? [...planeSnowSvg.querySelectorAll<SVGElement>(".plane-snow-part")]
    : [];

  // 3. 状态
  let snowing = false;
  let planeSnow = 0;
  let prefixSnow = 0;
  let upsideSnow = 0;
  const glyphSnow = [0, 0, 0, 0];

  const bgFlakes: AmbientFlake[] = [];
  const fgFlakes: AmbientFlake[] = [];
  const bursts: BurstParticle[] = [];

  let viewW = Math.max(1, skyEl.clientWidth);
  let viewH = Math.max(1, skyEl.clientHeight);
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let raf = 0;
  let lastTs = 0;
  let syncAccum = 0;
  let lastParallaxFlakeTs = 0;
  let destroyed = false;

  function themePalette() {
    if (document.body.classList.contains("flight-evening")) {
      return {
        flakeFill: "rgba(255, 244, 236, ",
        flakeRim: "rgba(218, 152, 164, ",
        clumpTop: "#fff7ef",
        clumpBelly: "#e0a4ad",
        powder: "rgba(255, 238, 228, ",
        isDay: false,
      };
    }
    if (document.documentElement.dataset.theme === "dark") {
      return {
        flakeFill: "rgba(232, 244, 255, ",
        flakeRim: "rgba(130, 174, 232, ",
        clumpTop: "#eef6ff",
        clumpBelly: "#84addc",
        powder: "rgba(222, 240, 255, ",
        isDay: false,
      };
    }
    return {
      flakeFill: "rgba(255, 255, 255, ",
      flakeRim: "rgba(128, 180, 236, ",
      clumpTop: "#ffffff",
      clumpBelly: "#b9dcf8",
      powder: "rgba(244, 251, 255, ",
      isDay: true,
    };
  }

  function makeAmbientFlake(layer: 0 | 1 | 2, staggerAbove = false): AmbientFlake {
    const isFar = layer === 0;
    const isNear = layer === 2;
    return {
      layer,
      x: Math.random() * (viewW + 120) - 60,
      y: staggerAbove ? -10 - Math.random() * viewH * 0.78 : -10 - Math.random() * 40,
      r: isFar
        ? 1.2 + Math.random() * 1.4
        : isNear
          ? 4.2 + Math.random() * 3.4
          : 2.2 + Math.random() * 2.1,
      vy: isFar
        ? 26 + Math.random() * 18
        : isNear
          ? 76 + Math.random() * 34
          : 46 + Math.random() * 24,
      vx: isFar ? -8 + Math.random() * 16 : -14 + Math.random() * 28,
      swayAmp: isFar
        ? 6 + Math.random() * 8
        : isNear
          ? 18 + Math.random() * 16
          : 10 + Math.random() * 14,
      swayFreq: 0.7 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      alpha: isFar
        ? 0.36 + Math.random() * 0.28
        : isNear
          ? 0.52 + Math.random() * 0.34
          : 0.65 + Math.random() * 0.3,
    };
  }

  function seedFlakes() {
    if (bgFlakes.length > 0 || fgFlakes.length > 0) {
      return;
    }
    const share = viewW < 640 ? 0.55 : 1;
    for (let i = 0; i < Math.round(52 * share); i++) {
      bgFlakes.push(makeAmbientFlake(0, true));
    }
    for (let i = 0; i < Math.round(36 * share); i++) {
      bgFlakes.push(makeAmbientFlake(1, true));
    }
    for (let i = 0; i < Math.round(12 * share); i++) {
      fgFlakes.push(makeAmbientFlake(2, true));
    }
  }

  function titleSnowAverage(): number {
    let sum = prefixSnow + glyphSnow[0] + glyphSnow[1] + glyphSnow[2] + glyphSnow[3];
    let count = 5;
    if (isEn) {
      sum += upsideSnow;
      count += 1;
    }
    return sum / count;
  }

  function hasSnow(): boolean {
    return planeSnow > 0.02 || titleSnowAverage() > 0.02;
  }

  function applySnowVisuals() {
    applyCapStyle(prefixCap, prefixSnow, true);
    applyCapStyle(upsideCap, upsideSnow, true);
    glyphCaps.forEach((cap, idx) => applyCapStyle(cap, glyphSnow[idx] ?? 0));
    applyCapStyle(splitJieCap, glyphSnow[3] ?? 0);

    for (const part of planeParts) {
      const key = part.dataset.snowPart as (typeof PLANE_PART_ORDER)[number] | undefined;
      const idx = key ? PLANE_PART_ORDER.indexOf(key) : 0;
      applyPlanePartStyle(part, planeSnow, Math.max(0, idx));
    }

    const peak = Math.max(planeSnow, titleSnowAverage(), snowing ? 0.55 : 0);
    skyEl.toggleAttribute("data-snow-active", peak > 0.08);
    skyEl.style.setProperty("--frost-amount", clamp01(peak * 0.95).toFixed(3));
  }

  function spawnSnowBurst(originX: number, originY: number, width: number, options: BurstOptions) {
    const intensity = clamp01(options.amount);
    if (intensity <= 0.04) {
      return;
    }
    const clumpCount = Math.max(
      2,
      Math.round((options.clumpCount ?? 9) * (0.45 + 0.55 * intensity)),
    );
    const powderCount = Math.max(
      6,
      Math.round((options.powderCount ?? 24) * (0.4 + 0.6 * intensity)),
    );
    const vxBase = options.vxBase ?? 0;
    const vyBase = options.vyBase ?? -110;
    const spreadX = options.spreadX ?? 95;
    const spreadY = options.spreadY ?? 70;
    const gravity = options.gravity ?? 420;

    for (let i = 0; i < clumpCount; i++) {
      const frac = clumpCount > 1 ? i / (clumpCount - 1) - 0.5 : 0;
      bursts.push({
        kind: "clump",
        x: originX + frac * width + (Math.random() - 0.5) * 18,
        y: originY + (Math.random() - 0.5) * 12,
        vx: vxBase + frac * spreadX * 1.15 + (Math.random() - 0.5) * spreadX,
        vy: vyBase - Math.random() * spreadY,
        rx: (4.2 + Math.random() * 5.2) * (0.65 + 0.45 * intensity),
        ry: (2.8 + Math.random() * 3.4) * (0.65 + 0.45 * intensity),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        gravity: gravity * (0.85 + Math.random() * 0.35),
        drag: 0.985,
        age: 0,
        life: 0.9 + Math.random() * 0.65,
      });
    }

    for (let i = 0; i < powderCount; i++) {
      bursts.push({
        kind: "powder",
        x: originX + (Math.random() - 0.5) * (width + 16),
        y: originY + (Math.random() - 0.5) * 14,
        vx: vxBase * 0.65 + (Math.random() - 0.5) * (spreadX * 1.6),
        vy: vyBase * 0.72 + (Math.random() - 0.5) * spreadY,
        r: 1.3 + Math.random() * 2.5,
        gravity: 68 + Math.random() * 64,
        drag: 0.935,
        swayPhase: Math.random() * Math.PI * 2,
        age: 0,
        life: 0.75 + Math.random() * 0.85,
      });
    }

    ensureLoop();
  }

  function spawnElementSnow(el: Element | null, opts: BurstOptions) {
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const sRect = skyEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    const cx = rect.left - sRect.left + rect.width * 0.5;
    const cy = rect.top - sRect.top + rect.height * (opts.yRatio ?? 0.14);
    spawnSnowBurst(cx, cy, rect.width * 0.82, opts);
  }

  function spawnLoosePowder(el: Element, count: number) {
    const rect = el.getBoundingClientRect();
    const sRect = skyEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    for (let i = 0; i < count; i++) {
      bursts.push({
        kind: "powder",
        x: rect.left - sRect.left + rect.width * (0.15 + Math.random() * 0.7),
        y: rect.top - sRect.top + rect.height * (0.08 + Math.random() * 0.25),
        vx: (Math.random() - 0.5) * 34,
        vy: 14 + Math.random() * 30,
        r: 1.5 + Math.random() * 2.1,
        gravity: 48 + Math.random() * 40,
        drag: 0.96,
        swayPhase: Math.random() * Math.PI * 2,
        age: 0,
        life: 0.75 + Math.random() * 0.55,
      });
    }
    ensureLoop();
  }

  // 4. 清雪编排：飞机翻跟头 / 向下翻转
  function shakePlaneSnow(mode: "roll" | "scroll-flip") {
    const amt = planeSnow;
    if (amt <= 0.04) {
      return;
    }
    const planeRect = pilotEl.getBoundingClientRect();
    const sRect = skyEl.getBoundingClientRect();
    const px = planeRect.left - sRect.left;
    const py = planeRect.top - sRect.top;
    const pw = planeRect.width;
    const ph = planeRect.height;

    const emitAt = (
      nx: number,
      ny: number,
      wFrac: number,
      vx: number,
      vy: number,
      clumpCount: number,
      powderCount: number,
    ) => {
      spawnSnowBurst(px + pw * nx, py + ph * ny, pw * wFrac, {
        amount: amt,
        clumpCount,
        powderCount,
        vxBase: vx,
        vyBase: vy,
        spreadX: 110,
        spreadY: 85,
        gravity: 460,
      });
    };

    if (mode === "scroll-flip") {
      emitAt(0.42, 0.3, 0.45, -24, 30, 14, 34);
      emitAt(0.7, 0.42, 0.35, 30, 45, 10, 26);
      playSound("snow-shake", { requireUnlocked: true });
      planeSnow = 0;
      applySnowVisuals();
      return;
    }

    schedule(130, () => {
      emitAt(0.24, 0.72, 0.28, -90, -55, 6, 18);
      emitAt(0.86, 0.25, 0.2, 75, -80, 5, 16);
    });
    schedule(280, () => {
      playSound("snow-shake");
      emitAt(0.36, 0.58, 0.44, -145, -135, 13, 32);
      emitAt(0.72, 0.3, 0.26, 40, -155, 9, 24);
      emitAt(0.4, 0.14, 0.22, -75, -165, 8, 22);
    });
    schedule(410, () => {
      emitAt(0.5, 0.48, 0.56, -40, 40, 12, 36);
      planeSnow = 0;
      applySnowVisuals();
    });
  }

  // 5. 清雪编排：Hero 标题既有三种动效（波浪 / 翻身 / 抛接）
  function shakeTitleSnow(variant: FlightTitleVariant) {
    if (titleSnowAverage() <= 0.04) {
      return;
    }

    const shedGlyph = (idx: number, opts: Omit<BurstOptions, "amount">) => {
      const amt = glyphSnow[idx] ?? 0;
      if (amt <= 0.04) {
        return;
      }
      spawnElementSnow(glyphs[idx] ?? null, {
        amount: amt,
        yRatio: isEn && idx > 0 ? 0.28 : 0.12,
        ...opts,
      });
      playSound("snow-shake");
      glyphSnow[idx] = 0;
      applySnowVisuals();
    };

    const shedPrefixAndUpside = (vxBase = 0, vyBase = -95) => {
      if (prefixSnow > 0.04) {
        spawnElementSnow(prefix, {
          amount: prefixSnow,
          clumpCount: 9,
          powderCount: 24,
          vxBase,
          vyBase,
          spreadX: 90,
        });
        prefixSnow = 0;
      }
      if (isEn && upsideSnow > 0.04 && upsideEl) {
        spawnElementSnow(upsideEl, {
          amount: upsideSnow,
          clumpCount: 10,
          powderCount: 24,
          vxBase: vxBase - 25,
          vyBase: vyBase - 15,
          spreadX: 105,
        });
        upsideSnow = 0;
      }
      applySnowVisuals();
    };

    if (variant === "wave") {
      glyphs.forEach((_, i) => {
        const popMs = 470 + i * 150 + 190 - MANUAL_TITLE_OFFSET_MS;
        schedule(popMs, () => {
          shedGlyph(i, {
            clumpCount: i === 3 ? 10 : 7,
            powderCount: 20,
            vxBase: (i - 1.5) * 18,
            vyBase: i === 3 ? -210 : -145,
            spreadX: 72,
          });
        });
      });
      schedule(120, () => shedPrefixAndUpside(10, -105));
      return;
    }

    if (variant === "flip") {
      const targetIdx = isEn ? 0 : 1;
      schedule(250, () => {
        shedGlyph(targetIdx, {
          clumpCount: 11,
          powderCount: 28,
          vxBase: 95,
          vyBase: -175,
          spreadX: 130,
        });
      });
      schedule(320, () => {
        glyphs.forEach((_, idx) => {
          if (idx === targetIdx) {
            return;
          }
          shedGlyph(idx, {
            clumpCount: 6,
            powderCount: 16,
            vxBase: idx < targetIdx ? -95 : 85,
            vyBase: -95,
            spreadX: 75,
          });
        });
      });
      schedule(450, () => shedPrefixAndUpside(30, -110));
      return;
    }

    // toss 抛接
    if (isEn) {
      schedule(310, () =>
        shedGlyph(1, { clumpCount: 9, powderCount: 24, vxBase: 70, vyBase: -230, spreadX: 90 }),
      );
      schedule(680, () => {
        shedGlyph(0, { clumpCount: 7, powderCount: 16, vxBase: -55, vyBase: -115 });
        shedGlyph(2, { clumpCount: 8, powderCount: 20, vxBase: 0, vyBase: -155 });
        shedGlyph(3, { clumpCount: 6, powderCount: 16, vxBase: 65, vyBase: -110 });
        shedPrefixAndUpside(-15, -110);
      });
      return;
    }

    schedule(340, () => {
      const amt = glyphSnow[3] ?? 0;
      if (amt > 0.04) {
        const capHolder = glyphs[3]?.querySelector<HTMLElement>(".fh-cap") ?? glyphs[3] ?? null;
        spawnElementSnow(capHolder, {
          amount: amt,
          yRatio: 0.04,
          clumpCount: 11,
          powderCount: 30,
          vxBase: 36,
          vyBase: -245,
          spreadX: 95,
        });
        playSound("snow-shake");
        glyphSnow[3] = 0;
        applySnowVisuals();
      }
    });
    schedule(760, () => {
      shedGlyph(2, { clumpCount: 8, powderCount: 18, vxBase: -20, vyBase: -140 });
      shedGlyph(1, { clumpCount: 7, powderCount: 18, vxBase: -45, vyBase: -125 });
      shedGlyph(0, { clumpCount: 7, powderCount: 16, vxBase: -65, vyBase: -115 });
      shedPrefixAndUpside(-20, -110);
    });
  }

  // 6. 绑定物理事件与「方案 A：纯悬停飘粉」暗示
  flightHome.addEventListener("flight:plane-roll", () => shakePlaneSnow("roll"), { signal });
  flightHome.addEventListener("flight:plane-flip", () => shakePlaneSnow("scroll-flip"), { signal });
  flightHome.addEventListener(
    "flight:title-motion",
    (event) => {
      const detail = (event as CustomEvent<{ variant?: FlightTitleVariant }>).detail;
      if (detail?.variant) {
        shakeTitleSnow(detail.variant);
      }
    },
    { signal },
  );

  pilotEl.addEventListener(
    "pointerenter",
    () => {
      if (planeSnow > 0.08) {
        spawnLoosePowder(pilotEl, 5);
      }
    },
    { signal },
  );
  posterEl.addEventListener(
    "pointerenter",
    () => {
      if (titleSnowAverage() > 0.08) {
        spawnLoosePowder(posterEl, 5);
      }
    },
    { signal },
  );
  skyEl.addEventListener(
    "pointermove",
    (event) => {
      const now = performance.now();
      if (
        planeSnow > 0.25 &&
        now - lastParallaxFlakeTs > 420 &&
        Math.hypot(event.movementX, event.movementY) > 14
      ) {
        lastParallaxFlakeTs = now;
        spawnLoosePowder(pilotEl, 2);
      }
    },
    { passive: true, signal },
  );

  // 7. Canvas 尺寸与按需 rAF 循环（雪停且无活跃粒子时自动休眠）
  function resize() {
    const rect = skyEl.getBoundingClientRect();
    viewW = Math.max(1, rect.width);
    viewH = Math.max(1, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const canvas of [bgCanvas, fgCanvas]) {
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
    }
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(skyEl);
  resize();

  function drawFlake(
    ctx: CanvasRenderingContext2D,
    flake: AmbientFlake,
    palette: ReturnType<typeof themePalette>,
  ) {
    if (flake.alpha <= 0.01) {
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fillStyle = `${palette.flakeFill}${flake.alpha.toFixed(3)})`;
    if (flake.layer === 2) {
      ctx.shadowColor = `${palette.flakeRim}0.55)`;
      ctx.shadowBlur = 8;
    } else if (palette.isDay) {
      ctx.shadowColor = `${palette.flakeRim}0.45)`;
      ctx.shadowBlur = 3;
    }
    ctx.fill();
    ctx.restore();
  }

  function stepFlakes(
    list: AmbientFlake[],
    ctx: CanvasRenderingContext2D,
    dt: number,
    elapsed: number,
    palette: ReturnType<typeof themePalette>,
  ): boolean {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewW, viewH);
    let alive = false;

    for (const flake of list) {
      flake.y += flake.vy * dt;
      flake.x += (flake.vx + Math.sin(elapsed * flake.swayFreq + flake.phase) * flake.swayAmp) * dt;

      if (!snowing) {
        flake.alpha = Math.max(0, flake.alpha - dt * 0.24);
      }

      if (flake.y > viewH + 20 || flake.x < -80 || flake.x > viewW + 80 || flake.alpha <= 0.01) {
        if (snowing) {
          Object.assign(flake, makeAmbientFlake(flake.layer, false));
        } else {
          flake.alpha = 0;
          flake.y = -24;
        }
      } else if (snowing && flake.alpha < 0.1) {
        Object.assign(flake, makeAmbientFlake(flake.layer, false));
      }

      if (flake.alpha > 0.01) {
        alive = true;
        drawFlake(ctx, flake, palette);
      }
    }
    return alive;
  }

  function stepBursts(
    ctx: CanvasRenderingContext2D,
    dt: number,
    elapsed: number,
    palette: ReturnType<typeof themePalette>,
  ): boolean {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const p = bursts[i];
      p.age += dt;
      if (p.age >= p.life || p.y > viewH + 40) {
        bursts.splice(i, 1);
        continue;
      }
      const lifeRatio = p.age / p.life;
      const alpha = lifeRatio < 0.1 ? lifeRatio / 0.1 : (1 - (lifeRatio - 0.1) / 0.9) ** 1.35;
      p.vy += p.gravity * dt;
      p.vx *= p.drag ** (dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.kind === "clump") {
        p.rot += p.vrot * dt;
        const shrink = 1 - lifeRatio * 0.35;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = alpha * 0.96;
        ctx.fillStyle = palette.clumpBelly;
        ctx.beginPath();
        ctx.ellipse(0, 1.2 * shrink, p.rx * shrink, p.ry * shrink, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.clumpTop;
        ctx.beginPath();
        ctx.ellipse(-0.4, -0.4, p.rx * 0.92 * shrink, p.ry * 0.85 * shrink, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        p.x += Math.sin(elapsed * 3.4 + p.swayPhase) * 18 * dt;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 - lifeRatio * 0.25), 0, Math.PI * 2);
        ctx.fillStyle = `${palette.powder}${(alpha * 0.9).toFixed(3)})`;
        ctx.fill();
        ctx.restore();
      }
    }
    return bursts.length > 0;
  }

  function tick(now: number) {
    raf = 0;
    if (destroyed || document.hidden || reduce.matches) {
      return;
    }
    const dt = Math.min(0.06, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    const elapsed = now / 1000;

    if (snowing) {
      const rate = dt / ACCUMULATE_SECONDS;
      let changed = false;
      if (planeSnow < 1) {
        planeSnow = Math.min(1, planeSnow + rate);
        changed = true;
      }
      if (prefixSnow < 1) {
        prefixSnow = Math.min(1, prefixSnow + rate * 0.96);
        changed = true;
      }
      if (isEn && upsideSnow < 1) {
        upsideSnow = Math.min(1, upsideSnow + rate);
        changed = true;
      }
      for (let i = 0; i < 4; i++) {
        if (glyphSnow[i] < 1) {
          glyphSnow[i] = Math.min(1, glyphSnow[i] + rate * (0.94 + i * 0.03));
          changed = true;
        }
      }
      syncAccum += dt;
      if (changed && syncAccum >= 0.08) {
        syncAccum = 0;
        applySnowVisuals();
      }
    }

    const palette = themePalette();
    const bgAlive = stepFlakes(bgFlakes, bgCtx, dt, elapsed, palette);
    const fgAlive = stepFlakes(fgFlakes, fgCtx, dt, elapsed, palette);
    const burstsAlive = stepBursts(fgCtx, dt, elapsed, palette);

    if (snowing || bgAlive || fgAlive || burstsAlive) {
      raf = requestAnimationFrame(tick);
    }
  }

  function ensureLoop() {
    if (destroyed || raf || document.hidden || reduce.matches) {
      return;
    }
    lastTs = performance.now();
    raf = requestAnimationFrame(tick);
  }

  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!document.hidden && (snowing || bursts.length > 0)) {
        ensureLoop();
      }
    },
    { signal },
  );

  function clearAll() {
    snowing = false;
    planeSnow = 0;
    prefixSnow = 0;
    upsideSnow = 0;
    glyphSnow.fill(0);
    bursts.length = 0;
    for (const id of timers) {
      clearTimeout(id);
    }
    timers.clear();
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
    fgCtx.clearRect(0, 0, fgCanvas.width, fgCanvas.height);
    applySnowVisuals();
  }

  reduce.addEventListener(
    "change",
    () => {
      if (reduce.matches) {
        clearAll();
      }
    },
    { signal },
  );

  function startSnowing() {
    if (destroyed || reduce.matches) {
      return;
    }
    snowing = true;
    if (bgFlakes.length === 0 && fgFlakes.length === 0) {
      seedFlakes();
    } else {
      for (const flake of [...bgFlakes, ...fgFlakes]) {
        if (flake.alpha <= 0.05) {
          Object.assign(flake, makeAmbientFlake(flake.layer, true));
        }
      }
    }
    applySnowVisuals();
    ensureLoop();
  }

  function stopSnowing() {
    if (destroyed || !snowing) {
      return;
    }
    snowing = false;
    applySnowVisuals();
  }

  function destroy() {
    if (destroyed) {
      return;
    }
    destroyed = true;
    snowing = false;
    controller.abort();
    resizeObserver.disconnect();
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    for (const id of timers) {
      clearTimeout(id);
    }
    timers.clear();
    skyEl.removeAttribute("data-snow-active");
    skyEl.style.removeProperty("--frost-amount");
    for (const node of injectedNodes) {
      node.remove();
    }
  }

  return {
    startSnowing,
    stopSnowing,
    isSnowing: () => snowing,
    hasSnow,
    destroy,
  };
}
