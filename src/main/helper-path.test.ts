import { describe, expect, it } from "vitest";
import { resolveHelperPath } from "./helper-path";

function resolveTestHelperPath(
  options: Partial<Parameters<typeof resolveHelperPath>[0]> = {}
): string {
  return resolveHelperPath({
    env: {},
    appPath: "/repo",
    isPackaged: false,
    resourcesPath: "/repo/node_modules/electron/dist/Electron.app/Contents/Resources",
    exists: () => false,
    ...options
  });
}

describe("resolveHelperPath", () => {
  it("uses an explicit helper override first", () => {
    expect(resolveTestHelperPath({
      env: { SKFIY_HELPER_PATH: "/tmp/custom-helper" }
    })).toBe("/tmp/custom-helper");
  });

  it("uses the helper embedded beside the packaged app executable", () => {
    expect(resolveTestHelperPath({
      appPath: "/repo/dist/skfiy.app/Contents/Resources/app",
      resourcesPath: "/repo/dist/skfiy.app/Contents/Resources",
      exists: (candidate) => candidate.endsWith("/Contents/MacOS/skfiy-helper")
    })).toBe("/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper");
  });

  it("falls back to the development dist helper", () => {
    expect(resolveTestHelperPath()).toBe("/repo/dist/skfiy-helper");
  });

  it("ignores the obsolete Resources helper location outside packaged apps", () => {
    expect(resolveTestHelperPath({
      resourcesPath: "/repo/dist/skfiy.app/Contents/Resources",
      exists: (candidate) => candidate.endsWith("/Contents/Resources/skfiy-helper")
    })).toBe("/repo/dist/skfiy-helper");
  });
});
