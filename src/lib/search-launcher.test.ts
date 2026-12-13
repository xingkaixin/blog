// @vitest-environment happy-dom

import { flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  document.body.innerHTML =
    '<div data-search-root><div data-search-error role="alert" hidden>搜索暂时无法加载</div></div>';
});

afterEach(() => {
  document.dispatchEvent(new Event("astro:before-swap"));
  flush();
  document.body.replaceChildren();
  vi.doUnmock("@/components/search-dialog-entry");
  vi.restoreAllMocks();
});

describe("search launcher recovery", () => {
  it("reports a failed script load and can open after a retry", async () => {
    let downloadFails = true;
    vi.doMock("@/components/search-dialog-entry", async (importOriginal) => {
      if (downloadFails) {
        throw new Error("simulated script download failure");
      }
      return importOriginal();
    });
    const { openSearch } = await import("./search-launcher");
    const error = document.querySelector<HTMLElement>("[data-search-error]")!;
    await expect(openSearch()).resolves.toBeUndefined();
    flush();
    expect(error.hidden).toBe(false);

    downloadFails = false;
    await openSearch();
    flush();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    expect(document.querySelector("[data-search-error]")).toBeNull();
  });
});
