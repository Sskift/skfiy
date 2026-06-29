# skfiy Product Readiness Matrix

Updated: 2026-06-27
Cleanup baseline commit: `d97f542`
Latest local alpha evidence recorded during the earlier cleanup: `7666314`

This document is the supervisor-facing convergence checklist for the active
agent and Computer Use work. It does not replace
`docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`; it turns that plan
into grouped ownership, QA/SRE gates, and real-scenario acceptance evidence.

## Supervisor Workflow

1. Keep work grouped by independent product lines:
   - Agent and routing
   - Dashboard and settings
   - Computer Use adapters
   - Browser bridge
   - Binary, release, dogfood, and SRE
   - Product experience and visual hierarchy
   - Product boundary and capability matrix
2. Use subagents for independent audit or implementation slices with disjoint
   write ownership.
3. The supervisor reviews every subagent result for:
   - product-boundary fit
   - changed files and conflict risk
   - focused test evidence
   - real-scenario evidence or a recorded manual-authorization skip
4. Do not mark a feature ready because unit tests pass alone. A feature is ready
   only when its product-path smoke or equivalent real scenario is either
   passing or explicitly blocked by a manual macOS authorization/preflight state.
5. Keep exactly one active plan under `docs/superpowers/plans/`. Fold durable
   decisions back into that plan or canonical docs so stale handoffs do not
   compete with current direction.

## Product Boundary

skfiy is a local-first macOS desktop pet that fronts a Background Agent. The pet
opens the assistant turn; Computer Use is a permissioned tool layer the agent can
call after skfiy validates policy, permissions, risk, and approval.

In scope:

- Text-based assistant turns.
- Codex, Claude Code, and Hermes Background Agent provider configuration.
- Permissioned desktop observation and action through the packaged app.
- Ghostty, Chromium/Chrome, Finder, screenshot, replay, approval, stop, and
  verification evidence.
- Local dashboard for status, settings, readiness, replay, and dogfood state.

Out of scope:

- Owned audio capture.
- Dictation.
- Speech recognition providers.
- Input-method integration.
- Hidden desktop mutation without visible approval/risk evidence.
- Product claims that require `npm start`, Vite, tmux, or helper-only paths.
- The final Computer Use goal is broad desktop/app control. Ghostty,
  Chromium/Chrome, Finder, and tmux are the verified routes in the current
  Repair Gate; unknown or not-yet-adapted app requests must clarify or refuse
  until a named adapter contract, policy checks, and smoke evidence exist.
  Generic visible-app control remains a staged readiness gap, not a permanent
  Computer Use boundary. Shared action-runner and app-capabilities are internal
  building blocks until a route has an adapter contract and smoke evidence.

Manual blocker policy:

- Skip and record when macOS requires Screen Recording, Accessibility, Finder
  Automation, an unlocked desktop session, or browser extension authorization.
- Do not replace skipped real evidence with dev-server or helper-only evidence.
- Rerun the same smoke after authorization is available.
- Keep provider auth/quota failures, stale dashboard build identity, Chrome
  host-policy or optional-permission failures, and money-run inspection failures
  as typed blockers rather than folding them into generic readiness failures.

## Capability Matrix

