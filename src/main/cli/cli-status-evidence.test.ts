import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCliStatusEvidence, withCliStatusEvidence } from "./cli-status-evidence";
import {
  createRuntimeSnapshotFromReplay,
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarker,
  createRuntimeTurnMarkerStatePath
} from "../runtime-snapshot";

describe("CLI status evidence", () => {
  it("adds binary readiness, runtime snapshot, current turn, dashboard smoke, and page-control evidence", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const context = {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: ["abcdefghijklmnopabcdefghijklmnop"],
        generatedAt: "2026-07-07T00:00:00.000Z"
      };
      const status = {
        app: { state: "installed", path: context.appPath },
        cli: { state: "missing", path: context.cliShimPath },
        helper: { state: "installed", path: context.helperPath },
        extension: { state: "unknown" }
      };
      const evidence = createCliStatusEvidence(status, context);

      expect(evidence).toEqual(expect.objectContaining({
        schemaVersion: 1,
        source: "skfiy-status-local-evidence",
        binaryReadiness: expect.objectContaining({
          state: "needs-action",
          ready: false,
          cli: {
            state: "missing",
            path: context.cliShimPath
          }
        }),
        extensionPageControl: expect.objectContaining({
          capability: "chrome-extension-page-control",
          state: "needs-action"
        }),
        runtimeSnapshot: expect.objectContaining({
          state: "missing",
          freshInstall: true,
          routeOutcome: expect.objectContaining({
            kind: "idle",
            state: "idle",
            routeLabel: "unknown"
          })
        }),
        currentTurn: expect.objectContaining({
          state: "idle",
          source: "runtime-snapshot"
        }),
        dashboardSmoke: expect.objectContaining({
          state: "missing",
          directory: path.join(rootDir, ".skfiy-smoke")
        })
      }));
      expect(withCliStatusEvidence(status, context)).toEqual(expect.objectContaining({
        evidence,
        runtimeSnapshot: evidence.runtimeSnapshot
      }));
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("preserves token-free route outcome semantics from runtime snapshots", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(createRuntimeSnapshotFromReplay({
        replay: {
          transcript: {
            command: "Open Chrome with token=secret-token",
            approvalRequired: true,
            apps: [],
            screenshots: [],
            actions: [
              {
                type: "tool_result",
                turnId: "turn-1",
                toolCallId: "tool-1",
                route: "chrome",
                status: "blocked",
                summary: "Chrome route denied by app policy for token=secret-token at /Users/tester/Profile.",
                evidenceSummary: "No browser mutation executed.",
                artifactCount: 0
              }
            ],
            outcome: "blocked"
          },
          timeline: [
            {
              status: "blocked",
              route: "chrome",
              command: "Open Chrome with token=secret-token",
              message: "Chrome route denied by app policy for token=secret-token.",
              denialKind: "app_policy",
              policyKind: "app-policy",
              turnId: "turn-1",
              toolCallId: "tool-1"
            }
          ]
        },
        observedAt: "2026-07-07T00:00:00.000Z"
      }), null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:00.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        currentTurn: {
          state: "blocked",
          route: "chrome",
          latestToolStatus: "blocked"
        },
        routeOutcome: {
          kind: "app_policy_denied",
          state: "blocked",
          routeLabel: "chrome",
          detail: "Chrome route denied by app policy for redacted=[redacted]",
          denialKind: "app_policy",
          policyKind: "app-policy"
        },
        replay: {
          latestAction: {
            type: "tool_result",
            route: "chrome",
            status: "blocked",
            summary: "Chrome route denied by app policy for redacted=[redacted] at [path]",
            evidenceSummary: "No browser mutation executed.",
            artifactCount: 0
          },
          latestToolCall: {
            type: "tool_result",
            route: "chrome",
            status: "blocked",
            summary: "Chrome route denied by app policy for redacted=[redacted] at [path]"
          }
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("/Users/tester");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("exposes the same bounded canonical Task Control summary in CLI current-turn and replay evidence", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      const taskControl = {
        schemaVersion: 1,
        executionId: "execution-cli-task-control",
        phase: "terminal",
        status: "confirmation_required",
        outcome: "confirmation_required",
        route: "chrome",
        appName: "Chrome",
        target: "Tab /Users/tester/Private token=secret-token",
        risk: "high",
        approvalRequired: true,
        expectedVerification: "Confirm /tmp/private/result token=secret-token",
        sideEffectState: "possible",
        replayAvailable: true,
        recoveryActions: ["retry_observation", "revise_plan", "open_readiness"],
        ignored: "must not cross the CLI boundary"
      };
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify({
        schemaVersion: 1,
        observedAt: "2026-07-12T02:00:00.000Z",
        currentTurn: {
          state: "needs_confirmation",
          source: "runtime-snapshot",
          taskControl
        },
        replay: {
          state: "available",
          source: "runtime-snapshot",
          outcome: "needs_confirmation",
          latestTaskControl: taskControl
        }
      }, null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-12T02:00:00.000Z"
      });

      const expected = {
        schemaVersion: 1,
        executionId: "execution-cli-task-control",
        phase: "terminal",
        status: "confirmation_required",
        outcome: "confirmation_required",
        route: "chrome",
        appName: "Chrome",
        target: "Tab [path] redacted=[redacted]",
        risk: "high",
        approvalRequired: true,
        expectedVerification: "Confirm [path] redacted=[redacted]",
        sideEffectState: "possible",
        replayAvailable: true,
        recoveryActions: ["retry_observation", "revise_plan", "open_readiness"]
      };
      expect(evidence.runtimeSnapshot).toMatchObject({
        currentTurn: { taskControl: expected },
        replay: { latestTaskControl: expected }
      });
      expect(JSON.stringify(evidence)).not.toContain("ignored");
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("/Users/tester");
      expect(JSON.stringify(evidence)).not.toContain("/tmp/private");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("preserves latest tool call route denial metadata from runtime snapshots", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify({
        schemaVersion: 1,
        observedAt: "2026-07-07T00:00:10.000Z",
        currentTurn: {
          state: "blocked",
          source: "runtime-snapshot"
        },
        replay: {
          state: "available",
          source: "runtime-snapshot",
          outcome: "blocked",
          latestToolCall: {
            type: "tool_result",
            route: "finder",
            status: "blocked",
            summary: "Finder blocked by configured app rule token=secret-token at /Users/tester/Desktop.",
            denialKind: "app_policy",
            policyKind: "app-policy",
            artifactCount: 0
          }
        }
      }, null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:10.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        currentTurn: {
          state: "blocked"
        },
        routeOutcome: {
          kind: "app_policy_denied",
          state: "blocked",
          routeLabel: "finder",
          detail: "Finder blocked by configured app rule redacted=[redacted] at [path]",
          denialKind: "app_policy",
          policyKind: "app-policy"
        },
        replay: {
          latestToolCall: {
            type: "tool_result",
            route: "finder",
            status: "blocked",
            summary: "Finder blocked by configured app rule redacted=[redacted] at [path]",
            denialKind: "app_policy",
            policyKind: "app-policy",
            artifactCount: 0
          }
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("/Users/tester");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("infers route outcome state from latest tool call status when replay outcome is absent", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify({
        schemaVersion: 1,
        observedAt: "2026-07-07T00:00:12.000Z",
        currentTurn: {},
        replay: {
          state: "available",
          source: "runtime-snapshot",
          latestToolCall: {
            type: "tool_result",
            route: "chrome",
            status: "failed",
            summary: "Chrome action failed token=secret-token at /Users/tester/Profile.",
            artifactCount: 0
          }
        }
      }, null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:12.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        routeOutcome: {
          kind: "failed",
          state: "failed",
          routeLabel: "chrome",
          detail: "Chrome action failed redacted=[redacted] at [path]"
        },
        replay: {
          state: "available",
          latestToolCall: {
            type: "tool_result",
            route: "chrome",
            status: "failed",
            summary: "Chrome action failed redacted=[redacted] at [path]",
            artifactCount: 0
          }
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("/Users/tester");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("validates explicit runtime snapshot route outcome before exposing CLI evidence", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      const snapshot = {
        ...createRuntimeSnapshotFromReplay({
          replay: null,
          currentTurn: {
            status: "blocked",
            message: "Ghostty denied by app policy with token=secret-token",
            command: "open Ghostty token=secret-token",
            route: "ghostty",
            routeReason: "Ghostty denied by app policy with token=secret-token",
            denialKind: "app_policy",
            policyKind: "app-policy"
          },
          observedAt: "2026-07-07T00:00:15.000Z"
        }),
        routeOutcome: {
          kind: "not-a-route-kind",
          title: "Injected title token=secret-token",
          value: "app_policy_denied token=secret-token",
          detail: "Injected detail token=secret-token",
          tone: "loud",
          source: "runtime-snapshot token=secret-token",
          routeLabel: "ghostty token=secret-token",
          state: "blocked token=secret-token"
        }
      };
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:15.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        routeOutcome: {
          kind: "app_policy_denied",
          title: "Injected title redacted=[redacted]",
          value: "app_policy_denied redacted=[redacted]",
          detail: "Injected detail redacted=[redacted]",
          tone: "danger",
          source: "runtime-snapshot redacted=[redacted]",
          routeLabel: "ghostty redacted=[redacted]",
          state: "blocked redacted=[redacted]",
          denialKind: "app_policy",
          policyKind: "app-policy"
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("not-a-route-kind");
      expect(JSON.stringify(evidence)).not.toContain("loud");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("completes partial explicit runtime route outcomes before exposing CLI evidence", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      const snapshot = {
        ...createRuntimeSnapshotFromReplay({
          replay: null,
          currentTurn: {
            status: "idle",
            message: "No active route."
          },
          observedAt: "2026-07-07T00:00:20.000Z"
        }),
        routeOutcome: {
          kind: "chrome_host_policy_denied",
          detail: "Chrome host policy blocked token=secret-token at /Users/tester/Profile.",
          policyKind: "chrome-host-policy"
        }
      };
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:20.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        routeOutcome: {
          kind: "chrome_host_policy_denied",
          title: "Chrome host policy denied route",
          value: "chrome_host_policy_denied",
          detail: "Chrome host policy blocked redacted=[redacted] at [path]",
          tone: "danger",
          source: "runtime-snapshot",
          routeLabel: "unknown",
          state: "chrome_host_policy_denied",
          policyKind: "chrome-host-policy"
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("/Users/tester");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("preserves Chrome host policy denial as a distinct route outcome from runtime snapshots", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(createRuntimeSnapshotFromReplay({
        replay: null,
        currentTurn: {
          status: "blocked",
          message: "Chrome host policy blocked this approved task: blocked.example",
          command: "open https://blocked.example/?token=secret-token",
          route: "chrome",
          routeReason: "Chrome host policy blocked this approved task: blocked.example",
          policyKind: "chrome-host-policy"
        },
        observedAt: "2026-07-07T00:00:30.000Z"
      }), null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:30.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        currentTurn: {
          state: "blocked",
          route: "chrome"
        },
        routeOutcome: {
          kind: "chrome_host_policy_denied",
          title: "Chrome host policy denied route",
          value: "chrome_host_policy_denied",
          state: "blocked",
          routeLabel: "chrome",
          detail: "Chrome host policy blocked this approved task: blocked.example",
          policyKind: "chrome-host-policy"
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("token=secret-token");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("normalizes pageControl host policy blockers in CLI route outcome evidence", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(createRuntimeSnapshotFromReplay({
        replay: null,
        currentTurn: {
          status: "blocked_by_host_policy",
          message: "Host policy blocked this approved page action.",
          command: "open https://blocked.example/?token=secret-token",
          route: "chrome"
        },
        observedAt: "2026-07-07T00:00:35.000Z"
      }), null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:35.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        currentTurn: {
          state: "blocked_by_host_policy",
          route: "chrome"
        },
        routeOutcome: {
          kind: "chrome_host_policy_denied",
          title: "Chrome host policy denied route",
          value: "chrome_host_policy_denied",
          state: "chrome_host_policy_denied",
          routeLabel: "chrome",
          detail: "Host policy blocked this approved page action."
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("token=secret-token");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("preserves user denial as a distinct route outcome from runtime snapshots", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(createRuntimeSnapshotFromReplay({
        replay: null,
        currentTurn: {
          status: "denied",
          message: "User denied this desktop control request.",
          command: "open https://example.test/?token=secret-token",
          route: "chrome",
          routeReason: "User denied this desktop control request.",
          denialKind: "user"
        },
        observedAt: "2026-07-07T00:00:45.000Z"
      }), null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:00:45.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        currentTurn: {
          state: "denied",
          route: "chrome",
          denialKind: "user"
        },
        routeOutcome: {
          kind: "user_denied",
          title: "User denied route",
          value: "user_denied",
          state: "denied",
          routeLabel: "chrome",
          detail: "User denied this desktop control request.",
          denialKind: "user"
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("token=secret-token");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("preserves Task stopped as a stopped route outcome from runtime snapshots", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const runtimeSnapshotPath = createRuntimeSnapshotStatePath(homeDir);
      mkdirSync(path.dirname(runtimeSnapshotPath), { recursive: true });
      writeFileSync(runtimeSnapshotPath, `${JSON.stringify(createRuntimeSnapshotFromReplay({
        replay: null,
        currentTurn: {
          status: "cancelled",
          message: "Task stopped.",
          command: "stop current task"
        },
        observedAt: "2026-07-07T00:01:00.000Z"
      }), null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:01:00.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "available",
        currentTurn: {
          state: "cancelled",
          source: "runtime-snapshot"
        },
        routeOutcome: {
          kind: "stopped",
          title: "Route stopped",
          value: "stopped",
          state: "cancelled",
          routeLabel: "unknown",
          detail: "Task stopped."
        }
      });
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  it("preserves Task stopped route outcome from recent turn markers when the runtime snapshot is missing", () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-root-"));
    const homeDir = mkdtempSync(path.join(tmpdir(), "skfiy-status-home-"));

    try {
      const markerPath = createRuntimeTurnMarkerStatePath(homeDir);
      mkdirSync(path.dirname(markerPath), { recursive: true });
      writeFileSync(markerPath, `${JSON.stringify(createRuntimeTurnMarker({
        currentTurn: {
          status: "cancelled",
          command: "stop Chrome token=secret-token",
          route: "chrome",
          routeReason: "Task stopped.",
          stopTurnBehavior: {
            source: "hotkey",
            command: "stop Chrome token=secret-token at /Users/tester/Profile",
            beforeStatus: "executing",
            beforeMessage: "Chrome action running with token=secret-token.",
            afterStatus: "cancelled",
            afterMessage: "Task stopped."
          }
        },
        observedAt: "2026-07-07T00:01:30.000Z"
      }), null, 2)}\n`);

      const evidence = createCliStatusEvidence({
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        cli: { state: "installed", path: "/repo/dist/skfiy" },
        helper: { state: "installed", path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper" },
        extension: { state: "unknown" }
      }, {
        rootDir,
        homeDir,
        appPath: "/repo/dist/skfiy.app",
        helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
        cliShimPath: "/repo/dist/skfiy",
        extensionIds: [],
        generatedAt: "2026-07-07T00:01:30.000Z"
      });

      expect(evidence.runtimeSnapshot).toMatchObject({
        state: "missing-after-turn",
        currentTurn: {
          state: "cancelled",
          source: "runtime-turn-marker",
          route: "chrome",
          routeReason: "Task stopped.",
          stopTurnBehavior: {
            source: "hotkey",
            command: "stop Chrome redacted=[redacted] at [path]",
            beforeStatus: "executing",
            beforeMessage: "Chrome action running with redacted=[redacted]",
            afterStatus: "cancelled",
            afterMessage: "Task stopped."
          }
        },
        routeOutcome: {
          kind: "stopped",
          title: "Route stopped",
          value: "stopped",
          state: "cancelled",
          routeLabel: "chrome",
          detail: "Task stopped."
        }
      });
      expect(JSON.stringify(evidence)).not.toContain("secret-token");
      expect(JSON.stringify(evidence)).not.toContain("/Users/tester");
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });
});
