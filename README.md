# skfiy

skfiy is a local-first macOS desktop pet for a Background Agent. The pet can
chat, pass bounded Browser Context from the Chrome extension when ready, and ask
the local host to run permissioned Computer Use actions.

The long-term goal is broad desktop/app Computer Use. The current Repair Gate
treats Ghostty, Chrome/Chromium, Finder, and tmux as the validated routes.
Generic visible-app control is a staged readiness gap, not a permanent boundary.

## Docs

- [AGENTS.md](AGENTS.md): agent workflow and repository contract.
- [docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md](docs/superpowers/plans/2026-06-23-pet-agent-browser-dashboard.md):
  active Repair Gate plan and source of truth.
- [docs/product-readiness-matrix.md](docs/product-readiness-matrix.md):
  compact readiness contract.
- [docs/chrome-extension-setup.md](docs/chrome-extension-setup.md):
  Chrome extension install, native host setup, and recovery.

## Product Model

- `Background Agent`: Codex, Claude Code, or Hermes chat/reasoning provider.
- `Computer Use`: permissioned desktop/app-control tool layer.
- `Computer Use Planner`: provider that plans desktop-control actions.
- `Browser Context`: bounded current-tab context from the Chrome extension.

Computer Use is not a competing chat mode. CLI providers must not execute
desktop actions directly from pet chat; app-control intents go through skfiy's
policy, permission, risk, approval, and current-turn checks.

The Chrome extension is an enhancement channel for Browser Context and browser
actions. It does not replace macOS Accessibility or Screen Recording.

## Runtime

The packaged runtime is:

- `dist/skfiy.app`: macOS permission identity.
- `dist/skfiy`: operator CLI shipped beside the app.

Useful checks:

```bash
./dist/skfiy status --json
./dist/skfiy doctor --json
./dist/skfiy dashboard --no-open --port 0 --json
./dist/skfiy chrome extension-info --json
```

`status`, `doctor`, and Dashboard report live runtime, permission, provider,
dashboard, extension, and read-only money-run state. Stale or blocked state
stays typed and must not be inferred from old smoke output.

Press `Escape` while the pet has focus, or `Control+Option+Shift+Escape`
globally, to stop the current task turn.

## Development

```bash
npm install
npm run typecheck
npm test -- --run
npm run build
```

For renderer iteration, run `npm run dev:renderer`, then launch the built main
process in another terminal with `npm run dev:electron`.

Default product-facing smoke lanes are quiet. Lanes that would require app,
browser, or manual desktop control return typed blockers in the Repair Gate.
