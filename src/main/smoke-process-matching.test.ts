import { readFileSync } from "node:fs";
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

  it("uses ownership-aware Ghostty cleanup in both product smokes", () => {
    const sources = [
      "smoke-ui-product.mjs",
      "smoke-ghostty-product.mjs"
    ].map((scriptName) =>
      readFileSync(path.join(process.cwd(), "scripts", scriptName), "utf8")
    );

    for (const source of sources) {
      expect(source).toContain("cleanupOwnedProcesses");
      expect(source).toContain("baselineGhosttyProcessLines");
      expect(source).toContain("remainingOwnedProcessLines");
      expect(source).not.toContain("quitSkfiyGhosttySessions");
    }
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
