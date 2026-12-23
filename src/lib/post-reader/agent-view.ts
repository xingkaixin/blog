import { localeFromLang } from "@/lib/i18n";
import { estimateMarkdownTokens } from "@/lib/markdown-negotiation";
import { postsMessages } from "@/lib/messages/posts";
import { attachOverlayScrollbar, type OverlayScrollbarHandle } from "@/lib/overlay-scrollbar";
import { AGENT_VIEW_TOGGLE_EVENT } from "@/lib/site-events";
import { playSound } from "@/lib/sound-engine";
import { prefersReducedMotion, stepDampedSpring } from "@/lib/spring-motion";

function createProgressWire(svg: SVGSVGElement | null, path: SVGPathElement | null) {
  if (!svg || !path) {
    return {
      start: () => {},
      pause: () => {},
      complete: () => {},
      fail: () => {},
      destroy: () => {},
    };
  }

  const VIEW_W = 520;
  const MID_Y = 12;
  const progress = { x: 0, v: 0 };
  const fold = { x: 0, v: 0 };
  let mode: "idle" | "loading" | "paused" | "completing" | "failed" = "idle";
  let elapsedLoading = 0;
  let rafId = 0;
  let lastTime = 0;
  let hideTimer = 0;

  const render = () => {
    const endX = Math.max(0, Math.min(VIEW_W, progress.x * VIEW_W));
    const amp = prefersReducedMotion() ? 0 : fold.x;
    if (endX < 4 || Math.abs(amp) < 0.25) {
      path.setAttribute("d", `M 0 ${MID_Y} L ${endX.toFixed(1)} ${MID_Y}`);
      return;
    }

    const span = Math.min(endX * 0.7, 68);
    const knotEnd = Math.max(span + 4, endX - 6);
    const knotStart = Math.max(0, knotEnd - span);
    const seg = span / 4;
    const x0 = knotStart;
    const x1 = x0 + seg;
    const x2 = x0 + seg * 2;
    const x3 = x0 + seg * 3;
    const x4 = knotEnd;
    const c = seg * 0.48;
    path.setAttribute(
      "d",
      [
        `M 0 ${MID_Y}`,
        `L ${x0.toFixed(1)} ${MID_Y}`,
        `C ${(x0 + c).toFixed(1)} ${MID_Y}, ${(x1 - c).toFixed(1)} ${(MID_Y - amp).toFixed(1)}, ${x1.toFixed(1)} ${(MID_Y - amp).toFixed(1)}`,
        `C ${(x1 + c).toFixed(1)} ${(MID_Y - amp).toFixed(1)}, ${(x2 - c).toFixed(1)} ${(MID_Y + amp * 0.9).toFixed(1)}, ${x2.toFixed(1)} ${(MID_Y + amp * 0.9).toFixed(1)}`,
        `C ${(x2 + c).toFixed(1)} ${(MID_Y + amp * 0.9).toFixed(1)}, ${(x3 - c).toFixed(1)} ${(MID_Y - amp * 0.5).toFixed(1)}, ${x3.toFixed(1)} ${(MID_Y - amp * 0.5).toFixed(1)}`,
        `C ${(x3 + c).toFixed(1)} ${(MID_Y - amp * 0.5).toFixed(1)}, ${(x4 - c).toFixed(1)} ${MID_Y}, ${x4.toFixed(1)} ${MID_Y}`,
        `L ${endX.toFixed(1)} ${MID_Y}`,
      ].join(" "),
    );
  };

  const tick = (now: number) => {
    rafId = 0;
    const dt = lastTime ? Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000)) : 1 / 60;
    lastTime = now;

    let progressDone = true;
    let foldDone = true;

    if (mode === "loading") {
      elapsedLoading += dt;
      const target = Math.min(0.86, 0.24 + 0.62 * (1 - Math.exp(-elapsedLoading * 2.2)));
      progressDone = stepDampedSpring(progress, target, 14, 0.92, dt, 0.002);
      const foldTarget = elapsedLoading > 0.3 ? 5.5 : 0;
      foldDone = stepDampedSpring(fold, foldTarget, 16, 0.55, dt, 0.05);
    } else if (mode === "paused" || mode === "failed") {
      foldDone = stepDampedSpring(fold, 7.5, 18, 0.52, dt, 0.05);
    } else if (mode === "completing") {
      progressDone = stepDampedSpring(progress, 1, 22, 0.88, dt, 0.003);
      foldDone = stepDampedSpring(fold, 0, 22, 0.62, dt, 0.05);
    }

    render();

    if (mode === "loading" || !progressDone || !foldDone) {
      rafId = requestAnimationFrame(tick);
    } else {
      lastTime = 0;
      if (mode === "completing") {
        mode = "idle";
        hideTimer = window.setTimeout(() => {
          svg.removeAttribute("data-active");
        }, 180);
      }
    }
  };

  const wake = () => {
    if (!rafId && typeof requestAnimationFrame === "function") {
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  return {
    start: () => {
      clearTimeout(hideTimer);
      if (mode !== "paused") {
        progress.x = 0.08;
        progress.v = 0;
        fold.x = 0;
        fold.v = 0;
        elapsedLoading = 0;
      }
      mode = "loading";
      svg.setAttribute("data-active", "");
      if (prefersReducedMotion()) {
        progress.x = 0.65;
        fold.x = 0;
        render();
        return;
      }
      wake();
    },
    pause: () => {
      if (mode !== "loading") {
        return;
      }
      mode = "paused";
      if (!prefersReducedMotion()) {
        wake();
      }
    },
    complete: () => {
      if (mode === "idle") {
        return;
      }
      clearTimeout(hideTimer);
      mode = "completing";
      if (prefersReducedMotion()) {
        progress.x = 1;
        fold.x = 0;
        render();
        mode = "idle";
        hideTimer = window.setTimeout(() => svg.removeAttribute("data-active"), 140);
        return;
      }
      wake();
    },
    fail: () => {
      if (mode === "idle") {
        return;
      }
      clearTimeout(hideTimer);
      mode = "failed";
      if (prefersReducedMotion()) {
        svg.removeAttribute("data-active");
        mode = "idle";
        return;
      }
      wake();
      hideTimer = window.setTimeout(() => {
        svg.removeAttribute("data-active");
        mode = "idle";
      }, 420);
    },
    destroy: () => {
      clearTimeout(hideTimer);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      svg.removeAttribute("data-active");
    },
  };
}

function renderMarkdown(target: HTMLElement, markdown: string) {
  const lines = markdown.split("\n");
  let frontmatter = lines[0] === "---";
  let fenced = false;
  target.replaceChildren(
    ...lines.map((line, index) => {
      const span = document.createElement("span");
      span.textContent = `${line}\n`;
      if (frontmatter) {
        span.dataset.line = "frontmatter";
        frontmatter = index === 0 || line !== "---";
      } else if (line.startsWith("```")) {
        fenced = !fenced;
      } else if (!fenced && /^#{1,6} /u.test(line)) {
        span.dataset.line = "heading";
      }
      return span;
    }),
  );
}

class AgentView extends HTMLElement {
  private controller: AbortController | null = null;
  private markdown: Promise<string> | null = null;
  private bodyScrollbar: OverlayScrollbarHandle | null = null;

  connectedCallback() {
    const toggle = this.querySelector<HTMLButtonElement>("[data-agent-toggle]");
    const pane = this.querySelector<HTMLElement>("[data-agent-pane]");
    const bodyHost = this.querySelector<HTMLElement>("[data-agent-body-host]");
    const body = this.querySelector<HTMLElement>("[data-agent-body]");
    const meta = this.querySelector<HTMLElement>("[data-agent-meta]");
    const copy = this.querySelector<HTMLButtonElement>("[data-agent-copy]");
    const copyLabel = this.querySelector<HTMLElement>("[data-agent-copy-label]");
    const progressSvg = this.querySelector<SVGSVGElement>("[data-agent-progress]");
    const progressPath = this.querySelector<SVGPathElement>("[data-agent-progress-path]");
    const source = this.dataset.source;
    if (!toggle || !pane || !body || !meta || !copy || !copyLabel || !source) {
      return;
    }

    this.bodyScrollbar?.destroy();
    this.bodyScrollbar = attachOverlayScrollbar(body, { host: bodyHost ?? body.parentElement });

    this.controller = new AbortController();
    const { signal } = this.controller;
    const root = document.documentElement;
    const locale = localeFromLang(root.lang);
    const t = postsMessages[locale].agentView;
    const progressWire = createProgressWire(progressSvg, progressPath);
    let loaded = false;

    const load = () => {
      if (!loaded) {
        progressWire.start();
      }
      const request = (this.markdown ??= fetch(source, { signal }).then((response) => {
        if (!response.ok) {
          throw new Error(`${source} responded with ${response.status}`);
        }
        return response.text();
      }));
      request.then(
        (markdown) => {
          if (signal.aborted) {
            return;
          }
          loaded = true;
          progressWire.complete();
          renderMarkdown(body, markdown);
          this.bodyScrollbar?.sync(false);
          const bytes = new TextEncoder().encode(markdown).byteLength;
          meta.textContent = `text/markdown · ${(bytes / 1024).toFixed(1)} KB · ≈ ${estimateMarkdownTokens(bytes).toLocaleString(locale === "en" ? "en-US" : "zh-CN")} tokens`;
          copy.disabled = false;
        },
        () => {
          if (!signal.aborted) {
            this.markdown = null;
            progressWire.fail();
            body.textContent = t.loadFailed;
          }
        },
      );
    };

    let open = false;
    let closeTimer = 0;
    let closeToken = 0;

    const clearPendingClose = () => {
      closeToken += 1;
      clearTimeout(closeTimer);
      closeTimer = 0;
      delete pane.dataset.closing;
    };

    const setOpen = (next: boolean) => {
      const changed = open !== next;
      open = next;
      toggle.setAttribute("aria-pressed", String(open));
      if (changed) {
        playSound(open ? "agent-open" : "agent-close");
      }
      if (open) {
        clearPendingClose();
        const wasHidden = pane.hidden;
        pane.hidden = false;
        if (wasHidden) {
          void pane.getBoundingClientRect();
        }
        root.dataset.agentView = "";
        this.bodyScrollbar?.sync(false);
        load();
        return;
      }

      delete root.dataset.agentView;
      progressWire.pause();
      if (pane.hidden) {
        clearPendingClose();
        return;
      }

      const reduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        clearPendingClose();
        pane.hidden = true;
        return;
      }

      clearPendingClose();
      const token = closeToken;
      pane.dataset.closing = "";
      const finishClose = () => {
        if (token !== closeToken || open) {
          return;
        }
        delete pane.dataset.closing;
        pane.hidden = true;
      };
      pane.addEventListener(
        "transitionend",
        (event) => {
          if (event.target === pane) {
            clearTimeout(closeTimer);
            closeTimer = 0;
            finishClose();
          }
        },
        { once: true, signal },
      );
      closeTimer = window.setTimeout(finishClose, 200);
    };

    signal.addEventListener(
      "abort",
      () => {
        clearPendingClose();
        progressWire.destroy();
      },
      { once: true },
    );

    toggle.addEventListener("click", () => setOpen(!open), { signal });
    this.querySelector("[data-agent-close]")?.addEventListener(
      "click",
      () => {
        setOpen(false);
        toggle.focus({ preventScroll: true });
      },
      { signal },
    );
    window.addEventListener(AGENT_VIEW_TOGGLE_EVENT, () => setOpen(!open), { signal });
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && open && !event.defaultPrevented) {
          const returnFocus =
            document.activeElement instanceof Node && pane.contains(document.activeElement);
          setOpen(false);
          if (returnFocus) {
            toggle.focus({ preventScroll: true });
          }
        }
      },
      { signal },
    );
    let copyResetTimer = 0;
    const setCopyState = (state: "idle" | "done") => {
      for (const part of copyLabel.querySelectorAll<HTMLElement>("[data-state]")) {
        const active = part.dataset.state === state;
        part.toggleAttribute("data-inactive", !active);
        if (active) {
          part.removeAttribute("aria-hidden");
        } else {
          part.setAttribute("aria-hidden", "true");
        }
      }
    };

    signal.addEventListener("abort", () => clearTimeout(copyResetTimer), { once: true });

    copy.addEventListener(
      "click",
      () => {
        void this.markdown
          ?.then((markdown) => navigator.clipboard.writeText(markdown))
          .then(() => {
            clearTimeout(copyResetTimer);
            playSound("copy-ok");
            setCopyState("done");
            copyResetTimer = window.setTimeout(() => {
              setCopyState("idle");
            }, 1500);
          });
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.controller = null;
    this.bodyScrollbar?.destroy();
    this.bodyScrollbar = null;
    delete document.documentElement.dataset.agentView;
  }
}

if (!customElements.get("agent-view")) {
  customElements.define("agent-view", AgentView);
}
