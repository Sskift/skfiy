import path from "node:path";
import type {
  TmuxSupervisionReport,
  TmuxSupervisionStatus
} from "./computer-use/tmux-supervisor.js";
import { createSkfiyApplicationSupportPath } from "./memory/personal-memory.js";
import type { TmuxSupervisionClient } from "./tmux-supervision-client.js";

export type AutomationMonitorKind = "tmux-session";
export type AutomationSchedulerState = "active" | "inactive";
export type AutomationMonitorStatus =
  | TmuxSupervisionStatus
  | "idle"
  | "disabled"
  | "error"
  | "scheduler_inactive";
export type AutomationMonitorLastResult = TmuxSupervisionStatus | "error";
export type AutomationSchedulerScope = "app-process";
export type AutomationMonitorRunTrigger = "manual" | "scheduled" | "local-state";
export type AutomationMonitorLocalStateTrigger = "app-resume";
export type AutomationMonitorNotificationOutcome = "attention" | "completed" | "failure";

export interface AutomationMonitorNotificationEvent {
  runId: string;
  label: string;
  outcome: AutomationMonitorNotificationOutcome;
}
export type AutomationMonitorRunStatus =
  | "queued"
  | "running"
  | "waiting"
  | "attention"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired";
export type AutomationMonitorRunStep = "observe_session" | "evaluate_observation" | "complete";

export interface AutomationMonitorRunEvent {
  id: string;
  at: string;
  status: AutomationMonitorRunStatus;
  step: AutomationMonitorRunStep;
  detail: string;
}

export interface AutomationMonitorRun {
  id: string;
  monitorId: string;
  trigger: AutomationMonitorRunTrigger;
  status: AutomationMonitorRunStatus;
  startedAt: string;
  completedAt?: string;
  currentStep: AutomationMonitorRunStep;
  latestVerification?: string;
  nextAction: string;
  timeline: AutomationMonitorRunEvent[];
}

export interface AutomationMonitorSchedulerStatus {
  state: AutomationSchedulerState;
  scope: AutomationSchedulerScope;
  owner: "skfiy";
  activeTimerCount: number;
  mutatesSession: false;
  startedAt?: string;
  reason?: string;
}

