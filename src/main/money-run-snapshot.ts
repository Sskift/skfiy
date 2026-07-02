import type {
  TmuxPaneSummary,
  TmuxSupervisionReport
} from "./computer-use/tmux-supervisor.js";

export const MONEY_RUN_SESSION_NAME = "money-run";
const MONEY_RUN_STATUS_SOURCE = "tmux-read-only-probe";

export function createMoneyRunProbeFailure({
  probeCommands,
  reason,
  sessionName = MONEY_RUN_SESSION_NAME
}: {
  probeCommands: string[];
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
    probeCommands,
    probeError: reason
  };
}

export function createMoneyRunSnapshot({
  activeTailPreview = {},
  extra = {},
  probeCommands,
  report
}: {
  activeTailPreview?: {
    maxLength?: number;
    trim?: boolean;
  };
  extra?: Record<string, unknown>;
  probeCommands: string[];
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
    probeCommands,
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