| Capability | Expected behavior | Boundary | Evidence |
| --- | --- | --- | --- |
| Agent-first assistant turn | User input enters an assistant turn first. The agent may answer, clarify, refuse, request confirmation, or call Computer Use. | Computer Use is not a separate user mode. CLI providers must not directly execute desktop actions from pet chat. | `src/main/assistant-agent.test.ts`, `src/main/assistant-chat.test.ts`, `src/main/task-routing.test.ts`. |
| External text input | skfiy can process text produced elsewhere as a normal assistant turn. | skfiy does not own audio capture, dictation, speech recognition, transcript collection, or input-method wrapping. | Boundary `rg` over README, docs, and source. |
| Desktop Computer Use | Observe evidence-backed app routes, capture screenshots, activate apps through route policy, click, type, drag, scroll, press keys, wait, and verify with replay evidence. | No permission means no desktop control. The helper must not silently send screenshots or command output to remote services. Shared primitives are reusable internals; route readiness requires a named adapter contract and smoke evidence. | `src/main/computer-use/*` tests and packaged UI/Ghostty/Finder smokes. |
| Permission and session gate | Screen Recording gates screenshots; Accessibility gates activation, pointer, and keyboard actions; loginwindow or sleeping display blocks control. | Approval bypass never bypasses macOS TCC. Finder Automation and browser permissions are separate integration gates. | `src/main/computer-use/app-capabilities.test.ts`, `npm run smoke:desktop-session`. |
| Ghostty, Chromium, and Finder fixtures | These are the first real regression targets. Ghostty handles terminal turns, Chromium/Chrome handles browser bridge turns, Finder handles file organization and drag/drop. | These fixtures do not define the permanent product boundary. Frontmost or other app routes require an explicit adapter contract and smoke evidence before they are ready. | Focused adapter tests plus `smoke:ghostty`, `smoke:chrome`, and `smoke:finder`. |
| Browser bridge | Chromium/Chrome bridge provides DOM/current-tab observation, page actions, native-host heartbeat, host policy, and screenshot fallback. | Browser bridge is not a substitute for Screen Recording/Accessibility. Default dogfood should avoid the user's daily Chrome profile. | Chrome extension/native host tests and `smoke:chrome`. |
| Approval and risk | Read-only actions can proceed; local mutation requires approval; destructive, privileged, installer-pipe, credential, payment, or external-message workflows require stronger gates or refusal. | Dogfood bypass is for reducing test friction only; strict/ask mode is required when validating safety behavior. | Risk-policy and orchestrator tests, plus approval evidence in smoke artifacts. |
| Stop and replay | Escape/global stop cancels the current turn where possible, shows `Task stopped.`, and preserves replay/current-turn evidence. | Stop is not an undo mechanism for already executed external side effects. Replay is audit evidence, not continuous screen recording. | Stop-hotkey, runtime snapshot, UI smoke, and dashboard evidence. |
| money-run supervision | Long-horizon supervision uses read-only tmux probes and explicit approval before mutation. | skfiy product path must not depend on tmux. Direct tmux mode is diagnostic only. | `smoke:money-run` and dashboard/dogfood status evidence. |

## Workstream Matrix

| Workstream | Expected capability | Current evidence to inspect | Real acceptance |
| --- | --- | --- | --- |
| Agent and routing | Every user request enters an assistant turn; the agent can answer, clarify, refuse, request confirmation, or call Computer Use tools. | `src/main/assistant-agent.ts`, `src/main/task-routing.ts`, `src/main/main.ts`, focused agent/routing tests. | Chat request stays in agent; Ghostty/Chrome/Finder requests produce structured turn/tool evidence; stop cancels queued work. |
| Dashboard and settings | Dashboard answers whether skfiy can chat, see Browser Context, and needs user attention before exposing deeper operator evidence. It also exposes provider readiness, permission state, current turn, replay, dogfood, Browser Context, Computer Use tool status, monitor scheduler state, dashboard build identity, and the compact `/api/evidence-summary` supervision API. | `src/dashboard/*`, `src/main/dashboard-server.ts`, `src/main/dashboard-provider-settings.ts`, `src/main/dashboard-data.ts`, `src/main/dashboard-evidence-summary.ts`, dashboard tests. | `npm run smoke:dashboard -- --cli dist/skfiy --require-passed --output .skfiy-smoke/dashboard-<commit>.json`; `npm run smoke:provider-readiness -- --output .skfiy-smoke/provider-readiness-<commit>.json`. |
| Computer Use adapters | Agent tool layer can observe, act, verify, stop, and replay for currently evidence-backed routes such as Ghostty, Finder, Chromium/Chrome, and future routes after contract, policy, and smoke evidence. | `src/main/computer-use/*`, `src/main/task-routing.ts`, adapter tests, smoke artifacts. | UI, Ghostty, Finder, and Chrome packaged smokes pass or are blocked only by manual macOS/browser authorization. |
| Browser bridge | Chromium extension and native host can observe, navigate, click, type, scroll, reload, and report permission/host failures. | `chrome-extension/*`, `src/main/chrome-native-host.ts`, `src/main/chrome-extension-page-control.ts`, Chrome tests. | `npm run smoke:chrome -- --app dist/skfiy.app --require-passed --output .skfiy-smoke/chrome-<commit>.json`. |
| Release and dogfood SRE | Build, smoke, alpha artifact, issue body, dogfood report, cohort, and status gates all reference the same commit and artifacts. | `package.json`, `scripts/create-alpha-artifact.mjs`, `scripts/dogfood-status.mjs`, `docs/release-evidence/latest-alpha.json`. | Build passes; required smoke artifacts match current commit; alpha artifact and dogfood status do not point to stale evidence. |
| Product experience | The pet and Dashboard are useful without making the user parse release evidence first. | `src/renderer/App.tsx`, `src/renderer/styles.css`, `src/dashboard/DashboardApp.tsx`, `src/dashboard/styles.css`, active plan Task 12. | First scan answers chat readiness, Browser Context, and user attention; evidence graph/release/smoke detail stays reachable but secondary. |
| Product boundary | Docs, tests, UI, and templates do not reintroduce obsolete audio/dictation/input-method product paths. | README, canonical docs, issue templates, package scripts, negative tests. | Boundary `rg` is manually reviewed; allowed hits are boundary docs, negative tests, Chrome's `Google Network Speech` diagnostic name, packaging removal of old macOS permission keys, and turn replay transcript context. |

