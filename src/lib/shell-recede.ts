const activeHolders = new Set<symbol>();

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function acquireShellRecede(holder: symbol): void {
  if (prefersReducedMotion()) {
    return;
  }
  const shell = document.querySelector<HTMLElement>("[data-site-shell]");
  if (!shell) {
    return;
  }
  const wasEmpty = activeHolders.size === 0;
  activeHolders.add(holder);
  if (wasEmpty) {
    // Anchor scaling to the current viewport center so tall scrolled pages do not jump vertically.
    const originY = Math.round(window.scrollY + window.innerHeight / 2);
    shell.style.setProperty("--recede-origin-y", `${originY}px`);
    shell.setAttribute("data-shell-recede", "");
  }
}

export function releaseShellRecede(holder: symbol): void {
  if (!activeHolders.delete(holder) || activeHolders.size > 0) {
    return;
  }
  const shell = document.querySelector<HTMLElement>("[data-site-shell]");
  if (!shell) {
    return;
  }
  shell.removeAttribute("data-shell-recede");
}
