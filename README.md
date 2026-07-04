# skfiy

skfiy is a local-first macOS desktop pet for a Background Agent. The pet chats
through Codex, Claude Code, or Hermes; when the agent asks for desktop control,
skfiy turns that bounded intent into a permissioned Computer Use request with
app policy, permission, risk, approval, and current-turn state checks.

The final Computer Use goal is broad desktop/app control. In the current Repair
Gate, Ghostty, Chromium/Chrome, Finder, and tmux are the verified routes.
Generic visible-app control is a staged readiness gap, not a permanent boundary.

## Documentation Map

- [docs/chrome-extension-setup.md](docs/chrome-extension-setup.md): canonical
  extension install, native host setup, Browser Context readiness, permission
  recovery, and bridge diagnostics.
- [docs/product-readiness-matrix.md](docs/product-readiness-matrix.md):
  current Repair Gate product boundary and readiness matrix.

## Current Scope

- Floating desktop companion with active and quiet modes.
- Bundled manifest-driven black-cat pixel pet skin.
- App-agnostic macOS helper primitives for app listing, app activation,
  screenshots/OCR, clicks, drags, scrolls, text input, hotkeys, and key presses.
- Target-specific adapters for validated routes: Ghostty terminal turns, Chrome
  page observation/actions, Finder file operations, and tmux supervision.
- App policy, risk gates, and explicit approval for risky or mutating actions.
- Local-only execution; the helper does not send screenshots or command output
  to remote services by itself.

## macOS Permissions

Computer Use needs two system permissions:

- **Screen Recording**: allows screenshots of the desktop or target window.
- **Accessibility**: allows synthetic clicks, typing, key presses, and window
  focus changes.

Grant them to the compiled `skfiy.app` bundle used for local validation. The
pet settings panel shows current permission state and links to System Settings.

Press `Escape` while the pet has focus, or `Control+Option+Shift+Escape`
globally, to stop the current task turn.

## Background Agent

The pet opens the Background Agent. The agent can answer, clarify, refuse, or
ask skfiy to run a desktop-control intent. Computer Use is not a competing mode;
it is the permissioned tool layer the agent calls for app control.

By default the Background Agent uses Codex through `codex exec`. Configure a
provider explicitly when testing another CLI:

- `SKFIY_ASSISTANT_AGENT=codex` to route pet chat through `codex exec`.
- `SKFIY_ASSISTANT_AGENT=claude-code` to route pet chat through `claude --print`.
- `SKFIY_ASSISTANT_AGENT=hermes` to route pet chat through bounded Hermes chat.
- `SKFIY_CODEX_BIN=/path/to/codex`, `SKFIY_CLAUDE_CODE_BIN=/path/to/claude`, or
  `SKFIY_HERMES_BIN=/path/to/hermes` when the binaries are not on the app's
  launch `PATH`.
- `SKFIY_ASSISTANT_AGENT_CWD=/some/workdir` to choose the agent working
  directory.
- `SKFIY_ASSISTANT_AGENT_TIMEOUT_MS=45000` to tune the bounded response wait.

CLI providers are bounded, non-interactive answerers with the skfiy identity
prompt injected. Providers must not execute desktop actions directly from pet
chat; explicit app-control intents are checked and executed by skfiy Computer
Use orchestrators. Readiness only becomes `chat-ready` after a bounded dry-run
chat response; auth, quota, or permission failures stay typed blockers.

## Safety Model

For local pet and Computer Use validation, skfiy defaults to bypassing the
per-turn app policy and risk approval pause so testers do not need to approve
every action.
Set `SKFIY_BYPASS_APPROVAL=0`, `false`, `strict`, or `ask` before launching the
packaged app to restore explicit approval prompts for safety validation. This
does not bypass macOS Screen Recording or Accessibility.

## Operator CLI and Dashboard

The product runtime is the compiled app bundle plus packaged CLI:
`dist/skfiy.app` owns the macOS permission identity, and `dist/skfiy` is the
operator command shipped beside it. Source-tree launchers are development
helpers only.

The local dashboard is an audit plane, not the primary pet UI. It binds to
`127.0.0.1`, keeps tokens out of stdout by default, and first answers: can
skfiy chat, can it see the current browser page, and is anything waiting on the
user. Runtime and recovery detail stays secondary.

`skfiy status`, `skfiy doctor`, and Dashboard current state are based on live
runtime, permission, provider, dashboard, extension, and read-only money-run
state. Stale or blocked state stays typed rather than becoming a generic
failure.

The Chrome extension path is an enhanced Browser Context and browser-control
channel, not a replacement for OS Accessibility or Screen Recording. The MV3
adapter separates host policy, Chrome optional site permission, content-script
state, and capture permission. For install and recovery details, see
[docs/chrome-extension-setup.md](docs/chrome-extension-setup.md).

```bash
./dist/skfiy status --json
./dist/skfiy doctor --json
./dist/skfiy dashboard --no-open --port 0 --json
./dist/skfiy chrome extension-info --json
```

Use `./dist/skfiy doctor --json --extension-id <id>` before real desktop tests;
add `--dashboard-url <url>` only when overriding dashboard auto-discovery.

## Development

Use `AGENTS.md` and the active Repair Gate plan as the workflow contract.

```bash
npm install
npm run typecheck
npm test -- --run
npm run build
```

For renderer iteration, run `npm run dev:renderer`, then launch the built main
process in another terminal with `npm run dev:electron`.

The Electron UI and TypeScript core are testable without granting macOS
permissions. The Swift helper requires macOS and may trigger permission prompts
when used against the real desktop.
