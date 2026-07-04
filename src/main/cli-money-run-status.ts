import { readErrorMessage, runCommand } from "./cli-process.js";
import type { TmuxSupervisionReport } from "./computer-use/tmux-supervisor.js";
import {
  createTmuxSupervisionClient,
  type RunTmuxCommand
} from "./tmux-supervision-client.js";
import {
  readBooleanValue as readBoolean,
  readRecord,
  readStringValue as readString
} from "./record-utils.js";

const MONEY_RUN_SESSION_NAME = "money-run";
const TMUX_TAIL_LINES = 120;
const TMUX_PROBE_TIMEOUT_MS = 1_500;

export function createMoneyRunReadiness(status: Record<string, unknown>): Record<string, unknown> {
  const moneyRun = readRecord(status.moneyRun);
  const moneyRunState = readString(moneyRun?.state) ?? "unknown";
  const mutatesSession = moneyRun?.mutatesSession === true;
  const recommendation = readRecord(moneyRun?.recommendation);
  const summary = readRecord(moneyRun?.summary);
  const activePane = readRecord(moneyRun?.activePane);
  const reason = readString(moneyRun?.reason) ?? readString(recommendation?.reason);
  const action = readString(moneyRun?.action) ?? readString(recommendation?.action);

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
    const paneId = readMoneyRunActivePaneId(moneyRun ?? {}, summary, activePane);

    blockers.push({
      code: "money-run-needs-attention",
      message: reason ?? "money-run tmux supervision needs operator inspection.",
      state: moneyRunState,
      action: action ?? "inspect_output",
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
    mutatesSession,
    blockers
  };
}

export function createUnknownMoneyRunStatus(): Record<string, unknown> {
  return {
    state: "unknown",
    session: MONEY_RUN_SESSION_NAME,
    mutatesSession: false,
    reason: "money-run tmux supervision has not been probed yet."
  };
}

export async function readMoneyRunStatusForStatus(): Promise<Record<string, unknown>> {
  const runTmux: RunTmuxCommand = async (args, options = {}) => {
    try {
      const result = await runCommand("tmux", args, { timeoutMs: TMUX_PROBE_TIMEOUT_MS });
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

    return createMoneyRunSnapshot(report);
  } catch (error) {
    return createMoneyRunProbeFailure({
      reason: readErrorMessage(error)
    });
  }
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
    mutatesSession: false,
    action: "inspect_state",
    reason
  };
}

function createMoneyRunSnapshot(report: TmuxSupervisionReport): Record<string, unknown> {
  const shouldReportAction = report.status !== "observing";

  return compactRecord({
    state: report.status,
    session: report.sessionName,
    mutatesSession: false,
    action: shouldReportAction ? report.recommendation.action : undefined,
    reason: shouldReportAction ? report.recommendation.reason : undefined,
    activePaneId: shouldReportAction ? readReportPaneId(report) : undefined
  });
}

function readMoneyRunActivePaneId(
  moneyRun: Record<string, unknown>,
  summary: Record<string, unknown> | undefined,
  activePane: Record<string, unknown> | undefined
): string | undefined {
  return readString(moneyRun.activePaneId)
    ?? readString(activePane?.id)
    ?? (
      Array.isArray(summary?.activePaneIds)
        ? summary.activePaneIds.find((value): value is string => typeof value === "string")
        : undefined
    );
}

function readReportPaneId(report: TmuxSupervisionReport): string | undefined {
  for (const signal of report.signals) {
    if ("paneId" in signal) {
      return signal.paneId;
    }
  }

  return report.summary.activePaneIds[0];
}

function compactRecord<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  const compacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      compacted[key] = value;
    }
  }
  return compacted;
}
