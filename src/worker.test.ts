import { describe, expect, it } from "vitest";
import worker from "./worker";

const env = {
  ASSETS: {
    async fetch(request: Request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/index.md") {
        return new Response("# 博客", {
          headers: { "Content-Type": "text/plain", "Cache-Control": "max-age=0" },
        });
      }
      if (pathname === "/" || pathname === "/about/" || pathname === "/posts/demo-post/") {
        return new Response("<h1>博客</h1>", {
          headers: { "Content-Type": "text/html", Vary: "Accept-Encoding" },
        });
      }
      if (pathname === "/old-post") {
        return new Response(null, { status: 301, headers: { Location: "/posts/example/" } });
      }
      return new Response("Not found", { status: 404 });
    },
  },
};

describe("Worker content negotiation", () => {
  it("preserves HTML and adds Markdown and API discovery headers", async () => {
    const response = await worker.fetch(new Request("https://xingkaixin.me/"), env);

    expect(await response.text()).toBe("<h1>博客</h1>");
    expect(response.headers.get("Vary")).toBe("Accept-Encoding, Accept, Accept-Language, Cookie");
    expect(response.headers.get("Link")).toContain('rel="alternate"; type="text/markdown"');
    expect(response.headers.get("Link")).toContain('rel="api-catalog"');
    expect(response.headers.get("Content-Signal")).toBe("ai-train=no, search=yes, ai-input=no");
  });

  it.each(["GET"])("serves Markdown for %s on the same page URL", async (method) => {
    const request = new Request("https://xingkaixin.me/?ref=test", {
      method,
      headers: { Accept: "text/markdown" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("Vary")).toBe("Accept");
    expect(response.headers.get("Cache-Control")).toBe("max-age=0");
    expect(response.headers.get("Link")).toContain('rel="api-catalog"');
    expect(response.headers.get("Link")).toContain('<https://xingkaixin.me/>; rel="canonical"');
    expect(await response.text()).toBe(method === "HEAD" ? "" : "# 博客");
  });

  it("falls back to HTML when a page has no Markdown asset", async () => {
    const request = new Request("https://xingkaixin.me/about/", {
      headers: { Accept: "text/markdown" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/html");
    expect(await response.text()).toBe("<h1>博客</h1>");
    expect(response.headers.get("Link")).not.toContain('rel="api-catalog"');
  });

  it.each(["www.xingkaixin.me"])("redirects %s to the primary host", async (host) => {
    const response = await worker.fetch(new Request(`https://${host}/about/?ref=x`), env);

    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("https://xingkaixin.me/about/?ref=x");
  });

  it.each([["/old-post", 301]])("preserves the asset response for %s", async (pathname, status) => {
    const response = await worker.fetch(new Request(`https://xingkaixin.me${pathname}`), env);

    expect(response.status).toBe(status);
    expect(response.headers.has("Content-Signal")).toBe(false);
    if (status === 301) {
      expect(response.headers.get("Location")).toBe("/posts/example/");
    }
  });
});

describe("Worker language redirect", () => {
  it("sends English browsers to the English page and keeps the query", async () => {
    const request = new Request("https://xingkaixin.me/projects/?ref=x", {
      headers: { "Accept-Language": "en-US,en;q=0.9" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("https://xingkaixin.me/en/projects/?ref=x");
    expect(response.headers.get("Vary")).toBe("Accept, Accept-Language, Cookie");
  });

  it("keeps English browsers on the Chinese post URL when clicked directly", async () => {
    const request = new Request("https://xingkaixin.me/posts/demo-post/?ref=x", {
      headers: { "Accept-Language": "en-US,en;q=0.9" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<h1>博客</h1>");
    expect(response.headers.get("Vary")).toBe("Accept-Encoding, Accept, Cookie");
  });

  it("redirects Chinese post URLs to English only when lang=en cookie is explicitly set", async () => {
    const request = new Request("https://xingkaixin.me/posts/demo-post/?ref=x", {
      headers: { Cookie: "lang=en" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(
      "https://xingkaixin.me/en/posts/demo-post/?ref=x",
    );
    expect(response.headers.get("Vary")).toBe("Accept, Cookie");
  });

  it.each([["a manual Chinese choice", { "Accept-Language": "en", Cookie: "lang=zh" }]])(
    "stays on the Chinese page for %s",
    async (_, headers) => {
      const response = await worker.fetch(new Request("https://xingkaixin.me/", { headers }), env);

      expect(response.status).toBe(200);
    },
  );

  it.each([
    ["an English cookie", { Cookie: "lang=en" }],
    ["an English browser", { "Accept-Language": "en-US,en;q=0.9" }],
  ])(
    "serves the Chinese post without redirecting when original=1 is set (%s)",
    async (_, headers) => {
      const response = await worker.fetch(
        new Request("https://xingkaixin.me/posts/demo-post/?original=1", { headers }),
        env,
      );

      expect(response.status).toBe(200);
      expect(await response.text()).toBe("<h1>博客</h1>");
    },
  );
});