## Audit Queue

These items are the current supervisor queue. A subagent audit can add items,
but implementation should stay in disjoint work packages.

## Product/UX Consolidation Plan

The 2026-06-26 product review found that skfiy's core direction is now clear:
local-first desktop pet, Background Agent first, Browser Context as an
enhancement, and Computer Use as a permissioned tool layer. The remaining gap is
not raw capability; it is default product hierarchy.

The current implementation package is active plan Task 12:
`Product Surface Simplification And Evidence Integrity`.

Acceptance for that package:

- Dashboard first scan answers exactly the operational questions a normal user
  has before reading evidence: can skfiy chat, can it see the current browser
  page, and is anything waiting for approval or inspection. Radar/flow/release
  evidence remains below the first scan.
- Pet right-click settings stay lightweight: Background Agent choice, app policy
  summary, and permissions. Dense replay and Computer Use Planner settings are
  hidden under the existing advanced disclosure; release, smoke, and graph
  detail live in Dashboard.
- Release evidence, smoke artifacts, radar/flow charts, the compact
  `/api/evidence-summary` API, and the Knowledge graph remain available for
  operators, but they are not the first mental model for ordinary use.
- Malformed runtime snapshot evidence is surfaced as
  `runtime-snapshot-invalid` in Dashboard evidence while current-turn data falls
  back to `unknown` before UI presents replay/current-turn data as trustworthy.
- No-focus validation remains the default: `smoke:v2` defaults to `silent`,
  `smoke:v2 --profile release` must record `stealsFocus: false`, and visible
  field smoke is opt-in only.

Documentation cleanup rule for this package: delete or fold short research
notes once their contract is represented by code tests and canonical docs. The
old dashboard evidence-summary note was folded into this matrix because the
source of truth is now `src/main/dashboard-evidence-summary.ts` plus its tests.
The old Chrome extension architecture note was removed after its durable setup,
permission, and Browser Context recovery details were folded into
`docs/chrome-extension-setup.md`, Browser Context tests, and the active plan.

