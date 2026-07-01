# skfiy

skfiy is a local-first macOS desktop pet that fronts a Background Agent, with a
packaged CLI, local Dashboard, and app adapters for local experiments. The pet's
primary job is ordinary assistant conversation through a selected provider
(Codex, Claude Code, or Hermes). When the Background Agent explicitly asks
skfiy for desktop control, skfiy turns that bounded intent into a permissioned
Computer Use tool request, checks app policy, permissions, risk, and approval,
and then records replay state.

The final Computer Use goal is broad desktop/app control. Ghostty,
Chromium/Chrome, Finder, and tmux are the verified routes in the current Repair
Gate; app-agnostic desktop primitives remain internal building blocks until a
new route has an adapter contract, policy checks, and quiet validation.
Generic visible-app control remains a staged readiness gap, not a permanent
Computer Use boundary.

The first version keeps the public surface narrow while the control loop is
hardened: the desktop pet opens the Background Agent, app policy gates any
desktop-control intent, Computer Use is a tool the agent can invoke, and task
state remains visible in the floating companion. The pet art is now
manifest-driven and separate from the backend: skfiy first looks for a local
`luoxiaohei-local` skin pack under the user's Application Support directory,
then falls back to bundled original skins when no local origin art has been
imported.

## Current Local Status

Smoke commands are local checks, not release status. Live status comes from
current runtime, permission, provider, dashboard, and extension state.
Provider readiness must come from real binary/version and dry-run probes, or from
typed auth/quota/permission blockers.

Finder desktop-session blockers are separate from Screen Recording,
Accessibility, and Finder Automation. Unlock the Mac for `loginwindow` or display
sleep blockers; grant the compiled `skfiy.app` Finder Automation permission only
for Automation blockers.

## Documentation Map

- [docs/README.md](docs/README.md): repository documentation index, archive
  policy, and local generated-file cleanup rules.
- [docs/development-workflow.md](docs/development-workflow.md): mandatory
  product-path testing contract for user-visible work.
- [docs/chrome-extension-setup.md](docs/chrome-extension-setup.md): canonical
  extension install, native host setup, Browser Context readiness, permission
  recovery, and bridge diagnostics.
Research notes are not a live task source. Keep dated research only while it has
open product value; once a pattern is represented by the active plan,
canonical docs, and tests, delete the note instead of letting it drift.

## MVP Scope

- Floating desktop companion with active and quiet modes.
- Manifest-driven pixel pet skins, with a local `luoxiaohei-local` origin skin
  preferred when installed and the bundled black-cat skin as the fallback.
- App-agnostic macOS helper primitives for app listing, app activation,
  screenshots/OCR, clicks, drags, scrolls, text input, hotkeys, and key presses.
- Target-specific adapters for early fixtures: Ghostty terminal turns, Chrome
  page observation/actions, Finder file operations, and tmux supervision.
- App policy and action risk gates before execution.
- Explicit approval for risky actions or actions that can modify local state.
- Local-only execution. The helper does not send screenshots or command output
  to a remote service by itself.

## Desktop Pet Skins

The desktop pet renderer is intentionally independent from the backend. The
main process emits task status such as `idle`, `executing`, `waiting`, or
`failed`; the renderer maps those states to the selected skin manifest and atlas.
At startup, the packaged app asks the main process for the local
`luoxiaohei-local` skin. If present, that user-owned skin wins. If it is missing
or invalid, the renderer falls back to the bundled original `skfiy-black-cat`
skin.

Use `./dist/skfiy skin import --source <image> --slug <slug> --json` to install
a local-only skin under `~/Library/Application Support/skfiy/skins/`. Keep
user-provided or licensed origin art out of git and out of public release
bundles unless redistribution is explicitly allowed. A skin manifest must define
the renderer states `idle`, `running-right`, `running-left`, `waving`,
`jumping`, `failed`, `waiting`, `running`, and `review`.

## macOS Permissions

The app needs two system permissions before it can execute Computer Use actions:

- **Screen Recording**: allows screenshots of the desktop or target window.
- **Accessibility**: allows synthetic clicks, typing, key presses, and window
  focus changes.

