import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadCodexPluginSmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-codex-plugin-plan.mjs")).href);
}

describe("Codex plugin product smoke script", () => {
  it("classifies installed-command MCP status without binding to install artifact internals", async () => {
    const { classifyCodexPluginSmokeEvidence } = await loadCodexPluginSmokePlan();
    const passedEvidence = createPassedEvidence();

    expect(classifyCodexPluginSmokeEvidence(passedEvidence)).toBe("passed");
    expect(classifyCodexPluginSmokeEvidence({
      ...passedEvidence,
      extensionIds: ["abcdefghijklmnopabcdefghijklmnop"],
      status: createBridgeStatus(),
      cacheInstall: {
        ...passedEvidence.cacheInstall,
        status: createBridgeStatus()
      }
    })).toBe("passed");

    for (const [name, evidence] of [
      ["cache install skipped", {
        ...passedEvidence,
        cacheInstall: { result: "skipped" }
      }],
      ["repo checkout used", {
        ...passedEvidence,
        repoCheckoutUsedForMcp: true
      }],
      ["wrong command", {
        ...passedEvidence,
        configuredCommand: "node"
      }],
      ["missing tool", {
        ...passedEvidence,
        tools: ["skfiy.status"]
      }],
      ["missing bridge pageControl", {
        ...passedEvidence,
        extensionIds: ["abcdefghijklmnopabcdefghijklmnop"],
        status: {
          ...createBridgeStatus(),
          extension: { state: "native-host-missing" }
        }
      }]
    ] as const) {
      expect(classifyCodexPluginSmokeEvidence(evidence), name).toBe("failed");
    }
  });
});

function createPassedEvidence() {
  return {
    mcpServerName: "skfiy",
    repoCheckoutUsedForMcp: false,
    configuredCommand: "skfiy",
    configuredArgs: ["mcp", "serve", "--stdio"],
    configuredCommandUsed: true,
    commandLookupPathPrepend: "/repo/dist",
    resolvedCommandPath: "/repo/dist/skfiy",
    packagedCliPath: "/repo/dist/skfiy",
    command: ["skfiy", "mcp", "serve", "--stdio"],
    stdoutJsonRpcOnly: true,
    mcpExit: { code: 0, signal: null },
    requests: [
      { method: "initialize" },
      { method: "tools/list" },
      { method: "tools/call", tool: "skfiy.status" }
    ],
    initialize: {
      instructions: [
        "Use skfiy MCP tools for read-only status and diagnostics.",
        "Do not run desktop control without explicit user approval.",
        "This plugin is an adapter to the standalone skfiy app.",
        "Keep app policy and replay evidence inside skfiy."
      ].join(" ")
    },
    tools: ["skfiy.status", "skfiy.doctor"],
    status: createStatus(),
    cacheInstall: {
      result: "passed",
      repoCheckoutUsedForMcp: false,
      configuredCommand: "skfiy",
      configuredArgs: ["mcp", "serve", "--stdio"],
      configuredCommandUsed: true,
      commandLookupPathPrepend: "/repo/dist",
      resolvedCommandPath: "/repo/dist/skfiy",
      command: ["skfiy", "mcp", "serve", "--stdio"],
      stdoutJsonRpcOnly: true,
      mcpExit: { code: 0, signal: null },
      requests: [
        { method: "initialize" },
        { method: "tools/list" },
        { method: "tools/call", tool: "skfiy.status" }
      ],
      initialize: {
        instructions: "Use skfiy MCP tools for read-only status and diagnostics. Do not run desktop control without explicit user approval. This plugin is an adapter to the standalone skfiy app. Keep app policy and replay evidence inside skfiy."
      },
      tools: ["skfiy.status", "skfiy.doctor"],
      status: createStatus(),
      marketplaceAdd: { exitCode: 0 },
      pluginList: { exitCode: 0, availableSkfiyPluginId: "skfiy@skfiy-local" },
      pluginAdd: { exitCode: 0 },
      cleanup: { codexHomeRemoved: true }
    }
  };
}

function createStatus() {
  return {
    schemaVersion: 1,
    command: "status",
    app: { state: "unknown" },
    helper: { state: "unknown" },
    permissions: {
      screenRecording: "unknown",
      accessibility: "unknown"
    },
    nativeHost: {
      cliShimPath: "/repo/dist/skfiy"
    }
  };
}

function createBridgeStatus() {
  return {
    ...createStatus(),
    nativeHost: {
      state: "missing",
      hostName: "com.sskift.skfiy",
      manifestPath: "/repo/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
      cliShimPath: "/repo/dist/skfiy",
      allowedOrigins: [],
      reason: "Chrome Native Messaging host manifest is not installed."
    },
    extension: {
      state: "native-host-missing",
      bridge: "native-messaging",
      liveConnection: "unknown",
      nativeHostState: "missing",
      pageControl: {
        schemaVersion: 1,
        state: "not-probed",
        reason: "Chrome extension page-control readiness has not been reported yet.",
        capabilities: {},
        source: "status-extension-adapter"
      }
    }
  };
}
