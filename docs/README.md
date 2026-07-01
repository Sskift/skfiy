# skfiy Docs

This directory keeps the current operator docs and the single active plan. When
a workflow changes, update the canonical document first; do not keep temporary
research notes, implementation logs, or duplicate specs after their contracts
have been folded into the active plan, canonical docs, or tests.

## Canonical Docs

- `../README.md`: product positioning, current local verification, and smoke
  command overview.
- `development-workflow.md`: mandatory testing contract for product-path
  validation through `dist/skfiy.app` and packaged smoke gates.
- `chrome-extension-setup.md`: canonical Chrome extension setup, permission,
  Native Messaging, Browser Context readiness, and recovery docs.
- `product-readiness-matrix.md`: current product boundary, readiness matrix,
  and verification gate.
- `superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`: the single
  active implementation plan for Pet usability, Background Agent provider
  selection, Chrome browser context, Dashboard visibility, and validation.

Keep exactly one active plan unless the project owner explicitly asks for a
temporary split. Fold temporary specs and research notes into the active plan,
canonical docs, or tests, then delete them.

## Local Artifact Hygiene

Generated directories such as `.skfiy-smoke/`, `dist/`, and
`macos-helper/.build/` are ignored by git. Preserve current smoke output only
while it is useful for debugging the active change. Stale local smoke copies,
`.DS_Store`, and helper build caches can be deleted locally.
