import { untrack, For, createMemo, onSettled, createEffect, createSignal } from "solid-js";
import {
  completeShellInput,
  executeShellCommand,
  type ShellDeps,
  type ShellLine,
  type ShellTone,
} from "@/lib/agent-shell";
import { attachOverlayScrollbar, type OverlayScrollbarHandle } from "@/lib/overlay-scrollbar";
import { loadSearchIndex, type SearchIndexItem } from "@/lib/search";
import { THEME_TOGGLE_EVENT } from "@/lib/site-events";
import { playSound } from "@/lib/sound-engine";
import { collectStamp, readStamps, STAMP_COLLECTED_EVENT } from "@/lib/stamps";
import { cn } from "@/lib/utils";
import { invokeBlogWebMcpTool, listBlogWebMcpTools } from "@/lib/webmcp";

type TerminalEntry = {
  command?: string;
  lines: ShellLine[];
};

type AgentShellProps = {
  featuredSlug: string;
};

const TONE_CLASS: Record<ShellTone, string> = {
  default: "text-ink-600",
  dim: "text-ink-400",
  accent: "text-accent",
  film: "text-film",
  ok: "text-ink-800",
  error: "text-accent",
};

const INTRO_LINES: ShellLine[] = [
  {
    segments: [
      { kind: "text", text: "欢迎进入 ", tone: "default" },
      { kind: "text", text: "行开心的颠倒世界", tone: "accent" },
      {
        kind: "text",
        text: " Agent 终端漫游器（直连本站 WebMCP 工具与 Markdown 静态数据）。",
        tone: "default",
      },
    ],
  },
  {
    segments: [
      {
        kind: "text",
        text: "点击上方快捷命令，或直接输入 ls / grep / cat / mcp / fish / flip，按 Tab 自动补全。",
        tone: "dim",
      },
    ],
  },
];

