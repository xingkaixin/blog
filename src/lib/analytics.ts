import { observeArticleEngagement } from "./article-engagement";
import { projectIdForUrl } from "./project-hosts";
import { siteConfig } from "./site";

export function installAnalytics() {
  const hostname = new URL(siteConfig.url).hostname;
  if (location.hostname !== hostname || navigator.webdriver) {
    return;
  }

  const pendingEvents: Array<{
    name: string;
    data?: Record<string, string>;
    url: string;
    title: string;
  }> = [];
  function track(eventName: string, data?: Record<string, string>) {
    if (window.umami) {
      void window.umami.track(eventName, data);
    } else if (pendingEvents.length < 20) {
      pendingEvents.push({
        name: eventName,
        data,
        url: `${location.origin}${location.pathname}${location.search}`,
        title: document.title,
      });
    }
  }

  let cleanup: (() => void) | undefined;
  function setupReading() {
    cleanup?.();
    cleanup = undefined;
    const body = document.querySelector<HTMLElement>(".article-prose");
    if (body) {
      cleanup = observeArticleEngagement(body, () => {
        track("article-read");
      });
    }
  }

  function flushPendingEvents() {
    if (!window.umami) {
      return;
    }
    for (const { name, data, url, title } of pendingEvents.splice(0)) {
      void window.umami.track((props) => ({
        ...props,
        url,
        title,
        name,
        ...(data ? { data } : {}),
      }));
    }
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor) {
      return;
    }
    const taggedProject = anchor.dataset.productLink;
    if (taggedProject) {
      track("project-visit", {
        project: taggedProject,
        source: anchor.dataset.productSource ?? "site",
      });
      return;
    }
    if (anchor.closest(".article-prose")) {
      const project = projectIdForUrl(anchor.href);
      if (project) {
        track("project-visit", { project, source: "post" });
      }
    }
  });

  document.addEventListener("astro:page-load", setupReading);
  document.addEventListener("astro:before-swap", () => {
    cleanup?.();
    cleanup = undefined;
  });
  setupReading();

  function loadUmami() {
    const script = document.createElement("script");
    script.src = "https://umami.xingkaixin.me/script.js";
    script.defer = true;
    script.dataset.websiteId = "da85e002-bf3e-4fcd-bbd9-9000cfb31fa4";
    script.dataset.domains = hostname;
    script.dataset.excludeHash = "true";
    script.dataset.performance = "true";
    script.addEventListener("load", flushPendingEvents, { once: true });
    document.head.append(script);
  }

  const scheduleUmami = () => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(loadUmami, { timeout: 2000 });
    } else {
      globalThis.setTimeout(loadUmami, 200);
    }
  };

  if (document.readyState === "complete") {
    scheduleUmami();
  } else {
    window.addEventListener("load", scheduleUmami, { once: true });
  }
}
