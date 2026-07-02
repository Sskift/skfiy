# Chrome Extension Setup And Diagnostics

This guide is for a local skfiy operator who wants to install the unpacked
Chrome adapter, register the Native Messaging host, and confirm that the current
tab is ready for skfiy browser control.

## What Gets Installed

- Extension source: `chrome-extension/`
- Extension manifest: `chrome-extension/manifest.json`
- Native host name: `com.sskift.skfiy`
- Packaged native host executable: `dist/skfiy`
- Chrome Native Messaging manifest for Google Chrome:
  `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json`
- Chrome Native Messaging manifest for Chromium validation:
  `~/Library/Application Support/Chromium/NativeMessagingHosts/com.sskift.skfiy.json`
- Extension heartbeat:
  `~/Library/Application Support/skfiy/chrome-extension-connection.json`
- Host policy:
  `~/Library/Application Support/skfiy/chrome-host-policy.json`

The extension uses Manifest V3, `nativeMessaging`, `activeTab`, `scripting`,
`storage`, `tabs`, and `downloads`. It keeps `host_permissions` empty and uses
optional `http://*/*` and `https://*/*` permissions, so skfiy can ask for a host
before page observation or actions run.

The extension is a browser-control enhancement channel. It gives skfiy
structured access to Chrome-specific surfaces such as the current tab, DOM
readiness, safe page actions, visible-tab screenshots, downloads metadata, and
Native Messaging host policy. It does not replace the OS Computer Use path:
non-browser apps, window management, global screenshots, pointer/keyboard input,
and cross-app workflows still require macOS Accessibility and Screen Recording
through the packaged app/helper.

## Install The Extension

1. Build the packaged app and CLI:

```bash
npm run build
```

2. Print the local extension path, manifest summary, and follow-up commands:

```bash
./dist/skfiy chrome extension-info --json
```

3. Open Chromium for validation, or Chrome for Testing for automated unpacked
   smoke. Use branded Chrome only when explicitly testing a manually installed
   extension in that browser.

4. Go to `chrome://extensions`, enable Developer mode, choose **Load unpacked**,
   and select the repository's `chrome-extension/` folder.

5. Copy the 32-character extension id from the extension card. Use that exact id
   in all native-host commands. If you reload the unpacked extension from a
   different path and Chrome assigns a new id, reinstall the native host.

Automated smoke loading with `--load-extension` should use Chromium first, then
Chrome for Testing. Branded Google Chrome 137+ can block that flag, and
`smoke:chrome` reports this as `branded_chrome_load_extension_removed` with the
recommended browser.

## Install The Native Messaging Host

Register the packaged `dist/skfiy` binary for the extension id:

```bash
./dist/skfiy chrome install-host --extension-id <extension-id>
```

Check the installed manifest:

```bash
./dist/skfiy chrome status --extension-id <extension-id>
```

A healthy manifest reports `nativeHost.state: installed` with the expected
`chrome-extension://<extension-id>/` origin. If `nativeHost.state` is `missing`,
run `chrome install-host`. If it is `mismatched`, `invalid`, or `cli-missing`,
rebuild and reinstall:

```bash
npm run build
./dist/skfiy chrome install-host --extension-id <extension-id>
```

The manifest must point at an absolute `dist/skfiy` path and include the loaded
extension origin in `allowed_origins`.

## Confirm The Bridge

Open the extension popup and click **Refresh host policy** to sync local policy,
or **Observe current page** to collect the current tab and send Browser Context
state through the installed Native Messaging host. A healthy popup shows the
bridge connected, policy synced, launch origin matching the extension id, and no
last error. The same native-message exchange writes the heartbeat file:

```bash
cat "$HOME/Library/Application Support/skfiy/chrome-extension-connection.json"
```

`./dist/skfiy chrome status --extension-id <extension-id>` classifies this as
`extension.liveConnection: connected`, `stale`, `unknown`, or `invalid`.
Heartbeat state is fresh for five minutes. A stale or unknown heartbeat means
the native host may be installed but the extension has not talked to it recently.

## Development Reload

After the first **Load unpacked** install, use the popup's **Reload extension**
button for ordinary source edits. For CLI validation against a real tab, pass
the tab id:

```bash
./dist/skfiy chrome reload-extension \
  --extension-id <id> \
  --target-tab-id <chrome-tab-id>
```

The command tries extension-context reload before any desktop fallback. The
desktop fallback requires an unlocked display for OCR/click control and reports
a typed blocker when unavailable. Missing site access after reload remains
`chrome_host_permission_missing` until the operator grants Chrome optional
permission for that origin.

If Chrome keeps an older MV3 service worker active, reload the extension card in
`chrome://extensions`, then rerun:

```bash
./dist/skfiy chrome tabs --extension-id <id> --json
```

