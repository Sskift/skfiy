export const STALE_SMOKE_EVIDENCE_SECONDS = 86_400;
export const RECENT_RUNTIME_TURN_MARKER_SECONDS = 300;
export const REQUIRED_DOGFOOD_WORKFLOWS = [
  "coding-terminal",
  "screenshot-inspection",
  "finder-file",
  "browser-fallback"
] as const;
export const SUPPORTED_SMOKE_TARGET_ORDER = [
  "automation-monitor",
  "chrome",
  "cli",
  "codex-plugin",
  "dashboard",
  "desktop-session",
  "finder",
  "ghostty",
  "money-run",
  "provider-readiness",
  "ui"
] as const;
export const SUPPORTED_SMOKE_TARGETS = new Set<string>(SUPPORTED_SMOKE_TARGET_ORDER);
export const ACCEPTED_DOGFOOD_LABEL = "dogfood:accepted";
export const DOGFOOD_WORKFLOW_LABEL_PREFIX = "workflow:";
export const MONEY_RUN_SESSION_NAME = "money-run";
export const TMUX_TAIL_LINES = 120;
export const TMUX_WINDOW_FORMAT = "#{window_id}\t#{window_index}\t#{window_name}\t#{window_active}\t#{window_panes}";
export const TMUX_PANE_FORMAT = "#{session_name}\t#{window_id}\t#{window_index}\t#{window_name}\t#{pane_id}\t#{pane_index}\t#{pane_active}\t#{pane_dead}\t#{pane_current_command}\t#{pane_title}";
export const SYNTHETIC_TESTER_ID_PREFIXES = [
  "local-",
  "prepare-",
  "preflight-",
  "synthetic-"
];
export const RUNTIME_SNAPSHOT_MISSING_REASON = "Runtime snapshot has not been recorded yet.";
export const RUNTIME_SNAPSHOT_MISSING_EMPTY_REASON_CODE = "runtime-snapshot-missing";
export const RUNTIME_SNAPSHOT_MISSING_AFTER_TURN_REASON =
  "Runtime snapshot is missing after a recent app turn was observed.";
export const RUNTIME_SNAPSHOT_MISSING_AFTER_STALE_TURN_REASON =
  "Runtime snapshot is missing after an older app turn marker was observed.";
export const RUNTIME_SNAPSHOT_STALE_AFTER_TURN_REASON =
  "Runtime snapshot is older than a recent app turn marker.";
export const RUNTIME_SNAPSHOT_STALE_BY_AGE_REASON =
  "Runtime snapshot is older than the live evidence freshness window.";
export const RUNTIME_SNAPSHOT_STALE_EMPTY_REASON_CODE = "runtime-snapshot-stale-after-turn";
