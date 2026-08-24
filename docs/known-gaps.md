# Known Gaps

Imported from `.agentframe/knowledge-gaps.json` (2026-07-15 session) during
the 2026-08-22 rescue. Severity markers are from that session's analysis.

## High Severity

### Computer Use Turn Aggregate (gap-computer-use-aggregate)

Computer Use Turn lifecycle and outcome facts are split across main.ts,
executor state, pending approval, TaskEvent, transcript, and replay. Any change
that adds a state, retry, multi-tool behavior, or changes terminal outcome
semantics requires model expansion or a normative amendment.

### Adapter Interface (gap-adapter-interface)

The desired Supported App Adapter interface is normative in the roadmap but is
not one executable code contract. Adding an app, changing routing, or moving
app-private approval data requires upgraded review.

### Evidence Semantics (gap-evidence-semantics)

Current runtime Evidence is summary plus artifacts and does not bind Claim,
Oracle, Applicability, Discriminatory Power, or Residual Uncertainty. A change
may cite current events as Observations, but cannot claim high-confidence
user-goal verification without an explicit Oracle.

### Release Source Binding (gap-release-source-binding)

Existing artifact scripts can label a pre-existing app with current HEAD
without proving the package was built from that source revision. Release
acceptance requires provenance hardening rather than relying on filename or
manifest labels.

## Medium Severity

### Cross-Surface Contracts (gap-cross-surface-contracts)

Main, preload, renderer, Dashboard, and replay maintain overlapping lifecycle
and outcome types. A status or public event change expands impact to every
consuming surface until a single contract authority exists.

**Partial convergence (2026-08-22):**

The following vocabulary is now governed by a single canonical contract module
at `src/shared/route-outcome.ts`:

- `RouteOutcomeKind` (14 values) — route classification vocabulary
- `RouteOutcomeTone` (4 values) — semantic tone for UI rendering
- `RouteOutcome` interface — structured outcome object
- `TaskStatus` (15 values) — task lifecycle states
- `TurnTranscriptOutcome` (10 values) — transcript serialization vocabulary

- Route outcome schema fixture and CI drift guard tests ensure vocabulary
  drift is caught before merge. Round-trip regression validates serialization
  stability across main, preload, renderer, and Dashboard surfaces.

**Converged surfaces:**

| Surface | Status |
|---------|--------|
| `src/main/task-control/task-event-view.ts` | ✅ imports TaskStatus from canonical |
| `src/main/computer-use/turn-transcript.ts` | ✅ imports TurnTranscriptOutcome from canonical |
| `src/main/computer-use/turn-replay-store.ts` | ✅ TurnReplayTaskStatus = TaskStatus from canonical |
| `src/renderer/app-types.ts` | ✅ imports TaskStatus + TurnTranscriptOutcome from canonical |
| `src/dashboard/model.ts` | ✅ imports RouteOutcomeKind + readRouteOutcome from canonical |
| `src/main/runtime-snapshot.ts` | ✅ uses canonical readRouteOutcome |
| `src/main/cli-status-evidence.ts` | ✅ uses canonical readRouteOutcome + readExplicitRouteOutcome |

**Not yet converged (requires separate work):**

| Surface | Reason |
|---------|--------|
| `src/main/preload.cts` | Electron preload CTS cannot import ES modules; maintains inline TaskStatus/TurnTranscriptOutcome copies validated by contract tests |
| `src/renderer/pet-atlas.ts` | Declares its own animation state type (overlapping subset); migrating requires pet atlas refactor |

**Remaining design questions (out of scope for this change):**

- Computer Use Turn Aggregate expansion (gap-computer-use-aggregate) may
  require new states; those must be added to the canonical module first.
- Evidence semantics (gap-evidence-semantics) remain unchanged.
- Preload CTS cannot use ESM imports natively; convergence requires either a
  build-time code generation step or Electron version upgrade.

### CI Enforcement (gap-ci-enforcement)

The repository documents a full verification sequence but has no CI workflow
that enforces it. **Status: CI workflow added 2026-08-22.**
