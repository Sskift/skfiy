import { describe, expect, it } from "vitest";
import { readPermissionsForRenderer } from "./permissions";
import type { PermissionSummary } from "./computer-use/types";

const GRANTED_PERMISSIONS: PermissionSummary = {
  screenRecording: { state: "granted" },
  accessibility: { state: "granted" },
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
});
