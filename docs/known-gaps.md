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

### CI Enforcement (gap-ci-enforcement)

The repository documents a full verification sequence but has no CI workflow
that enforces it. **Status: CI workflow added 2026-08-22.**
