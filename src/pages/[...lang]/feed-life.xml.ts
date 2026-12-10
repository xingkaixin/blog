import type { APIRoute } from "astro";
import { getLocalizedPublishedPosts } from "@/lib/astro-posts";
import { renderFeedXml } from "@/lib/feed";
import { bilingualStaticPaths, type Locale } from "@/lib/i18n";

export const getStaticPaths = bilingualStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const locale: Locale = params.lang === "en" ? "en" : "zh";
  const posts = await getLocalizedPublishedPosts(locale);

  return new Response(await renderFeedXml(posts, "life", locale), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
};
