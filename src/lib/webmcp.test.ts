import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetSearchCache, type SearchIndexItem } from "./search";
import { siteConfig } from "./site";
import { invokeBlogWebMcpTool, listBlogWebMcpTools, registerBlogWebMcpTools } from "./webmcp";

type CapturedTool = {
  name: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    untrustedContentHint: boolean;
  };
  execute(input: unknown, options: { signal: AbortSignal }): unknown;
};

const posts: SearchIndexItem[] = [
  {
    slug: "agent-tools",
    title: "Agent 工具设计",
    date: "2026-08-26",
    summary: "关于 Agent 和工具契约。",
    tags: ["AI", "Agent"],
  },
  {
    slug: "reading-notes",
    title: "阅读笔记",
    date: "2025-01-02",
    summary: "长期阅读记录。",
    tags: ["阅读"],
  },
];

describe("blog WebMCP tools", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetSearchCache();
  });

  it("registers three read-only tools", async () => {
    const tools = await registeredTools();

    expect([...tools.keys()]).toEqual(["search_posts", "get_post", "list_projects"]);
    expect([...tools.values()].every((tool) => tool.annotations.readOnlyHint)).toBe(true);
    expect(tools.get("get_post")?.annotations.untrustedContentHint).toBe(true);
  });

  it("searches posts by text, tag, and year", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => posts,
    } as Response);
    const tool = requiredTool(await registeredTools(), "search_posts");

    await expect(
      tool.execute(
        { query: "Agent", tag: "AI", year: "2026", limit: 1 },
        { signal: new AbortController().signal },
      ),
    ).resolves.toEqual({
      total: 1,
      posts: [
        {
          ...posts[0],
          url: `${siteConfig.url}/posts/agent-tools/`,
        },
      ],
    });
  });

  it("reads post Markdown through its static endpoint", async () => {
    const signal = new AbortController().signal;
    const fetch = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ ...posts[0], content: "# Agent 工具设计\n" }),
    } as Response);
    const tool = requiredTool(await registeredTools(), "get_post");

    await expect(tool.execute({ slug: "agent-tools" }, { signal })).resolves.toMatchObject({
      ...posts[0],
      content: "# Agent 工具设计\n",
      contentType: "text/markdown",
      url: `${siteConfig.url}/posts/agent-tools/`,
    });
    expect(fetch).toHaveBeenCalledWith("/webmcp/posts/agent-tools.json", {
      headers: { Accept: "application/json" },
      signal,
    });
  });

  it("filters the author's projects", async () => {
    const tool = requiredTool(await registeredTools(), "list_projects");
    const result = await tool.execute({ query: "语音" }, { signal: new AbortController().signal });

    expect(result).toMatchObject({
      total: 1,
      projects: [{ id: "voicen", name: "Voicen" }],
    });
  });

  it("exposes tool descriptors and direct invocation for the interactive shell", async () => {
    expect(listBlogWebMcpTools().map((tool) => tool.name)).toEqual([
      "search_posts",
      "get_post",
      "list_projects",
    ]);

    const result = await invokeBlogWebMcpTool("list_projects", { query: "JSON" });
    expect(result).toMatchObject({
      total: 1,
      projects: [{ id: "unquote", name: "Unquote" }],
    });

    await expect(invokeBlogWebMcpTool("nonexistent_tool", {})).rejects.toThrow(
      /Unknown WebMCP tool/,
    );
  });

  it("supports English content across search_posts, get_post, and list_projects", async () => {
    const signal = new AbortController().signal;
    const enPost: SearchIndexItem = {
      slug: "agent-tools",
      title: "Agent Tool Design",
      date: "2026-08-26",
      summary: "Notes on agent tool contracts.",
      tags: ["AI", "Agent"],
    };
    const fetch = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [enPost],
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ...enPost, content: "# Agent Tool Design\n" }),
      } as Response);

    const tools = await registeredTools("en");
    await expect(
      requiredTool(tools, "search_posts").execute({ query: "contracts" }, { signal }),
    ).resolves.toEqual({
      total: 1,
      posts: [{ ...enPost, url: `${siteConfig.url}/en/posts/agent-tools/` }],
    });
    expect(fetch).toHaveBeenNthCalledWith(1, "/search-index-en.json", { cache: "no-cache" });

    await expect(
      requiredTool(tools, "get_post").execute({ slug: "agent-tools" }, { signal }),
    ).resolves.toMatchObject({
      slug: "agent-tools",
      url: `${siteConfig.url}/en/posts/agent-tools/`,
      content: "# Agent Tool Design\n",
      license: { url: "https://creativecommons.org/licenses/by-nc-nd/4.0/deed.en" },
    });
    expect(fetch).toHaveBeenNthCalledWith(2, "/en/webmcp/posts/agent-tools.json", {
      headers: { Accept: "application/json" },
      signal,
    });

    expect(
      requiredTool(tools, "list_projects").execute({ query: "voice" }, { signal }),
    ).toMatchObject({
      total: 1,
      projects: [{ id: "voicen", kind: "iOS app", links: [{ label: "Website" }] }],
    });
  });
});

async function registeredTools(lang?: string): Promise<Map<string, CapturedTool>> {
  const tools = new Map<string, CapturedTool>();
  const target = {
    ...(lang ? { documentElement: { lang } } : {}),
    modelContext: {
      registerTool: async (tool: CapturedTool) => {
        tools.set(tool.name, tool);
      },
    },
  } as unknown as Document;

  await registerBlogWebMcpTools(target);
  return tools;
}

function requiredTool(tools: Map<string, CapturedTool>, name: string): CapturedTool {
  const tool = tools.get(name);
  if (!tool) {
    throw new Error(`Tool not registered: ${name}`);
  }
  return tool;
}
