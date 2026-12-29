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
      if (
        pathname === "/" ||
        pathname === "/about/" ||
        pathname === "/projects/" ||
        pathname === "/posts/demo-post/"
      ) {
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
    expect(response.headers.get("Vary")).toBe("Accept-Encoding, Accept, Cookie");
    expect(response.headers.get("Link")).toContain('rel="alternate"; type="text/markdown"');
    expect(response.headers.get("Link")).toContain('rel="api-catalog"');
    expect(response.headers.get("Content-Signal")).toBe("ai-train=no, search=yes, ai-input=yes");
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
  it("keeps English browsers on Chinese hub pages without a lang cookie", async () => {
    const request = new Request("https://xingkaixin.me/projects/?ref=x", {
      headers: { "Accept-Language": "en-US,en;q=0.9" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<h1>博客</h1>");
    expect(response.headers.get("Vary")).toBe("Accept-Encoding, Accept, Cookie");
  });

  it("redirects hub pages to English when lang=en cookie is explicitly set", async () => {
    const request = new Request("https://xingkaixin.me/projects/?ref=x", {
      headers: { Cookie: "lang=en" },
    });
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("https://xingkaixin.me/en/projects/?ref=x");
    expect(response.headers.get("Vary")).toBe("Accept, Cookie");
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

describe("Worker edge cache", () => {
  it("caches HTML and Markdown in isolated keys, preserves redirects, and serves 304 on ETag match", async () => {
    const store = new Map<string, Response>();
    let assetFetches = 0;
    const mockCaches = {
      default: {
        async match(request: Request) {
          return store.get(request.url)?.clone();
        },
        async put(request: Request, response: Response) {
          store.set(request.url, response.clone());
        },
      },
    };
    const originalCaches = (globalThis as { caches?: unknown }).caches;
    (globalThis as { caches?: unknown }).caches = mockCaches;

    const trackedEnv = {
      ASSETS: {
        async fetch(request: Request) {
          assetFetches += 1;
          const { pathname } = new URL(request.url);
          if (pathname === "/index.md") {
            return new Response("# 博客", {
              headers: { "Content-Type": "text/plain", ETag: 'W/"md-1"' },
            });
          }
          return new Response("<h1>博客</h1>", {
            headers: { "Content-Type": "text/html", ETag: 'W/"html-1"', Vary: "Accept-Encoding" },
          });
        },
      },
    };

    const waitList: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        waitList.push(promise);
      },
    };

    try {
      const first = await worker.fetch(new Request("https://xingkaixin.me/"), trackedEnv, ctx);
      await Promise.all(waitList.splice(0));
      expect(first.status).toBe(200);
      expect(first.headers.get("Cache-Control")).toContain("max-age=60");
      expect(assetFetches).toBe(1);

      const second = await worker.fetch(new Request("https://xingkaixin.me/"), trackedEnv, ctx);
      expect(second.status).toBe(200);
      expect(await second.text()).toBe("<h1>博客</h1>");
      expect(second.headers.get("Vary")).toBe("Accept-Encoding, Accept, Cookie");
      expect(assetFetches).toBe(1);

      const notModified = await worker.fetch(
        new Request("https://xingkaixin.me/", { headers: { "If-None-Match": 'W/"html-1"' } }),
        trackedEnv,
        ctx,
      );
      expect(notModified.status).toBe(304);
      expect(assetFetches).toBe(1);

      const english = await worker.fetch(
        new Request("https://xingkaixin.me/", { headers: { Cookie: "lang=en" } }),
        trackedEnv,
        ctx,
      );
      expect(english.status).toBe(302);
      expect(english.headers.get("Location")).toBe("https://xingkaixin.me/en/");

      const md = await worker.fetch(
        new Request("https://xingkaixin.me/", { headers: { Accept: "text/markdown" } }),
        trackedEnv,
        ctx,
      );
      await Promise.all(waitList.splice(0));
      expect(md.status).toBe(200);
      expect(md.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
      expect(await md.text()).toBe("# 博客");
      expect(assetFetches).toBe(2);

      const mdCached = await worker.fetch(
        new Request("https://xingkaixin.me/", { headers: { Accept: "text/markdown" } }),
        trackedEnv,
        ctx,
      );
      expect(mdCached.status).toBe(200);
      expect(await mdCached.text()).toBe("# 博客");
      expect(assetFetches).toBe(2);

      const mdNotModified = await worker.fetch(
        new Request("https://xingkaixin.me/", {
          headers: { Accept: "text/markdown", "If-None-Match": 'W/"md-1"' },
        }),
        trackedEnv,
        ctx,
      );
      expect(mdNotModified.status).toBe(304);
      expect(mdNotModified.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
      expect(assetFetches).toBe(2);
    } finally {
      (globalThis as { caches?: unknown }).caches = originalCaches;
    }
  });
});
