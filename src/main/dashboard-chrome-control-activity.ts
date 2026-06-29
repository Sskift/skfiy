import {
  mkdir as fsMkdir,
  readFile as fsReadFile,
  rename as fsRename,
  writeFile as fsWriteFile
} from "node:fs/promises";
import path from "node:path";
import type { DashboardSnapshot } from "./dashboard-data.js";
import { readRecord } from "./dashboard-record-utils.js";
import {
  createRuntimeSnapshotStatePath,
  RUNTIME_SNAPSHOT_SCHEMA_VERSION
} from "./runtime-snapshot.js";

export interface DashboardChromeControlActivityEntry {
  kind: "chrome-control-action";
  title: string;
  target: {
    app: string;
    host?: string;
    tabId?: number;
  };
  result: "verified" | "blocked" | "failed";
  blockerReason?: string | null;
  command: string;
  timestamp: string;
}

export interface DashboardChromeControlActivityStore {
  entries: DashboardChromeControlActivityEntry[];
}

export interface DashboardChromeControlActivityIo {
  exists?: (targetPath: string) => boolean | Promise<boolean>;
  mkdir: (targetPath: string) => Promise<void>;
  readFile: (targetPath: string) => Promise<string>;
  writeFile: (targetPath: string, content: string) => Promise<void>;
  rename?: (oldPath: string, newPath: string) => Promise<void>;
}

export function createDashboardChromeControlActivityEntry({
  action,
  chromeAppName,
  host,
  targetTabId,
  result,
  blockerReason,
  command,
  generatedAt
}: {
  action: string;
  chromeAppName: string;
  host?: string;
  targetTabId: number;
  result: DashboardChromeControlActivityEntry["result"];
  blockerReason: string | null;
  command: string;
  generatedAt: string;
}): DashboardChromeControlActivityEntry {
  return {
    kind: "chrome-control-action",
    title: `Chrome ${action}`,
    target: {
      app: chromeAppName,
      host,
      tabId: targetTabId
    },
    result,
    blockerReason,
    command,
    timestamp: generatedAt
  };
}

export function appendDashboardChromeControlActivity(
  store: DashboardChromeControlActivityStore | undefined,
  entry: DashboardChromeControlActivityEntry
): void {
  if (!store) {
    return;
  }

  store.entries = [...store.entries, entry].slice(-20);
}

export async function persistDashboardChromeControlActivity({
  homeDir,
  entry,
  io = createDefaultDashboardChromeControlActivityIo()
}: {
  homeDir?: string;
  entry: DashboardChromeControlActivityEntry;
  io?: DashboardChromeControlActivityIo;
}): Promise<void> {
  if (!homeDir) {
    throw new Error("Home directory is required to persist Chrome control Activity.");
  }

  const snapshotPath = createRuntimeSnapshotStatePath(homeDir);
  const snapshot = await readDashboardRuntimeSnapshotForActivity(snapshotPath, io);
  const currentTurn = {
    ...(readRecord(snapshot.currentTurn) ?? {}),
    chromeControlActivity: entry
  };
  const existingReplay = readRecord(snapshot.replay) ?? {};
  const existingActions = Array.isArray(existingReplay.chromeControlActions)
    ? existingReplay.chromeControlActions.filter((value) => readRecord(value))
    : [];
  const replay = {
    state: typeof existingReplay.state === "string" ? existingReplay.state : "available",
    source: typeof existingReplay.source === "string" ? existingReplay.source : "runtime-snapshot",
    ...existingReplay,
    chromeControlActions: [...existingActions, entry].slice(-20)
  };
  const nextSnapshot = {
    schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
    observedAt: entry.timestamp,
    ...snapshot,
    currentTurn,
    replay
  };
  const text = `${JSON.stringify(nextSnapshot, null, 2)}\n`;

  await io.mkdir(path.dirname(snapshotPath));
  if (io.rename) {
    const tempPath = `${snapshotPath}.tmp-${process.pid}-${Date.now()}`;
    await io.writeFile(tempPath, text);
    await io.rename(tempPath, snapshotPath);
  } else {
    await io.writeFile(snapshotPath, text);
  }
}

export function attachDashboardChromeControlActivity(
  snapshot: DashboardSnapshot,
  store: DashboardChromeControlActivityStore | undefined
): DashboardSnapshot {
  if (!store || store.entries.length === 0) {
    return snapshot;
  }

  const currentTurn = {
    ...snapshot.currentTurn,
    chromeControlActivity: store.entries.at(-1)
  };
  const existingReplayActions = Array.isArray(snapshot.replay.chromeControlActions)
    ? snapshot.replay.chromeControlActions
    : [];
  const replay = {
    ...snapshot.replay,
    chromeControlActions: [...existingReplayActions, ...store.entries].slice(-20)
  };

  return {
    ...snapshot,
    currentTurn,
    replay
  };
}

async function readDashboardRuntimeSnapshotForActivity(
  snapshotPath: string,
  io: DashboardChromeControlActivityIo
): Promise<Record<string, unknown>> {
  try {
    if (io.exists && !await io.exists(snapshotPath)) {
      return createEmptyDashboardRuntimeSnapshotForActivity();
    }

    const parsed = JSON.parse(await io.readFile(snapshotPath)) as unknown;
    const snapshot = readRecord(parsed);
    if (snapshot?.schemaVersion !== RUNTIME_SNAPSHOT_SCHEMA_VERSION) {
      return createEmptyDashboardRuntimeSnapshotForActivity();
    }

    return snapshot;
  } catch (error) {
    const nodeError = error as NodeJS.ErrnoException;
    if (nodeError?.code === "ENOENT") {
      return createEmptyDashboardRuntimeSnapshotForActivity();
    }
    throw error;
  }
}

function createEmptyDashboardRuntimeSnapshotForActivity(): Record<string, unknown> {
  return {
    schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
    observedAt: new Date().toISOString(),
    currentTurn: {
      state: "idle",
      source: "runtime-snapshot"
    },
    replay: {
      state: "available",
      source: "runtime-snapshot",
      chromeControlActions: []
    }
  };
}

function createDefaultDashboardChromeControlActivityIo(): DashboardChromeControlActivityIo {
  return {
    mkdir: async (targetPath) => {
      await fsMkdir(targetPath, { recursive: true });
    },
    readFile: (targetPath) => fsReadFile(targetPath, "utf8"),
    writeFile: (targetPath, content) => fsWriteFile(targetPath, content, "utf8"),
    rename: (oldPath, newPath) => fsRename(oldPath, newPath)
  };
}
