import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  createCliBackgroundAgentStatus,
  createCliStatusReader,
  readChromeHostPolicyForStatus,
  readNativeHostStatusForStatus,
  type CliStatusCommandRunner
} from "./cli-status-reader";
import type { StatusReaderInput } from "./cli-status-reader-input";
import {
  createAssistantAgentSettingsFingerprint,
  createAssistantAgentSettingsStore
} from "../assistant-agent-settings";
import { readInitialAssistantAgentSettings } from "../assistant-agent";
import { createFirstRunReadinessProgressStore } from "../first-run-readiness-progress";
import { createSkfiyApplicationSupportPath } from "../memory/personal-memory";

describe("CLI status reader", () => {
  it("reports helper-missing status with safe fallback sections", async () => {
    const commands: Array<{ command: string; args: string[]; timeoutMs?: number }> = [];
    const commandRunner: CliStatusCommandRunner = async (command, args, options) => {
      commands.push({ command, args, timeoutMs: options?.timeoutMs });

      return {
        exitCode: 1,
        stdout: "",
        stderr: "tmux session was not found"
      };
    };
    const input = createStatusReaderInput({
      rootDir: "/tmp/skfiy-status-reader-missing-root",
      homeDir: "",
      extensionIds: []
    });

    await expect(createCliStatusReader({ commandRunner })(input)).resolves.toMatchObject({
      app: {
        state: "missing",
        path: input.appPath
      },
      cli: {
        state: "missing",
        path: input.cliShimPath
      },
      helper: {
        state: "missing",
        path: input.helperPath
      },
      backgroundAgent: {
        id: "codex",
        label: "Codex",
        configured: true,
        readiness: "binary-configured"
      },
      permissions: {
        screenRecording: "unknown",
        accessibility: "unknown",
        finderAutomation: "unknown"
      },
      desktopSession: {
        state: "unknown",
        reason: `skfiy helper is missing at ${input.helperPath}.`
      },
      nativeHost: {
        state: "unknown",
        cliShimPath: input.cliShimPath,
        extensionIds: [],
        reason: "Pass --extension-id <id> to include Chrome Native Messaging host status."
      },
      dashboard: {
        state: "not-running"
      },
      moneyRun: {
        state: "blocked",
        source: "tmux-read-only-probe",
        mutatesSession: false,
        probeError: "tmux session was not found"
      }
    });
    expect(commands).toEqual([
      {
        command: "tmux",
        args: ["has-session", "-t", "money-run"],
        timeoutMs: expect.any(Number)
      }
    ]);
  });

  it("discovers a missing Chrome native host without requiring an extension id", async () => {
    const rootDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-status-native-root-"));
    const homeDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-status-native-home-"));
    try {
      const input = createStatusReaderInput({ rootDir, homeDir, extensionIds: [] });
      mkdirSync(path.dirname(input.cliShimPath), { recursive: true });
      writeFileSync(input.cliShimPath, "#!/bin/sh\n");

      await expect(readNativeHostStatusForStatus(input)).resolves.toMatchObject({
        state: "missing",
        cliShimPath: input.cliShimPath,
        extensionIds: [],
        reason: "Chrome Native Messaging host manifest is not installed."
      });
    } finally {
      rmSync(rootDir, { force: true, recursive: true });
      rmSync(homeDir, { force: true, recursive: true });
    }
  });

  it("infers installed extension ids from the native host manifest for status parity", async () => {
    const rootDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-status-native-root-"));
    const homeDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-status-native-home-"));
    const extensionId = "abcdefghijklmnopabcdefghijklmnop";
    try {
      const input = createStatusReaderInput({ rootDir, homeDir, extensionIds: [] });
      const manifestPath = path.join(
        homeDir,
        "Library",
        "Application Support",
        "Google",
        "Chrome",
        "NativeMessagingHosts",
        "com.sskift.skfiy.json"
      );
      mkdirSync(path.dirname(input.cliShimPath), { recursive: true });
      mkdirSync(path.dirname(manifestPath), { recursive: true });
      writeFileSync(input.cliShimPath, "#!/bin/sh\n");
      writeFileSync(manifestPath, JSON.stringify({
        name: "com.sskift.skfiy",
        description: "skfiy desktop Computer Use bridge",
        path: input.cliShimPath,
        type: "stdio",
        allowed_origins: [`chrome-extension://${extensionId}/`]
      }));

      await expect(readNativeHostStatusForStatus(input)).resolves.toMatchObject({
        state: "installed",
        extensionIds: [extensionId],
        installedAllowedOrigins: [`chrome-extension://${extensionId}/`]
      });
    } finally {
      rmSync(rootDir, { force: true, recursive: true });
      rmSync(homeDir, { force: true, recursive: true });
    }
  });

  it("returns an invalid host-policy fallback when policy state cannot be read", async () => {
    const homeDir = "/Users/tester";
    const policyPath = path.join(
      homeDir,
      "Library",
      "Application Support",
      "skfiy",
      "chrome-host-policy.json"
    );

    await expect(readChromeHostPolicyForStatus({
      homeDir
    }, {
      exists: async () => {
        throw new Error("policy read denied");
      },
      mkdir: async () => undefined,
      readFile: async () => "{}",
      writeFile: async () => undefined,
      rm: async () => undefined
    })).resolves.toEqual({
      schemaVersion: 1,
      state: "invalid",
      path: policyPath,
      policy: {
        defaultMode: "ask",
        allowedHosts: [],
        currentTurnAllowedHosts: [],
        blockedHosts: []
      },
      reason: "policy read denied"
    });
  });

  it("uses the same persisted provider and Finder proof that the pet recorded", async () => {
    const homeDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-cli-readiness-"));
    try {
      const rootDir = "/repo";
      const baseDir = createSkfiyApplicationSupportPath(homeDir);
      const now = new Date();
      const settingsStore = createAssistantAgentSettingsStore(
        readInitialAssistantAgentSettings({}, { cwd: rootDir }),
        { baseDir }
      );
      const settings = settingsStore.set({ mode: "hermes" });
      const progressStore = createFirstRunReadinessProgressStore({
        baseDir,
        now: () => now
      });
      progressStore.recordProviderProof({
        providerId: "hermes",
        fingerprint: createAssistantAgentSettingsFingerprint(settings),
        readiness: "chat-ready"
      });
      progressStore.recordFinderProof({
        state: "proven-by-test",
        reason: "skfiy read Finder selection without changing files.",
        nextAction: "Finder workflows are ready for planning and approval."
      });

      expect(createCliBackgroundAgentStatus(rootDir, {}, homeDir)).toMatchObject({
        id: "hermes",
        readiness: "chat-ready",
        evidenceSource: "pet-safe-test"
      });

      const input = createStatusReaderInput({ rootDir, homeDir, extensionIds: [] });
      const status = await createCliStatusReader({
        commandRunner: async () => ({
          exitCode: 1,
          stdout: "",
          stderr: "tmux session was not found"
        })
      })(input);

      expect(status).toMatchObject({
        backgroundAgent: { id: "hermes", readiness: "chat-ready" },
        finder: {
          automation: {
            state: "proven-by-test",
            evidenceSource: "finder-selection-test"
          }
        },
        firstRunProgress: { resumeStepId: null }
      });
    } finally {
      rmSync(homeDir, { force: true, recursive: true });
    }
  });
});

function createStatusReaderInput({
  rootDir,
  homeDir,
  extensionIds
}: {
  rootDir: string;
  homeDir: string;
  extensionIds: string[];
}): StatusReaderInput {
  const appPath = path.join(rootDir, "dist", "skfiy.app");

  return {
    rootDir,
    homeDir,
    appPath,
    helperPath: path.join(appPath, "Contents", "MacOS", "skfiy-helper"),
    cliShimPath: path.join(rootDir, "dist", "skfiy"),
    extensionIds
  };
}
