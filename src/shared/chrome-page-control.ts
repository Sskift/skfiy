function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

export function readChromePageControlBlockerCodes(
  pageControl: Record<string, unknown> | undefined
): string[] {
  return Array.isArray(pageControl?.blockers)
    ? pageControl.blockers
      .map((blocker) => readRecord(blocker)?.code)
      .filter((code): code is string => typeof code === "string" && code.length > 0)
    : [];
}

export function readChromePageControlPermissionOriginHost(origin: unknown): string | undefined {
  const value = readString(origin);
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value).host || undefined;
  } catch {
    return undefined;
  }
}

export function isChromePageControlPolicyBlocked(
  pageControl: Record<string, unknown> | undefined
): boolean {
  const state = typeof pageControl?.state === "string" ? pageControl.state : "";
  const blockerCodes = readChromePageControlBlockerCodes(pageControl);

  return state === "blocked_by_host_policy"
    || state === "blocked_by_chrome_host_permission"
    || blockerCodes.includes("blocked_by_host_policy")
    || blockerCodes.includes("blocked_by_chrome_host_permission");
}

export function isChromePageControlUnsupportedPage(
  pageControl: Record<string, unknown> | undefined
): boolean {
  const activeTab = readRecord(pageControl?.activeTab);
  const chromeHostPermission = readRecord(pageControl?.chromeHostPermission);
  const blockerCodes = readChromePageControlBlockerCodes(pageControl);
  const scheme = (readString(activeTab?.scheme) ?? "").trim().toLowerCase().replace(/:$/, "");
  const host = readString(activeTab?.host) ?? "";

  return scheme === "chrome"
    || scheme === "chrome-extension"
    || scheme === "file"
    || (scheme !== "" && scheme !== "http" && scheme !== "https")
    || host === "extensions"
    || host.startsWith("chrome://")
    || host.startsWith("chrome-extension://")
    || blockerCodes.includes("internal_chrome_page")
    || blockerCodes.includes("chrome_extension_page")
    || blockerCodes.includes("unsupported_scheme")
    || (
      readString(chromeHostPermission?.state) === "not_applicable"
      && readString(chromeHostPermission?.reason) === "non_http_page"
    );
}