export function AgentShell(props: AgentShellProps) {
  const tools = listBlogWebMcpTools();
  const quickCommands = createMemo(() => [
    { label: "ls posts", cmd: "ls posts" },
    { label: "mcp call", cmd: "mcp call search_posts Agent" },
    { label: "cat markdown", cmd: `cat ${props.featuredSlug}` },
    { label: "ls stamps", cmd: "ls stamps" },
    { label: "fish", cmd: "fish" },
    { label: "flip 180°", cmd: "flip" },
  ]);

  const [entries, setEntries] = createSignal<TerminalEntry[]>([{ lines: INTRO_LINES }]);
  const [input, setInput] = createSignal("");
  const [running, setRunning] = createSignal(false);
  const [flipped, setFlipped] = createSignal(false);
  const [stampUnlocked, setStampUnlocked] = createSignal(false);
  const [history, setHistory] = createSignal<string[]>([]);
  let historyCursorRef = -1;

  let slugsRef = [untrack(() => props.featuredSlug)];
  let outputHostRef: HTMLDivElement | null = null;
  let outputRef: HTMLDivElement | null = null;
  let asideHostRef: HTMLDivElement | null = null;
  let asideRef: HTMLElement | null = null;
  let outputScrollbarRef: OverlayScrollbarHandle | null = null;
  let inputRef: HTMLInputElement | null = null;
  let abortRef: AbortController | null = null;

  const loadPosts = async (): Promise<SearchIndexItem[]> => {
    const posts = await loadSearchIndex();
    slugsRef = posts.map((post) => post.slug);
    return posts;
  };

  const syncStamp = () => {
    setStampUnlocked(Boolean(readStamps().shell));
  };

  onSettled(() => {
    syncStamp();
    window.addEventListener(STAMP_COLLECTED_EVENT, syncStamp);
    return () => {
      window.removeEventListener(STAMP_COLLECTED_EVENT, syncStamp);
      abortRef?.abort();
    };
  });

  onSettled(() => {
    void loadPosts().catch(() => undefined);
    const outBar =
      outputRef && outputHostRef
        ? attachOverlayScrollbar(outputRef, { host: outputHostRef })
        : null;
    const asideBar =
      asideRef && asideHostRef ? attachOverlayScrollbar(asideRef, { host: asideHostRef }) : null;
    outputScrollbarRef = outBar;
    return () => {
      outBar?.destroy();
      asideBar?.destroy();
      outputScrollbarRef = null;
    };
  });

  createEffect(
    () => [entries(), running()],
    () => {
      const viewport = outputRef;
      if (!viewport) {
        return undefined;
      }
      viewport.scrollTop = viewport.scrollHeight;
      outputScrollbarRef?.sync(false);
      const frame = requestAnimationFrame(() => {
        viewport.scrollTop = viewport.scrollHeight;
        outputScrollbarRef?.sync(false);
      });
      return () => cancelAnimationFrame(frame);
    },
  );

  const runCommand = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) {
      return;
    }

    abortRef?.abort();
    const controller = new AbortController();
    abortRef = controller;
    setRunning(true);
    setHistory((prev) => (prev.at(-1) === cmd ? prev : [...prev, cmd]));
    historyCursorRef = -1;

    const deps: ShellDeps = {
      loadPosts,
      listTools: () => tools,
      invokeTool: (name, toolInput) => invokeBlogWebMcpTool(name, toolInput, controller.signal),
      readStamps,
      collectShellStamp: () => {
        const alreadyCollected = Boolean(readStamps().shell);
        collectStamp("shell");
        syncStamp();
        return !alreadyCollected;
      },
    };

    const result = await executeShellCommand(cmd, deps);
    if (controller.signal.aborted) {
      return;
    }

    setRunning(false);
    if (result.clear) {
      setEntries([]);
      return;
    }

    setEntries((prev) => [...prev, { command: cmd, lines: result.lines }]);

    if (result.toggleFlip) {
      setFlipped((current) => !current);
      window.dispatchEvent(new CustomEvent(THEME_TOGGLE_EVENT));
    } else {
      playSound("search-confirm");
    }

    if (result.navigateTo) {
      window.location.assign(result.navigateTo);
    }
  };

  onSettled(() => {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get("slug")?.trim();
    const initialCmd = params.get("cmd")?.trim();
    if (slug) {
      void runCommand(`cat ${slug}`);
    } else if (initialCmd) {
      void runCommand(initialCmd);
    }
  });

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const cmd = input();
    setInput("");
    void runCommand(cmd);
  };

  const handleKeyDown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (
      event.key === "Tab" &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      const completed = completeShellInput(input(), slugsRef);
      if (completed !== input()) {
        event.preventDefault();
        setInput(completed);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      if (history().length === 0) {
        return;
      }
      event.preventDefault();
      const nextCursor =
        historyCursorRef === -1 ? history().length - 1 : Math.max(0, historyCursorRef - 1);
      historyCursorRef = nextCursor;
      setInput(history()[nextCursor] ?? "");
      return;
    }

    if (event.key === "ArrowDown") {
      if (historyCursorRef === -1) {
        return;
      }
      event.preventDefault();
      const nextCursor = historyCursorRef + 1;
      if (nextCursor >= history().length) {
        historyCursorRef = -1;
        setInput("");
      } else {
        historyCursorRef = nextCursor;
        setInput(history()[nextCursor] ?? "");
      }
    }
  };

  return (
    <section
      data-theme="dark"
      aria-label="Agent 终端漫游器"
      class="relative flex flex-col bg-paper font-mono text-ink-800 lg:h-[calc(100dvh-105px)] lg:overflow-hidden"
    >
      {flipped() && (
        <div class="fixed bottom-6 left-1/2 z-30 -translate-x-1/2">
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              window.dispatchEvent(new CustomEvent(THEME_TOGGLE_EVENT));
            }}
            class="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs text-ink-800 shadow-lg transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            已进入颠倒终端 · 点一下翻回来
          </button>
        </div>
      )}

      <div
        class={cn(
          "mx-auto flex min-h-0 w-full max-w-320 flex-1 flex-col transition-transform duration-500 ease-out motion-reduce:transition-none",
          flipped() && "rotate-180",
        )}
      >
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6">
          <div class="flex flex-wrap items-center gap-2.5 text-xs text-ink-500">
            <span class="rounded-[4px] bg-accent-soft px-2 py-0.5 text-[10px] font-medium tracking-wider text-accent">
              WebMCP READY
            </span>
            <span>/lab/shell</span>
            <span class="hidden text-ink-400 sm:inline">· Accept: text/markdown</span>
          </div>

          <div class="flex flex-wrap gap-1.5" role="group" aria-label="快捷命令">
            {quickCommands().map((item) => (
              <button
                type="button"
                disabled={running()}
                onClick={() => {
                  void runCommand(item.cmd);
                  inputRef?.focus();
                }}
                class="rounded-[6px] border border-line bg-paper px-2.5 py-1 text-[11px] text-ink-600 transition-colors hover:border-accent hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div class="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div class="flex h-[68dvh] min-h-[380px] flex-col overflow-hidden lg:h-auto lg:min-h-0">
            <div
              ref={(el) => {
                outputHostRef = el;
              }}
              class="relative flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div
                ref={(el) => {
                  outputRef = el;
                }}
                role="log"
                aria-live="polite"
                onClick={() => {
                  if (window.getSelection()?.isCollapsed !== false) {
                    inputRef?.focus();
                  }
                }}
                class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 text-[13px] leading-6 sm:px-6"
              >
                <For each={entries()}>
                  {(entry) => (
                    <div class="mb-4 last:mb-0">
                      {entry.command && (
                        <div class="mb-1 text-ink-800">
                          <span class="mr-2 text-accent" aria-hidden="true">
                            $
                          </span>
                          <span>{entry.command}</span>
                        </div>
                      )}
                      <div class="space-y-0.5 whitespace-pre-wrap break-words">
                        {entry.lines.map((shellLine) => (
                          <div class="min-h-[1.2em]">
                            {shellLine.segments.map((segment) =>
                              segment.kind === "link" ? (
                                <a
                                  href={segment.href}
                                  target={segment.href.startsWith("http") ? "_blank" : undefined}
                                  rel={
                                    segment.href.startsWith("http")
                                      ? "noopener noreferrer"
                                      : undefined
                                  }
                                  class="text-ink-800 underline decoration-ink-300 underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
                                >
                                  {segment.text}
                                </a>
                              ) : (
                                <span class={TONE_CLASS[segment.tone ?? "default"]}>
                                  {segment.text}
                                </span>
                              ),
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </For>
                {running() && <div class="text-xs text-ink-400">正在执行…</div>}
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              class="flex shrink-0 items-center gap-2.5 border-t border-line bg-surface px-4 py-3 sm:px-6"
            >
              <label for="agent-shell-input" class="shrink-0 text-xs text-accent">
                guest@upside-down:~$
              </label>
              <input
                ref={(el) => {
                  inputRef = el;
                }}
                id="agent-shell-input"
                type="text"
                value={input()}
                onInput={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="输入 help、ls posts、mcp call search_posts Agent 或 flip"
                autocomplete="off"
                spellcheck={false}
                class="min-w-0 flex-1 bg-transparent text-[13px] text-ink-800 placeholder:text-ink-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={running()}
                class="inline-flex h-8 shrink-0 items-center rounded-[6px] bg-accent px-3 text-xs text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
              >
                执行 ↵
              </button>
            </form>
          </div>

          <div
            ref={(el) => {
              asideHostRef = el;
            }}
            class="relative flex min-h-0 flex-col overflow-hidden border-t border-line bg-surface/60 lg:border-l lg:border-t-0"
          >
            <aside
              ref={(el) => {
                asideRef = el;
              }}
              class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-xs lg:p-5"
            >
              <div class="rounded-[8px] border border-line bg-surface p-3.5">
                <p class="mb-2.5 text-[10px] uppercase tracking-[0.14em] text-ink-400">
                  已注册 WebMCP 工具
                </p>
                <ul class="divide-y divide-line/70">
                  {tools.map((tool) => (
                    <li class="flex items-center justify-between py-1.5 text-[11.5px]">
                      <span class="text-ink-700">{tool.name}</span>
                      <span class="text-[10px] text-film">READ-ONLY</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div class="rounded-[8px] border border-line bg-surface p-3.5">
                <p class="mb-2 text-[10px] uppercase tracking-[0.14em] text-ink-400">常用命令</p>
                <p class="leading-6 text-ink-500">
                  ls [posts|projects|stamps|labs]
                  <br />
                  grep &lt;关键词&gt; · cat &lt;slug&gt;
                  <br />
                  mcp tools · mcp call &lt;tool&gt;
                  <br />
                  open · fortune · fish · flip
                </p>
              </div>

              <div
                class={cn(
                  "mt-auto flex items-center gap-3 rounded-[8px] border p-3 transition-colors",
                  stampUnlocked()
                    ? "border-accent bg-accent-soft"
                    : "border-dashed border-ink-200 bg-paper",
                )}
              >
                <span
                  aria-hidden="true"
                  class={cn(
                    "grid size-12 shrink-0 place-items-center rounded-full font-serif text-[11px] font-bold leading-tight",
                    stampUnlocked()
                      ? "-rotate-6 border-2 border-accent text-accent"
                      : "border border-dashed border-ink-300 text-ink-400",
                  )}
                >
                  <span class="h-[2em] [writing-mode:vertical-rl]">终端潜行</span>
                </span>
                <div class="min-w-0">
                  <p class="text-xs font-medium text-ink-800">
                    {stampUnlocked() ? "已盖章 · 终端潜行" : "彩蛋印章 · 未解锁"}
                  </p>
                  <p class="mt-0.5 text-[11px] leading-4 text-ink-500">
                    {stampUnlocked() ? "已收录进本机集章册" : "执行一次 cat 或 mcp call 解锁"}
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
}
