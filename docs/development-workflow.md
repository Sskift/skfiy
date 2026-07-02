# skfiy development workflow

This is the short product-path testing contract. The active Repair Gate plan is
the source of truth for scope and task order:
`docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md`.

## Runtime Rules

- Run and test the compiled app bundle or binary for user-visible work.
- Use lowercase `skfiy` for app names, bundle references, CLI names, release tags, and docs.
- Computer Use permissions are Screen Recording and Accessibility. Finder Automation and Chrome extension/native-host readiness are app-specific add-ons.
- The pet left click opens the agent surface. Right click opens lightweight pet settings. Larger configuration belongs in the dashboard.
- Computer Use stays behind the agent/tool boundary. Background Agent chat must
  not execute desktop actions directly.

## Local Loop

1. Build the helper, app, CLI, dashboard, and extension pieces required by the touched surface.
2. Run `npm run typecheck -- --pretty false`.
3. Run focused Vitest suites for touched modules.
4. For UI changes, use React/unit coverage by default; run manual packaged-app checks only when explicitly needed.
5. For Computer Use changes, use quiet smoke commands or focused unit coverage by default.

## Smoke Tests

Use the individual smoke target for the touched surface. Default smoke lanes
must be quiet: they should not steal mouse or keyboard focus. A lane that needs
manual desktop control should report a typed blocker instead of becoming an
automated gate.

- `npm run smoke:ui`
- `npm run smoke:dashboard`
- `npm run smoke:desktop-session`
- `npm run smoke:chrome`
- `npm run smoke:money-run`

Control lanes that need app, browser, or manual desktop control are typed
blockers in the Repair Gate, not required automated checks.
