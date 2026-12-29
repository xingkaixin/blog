import { describe, expect, it } from "vitest";
import { canonicalTag, localizeTags, tagLabel } from "@/lib/post-tag";

describe("canonical tags", () => {
  it("normalizes compatibility characters and whitespace", () => {
    expect(canonicalTag("  Claude\t Code  ")).toBe("Claude Code");
    expect(canonicalTag("ＡＩ")).toBe("AI");
  });

  it("localizes Chinese tags for English views and deduplicates collisions", () => {
    expect(tagLabel("AI编程", "en")).toBe("AI Coding");
    expect(tagLabel("AI编程", "zh")).toBe("AI编程");
    expect(tagLabel("Claude Code", "en")).toBe("Claude Code");
    expect(localizeTags(["AI", "人工智能", "大模型"], "en")).toEqual(["AI", "LLM"]);
  });
});
