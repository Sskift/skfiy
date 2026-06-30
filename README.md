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
new route has an adapter contract, policy checks, and packaged smoke output.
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

Use the short git commit in local artifact file names. For the current machine,
Finder Automation has passed with the compiled `skfiy.app` identity; if a future
Finder smoke blocks, classify the artifact by domain instead of treating every
Finder failure as an Automation grant problem.

- UI permission and pet drag smoke: passed,
  `.skfiy-smoke/ui-<commit>.json`.
- Ghostty terminal-adapter smoke: passed,
  `.skfiy-smoke/ghostty-<commit>.json`.
- Chromium/Chrome Computer Use smoke: passed,
  `.skfiy-smoke/chrome-<commit>.json`.
- Binary CLI command matrix smoke: repeatable product gate,
  `.skfiy-smoke/cli-<commit>.json`.
- Dashboard CLI smoke: repeatable product gate,
  `.skfiy-smoke/dashboard-<commit>.json`.
- Background Agent provider readiness smoke: real binary/version/dry-run probe
  or typed blocker per Codex, Claude Code, and Hermes,
  `.skfiy-smoke/provider-readiness-<commit>.json`.
- Codex plugin MCP smoke: packaged CLI product gate,
  `.skfiy-smoke/codex-plugin-<commit>.json`.
- Long-horizon `money-run` tmux supervision smoke: passed,
  `.skfiy-smoke/money-run-<commit>.json`.
- Finder item drag/drop smoke: passed for the Automation grant path,
  `.skfiy-smoke/finder-automation-granted-passed.json`.

Finder desktop-session blockers are separate from Screen Recording,
Accessibility, and Finder Automation. If the artifact reports
`com.apple.loginwindow` or display sleep, unlock the Mac and keep the display
awake first; if it reports an Automation blocker, grant the compiled
`skfiy.app` permission to control Finder and rerun:

```bash
npm run smoke:finder -- --app dist/skfiy.app --item-drag-drop --require-passed --output .skfiy-smoke/finder-<commit>.json
```

Smoke outputs are local debugging artifacts, not a release proof chain. Keep
only the current artifacts needed to debug a failing route; old
smoke output, `.DS_Store`, and helper build caches can be deleted locally.

## Documentation Map

- [docs/README.md](docs/README.md): repository documentation index, archive
  policy, and local artifact cleanup rules.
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

Import a local origin image exported from an authorized source:

```bash
./dist/skfiy skin import \
  --source ~/Downloads/luoxiaohei-origin.png \
  --slug luoxiaohei-local \
  --display-name "Luo Xiaohei local" \
  --license-source canva-local \
  --json
```

This copies the image into:

```text
~/Library/Application Support/skfiy/skins/luoxiaohei-local/
```

and writes `skin.pet.json` with `redistribution: "local-only"` metadata. The
importer supports PNG, GIF, WebP, SVG, and JPEG. GIF/WebP sources can stay as
native animated raster skins; sprite atlases remain available for frame-mapped
skins.

A skin is a `.pet.json` manifest plus an atlas image:

```json
{
  "displayName": "licensed local cat",
  "slug": "licensed-local-cat",
  "asset": "file:///Users/me/Library/Application%20Support/skfiy/skins/cat/atlas.png",
  "frameWidth": 192,
  "frameHeight": 208,
  "columns": 8,
  "rows": 9,
  "rendering": {
    "mode": "sprite-atlas",
    "ambientMotion": true,
    "failureShake": true
  },
  "layout": {
    "hitboxWidth": 166,
    "hitboxHeight": 184,
    "visualScale": 0.82
  },
  "states": {
    "idle": { "row": 0, "frames": 6, "frameMs": 170 }
  }
}
```

Every skin must define all renderer states: `idle`, `running-right`,
`running-left`, `waving`, `jumping`, `failed`, `waiting`, `running`, and
`review`. `rendering.ambientMotion` and `rendering.failureShake` control the
extra CSS bob/shake layer; animated source art can disable both so only the
image's own frames move. `layout.hitboxWidth` and `layout.hitboxHeight` should
match the visible cropped bounds, not the original transparent square canvas,
so click and drag feel attached to the pet. During local prototype work, a
custom manifest can also be stored in
`localStorage` under `skfiy.petSkin.customManifest`, with
`skfiy.petSkin.selectedId` set to the same slug. The packaged-product path is
the `skin import` command above, because it keeps user-provided art outside git
and outside public release assets.

