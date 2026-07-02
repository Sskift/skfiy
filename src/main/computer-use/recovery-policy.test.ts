import { describe, expect, it } from "vitest";
import type { DesktopAppState } from "./types";
import { decideAppRecovery } from "./recovery-policy";

const TARGET = {
  bundleId: "com.mitchellh.ghostty",
  pid: 54502,
  marker: "skfiy"
};

function createWindow(title = "skfiy-shell", layer = 0) {
  return {
    title,
    layer,
    bounds: { x: 10, y: 20, width: 640, height: 480 }
  };
}

function createState(update: Partial<DesktopAppState> = {}): DesktopAppState {
  return {
    bundleId: "com.mitchellh.ghostty",
    pid: 54502,
    isRunning: true,
    isActive: true,
    screenshotPath: "/tmp/ghostty.png",
    frontmostBundleId: "com.mitchellh.ghostty",
    windows: [createWindow()],
    ...update
  };
}

describe("decideAppRecovery", () => {
  it("continues when the expected app, pid, and marker are observed", () => {
    expect(decideAppRecovery(createState(), TARGET)).toEqual({
      type: "continue"
    });
  });

  it("recovers by activating the app when the target is running but not frontmost", () => {
    expect(decideAppRecovery(createState({
      isActive: false,
      frontmostBundleId: "com.apple.finder"
    }), TARGET)).toEqual({
      type: "recover",
      action: "activate",
      reason: "Target app is running but not frontmost."
    });
  });

  it("recovers by opening the app when it is not running or has no windows", () => {
    expect(decideAppRecovery(createState({
      isRunning: false,
      windows: []
    }), TARGET)).toEqual({
      type: "recover",
      action: "open",
      reason: "Target app is not running or has no observable windows."
    });
  });

  it("asks the user when duplicate marked target windows are observed", () => {
    expect(decideAppRecovery(createState({
      windows: [createWindow(), createWindow("skfiy-shell", 1)]
    }), TARGET)).toEqual({
      type: "ask_user",
      reason: "Multiple marked target windows were observed."
    });
  });

  it.each([
    [
      "default sensitive window title",
      createState({
        windows: [createWindow("Keychain Access wants to use your confidential information")]
      }),
      TARGET,
      "Sensitive UI is visible."
    ],
    [
      "default sensitive OCR label",
      createState({
        ocrLabels: [{
          text: "Enter credit card CVV",
          confidence: 0.94,
          bounds: { x: 40, y: 180, width: 220, height: 24 }
        }]
      }),
      TARGET,
      "Sensitive UI text is visible."
    ],
    [
      "custom sensitive window title",
      createState({ windows: [createWindow("Password Required")] }),
      { ...TARGET, sensitiveTitlePatterns: [/password/i] },
      "Sensitive UI is visible."
    ],
    [
      "custom sensitive OCR label",
      createState({
        ocrLabels: [{
          text: "Enter API token",
          confidence: 0.91,
          bounds: { x: 40, y: 180, width: 220, height: 24 }
        }]
      }),
      { ...TARGET, sensitiveTextPatterns: [/api token/i] },
      "Sensitive UI text is visible."
    ]
  ])("pauses for %s", (_name, state, target, reason) => {
    expect(decideAppRecovery(state, target)).toEqual({ type: "pause", reason });
  });
});
