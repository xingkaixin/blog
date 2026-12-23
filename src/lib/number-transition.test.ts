// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createBlurMorph, createOdometer, createSlideNumber } from "./number-transition";

describe("number-transition", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders accessible odometer slots and updates leading digits across place changes", () => {
    const el = document.createElement("strong");
    document.body.append(el);

    const odo = createOdometer(el, "98.4");
    expect(el.querySelector(".sr-only")?.textContent).toBe("98.4");
    const initialSlots = el.querySelectorAll(".num-odo-slot");
    expect(initialSlots).toHaveLength(4);
    expect([...initialSlots].every((slot) => slot.getAttribute("aria-hidden") === "true")).toBe(
      true,
    );

    odo.update("102.6");
    expect(el.querySelector(".sr-only")?.textContent).toBe("102.6");
    expect(el.querySelectorAll(".num-odo-slot")).toHaveLength(5);

    odo.update("98.4");
    expect(el.querySelector(".sr-only")?.textContent).toBe("98.4");
    expect(el.querySelectorAll(".num-odo-slot:not([data-leaving])")).toHaveLength(4);

    odo.destroy();
    expect(el.textContent).toBe("98.4");
    expect(el.classList.contains("num-odo")).toBe(false);
  });

  it("updates slide and blur-morph text cleanly and restores DOM on destroy", () => {
    const counter = document.createElement("span");
    const words = document.createElement("span");
    words.textContent = "1,580 words";
    document.body.append(counter, words);

    const slide = createSlideNumber(counter, "01");
    expect(counter.textContent).toBe("01");
    slide.update("02", 1);
    expect(counter.textContent).toBe("02");
    slide.destroy();
    expect(counter.classList.contains("num-slide")).toBe(false);

    const morph = createBlurMorph(words);
    morph.update("3,120 chars");
    expect(words.textContent).toBe("3,120 chars");
    morph.destroy();
    expect(words.classList.contains("num-morph")).toBe(false);
  });
});