For the Luo Xiaohei direction, use only official or otherwise licensed images in
private/local skin packs; do not commit those assets to this public repository
or include them in release artifacts without permission. The best crop target is
the cat-form, avatar/sticker-like pose: full ears visible, tail included when it
does not make the figure too wide, alpha/flat background preferred, bottom
center aligned, and padded by roughly 12-16% after trimming transparent or flat
background bounds. For animated raster skins, crop the exported GIF/WebP to the
union of visible alpha across all frames and set the manifest hitbox to that
cropped size. For atlas skins, export a consistent 8-by-9 atlas at 192x208 per
frame so the existing animation mapping can drive idle, run, wave, jump,
failed, waiting, running, and review states.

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
`127.0.0.1`, keeps tokens out of stdout by default, and exposes runtime health,
permissions, current turn, replay, smoke output, extension state, and
long-horizon supervision. Its first screen is an operator workspace for
Background Agent provider readiness, Browser Context, Computer Use tool status,
permission actions, and build/smoke status; the graph is an auxiliary status
view, not the homepage center. The extension state currently includes packaged CLI
Native Messaging host manifest status plus the latest local extension
heartbeat from `chrome-extension-connection.json`. The dashboard also exposes
`/api/chrome-host-policy` so local operator flows can show, set, and reset the
same Chrome host policy used by the CLI and MV3 native-host bridge.
`smoke:dashboard` seeds an isolated `runtime-snapshot.json` fixture and requires
`/snapshot.json` to expose real `currentTurn` and `replay` fields from that
runtime snapshot before dashboard status can pass. Runtime snapshots include
bounded approval/stop state, latest action, latest verification, latest
screenshot, timeline tail, and replay summaries so the dashboard can inspect the
current Computer Use turn without reading raw task internals.

`skfiy status --json` includes a top-level `readiness` summary for runtime,
dashboard, extension, and `money-run`. It also performs a read-only tmux probe of
`money-run` and reports `mutatesSession: false`, so dashboards and plugin
adapters can show long-horizon readiness without controlling the session.
`skfiy dashboard --json` returns the loopback URL, server PID, auth/update
metadata, event-store contract, and matching descriptor in one token-free
launcher response. It also writes
`~/Library/Application Support/skfiy/dashboard-server.json`, so
`skfiy status --json` and `skfiy doctor --json` can auto-discover the current
dashboard, verify the recorded PID, and probe the descriptor plus
`/api/chrome-host-policy` without requiring `--dashboard-url`. The descriptor
also records a build identity. A reachable loopback dashboard with a mismatched
build identity is `stale-dashboard-build-mismatch`, not ready.

Dashboard alerts now use stable blocker codes for locked `loginwindow` sessions,
display sleep, missing TCC grants, stale Chrome extension heartbeats, stale smoke
output, stale dashboard builds, release drift, Browser Context host-policy or
Chrome optional-permission blockers, Background Agent auth blockers, and
money-run panes that need operator attention. The dashboard also reads the
latest Finder smoke artifact so a desktop-preflight blocker such as
`com.apple.loginwindow` is shown as `finder-automation-unproven` instead of
being misread as a Finder Automation grant failure. The dashboard shell groups
those alerts into Desktop session, Permissions, Chrome bridge, Smoke status,
Release drift, and Runtime snapshot bands so operators see the failing domain
before opening raw JSON.

Automation monitors are skfiy-owned app-process schedulers. Dashboard
`run-now` calls are bounded, read-only one-shots and report
`mutatesSession: false`; they do not prove that a background scheduler is still
running. Monitor rows include scheduler state, last check, next check, last
result, observed tmux session, and session-mutation status. If persisted state
says the last result was observing but the app-process scheduler is inactive,
the Dashboard and CLI must report the monitor as scheduler-inactive instead of
currently observing.

