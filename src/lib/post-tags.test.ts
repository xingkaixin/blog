import { describe, expect, it } from "vitest";
import { buildPostTaxonomy, relatedPosts } from "@/lib/post-tags";

describe("tag archives", () => {
  it("keeps tags shared by at least two posts", () => {
    const taxonomy = buildPostTaxonomy([
      { slug: "one", tags: ["shared", "single"] },
      { slug: "two", tags: ["shared"] },
    ]);

    expect(taxonomy.archives).toEqual([
      { tag: "shared", href: "/tags/shared/", posts: expect.any(Array) },
    ]);
    expect(taxonomy.archives[0]?.posts).toHaveLength(2);
    expect(taxonomy.tags).toEqual([
      { tag: "shared", count: 2, href: "/tags/shared/" },
      { tag: "single", count: 1, href: null },
    ]);
  });

  it("ranks related posts by shared tag count while keeping recency order on ties", () => {
    const posts = [
      { slug: "current", tags: ["AI", "Agent", "MCP"] },
      { slug: "one-match-newer", tags: ["AI"] },
      { slug: "two-matches", tags: ["Agent", "MCP"] },
      { slug: "three-matches", tags: ["AI", "Agent", "MCP"] },
      { slug: "one-match-older", tags: ["MCP"] },
      { slug: "unrelated", tags: ["生活"] },
    ];

    expect(relatedPosts(posts, posts[0], 3).map((post) => post.slug)).toEqual([
      "three-matches",
      "two-matches",
      "one-match-newer",
    ]);
  });
});
