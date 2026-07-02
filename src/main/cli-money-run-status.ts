import { formatCommandArg, readErrorMessage, runCommand } from "./cli-process.js";
import {
  createMoneyRunProbeFailure,
  createMoneyRunSnapshot,
  MONEY_RUN_SESSION_NAME
} from "./money-run-snapshot.js";
import {
  createTmuxSupervisionClient,
  type RunTmuxCommand
} from "./tmux-supervision-client.js";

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
  const probeCommands: string[] = [];
  let noSessionProbeError: string | undefined;
  const runTmux: RunTmuxCommand = async (args, options = {}) => {
    probeCommands.push(formatTmuxCommand(args));
    try {
      const result = await runCommand("tmux", args, { timeoutMs: TMUX_PROBE_TIMEOUT_MS });
      if (args[0] === "has-session" && result.exitCode !== 0) {
        noSessionProbeError = readTmuxResultMessage(result);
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
      probeCommands,
      report,
    });
  } catch (error) {
    return createMoneyRunProbeFailure({
      probeCommands,
      reason: readErrorMessage(error)
    });
  }
}

function readTmuxResultMessage(result: { stdout: string; stderr: string }): string | undefined {
  return (result.stderr || result.stdout || "").trim() || undefined;
}

function formatTmuxCommand(args: string[]): string {
  return ["tmux", ...args.map(formatCommandArg)].join(" ");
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
