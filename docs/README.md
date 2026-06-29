# skfiy Docs

This directory separates current operator instructions from durable decision
records. When a workflow changes, update the canonical document first; do not
keep temporary research notes, implementation logs, or duplicate specs after
their contracts have been folded into the active plan, canonical docs, or tests.

## Canonical Docs

- `../README.md`: product positioning, current local verification, and smoke
  command overview.
- `development-workflow.md`: mandatory testing contract for product-path
  validation through `dist/skfiy.app` and packaged smoke gates.
- `chrome-extension-setup.md`: canonical Chrome extension setup, permission,
  Native Messaging, Browser Context readiness, and recovery docs.
- `product-readiness-matrix.md`: supervisor-facing product boundary,
  workstream ownership, real-scenario acceptance, and QA/SRE gate.
- `superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`: the single
  active implementation plan for Pet usability, Background Agent provider
  selection, Chrome browser context, Dashboard visibility, and validation.

## Reference Docs

- `decisions/`: durable decision records that should stay stable unless the
  decision changes.
- Dated research notes are temporary. Keep them out of git once their product
  value has been folded into the active plan, canonical docs, and tests.
- `superpowers/plans/`: active implementation plans for agentic work. Keep
  exactly one active plan unless the project owner explicitly asks for a
  temporary split.
- Temporary specs and design notes should be folded into the active plan or a
  canonical doc once implemented. Do not keep a parallel
  `superpowers/specs/` task source that can drift from the single active plan;
  this repository intentionally has no tracked `docs/superpowers/specs/`
  files.
- Short research notes that only restate a code-level API contract should be
  folded into canonical docs and tests, then removed. The old Chrome extension
  architecture note has been folded into
  `chrome-extension-setup.md`, Browser Context tests, and the active plan.
  The old Hermes personalization distillation note has been folded into the
  active plan, memory/session tests, Working profile docs in code, and the
  Dashboard memory/operator surfaces.

## Local Artifact Hygiene

Generated directories such as `.skfiy-smoke/`, `.skfiy-cli-smoke/`, `dist/`,
and `macos-helper/.build/` are ignored by git. Preserve current smoke output
only while it is useful for debugging the active change. Stale local smoke
copies, `.DS_Store`, and helper build caches can be deleted locally.