Current Task 12 verification status on 2026-06-27: the final product-path
visual evidence has passed. `npm run smoke:desktop-session -- --output
.skfiy-smoke/desktop-session-current.json` records `result: "passed"` with
Screen Recording and Accessibility granted, a controllable desktop session,
`ioConsoleLocked: false`, `mainDisplayAsleep: false`, and a non-black screenshot.
`npm run build` packages `dist/skfiy.app`. `npm run smoke:v2 -- --profile
release --output .skfiy-smoke/v2/release.json --require-passed` records
aggregate `result: "passed"` with accepted `cli-basic`, `ui-product`, and
`dashboard-product` scenarios, all no-focus where applicable
(`stealsFocus: false`). The individual UI smoke records the already-authorized
`result: "no-onboarding"` state, `launchMode: "hidden"`, pet drag proof,
assistant conversation proof, stop-turn proof, and cleanup with no remaining
app processes. The individual Dashboard smoke records `result: "passed"` through
`skfiy dashboard --no-open`, fresh UI evidence as `no-onboarding`,
`runtimeSnapshotCoverage.result: "passed"`, and Knowledge graph screenshot
evidence. The first-scan hierarchy is protected by the focused React/model tests
from the active plan; Dashboard product smoke verifies the shell markers and
keeps graph/evidence detail reachable as a secondary operator surface.

No Task 12 Step 8 blocker remains. Current Dashboard warnings for Chrome Native
Messaging host setup, stale optional smoke evidence, Finder Automation unknown,
and `release-artifact-older-than-head` are typed environment/release follow-ups,
not blockers for the completed product-surface simplification package.

## Current Branch Hardening Evidence

The cleanup batch moved release evidence from stale-only to verifier-checkable
local evidence, but it is not a published dogfood release yet. The current
`codex/agent-workbench-hardening` branch adds stricter runtime truthfulness on
top of that baseline.

- UI smoke is valid as `no-onboarding` when Screen Recording and Accessibility
  are already granted; it still proves pet drag, stop hotkey, and stop behavior.
- Chrome smoke passes through strict app-policy approval, CDP extraction,
  native-host heartbeat, installed-extension Native Messaging, and current-page
  evidence. The stricter installed-extension action smoke has now been run with
  Chromium extension id `plcpkkhlcacihjfohlojdknnkademlno`; the local artifact
  `.skfiy-smoke/chrome-extension-action-865e2e8.json` proves
  `installedExtensionActionRun.result: passed`, `classification: passed`,
  page-control readiness, and verified observe/screenshot/fill/click/submit/
  scroll actions on the authorized HTTP fixture.
- Ghostty ready-marker recovery has passed product-path smoke. Future Ghostty
  failures caused by `frontmostBundleId=com.apple.loginwindow` or display sleep
  remain desktop-session blockers, not adapter regressions.
- Finder Automation has passed with the compiled `skfiy.app` identity in
  `.skfiy-smoke/finder-automation-granted-passed.json`. Future Finder blockers
  must distinguish desktop preflight, TCC Screen Recording/Accessibility, and
  AppleEvents/Finder Automation.
- Dashboard runtime readiness now records a build identity. A reachable
  loopback dashboard with an older descriptor is
  `stale-dashboard-build-mismatch`, not ready.
- Background Agent readiness distinguishes executable discovery, version probe,
  bounded dry-run chat proof, and auth/quota/permission failure. Only dry-run
  chat proof is `chat-ready`.
- Hidden UI smoke uses a smoke-only deterministic assistant reply so provider
  quota does not mask renderer, pet drag, or stop-turn product evidence.
  Provider auth/quota failures still remain real typed blockers for Background
  Agent readiness dry-runs.
- Automation monitor snapshots now separate the persisted monitor result from
  the app-process scheduler lifecycle. Dashboard API `run-now` is a read-only
  one-shot with `mutatesSession: false`; an inactive scheduler with a persisted
  `observing` result must display as scheduler-inactive instead of live
  observing.
- money-run supervision is still non-mutating. If pane output contains an error
  marker such as an `AttributeError`, status and Dashboard should report
  `money-run-needs-attention` with recommendation action `inspect_output`.
- Local alpha evidence was regenerated for `04bba51` and is recorded as a
  local `not-published` alpha in `docs/release-evidence/latest-alpha.json`.
  It is not GitHub release evidence: UI, Ghostty, and Finder foreground lanes
  are blocked by the locked/asleep desktop session, the tracking issue input is
  missing, and broader release ownership has not accepted the current branch as
  publishable dogfood. Any later source commit must regenerate alpha evidence
  before publication.

