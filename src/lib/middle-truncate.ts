export type MiddleSplitKind = "path" | "url" | "curl" | "file";

export type MiddleSplit = {
  head: string;
  tail: string;
};

const MIN_SPLIT_LENGTH = 20;
const MAX_TAIL_CHARS = 22;
const FALLBACK_TAIL_CHARS = 18;
const MIN_TAIL_WORD_CHARS = 10;

const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

function toGraphemes(text: string): string[] {
  if (!graphemeSegmenter) {
    return Array.from(text);
  }
  const result: string[] = [];
  for (const part of graphemeSegmenter.segment(text)) {
    result.push(part.segment);
  }
  return result;
}

function splitLongSegment(segment: string): MiddleSplit | null {
  const chars = toGraphemes(segment);
  if (chars.length <= MAX_TAIL_CHARS) {
    return null;
  }

  // Prefer breaking at a hyphen/underscore boundary inside the tail window so whole words stay readable.
  const searchStart = Math.max(1, chars.length - MAX_TAIL_CHARS);
  const searchEnd = Math.max(searchStart, chars.length - MIN_TAIL_WORD_CHARS);
  for (let i = searchStart; i <= searchEnd; i += 1) {
    const ch = chars[i];
    if (ch === "-" || ch === "_" || ch === ".") {
      const splitAt = i + 1;
      if (splitAt < chars.length - 3) {
        return {
          head: chars.slice(0, splitAt).join(""),
          tail: chars.slice(splitAt).join(""),
        };
      }
    }
  }

  const splitAt = chars.length - FALLBACK_TAIL_CHARS;
  return {
    head: chars.slice(0, splitAt).join(""),
    tail: chars.slice(splitAt).join(""),
  };
}

/**
 * Splits a long path, URL, command, or filename into an invariant `head + tail === value` pair
 * so CSS can shrink and ellipsize `head` while preserving the distinguishing `tail` and full copyable text.
 */
export function splitMiddleText(value: string, kind: MiddleSplitKind): MiddleSplit | null {
  const chars = toGraphemes(value);
  if (chars.length <= MIN_SPLIT_LENGTH) {
    return null;
  }

  if (kind === "file") {
    const slashIndex = Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\"));
    if (slashIndex >= 3 && slashIndex < value.length - 1) {
      const prefix = value.slice(0, slashIndex + 1);
      const filename = value.slice(slashIndex + 1);
      const longFile = splitLongSegment(filename);
      if (longFile) {
        return { head: prefix + longFile.head, tail: longFile.tail };
      }
      return { head: prefix, tail: filename };
    }
    const longSingle = splitLongSegment(value);
    return longSingle && longSingle.head.length >= 4 ? longSingle : null;
  }

  const trailingSlash = value.endsWith("/") ? "/" : "";
  const trimmed = trailingSlash ? value.slice(0, -1) : value;
  const lastSlash = trimmed.lastIndexOf("/");
  if (lastSlash < 4 || lastSlash >= trimmed.length - 1) {
    return null;
  }

  const prefix = trimmed.slice(0, lastSlash + 1);
  const lastSegment = trimmed.slice(lastSlash + 1) + trailingSlash;
  const longSeg = splitLongSegment(lastSegment);
  if (longSeg) {
    return { head: prefix + longSeg.head, tail: longSeg.tail };
  }

  return { head: prefix, tail: lastSegment };
}
