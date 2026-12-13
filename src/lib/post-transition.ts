import {
  isDarkroomTransition,
  isSiblingNavigation,
  isTagArchivePath,
  normalizeSitePath,
  parsePostDetailSlug,
} from "./site-navigation";

type TransitionPlan = {
  runId: number;
  kind: "sibling" | "post-shared" | null;
  darkroom: boolean;
};

let installed = false;
let runCounter = 0;
let activePlan: TransitionPlan | null = null;
let inFlightViewTransition: ViewTransition | null = null;

function inViewport(cover: Element): boolean {
  const rect = cover.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

function shareCover(next: Document, slug: string, returning: boolean): boolean {
  const thumb = `[data-post-thumb="${CSS.escape(slug)}"]`;
  const article = "[data-post-cover]";
  const source = document.querySelector(returning ? article : thumb);
  const target = next.querySelector(returning ? thumb : article);
  if (!source || !target || !inViewport(source)) {
    return false;
  }

  source.setAttribute("data-shared-cover", "");
  target.setAttribute("data-shared-cover", "");
  return true;
}

export function cleanupPostTransition(doc: Document = document): void {
  delete doc.documentElement.dataset.navKind;
  delete doc.documentElement.dataset.darkroomTransition;
  doc.querySelector("[data-shared-cover]")?.removeAttribute("data-shared-cover");
}

function applyRootAttributes(doc: Document, kind: TransitionPlan["kind"], darkroom: boolean): void {
  if (kind) {
    doc.documentElement.dataset.navKind = kind;
  } else {
    delete doc.documentElement.dataset.navKind;
  }
  if (darkroom) {
    doc.documentElement.dataset.darkroomTransition = "";
  } else {
    delete doc.documentElement.dataset.darkroomTransition;
  }
}

function isPostsIndexPath(pathname: string): boolean {
  const path = normalizeSitePath(pathname);
  return path === "/posts" || path === "/en/posts";
}

function isTagsIndexPath(pathname: string): boolean {
  const path = normalizeSitePath(pathname);
  return path === "/tags" || path === "/en/tags";
}

function isReturnTarget(pathname: string): boolean {
  const path = normalizeSitePath(pathname);
  return isPostsIndexPath(path) || path === "/" || path === "/en" || isTagArchivePath(path);
}

export function installPostTransitions(): void {
  if (installed) {
    return;
  }
  installed = true;

  document.addEventListener("astro:before-preparation", (event) => {
    const fromPath = normalizeSitePath(event.from.pathname);
    const toPath = normalizeSitePath(event.to.pathname);
    const fromSlug = parsePostDetailSlug(fromPath);
    const toSlug = parsePostDetailSlug(toPath);

    if (fromSlug && isReturnTarget(toPath)) {
      event.direction = "back";
    } else if (
      isTagArchivePath(fromPath) &&
      !isTagsIndexPath(fromPath) &&
      isTagsIndexPath(toPath)
    ) {
      event.direction = "back";
    }

    const darkroom = isDarkroomTransition(fromPath, toPath);
    const sibling = isSiblingNavigation(fromPath, toPath);

    const traverse = event.navigationType === "traverse";
    const openPost =
      toSlug && (traverse || event.sourceElement?.closest("flight-post-archive .fpa-entry"));
    const returnToList =
      fromSlug &&
      (traverse ||
        event.sourceElement?.closest(
          "[data-breadcrumb] a, [data-posts-link], [data-compact-back]",
        ));
    const originalLoader = event.loader;

    event.loader = async () => {
      await originalLoader();
      if (event.signal.aborted || event.defaultPrevented || !event.newDocument) {
        return;
      }

      cleanupPostTransition();
      const runId = ++runCounter;
      const shared =
        !matchMedia("(prefers-reduced-motion: reduce)").matches &&
        ((openPost && shareCover(event.newDocument, toSlug, false)) ||
          (returnToList && shareCover(event.newDocument, fromSlug, true)));
      const kind = shared ? "post-shared" : sibling ? "sibling" : null;
      activePlan = { runId, kind, darkroom };
      applyRootAttributes(document, kind, darkroom);
      applyRootAttributes(event.newDocument, kind, darkroom);

      event.signal.addEventListener(
        "abort",
        () => {
          if (runCounter === runId) {
            activePlan = null;
            cleanupPostTransition();
          }
        },
        { once: true },
      );
    };
  });

  document.addEventListener("astro:before-swap", (event) => {
    const plan = activePlan;
    if (!plan) {
      return;
    }

    applyRootAttributes(event.newDocument, plan.kind, plan.darkroom);

    const viewTransition = event.viewTransition;
    inFlightViewTransition = viewTransition;
    const { runId } = plan;
    void viewTransition.finished
      .catch(() => {})
      .finally(() => {
        if (inFlightViewTransition === viewTransition) {
          inFlightViewTransition = null;
        }
        if (runCounter === runId) {
          activePlan = null;
          cleanupPostTransition();
        }
      });
  });

  document.addEventListener("astro:after-swap", () => {
    const cover = document.querySelector("[data-shared-cover]");
    if (cover && !inViewport(cover)) {
      cover.removeAttribute("data-shared-cover");
    }
  });

  document.addEventListener("astro:page-load", () => {
    if (!inFlightViewTransition) {
      cleanupPostTransition();
    }
  });
}
