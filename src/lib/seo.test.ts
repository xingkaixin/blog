import { describe, expect, it } from "vitest";
import { localizedProjects } from "@/lib/projects";
import { buildJsonLd, pageTitle, serializeJsonLd } from "@/lib/seo";

describe("SEO metadata", () => {
  it("serializes JSON-LD without executable HTML delimiters", () => {
    const serialized = serializeJsonLd({ text: "</script><script>alert(1)</script>& " });

    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("&");
    expect(JSON.parse(serialized)).toEqual({ text: "</script><script>alert(1)</script>& " });
  });

  it("emits CollectionPage and SoftwareApplication ItemList for the projects hub", () => {
    const projects = localizedProjects("en");
    const jsonLd = buildJsonLd(
      {
        title: "Projects",
        description: "Tools built by XingKaiXin.",
        url: "https://xingkaixin.me/en/projects/",
        type: "webpage",
        projects,
      },
      "en",
    );

    const graph = jsonLd["@graph"] as Array<Record<string, unknown>>;
    const collection = graph.find((node) => node["@type"] === "CollectionPage");
    const itemList = graph.find((node) => node["@type"] === "ItemList") as
      | { numberOfItems: number; itemListElement: Array<{ item: Record<string, unknown> }> }
      | undefined;

    expect(collection?.mainEntity).toEqual({
      "@id": "https://xingkaixin.me/en/projects/#itemlist",
    });
    expect(itemList?.numberOfItems).toBe(projects.length);
    expect(itemList?.itemListElement[0]?.item["@type"]).toBe("SoftwareApplication");
    expect(itemList?.itemListElement[0]?.item.description).toBe(projects[0]?.description);
  });

  it("uses a compact brand suffix for short article titles and omits it on long ones", () => {
    const base = {
      description: "Summary",
      url: "https://xingkaixin.me/posts/demo/",
      type: "article" as const,
      publishedTime: "2026-12-01",
      tags: ["AI"],
    };

    expect(pageTitle({ ...base, title: "短标题示例" }, "zh")).toBe("短标题示例 | 行开心");
    expect(
      pageTitle(
        { ...base, title: "DeepInfer 对比 vLLM、llama.cpp 与 MLX：各自适用什么场景" },
        "zh",
      ),
    ).toBe("DeepInfer 对比 vLLM、llama.cpp 与 MLX：各自适用什么场景");
    expect(pageTitle({ ...base, title: "Short English Post Title" }, "en")).toBe(
      "Short English Post Title | XingKaiXin",
    );
    expect(
      pageTitle({ ...base, title: "DeepInfer vs. vLLM, llama.cpp, and MLX: How to Choose" }, "en"),
    ).toBe("DeepInfer vs. vLLM, llama.cpp, and MLX: How to Choose");
  });

  it("emits standard mainEntity, bilingual WebSite language, url, and wordCount for articles", () => {
    const jsonLd = buildJsonLd(
      {
        title: "Sample Post",
        description: "Summary",
        url: "https://xingkaixin.me/en/posts/demo/",
        type: "article",
        publishedTime: "2026-12-01",
        wordCount: 1200,
        tags: ["AI Coding"],
      },
      "en",
    );

    const graph = jsonLd["@graph"] as Array<Record<string, unknown>>;
    const website = graph.find((node) => node["@type"] === "WebSite");
    const webpage = graph.find((node) => node["@type"] === "WebPage");
    const article = graph.find((node) => node["@type"] === "BlogPosting");

    expect(website?.inLanguage).toEqual(["zh-CN", "en"]);
    expect(webpage?.mainEntity).toEqual({
      "@id": "https://xingkaixin.me/en/posts/demo/#article",
    });
    expect(webpage?.primaryEntity).toBeUndefined();
    expect(article?.url).toBe("https://xingkaixin.me/en/posts/demo/");
    expect(article?.wordCount).toBe(1200);
  });
});
