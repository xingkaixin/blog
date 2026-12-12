const ownedProjectHostToId = new Map<string, string>([
  ["lime.xingkaixin.me", "lime"],
  ["snipjoy.xingkaixin.me", "snipjoy"],
  ["simmerdial.xingkaixin.me", "simmerdial"],
  ["tipnook.xingkaixin.me", "tipnook"],
  ["spanlet.xingkaixin.me", "spanlet"],
  ["yomitomo.app", "yomitomo"],
  ["voicen.xingkaixin.me", "voicen"],
  ["codesesh.xingkaixin.me", "codesesh"],
  ["skills.xingkaixin.me", "skills"],
  ["unquote.xingkaixin.me", "unquote"],
  ["agent-dump.xingkaixin.me", "agent-dump"],
  ["ddl.xingkaixin.me", "ddlbuilder"],
  ["shipit.xingkaixin.me", "shipit"],
]);

export function projectIdForUrl(href: string): string | undefined {
  try {
    const { hostname } = new URL(href);
    return ownedProjectHostToId.get(hostname);
  } catch {
    return undefined;
  }
}

export function isOwnedProductUrl(href: string): boolean {
  try {
    const { hostname } = new URL(href);
    return hostname.endsWith(".xingkaixin.me") || ownedProjectHostToId.has(hostname);
  } catch {
    return false;
  }
}
