import { describe, expect, it } from "vitest";
import { splitMiddleText } from "./middle-truncate";

describe("splitMiddleText", () => {
  it("returns null for short strings that do not need middle truncation", () => {
    expect(splitMiddleText("/posts/", "path")).toBeNull();
    expect(splitMiddleText("index.ts", "file")).toBeNull();
  });

  it("preserves exact original text and keeps distinguishing tail for long URLs and paths", () => {
    const url =
      "https://xingkaixin.me/posts/ai-memory-systems-from-log-retrieval-to-knowledge-evolution/";
    const split = splitMiddleText(url, "url");
    expect(split).not.toBeNull();
    expect(split!.head + split!.tail).toBe(url);
    expect(split!.tail).toBe("knowledge-evolution/");
  });

  it("keeps the filename intact for file paths", () => {
    const file = "src/components/astro/MobileFootBar.astro";
    const split = splitMiddleText(file, "file");
    expect(split).toEqual({
      head: "src/components/astro/",
      tail: "MobileFootBar.astro",
    });
  });

  it("keeps the trailing route segment for curl commands", () => {
    const cmd = 'curl -H "Accept: text/markdown" xingkaixin.me/posts/typesafe-jev/';
    const split = splitMiddleText(cmd, "curl");
    expect(split).toEqual({
      head: 'curl -H "Accept: text/markdown" xingkaixin.me/posts/',
      tail: "typesafe-jev/",
    });
  });
});
