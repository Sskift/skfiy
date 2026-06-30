export const RECENT_RUNTIME_TURN_MARKER_SECONDS = 300;
export const MONEY_RUN_SESSION_NAME = "money-run";
export const TMUX_TAIL_LINES = 120;
export const TMUX_WINDOW_FORMAT = "#{window_id}\t#{window_index}\t#{window_name}\t#{window_active}\t#{window_panes}";
export const TMUX_PANE_FORMAT = "#{session_name}\t#{window_id}\t#{window_index}\t#{window_name}\t#{pane_id}\t#{pane_index}\t#{pane_active}\t#{pane_dead}\t#{pane_current_command}\t#{pane_title}";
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