Open **System Settings > Privacy & Security** and grant these permissions to the
compiled `skfiy.app` bundle used for local validation.

Right-click the pet to view Screen Recording and Accessibility status, or to
jump to the matching System Settings pane. skfiy only handles agent requests and
authorized desktop actions; OS-level input methods remain outside the app and
are not skfiy providers or product integrations.

Press `Escape` while the pet has focus, or `Control+Option+Shift+Escape`
globally, to stop the current task turn.

## Background Agent

The pet opens the background agent. The agent can answer, clarify, refuse, or
ask skfiy to run a desktop-control intent. Computer Use is not a competing
mode; it is the permissioned tool layer the agent calls for app control.

By default the Background Agent uses Codex through `codex exec`. Configure the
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

CLI providers are invoked as bounded, non-interactive background answerers with
the skfiy identity prompt injected. Codex runs with a read-only sandbox and
`approval_policy="never"`; Claude Code runs in print mode with tools disabled;
Hermes uses bounded chat settings and must not use `--oneshot` or `--yolo`.
They must not directly execute desktop actions from the pet chat path. Explicit
app-control intents are still admitted by skfiy, checked against app policy, and
executed by skfiy's Computer Use orchestrators.

Provider readiness is deliberately conservative. A discovered binary or version
probe is reported as `version-ok`; only a bounded dry-run chat response is
`chat-ready`. Auth, quota, or permission failures stay typed as provider
blockers so the pet and Dashboard do not imply that a provider can answer when
only the executable was found.

## Safety Model

skfiy treats each Computer Use turn as permissioned app control, with
target-specific risk on top. Terminal control is currently the strictest adapter
because shell commands can mutate the whole machine.

For local pet and Computer Use validation, skfiy defaults to bypassing the
per-turn app policy and risk approval pause so testers do not need to approve
every action.
Set `SKFIY_BYPASS_APPROVAL=0`, `false`, `strict`, or `ask` before launching the
packaged app to restore explicit approval prompts for safety validation. This
does not bypass macOS Screen Recording or Accessibility.

- Read-only commands such as `pwd`, `ls`, `date`, and `whoami` can run without
  an extra approval pause.
- With strict approval enabled, local state changes such as `mkdir demo` pause
  for approval and require the Approve button before execution.
- Destructive, privileged, piped installer, or automation commands such as
  `rm -rf`, `sudo`, `curl ... | sh`, and `osascript` require explicit approval
  in safety validation and should be denied by default in the MVP.

## Operator CLI and Dashboard

The product runtime is the compiled app bundle plus packaged CLI:
`dist/skfiy.app` owns the macOS permission identity, and `dist/skfiy` is the
operator command shipped beside it. Source-tree launchers are development
helpers only.

The local dashboard is an audit plane, not the primary pet UI. It binds to
`127.0.0.1`, keeps tokens out of stdout by default, and its first screen answers
three questions: can skfiy chat, can it see the current browser page, and is
anything waiting on the user. Detailed runtime, replay, Browser Context, Chrome
host-policy, and raw status data live below that first scan.

`skfiy status`, `skfiy doctor`, and Dashboard current state are based on live
runtime, permission, provider, dashboard, extension, and read-only tmux probe
state. Historical smoke JSON is not loaded into current readiness. Stale
dashboard PID/build identity, stale runtime snapshots, stale Chrome heartbeats,
locked sessions, missing TCC grants, Browser Context permission blockers, and
provider auth blockers stay typed rather than becoming generic failures.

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
./dist/skfiy mcp serve --stdio
npm run smoke:money-run -- --direct-tmux
```

Use `./dist/skfiy doctor --json --extension-id <id>` before real desktop tests;
add `--dashboard-url <url>` only when overriding dashboard auto-discovery.
Finder readiness comes from the current macOS permission check rather than
local smoke output.

## Development

skfiy has a mandatory workflow contract for user-facing tests:
[docs/development-workflow.md](docs/development-workflow.md).

Detailed packaged smoke lanes, quiet blockers, and desktop session rules live in
the workflow doc. User-visible validation must run from `dist/skfiy.app`; `npm
start`, Vite, direct Electron, `tmux`, and source-tree launchers are
development-only.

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
