import { describe, expect, it } from "vitest";
import {
  createFootBarScrollController,
  FOOT_BAR_HOLD_MS,
  FOOT_BAR_SCROLL_THRESHOLD,
  FOOT_BAR_TOP_ZONE,
} from "./mobile-foot-bar";

describe("createFootBarScrollController", () => {
  it("folds after 8px consecutive downward scroll and opens after 8px upward scroll", () => {
    const ctrl = createFootBarScrollController(0);

    expect(
      ctrl.update({ scrollY: 120, maxScroll: 2000, viewportHeight: 800, now: 1000, locked: false }),
    ).toBe(true);
    expect(ctrl.isFolded()).toBe(true);

    // Wait past the 320ms animation hold window.
    expect(
      ctrl.update({
        scrollY: 120 - (FOOT_BAR_SCROLL_THRESHOLD - 1),
        maxScroll: 2000,
        viewportHeight: 800,
        now: 1000 + FOOT_BAR_HOLD_MS + 10,
        locked: false,
      }),
    ).toBe(false);
    expect(ctrl.isFolded()).toBe(true);

    expect(
      ctrl.update({
        scrollY: 120 - FOOT_BAR_SCROLL_THRESHOLD,
        maxScroll: 2000,
        viewportHeight: 800,
        now: 1000 + FOOT_BAR_HOLD_MS + 20,
        locked: false,
      }),
    ).toBe(true);
    expect(ctrl.isFolded()).toBe(false);
  });

  it("opens whenever within 48px of the top", () => {
    const ctrl = createFootBarScrollController(200);
    ctrl.update({ scrollY: 220, maxScroll: 2000, viewportHeight: 800, now: 1000, locked: false });
    expect(ctrl.isFolded()).toBe(true);

    expect(
      ctrl.update({
        scrollY: FOOT_BAR_TOP_ZONE,
        maxScroll: 2000,
        viewportHeight: 800,
        now: 1000 + FOOT_BAR_HOLD_MS + 10,
        locked: false,
      }),
    ).toBe(true);
    expect(ctrl.isFolded()).toBe(false);
  });

  it("ignores jumps larger than one viewport height and overscroll bounce", () => {
    const ctrl = createFootBarScrollController(0);

    // Restored scroll / hash jump (> 800px).
    expect(
      ctrl.update({ scrollY: 950, maxScroll: 2000, viewportHeight: 800, now: 1000, locked: false }),
    ).toBe(false);
    expect(ctrl.isFolded()).toBe(false);

    // Negative rubber-band bounce at top.
    expect(
      ctrl.update({ scrollY: -20, maxScroll: 2000, viewportHeight: 800, now: 1400, locked: false }),
    ).toBe(false);

    // Past-bottom rubber-band bounce.
    expect(
      ctrl.update({
        scrollY: 2040,
        maxScroll: 2000,
        viewportHeight: 800,
        now: 1800,
        locked: false,
      }),
    ).toBe(false);
  });

  it("holds transitions for 320ms and applies only the latest queued state on flush", () => {
    const ctrl = createFootBarScrollController(100);
    expect(
      ctrl.update({ scrollY: 120, maxScroll: 2000, viewportHeight: 800, now: 1000, locked: false }),
    ).toBe(true);
    expect(ctrl.isFolded()).toBe(true);

    // Reverse within cooldown: queued, not applied yet.
    expect(
      ctrl.update({ scrollY: 100, maxScroll: 2000, viewportHeight: 800, now: 1100, locked: false }),
    ).toBe(false);
    expect(ctrl.isFolded()).toBe(true);
    expect(ctrl.pendingHoldMs(1100)).toBe(FOOT_BAR_HOLD_MS - 100);

    // Flush after cooldown opens it.
    expect(ctrl.flush(1000 + FOOT_BAR_HOLD_MS, false)).toBe(true);
    expect(ctrl.isFolded()).toBe(false);
  });

  it("never folds while keyboard focus is inside", () => {
    const ctrl = createFootBarScrollController(100);
    expect(
      ctrl.update({ scrollY: 140, maxScroll: 2000, viewportHeight: 800, now: 1000, locked: true }),
    ).toBe(false);
    expect(ctrl.isFolded()).toBe(false);
  });
});