## Subagent Convergence

Long-horizon subagent audits converged on the same boundary: the cleanup
baseline is usable as a development starting point, but the product is not
release-ready. The remaining blockers are split between manual desktop session
authorization, release evidence, and product design gaps.

- Agent and tool ownership: `src/main/assistant-computer-use-executor.ts` now
  defines an agent-owned Computer Use tool continuation contract and proves one
  `{turnId, toolCallId}` through approval, denial, bypass, cancellation,
  completion, replay, transcript, and runtime snapshot evidence. `main.ts` now
  stores pending approvals by that identity and resumes approval through the
  existing continuation instead of re-entering the command route. Main, preload,
  and renderer task status contracts now carry `planned`, `running`, `denied`,
  `blocked`, and `cancelled` without collapsing them into idle or failed UI.
- Dashboard parity: React now renders app readiness lanes for Chrome, Finder,
  and Ghostty, provider details, dogfood/release drift, replay state, and
  ignored unsupported smoke evidence. `smoke:dashboard` now requires React asset
  content markers for readiness and Chrome operator controls rather than
  accepting a bare shell, and it treats missing fresh Chrome smoke as typed
  `needs-evidence` Dashboard evidence instead of failing the Dashboard product
  path by forcing a focus-stealing Chrome run. Chrome page actions and
  host-policy controls are now available in the React dashboard.
  Installed-extension execution with the real Chromium id now has a passed local
  action smoke; dashboard and Chrome smokes still both need to stay in the
  release gate so the operator surface and CLI proof cannot drift apart.
- Release SRE: `04bba51` local alpha evidence is verifier-checkable with UI,
  Ghostty, Chrome, Finder, dashboard, and money-run artifacts for that commit,
  and `latest-alpha.json` points at that local unsigned artifact without a
  `releaseUrl`. `dogfood:status` must keep emitting typed blockers until the
  locked/asleep desktop session is cleared and a tracking issue/file is
  provided. Any new app-code commit must regenerate alpha evidence before
  publication. Current-head status now emits the app-relevant changed files,
  commit-scoped smoke artifact paths, the rerun smoke commands, and the
  matching `alpha:artifact` command.
- Real Computer Use: pet drag/click/stop, Ghostty recovery, Chrome CDP/native
  host paths, Finder Automation, and automation-monitor observation have real
  evidence. Frontmost or other-app routing remains future adapter work and is
  not yet readiness evidence.

