import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("smoke process matching", () => {
  const modulePath = path.join(process.cwd(), "scripts", "skfiy-process-matching.mjs");

  it("matches real skfiy app bundle processes without matching runner command arguments", async () => {
    const { filterSkfiyAppProcessLines } = await import(pathToFileURL(modulePath).href) as {
      filterSkfiyAppProcessLines: (lines: string[]) => string[];
    };

    expect(filterSkfiyAppProcessLines([
      "80605 npm run dogfood:tester -- --app /repo/dist/skfiy.app --tester-id local",
      "80673 node scripts/smoke-ui-product.mjs --app /repo/dist/skfiy.app --output ui.json",
      "80749 /repo/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9310",
      "80750 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)"
    ])).toEqual([
      "80749 /repo/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9310",
      "80750 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)"
    ]);
  });

  it("matches only skfiy-owned Ghostty smoke sessions", async () => {
    const {
      filterSkfiyGhosttySessionProcessLines,
      parseProcessIds
    } = await import(pathToFileURL(modulePath).href) as {
      filterSkfiyGhosttySessionProcessLines: (lines: string[]) => string[];
      parseProcessIds: (lines: string[]) => number[];
    };
    const lines = [
      "24984 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title",
      "24985 /Users/tester/Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title",
      "25020 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=user-terminal",
      "25021 node scripts/smoke-ghostty-product.mjs --pattern /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell",
      "25022 /Applications/Ghostty.app/Contents/MacOS/ghostty --shell-integration-features=no-title --title=skfiy-shell"
    ];

    const matches = filterSkfiyGhosttySessionProcessLines(lines);

    expect(matches).toEqual([
      lines[0],
      lines[1],
      lines[4]
    ]);
    expect(parseProcessIds(matches)).toEqual([24984, 24985, 25022]);
  });

  it("identifies only post-baseline processes and keeps the frozen command identity", async () => {
    const {
      filterTrackedProcessLines,
      findNewProcessLines
    } = await import(pathToFileURL(modulePath).href) as {
      filterTrackedProcessLines: (trackedLines: string[], currentLines: string[]) => string[];
      findNewProcessLines: (baselineLines: string[], currentLines: string[]) => string[];
    };
    const baseline = [
      "24984 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title"
    ];
    const current = [
      ...baseline,
      "25022 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title",
      "25023 /Users/tester/Applications/Ghostty.app/Contents/MacOS/ghostty --shell-integration-features=no-title --title=skfiy-shell"
    ];

    const owned = findNewProcessLines(baseline, current);

    expect(owned).toEqual(current.slice(1));
    expect(findNewProcessLines(baseline, [
      "24984 /tmp/reused/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell"
    ])).toEqual([]);
    expect(filterTrackedProcessLines(owned, [
      baseline[0],
      owned[0],
      "25023 /tmp/reused/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell"
    ])).toEqual([owned[0]]);
  });

  it("adds a stable process-start fingerprint so identical argv cannot match a reused pid", async () => {
    const {
      createStartedProcessIdentityLines,
      filterTrackedProcessLines
    } = await import(pathToFileURL(modulePath).href) as {
      createStartedProcessIdentityLines: (lines: string[]) => string[];
      filterTrackedProcessLines: (trackedLines: string[], currentLines: string[]) => string[];
    };
    const command =
      "/Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title";
    const first = createStartedProcessIdentityLines([
      `25022 Sun Jul 12 02:12:34 2026 ${command}`
    ]);
    const reused = createStartedProcessIdentityLines([
      `25022 Sun Jul 12 02:13:55 2026 ${command}`
    ]);

    expect(first).toEqual([
      `25022 ${command} __skfiy-process-start=Sun_Jul_12_02:12:34_2026`
    ]);
    expect(filterTrackedProcessLines(first, first)).toEqual(first);
    expect(filterTrackedProcessLines(first, reused)).toEqual([]);
  });

  it("narrows a post-baseline skfiy launch to the smoke CDP root and its descendants", async () => {
    const {
      filterSkfiyLaunchRootProcessLines,
      filterTrackedProcessLines,
      findNewProcessLines,
      findProcessTreeLines
    } = await import(pathToFileURL(modulePath).href) as {
      filterSkfiyLaunchRootProcessLines: (lines: string[], port: number) => string[];
      filterTrackedProcessLines: (trackedLines: string[], currentLines: string[]) => string[];
      findNewProcessLines: (baselineLines: string[], currentLines: string[]) => string[];
      findProcessTreeLines: (rootLines: string[], currentLines: string[]) => string[];
    };
    const baseline = [
      "31000 1 /repo/dist/skfiy.app/Contents/MacOS/skfiy",
      "31001 31000 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper.app/Contents/MacOS/Electron Helper"
    ];
    const concurrentUserLaunch = [
      "31005 1 /repo/dist/skfiy.app/Contents/MacOS/skfiy",
      "31006 31005 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper.app/Contents/MacOS/Electron Helper"
    ];
    const smokeLaunch = [
      "31010 1 /repo/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9310",
      "31011 31010 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)",
      "31012 31011 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper (Renderer).app/Contents/MacOS/Electron Helper (Renderer)"
    ];
    const unrelatedPortArgument =
      "31020 1 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper.app/Contents/MacOS/Electron Helper --remote-debugging-port=9310";
    const current = [
      ...baseline,
      ...concurrentUserLaunch,
      ...smokeLaunch,
      unrelatedPortArgument
    ];
    const postBaseline = findNewProcessLines(baseline, current);
    const launchRoots = filterSkfiyLaunchRootProcessLines(postBaseline, 9310);

    expect(launchRoots).toEqual([smokeLaunch[0]]);
    expect(findProcessTreeLines(launchRoots, current)).toEqual(smokeLaunch);
    expect(filterTrackedProcessLines([smokeLaunch[1]], [
      smokeLaunch[0],
      smokeLaunch[1].replace("31011 31010", "31011 1")
    ])).toEqual([smokeLaunch[1].replace("31011 31010", "31011 1")]);
  });

  it("gracefully terminates only smoke-owned processes and force-kills stubborn owned ones", async () => {
    const lifecyclePath = path.join(process.cwd(), "scripts", "smoke-owned-processes.mjs");
    const { cleanupOwnedProcesses } = await import(pathToFileURL(lifecyclePath).href) as {
      cleanupOwnedProcesses: (options: Record<string, unknown>) => Promise<{
        ownedProcessLines: string[];
        remainingOwnedProcessLines: string[];
        currentProcessLines: string[];
      }>;
    };
    const baseline = [
      "24984 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell"
    ];
    const ownedGraceful =
      "25022 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell";
    const ownedStubborn =
      "25023 /Users/tester/Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell";
    let current = [...baseline, ownedGraceful, ownedStubborn];
    const signals: Array<{ pid: number; signal: string }> = [];

    const result = await cleanupOwnedProcesses({
      baselineProcessLines: baseline,
      readCurrentProcessLines: async () => [...current],
      terminateProcess: (pid: number, signal: string) => {
        signals.push({ pid, signal });
        if (pid === 25022 || signal === "SIGKILL") {
          current = current.filter((line) => !line.startsWith(`${pid} `));
        }
      },
      sleep: async () => undefined,
      gracefulTimeoutMs: 100,
      forceTimeoutMs: 100,
      pollIntervalMs: 100
    });

    expect(signals).toEqual([
      { pid: 25022, signal: "SIGTERM" },
      { pid: 25023, signal: "SIGTERM" },
      { pid: 25023, signal: "SIGKILL" }
    ]);
    expect(result).toEqual({
      ownedProcessLines: [ownedGraceful, ownedStubborn],
      targetedProcessIds: [25022, 25023],
      remainingOwnedProcessLines: [],
      currentProcessLines: baseline
    });
  });

  it("cleans only identities frozen after launch and ignores later or reused processes", async () => {
    const lifecyclePath = path.join(process.cwd(), "scripts", "smoke-owned-processes.mjs");
    const { cleanupTrackedProcesses } = await import(pathToFileURL(lifecyclePath).href) as {
      cleanupTrackedProcesses: (options: Record<string, unknown>) => Promise<{
        targetedProcessIds: number[];
        remainingOwnedProcessLines: string[];
        currentProcessLines: string[];
      }>;
    };
    const baseline = "31000 /repo/dist/skfiy.app/Contents/MacOS/skfiy";
    const frozenOwned = "31010 /repo/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9310";
    const laterUserLaunch = "31020 /repo/dist/skfiy.app/Contents/MacOS/skfiy";
    const reusedPid = "31011 /tmp/other-process --remote-debugging-port=9310";
    let current = [baseline, frozenOwned, laterUserLaunch, reusedPid];
    const signals: Array<{ pid: number; signal: string }> = [];

    const result = await cleanupTrackedProcesses({
      trackedProcessLines: [
        frozenOwned,
        "31011 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper.app/Contents/MacOS/Electron Helper"
      ],
      readCurrentProcessLines: async () => [...current],
      terminateProcess: (pid: number, signal: string) => {
        signals.push({ pid, signal });
        current = current.filter((line) => !line.startsWith(`${pid} `));
      },
      sleep: async () => undefined,
      gracefulTimeoutMs: 100,
      forceTimeoutMs: 100,
      pollIntervalMs: 100
    });

    expect(signals).toEqual([{ pid: 31010, signal: "SIGTERM" }]);
    expect(result.targetedProcessIds).toEqual([31010]);
    expect(result.remainingOwnedProcessLines).toEqual([]);
    expect(result.currentProcessLines).toEqual([baseline, laterUserLaunch, reusedPid]);
  });

  it("freezes only replay-proven Ghostty identities and ignores concurrent same-title sessions", async () => {
    const lifecyclePath = path.join(process.cwd(), "scripts", "smoke-owned-processes.mjs");
    const {
      freezeProvenProcessIdentities,
      markProvenProcessIdentities,
      readSmokeProcessOwnershipProof
    } = await import(pathToFileURL(lifecyclePath).href) as {
      freezeProvenProcessIdentities: (options: Record<string, unknown>) => Promise<{
        newlyTrackedProcessLines: string[];
        trackedProcessLines: string[];
      }>;
      markProvenProcessIdentities: (options: Record<string, unknown>) => string[];
      readSmokeProcessOwnershipProof: (
        value: unknown,
        expectedMarker: string
      ) => { marker: string; processIds: number[] } | undefined;
    };
    const marker = "ghostty-smoke-run-1";
    const baseline = [
      "24984 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell"
    ];
    const smokeOwned =
      "25022 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title";
    const concurrentSameTitle =
      "25023 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title";
    const laterSameTitle =
      "25024 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title";
    let current = [...baseline, smokeOwned, concurrentSameTitle];

    expect(readSmokeProcessOwnershipProof({
      marker,
      processIds: [25022, 25022, 25023.5, -1]
    }, marker)).toEqual({
      marker,
      processIds: [25022]
    });
    expect(readSmokeProcessOwnershipProof({ marker: "another-run", processIds: [25022] }, marker))
      .toBeUndefined();

    const frozen = await freezeProvenProcessIdentities({
      baselineProcessLines: baseline,
      ownershipMarker: marker,
      previouslyTrackedProcessLines: [],
      provenProcessIds: [24984, 25022],
      readCurrentProcessLines: async () => [...current]
    });

    const frozenOwned = `${smokeOwned} __skfiy-smoke-owner=${marker}`;
    expect(frozen.newlyTrackedProcessLines).toEqual([frozenOwned]);
    expect(frozen.trackedProcessLines).toEqual([frozenOwned]);

    current = [...current, laterSameTitle];
    const signals: Array<{ pid: number; signal: string }> = [];
    const cleanup = await cleanupTrackedProcessesForTest({
      trackedProcessLines: frozen.trackedProcessLines,
      readCurrentProcessLines: async () => markProvenProcessIdentities({
        ownershipMarker: marker,
        processLines: current,
        provenProcessIds: [25022]
      }),
      terminateProcess: (pid, signal) => {
        signals.push({ pid, signal });
        current = current.filter((line) => !line.startsWith(`${pid} `));
      }
    });

    expect(signals).toEqual([{ pid: 25022, signal: "SIGTERM" }]);
    expect(cleanup.remainingOwnedProcessLines).toEqual([]);
    expect(current).toEqual([
      ...baseline,
      concurrentSameTitle,
      laterSameTitle
    ]);
  });

  it("runs owned-process cleanup once before exiting on smoke termination signals", async () => {
    const lifecyclePath = path.join(process.cwd(), "scripts", "smoke-owned-processes.mjs");
    const { installSmokeSignalCleanup } = await import(pathToFileURL(lifecyclePath).href) as {
      installSmokeSignalCleanup: (options: Record<string, unknown>) => {
        dispose: () => void;
      };
    };
    const processLike = new EventEmitter() as EventEmitter & { exitCode?: number };
    let releaseCleanup: (() => void) | undefined;
    const cleanupGate = new Promise<void>((resolve) => {
      releaseCleanup = resolve;
    });
    const cleanupReasons: unknown[] = [];
    const exits: number[] = [];

    installSmokeSignalCleanup({
      processLike,
      cleanup: async (reason: unknown) => {
        cleanupReasons.push(reason);
        await cleanupGate;
      },
      exit: (code: number) => {
        exits.push(code);
      }
    });

    processLike.emit("SIGTERM");
    processLike.emit("SIGINT");
    await Promise.resolve();

    expect(cleanupReasons).toEqual([{ kind: "signal", signal: "SIGTERM" }]);
    expect(exits).toEqual([]);

    releaseCleanup?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(exits).toEqual([143]);
    expect(processLike.exitCode).toBe(143);
    expect(processLike.listenerCount("SIGHUP")).toBe(0);
    expect(processLike.listenerCount("SIGINT")).toBe(0);
    expect(processLike.listenerCount("SIGTERM")).toBe(0);
  });

  it("reports signal cleanup failures and exits non-zero", async () => {
    const lifecyclePath = path.join(process.cwd(), "scripts", "smoke-owned-processes.mjs");
    const { installSmokeSignalCleanup } = await import(pathToFileURL(lifecyclePath).href) as {
      installSmokeSignalCleanup: (options: Record<string, unknown>) => {
        dispose: () => void;
      };
    };
    const processLike = new EventEmitter() as EventEmitter & { exitCode?: number };
    const cleanupErrors: string[] = [];
    const exits: number[] = [];

    installSmokeSignalCleanup({
      processLike,
      cleanup: async () => {
        throw new Error("owned Ghostty cleanup failed");
      },
      onCleanupError: (error: Error) => {
        cleanupErrors.push(error.message);
      },
      exit: (code: number) => {
        exits.push(code);
      }
    });

    processLike.emit("SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(cleanupErrors).toEqual(["owned Ghostty cleanup failed"]);
    expect(exits).toEqual([1]);
    expect(processLike.exitCode).toBe(1);
  });

  it("uses ownership-aware Ghostty cleanup in both product smokes", () => {
    const sources = [
      "smoke-ui-product.mjs",
      "smoke-ghostty-product.mjs"
    ].map((scriptName) =>
      readFileSync(path.join(process.cwd(), "scripts", scriptName), "utf8")
    );

    for (const source of sources) {
      expect(source).toContain("freezeProvenProcessIdentities");
      expect(source).toContain("cleanupTrackedProcesses");
      expect(source).toContain("createGhosttyOwnershipBindingExpression");
      expect(source).toContain("ownedGhosttyProcessLines");
      expect(source).toContain("baselineGhosttyProcessLines");
      expect(source).toContain("remainingOwnedProcessLines");
      expect(source).toContain("installSmokeSignalCleanup");
      expect(source).toContain("signalCleanup.dispose()");
      expect(source).not.toContain("cleanupOwnedProcesses");
      expect(source).not.toContain('evidence.skfiyGhosttyCleanup = "kept-open"');
      expect(source).not.toContain("quitSkfiyGhosttySessions");
    }
  });

  it("keeps packaged UI app cleanup ownership-aware without bundle-wide quit", () => {
    const source = readFileSync(
      path.join(process.cwd(), "scripts", "smoke-ui-product.mjs"),
      "utf8"
    );

    expect(source).toContain("baselineSkfiyProcessLines = await readSkfiyProcesses()");
    expect(source).toContain("findNewProcessLines(");
    expect(source).toContain("filterSkfiyLaunchRootProcessLines(");
    expect(source).toContain("findProcessTreeLines(");
    expect(source).toContain("readParentedProcessLines(SKFIY_APP_PROCESS_PATTERN)");
    expect(source).toContain("cleanupTrackedProcesses({");
    expect(source).toContain("trackedProcessLines: ownedSkfiyProcessLines");
    expect(source).toContain("skfiyAppOwnedProcessIdsAfterCleanup");
    expect(source).toContain("skfiy-app-cleanup-failed");
    expect(source).not.toContain("tell application id");
    expect(source).not.toContain("quitSkfiy()");
  });

  it("keeps packaged Ghostty app cleanup ownership-aware without bundle-wide quit", () => {
    const source = readFileSync(
      path.join(process.cwd(), "scripts", "smoke-ghostty-product.mjs"),
      "utf8"
    );
    const cleanupStart = source.indexOf("async function performRunCleanup");
    const cleanupEnd = source.indexOf("const signalCleanup", cleanupStart);
    const cleanupSource = source.slice(cleanupStart, cleanupEnd);

    expect(source).toContain("baselineSkfiyProcessLines = await readSkfiyProcesses()");
    expect(source).toContain("skfiyAppCdpPortConflictProcessIds");
    expect(source).toContain("freezeOwnedSkfiyProcesses");
    expect(source).toContain("waitForOwnedSkfiyLaunch");
    expect(source).toContain("filterSkfiyLaunchRootProcessLines");
    expect(source).toContain("findProcessTreeLines");
    expect(source).toContain("readParentedProcessLines(SKFIY_APP_PROCESS_PATTERN)");
    expect(source).toContain("trackedProcessLines: ownedSkfiyProcessLines");
    expect(source).toContain("skfiy-app-cleanup-failed");
    expect(cleanupSource).toContain("await freezeSkfiyOwnership();");
    expect(cleanupSource.indexOf("await freezeSkfiyOwnership();"))
      .toBeLessThan(cleanupSource.indexOf("await cleanupSkfiyOwnership();"));
    expect(source).not.toContain("tell application id");
    expect(source).not.toContain("quitSkfiy()");
  });

  it("keeps product smoke scripts off the broad dist/skfiy.app process pattern", () => {
    const productScripts = [
      "smoke-ui-product.mjs",
      "smoke-ghostty-product.mjs",
      "smoke-chrome-product.mjs",
      "smoke-finder-product.mjs"
    ];

    for (const scriptName of productScripts) {
      const source = readFileSync(path.join(process.cwd(), "scripts", scriptName), "utf8");
      expect(source).toContain("SKFIY_APP_PROCESS_PATTERN");
      expect(source).not.toContain("dist/skfiy.app|/skfiy.app/Contents/MacOS|Electron.*skfiy");
    }
  });
});

async function cleanupTrackedProcessesForTest({
  trackedProcessLines,
  readCurrentProcessLines,
  terminateProcess
}: {
  trackedProcessLines: string[];
  readCurrentProcessLines: () => Promise<string[]>;
  terminateProcess: (pid: number, signal: string) => void;
}) {
  const lifecyclePath = path.join(process.cwd(), "scripts", "smoke-owned-processes.mjs");
  const { cleanupTrackedProcesses } = await import(pathToFileURL(lifecyclePath).href) as {
    cleanupTrackedProcesses: (options: Record<string, unknown>) => Promise<{
      remainingOwnedProcessLines: string[];
    }>;
  };

  return cleanupTrackedProcesses({
    trackedProcessLines,
    readCurrentProcessLines,
    terminateProcess,
    sleep: async () => undefined,
    gracefulTimeoutMs: 100,
    forceTimeoutMs: 100,
    pollIntervalMs: 100
  });
}
