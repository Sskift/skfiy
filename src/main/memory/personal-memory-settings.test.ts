import { describe, expect, it } from "vitest";
import {
  createPersonalMemorySettingsStore,
  createPersonalMemorySettingsPath,
  type PersonalMemorySettingsIo
} from "./personal-memory-settings";

describe("personal memory settings", () => {
  it("defaults post-turn learning on and persists an explicit local override", () => {
    const files = new Map<string, string>();
    const store = createPersonalMemorySettingsStore({
      baseDir: "/tmp/skfiy",
      io: createSettingsIo(files),
      now: () => new Date("2026-07-13T08:00:00.000Z")
    });

    expect(store.read()).toEqual({
      postTurnLearningEnabled: true,
      source: "default"
    });

    expect(store.setPostTurnLearningEnabled(false)).toEqual({
      postTurnLearningEnabled: false,
      source: "local-settings",
      updatedAt: "2026-07-13T08:00:00.000Z"
    });
    expect(store.read()).toEqual({
      postTurnLearningEnabled: false,
      source: "local-settings",
      updatedAt: "2026-07-13T08:00:00.000Z"
    });
    expect(files.get(createPersonalMemorySettingsPath("/tmp/skfiy"))).not.toContain("token");
  });

  it("falls back safely when the local settings file is malformed", () => {
    const files = new Map<string, string>([
      [createPersonalMemorySettingsPath("/tmp/skfiy"), "not json"]
    ]);
    const store = createPersonalMemorySettingsStore({
      baseDir: "/tmp/skfiy",
      io: createSettingsIo(files)
    });

    expect(store.read()).toEqual({
      postTurnLearningEnabled: true,
      source: "default"
    });
  });
});

function createSettingsIo(files: Map<string, string>): PersonalMemorySettingsIo {
  return {
    exists: (targetPath) => files.has(targetPath),
    mkdir: () => undefined,
    readFile: (targetPath) => files.get(targetPath) ?? "",
    writeFile: (targetPath, content) => {
      files.set(targetPath, content);
    }
  };
}