| Priority | Workstream | Finding | First implementation package | Focused acceptance |
| --- | --- | --- | --- | --- |
| P0 | Agent and routing | Runtime approval now preserves a single `{turnId, toolCallId}` through app-policy approval, orchestrator approval, denial, stop, bypass, completion, and replay evidence. Main/preload/renderer now share canonical `planned`, `running`, `denied`, `blocked`, `failed`, `cancelled`, and `completed` task states. | Keep route, replay, preload, renderer, and pet status contracts aligned as more terminal states are added. | `npx vitest run src/main/assistant-computer-use-executor.test.ts src/main/assistant-tools-main-wiring.test.ts src/main/approval-bypass-main-wiring.test.ts src/main/runtime-snapshot.test.ts src/main/computer-use/turn-replay-store.test.ts src/main/computer-use/turn-transcript.test.ts src/renderer/App.test.tsx src/main/task-status-contract.test.ts --reporter=dot` |
| P0 | Dashboard and settings | React now owns provider, Computer Use, Browser, Dogfood/release, replay, Chrome/Finder/Ghostty readiness, Chrome page action controls, Chrome host-policy controls, dashboard build identity, and automation monitor scheduler lifecycle. Provider settings expose Codex/Claude Code/Hermes readiness without leaking cwd/token-like paths, Computer Use Planner settings live under Agent tools as advanced tool-layer settings, and the overview leads with the operator workspace before the auxiliary evidence graph. Real Chromium extension id `plcpkkhlcacihjfohlojdknnkademlno` now proves installed-extension Native Messaging and page actions through a passed local action smoke. Dashboard smoke is a no-open Dashboard product path and now passes when the Dashboard accurately surfaces missing fresh Chrome evidence as typed `needs-evidence`. | Keep the installed-extension action smoke and dashboard smoke together in the release gate so the selected target tab, host-policy state, page actions, provider health, scheduler state, stale-dashboard detection, and operator surface all stay aligned. | `npx vitest run src/dashboard/DashboardApp.test.tsx src/main/dashboard-data.test.ts src/main/dashboard-server.test.ts src/main/dashboard-status.test.ts src/main/dashboard-evidence-summary.test.ts src/main/dashboard-smoke-script.test.ts --reporter=dot` and `npm run smoke:dashboard -- --cli dist/skfiy --extension-chrome-app "Chromium" --extension-id <id> --require-passed --output .skfiy-smoke/dashboard-<commit>.json` |
| P0 | Release and dogfood SRE | `docs/release-evidence/latest-alpha.json` now points to local unsigned `04bba51` alpha evidence without a `releaseUrl`; this is not a published release. UI, Ghostty, and Finder foreground lanes are typed `desktop-session-blocked` manual blockers until the Mac is awake and unlocked. | Publish only after release ownership accepts the evidence, a tracking issue/file is provided, and strict foreground smokes are rerun on an unlocked desktop; otherwise keep the local alpha marked `not-published`. | `npm run dogfood:verify -- --manifest <current-alpha-manifest> --require-current-head --require-passed` plus `npx vitest run src/main/dogfood-status.test.ts src/main/dogfood-verifier.test.ts --reporter=dot` |
| P0 | Release and dogfood SRE | Current machine evidence proves UI, Chrome paths, Ghostty recovery, Finder Automation, Dashboard, provider readiness collection, and automation-monitor observation. Remaining live blockers must stay typed: Browser Context may be blocked by host policy or Chrome optional permission, money-run may need output inspection, provider dry-run may be `auth-or-permission-blocked`, provider version probes may be `version-check-failed`, and dashboard readiness may be stale-build blocked. | Record blocker artifacts first, then rerun strict smokes after the specific host policy, Chrome permission, provider auth/version issue, dashboard runtime, or monitored pane issue is resolved. | `npm run smoke:desktop-session -- --output .skfiy-smoke/desktop-session-<commit>.json` plus strict smoke reruns |
| P0 | Release and dogfood SRE | Dashboard and automation-monitor smokes are first-class alpha manifest/verifier/status/publish/prepare inputs, and `dogfood:status` can emit non-mutating blocker status with current-head refresh commands. Dashboard and automation-monitor artifacts exist locally, but release evidence must be regenerated after each source commit and accepted by release ownership before publication. | Keep regenerated alpha evidence local until release ownership accepts blockers and tracking issue state exists; regenerate after each source commit using commit-scoped smoke paths. | `npx vitest run src/main/alpha-artifact.test.ts src/main/alpha-github-release.test.ts src/main/dogfood-status.test.ts src/main/dogfood-verifier.test.ts src/main/alpha-dogfood-prepare.test.ts --reporter=dot` |
| P0 | Computer Use adapters | Unknown-app routing must clarify until a named adapter contract and packaged smoke evidence exist. Route selection is based on current evidence-backed adapters, not a permanent app list. | Keep not-yet-adapted visible-app detection returning `needs_clarification`; Ghostty, Chrome/Chromium, Finder, and money-run supervision are the current verified routes while broader Computer Use adapter work continues after the Repair Gate. | `npx vitest run src/main/task-routing.test.ts src/main/plan-doc-status.test.ts --reporter=dot` plus boundary `rg` |
| P0 | Computer Use adapters | Safety/status states are now less ambiguous in UI and replay, but route-level confirmation/denial semantics still need to remain distinct as more adapters are added. | Keep app-policy denial, user denial, blocked, confirmation, failure, cancellation, and completion distinct across adapter events, replay, dashboard, preload, and pet UI. | `npx vitest run src/main/task-routing.test.ts src/shared/risk-policy.test.ts src/main/task-status-contract.test.ts src/renderer/App.test.tsx --reporter=dot` |
| P1 | Dashboard and settings | Chrome, Finder, Ghostty, Provider, Computer Use, Browser, and Dogfood readiness now have first-class React sections, but some advanced operator controls still live in fallback/server-only paths. | Continue moving advanced controls from fallback/server-only paths into the React dashboard while keeping provider secrets redacted. | `npx vitest run src/main/dashboard-data.test.ts src/main/dashboard-server.test.ts src/main/dashboard-status.test.ts src/dashboard/DashboardApp.test.tsx --reporter=dot` |
| P1 | Browser bridge | Chrome CDP/native-host evidence passes, installed-extension Native Messaging passes with a real Chromium id, and installed-extension action smoke now passes. Screenshot fallback is still not a complete action path when Chrome capture permission is unavailable. | Keep extension action proof in the Chrome smoke/readiness contract and separately finish screenshot fallback evidence after the Mac desktop permissions are available. | `npm run smoke:chrome -- --app dist/skfiy.app --extension-chrome-app "Chromium" --extension-id <id> --require-passed --output .skfiy-smoke/chrome-<commit>.json` |
| P1 | Agent and routing | Route states now have first-class clarification, confirmation, user denial, and route-policy blocked outcomes before Computer Use continuation. | Keep app-policy denial, route-level denial, blocked, confirmation, cancellation, failure, and completion distinct as each supported adapter adds richer safety cases. | `npx vitest run src/main/task-routing.test.ts src/main/assistant-agent.test.ts src/main/assistant-tools-main-wiring.test.ts src/main/task-status-contract.test.ts --reporter=dot` |
| P1 | Computer Use adapters | Workstream D calls for menu actions, but the current shared action schema has no menu primitive. | Add a menu action primitive only after a supported adapter route and safety/status model are in place. | Computer Use action schema tests plus a supported-route smoke case. |
| P1 | Product boundary | Docs must distinguish current fixtures from permanent scope. | Keep docs explicit that shared primitives and frontmost-app concepts are internal design pieces; new app routes become product claims only after adapter, policy, and smoke evidence. | `npx vitest run src/main/plan-doc-status.test.ts --reporter=dot` plus boundary `rg` |
| P1 | Product boundary | `transcript` can mean turn replay or obsolete audio transcription. | Use “turn replay transcript” for replay evidence in product-facing docs and keep “audio transcription” out of product claims. Existing code identifiers may remain `transcript` when the surrounding type/module is explicitly turn replay. | Boundary `rg -n "audio|dictation|input-method|transcript-entry|smoke:voice|transcription|transcript" README.md docs src` |

