import { localeFromLang, locales, type Locale } from "./i18n";
import { canonicalTag } from "./post-tag";
import { localizedProjects, primaryProjectUrl, rankProjects, type Project } from "./projects";
import { postHref, parsePostSlug } from "./published-post";
import { loadSearchIndex, rankPosts, type SearchIndexItem } from "./search";
import { siteConfig } from "./site";
import { parseWebMcpPost } from "./webmcp-post";

const MAX_QUERY_LENGTH = 200;
const MAX_SLUG_LENGTH = 255;
const MAX_TAG_LENGTH = 80;
const DEFAULT_SEARCH_LIMIT = 8;
const MAX_SEARCH_LIMIT = 20;
const POST_LICENSES: Record<Locale, { name: string; url: string }> = {
  zh: {
    name: "CC BY-NC-ND 4.0",
    url: "https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh-hans",
  },
  en: {
    name: "CC BY-NC-ND 4.0",
    url: "https://creativecommons.org/licenses/by-nc-nd/4.0/deed.en",
  },
};
const localeSchema = {
  type: "string",
  enum: [...locales],
  description: "Content language: zh (Chinese original) or en (AI-translated English).",
} as const;

type ToolExecuteOptions = {
  signal: AbortSignal;
};

export type WebMcpToolDescriptor = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    untrustedContentHint: boolean;
  };
};

type WebMcpTool = WebMcpToolDescriptor & {
  execute(input: unknown, options: ToolExecuteOptions): unknown;
};

type WebMcpModelContext = {
  registerTool(tool: WebMcpTool): Promise<void>;
};

type WebMcpDocument = Document & {
  modelContext?: WebMcpModelContext;
};

type SearchPostsInput = {
  query?: string;
  tag?: string;
  year?: string;
  limit: number;
  locale: Locale;
};

function createBlogTools(resolveDefaultLocale: () => Locale = () => "zh"): WebMcpTool[] {
  const searchPostsTool: WebMcpTool = {
    name: "search_posts",
    title: "搜索博客文章",
    description:
      "Search published blog posts by text, exact tag, year, and locale (zh or en). Returns metadata and canonical URLs without changing the page.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: MAX_QUERY_LENGTH },
        tag: { type: "string", maxLength: MAX_TAG_LENGTH },
        year: { type: "string", pattern: "^[0-9]{4}$" },
        locale: localeSchema,
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_SEARCH_LIMIT,
          default: DEFAULT_SEARCH_LIMIT,
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute(input) {
      const params = parseSearchPostsInput(input, resolveDefaultLocale());
      const posts = await loadSearchIndex(params.locale);
      const matches = matchingPosts(posts, params);

      return {
        total: matches.length,
        posts: matches.slice(0, params.limit).map((post) => postForAgent(post, params.locale)),
      };
    },
  };

  const getPostTool: WebMcpTool = {
    name: "get_post",
    title: "读取博客文章",
    description:
      "Read one published blog post by slug and optional locale (zh or en). Returns the Markdown and metadata as source material.",
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          maxLength: MAX_SLUG_LENGTH,
          pattern: "^[A-Za-z0-9_-]+$",
        },
        locale: localeSchema,
      },
      required: ["slug"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute(input, { signal }) {
      const slug = parsePostSlug(requiredString(input, "slug", MAX_SLUG_LENGTH), "slug");
      const locale = optionalLocale(input, resolveDefaultLocale());
      const prefix = locale === "en" ? "/en" : "";
      const response = await fetch(`${prefix}/webmcp/posts/${encodeURIComponent(slug)}.json`, {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!response.ok) {
        throw new Error(`Failed to load post ${slug}: ${response.status}`);
      }

      const post = parseWebMcpPost(await response.json());
      if (post.slug !== slug) {
        throw new Error(`Loaded post slug ${post.slug} does not match ${slug}`);
      }

      return {
        ...post,
        author: siteConfig.author,
        url: `${siteConfig.url}${postHref(post.slug, locale)}`,
        contentType: "text/markdown",
        license: POST_LICENSES[locale],
      };
    },
  };

  const listProjectsTool: WebMcpTool = {
    name: "list_projects",
    title: "查看作者项目",
    description:
      "List software projects published by the blog author, optionally filtered by text and localized by locale (zh or en).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: MAX_QUERY_LENGTH },
        locale: localeSchema,
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: false },
    execute(input) {
      const query = optionalString(input, "query", MAX_QUERY_LENGTH) ?? "";
      const locale = optionalLocale(input, resolveDefaultLocale());
      const matches = rankProjects(localizedProjects(locale), query);
      return {
        total: matches.length,
        projects: matches.map((project) => projectForAgent(project, locale)),
      };
    },
  };

  return [searchPostsTool, getPostTool, listProjectsTool];
}

