import type { ShikiTransformer } from "shiki";
import { isPlainTextLanguage } from "./code-language";

type LineAnnotation = "highlight" | "add" | "del";

type CodeMeta = {
  highlightedLines: Set<number>;
  title?: string;
  lineNumbers?: boolean;
};

type ParsedCodeState = {
  annotations: Map<number, LineAnnotation>;
  lineCount: number;
  meta: CodeMeta;
};

const ANNOTATION_PATTERN = /\s*(?:\/\/|#|--)\s*\[!code\s+(highlight|\+\+|--)\]\s*$/;
const AUTO_LINE_NUMBER_MIN_LINES = 3;

export function parseCodeMeta(raw: string | undefined): CodeMeta {
  const highlightedLines = new Set<number>();
  if (!raw) {
    return { highlightedLines };
  }

  for (const match of raw.matchAll(/\{([\d,\s-]+)\}/g)) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (!trimmed) {
        continue;
      }
      const range = /^(\d+)\s*-\s*(\d+)$/.exec(trimmed);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (start > 0 && end >= start) {
          for (let line = start; line <= end; line += 1) {
            highlightedLines.add(line);
          }
        }
        continue;
      }
      const single = Number(trimmed);
      if (Number.isInteger(single) && single > 0) {
        highlightedLines.add(single);
      }
    }
  }

  const titleMatch = /\btitle=(?:"([^"]+)"|'([^']+)')/.exec(raw);
  const title = (titleMatch?.[1] ?? titleMatch?.[2])?.trim() || undefined;

  let lineNumbers: boolean | undefined;
  if (/\bnolines\b/.test(raw)) {
    lineNumbers = false;
  } else if (/\blines\b/.test(raw)) {
    lineNumbers = true;
  }

  return { highlightedLines, title, lineNumbers };
}

function addHastClass(properties: Record<string, unknown>, className: string): void {
  const existing = properties.class;
  if (Array.isArray(existing)) {
    if (!existing.includes(className)) {
      existing.push(className);
    }
    return;
  }
  if (typeof existing === "string") {
    const tokens = existing.split(/\s+/).filter(Boolean);
    if (!tokens.includes(className)) {
      tokens.push(className);
    }
    properties.class = tokens.join(" ");
    return;
  }
  properties.class = className;
}

function parseLineAnnotations(code: string, meta: CodeMeta): ParsedCodeState {
  const annotations = new Map<number, LineAnnotation>();
  for (const line of meta.highlightedLines) {
    annotations.set(line, "highlight");
  }

  const rawLines = code.split(/\r?\n/);
  const cleanedLines = rawLines.map((line, index) => {
    const match = ANNOTATION_PATTERN.exec(line);
    if (!match) {
      return line;
    }
    const kind = match[1];
    annotations.set(index + 1, kind === "++" ? "add" : kind === "--" ? "del" : "highlight");
    return line.slice(0, match.index);
  });

  // Trailing empty line from fenced code blocks should not count toward line-number threshold.
  const effectiveLineCount =
    cleanedLines.length > 1 && cleanedLines.at(-1) === ""
      ? cleanedLines.length - 1
      : cleanedLines.length;

  return {
    annotations,
    lineCount: effectiveLineCount,
    meta,
  };
}

export function shikiCodeEnhancements(): ShikiTransformer {
  // Shiki clones `options` between hooks, while `codeToHast` runs preprocess -> line -> pre synchronously.
  let currentState: ParsedCodeState | null = null;

  return {
    name: "blog-code-enhancements",
    preprocess(code, options) {
      const rawMeta = options.meta ? options.meta["__raw"] : undefined;
      const meta = parseCodeMeta(rawMeta);
      currentState = parseLineAnnotations(code, meta);

      return code
        .split(/\r?\n/)
        .map((line) => line.replace(ANNOTATION_PATTERN, ""))
        .join("\n");
    },
    pre(node) {
      const state = currentState;
      if (!state) {
        return;
      }

      const lang = this.options.lang;
      const showLineNumbers =
        state.meta.lineNumbers ??
        (!isPlainTextLanguage(lang) && state.lineCount >= AUTO_LINE_NUMBER_MIN_LINES);

      if (showLineNumbers) {
        node.properties["data-line-numbers"] = "";
      }
      if (state.meta.title) {
        node.properties["data-code-title"] = state.meta.title;
      }
    },
    line(node, lineNumber) {
      const annotation = currentState?.annotations.get(lineNumber);
      if (annotation === "highlight") {
        addHastClass(node.properties, "is-highlight");
        return;
      }
      if (annotation === "add") {
        addHastClass(node.properties, "is-add");
        return;
      }
      if (annotation === "del") {
        addHastClass(node.properties, "is-del");
        return;
      }

      if (this.options.lang === "diff") {
        const firstText = node.children
          .map((child) => {
            if (child.type === "text") {
              return child.value;
            }
            if (child.type === "element") {
              return child.children
                .map((grand) => (grand.type === "text" ? grand.value : ""))
                .join("");
            }
            return "";
          })
          .join("");
        if (firstText.startsWith("+") && !firstText.startsWith("+++")) {
          addHastClass(node.properties, "is-add");
        } else if (firstText.startsWith("-") && !firstText.startsWith("---")) {
          addHastClass(node.properties, "is-del");
        }
      }
    },
    root() {
      currentState = null;
    },
  };
}