## Default QA Gate

Run this gate before accepting an integration batch:

```bash
git diff --check
npm run typecheck -- --pretty false
npx vitest run --reporter=dot
npm run build
npm run smoke:v2 -- --profile release --output .skfiy-smoke/v2/release.json --require-passed
```

Add focused tests for the touched workstream before the full gate. Add packaged
smokes when product behavior or release evidence changes:

```bash
npm run smoke:ui -- --app dist/skfiy.app --require-passed --output .skfiy-smoke/ui-<commit>.json
npm run smoke:ghostty -- --app dist/skfiy.app --matrix --require-passed --output .skfiy-smoke/ghostty-<commit>.json
npm run smoke:chrome -- --app dist/skfiy.app --extension-chrome-app "Chromium" --extension-id <id> --require-passed --output .skfiy-smoke/chrome-<commit>.json
npm run smoke:finder -- --app dist/skfiy.app --item-drag-drop --require-passed --output .skfiy-smoke/finder-<commit>.json
npm run smoke:dashboard -- --cli dist/skfiy --extension-chrome-app "Chromium" --extension-id <id> --require-passed --output .skfiy-smoke/dashboard-<commit>.json
npm run smoke:money-run -- --app dist/skfiy.app --session money-run --require-passed --output .skfiy-smoke/money-run-<commit>.json
```

If a smoke is skipped for manual authorization, record the exact blocker,
artifact path if produced, and next rerun command in the handoff or dogfood
status output.
