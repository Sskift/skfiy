import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isChromePageControlSubcommand,
  normalizeChromePolicyHostForCli,
  normalizeCliCommand
} from "./cli-command-normalization";

describe("CLI command normalization", () => {
  it("keeps default smoke runs output-free unless an output path is explicit", () => {
    const result = normalizeCliCommand(["smoke", "dashboard", "--json"], {
      rootDir: "/repo"
    });

    expect(result).toEqual({
      ok: true,
      invocation: {
        kind: "smoke",
        path: "smoke dashboard",
        target: "dashboard",
        json: true,
        outputPath: "",
        options: {
          requirePassed: false,
          scriptPath: path.join("/repo", "scripts", "smoke-dashboard-product.mjs"),
          scriptArgs: []
        }
      }
    });
  });

  it("normalizes status paths and repeated extension ids", () => {
    const result = normalizeCliCommand([
      "status",
      "--extension-id",
      "one",
      "--extension-id",
      "two",
      "--cli",
      "dist/skfiy",
      "--dashboard-url",
      "http://127.0.0.1:3000"
    ], { rootDir: "/repo" });

    expect(result).toEqual({
      ok: true,
      invocation: {
        kind: "status",
        path: "status",
        json: false,
        options: {
          extensionIds: ["one", "two"],
          cliShimPath: path.join("/repo", "dist", "skfiy"),
          dashboardUrl: "http://127.0.0.1:3000"
        }
      }
    });
  });

  it("preserves Chrome page action validation errors", () => {
    expect(normalizeCliCommand(["chrome", "fill", "--text", "hello"])).toEqual({
      ok: false,
      error: {
        code: "missing-chrome-action-selector",
        message: "Chrome fill requires --selector <css>."
      }
    });
    expect(isChromePageControlSubcommand("observe")).toBe(true);
    expect(isChromePageControlSubcommand("status")).toBe(false);
  });

  it("requires an explicit confirmation flag for Chrome submit", () => {
    expect(normalizeCliCommand([
      "chrome",
      "submit",
      "--selector",
      "form"
    ])).toEqual({
      ok: false,
      error: {
        code: "missing-chrome-submit-confirmation",
        message: "Chrome submit requires --confirmed."
      }
    });

    expect(normalizeCliCommand([
      "chrome",
      "submit",
      "--selector",
      "form",
      "--confirmed"
    ])).toMatchObject({
      ok: true,
      invocation: {
        subcommand: "submit",
        options: { selector: "form", confirmed: true }
      }
    });
  });

  it("normalizes Chrome policy hosts for dispatch", () => {
    expect(normalizeChromePolicyHostForCli("https://Example.com/path")).toBe("example.com");
    expect(normalizeChromePolicyHostForCli("   ")).toBeUndefined();
  });

  it("normalizes bounded automation lifecycle commands", () => {
    expect(normalizeCliCommand(["automation", "list", "--json"])).toEqual({
      ok: true,
      invocation: {
        kind: "automation",
        path: "automation list",
        subcommand: "list",
        json: true,
        options: {}
      }
    });
    expect(normalizeCliCommand([
      "automation",
      "upsert-tmux",
      "--session",
      "money-run-goal",
      "--label",
      "money-run goal",
      "--interval-ms",
      "600000",
      "--timeout-ms",
      "12000",
      "--max-attempts",
      "2",
      "--retry-backoff-ms",
      "4000",
      "--on-app-resume",
      "--disabled",
      "--json"
    ])).toEqual({
      ok: true,
      invocation: {
        kind: "automation",
        path: "automation upsert-tmux",
        subcommand: "upsert-tmux",
        json: true,
        options: {
          sessionName: "money-run-goal",
          label: "money-run goal",
          intervalMs: 600_000,
          timeoutMs: 12_000,
          maxAttempts: 2,
          retryBackoffMs: 4_000,
          localStateTrigger: "app-resume",
          enabled: false
        }
      }
    });
    for (const subcommand of ["run-now", "stop", "duplicate", "pause", "resume", "delete"] as const) {
      expect(normalizeCliCommand([
        "automation",
        subcommand,
        "tmux-session:money-run-goal",
        "--json"
      ])).toMatchObject({
        ok: true,
        invocation: {
          kind: "automation",
          path: `automation ${subcommand}`,
          subcommand,
          options: { monitorId: "tmux-session:money-run-goal" }
        }
      });
    }
    expect(normalizeCliCommand([
      "automation",
      "upsert-tmux",
      "--monitor-id",
      "tmux-session:money-run-goal:copy",
      "--session",
      "money-run-goal",
      "--disabled"
    ])).toMatchObject({
      ok: true,
      invocation: {
        options: {
          monitorId: "tmux-session:money-run-goal:copy",
          sessionName: "money-run-goal",
          enabled: false
        }
      }
    });
  });

  it("rejects unbounded or incomplete automation definitions", () => {
    expect(normalizeCliCommand(["automation", "upsert-tmux"])).toMatchObject({
      ok: false,
      error: { code: "missing-automation-session" }
    });
    expect(normalizeCliCommand([
      "automation",
      "upsert-tmux",
      "--session",
      "money-run-goal",
      "--timeout-ms",
      "999999"
    ])).toMatchObject({
      ok: false,
      error: { code: "invalid-automation-timeout" }
    });
    expect(normalizeCliCommand([
      "automation",
      "upsert-tmux",
      "--session",
      "money-run-goal",
      "--max-attempts",
      "4"
    ])).toMatchObject({
      ok: false,
      error: { code: "invalid-automation-max-attempts" }
    });
    expect(normalizeCliCommand([
      "automation",
      "upsert-tmux",
      "--session",
      "money-run-goal",
      "--retry-backoff-ms",
      "999"
    ])).toMatchObject({
      ok: false,
      error: { code: "invalid-automation-retry-backoff" }
    });
    expect(normalizeCliCommand(["automation", "pause", "other-monitor"])).toMatchObject({
      ok: false,
      error: { code: "invalid-automation-monitor-id" }
    });
  });
});
