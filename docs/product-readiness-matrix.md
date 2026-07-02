# skfiy Product Readiness Matrix

This matrix is a short companion to the active Repair Gate plan:
`docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`.
The active plan remains the source of truth for task order.

## Product Boundary

skfiy is a local-first macOS desktop pet for a Background Agent. Computer Use is
the permissioned tool layer the agent can request after skfiy checks policy,
permissions, risk, and approval.

The final product goal is broad Computer Use across desktop apps. The current
Repair Gate only treats these routes as validated enough for regression work:

- Ghostty terminal turns.
- Chrome/Chromium Browser Context and page-control bridge.
- Finder file workflows with explicit macOS Automation permission.
- tmux money-run supervision through read-only probes.

Generic visible-app control is a staged readiness gap, not a permanent product
boundary. New app routes need an adapter contract, policy checks, and quiet
validation before they become product claims.

## Status Rules

- `status`, `doctor`, and Dashboard must show current live state.
- Old smoke output must not decide readiness, current turn state, Finder
  Automation status, Browser Context readiness, or Dashboard next action.
- Manual macOS authorization, locked desktop sessions, provider auth/quota
  failures, Chrome host-policy blockers, Chrome optional-permission blockers,
  and money-run inspection failures are typed blockers.

## Readiness Matrix

| Area | Current contract |
| --- | --- |
| Background Agent | Codex, Claude Code, and Hermes readiness distinguish binary discovery, version probe, bounded chat dry-run, and typed auth/quota/permission blockers. |
| Runtime status | CLI and Dashboard separate live runtime/current-turn/permission/extension/dashboard state from historical smoke output and stale snapshots. |
| Dashboard first scan | First screen answers: can skfiy chat, can it see Browser Context, and is anything waiting on the user. Operator detail stays secondary. |
| Browser Context | Host policy, Chrome optional host permission, content script state, capture permission, and current-tab state are reported separately. CLI and Dashboard next action point to the same recovery path. |
| Desktop session | Screen Recording gates screenshots; Accessibility gates activation, pointer, and keyboard actions; locked or sleeping desktops block control. |
| UI, Chrome, Ghostty, and Finder control lanes | Default smoke commands stay quiet and return typed blockers when they would require app or browser control. |
| money-run | Default supervision uses read-only tmux probes and does not mutate sessions. |
| Product boundary | Docs do not describe Computer Use as a chat mode and do not treat generic visible-app control as a closed product category. |
