import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createPersonalMemoryRootPath } from "./personal-memory.js";

export interface PersonalMemorySettings {
  postTurnLearningEnabled: boolean;
  source: "default" | "local-settings";
  updatedAt?: string;
}

export interface PersonalMemorySettingsIo {
  exists: (targetPath: string) => boolean;
  mkdir: (targetPath: string) => void;
  readFile: (targetPath: string) => string;
  writeFile: (targetPath: string, content: string) => void;
}

export function createPersonalMemorySettingsPath(baseDir: string): string {
  return path.join(createPersonalMemoryRootPath(baseDir), "settings.json");
}

export function readPersonalMemorySettings({
  baseDir,
  io = createDefaultPersonalMemorySettingsIo()
}: {
  baseDir: string;
  io?: Pick<PersonalMemorySettingsIo, "exists" | "readFile">;
}): PersonalMemorySettings {
  const filePath = createPersonalMemorySettingsPath(baseDir);
  if (!io.exists(filePath)) {
    return createDefaultPersonalMemorySettings();
  }

  try {
    const parsed = JSON.parse(io.readFile(filePath)) as Record<string, unknown>;
    if (typeof parsed.postTurnLearningEnabled !== "boolean") {
      return createDefaultPersonalMemorySettings();
    }
    return {
      postTurnLearningEnabled: parsed.postTurnLearningEnabled,
      source: "local-settings",
      ...(typeof parsed.updatedAt === "string" && parsed.updatedAt.trim()
        ? { updatedAt: parsed.updatedAt.trim() }
        : {})
    };
  } catch {
    return createDefaultPersonalMemorySettings();
  }
}

export function createPersonalMemorySettingsStore({
  baseDir,
  io = createDefaultPersonalMemorySettingsIo(),
  now = () => new Date()
}: {
  baseDir: string;
  io?: PersonalMemorySettingsIo;
  now?: () => Date;
}) {
  return {
    read(): PersonalMemorySettings {
      return readPersonalMemorySettings({ baseDir, io });
    },
    setPostTurnLearningEnabled(enabled: boolean): PersonalMemorySettings {
      const settings: PersonalMemorySettings = {
        postTurnLearningEnabled: enabled,
        source: "local-settings",
        updatedAt: now().toISOString()
      };
      const filePath = createPersonalMemorySettingsPath(baseDir);
      io.mkdir(path.dirname(filePath));
      io.writeFile(filePath, `${JSON.stringify({
        schemaVersion: 1,
        postTurnLearningEnabled: settings.postTurnLearningEnabled,
        updatedAt: settings.updatedAt
      }, null, 2)}\n`);
      return settings;
    }
  };
}

function createDefaultPersonalMemorySettings(): PersonalMemorySettings {
  return {
    postTurnLearningEnabled: true,
    source: "default"
  };
}

function createDefaultPersonalMemorySettingsIo(): PersonalMemorySettingsIo {
  return {
    exists: existsSync,
    mkdir: (targetPath) => mkdirSync(targetPath, { recursive: true }),
    readFile: (targetPath) => readFileSync(targetPath, "utf8"),
    writeFile: (targetPath, content) => writeFileSync(targetPath, content, "utf8")
  };
}