`chrome tabs` reports this as `extension-registration-stale`; `chrome
reload-extension` reports `extension-card-reload-required`. Do not bypass
Chrome's extension security model with private browser files or unsupported
automation.

## Check Current Tab Readiness

For a normal `http:` or `https:` page, Browser Context is ready only when skfiy
host policy allows the host, Chrome optional site permission is granted, and the
content-script session is loaded. If the host policy blocks the page, approve
the host in skfiy or add a temporary policy entry:

```bash
./dist/skfiy chrome policy set --host example.com --action allow-current-turn
```

If `Host permission` says `Missing optional Chrome host permission`, open the
skfiy extension popup on the current tab and click **Grant ... and observe**.
From the local Dashboard, the Browser Context checklist can also open a
target-tab recovery page with **Open access page**. That page keeps diagnostics
and the Grant button pointed at the original Chrome tab through
`skfiyTargetTabId`, so the extension page itself does not become the page being
diagnosed.

Screenshot capture is separate from DOM actions. Current-site permission is not
capture permission; health/status can show DOM actions ready while screenshot is
blocked with `chrome-capture-permission-missing`. On `chrome://`, `file://`,
extension pages, or other non-HTTP pages, structured page actions may remain
unavailable.

## Pet Agent Page Context

The pet's Background Agent can receive bounded Browser Context from the Chrome
extension when the current tab is an `http` or `https` page and pageControl has
observed it through the Native Messaging bridge.

Browser Context readiness is separate from both pet chat and screenshot
readiness. The skfiy host policy must allow the current host, and Chrome's
optional host permission must be granted for that site before the extension can
collect current-tab DOM text. Screenshot capture can still be blocked while DOM
observation and page actions are ready.

When Browser Context is ready, the agent prompt receives the current page URL,
title, observed timestamp, state, and a bounded visible-text excerpt. When it is
blocked, stale, missing, or unavailable, pet chat continues without page text and
the dashboard reports the typed state, blocker reason, and next action.

For machine probes, the background worker and content script both respond to the
read-only `skfiy.page_control.health` message. The response includes the
page-control protocol name, manifest/permission model, `content-script.js`
wire-up, current readiness, blockers, and next action. This health check never
calls `chrome.permissions.request`; missing site access remains a typed blocker
until the operator grants it.

## Readiness Snapshots

Use `doctor` before a real desktop test:

```bash
./dist/skfiy doctor --json --extension-id <extension-id>
```

The Chrome section combines:

- native host manifest status,
- extension adapter state and live heartbeat,
- host-policy file status,
- dashboard Chrome host-policy API reachability when `--dashboard-url` is also
  provided.

`readiness.checks.extension.ready` is true only when the native host is
installed and the extension heartbeat is connected.

For the product smoke check, run:

```bash
npm run smoke:chrome -- --extension-chrome-app "Chromium"
```

The smoke prints a compact `result`. Its internal checks still verify that the
MV3 extension sent a Native Messaging frame to `dist/skfiy`, the host responded,
the heartbeat file matches the loaded `chrome-extension://.../` origin, and the
read-only `skfiy.page_control.health` protocol is available when the extension
lane runs.

## Chromium Validation

Use Chromium and a disposable `http://127.0.0.1` or `https://` page for Chrome
smoke validation. Install the Native Messaging host for that local extension id,
grant site access for the disposable host, approve the skfiy host policy, and
run:

```bash
npm run smoke:chrome -- --app dist/skfiy.app --extension-id <extension-id> --extension-chrome-app "Chromium"
```

Add `--require-passed` only after the active tab is safe to observe and receive
page actions. Do not run this path against the user's primary branded Chrome
profile unless that browser is the explicit target.

## Common Blockers

- Setup: missing extension id, missing/mismatched native host, or wrong browser
  profile. Install the host for the active extension id and use Chromium for
  disposable smoke validation.
- Bridge: no live heartbeat or stale MV3 service worker. Refresh from the popup
  or reload the extension card, then rerun `chrome status` or `chrome tabs`.
- Browser Context: host policy, optional site permission, content-script, and
  capture permission are separate blockers. DOM actions can be ready while
  screenshot remains blocked.
- Desktop fallback: locked display, sleeping display, `loginwindow`, missing
  Screen Recording, or missing Accessibility blocks screenshot/pointer fallback.
- Page safety: login, password, one-time code, token, API key, and payment
  fields should pause instead of receiving automated input.
- Branded Chrome automation: use Chromium or Chrome for Testing when
  `smoke:chrome` reports `branded_chrome_load_extension_removed`.

## Reset

Uninstall only the Native Messaging manifest:

```bash
./dist/skfiy chrome uninstall-host --extension-id <extension-id>
```

Reset skfiy's host policy to ask by default:

```bash
./dist/skfiy chrome policy reset
```

Then reload the extension from `chrome://extensions` and reinstall the native
host if the extension id changed.
