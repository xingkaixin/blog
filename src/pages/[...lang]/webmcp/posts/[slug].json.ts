import type { APIRoute } from "astro";
import { getLocalizedPublishedPosts, type LocalizedBlogPostEntry } from "@/lib/astro-posts";
import { locales } from "@/lib/i18n";
import { toWebMcpPost } from "@/lib/webmcp-post";

type Props = {
  entry: LocalizedBlogPostEntry;
};

export async function getStaticPaths() {
  const byLocale = await Promise.all(
    locales.map(async (locale) => ({
      locale,
      entries: await getLocalizedPublishedPosts(locale),
    })),
  );

  return byLocale.flatMap(({ locale, entries }) =>
    entries.map((entry) => ({
      params: { lang: locale === "en" ? "en" : undefined, slug: entry.slug },
      props: { entry },
    })),
  );
}

export const GET: APIRoute<Props> = ({ props }) =>
  new Response(JSON.stringify(toWebMcpPost(props.entry.post, props.entry.body)), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
