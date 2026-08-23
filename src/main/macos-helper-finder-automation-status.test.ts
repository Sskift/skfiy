import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const helperSource = readFileSync(path.join(
  process.cwd(),
  "macos-helper",
  "Sources",
  "skfiy-helper",
  "main.swift"
), "utf8");

function readFunctionSource(name: string, nextName: string): string {
  const start = helperSource.indexOf(`func ${name}`);
  const end = helperSource.indexOf(`func ${nextName}`, start + 1);

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return helperSource.slice(start, end);
}

describe("macOS helper Finder Automation status", () => {
  it("uses the official no-prompt Apple Events permission probe", () => {
    const source = readFunctionSource(
      "readFinderAutomationStatus",
      "handleFinderAutomationStatus"
    );

    expect(source).toContain("AEDeterminePermissionToAutomateTarget");
    expect(source).toContain('let finderBundleIdentifier = "com.apple.finder"');
    expect(source).toContain("NSRunningApplication.runningApplications");
    expect(source).toContain("guard finderRunning");
    expect(source).toContain("typeApplicationBundleID");
    expect(source).toContain("let askUserIfNeeded = false");
    expect(source).toContain("typeWildCard");
    expect(source).toContain("askUserIfNeeded");
    expect(source).toContain("errAEEventNotPermitted");
    expect(source).toContain("errAEEventWouldRequireUserConsent");
  });

  it("does not send AppleScript, activate or open Finder, prompt, or write files", () => {
    const source = readFunctionSource(
      "readFinderAutomationStatus",
      "handleFinderAutomationStatus"
    );

    expect(source).not.toContain("NSAppleScript");
    expect(source).not.toContain("AESend");
    expect(source).not.toContain("executeAndReturnError");
    expect(source).not.toContain("activate");
    expect(source).not.toContain("NSWorkspace.shared.open");
    expect(source).not.toContain("FileManager");
    expect(source).not.toContain("write(");
    expect(source).not.toContain("askUserIfNeeded = true");
  });

  it("exposes one argument-free command with bounded typed output", () => {
    const handler = readFunctionSource(
      "handleFinderAutomationStatus",
      "handleOpenPermissionSettings"
    );

    expect(helperSource).toContain('"finder-automation-status"');
    expect(helperSource).toContain('case "finder-automation-status":');
    expect(helperSource).toContain(
      "succeed(command: commandName, data: try handleFinderAutomationStatus(arguments))"
    );
    expect(helperSource).toContain("struct FinderAutomationStatusPayload: Encodable");
    expect(handler).toContain("parseOptions(arguments, allowed: [])");
    expect(handler).toContain("readFinderAutomationStatus()");
    expect(helperSource).toContain('case .granted: return "granted"');
    expect(helperSource).toContain('case .denied: return "denied"');
    expect(helperSource).toContain('case .notDetermined: return "not-determined"');
    expect(helperSource).toContain('case .unknown: return "unknown"');
  });
});
