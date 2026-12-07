const LANGUAGE_LABELS: Record<string, string> = {
  bash: "bash",
  sh: "sh",
  shell: "shell",
  zsh: "zsh",
  ts: "ts",
  tsx: "tsx",
  typescript: "ts",
  js: "js",
  jsx: "jsx",
  javascript: "js",
  py: "python",
  python: "python",
  rs: "rust",
  rust: "rust",
  go: "go",
  c: "c",
  cpp: "c++",
  json: "json",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  md: "markdown",
  markdown: "markdown",
  html: "html",
  css: "css",
  sql: "sql",
  swift: "swift",
  diff: "diff",
};

const PLAIN_TEXT_LANGUAGES = new Set(["", "plaintext", "text", "txt"]);

export function formatCodeLanguage(raw: string | null | undefined): string {
  if (!raw) {
    return "";
  }
  const normalized = raw.trim().toLowerCase();
  if (PLAIN_TEXT_LANGUAGES.has(normalized)) {
    return "";
  }
  return LANGUAGE_LABELS[normalized] ?? normalized;
}

export function isPlainTextLanguage(raw: string | null | undefined): boolean {
  if (!raw) {
    return true;
  }
  return PLAIN_TEXT_LANGUAGES.has(raw.trim().toLowerCase());
}
