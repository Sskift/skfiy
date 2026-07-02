import { describe, expect, it } from "vitest";
import { readStartupWarnings } from "./startup-guard";

function readTestStartupWarnings(
  options: Partial<Parameters<typeof readStartupWarnings>[0]> = {}
) {
  return readStartupWarnings({
    appPath: "/repo",
    env: {},
    isPackaged: false,
    resourcesPath: "/repo/node_modules/electron/dist/Electron.app/Contents/Resources",
    exists: () => false,
    ...options
  });
}

describe("readStartupWarnings", () => {
  it("does not warn for the local app bundle path even when Electron is not formally packaged", () => {
    expect(readTestStartupWarnings({
      appPath: "/repo/dist/skfiy.app/Contents/Resources/app",
      resourcesPath: "/repo/dist/skfiy.app/Contents/Resources",
      exists: (candidate) => candidate.endsWith("/Contents/MacOS/skfiy-helper")
    })).toEqual([]);
  });

  it.each([
    ["tmux launch", { env: { TMUX: "/tmp/tmux-501/default,1,0" } }, "tmux-launch", "tmux 启动会影响权限归属"],
    ["Vite/Electron development entry", { devServerUrl: "http://127.0.0.1:5173" }, "dev-server", "正在使用开发入口"]
  ])("warns for %s", (_name, options, id, title) => {
    expect(readTestStartupWarnings(options)).toContainEqual(expect.objectContaining({ id, title }));
  });

  it("does not accept the obsolete Resources helper location as a bundled app", () => {
    expect(readTestStartupWarnings({
      appPath: "/repo/dist/skfiy.app/Contents/Resources/app",
      resourcesPath: "/repo/dist/skfiy.app/Contents/Resources",
      exists: (candidate) => candidate.endsWith("/Contents/Resources/skfiy-helper")
    })).toContainEqual(
      expect.objectContaining({
        id: "unbundled-electron"
      })
    );
  });
});
