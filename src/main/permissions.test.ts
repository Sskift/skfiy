import { describe, expect, it } from "vitest";
import { readPermissionDiagnosticsForRenderer, readPermissionsForRenderer } from "./permissions";
import type { PermissionDiagnosticsIdentity } from "./permissions";
import type { PermissionSummary } from "./computer-use/types";

const GRANTED_PERMISSIONS: PermissionSummary = {
  screenRecording: { state: "granted" },
  accessibility: { state: "granted" },
};

const DENIED_PERMISSIONS: PermissionSummary = {
  screenRecording: { state: "denied" },
  accessibility: { state: "denied" },
};

const APP_IDENTITY: PermissionDiagnosticsIdentity = {
  appPath: "/repo/dist/skfiy.app/Contents/Resources/app",
  executablePath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy",
  helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
  resourcesPath: "/repo/dist/skfiy.app/Contents/Resources",
  isPackaged: false
};

function createPermissionHelper(summary: PermissionSummary) {
  return {
    getPermissions: async () => summary
  };
}

describe("readPermissionsForRenderer", () => {
  it("returns unknown permission states without escalating to a task failure", async () => {
    const onErrorMessages: string[] = [];

    await expect(
      readPermissionsForRenderer({
        helper: {
          getPermissions: async (): Promise<PermissionSummary> => {
            throw new Error("helper missing");
          }
        },
        onError: (message) => onErrorMessages.push(message)
      })
    ).resolves.toEqual({
      screenRecording: { state: "unknown" },
      accessibility: { state: "unknown" },
    });
    expect(onErrorMessages).toEqual(["helper missing"]);
  });

  it("passes Computer Use permissions through to the renderer summary", async () => {
    await expect(
      readPermissionsForRenderer({
        helper: createPermissionHelper(GRANTED_PERMISSIONS)
      })
    ).resolves.toEqual(GRANTED_PERMISSIONS);
  });

  it("reports app-process and helper-process permission attribution separately", async () => {
    await expect(
      readPermissionDiagnosticsForRenderer({
        active: DENIED_PERMISSIONS,
        appProcess: GRANTED_PERMISSIONS,
        helper: createPermissionHelper(DENIED_PERMISSIONS),
        identity: APP_IDENTITY
      })
    ).resolves.toEqual({
      active: DENIED_PERMISSIONS,
      appProcess: GRANTED_PERMISSIONS,
      helperProcess: DENIED_PERMISSIONS,
      mismatches: [
        { permission: "screenRecording", appProcess: "granted", helperProcess: "denied" },
        { permission: "accessibility", appProcess: "granted", helperProcess: "denied" }
      ],
      identity: APP_IDENTITY
    });
  });

  it("does not report a mismatch when the app process cannot read a permission state", async () => {
    await expect(
      readPermissionDiagnosticsForRenderer({
        active: GRANTED_PERMISSIONS,
        appProcess: GRANTED_PERMISSIONS,
        helper: createPermissionHelper(GRANTED_PERMISSIONS),
        identity: {
          ...APP_IDENTITY,
          isPackaged: true
        }
      })
    ).resolves.toMatchObject({
      mismatches: []
    });
  });
});
