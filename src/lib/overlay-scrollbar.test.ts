// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { attachOverlayScrollbar, computeThumbLength } from "./overlay-scrollbar";

describe("overlay-scrollbar", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("caps thumb length for lightly overflowing small containers and enforces minimum floor", () => {
    expect(computeThumbLength(300, 300, 290, 0.4, 32)).toBe(0);
    // Light overflow (35px): raw ratio ~88%, capped at 40% of 246px = 98.4px
    expect(computeThumbLength(256, 291, 246, 0.4, 32)).toBeCloseTo(98.4, 1);
    // Very long content: clamped to 32px floor
    expect(computeThumbLength(200, 12000, 200, 0.4, 32)).toBe(32);
  });

  it("mounts aria-hidden overlay track and cleans up completely on destroy", () => {
    const host = document.createElement("div");
    const viewport = document.createElement("div");
    host.append(viewport);
    document.body.append(host);

    const handle = attachOverlayScrollbar(viewport, { host, maxThumbRatio: 0.4, lane: true });
    const zone = host.querySelector<HTMLElement>(".osb-zone");

    expect(viewport.hasAttribute("data-overlay-scroll")).toBe(true);
    expect(zone).not.toBeNull();
    expect(zone?.getAttribute("aria-hidden")).toBe("true");
    expect(zone?.classList.contains("osb-zone-lane")).toBe(true);

    handle.destroy();
    expect(viewport.hasAttribute("data-overlay-scroll")).toBe(false);
    expect(host.querySelector(".osb-zone")).toBeNull();
  });
});
