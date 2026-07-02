# Chrome Extension Setup

Use this guide when manually installing the unpacked Browser Context adapter for
local validation.

## Installed Pieces

- Extension source: `chrome-extension/`
- Native host name: `com.sskift.skfiy`
- Packaged native host executable: `dist/skfiy`
- Native host manifest:
  `~/Library/Application Support/<Chrome app>/NativeMessagingHosts/com.sskift.skfiy.json`
- Extension heartbeat:
  `~/Library/Application Support/skfiy/chrome-extension-connection.json`
- Host policy:
  `~/Library/Application Support/skfiy/chrome-host-policy.json`

The extension keeps `host_permissions` empty and requests site access through
optional host permissions. Browser Context is an enhancement channel for Chrome;
it does not replace macOS Accessibility or Screen Recording for Computer Use.

## Install

Build the app and CLI:

```bash
npm run build
```

Print the extension path and manifest summary:

```bash
./dist/skfiy chrome extension-info --json
```

Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and
select `chrome-extension/`. Copy the generated 32-character extension id.

Register the native host for that id:

```bash
./dist/skfiy chrome install-host --extension-id <extension-id>
```

Check the bridge:

```bash
./dist/skfiy chrome status --extension-id <extension-id>
```

If `nativeHost.state` is `missing`, reinstall the host. If it is `mismatched`,
`invalid`, or `cli-missing`, rebuild and reinstall:

```bash
npm run build
./dist/skfiy chrome install-host --extension-id <extension-id>
```

## Current Tab Readiness

Browser Context is ready only when all four checks pass:

- host policy allows the current host;
- Chrome optional host permission is granted;
- the content script is loaded in the target tab;
- screenshot/capture permission is granted when capture is needed.

Allow a host for the current turn:

```bash
./dist/skfiy chrome policy set --host example.com --action allow-current-turn
```

If optional host permission or capture permission is missing, use the extension
popup on the target tab, or open Dashboard > Browser > Open access page. The
access page keeps the original tab id in `skfiyTargetTabId`, so it does not
replace the page being diagnosed.

Browser Context sends only bounded current-tab URL, title, timestamp, state, and
visible text to the Background Agent prompt. When blocked, stale, or missing,
chat continues without page text and CLI/Dashboard show the typed next action.

## Reload During Development

For normal source edits, use the popup's **Reload extension** button. For CLI
validation against a real tab:

```bash
./dist/skfiy chrome reload-extension \
  --extension-id <id> \
  --target-tab-id <chrome-tab-id>
```

The command prefers extension-context reload. Any desktop fallback reports a
typed blocker when the display is locked or focus-stealing control is disabled.

If Chrome keeps an old service worker alive, reload the extension card in
`chrome://extensions`, then rerun:

```bash
./dist/skfiy chrome tabs --extension-id <id> --json
```

## Diagnostics

Run:

```bash
./dist/skfiy doctor --json --extension-id <extension-id>
```

The Chrome section separates native host manifest, extension heartbeat, host
policy, content-script state, optional host permission, and capture permission.

## Reset

Remove the native host manifest:

```bash
./dist/skfiy chrome uninstall-host --extension-id <extension-id>
```

Reset host policy:

```bash
./dist/skfiy chrome policy reset
```

Reload the extension and reinstall the native host if the extension id changed.
