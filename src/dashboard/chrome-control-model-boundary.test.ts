import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  readChromeControlCommandHints,
  readChromeControlState,
  readChromeSetupGuideSummary
} from "./chrome-control-model";
import type { DashboardSnapshot } from "./contracts";

describe("Dashboard Chrome control model boundary", () => {
  it("keeps the public model facade while moving Chrome derivation into its own domain", () => {
    const modelSource = readFileSync(path.join(process.cwd(), "src/dashboard/model.ts"), "utf8");
    const chromeModelSource = readFileSync(
      path.join(process.cwd(), "src/dashboard/chrome-control-model.ts"),
      "utf8"
    );

    expect(modelSource).toContain('from "./chrome-control-model"');
    expect(modelSource).not.toContain("function readChromeControlState");
    expect(chromeModelSource).toContain("function readChromeControlState");
    expect(chromeModelSource).toContain("function readDashboardBrowserContextSummary");
  });

  it("derives a disconnected Chrome state and output-free setup commands directly", () => {
    const snapshot = {
      runtimeHealth: {
        extension: { state: "disconnected" },
        nativeHost: { state: "missing" }
      },
      smokeEvidence: { artifacts: [] }
    } as unknown as DashboardSnapshot;

    const chromeControl = readChromeControlState(snapshot);

    expect(chromeControl).toMatchObject({
      label: "unknown",
      host: "No active ordinary page",
      liveConnection: "disconnected",
      nativeHostState: "missing",
      actionable: false
    });
    expect(readChromeControlCommandHints(chromeControl)).toEqual([]);
    expect(readChromeSetupGuideSummary(snapshot).commands).toContainEqual({
      id: "smoke",
      label: "Smoke",
      command: "npm run smoke:chrome",
      mutates: false
    });
  });
});
