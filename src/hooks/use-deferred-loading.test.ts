// @vitest-environment happy-dom

import { createRoot, createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeferredLoading } from "./use-deferred-loading";

let dispose: () => void;
let setLoading: (value: boolean) => void;
let visible: () => boolean;
beforeEach(() => {
  vi.useFakeTimers();
  dispose = createRoot((dispose) => {
    const [loading, set] = createSignal(false);
    setLoading = set;
    visible = useDeferredLoading(loading);
    return dispose;
  });
});

afterEach(() => {
  dispose();
  vi.useRealTimers();
});

describe("useDeferredLoading", () => {
  it("never shows when loading finishes before the 300ms delay", () => {
    setLoading(true);
    flush();
    expect(visible()).toBe(false);

    vi.advanceTimersByTime(250);
    flush();
    expect(visible()).toBe(false);

    setLoading(false);
    flush();
    vi.advanceTimersByTime(500);
    flush();
    expect(visible()).toBe(false);
  });

  it("holds the skeleton for at least 500ms once shown", () => {
    setLoading(true);
    flush();
    vi.advanceTimersByTime(300);
    flush();
    expect(visible()).toBe(true);

    vi.advanceTimersByTime(150);
    flush();
    setLoading(false);
    flush();
    expect(visible()).toBe(true);

    vi.advanceTimersByTime(349);
    flush();
    expect(visible()).toBe(true);

    vi.advanceTimersByTime(1);
    flush();
    expect(visible()).toBe(false);
  });
});