const blogTools = createBlogTools();

export function listBlogWebMcpTools(): readonly WebMcpToolDescriptor[] {
  return blogTools.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  }));
}

export async function invokeBlogWebMcpTool(
  name: string,
  input: unknown,
  signal: AbortSignal = new AbortController().signal,
): Promise<unknown> {
  const tool = blogTools.find((candidate) => candidate.name === name);
  if (!tool) {
    throw new Error(`Unknown WebMCP tool: ${name}`);
  }
  return await tool.execute(input, { signal });
}

export async function registerBlogWebMcpTools(target: Document): Promise<void> {
  const modelContext = (target as WebMcpDocument).modelContext;
  if (!modelContext) {
    return;
  }

  const tools = createBlogTools(() =>
    target.documentElement?.lang ? localeFromLang(target.documentElement.lang) : "zh",
  );
  await Promise.all(tools.map((tool) => modelContext.registerTool(tool)));
}

function parseSearchPostsInput(input: unknown, defaultLocale: Locale): SearchPostsInput {
  const query = optionalString(input, "query", MAX_QUERY_LENGTH);
  const tag = optionalString(input, "tag", MAX_TAG_LENGTH);
  const year = optionalString(input, "year", 4);
  if (year && !/^[0-9]{4}$/.test(year)) {
    throw new Error("year must be a four-digit year");
  }

  return {
    query,
    tag: tag ? canonicalTag(tag) : undefined,
    year,
    limit: optionalLimit(input),
    locale: optionalLocale(input, defaultLocale),
  };
}

function matchingPosts(posts: SearchIndexItem[], input: SearchPostsInput): SearchIndexItem[] {
  const ranked = input.query ? rankPosts(posts, { query: input.query }) : posts;
  return ranked.filter(
    (post) =>
      (!input.tag || post.tags.some((tag) => canonicalTag(tag) === input.tag)) &&
      (!input.year || post.date.startsWith(input.year)),
  );
}

function postForAgent(post: SearchIndexItem, locale: Locale) {
  return {
    ...post,
    url: `${siteConfig.url}${postHref(post.slug, locale)}`,
  };
}

function projectForAgent(project: Project, locale: Locale) {
  const defaultLabel = locale === "en" ? "Website" : "网站";
  return {
    id: project.id,
    name: project.name,
    kind: project.kind,
    description: project.description,
    tags: project.tags,
    links: (project.links ?? [{ label: defaultLabel, url: primaryProjectUrl(project) }]).map(
      ({ label, url }) => ({ label, url }),
    ),
  };
}

function optionalLocale(input: unknown, fallback: Locale): Locale {
  const value = inputRecord(input).locale;
  if (value === undefined) {
    return fallback;
  }
  if (value === "zh" || value === "en") {
    return value;
  }
  throw new Error('locale must be "zh" or "en"');
}

function inputRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("tool input must be an object");
  }
  return input as Record<string, unknown>;
}

function requiredString(input: unknown, field: string, maximumLength: number): string {
  const value = inputRecord(input)[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${field} must be a non-empty string`);
  }
  if (value.length > maximumLength) {
    throw new Error(`${field} must not exceed ${maximumLength} characters`);
  }
  return value;
}

function optionalString(input: unknown, field: string, maximumLength: number): string | undefined {
  const value = inputRecord(input)[field];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(`${field} must be a string`);
  }

  const normalized = value.trim();
  if (normalized.length > maximumLength) {
    throw new Error(`${field} must not exceed ${maximumLength} characters`);
  }
  return normalized || undefined;
}

function optionalLimit(input: unknown): number {
  const value = inputRecord(input).limit;
  if (value === undefined) {
    return DEFAULT_SEARCH_LIMIT;
  }
  if (
    !Number.isSafeInteger(value) ||
    (value as number) < 1 ||
    (value as number) > MAX_SEARCH_LIMIT
  ) {
    throw new Error(`limit must be an integer between 1 and ${MAX_SEARCH_LIMIT}`);
  }
  return value as number;
}
