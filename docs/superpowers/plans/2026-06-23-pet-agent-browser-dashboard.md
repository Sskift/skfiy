# skfiy Repair Gate Plan

This is the single active plan for the repository.

## Product Boundary

skfiy is a local-first macOS desktop pet for a Background Agent. The pet can
chat, can pass bounded Browser Context from the Chrome extension when ready,
and can ask the local host to run permissioned Computer Use actions.

The long-term product goal is broad Computer Use across desktop apps. The
current Repair Gate only treats these routes as validated enough for regression
work:

- Ghostty terminal turns.
- Chrome/Chromium Browser Context and page-control bridge.
- Finder file workflows with explicit macOS Automation permission.
- tmux money-run supervision through read-only probes.

Generic visible-app control remains a staged readiness gap, not a permanent
Computer Use boundary, and should be treated as future adapter work rather than
a closed category.

## Current Gate

Finish repair and engineering stability before adding broader Computer Use
adapters. A change is not ready if it makes old smoke output look like live
product state.

## Status Model

`status`, `doctor`, and Dashboard must separate:

- current live state: runtime snapshot, current turn, permissions, desktop
  session, Chrome extension/native host/page-control state, dashboard process
  identity;
- historical smoke output: JSON files under `.skfiy-smoke`, useful for manual
  debugging only;
- stale state: saved PID, stale dashboard build identity, stale runtime
  snapshot, or stale Chrome heartbeat.

Historical smoke output must not decide current readiness, current turn state,
Finder Automation status, Browser Context readiness, or Dashboard next action.

## Repair Tasks

1. Product language
   - Keep README, product readiness matrix, and this plan aligned with the
     boundary above.
   - Do not describe Computer Use as a competing chat mode.
   - Do not describe generic visible-app control as permanently out of scope.

2. Runtime/status correctness
   - CLI status text and JSON show current binary/runtime/current-turn/Chrome
     page-control state.
   - CLI doctor preflight shows live Finder permission state, not the newest
     Finder smoke output.
   - Dashboard first scan answers: can skfiy chat, can it see the current
     browser page, and is anything waiting on the user.
   - Stop behavior remains part of the local product workflow: `stopTurnBehavior`
     should surface `Task stopped` when the active turn is cancelled.

3. Code and test slimming
   - Delete tests that only prove old smoke output is consumed as state.
   - Keep tests that prove old smoke output does not pollute current status.
   - Keep Dashboard fallback server HTML minimal; React owns the real UI.
   - Avoid large exact snapshot assertions unless the full shape is the contract.

4. Browser Context clarity
   - Current tab states are `ready`, `blocked`, `stale`, `missing`, or
     `not-probed`.
   - Host policy, Chrome optional host permission, content script state, and
     screenshot/capture capability are shown separately.
   - Dashboard and CLI next action should point to the same real recovery path.

5. Foreground test protocol
   - Default smoke lanes must not steal focus.
   - Smoke lanes that require manual desktop control should return a typed
     blocker instead of adding another automated lane.
   - A skipped manual authorization is a typed blocker, not a reason to block
     unrelated repair work.

6. Provider readiness
   - Codex, Claude Code, and Hermes readiness distinguish binary discovery,
     version probe, bounded chat dry-run, and auth/quota/permission blockers.
   - Fixtures may stabilize smoke tests but must not replace real provider
     readiness or typed blockers.

## Verification

Run focused tests for touched modules first, then:

```bash
git diff --check
npm run typecheck -- --pretty false
npx vitest run --reporter=dot
npm run build
```

For product-facing UI or macOS behavior, run the relevant packaged smoke lane:

```bash
npm run smoke:ui -- --output .skfiy-smoke/ui-<commit>.json
npm run smoke:dashboard -- --output .skfiy-smoke/dashboard-<commit>.json
npm run smoke:chrome -- --app dist/skfiy.app --chrome-app Chromium --extension-chrome-app Chromium --output .skfiy-smoke/chrome-<commit>.json
```

Only move to broader Computer Use adapter work after the Repair Gate is green.
