function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

export interface ChromePageControlAccessStep {
  id: string;
  label: string;
  detail: string;
  tone: "success" | "warning" | "danger" | "neutral";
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

function readChromePageControlPermissionOriginHost(origin: unknown): string | undefined {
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

export function readChromePageControlAccessSteps(
  pageControl: Record<string, unknown> | undefined
): ChromePageControlAccessStep[] {
  const state = readString(pageControl?.state) ?? "";
  if (state === "ready") {
    return [];
  }

  const activeTab = readRecord(pageControl?.activeTab);
  const hostPolicy = readRecord(pageControl?.hostPolicy);
  const chromeHostPermission = readRecord(pageControl?.chromeHostPermission);
  const chromeCapturePermission = readRecord(pageControl?.chromeCapturePermission);
  const host = readString(activeTab?.host)
    ?? readString(chromeHostPermission?.host)
    ?? readChromePageControlPermissionOriginHost(chromeHostPermission?.origin);
  const hostOrigins = readStringArray(chromeHostPermission?.origins);
  const captureOrigins = readStringArray(chromeCapturePermission?.origins);
  const chromePopupGrantOrigins = [
    ...(readString(chromeHostPermission?.state) === "missing"
      ? [hostOrigins[0] ?? readString(chromeHostPermission?.origin) ?? "current page origin"]
      : []),
    ...(readString(chromeCapturePermission?.state) === "missing"
      ? [captureOrigins[0] ?? "<all_urls>"]
      : [])
  ].filter((origin, index, origins) => origins.indexOf(origin) === index);
  const steps: ChromePageControlAccessStep[] = [];
  const addStep = (
    id: string,
    label: string,
    detail: string,
    tone: ChromePageControlAccessStep["tone"] = "warning"
  ) => {
    steps.push({ id, label, detail, tone });
  };

  if (host && readString(hostPolicy?.decision) !== "allowed") {
    addStep("allow-current-host", "Allow current host", host);
  }

  if (readString(chromeHostPermission?.state) === "missing") {
    addStep(
      "grant-site-access",
      "Grant Chrome site access",
      hostOrigins[0] ?? readString(chromeHostPermission?.origin) ?? "current page origin"
    );
  }

  if (readString(chromeCapturePermission?.state) === "missing") {
    addStep("grant-visible-tab-capture", "Grant visible-tab capture", captureOrigins[0] ?? "<all_urls>");
  }

  if (chromePopupGrantOrigins.length > 0) {
    addStep(
      "open-skfiy-chrome-popup",
      "Open access page",
      `Click Grant ${chromePopupGrantOrigins.join(" + ")} and observe.`
    );
  }

  if (steps.length > 0) {
    addStep(
      "observe-current-page",
      "Observe current page",
      "The popup observes the page automatically after access is granted.",
      "neutral"
    );
  }

  return steps;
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

export function readChromePageControlOperatorNextAction(
  pageControl: Record<string, unknown> | undefined,
  {
    state = readString(pageControl?.state) ?? "",
    readyAction = "Chrome pageControl is ready for the current page.",
    fallbackAction = "Refresh the skfiy Chrome extension and rerun diagnostics."
  }: {
    state?: string;
    readyAction?: string;
    fallbackAction?: string;
  } = {}
): string | undefined {
  const reportedNextAction = readString(pageControl?.nextAction);

  if (!reportedNextAction) {
    return undefined;
  }
  if (!isChromePageControlMachineNextAction(reportedNextAction)) {
    return reportedNextAction;
  }

  const activeTab = readRecord(pageControl?.activeTab);
  const chromeHostPermission = readRecord(pageControl?.chromeHostPermission);
  const chromeCapturePermission = readRecord(pageControl?.chromeCapturePermission);
  const blockerCodes = readChromePageControlBlockerCodes(pageControl);
  const host = readString(activeTab?.host)
    ?? readString(chromeHostPermission?.host)
    ?? readChromePageControlPermissionOriginHost(chromeHostPermission?.origin);
  const chromeHostOrigins = readStringArray(chromeHostPermission?.origins);
  const chromeCaptureOrigins = readStringArray(chromeCapturePermission?.origins);
  const chromePopupGrantOrigins = [
    ...(reportedNextAction === "grant_chrome_host_permission"
      || readString(chromeHostPermission?.state) === "missing"
      || blockerCodes.includes("chrome_host_permission_missing")
      ? [chromeHostOrigins[0] ?? readString(chromeHostPermission?.origin) ?? "the active page"]
      : []),
    ...(reportedNextAction === "grant_chrome_capture_permission"
      || readString(chromeCapturePermission?.state) === "missing"
      || blockerCodes.includes("chrome_capture_permission_missing")
      ? [chromeCaptureOrigins[0] ?? "<all_urls>"]
      : [])
  ].filter((origin, index, origins) => origins.indexOf(origin) === index);
  const actions: string[] = [];

  if (state === "ready") {
    return readyAction;
  }
  if (
    reportedNextAction === "allow_host"
    || state === "blocked_by_host_policy"
    || blockerCodes.includes("blocked_by_host_policy")
  ) {
    actions.push(host
      ? `Run \`${formatCommandLine(["skfiy", "chrome", "policy", "set", "--host", host, "--action", "allow-current-turn"])}\`.`
      : "Run `skfiy chrome policy set --host <host> --action allow-current-turn` after identifying the current host.");
  }
  if (chromePopupGrantOrigins.length > 0) {
    actions.push(
      `Open Dashboard > Browser and click Open access page, then click Grant ${chromePopupGrantOrigins.join(" + ")} and observe.`
    );
    actions.push(
      `Open the skfiy extension popup and click Grant ${chromePopupGrantOrigins.join(" + ")} and observe.`
    );
  }
  if (actions.length === 0) {
    actions.push(fallbackAction);
  }

  return actions.join(" ");
}

function isChromePageControlMachineNextAction(value: string): boolean {
  return value === "allow_host"
    || value === "grant_chrome_host_permission"
    || value === "grant_chrome_capture_permission"
    || value === "send_page_action";
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function formatCommandLine(commandLine: string[]): string {
  return commandLine.map(formatCommandArg).join(" ");
}

function formatCommandArg(arg: string): string {
  return /^[A-Za-z0-9_./:@%#{}=-]+$/.test(arg)
    ? arg
    : JSON.stringify(arg);
}
