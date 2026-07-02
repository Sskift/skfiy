# skfiy Product Readiness Matrix

This matrix is a compact companion to the active Repair Gate plan:
`docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`. The active
plan remains the source of truth for task order and detailed status rules.

## Readiness Matrix

| Area | Current contract |
| --- | --- |
| Product boundary | Broad Computer Use remains the long-term goal. Ghostty, Chrome/Chromium Browser Context, Finder with explicit Automation permission, and read-only tmux money-run probes are the current validated routes. Generic visible-app control is a staged readiness gap, not a permanent boundary. |
| Background Agent | Codex, Claude Code, and Hermes readiness distinguish binary discovery, version probe, bounded chat dry-run, and typed auth/quota/permission blockers. |
| Runtime status | CLI and Dashboard separate live runtime/current-turn/permission/extension/dashboard state from historical smoke output and stale snapshots. |
| Dashboard first scan | First screen answers: can skfiy chat, can it see Browser Context, and is anything waiting on the user. Operator detail stays secondary. |
| Browser Context | Host policy, Chrome optional host permission, content script state, capture permission, and current-tab state are reported separately. CLI and Dashboard next action point to the same recovery path. |
| Desktop session | Screen Recording gates screenshots; Accessibility gates activation, pointer, and keyboard actions; locked or sleeping desktops block control. |
| UI, Chrome, Ghostty, Finder, and money-run control lanes | Default smoke commands stay quiet and return typed blockers when they would require app, browser, or manual desktop control. |
| money-run | CLI and Dashboard status use read-only tmux probes and do not mutate sessions; smoke does not produce a separate evidence lane. |