export interface AutomationMonitorDefinition {
  id: string;
  kind: AutomationMonitorKind;
  label: string;
  enabled: boolean;
  intervalMs: number;
  timeoutMs: number;
  maxAttempts?: number;
  retryBackoffMs?: number;
  localStateTrigger?: AutomationMonitorLocalStateTrigger;
  sessionName: string;
  preview: AutomationMonitorDefinitionPreview;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationMonitorDefinitionPreview {
  adapter: "tmux-supervision";
  triggerModes: ["manual", "scheduled"] | ["manual", "scheduled", "local-state"];
  target: {
    kind: "tmux-session";
    sessionName: string;
  };
  requiredPermissions: [];
  readWriteBehavior: "read-only";
  approvalMode: "not-required";
  timeoutMs: number;
  maxAttempts?: number;
  retryBackoffMs?: number;
  localStateTrigger?: AutomationMonitorLocalStateTrigger;
  verification: "tmux session, window, pane, and bounded recent pane-output observation";
  mutatesSession: false;
}

export interface AutomationMonitorRuntime extends AutomationMonitorDefinition {
  status: AutomationMonitorStatus;
  checkCount: number;
  lastCheckedAt?: string;
  nextCheckAt?: string;
  lastChangedAt?: string;
  lastSummary?: string;
  lastError?: string;
  lastReport?: TmuxSupervisionReport;
  lastResult?: AutomationMonitorLastResult;
  lastResultAt?: string;
  observedSession?: string;
  schedulerState?: AutomationSchedulerState;
  schedulerScope?: AutomationSchedulerScope;
  mutatesSession?: false;
  activeRunId?: string;
  runs: AutomationMonitorRun[];
}

export interface AutomationMonitorSnapshot {
  schemaVersion: 1;
  generatedAt: string;
  activeCount: number;
  attentionCount: number;
  schedulerInactiveCount: number;
  scheduler: AutomationMonitorSchedulerStatus;
  monitors: AutomationMonitorRuntime[];
}

export interface AutomationMonitorStoreSnapshot {
  schemaVersion: 1;
  monitors: AutomationMonitorDefinition[];
  runtimes?: AutomationMonitorRuntime[];
}

export interface AutomationMonitorStoreIo {
  exists: (filePath: string) => boolean;
  mkdir: (dirPath: string) => void;
  readFile: (filePath: string) => string;
  rename?: (fromPath: string, toPath: string) => void;
  writeFile: (filePath: string, content: string) => void;
}

export interface AutomationMonitorStore {
  read: () => AutomationMonitorStoreSnapshot;
  write: (snapshot: AutomationMonitorStoreSnapshot) => void;
}

export type AutomationSetInterval = (
  callback: () => Promise<void>,
  intervalMs: number
) => unknown;

export type AutomationClearInterval = (timer: unknown) => void;
export type AutomationSetTimeout = (callback: () => void, timeoutMs: number) => unknown;
export type AutomationClearTimeout = (timer: unknown) => void;
export type AutomationWaitForRetry = (backoffMs: number) => Promise<void>;

const MAX_AUTOMATION_MONITOR_RUNS = 20;
const MAX_AUTOMATION_MONITOR_RUN_EVENTS = 20;

export interface AutomationMonitorManager {
  upsertTmuxSessionMonitor: (input: {
    monitorId?: string;
    sessionName: string;
    label?: string;
    intervalMs: number;
    timeoutMs?: number;
    maxAttempts?: number;
    retryBackoffMs?: number;
    localStateTrigger?: AutomationMonitorLocalStateTrigger | null;
    enabled?: boolean;
  }) => AutomationMonitorDefinition;
  duplicateMonitor: (id: string) => AutomationMonitorDefinition;
  stopMonitorRun: (id: string) => AutomationMonitorRuntime;
  setMonitorEnabled: (id: string, enabled: boolean) => AutomationMonitorRuntime;
  deleteMonitor: (id: string) => boolean;
  start: () => void;
  stop: () => void;
  runMonitorNow: (
    id: string,
    trigger?: AutomationMonitorRunTrigger
  ) => Promise<AutomationMonitorRuntime>;
  handleLocalStateChange: (
    trigger: AutomationMonitorLocalStateTrigger
  ) => Promise<AutomationMonitorRuntime[]>;
  readSnapshot: () => AutomationMonitorSnapshot;
}

export function createAutomationMonitorStatePath(homeDir: string): string {
  return path.join(createSkfiyApplicationSupportPath(homeDir), "automation-monitors.json");
}

export function createAutomationMonitorSnapshotFromStoreSnapshot(
  snapshot: unknown,
  fallbackGeneratedAt = new Date().toISOString()
): AutomationMonitorSnapshot {
  const normalized = normalizeAutomationMonitorStoreSnapshot(snapshot);
  const definitions = new Map<string, AutomationMonitorDefinition>();
  const runtimes = new Map<string, AutomationMonitorRuntime>();

  for (const definition of normalized.monitors) {
    definitions.set(definition.id, definition);
  }

  for (const runtime of normalized.runtimes ?? []) {
    runtimes.set(runtime.id, runtime);
  }

  const monitors = Array.from(definitions.values()).map((definition) => (
    runtimes.get(definition.id) ?? createInitialRuntime(definition)
  ));

  return createAutomationMonitorSnapshot(monitors, fallbackGeneratedAt, createInactiveAutomationMonitorScheduler());
}

export function createAutomationMonitorStore({
  filePath,
  io
}: {
  filePath: string;
  io: AutomationMonitorStoreIo;
}): AutomationMonitorStore {
  return {
    read() {
      if (!io.exists(filePath)) {
        return {
          schemaVersion: 1,
          monitors: []
        };
      }

      return normalizeAutomationMonitorStoreSnapshot(JSON.parse(io.readFile(filePath)));
    },
    write(snapshot) {
      const normalized = normalizeAutomationMonitorStoreSnapshot(snapshot);
      const tempPath = `${filePath}.tmp-${Date.now()}`;
      io.mkdir(path.dirname(filePath));
      io.writeFile(tempPath, `${JSON.stringify(normalized, null, 2)}\n`);
      if (io.rename) {
        io.rename(tempPath, filePath);
      } else {
        io.writeFile(filePath, `${JSON.stringify(normalized, null, 2)}\n`);
      }
    }
  };
}

export function createAutomationMonitorManager({
  clearInterval = globalThis.clearInterval as AutomationClearInterval,
  clearTimeout = globalThis.clearTimeout as AutomationClearTimeout,
  now = () => new Date().toISOString(),
  onRunTerminal = () => undefined,
  recoverInterruptedRuns = true,
  setInterval = globalThis.setInterval as unknown as AutomationSetInterval,
  setTimeout = globalThis.setTimeout as unknown as AutomationSetTimeout,
  store,
  tmuxClient,
  waitForRetry = (backoffMs) => new Promise<void>((resolve) => {
    globalThis.setTimeout(resolve, backoffMs);
  })
}: {
  clearInterval?: AutomationClearInterval;
  clearTimeout?: AutomationClearTimeout;
  now?: () => string;
  onRunTerminal?: (event: AutomationMonitorNotificationEvent) => void;
  recoverInterruptedRuns?: boolean;
  setInterval?: AutomationSetInterval;
  setTimeout?: AutomationSetTimeout;
  store: AutomationMonitorStore;
  tmuxClient: TmuxSupervisionClient;
  waitForRetry?: AutomationWaitForRetry;
}): AutomationMonitorManager {
  const inFlightRuns = new Map<string, Promise<AutomationMonitorRuntime>>();
  const runStopRejectors = new Map<string, () => void>();
  const definitions = new Map<string, AutomationMonitorDefinition>();
  const runtimes = new Map<string, AutomationMonitorRuntime>();
  const timers = new Map<string, unknown>();
  let started = false;
  let startedAt: string | undefined;

  const storeSnapshot = store.read();
  const persistedRuntimes = new Map<string, AutomationMonitorRuntime>();

  for (const runtime of storeSnapshot.runtimes ?? []) {
    persistedRuntimes.set(runtime.id, runtime);
  }

  for (const definition of storeSnapshot.monitors) {
    definitions.set(definition.id, definition);
    runtimes.set(definition.id, persistedRuntimes.get(definition.id) ?? createInitialRuntime(definition));
  }

  function persist() {
    store.write({
      schemaVersion: 1,
      monitors: Array.from(definitions.values()),
      runtimes: Array.from(runtimes.values())
    });
  }

  if (recoverInterruptedRuns) {
    let recoveredInterruptedRun = false;
    for (const [id, runtime] of runtimes) {
      const recovered = expireInterruptedAutomationMonitorRuns(runtime, now());
      if (recovered !== runtime) {
        runtimes.set(id, recovered);
        recoveredInterruptedRun = true;
      }
    }
    if (recoveredInterruptedRun) {
      persist();
    }
  }

  function schedule(definition: AutomationMonitorDefinition) {
    if (!started || !definition.enabled || timers.has(definition.id)) {
      return;
    }

    timers.set(definition.id, setInterval(async () => {
      await runMonitorNow(definition.id, "scheduled");
    }, definition.intervalMs));
  }

  function unschedule(id: string) {
    const timer = timers.get(id);
    if (!timer) {
      return;
    }

    clearInterval(timer);
    timers.delete(id);
  }

  function runMonitorNow(
    id: string,
    trigger: AutomationMonitorRunTrigger = "manual"
  ): Promise<AutomationMonitorRuntime> {
    const definition = definitions.get(id);
    if (!definition) {
      return Promise.reject(new Error(`Unknown automation monitor: ${id}`));
    }

    if (!definition.enabled) {
      updateRuntime(definition, {
        status: "disabled"
      });
      return Promise.resolve(readSnapshotRuntime(definition.id));
    }

    const inFlight = inFlightRuns.get(id);
    if (inFlight) {
      return inFlight;
    }

    const pending = executeMonitorRun(definition, trigger).finally(() => {
      if (inFlightRuns.get(id) === pending) {
        inFlightRuns.delete(id);
      }
    });
    inFlightRuns.set(id, pending);
    return pending;
  }

  async function executeMonitorRun(
    definition: AutomationMonitorDefinition,
    trigger: AutomationMonitorRunTrigger
  ): Promise<AutomationMonitorRuntime> {
    const checkedAt = now();
    const previous = readRuntime(definition);
    const runId = createAutomationMonitorRunId(
      definition.id,
      readNextAutomationMonitorRunSequence(previous)
    );
    const runningRun = createRunningAutomationMonitorRun({
      definition,
      runId,
      startedAt: checkedAt,
      trigger
    });
    updateRuntime(definition, {
      activeRunId: runId,
      runs: prependAutomationMonitorRun(previous.runs, runningRun),
      status: "observing"
    });

    let activeRun = runningRun;
    let attempt = 1;
    try {
      let report: TmuxSupervisionReport;
      while (true) {
        try {
          report = await observeSessionWithTimeout(definition, runId);
          break;
        } catch (error) {
          const cancelled = syncCancelledRun(definition.id, runId);
          if (cancelled) {
            return readSnapshotRuntime(definition.id);
          }
          const maxAttempts = normalizeMonitorMaxAttempts(definition.maxAttempts);
          if (attempt >= maxAttempts) {
            throw error;
          }

          const retryBackoffMs = normalizeMonitorRetryBackoffMs(definition.retryBackoffMs);
          const nextAttempt = attempt + 1;
          activeRun = waitForAutomationMonitorRetry(
            activeRun,
            now(),
            attempt,
            nextAttempt,
            maxAttempts,
            retryBackoffMs
          );
          updateRuntime(definition, {
            activeRunId: runId,
            runs: replaceAutomationMonitorRun(readRuntime(definition).runs, activeRun),
            status: "observing"
          });
          await waitForRetryOrStop(runId, retryBackoffMs);
          const cancelledAfterWait = syncCancelledRun(definition.id, runId);
          if (cancelledAfterWait) {
            return readSnapshotRuntime(definition.id);
          }
          activeRun = resumeAutomationMonitorRetry(
            activeRun,
            now(),
            nextAttempt,
            maxAttempts
          );
          updateRuntime(definition, {
            activeRunId: runId,
            runs: replaceAutomationMonitorRun(readRuntime(definition).runs, activeRun),
            status: "observing"
          });
          attempt = nextAttempt;
        }
      }

      const cancelled = syncCancelledRun(definition.id, runId);
      if (cancelled) {
        return readSnapshotRuntime(definition.id);
      }
      const completedAt = now();
      const finalRun = completeAutomationMonitorRun(activeRun, report, completedAt);
      const currentDefinition = definitions.get(definition.id) ?? definition;
      updateRuntime(currentDefinition, {
        activeRunId: undefined,
        checkCount: readRuntime(currentDefinition).checkCount + 1,
        lastCheckedAt: checkedAt,
        lastError: undefined,
        lastReport: report,
        lastResult: report.status,
        lastResultAt: completedAt,
        lastSummary: report.recommendation.reason,
        nextCheckAt: currentDefinition.enabled
          ? addMilliseconds(checkedAt, currentDefinition.intervalMs)
          : undefined,
        runs: replaceAutomationMonitorRun(readRuntime(currentDefinition).runs, finalRun),
        status: report.status
      });
      emitRunTerminalNotification(
        currentDefinition,
        finalRun,
        trigger,
        previous.lastResult
      );
      return readSnapshotRuntime(definition.id);
    } catch (error) {
      const cancelled = syncCancelledRun(definition.id, runId);
      if (cancelled) {
        return readSnapshotRuntime(definition.id);
      }
      const completedAt = now();
      const message = error instanceof Error ? error.message : String(error);
      const timedOut = message === `Automation monitor timed out after ${definition.timeoutMs}ms.`;
      const finalRun = failAutomationMonitorRun(
        activeRun,
        completedAt,
        timedOut,
        definition.timeoutMs
      );
      const currentDefinition = definitions.get(definition.id) ?? definition;
      updateRuntime(currentDefinition, {
        activeRunId: undefined,
        checkCount: readRuntime(currentDefinition).checkCount + 1,
        lastCheckedAt: checkedAt,
        lastError: message,
        lastResult: "error",
        lastResultAt: completedAt,
        nextCheckAt: currentDefinition.enabled
          ? addMilliseconds(checkedAt, currentDefinition.intervalMs)
          : undefined,
        runs: replaceAutomationMonitorRun(readRuntime(currentDefinition).runs, finalRun),
        status: "error"
      });
      emitRunTerminalNotification(
        currentDefinition,
        finalRun,
        trigger,
        previous.lastResult
      );
      return readSnapshotRuntime(definition.id);
    }
  }

  async function observeSessionWithTimeout(
    definition: AutomationMonitorDefinition,
    runId: string
  ): Promise<TmuxSupervisionReport> {
    let timer: unknown;
    try {
      const observation = new Promise<TmuxSupervisionReport>((resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Automation monitor timed out after ${definition.timeoutMs}ms.`));
        }, definition.timeoutMs);
        void tmuxClient.observeSession(definition.sessionName).then(resolve, reject);
      });
      const stopped = new Promise<never>((_resolve, reject) => {
        runStopRejectors.set(runId, () => {
          reject(new Error("Automation monitor run stopped."));
        });
      });
      return await Promise.race([observation, stopped]);
    } finally {
      runStopRejectors.delete(runId);
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  async function waitForRetryOrStop(runId: string, backoffMs: number): Promise<void> {
    try {
      const stopped = new Promise<never>((_resolve, reject) => {
        runStopRejectors.set(runId, () => {
          reject(new Error("Automation monitor run stopped."));
        });
      });
      await Promise.race([waitForRetry(backoffMs), stopped]);
    } finally {
      runStopRejectors.delete(runId);
    }
  }

  function syncCancelledRun(id: string, runId: string): AutomationMonitorRuntime | undefined {
    const localRuntime = runtimes.get(id);
    if (localRuntime?.runs.some((run) => run.id === runId && run.status === "cancelled")) {
      return localRuntime;
    }

    const persisted = store.read();
    const persistedDefinition = persisted.monitors.find((definition) => definition.id === id);
    const persistedRuntime = persisted.runtimes?.find((runtime) => runtime.id === id);
    if (
      !persistedDefinition
      || !persistedRuntime?.runs.some((run) => run.id === runId && run.status === "cancelled")
    ) {
      return undefined;
    }

    definitions.set(id, persistedDefinition);
    runtimes.set(id, persistedRuntime);
    return persistedRuntime;
  }

  function emitRunTerminalNotification(
    definition: AutomationMonitorDefinition,
    run: AutomationMonitorRun,
    trigger: AutomationMonitorRunTrigger,
    previousLastResult: AutomationMonitorLastResult | undefined
  ) {
    const outcome: AutomationMonitorNotificationOutcome | undefined = run.status === "completed"
      ? "completed"
      : run.status === "attention"
        ? "attention"
        : run.status === "failed" || run.status === "expired"
          ? "failure"
          : undefined;
    if (!outcome) {
      return;
    }
    const previousOutcome: AutomationMonitorNotificationOutcome | undefined = previousLastResult === "error"
      ? "failure"
      : previousLastResult === "observing"
        ? "completed"
        : previousLastResult
          ? "attention"
          : undefined;
    if (trigger === "scheduled" && previousOutcome === outcome) {
      return;
    }

    try {
      onRunTerminal({
        runId: run.id,
        label: definition.label,
        outcome
      });
    } catch {
      // Native notification failures must not change the durable monitor outcome.
    }
  }

  function readRuntime(definition: AutomationMonitorDefinition): AutomationMonitorRuntime {
    return runtimes.get(definition.id) ?? createInitialRuntime(definition);
  }

  function updateRuntime(
    definition: AutomationMonitorDefinition,
    update: Partial<AutomationMonitorRuntime>
  ): AutomationMonitorRuntime {
    const previous = readRuntime(definition);
    const status = update.status ?? previous.status;
    const runtime: AutomationMonitorRuntime = {
      ...previous,
      ...definition,
      ...update,
      status,
      ...(status !== previous.status ? { lastChangedAt: now() } : {})
    };
    if (!definition.localStateTrigger) {
      delete runtime.localStateTrigger;
    }
    runtimes.set(definition.id, runtime);
    persist();
    return runtime;
  }

  function readSchedulerStatus(): AutomationMonitorSchedulerStatus {
    if (!started) {
      return createInactiveAutomationMonitorScheduler();
    }

    return {
      state: "active",
      scope: "app-process",
      owner: "skfiy",
      activeTimerCount: timers.size,
      mutatesSession: false,
      ...(startedAt ? { startedAt } : {})
    };
  }

  function readSnapshotRuntime(id: string): AutomationMonitorRuntime {
    const monitor = readManagerSnapshot().monitors.find((candidate) => candidate.id === id);
    if (monitor) {
      return monitor;
    }

    const definition = definitions.get(id);
    if (definition) {
      return readRuntime(definition);
    }

    throw new Error(`Unknown automation monitor: ${id}`);
  }

  function readManagerSnapshot(): AutomationMonitorSnapshot {
    const monitors = Array.from(definitions.values()).map((definition) => readRuntime(definition));
    return createAutomationMonitorSnapshot(monitors, now(), readSchedulerStatus());
  }

  return {
    upsertTmuxSessionMonitor(input) {
      const sessionName = normalizeMonitorSessionName(input.sessionName);
      const nowIso = now();
      const requestedId = input.monitorId?.trim();
      const previous = requestedId
        ? definitions.get(requestedId)
        : definitions.get(createTmuxMonitorId(sessionName));
      if (requestedId && !previous) {
        throw new Error(`Unknown automation monitor: ${requestedId}`);
      }
      if (previous && previous.sessionName !== sessionName) {
        throw new Error("An existing automation monitor cannot change its tmux session target.");
      }
      const id = previous?.id ?? createTmuxMonitorId(sessionName);
      const timeoutMs = normalizeMonitorTimeoutMs(input.timeoutMs ?? previous?.timeoutMs);
      const maxAttempts = normalizeMonitorMaxAttempts(input.maxAttempts ?? previous?.maxAttempts);
      const retryBackoffMs = normalizeMonitorRetryBackoffMs(
        input.retryBackoffMs ?? previous?.retryBackoffMs
      );
      const localStateTrigger = input.localStateTrigger === null
        ? undefined
        : normalizeMonitorLocalStateTrigger(input.localStateTrigger ?? previous?.localStateTrigger);
      const definition: AutomationMonitorDefinition = {
        id,
        kind: "tmux-session",
        label: readMonitorLabel(input.label, sessionName),
        enabled: input.enabled ?? previous?.enabled ?? true,
        intervalMs: normalizeMonitorIntervalMs(input.intervalMs),
        timeoutMs,
        maxAttempts,
        retryBackoffMs,
        ...(localStateTrigger ? { localStateTrigger } : {}),
        sessionName,
        preview: createTmuxAutomationMonitorPreview(
          sessionName,
          timeoutMs,
          maxAttempts,
          retryBackoffMs,
          localStateTrigger
        ),
        createdAt: previous?.createdAt ?? nowIso,
        updatedAt: nowIso
      };

      definitions.set(id, definition);
      const runtime: AutomationMonitorRuntime = {
        ...(runtimes.get(id) ?? createInitialRuntime(definition)),
        ...definition,
        ...(!definition.enabled ? { status: "disabled" as const, nextCheckAt: undefined } : {})
      };
      if (!definition.localStateTrigger) {
        delete runtime.localStateTrigger;
      }
      runtimes.set(id, runtime);
      persist();
      unschedule(id);
      schedule(definition);
      return definition;
    },
    duplicateMonitor(id) {
      const source = definitions.get(id);
      if (!source) {
        throw new Error(`Unknown automation monitor: ${id}`);
      }

      const duplicateIdentity = createDuplicateMonitorIdentity(source, definitions);
      const nowIso = now();
      const definition: AutomationMonitorDefinition = {
        ...source,
        id: duplicateIdentity.id,
        label: duplicateIdentity.label,
        enabled: false,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      definitions.set(definition.id, definition);
      runtimes.set(definition.id, createInitialRuntime(definition));
      persist();
      return definition;
    },
    stopMonitorRun(id) {
      const definition = definitions.get(id);
      if (!definition) {
        throw new Error(`Unknown automation monitor: ${id}`);
      }
      const runtime = readRuntime(definition);
      const activeRun = runtime.runs.find((run) => (
        run.id === runtime.activeRunId && isActiveAutomationMonitorRun(run)
      ));
      if (!activeRun) {
        throw new Error(`Automation monitor has no active run: ${id}`);
      }

      const stoppedRun = cancelAutomationMonitorRun(activeRun, now());
      updateRuntime(definition, {
        activeRunId: undefined,
        runs: replaceAutomationMonitorRun(runtime.runs, stoppedRun),
        status: definition.enabled ? "idle" : "disabled"
      });
      runStopRejectors.get(activeRun.id)?.();
      return readSnapshotRuntime(id);
    },
    setMonitorEnabled(id, enabled) {
      const previous = definitions.get(id);
      if (!previous) {
        throw new Error(`Unknown automation monitor: ${id}`);
      }

      const definition: AutomationMonitorDefinition = {
        ...previous,
        enabled,
        updatedAt: now()
      };
      definitions.set(id, definition);
      unschedule(id);
      updateRuntime(definition, {
        status: enabled ? "idle" : "disabled",
        nextCheckAt: undefined
      });
      schedule(definition);
      return readSnapshotRuntime(id);
    },
    deleteMonitor(id) {
      if (!definitions.has(id)) {
        return false;
      }

      unschedule(id);
      definitions.delete(id);
      runtimes.delete(id);
      persist();
      return true;
    },
    start() {
      if (!started) {
        startedAt = now();
      }
      started = true;
      for (const definition of definitions.values()) {
        schedule(definition);
      }
    },
    stop() {
      started = false;
      for (const timer of timers.values()) {
        clearInterval(timer);
      }
      timers.clear();
    },
    runMonitorNow,
    async handleLocalStateChange(trigger) {
      const matching = Array.from(definitions.values()).filter((definition) => (
        definition.enabled && definition.localStateTrigger === trigger
      ));
      return Promise.all(matching.map((definition) => (
        runMonitorNow(definition.id, "local-state")
      )));
    },
    readSnapshot: readManagerSnapshot
  };
}

function createAutomationMonitorSnapshot(
  monitors: AutomationMonitorRuntime[],
  fallbackGeneratedAt: string,
  scheduler: AutomationMonitorSchedulerStatus
): AutomationMonitorSnapshot {
  const publicMonitors = monitors.map((monitor) => createPublicAutomationMonitorRuntime(monitor, scheduler));

  return {
    schemaVersion: 1,
    generatedAt: readLatestRuntimeTimestamp(publicMonitors) ?? fallbackGeneratedAt,
    activeCount: publicMonitors.filter((monitor) => monitor.enabled).length,
    attentionCount: publicMonitors.filter((monitor) => (
      monitor.status === "needs_attention"
      || monitor.status === "blocked"
      || monitor.status === "error"
      || monitor.status === "scheduler_inactive"
    )).length,
    schedulerInactiveCount: publicMonitors.filter((monitor) => monitor.status === "scheduler_inactive").length,
    scheduler,
    monitors: publicMonitors
  };
}

function createInitialRuntime(definition: AutomationMonitorDefinition): AutomationMonitorRuntime {
  return {
    ...definition,
    status: definition.enabled ? "idle" : "disabled",
    checkCount: 0,
    observedSession: definition.sessionName,
    mutatesSession: false,
    runs: []
  };
}

function createRunningAutomationMonitorRun({
  definition,
  runId,
  startedAt,
  trigger
}: {
  definition: AutomationMonitorDefinition;
  runId: string;
  startedAt: string;
  trigger: AutomationMonitorRunTrigger;
}): AutomationMonitorRun {
  return {
    id: runId,
    monitorId: definition.id,
    trigger,
    status: "running",
    startedAt,
    currentStep: "observe_session",
    nextAction: "Wait for the bounded tmux observation.",
    timeline: [
      {
        id: `${runId}:event:1`,
        at: startedAt,
        status: "running",
        step: "observe_session",
        detail: `Started bounded read-only observation for tmux session ${definition.sessionName}.`
      }
    ]
  };
}

function completeAutomationMonitorRun(
  run: AutomationMonitorRun,
  report: TmuxSupervisionReport,
  completedAt: string
): AutomationMonitorRun {
  const status: AutomationMonitorRunStatus = report.status === "observing"
    ? "completed"
    : "attention";
  const nextAction = report.status === "observing"
    ? "Wait for the next scheduled check."
    : "Review the bounded observation before any recovery action.";

  return {
    ...run,
    status,
    completedAt,
    currentStep: "complete",
    latestVerification: report.recommendation.reason,
    nextAction,
    timeline: appendAutomationMonitorRunEvent(run.timeline, {
      id: `${run.id}:event:${run.timeline.length + 1}`,
      at: completedAt,
      status,
      step: "complete",
      detail: report.recommendation.reason
    })
  };
}

function waitForAutomationMonitorRetry(
  run: AutomationMonitorRun,
  at: string,
  failedAttempt: number,
  nextAttempt: number,
  maxAttempts: number,
  retryBackoffMs: number
): AutomationMonitorRun {
  const detail = `Attempt ${failedAttempt} failed. Retrying attempt ${nextAttempt} of ${maxAttempts} after ${formatAutomationMonitorDuration(retryBackoffMs)}.`;
  return {
    ...run,
    status: "waiting",
    currentStep: "observe_session",
    latestVerification: `Attempt ${failedAttempt} failed before verification completed.`,
    nextAction: `Wait for retry attempt ${nextAttempt} of ${maxAttempts}.`,
    timeline: appendAutomationMonitorRunEvent(run.timeline, {
      id: `${run.id}:event:${run.timeline.length + 1}`,
      at,
      status: "waiting",
      step: "observe_session",
      detail
    })
  };
}

function resumeAutomationMonitorRetry(
  run: AutomationMonitorRun,
  at: string,
  attempt: number,
  maxAttempts: number
): AutomationMonitorRun {
  const detail = `Started retry attempt ${attempt} of ${maxAttempts}.`;
  return {
    ...run,
    status: "running",
    currentStep: "observe_session",
    latestVerification: undefined,
    nextAction: "Wait for the bounded tmux observation.",
    timeline: appendAutomationMonitorRunEvent(run.timeline, {
      id: `${run.id}:event:${run.timeline.length + 1}`,
      at,
      status: "running",
      step: "observe_session",
      detail
    })
  };
}

function failAutomationMonitorRun(
  run: AutomationMonitorRun,
  completedAt: string,
  timedOut: boolean,
  timeoutMs: number
): AutomationMonitorRun {
  const status: AutomationMonitorRunStatus = timedOut ? "expired" : "failed";
  const latestVerification = timedOut
    ? `The bounded tmux observation exceeded its ${timeoutMs / 1_000}s timeout.`
    : "The bounded tmux observation failed before verification completed.";
  const nextAction = timedOut
    ? "Run again or increase the monitor timeout."
    : "Inspect monitor readiness and run again.";

  return {
    ...run,
    status,
    completedAt,
    currentStep: "complete",
    latestVerification,
    nextAction,
    timeline: appendAutomationMonitorRunEvent(run.timeline, {
      id: `${run.id}:event:${run.timeline.length + 1}`,
      at: completedAt,
      status,
      step: "complete",
      detail: latestVerification
    })
  };
}

function formatAutomationMonitorDuration(durationMs: number): string {
  return durationMs % 1_000 === 0
    ? `${durationMs / 1_000}s`
    : `${durationMs}ms`;
}

function cancelAutomationMonitorRun(
  run: AutomationMonitorRun,
  completedAt: string
): AutomationMonitorRun {
  const latestVerification = "The bounded tmux observation was stopped before completion.";
  return {
    ...run,
    status: "cancelled",
    completedAt,
    currentStep: "complete",
    latestVerification,
    nextAction: "Run the monitor again when ready.",
    timeline: appendAutomationMonitorRunEvent(run.timeline, {
      id: `${run.id}:event:${run.timeline.length + 1}`,
      at: completedAt,
      status: "cancelled",
      step: "complete",
      detail: latestVerification
    })
  };
}

function prependAutomationMonitorRun(
  runs: AutomationMonitorRun[],
  run: AutomationMonitorRun
): AutomationMonitorRun[] {
  return [run, ...runs.filter((candidate) => candidate.id !== run.id)]
    .slice(0, MAX_AUTOMATION_MONITOR_RUNS);
}

function replaceAutomationMonitorRun(
  runs: AutomationMonitorRun[],
  run: AutomationMonitorRun
): AutomationMonitorRun[] {
  return runs.map((candidate) => candidate.id === run.id ? run : candidate)
    .slice(0, MAX_AUTOMATION_MONITOR_RUNS);
}

function appendAutomationMonitorRunEvent(
  events: AutomationMonitorRunEvent[],
  event: AutomationMonitorRunEvent
): AutomationMonitorRunEvent[] {
  return [...events, event].slice(-MAX_AUTOMATION_MONITOR_RUN_EVENTS);
}

function expireInterruptedAutomationMonitorRuns(
  runtime: AutomationMonitorRuntime,
  completedAt: string
): AutomationMonitorRuntime {
  const interrupted = runtime.runs.filter(isActiveAutomationMonitorRun);
  if (interrupted.length === 0) {
    return runtime;
  }

  const runs = runtime.runs.map((run) => {
    if (!isActiveAutomationMonitorRun(run)) {
      return run;
    }
    const latestVerification = "skfiy restarted before this observation completed.";
    return {
      ...run,
      status: "expired" as const,
      completedAt,
      currentStep: "complete" as const,
      latestVerification,
      nextAction: "Run the monitor again.",
      timeline: appendAutomationMonitorRunEvent(run.timeline, {
        id: `${run.id}:event:${run.timeline.length + 1}`,
        at: completedAt,
        status: "expired",
        step: "complete",
        detail: latestVerification
      })
    };
  });

  return {
    ...runtime,
    activeRunId: undefined,
    checkCount: runtime.checkCount + interrupted.length,
    lastCheckedAt: completedAt,
    lastChangedAt: completedAt,
    lastError: "Automation monitor run expired because skfiy restarted.",
    lastResult: "error",
    lastResultAt: completedAt,
    status: "error",
    runs
  };
}

function createInactiveAutomationMonitorScheduler(): AutomationMonitorSchedulerStatus {
  return {
    state: "inactive",
    scope: "app-process",
    owner: "skfiy",
    activeTimerCount: 0,
    mutatesSession: false,
    reason: "Open skfiy to resume interval checks."
  };
}

function createPublicAutomationMonitorRuntime(
  monitor: AutomationMonitorRuntime,
  scheduler: AutomationMonitorSchedulerStatus
): AutomationMonitorRuntime {
  const lastResult = monitor.lastResult ?? readMonitorLastResult(monitor.status);
  const lastResultAt = monitor.lastResultAt ?? monitor.lastCheckedAt;
  const status = readPublicAutomationMonitorStatus(monitor, scheduler);

  return {
    ...monitor,
    status,
    observedSession: monitor.observedSession ?? monitor.sessionName,
    schedulerState: scheduler.state,
    schedulerScope: scheduler.scope,
    mutatesSession: false,
    ...(lastResult ? { lastResult } : {}),
    ...(lastResultAt ? { lastResultAt } : {})
  };
}

function readPublicAutomationMonitorStatus(
  monitor: AutomationMonitorRuntime,
  scheduler: AutomationMonitorSchedulerStatus
): AutomationMonitorStatus {
  if (!monitor.enabled) {
    return "disabled";
  }

  if (monitor.activeRunId) {
    return "observing";
  }

  if (scheduler.state === "inactive" && monitor.status === "observing") {
    return "scheduler_inactive";
  }

  return monitor.status;
}

function normalizeAutomationMonitorStoreSnapshot(value: unknown): AutomationMonitorStoreSnapshot {
  const record = readRecord(value);
  const monitors = Array.isArray(record?.monitors) ? record.monitors : [];
  const definitions = monitors
    .map(normalizeAutomationMonitorDefinition)
    .filter((monitor): monitor is AutomationMonitorDefinition => Boolean(monitor));
  const definitionsById = new Map(definitions.map((definition) => [definition.id, definition]));
  const runtimeValues = Array.isArray(record?.runtimes) ? record.runtimes : [];
  const runtimes = runtimeValues
    .map((runtime) => normalizeAutomationMonitorRuntime(runtime, definitionsById))
    .filter((runtime): runtime is AutomationMonitorRuntime => Boolean(runtime));

  return {
    schemaVersion: 1,
    monitors: definitions,
    runtimes
  };
}

function normalizeAutomationMonitorDefinition(value: unknown): AutomationMonitorDefinition | undefined {
  const record = readRecord(value);
  if (!record) {
    return undefined;
  }

  const sessionName = typeof record.sessionName === "string"
    ? normalizeMonitorSessionName(record.sessionName)
    : undefined;
  if (!sessionName) {
    return undefined;
  }

  const nowIso = new Date(0).toISOString();
  const timeoutMs = normalizeMonitorTimeoutMs(record.timeoutMs);
  const maxAttempts = normalizeMonitorMaxAttempts(record.maxAttempts);
  const retryBackoffMs = normalizeMonitorRetryBackoffMs(record.retryBackoffMs);
  const localStateTrigger = normalizeMonitorLocalStateTrigger(record.localStateTrigger);
  return {
    id: typeof record.id === "string" && record.id.trim()
      ? record.id.trim()
      : createTmuxMonitorId(sessionName),
    kind: "tmux-session",
    label: readMonitorLabel(typeof record.label === "string" ? record.label : undefined, sessionName),
    enabled: typeof record.enabled === "boolean" ? record.enabled : true,
    intervalMs: normalizeMonitorIntervalMs(record.intervalMs),
    timeoutMs,
    maxAttempts,
    retryBackoffMs,
    ...(localStateTrigger ? { localStateTrigger } : {}),
    sessionName,
    preview: createTmuxAutomationMonitorPreview(
      sessionName,
      timeoutMs,
      maxAttempts,
      retryBackoffMs,
      localStateTrigger
    ),
    createdAt: typeof record.createdAt === "string" ? record.createdAt : nowIso,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : nowIso
  };
}

function normalizeAutomationMonitorRuntime(
  value: unknown,
  definitionsById: Map<string, AutomationMonitorDefinition>
): AutomationMonitorRuntime | undefined {
  const record = readRecord(value);
  if (!record) {
    return undefined;
  }

  const id = typeof record.id === "string" ? record.id.trim() : "";
  const definition = definitionsById.get(id) ?? normalizeAutomationMonitorDefinition(value);
  if (!definition) {
    return undefined;
  }

  const status = normalizeAutomationMonitorStatus(record.status);
  const lastResult = normalizeAutomationMonitorLastResult(record.lastResult);
  const checkCount = typeof record.checkCount === "number" && Number.isFinite(record.checkCount)
    ? Math.max(0, Math.round(record.checkCount))
    : 0;
  const lastReport = readRecord(record.lastReport);
  const runs = normalizeAutomationMonitorRuns(record.runs, definition);
  const activeRunId = typeof record.activeRunId === "string"
    && runs.some((run) => run.id === record.activeRunId && isActiveAutomationMonitorRun(run))
    ? record.activeRunId
    : undefined;

  return {
    ...createInitialRuntime(definition),
    ...definition,
    status,
    checkCount,
    ...(typeof record.lastCheckedAt === "string" ? { lastCheckedAt: record.lastCheckedAt } : {}),
    ...(typeof record.nextCheckAt === "string" ? { nextCheckAt: record.nextCheckAt } : {}),
    ...(typeof record.lastChangedAt === "string" ? { lastChangedAt: record.lastChangedAt } : {}),
    ...(typeof record.lastSummary === "string" ? { lastSummary: record.lastSummary } : {}),
    ...(typeof record.lastError === "string" ? { lastError: record.lastError } : {}),
    ...(lastResult ? { lastResult } : {}),
    ...(typeof record.lastResultAt === "string" ? { lastResultAt: record.lastResultAt } : {}),
    ...(lastReport ? { lastReport: lastReport as unknown as TmuxSupervisionReport } : {}),
    ...(activeRunId ? { activeRunId } : {}),
    runs
  };
}

function normalizeAutomationMonitorRuns(
  value: unknown,
  definition: AutomationMonitorDefinition
): AutomationMonitorRun[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((run) => normalizeAutomationMonitorRun(run, definition))
    .filter((run): run is AutomationMonitorRun => Boolean(run))
    .slice(0, MAX_AUTOMATION_MONITOR_RUNS);
}

function normalizeAutomationMonitorRun(
  value: unknown,
  definition: AutomationMonitorDefinition
): AutomationMonitorRun | undefined {
  const record = readRecord(value);
  if (!record) {
    return undefined;
  }

  const sequence = readAutomationMonitorRunSequence(record.id, definition.id);
  const status = normalizeAutomationMonitorRunStatus(record.status);
  const startedAt = typeof record.startedAt === "string" ? record.startedAt : undefined;
  if (!sequence || !status || !startedAt) {
    return undefined;
  }

  const id = createAutomationMonitorRunId(definition.id, sequence);
  const timelineValues = Array.isArray(record.timeline) ? record.timeline : [];
  const timeline = timelineValues
    .map((event, index) => normalizeAutomationMonitorRunEvent(event, id, index + 1))
    .filter((event): event is AutomationMonitorRunEvent => Boolean(event))
    .slice(-MAX_AUTOMATION_MONITOR_RUN_EVENTS);

  return {
    id,
    monitorId: definition.id,
    trigger: normalizeAutomationMonitorRunTrigger(record.trigger),
    status,
    startedAt,
    ...(typeof record.completedAt === "string" ? { completedAt: record.completedAt } : {}),
    currentStep: normalizeAutomationMonitorRunStep(record.currentStep),
    ...(typeof record.latestVerification === "string"
      ? { latestVerification: readBoundedAutomationMonitorText(record.latestVerification, 500) }
      : {}),
    nextAction: typeof record.nextAction === "string"
      ? readBoundedAutomationMonitorText(record.nextAction, 300)
      : "Inspect the latest run state.",
    timeline
  };
}

function normalizeAutomationMonitorRunEvent(
  value: unknown,
  runId: string,
  sequence: number
): AutomationMonitorRunEvent | undefined {
  const record = readRecord(value);
  const status = normalizeAutomationMonitorRunStatus(record?.status);
  if (!record || !status || typeof record.at !== "string") {
    return undefined;
  }

  return {
    id: `${runId}:event:${sequence}`,
    at: record.at,
    status,
    step: normalizeAutomationMonitorRunStep(record.step),
    detail: typeof record.detail === "string"
      ? readBoundedAutomationMonitorText(record.detail, 500)
      : "Automation run state changed."
  };
}

function normalizeAutomationMonitorRunStatus(
  value: unknown
): AutomationMonitorRunStatus | undefined {
  return (
    value === "queued"
    || value === "running"
    || value === "waiting"
    || value === "attention"
    || value === "completed"
    || value === "failed"
    || value === "cancelled"
    || value === "expired"
  )
    ? value
    : undefined;
}

function normalizeAutomationMonitorRunTrigger(value: unknown): AutomationMonitorRunTrigger {
  return value === "scheduled" || value === "local-state" ? value : "manual";
}

function isActiveAutomationMonitorRun(run: AutomationMonitorRun): boolean {
  return run.status === "running" || run.status === "waiting";
}

function normalizeAutomationMonitorRunStep(value: unknown): AutomationMonitorRunStep {
  return value === "evaluate_observation" || value === "complete"
    ? value
    : "observe_session";
}

function readAutomationMonitorRunSequence(value: unknown, monitorId: string): number | undefined {
  if (typeof value !== "string" || !value.startsWith(`${monitorId}:run:`)) {
    return undefined;
  }
  const sequence = Number(value.slice(`${monitorId}:run:`.length));
  return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : undefined;
}

function readBoundedAutomationMonitorText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function normalizeAutomationMonitorStatus(value: unknown): AutomationMonitorStatus {
  return (
    value === "observing"
    || value === "needs_attention"
    || value === "blocked"
    || value === "idle"
    || value === "disabled"
    || value === "error"
    || value === "scheduler_inactive"
  )
    ? value
    : "idle";
}

function normalizeAutomationMonitorLastResult(value: unknown): AutomationMonitorLastResult | undefined {
  return (
    value === "observing"
    || value === "needs_attention"
    || value === "blocked"
    || value === "error"
  )
    ? value
    : undefined;
}

function readMonitorLastResult(status: AutomationMonitorStatus): AutomationMonitorLastResult | undefined {
  return normalizeAutomationMonitorLastResult(status);
}

function normalizeMonitorSessionName(value: string): string {
  const sessionName = value.trim();
  if (!/^[A-Za-z0-9_.:-]+$/u.test(sessionName)) {
    throw new Error("Automation monitor tmux session name is invalid.");
  }
  return sessionName;
}

function readMonitorLabel(label: string | undefined, sessionName: string): string {
  const trimmed = label?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : sessionName;
}

function normalizeMonitorIntervalMs(value: unknown): number {
  const intervalMs = typeof value === "number" && Number.isFinite(value)
    ? Math.round(value)
    : 300_000;
  return Math.max(30_000, intervalMs);
}

function normalizeMonitorTimeoutMs(value: unknown): number {
  const timeoutMs = typeof value === "number" && Number.isFinite(value)
    ? Math.round(value)
    : 30_000;
  return Math.min(300_000, Math.max(1_000, timeoutMs));
}

function normalizeMonitorMaxAttempts(value: unknown): number {
  const maxAttempts = typeof value === "number" && Number.isFinite(value)
    ? Math.round(value)
    : 1;
  return Math.min(3, Math.max(1, maxAttempts));
}

function normalizeMonitorRetryBackoffMs(value: unknown): number {
  const retryBackoffMs = typeof value === "number" && Number.isFinite(value)
    ? Math.round(value)
    : 5_000;
  return Math.min(300_000, Math.max(1_000, retryBackoffMs));
}

function normalizeMonitorLocalStateTrigger(
  value: unknown
): AutomationMonitorLocalStateTrigger | undefined {
  return value === "app-resume" ? value : undefined;
}

function createTmuxAutomationMonitorPreview(
  sessionName: string,
  timeoutMs: number,
  maxAttempts = 1,
  retryBackoffMs = 5_000,
  localStateTrigger?: AutomationMonitorLocalStateTrigger
): AutomationMonitorDefinitionPreview {
  return {
    adapter: "tmux-supervision",
    triggerModes: localStateTrigger
      ? ["manual", "scheduled", "local-state"]
      : ["manual", "scheduled"],
    target: {
      kind: "tmux-session",
      sessionName
    },
    requiredPermissions: [],
    readWriteBehavior: "read-only",
    approvalMode: "not-required",
    timeoutMs,
    maxAttempts,
    retryBackoffMs,
    ...(localStateTrigger ? { localStateTrigger } : {}),
    verification: "tmux session, window, pane, and bounded recent pane-output observation",
    mutatesSession: false
  };
}

function createTmuxMonitorId(sessionName: string): string {
  return `tmux-session:${sessionName}`;
}

function createDuplicateMonitorIdentity(
  source: AutomationMonitorDefinition,
  definitions: Map<string, AutomationMonitorDefinition>
): { id: string; label: string } {
  let copyNumber = 1;
  while (true) {
    const suffix = copyNumber === 1 ? ":copy" : `:copy-${copyNumber}`;
    const id = `${source.id}${suffix}`;
    if (!definitions.has(id)) {
      return {
        id,
        label: `${source.label} copy${copyNumber === 1 ? "" : ` ${copyNumber}`}`
      };
    }
    copyNumber += 1;
  }
}

function createAutomationMonitorRunId(monitorId: string, sequence: number): string {
  return `${monitorId}:run:${sequence}`;
}

function readNextAutomationMonitorRunSequence(runtime: AutomationMonitorRuntime): number {
  const latestSequence = runtime.runs.reduce((maximum, run) => (
    Math.max(maximum, readAutomationMonitorRunSequence(run.id, runtime.id) ?? 0)
  ), runtime.checkCount);
  return latestSequence + 1;
}

function addMilliseconds(isoDate: string, intervalMs: number): string {
  const time = Date.parse(isoDate);
  if (!Number.isFinite(time)) {
    return new Date(Date.now() + intervalMs).toISOString();
  }
  return new Date(time + intervalMs).toISOString();
}

function readLatestRuntimeTimestamp(monitors: AutomationMonitorRuntime[]): string | undefined {
  const timestamps = monitors
    .flatMap((monitor) => [
      monitor.lastCheckedAt,
      monitor.lastChangedAt,
      monitor.lastResultAt,
      ...monitor.runs.flatMap((run) => [run.startedAt, run.completedAt])
    ])
    .filter((value): value is string => typeof value === "string")
    .filter((value) => Number.isFinite(Date.parse(value)))
    .sort((left, right) => Date.parse(right) - Date.parse(left));

  return timestamps[0];
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}
