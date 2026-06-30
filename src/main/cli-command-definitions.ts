export const SMOKE_TARGETS = [
  "ui",
  "desktop-session",
  "ghostty",
  "chrome",
  "dashboard",
  "codex-plugin",
  "finder",
  "money-run"
] as const;

export const PERMISSION_SETTINGS_TARGETS = [
  "screen-recording",
  "accessibility",
  "automation-finder"
] as const;

export type SmokeTarget = typeof SMOKE_TARGETS[number];
export type PermissionSettingsTarget = typeof PERMISSION_SETTINGS_TARGETS[number];
export type ChromeSubcommand =
  | "status"
  | "extension-info"
  | "tabs"
  | "observe"
  | "screenshot"
  | "click"
  | "fill"
  | "submit"
  | "scroll"
  | "reload-extension"
  | "install-host"
  | "uninstall-host";
export type ChromePolicySubcommand = "show" | "set" | "reset";
export type SkinSubcommand = "import";
export type McpTransport = "stdio";

export const SMOKE_SCRIPT_FILES: Record<SmokeTarget, string> = {
  ui: "scripts/smoke-ui-product.mjs",
  "desktop-session": "scripts/smoke-desktop-session.mjs",
  ghostty: "scripts/smoke-ghostty-product.mjs",
  chrome: "scripts/smoke-chrome-product.mjs",
  dashboard: "scripts/smoke-dashboard-product.mjs",
  "codex-plugin": "scripts/smoke-codex-plugin-product.mjs",
  finder: "scripts/smoke-finder-product.mjs",
  "money-run": "scripts/smoke-money-run-supervision.mjs"
};

export const CHROME_EXTENSION_PAGE_SAFETY_CAPABILITY = "chrome-extension-page-safety";
export const CHROME_EXTENSION_PAGE_CONTROL_CAPABILITY = "chrome-extension-page-control";
export const CHROME_PAGE_OBSERVE_MESSAGE_TYPE = "skfiy.page.observe";

export const PERMISSION_SETTINGS_TARGET_DETAILS: Record<PermissionSettingsTarget, {
  label: string;
  anchor: string;
  guidance: string;
}> = {
  "screen-recording": {
    label: "Screen Recording",
    anchor: "Privacy_ScreenCapture",
    guidance: "Grant skfiy Screen Recording access."
  },
  accessibility: {
    label: "Accessibility",
    anchor: "Privacy_Accessibility",
    guidance: "Grant skfiy Accessibility access."
  },
  "automation-finder": {
    label: "Automation",
    anchor: "Privacy_Automation",
    guidance: "Grant skfiy permission to control Finder in Automation."
  }
};

export interface CliCommandDefinition {
  path: string;
  summary: string;
  jsonOutput: boolean;
  plannedMutation: boolean;
  executesSystemMutation: boolean;
  outputShape: string;
  capabilities?: string[];
}

export interface CliCommandSurface {
  schemaVersion: 1;
  commands: CliCommandDefinition[];
}

type CommandOptions = Partial<Pick<
  CliCommandDefinition,
  "plannedMutation" | "executesSystemMutation" | "capabilities"
>>;

function command(
  path: string,
  summary: string,
  outputShape: string,
  options: CommandOptions = {}
): CliCommandDefinition {
  return {
    path,
    summary,
    jsonOutput: true,
    plannedMutation: options.plannedMutation ?? false,
    executesSystemMutation: options.executesSystemMutation ?? false,
    outputShape,
    ...(options.capabilities ? { capabilities: options.capabilities } : {})
  };
}

const mutation = {
  plannedMutation: true,
  executesSystemMutation: true
} satisfies CommandOptions;
const pageControl = {
  ...mutation,
  capabilities: [CHROME_EXTENSION_PAGE_CONTROL_CAPABILITY]
} satisfies CommandOptions;
const pageSafetyAndControl = {
  capabilities: [CHROME_EXTENSION_PAGE_SAFETY_CAPABILITY, CHROME_EXTENSION_PAGE_CONTROL_CAPABILITY]
} satisfies CommandOptions;

const COMMANDS: CliCommandDefinition[] = [
  command("commands", "List the packaged skfiy CLI command surface.", "command-surface"),
  command("help", "Alias for commands; prints the CLI command surface.", "command-surface"),
  command("status", "Report app, helper, permissions, desktop-session, extension, and dashboard state.", "status", pageSafetyAndControl),
  command("doctor", "Return actionable permission and packaging diagnostics.", "doctor", pageSafetyAndControl),
  command("dashboard", "Describe the local loopback dashboard command surface.", "dashboard"),
  command("permissions open <screen-recording|accessibility|automation-finder>", "Open the matching macOS Privacy & Security permission settings panel.", "permission-settings-open", mutation),
  command("chrome status", "Report Chrome extension and native host status.", "chrome-status", pageSafetyAndControl),
  command("chrome extension-info", "Print local unpacked Chrome extension setup info and follow-up commands.", "chrome-extension-info", { capabilities: [CHROME_EXTENSION_PAGE_CONTROL_CAPABILITY] }),
  command("chrome tabs", "List Chrome tabs visible to the skfiy extension with page-control eligibility blockers.", "chrome-tabs", pageControl),
  command("chrome observe", "Observe the requested Chrome tab through the installed skfiy extension page-control bridge.", "chrome-page-observe", pageControl),
  command("chrome screenshot", "Capture the requested Chrome tab through the installed skfiy extension page-control bridge.", "chrome-page-screenshot", pageControl),
  command("chrome click", "Click a CSS selector in the requested Chrome tab through the installed skfiy extension page-control bridge.", "chrome-page-action", pageControl),
  command("chrome fill", "Fill a CSS selector in the requested Chrome tab through the installed skfiy extension page-control bridge.", "chrome-page-action", pageControl),
  command("chrome submit", "Submit a CSS selector in the requested Chrome tab through the installed skfiy extension page-control bridge.", "chrome-page-action", pageControl),
  command("chrome scroll", "Scroll the requested Chrome tab through the installed skfiy extension page-control bridge.", "chrome-page-action", pageControl),
  command("chrome reload-extension", "Open chrome://extensions and click the unpacked extension reload control through desktop Computer Use.", "chrome-extension-reload", pageControl),
  command("chrome policy show", "Show the user-level Chrome host policy state.", "chrome-host-policy"),
  command("chrome policy set", "Set a Chrome host policy entry for one host.", "chrome-host-policy", mutation),
  command("chrome policy reset", "Reset the user-level Chrome host policy state to ask by default.", "chrome-host-policy", mutation),
  command("chrome install-host", "Install the Chrome Native Messaging host for the current skfiy CLI.", "chrome-host-plan", mutation),
  command("chrome uninstall-host", "Uninstall the Chrome Native Messaging host manifest.", "chrome-host-plan", mutation),
  command("skin import", "Import local licensed pet art into the user skin directory.", "pet-skin-import", mutation),
  command("mcp serve", "Serve skfiy status and Computer Use tools over MCP stdio for Codex plugins.", "mcp-server"),
  ...SMOKE_TARGETS.map((target) =>
    command(`smoke ${target}`, `Run the ${target} smoke target and output artifact.`, "smoke", mutation)
  )
];

export function createCliCommandSurface(): CliCommandSurface {
  return {
    schemaVersion: 1,
    commands: COMMANDS.map((command) => ({ ...command }))
  };
}
