import { readErrorMessage, runCommand } from "./cli-process.js";
import type {
  TmuxPaneSummary,
  TmuxSupervisionReport
} from "./computer-use/tmux-supervisor.js";
import {
  createTmuxSupervisionClient,
  type RunTmuxCommand
} from "./tmux-supervision-client.js";

const MONEY_RUN_SESSION_NAME = "money-run";
const MONEY_RUN_STATUS_SOURCE = "tmux-read-only-probe";
const TMUX_TAIL_LINES = 120;
const TMUX_PROBE_TIMEOUT_MS = 1_500;

export function createMoneyRunReadiness(status: Record<string, unknown>): Record<string, unknown> {
  const moneyRun = readRecord(status.moneyRun);
  const moneyRunState = readString(moneyRun?.state) ?? "unknown";
  const mutatesSession = moneyRun?.mutatesSession === true;
  const recommendation = readRecord(moneyRun?.recommendation);
  const activePane = readRecord(moneyRun?.activePane);

  if (moneyRunState === "unknown") {
    return {
      state: "unknown",
      ready: false,
      session: MONEY_RUN_SESSION_NAME,
      moneyRunState,
      mutatesSession: false,
      blockers: []
    };
  }

  const blockers: Array<Record<string, unknown>> = [];
  if (moneyRunState === "needs_attention") {
    const paneId = readString(activePane?.id);

    blockers.push({
      code: "money-run-needs-attention",
      message: readString(recommendation?.reason)
        ?? "money-run tmux supervision needs operator inspection.",
      state: moneyRunState,
      action: readString(recommendation?.action) ?? "inspect_output",
      mutatesSession: readBoolean(recommendation?.mutatesSession) ?? mutatesSession,
      ...(paneId ? { paneId } : {})
    });
  } else if (moneyRunState !== "observing") {
    blockers.push({
      code: "money-run-not-observing",
      message: "money-run tmux supervision is not in an observing state.",
      state: moneyRunState
    });
  }
  if (mutatesSession) {
    blockers.push({
      code: "money-run-mutating-probe",
      message: "money-run status must be gathered with read-only tmux probes.",
      mutatesSession
    });
  }

  return {
    state: blockers.length === 0 ? "ready" : "needs-action",
    ready: blockers.length === 0,
    session: readString(moneyRun?.session) ?? MONEY_RUN_SESSION_NAME,
    moneyRunState,
    source: readString(moneyRun?.source) ?? "tmux-read-only-probe",
    mutatesSession,
    ...(readRecord(moneyRun?.summary) ? { summary: readRecord(moneyRun?.summary) } : {}),
    ...(activePane ? { activePane } : {}),
    ...(recommendation ? { recommendation } : {}),
    blockers
  };
}

export function createUnknownMoneyRunStatus(): Record<string, unknown> {
  return {
    state: "unknown",
    session: MONEY_RUN_SESSION_NAME,
    source: "tmux-read-only-probe",
    mutatesSession: false,
    reason: "money-run tmux supervision has not been probed yet."
  };
}

export async function readMoneyRunStatusForStatus(): Promise<Record<string, unknown>> {
  let noSessionProbeError: string | undefined;
  const runTmux: RunTmuxCommand = async (args, options = {}) => {
    try {
      const result = await runCommand("tmux", args, { timeoutMs: TMUX_PROBE_TIMEOUT_MS });
      if (args[0] === "has-session" && result.exitCode !== 0) {
        noSessionProbeError = (result.stderr || result.stdout || "").trim() || undefined;
      }
      return {
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr
      };
    } catch (error) {
      const failure = {
        exitCode: 1,
        stdout: "",
        stderr: readErrorMessage(error)
      };
      if (args[0] === "has-session") {
        noSessionProbeError = failure.stderr;
      }

      if (options.allowFailure) {
        return failure;
      }

      throw error;
    }
  };

  try {
    const report = await createTmuxSupervisionClient({
      tailLines: TMUX_TAIL_LINES,
      runTmux
    }).observeSession(MONEY_RUN_SESSION_NAME);

    return createMoneyRunSnapshot({
      activeTailPreview: { maxLength: 240, trim: true },
      extra: report.signals.some((signal) => signal.type === "no-session")
        ? {
            probeError: noSessionProbeError
              ?? report.signals.find((signal) => signal.type === "no-session")?.message
          }
        : {},
      report,
    });
  } catch (error) {
    return createMoneyRunProbeFailure({
      reason: readErrorMessage(error)
    });
  }
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function createMoneyRunProbeFailure({
  reason,
  sessionName = MONEY_RUN_SESSION_NAME
}: {
  reason: string;
  sessionName?: string;
}): Record<string, unknown> {
  return {
    state: "blocked",
    session: sessionName,
    source: MONEY_RUN_STATUS_SOURCE,
    mutatesSession: false,
    summary: {
      windowCount: 0,
      paneCount: 0,
      activePaneIds: [],
      deadPaneIds: []
    },
    signals: [
      {
        type: "probe-error",
        severity: "blocked",
        message: reason
      }
    ],
    recommendation: {
      action: "inspect_state",
      reason,
      mutatesSession: false
    },
    probeError: reason
  };
}

function createMoneyRunSnapshot({
  activeTailPreview = {},
  extra = {},
  report
}: {
  activeTailPreview?: {
    maxLength?: number;
    trim?: boolean;
  };
  extra?: Record<string, unknown>;
  report: TmuxSupervisionReport;
}): Record<string, unknown> {
  const activePane = report.panes.find((pane) => pane.active);

  return {
    state: report.status,
    session: report.sessionName,
    source: MONEY_RUN_STATUS_SOURCE,
    mutatesSession: false,
    summary: report.summary,
    ...(activePane ? { activePane: createActivePaneSummary(activePane, activeTailPreview) } : {}),
    signals: report.signals,
    recommendation: report.recommendation,
    ...extra
  };
}

function createActivePaneSummary(
  pane: TmuxPaneSummary,
  options: { maxLength?: number; trim?: boolean }
): Record<string, unknown> {
  return {
    id: pane.id,
    windowName: pane.windowName,
    currentCommand: pane.currentCommand,
    title: pane.title,
    recentTailPreview: createTailPreview(pane.recentTail, options)
  };
}

function createTailPreview(
  value: string,
  { maxLength = 240, trim = true }: { maxLength?: number; trim?: boolean }
): string {
  const preview = trim ? value.trim() : value;
  return preview.length <= maxLength ? preview : `${preview.slice(0, maxLength)}...`;
}
