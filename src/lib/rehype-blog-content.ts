import { formatCodeLanguage } from "./code-language";
import { splitMiddleText } from "./middle-truncate";
import { resolvePostImage } from "./post-images";
import { createHeadingIdAllocator } from "./post-toc";
import { isOwnedProductUrl } from "./projects";
import { siteConfig } from "./site";

const siteOrigin = new URL(siteConfig.url).origin;

function isExternalWebLink(href: string): boolean {
  try {
    const url = new URL(href, siteConfig.url);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin !== siteOrigin;
  } catch {
    return false;
  }
}

type HastNode = {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

function walkWithParent(
  node: HastNode,
  visitor: (node: HastNode, parent: HastNode | null, index: number) => void,
  parent: HastNode | null = null,
  index = -1,
) {
  const children = node.children ?? [];
  visitor(node, parent, index);
  for (let i = 0; i < children.length; i += 1) {
    walkWithParent(children[i], visitor, node, i);
  }
}

function readStringProp(
  properties: Record<string, unknown> | undefined,
  ...keys: string[]
): string {
  if (!properties) {
    return "";
  }
  for (const key of keys) {
    const value = properties[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

function wrapCodeBlock(pre: HastNode): HastNode {
  const lang = formatCodeLanguage(readStringProp(pre.properties, "dataLanguage", "data-language"));
  const title = readStringProp(pre.properties, "dataCodeTitle", "data-code-title");
  const metaChildren: HastNode[] = [];

  if (title) {
    const titleSplit = splitMiddleText(title, "file");
    const titleNode: HastNode = titleSplit
      ? {
          type: "element",
          tagName: "span",
          properties: {
            className: ["code-block-title", "mid-ellipsis"],
            dataMidEllipsis: "",
            dataOverflowTooltip: "mono",
            dataOverflowTooltipText: title,
          },
          children: [
            {
              type: "element",
              tagName: "span",
              properties: { className: ["mid-ellipsis-head"], dataMidHead: "" },
              children: [{ type: "text", value: titleSplit.head }],
            },
            {
              type: "element",
              tagName: "span",
              properties: { className: ["mid-ellipsis-tail"], dataMidTail: "" },
              children: [{ type: "text", value: titleSplit.tail }],
            },
          ],
        }
      : {
          type: "element",
          tagName: "span",
          properties: {
            className: ["code-block-title"],
            dataOverflowTooltip: "mono",
          },
          children: [{ type: "text", value: title }],
        };
    metaChildren.push(titleNode);
    if (lang) {
      metaChildren.push(element("span", "code-block-sep", [{ type: "text", value: "/" }]));
    }
  }
  if (lang) {
    metaChildren.push(element("span", "code-block-lang", [{ type: "text", value: lang }]));
  }

  const bar: HastNode = {
    type: "element",
    tagName: "div",
    properties: { className: ["code-block-bar", "print:hidden"] },
    children: [element("div", "code-block-meta", metaChildren)],
  };

  return {
    type: "element",
    tagName: "div",
    properties: { className: ["code-block-shell"], dataCodeShell: "static" },
    children: [bar, pre],
  };
}

function textContent(node: HastNode): string {
  if (typeof node.value === "string") {
    return node.value;
  }

  return (node.children ?? []).map(textContent).join("");
}

function isHeading(tagName: string | undefined) {
  return /^h[1-6]$/.test(tagName ?? "");
}

function element(tagName: string, className: string, children: HastNode[]): HastNode {
  return { type: "element", tagName, properties: { className: [className] }, children };
}

// 纸面上点不了链接，外链在正文里编号，完整地址列在文末
function printReferences(references: Map<string, { index: number; text: string }>): HastNode {
  return element("section", "print-references", [
    element("p", "print-references-title", [{ type: "text", value: "文中链接" }]),
    element(
      "ol",
      "print-references-list",
      [...references].map(([href, { text }]) =>
        element("li", "print-reference", [
          ...(text === href
            ? []
            : [element("span", "print-reference-text", [{ type: "text", value: text }])]),
          element("span", "print-reference-url", [{ type: "text", value: href }]),
        ]),
      ),
    ),
  ]);
}

export function rehypeBlogContent() {
  return (tree: HastNode) => {
    const allocateHeadingId = createHeadingIdAllocator();
    const references = new Map<string, { index: number; text: string }>();

    walkWithParent(tree, (node, parent, index) => {
      if (node.type !== "element") {
        return;
      }

      if (node.tagName === "pre" && parent?.children && index >= 0) {
        const parentClasses = Array.isArray(parent.properties?.className)
          ? parent.properties.className
          : [];
        if (!parentClasses.includes("code-block-shell")) {
          parent.children[index] = wrapCodeBlock(node);
        }
        return;
      }

      if (isHeading(node.tagName)) {
        if (node.tagName === "h1") {
          throw new Error("文章正文不能包含一级标题，请使用 frontmatter title");
        }
        if (typeof node.properties?.id === "string") {
          return;
        }
        node.properties = {
          ...node.properties,
          id: allocateHeadingId(textContent(node)),
        };
        return;
      }

      if (node.tagName === "a" && typeof node.properties?.href === "string") {
        const href = node.properties.href;
        if (isExternalWebLink(href)) {
          const reference = references.get(href) ?? {
            index: references.size + 1,
            text: textContent(node),
          };
          references.set(href, reference);
          node.properties = {
            ...node.properties,
            target: "_blank",
            // Preserve Referer for owned product landing pages so Umami attributes blog referrals.
            rel: isOwnedProductUrl(href) ? "noopener" : "noreferrer",
            dataPrintRef: reference.index,
          };
        }
        return;
      }

      if (node.tagName !== "img" || typeof node.properties?.src !== "string") {
        return;
      }

      const responsive = resolvePostImage(node.properties.src);
      if (!responsive) {
        if (node.properties.src.startsWith("/posts/images/")) {
          throw new Error(`文章插图没有对应的生成数据: ${node.properties.src}`);
        }
        node.properties = {
          ...node.properties,
          loading: "lazy",
          className: [
            "block",
            "aspect-video",
            "w-full",
            "rounded-2xl",
            "bg-ink-50",
            "object-cover",
          ],
        };
        return;
      }

      const { alt, title } = node.properties;
      node.tagName = "picture";
      node.properties = {};
      node.children = [
        {
          type: "element",
          tagName: "source",
          properties: {
            srcSet: responsive.mobileAvif,
            media: "(max-width: 767px)",
            type: "image/avif",
          },
          children: [],
        },
        {
          type: "element",
          tagName: "source",
          properties: {
            srcSet: responsive.desktopAvif,
            media: "(min-width: 768px)",
            type: "image/avif",
          },
          children: [],
        },
        {
          type: "element",
          tagName: "source",
          properties: {
            srcSet: responsive.mobile,
            media: "(max-width: 767px)",
            type: "image/webp",
          },
          children: [],
        },
        {
          type: "element",
          tagName: "source",
          properties: {
            srcSet: responsive.desktop,
            media: "(min-width: 768px)",
            type: "image/webp",
          },
          children: [],
        },
        {
          type: "element",
          tagName: "img",
          properties: {
            src: responsive.webp,
            alt,
            title,
            width: responsive.width,
            height: responsive.height,
            loading: "lazy",
            decoding: "async",
            className: ["block", "w-full", "rounded-2xl", "bg-ink-50"],
          },
          children: [],
        },
      ];
    });

    if (references.size > 0) {
      tree.children = [...(tree.children ?? []), printReferences(references)];
    }
  };
}
