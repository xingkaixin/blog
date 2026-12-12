import {
  bilingualPaths,
  cookieLocale,
  localeFromPath,
  ORIGINAL_CONTENT_PARAM,
  preferredLocale,
  translatedPath,
} from "./lib/i18n";
import {
  estimateMarkdownTokens,
  markdownPathForPage,
  pageForMarkdownPath,
  prefersMarkdown,
} from "./lib/markdown-negotiation";
import { publicApiRoutes } from "./lib/public-api";
import { siteConfig } from "./lib/site";

declare const WORKER_BUILD_ID: string | undefined;

type AssetFetcher = {
  fetch(request: Request): Promise<Response>;
};

type ExecutionContextLike = {
  waitUntil(promise: Promise<unknown>): void;
};

type EdgeCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

const siteHost = new URL(siteConfig.url).host;
const contentSignal = "ai-train=no, search=yes, ai-input=no";
const htmlBrowserCacheControl = "public, max-age=60, must-revalidate";
const edgeCacheControl = "public, max-age=86400";
const workerBuildId = typeof WORKER_BUILD_ID === "string" ? WORKER_BUILD_ID : "dev";
const homepageDiscoveryLinks = [
  `<${publicApiRoutes.catalog}>; rel="api-catalog"; type="application/linkset+json"`,
  `<${publicApiRoutes.openApi}>; rel="service-desc"; type="application/vnd.oai.openapi+json;version=3.1"`,
  `<${publicApiRoutes.docs}>; rel="service-doc"; type="text/html"`,
  `<${publicApiRoutes.llms}>; rel="describedby"; type="text/plain"`,
];

function getEdgeCache(): EdgeCache | null {
  if (typeof caches === "undefined") {
    return null;
  }
  const storage = caches as unknown as { default?: EdgeCache };
  return storage.default ?? null;
}

function edgeCacheKey(kind: "html" | "md", pathname: string): Request {
  return new Request(`https://edge-cache.internal/${workerBuildId}/${kind}${pathname}`);
}

function normalizeEtag(etag: string): string {
  return etag.trim().replace(/^W\//i, "");
}

function matchesIfNoneMatch(ifNoneMatch: string | null, etag: string | null): boolean {
  if (!ifNoneMatch || !etag) {
    return false;
  }
  if (ifNoneMatch.trim() === "*") {
    return true;
  }
  const target = normalizeEtag(etag);
  return ifNoneMatch.split(",").some((candidate) => normalizeEtag(candidate) === target);
}

function addVary(headers: Headers, ...fields: string[]) {
  const values =
    headers
      .get("Vary")
      ?.split(",")
      .map((value) => value.trim())
      .filter(Boolean) ?? [];
  const missing = fields.filter(
    (field) => !values.some((value) => value.toLowerCase() === field.toLowerCase()),
  );
  if (missing.length > 0) {
    headers.set("Vary", [...values, ...missing].join(", "));
  }
}

function addVaryAccept(headers: Headers, pathname: string) {
  addVary(headers, "Accept");
  if (isAutoLocaleRedirectPage(pathname)) {
    addVary(headers, "Accept-Language", "Cookie");
  } else if (isChineseBilingualPage(pathname)) {
    addVary(headers, "Cookie");
  }
}

function isChineseBilingualPage(pathname: string) {
  return localeFromPath(pathname) === "zh" && translatedPath(pathname, "en") !== null;
}

/** 仅站点枢纽页跟随浏览器 Accept-Language 自动跳英文；文章深链尊重点击的具体语言 URL，只认手动 cookie。 */
function isAutoLocaleRedirectPage(pathname: string) {
  const normalized = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return isChineseBilingualPage(pathname) && bilingualPaths.has(normalized);
}

function englishRedirect(request: Request, url: URL) {
  if (url.searchParams.get(ORIGINAL_CONTENT_PARAM) === "1") {
    return null;
  }
  const englishPath = translatedPath(url.pathname, "en");
  if (!isChineseBilingualPage(url.pathname) || !englishPath) {
    return null;
  }
  const autoLocale = isAutoLocaleRedirectPage(url.pathname);
  const locale =
    cookieLocale(request.headers.get("Cookie")) ??
    (autoLocale ? preferredLocale(request.headers.get("Accept-Language")) : null);
  if (locale !== "en") {
    return null;
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(`${englishPath}${url.search}`, siteConfig.url).href,
      Vary: autoLocale ? "Accept, Accept-Language, Cookie" : "Accept, Cookie",
    },
  });
}

function addHomepageDiscoveryLinks(headers: Headers, pathname: string) {
  if (pathname === "/") {
    for (const link of homepageDiscoveryLinks) {
      headers.append("Link", link);
    }
  }
}

function canonicalLink(pathname: string) {
  return `<${new URL(pathname, siteConfig.url)}>; rel="canonical"`;
}