The Chrome smoke now also records `installedExtensionRun`; on this machine it is
a known blocker because branded `Google Chrome` 146 no longer honors automated
`--load-extension` unpacked extension loading, so `smoke:chrome` now auto-prefers
Google Chrome for Testing or Chromium for the installed-extension proof when
either app is available. Use `--extension-chrome-app <name>` to force that
browser; otherwise the live extension path remains a clear environment blocker
on machines with only branded Chrome. The MV3 extension status response exposes
extension version, capabilities, Native Messaging policy sync state, host-policy
entry counts, native bridge state, native launch origin, message type, and the
latest native-host error for popup and smoke diagnostics. The native-host status
also reports expected vs installed `allowed_origins`, missing extension ids, and
manifest mismatch fields so a stale Chrome extension id is diagnosable without
opening the manifest by hand. When skfiy host policy allows a Chrome host, the
MV3 adapter still checks Chrome's optional host permission before injecting the
content script; missing permission returns a typed
`chrome_host_permission_missing` blocker instead of silently requesting
permission.
The extension diagnostics now include `pageControl` readiness from both the
content script and background service worker: active tab state, host policy,
Chrome host permission, content-script loaded state, screenshot availability,
DOM action availability, click/fill/submit/scroll capabilities, page safety, and
sensitive pause.
The MV3 worker also exposes a read-only `skfiy.page_control.health` protocol so
`smoke:chrome` can prove the extension's manifest permissions, content-script
file, optional host-permission model, and page-control readiness without
requesting broader site access.
`smoke:chrome` now also requires `nativeHostBridgeRun.result: passed` from the
packaged `dist/skfiy -> Chrome Native Messaging heartbeat` path before Chrome
browser-control output can count as passed, and installed-extension output
must show that the native host responded for the same `chrome-extension://.../`
origin reported by the loaded adapter. It also records
`installedExtensionRun.pageControlHealth`, `readinessSnapshot`, `blockers`, and
`remediation`; when branded Chrome prevents automated unpacked loading, the
artifact stays typed as `branded_chrome_load_extension_removed` and recommends
Chrome for Testing or Chromium. The same artifact writes a top-level
`pageControl` readiness object, including unavailable/browser-blocker status
when the worker cannot be probed.
The extension path is an enhanced browser-control channel, not a replacement for
OS Accessibility or Screen Recording: Chrome can provide structured DOM,
current-tab, screenshot, download, and host-policy status, while arbitrary app
control still needs the desktop Computer Use layer for app activation, windows,
global screenshots, pointer/keyboard actions, and non-browser UI.
For manual extension install, Native Messaging manifest setup, heartbeat checks,
current-tab readiness, and blocker triage, see
[docs/chrome-extension-setup.md](docs/chrome-extension-setup.md).
`./dist/skfiy chrome extension-info --json` prints the local unpacked extension
path, manifest summary, Chrome Extension Manager handoff steps, and copyable
`chrome install-host` / `chrome status` commands for the extension id Chrome
shows after loading.
`./dist/skfiy chrome reload-extension --extension-id <id> --target-tab-id <tab>`
clicks the unpacked-extension reload control through desktop Computer Use, then
opens the extension wake page with `skfiyTargetTabId` so the popup heartbeat
observes that real Chrome tab instead of the popup itself. If Chrome reports
`chrome_host_permission_missing`, the extension popup shows **Grant site access**;
that Chrome permission prompt still requires an explicit user approval.

```bash
./dist/skfiy status --json
./dist/skfiy doctor --json
./dist/skfiy dashboard --no-open --port 0 --json
./dist/skfiy chrome extension-info --json
./dist/skfiy mcp serve --stdio
./dist/skfiy smoke money-run --output .skfiy-smoke/money-run.json --json
```

Use `./dist/skfiy doctor --json --extension-id <id>` before real desktop tests;
add `--dashboard-url <url>` only when you want to override the auto-discovered
local dashboard. The doctor output includes a `preflight` block with
the packaged app/helper/CLI paths, code-signature state, dashboard descriptor
and Chrome host-policy API reachability, Chrome extension/native-host state, and
the user-level Chrome host policy file path. It also includes
`preflight.finder.latestSmoke` and `preflight.finder.automation`, derived from
the newest `.skfiy-smoke/finder*.json` artifact, so locked/asleep desktop
preflight blockers are separated from real Automation permission blockers.
`status`, `doctor`, and `chrome status` also expose
`extension.capabilities.pageSafety` plus `extension.pageSafety` /
`preflight.chrome.pageSafety` status so automation can verify the Native
Messaging, ask-by-default host policy, and recent `skfiy.page.observe` heartbeat
needed for Chrome page-safety. They now also expose structured
`extension.pageControl` / `preflight.chrome.pageControl` readiness, including
whether page control is ready, policy/permission blocked, or not yet probed.
`skfiy status --json` also includes a status block for CLI-only operator
checks: packaged app/CLI/helper readiness, `extension.pageControl`, the current
runtime snapshot turn summary from `runtime-snapshot.json`, and the newest
dashboard smoke artifact summary from `.skfiy-smoke/dashboard*.json`. If the app
has written `runtime-turn-marker.json` but `runtime-snapshot.json` is missing or
older than the turn marker, the CLI reports `missing-after-turn` or
`stale-after-turn` with marker age/path status instead of calling the machine a
clean `freshInstall`. Running `skfiy status` without `--json` prints the same
high-signal readiness fields as a stable short text summary.

