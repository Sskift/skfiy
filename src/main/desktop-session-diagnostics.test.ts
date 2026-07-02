import { describe, expect, it } from "vitest";
import {
  readDesktopSessionDiagnosticsForRenderer,
  UNKNOWN_DESKTOP_SESSION_DIAGNOSTICS
} from "./desktop-session-diagnostics";
import type { DesktopSessionStatus } from "./computer-use/types";

const LOGINWINDOW_STATUS: DesktopSessionStatus = {
  controllable: false,
  frontmostBundleId: "com.apple.loginwindow",
  frontmostLocalizedName: "loginwindow",
  frontmostProcessIdentifier: 591
};

function readDiagnosticsForStatus(status: DesktopSessionStatus) {
  return readDesktopSessionDiagnosticsForRenderer({
    helper: {
      getDesktopSessionStatus: async () => status
    }
  });
}

describe("readDesktopSessionDiagnosticsForRenderer", () => {
  it.each([
    [
      "loginwindow",
      LOGINWINDOW_STATUS,
      "Desktop session is locked by loginwindow (pid 591). Unlock the Mac and keep the display awake, then retry."
    ],
    [
      "sleeping loginwindow",
      { ...LOGINWINDOW_STATUS, mainDisplayAsleep: true },
      "Main display is asleep and desktop session is locked by loginwindow (pid 591). Wake and unlock the Mac, then retry."
    ]
  ] satisfies Array<[string, DesktopSessionStatus, string]>)(
    "classifies %s as a desktop-session blocker",
    async (_name, status, reason) => {
      await expect(readDiagnosticsForStatus(status)).resolves.toEqual({
        state: "blocked",
        status,
        reason
      });
    }
  );

  it("returns an unknown diagnostic when the helper cannot read desktop state", async () => {
    const messages: string[] = [];

    await expect(
      readDesktopSessionDiagnosticsForRenderer({
        helper: {
          getDesktopSessionStatus: async () => {
            throw new Error("helper unavailable");
          }
        },
        onError: (message) => messages.push(message)
      })
    ).resolves.toEqual(UNKNOWN_DESKTOP_SESSION_DIAGNOSTICS);
    expect(messages).toEqual(["helper unavailable"]);
  });
});