function responseWithHeaders(request: Request, response: Response, headers: Headers) {
  return new Response(request.method === "HEAD" ? null : response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

function storeInEdgeCache(
  edgeCache: EdgeCache,
  key: Request,
  response: Response,
  ctx?: ExecutionContextLike,
) {
  const existingCacheControl = response.headers.get("Cache-Control") ?? "";
  if (
    existingCacheControl.includes("no-store") ||
    existingCacheControl.includes("private") ||
    response.headers.has("Set-Cookie")
  ) {
    return;
  }
  // Cloudflare Cache API 拒绝缓存含 Vary: Cookie/Accept 等头的响应，仅保留 Accept-Encoding 并存入隔离键。
  const cacheHeaders = new Headers(response.headers);
  cacheHeaders.set("Vary", "Accept-Encoding");
  cacheHeaders.set("Cache-Control", edgeCacheControl);
  const entry = new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers: cacheHeaders,
  });
  const write = edgeCache.put(key, entry).catch(() => {});
  if (ctx) {
    ctx.waitUntil(write);
  }
}

function decorateHtmlResponse(request: Request, response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  if (matchesIfNoneMatch(request.headers.get("If-None-Match"), headers.get("ETag"))) {
    headers.set("Cache-Control", htmlBrowserCacheControl);
    addVaryAccept(headers, pathname);
    return new Response(null, { status: 304, headers });
  }
  const markdownUrl = new URL(markdownPathForPage(pathname), siteConfig.url);
  if (!headers.get("X-Robots-Tag")?.includes("noindex")) {
    headers.append("Link", `<${markdownUrl}>; rel="alternate"; type="text/markdown"`);
  }
  headers.set("Content-Signal", contentSignal);
  headers.set("Cache-Control", htmlBrowserCacheControl);
  addVaryAccept(headers, pathname);
  addHomepageDiscoveryLinks(headers, pathname);
  return responseWithHeaders(request, response, headers);
}

async function fetch(request: Request, env: { ASSETS: AssetFetcher }, ctx?: ExecutionContextLike) {
  const requestUrl = new URL(request.url);
  if (requestUrl.host !== siteHost) {
    return Response.redirect(
      new URL(`${requestUrl.pathname}${requestUrl.search}`, siteConfig.url).href,
      301,
    );
  }
  const isRead = request.method === "GET" || request.method === "HEAD";
  const edgeCache = isRead ? getEdgeCache() : null;

  if (isRead && prefersMarkdown(request.headers.get("Accept"))) {
    const markdownUrl = new URL(requestUrl);
    markdownUrl.pathname = markdownPathForPage(markdownUrl.pathname);
    const mdKey = edgeCache ? edgeCacheKey("md", requestUrl.pathname) : null;
    const cachedMd = edgeCache && mdKey ? await edgeCache.match(mdKey) : undefined;
    if (cachedMd) {
      const headers = new Headers(cachedMd.headers);
      headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      addVary(headers, "Accept");
      if (matchesIfNoneMatch(request.headers.get("If-None-Match"), headers.get("ETag"))) {
        return new Response(null, { status: 304, headers });
      }
      return responseWithHeaders(request, cachedMd, headers);
    }

    const markdownResponse = await env.ASSETS.fetch(new Request(markdownUrl, request));

    if (markdownResponse.ok || markdownResponse.status === 304) {
      const markdown =
        request.method === "HEAD" || markdownResponse.status === 304
          ? null
          : await markdownResponse.arrayBuffer();
      const headers = new Headers(markdownResponse.headers);
      headers.set("Content-Type", "text/markdown; charset=utf-8");
      headers.set("Content-Signal", contentSignal);
      if (markdown !== null) {
        headers.set("X-Markdown-Tokens", String(estimateMarkdownTokens(markdown.byteLength)));
      }
      headers.append("Link", canonicalLink(requestUrl.pathname));
      addVary(headers, "Accept");
      addHomepageDiscoveryLinks(headers, requestUrl.pathname);
      const out = new Response(markdown, {
        headers,
        status: markdownResponse.status,
        statusText: markdownResponse.statusText,
      });
      if (edgeCache && mdKey && request.method === "GET" && markdownResponse.status === 200) {
        storeInEdgeCache(edgeCache, mdKey, out, ctx);
      }
      return out;
    }
  }

  if (isRead) {
    const redirect = englishRedirect(request, requestUrl);
    if (redirect) {
      return redirect;
    }
  }

  const isHtmlCandidate = isRead && !requestUrl.pathname.endsWith(".md");
  const htmlKey = edgeCache && isHtmlCandidate ? edgeCacheKey("html", requestUrl.pathname) : null;
  if (edgeCache && htmlKey) {
    const cachedHtml = await edgeCache.match(htmlKey);
    if (cachedHtml) {
      return decorateHtmlResponse(request, cachedHtml, requestUrl.pathname);
    }
  }

  const response = await env.ASSETS.fetch(request);
  if (requestUrl.pathname.endsWith(".md")) {
    if (!response.ok && response.status !== 304) {
      return response;
    }
    const headers = new Headers(response.headers);
    headers.append("Link", canonicalLink(pageForMarkdownPath(requestUrl.pathname)));
    return responseWithHeaders(request, response, headers);
  }
  if (response.status === 304) {
    const headers = new Headers(response.headers);
    addVaryAccept(headers, requestUrl.pathname);
    return responseWithHeaders(request, response, headers);
  }
  if (!response.ok || !response.headers.get("Content-Type")?.includes("text/html")) {
    return response;
  }

  if (edgeCache && htmlKey && request.method === "GET" && response.status === 200) {
    storeInEdgeCache(edgeCache, htmlKey, response, ctx);
  }
  return decorateHtmlResponse(request, response, requestUrl.pathname);
}

export default { fetch };
