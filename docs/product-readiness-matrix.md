# skfiy Product Readiness Matrix

Updated: 2026-07-01

This matrix is a short companion to the active Repair Gate plan:
`docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`.
The active plan remains the source of truth for task order and verification.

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
- Historical `.skfiy-smoke` JSON is debugging output only.
- Old smoke output must not decide readiness, current turn state, Finder
  Automation status, Browser Context readiness, or Dashboard next action.
- Manual macOS authorization, locked desktop sessions, provider auth/quota
  failures, Chrome host-policy blockers, Chrome optional-permission blockers,
  and money-run inspection failures are typed blockers.

## Readiness Matrix

| Area | Current contract | Verification |
| --- | --- | --- |
| Background Agent | Codex, Claude Code, and Hermes readiness distinguish binary discovery, version probe, bounded chat dry-run, and typed auth/quota/permission blockers. | `src/main/assistant-agent.test.ts`, `src/main/provider-readiness-smoke-script.test.ts`, `npm run smoke:provider-readiness -- --output .skfiy-smoke/provider-readiness-current.json` |
| Runtime status | CLI and Dashboard separate live runtime/current-turn/permission/extension/dashboard state from historical smoke output and stale snapshots. | `src/main/cli-command-surface.test.ts`, `src/main/dashboard-data.test.ts`, `src/main/runtime-evidence.test.ts` |
| Dashboard first scan | First screen answers: can skfiy chat, can it see Browser Context, and is anything waiting on the user. Operator detail stays secondary. | `src/dashboard/DashboardApp.test.tsx`, `src/main/dashboard-smoke-script.test.ts`, `npm run smoke:dashboard -- --cli dist/skfiy --require-passed --output .skfiy-smoke/dashboard-current.json` |
| Browser Context | Host policy, Chrome optional host permission, content script state, capture permission, and current-tab state are reported separately. CLI and Dashboard next action point to the same recovery path. | Chrome extension/native-host/page-control tests, `npm run smoke:chrome -- --app dist/skfiy.app --require-passed --output .skfiy-smoke/chrome-current.json` |
| Desktop session | Screen Recording gates screenshots; Accessibility gates activation, pointer, and keyboard actions; locked or sleeping desktops block control. | `src/main/permissions.test.ts`, `src/main/desktop-session-preflight.test.ts`, `npm run smoke:desktop-session -- --output .skfiy-smoke/desktop-session-current.json` |
| Ghostty and Finder field lanes | Default field smokes stay quiet and return typed blockers when they would require manual desktop control. | `src/main/smoke-script.test.ts`, `src/main/finder-smoke-script.test.ts` |
| money-run | Default supervision uses read-only tmux probes and does not mutate sessions. | `npm run smoke:money-run -- --direct-tmux --session money-run --output .skfiy-smoke/money-run-current.json` |
| Product boundary | Docs do not describe Computer Use as a chat mode and do not treat generic visible-app control as permanently out of scope. | Boundary `rg` over README, docs, source, and scripts |

## Default Verification

Run focused tests for touched modules first, then:

```bash
git diff --check
npm run typecheck -- --pretty false
npx vitest run --reporter=dot
npm run build
```

Run packaged smoke only for touched product surfaces. If a smoke lane would
require manual desktop control or missing authorization, report its typed
blocker and continue unrelated Repair Gate work.
