# Chrome Extension Setup

Manual Browser Context setup uses:

- extension source: `chrome-extension/`
- native host executable: `dist/skfiy`
- native host name: `com.sskift.skfiy`
- native host manifest:
  `~/Library/Application Support/<Chrome app>/NativeMessagingHosts/com.sskift.skfiy.json`
- extension heartbeat:
  `~/Library/Application Support/skfiy/chrome-extension-connection.json`
- host policy:
  `~/Library/Application Support/skfiy/chrome-host-policy.json`

The extension keeps `host_permissions` empty and requests site access through
optional host permissions. Browser Context does not replace macOS Accessibility
or Screen Recording.

## Install

```bash
npm run build
./dist/skfiy chrome extension-info --json
```

Load `chrome-extension/` from `chrome://extensions`, copy the generated extension
id, then register the native host:

```bash
./dist/skfiy chrome install-host --extension-id <extension-id>
./dist/skfiy chrome status --extension-id <extension-id>
```

If native host status is `missing`, `mismatched`, `invalid`, or `cli-missing`,
rebuild and reinstall the host.

## Current Tab

Browser Context is ready when host policy, optional host permission,
content-script state, and capture permission are ready for the target tab.

```bash
./dist/skfiy chrome policy set --host example.com --action allow-current-turn
./dist/skfiy doctor --json --extension-id <extension-id>
```

Use the extension popup on the target tab, or Dashboard > Browser > Open access
page, when optional host or capture permission is missing.

## Reset

```bash
./dist/skfiy chrome uninstall-host --extension-id <extension-id>
./dist/skfiy chrome policy reset
```

Reload the extension card and reinstall the native host if the extension id
changed.
