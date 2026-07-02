import { describe, expect, it } from "vitest";
import { createChromeHostPolicyStatePath } from "./chrome-host-policy";
import {
  createChromeNativeHostManifest,
  createChromeExtensionConnectionStatePath
} from "./chrome-native-host";
import {
  createChromeReadinessConnectionPath,
  createChromeReadinessDiagnostics
} from "./chrome-readiness";
import { createMemoryChromeIo } from "../test/chrome-memory-io";

describe("Chrome extension readiness diagnostics", () => {
  const homeDir = "/Users/tester";
  const cliShimPath = "/repo/dist/skfiy";
  const cliShim = "#!/usr/bin/env node\n";
  const extensionIds = ["abcdefghijklmnopabcdefghijklmnop"];
  const extensionOrigin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/";
  const manifestPath = "/Users/tester/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json";
  const hostPolicyPath = createChromeHostPolicyStatePath(homeDir);
  const connectionPath = createChromeExtensionConnectionStatePath(homeDir);

  function createManifest() {
    return createChromeNativeHostManifest({
      cliShimPath,
      extensionIds
    });
  }

  function createIoWithInstalledHost(files: Record<string, string> = {}) {
    return createMemoryChromeIo({
      [cliShimPath]: cliShim,
      [manifestPath]: JSON.stringify(createManifest()),
      ...files
    });
  }

  it("summarizes installed native host, host policy, approval policy, and live connection state", async () => {
    const io = createIoWithInstalledHost({
      [hostPolicyPath]: JSON.stringify({
        schemaVersion: 1,
        policy: {
          defaultMode: "ask",
          allowedHosts: ["always.example"],
          currentTurnGrants: [{
            host: "turn.example",
            turnId: "turn-123",
            expiresAt: "2026-06-20T00:05:00.000Z"
          }],
          blockedHosts: []
        }
      }),
      [connectionPath]: JSON.stringify({
        schemaVersion: 1,
        hostName: "com.sskift.skfiy",
        observedAt: "2026-06-20T00:00:00.000Z",
        launchOrigin: extensionOrigin,
        messageType: "skfiy.page.observe",
        requestId: "request-1"
      })
    });

    await expect(createChromeReadinessDiagnostics({
      homeDir,
      cliShimPath,
      extensionIds,
      approvalProbeCommand: "打开 Chrome 测试页面 https://Example.com/path 并提取正文",
      generatedAt: "2026-06-20T00:02:00.000Z",
      io
    })).resolves.toMatchObject({
      state: "ready",
      nativeHost: {
        state: "installed",
        manifestPath,
        allowedOrigins: [extensionOrigin]
      },
      extensionManifest: {
        state: "planned",
        nativeMessaging: true
      },
      hostPolicy: {
        state: "configured",
        entryCount: 2
      },
      approvalPolicy: {
        state: "ready",
        host: "example.com",
        defaultAction: "allow_current_turn_after_user_approval",
        failClosed: true
      },
      liveConnection: {
        state: "connected",
        liveConnection: "connected",
        ageSeconds: 120,
        launchOrigin: extensionOrigin
      }
    });
  });

  it("reports needs_setup when the packaged native host manifest is missing", async () => {
    const io = createMemoryChromeIo({
      [cliShimPath]: cliShim
    });

    await expect(createChromeReadinessDiagnostics({
      homeDir,
      cliShimPath,
      extensionIds,
      generatedAt: "2026-06-20T00:00:00.000Z",
      io
    })).resolves.toMatchObject({
      state: "needs_setup",
      nativeHost: {
        state: "missing"
      },
      hostPolicy: {
        state: "default",
        defaultMode: "ask",
        entryCount: 0
      },
      approvalPolicy: {
        state: "no_probe"
      },
      liveConnection: {
        state: "unknown",
        liveConnection: "unknown",
        path: connectionPath
      }
    });
  });

  it("fails closed when stored host policy JSON is invalid", async () => {
    const io = createIoWithInstalledHost({
      [hostPolicyPath]: "{"
    });

    await expect(createChromeReadinessDiagnostics({
      homeDir,
      cliShimPath,
      extensionIds,
      generatedAt: "2026-06-20T00:00:00.000Z",
      io
    })).resolves.toMatchObject({
      state: "blocked",
      nativeHost: {
        state: "installed"
      },
      hostPolicy: {
        state: "invalid",
        reason: "Chrome host policy file is not valid JSON."
      }
    });
  });

  it("exposes the same heartbeat path used by native-host connection state", () => {
    expect(createChromeReadinessConnectionPath(homeDir)).toBe(connectionPath);
  });
});