`plugins/skfiy/.mcp.json` points Codex at the installed `skfiy mcp serve
--stdio` command. The Codex plugin is an adapter to the installed product, not a
runtime replacement; desktop control still goes through skfiy's app policy,
permission preflight, approval prompts, and replay state. `smoke:codex-plugin`
copies the scaffold into `.skfiy-plugin-install/` for staged marketplace proof,
reads the installed `.mcp.json`, resolves `command: "skfiy"` through a temporary
`PATH` to `dist/skfiy`, then runs the real Codex CLI in an isolated `CODEX_HOME`
to install `skfiy@skfiy-local` into `plugins/cache/skfiy-local/skfiy/<version>/`
and verifies MCP status from that cached copy. The smoke removes the temporary
Codex home and does not mutate the user's global Codex marketplace. Pass
`--extension-id <id>` to the smoke when you want the MCP `skfiy.status` call to
also prove the packaged CLI can read Chrome Native Messaging and
extension-adapter state for that browser bridge. That bridge proof now requires
structured `extension.pageControl` readiness, so Codex plugin consumers can
distinguish ready page control, policy/permission blockers, and a not-yet-probed
extension session.

## Development

skfiy has a mandatory workflow contract for user-facing tests:
[docs/development-workflow.md](docs/development-workflow.md).

Important: `npm start`, Vite, direct Electron launches, `tmux`, and shell
background processes are development-only. A user-visible demo must run from a
compiled macOS app bundle with a stable permission identity.

```bash
npm install
npm test -- --run
npm run typecheck
npm run build
./dist/skfiy commands --json
./dist/skfiy status --json
./dist/skfiy doctor --json
npm run smoke:desktop-session -- --output .skfiy-smoke/desktop-session.json
npm run smoke:ui -- --output .skfiy-smoke/ui-permission-onboarding.json
npm run smoke:ghostty -- --matrix --output .skfiy-smoke/ghostty-matrix.json
npm run smoke:chrome -- --output .skfiy-smoke/chrome-page.json
npm run smoke:cli:basic -- --output .skfiy-smoke/cli-basic.json
npm run smoke:cli -- --output .skfiy-smoke/cli-command-matrix.json
npm run smoke:dashboard -- --output .skfiy-smoke/dashboard.json
npm run smoke:codex-plugin -- --output .skfiy-smoke/codex-plugin.json
npm run smoke:finder -- --item-drag-drop --output .skfiy-smoke/finder-item-drag-drop.json
npm run smoke:money-run -- --json-output .skfiy-smoke/money-run-supervision.json
```

The UI smoke uses the compiled app bundle, drags the real desktop pet upward,
checks the native window bounds changed, verifies the post-drag click is
suppressed, and then clicks the pet to capture permission onboarding status.
The dashboard smoke launches the compiled CLI dashboard with an isolated HOME,
then runs the compiled CLI again as `skfiy status --json` without
`--dashboard-url`; passing status requires status to auto-discover the
dashboard from `dashboard-server.json` and match the dashboard URL, PID, state
path, readiness, and Chrome host-policy API probe.

Run `smoke:desktop-session` before Computer Use product smokes when the machine
has just been unlocked or permission state looks inconsistent. It records the
packaged helper's display sleep state, active app, and a screenshot black-screen
analysis; `blocked` with `mainDisplayAsleep=true`, `com.apple.loginwindow`, or
`isLikelyBlack=true` is an environment blocker, not a missing TCC grant.
Screen Recording and Accessibility are the product blockers for Computer Use;
other helper permission fields are diagnostic unless a future feature explicitly
uses them.

`smoke:money-run` is the first long-horizon supervision smoke for the
post-release field task. By default it launches the compiled `dist/skfiy.app`
with LaunchServices, sends the money-run supervision command through the
renderer/preload/main IPC path, approves the read-only tmux probe, and records
the task events plus the final `tmuxSupervisionReport`. The probes remain
non-mutating: `tmux has-session`, `list-windows`, `list-panes`, and
`capture-pane -p`. Use `--direct-tmux` only for parser diagnostics when you
explicitly want to bypass the app product path.

For renderer iteration, run `npm run dev:renderer`, then launch the built main
process in another terminal with `npm run dev:electron`.

The Electron UI and TypeScript core are testable without granting macOS
permissions. The Swift helper requires macOS and may trigger permission prompts
when used against the real desktop.
