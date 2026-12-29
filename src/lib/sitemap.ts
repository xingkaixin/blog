import { translatedPath } from "@/lib/i18n";
import { postHref, type PublishedPost } from "@/lib/published-post";
import { siteConfig } from "@/lib/site";
import { sitemapNavigation } from "@/lib/site-navigation";
import { escapeXml } from "@/lib/xml-escaping";

const postDrivenHubPaths = new Set(["/", "/posts/"]);

export function buildSitemap(posts: Array<Pick<PublishedPost, "slug" | "date" | "updated">>) {
  const latestPostDate = posts.reduce<string | undefined>((latest, post) => {
    const candidate = post.updated ?? post.date;
    return !latest || candidate > latest ? candidate : latest;
  }, undefined);

  const urlEntry = (loc: string, changefreq: string, priority: string, lastmod?: string) =>
    [
      "  <url>",
      `    <loc>${escapeXml(loc)}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      `    <changefreq>${changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
      "  </url>",
    ].join("\n");

  const entries = [
    ...sitemapNavigation().flatMap((route) => {
      const englishHref = translatedPath(route.href, "en");
      const lastmod = postDrivenHubPaths.has(route.href) ? latestPostDate : undefined;
      return [route.href, ...(englishHref ? [englishHref] : [])].map((href) =>
        urlEntry(`${siteConfig.url}${href}`, route.changefreq, route.priority, lastmod),
      );
    }),
    ...posts.flatMap((post) =>
      (["zh", "en"] as const).map((locale) =>
        urlEntry(
          `${siteConfig.url}${postHref(post.slug, locale)}`,
          "monthly",
          "0.8",
          post.updated ?? post.date,
        ),
      ),
    ),
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
}

export function buildRobotsTxt() {
  return `User-agent: *\nContent-Signal: ai-train=no, search=yes, ai-input=yes\nAllow: /\n\nSitemap: ${siteConfig.url}/sitemap.xml\n`;
}
