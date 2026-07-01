import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

interface FinderSmokePlanModule {
  assertFinderFocusStealAllowed: (options: Record<string, unknown>) => void;
  classifyFinderSmokeEvidence: (input: Record<string, unknown>) => string;
  createBlockedEnvironmentFinderEvidence: (
    events: Array<Record<string, unknown>>
  ) => Record<string, unknown> | undefined;
  createDefaultFinderSmokeOptions: (rootDir: string) => Record<string, unknown>;
  createFinderTargetDirSafetyEvidence: (input: {
    fixtureRoot?: string;
    targetDir?: string;
  }) => Record<string, unknown>;
  createPermissionBlockedFinderEvidence: (
    permissions: Record<string, unknown>
  ) => Record<string, unknown> | undefined;
  parseFinderSmokeArgs: (
    argv: string[],
    defaults: Record<string, unknown>
  ) => Record<string, unknown>;
}

const DEFAULT_FIXTURE_ROOT = "/tmp/skfiy-finder-smoke";
const EXPECTED_AFTER_TREE = [
  "Code/script.ts",
  "Documents/notes.pdf",
  "Images/photo.png"
];
const COMPLETED_EVENT = { status: "completed", message: "Finder test folder organized." };

async function loadFinderSmokePlan(): Promise<FinderSmokePlanModule> {
  const modulePath = path.join(process.cwd(), "scripts/smoke-finder-plan.mjs");
  return import(pathToFileURL(modulePath).href) as Promise<FinderSmokePlanModule>;
}

function createFinderPlanPreviewEvidence(rootPath = DEFAULT_FIXTURE_ROOT) {
  return {
    result: "passed",
    rootPath,
    operationCount: 6,
    destructiveOperationCount: 0,
    createFolders: [
      path.join(rootPath, "Images"),
      path.join(rootPath, "Documents"),
      path.join(rootPath, "Code")
    ],
    moveFiles: [
      {
        from: path.join(rootPath, "photo.png"),
        to: path.join(rootPath, "Images", "photo.png")
      },
      {
        from: path.join(rootPath, "notes.pdf"),
        to: path.join(rootPath, "Documents", "notes.pdf")
      },
      {
        from: path.join(rootPath, "script.ts"),
        to: path.join(rootPath, "Code", "script.ts")
      }
    ]
  };
}

function createPassedFinderObservation() {
  return {
    result: "passed",
    screenshotPath: "/tmp/skfiy/finder-before.png",
    frontmostBundleId: "com.apple.finder",
    windowCount: 1
  };
}

function createPassedFinderSemanticObservation({
  frontmostBundleId = "com.apple.finder",
  selectedCount = 0,
  selectedItems,
  targetPath = DEFAULT_FIXTURE_ROOT
}: {
  frontmostBundleId?: string;
  selectedCount?: number;
  selectedItems?: Array<Record<string, unknown>>;
  targetPath?: string;
} = {}) {
  return {
    result: "passed",
    source: "finder-applescript",
    frontmostBundleId,
    targetPath,
    selectedCount,
    ...(selectedItems ? { selectedItems } : {})
  };
}

function createPassedFinderPlanConfirmation(targetMode = "current-finder-folder") {
  const label = targetMode === "selected-finder-folder" ? "selected-folder" : "current-folder";

  return {
    result: "passed",
    reason: `Finder ${label} organization needs confirmation after plan preview.`,
    confirmedAfterPreview: true
  };
}

function createCompletedFinderEvidence(
  overrides: Record<string, unknown> = {},
  fixtureRoot = typeof overrides.fixtureRoot === "string"
    ? overrides.fixtureRoot
    : DEFAULT_FIXTURE_ROOT
) {
  const targetMode = typeof overrides.targetMode === "string"
    ? overrides.targetMode
    : "explicit-path";

  return {
    appLaunchViaOpen: true,
    targetMode,
    fixtureRoot,
    finderObservation: createPassedFinderObservation(),
    finderSemanticObservation: createPassedFinderSemanticObservation({ targetPath: fixtureRoot }),
    finderPlanPreview: createFinderPlanPreviewEvidence(fixtureRoot),
    finderPlanConfirmation: createPassedFinderPlanConfirmation(targetMode),
    events: [COMPLETED_EVENT],
    afterTree: EXPECTED_AFTER_TREE,
    ...overrides
  };
}

describe("Finder product smoke script", () => {
  it("requires an explicit focus-steal opt-in before running Finder product smoke", async () => {
    const {
      assertFinderFocusStealAllowed,
      createDefaultFinderSmokeOptions,
      parseFinderSmokeArgs
    } = await loadFinderSmokePlan();
    const defaults = createDefaultFinderSmokeOptions("/repo");

    expect(defaults).toMatchObject({ allowFocusSteal: false });
    expect(parseFinderSmokeArgs(["--allow-focus-steal"], defaults)).toMatchObject({
      allowFocusSteal: true
    });
    expect(() => assertFinderFocusStealAllowed(defaults)).toThrow(/frontmost app control/i);
    expect(() => assertFinderFocusStealAllowed({
      ...defaults,
      allowFocusSteal: true
    })).not.toThrow();
  });

  it("requires target-dir Finder evidence to use an isolated fixture inside the requested directory", async () => {
    const {
      classifyFinderSmokeEvidence,
      createFinderTargetDirSafetyEvidence
    } = await loadFinderSmokePlan();
    const targetDir = "/Users/test/Documents/skfiy-smoke-target";
    const fixtureRoot = `${targetDir}/skfiy-finder-smoke-abc123`;
    const baseEvidence = createCompletedFinderEvidence({ targetDir }, fixtureRoot);

    expect(createFinderTargetDirSafetyEvidence({
      targetDir,
      fixtureRoot
    })).toMatchObject({
      result: "passed",
      fixtureInsideTargetDir: true
    });

    expect(classifyFinderSmokeEvidence({
      ...baseEvidence,
      targetDirSafety: {
        result: "passed",
        fixtureInsideTargetDir: true
      }
    })).toBe("passed");

    expect(createFinderTargetDirSafetyEvidence({
      targetDir,
      fixtureRoot: targetDir
    })).toMatchObject({
      result: "failed",
      fixtureInsideTargetDir: false
    });

    expect(classifyFinderSmokeEvidence({
      ...baseEvidence,
      fixtureRoot: targetDir,
      targetDirSafety: {
        result: "failed",
        fixtureInsideTargetDir: false
      }
    })).toBe("failed");

    expect(classifyFinderSmokeEvidence({
      ...baseEvidence,
      targetDirSafety: {
        result: "passed",
        fixtureInsideTargetDir: true
      },
      finderPlanPreview: undefined
    })).toBe("failed");
  });

  it("classifies an executing Finder task with denied Computer Use permissions as blocked", async () => {
    const {
      classifyFinderSmokeEvidence,
      createPermissionBlockedFinderEvidence
    } = await loadFinderSmokePlan();

    expect(classifyFinderSmokeEvidence({
      events: [
        {
          status: "executing",
          message: "Risk medium: Finder organization moves files inside a user-approved folder."
        }
      ],
      permissions: {
        screenRecording: { state: "denied" },
        accessibility: { state: "denied" }
      }
    })).toBe("blocked");
    expect(createPermissionBlockedFinderEvidence({
      screenRecording: { state: "denied" },
      accessibility: { state: "denied" }
    })).toMatchObject({
      result: "blocked",
      reason: expect.stringContaining("Screen Recording permission is denied")
    });
  });

  it("creates blocked Finder evidence when loginwindow prevents desktop control", async () => {
    const {
      classifyFinderSmokeEvidence,
      createBlockedEnvironmentFinderEvidence
    } = await loadFinderSmokePlan();
    const lockedDesktopEvent = {
      status: "needs_confirmation",
      message: "Verification failed (activate): Desktop session is not controllable because loginwindow is frontmost. Unlock the Mac and keep the display awake, then try again."
    };

    expect(createBlockedEnvironmentFinderEvidence([lockedDesktopEvent])).toMatchObject({
      result: "blocked",
      reason: expect.stringContaining("loginwindow is frontmost")
    });
    expect(classifyFinderSmokeEvidence({
      events: [
        lockedDesktopEvent,
        { status: "completed", message: "Finder test folder organized." }
      ]
    })).toBe("blocked");
  });

  it("lets desktop preflight block Finder smoke classification before target GUI setup", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    expect(classifyFinderSmokeEvidence({
      desktopPreflight: {
        result: "blocked",
        reason: "Desktop session is not controllable because loginwindow is frontmost."
      },
      events: []
    })).toBe("blocked");
  });

  it("classifies a completed Finder organization with expected after tree as passed", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    expect(classifyFinderSmokeEvidence(createCompletedFinderEvidence())).toBe("passed");
  });

  it("classifies Finder permission blockers from any observation lane as blocked", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();
    const blockedCases = [
      {
        finderObservation: {
          result: "blocked",
          reason: "Screen Recording permission is required for skfiy."
        }
      },
      {
        finderSemanticObservation: {
          result: "blocked",
          reason: "Automation permission is required to read Finder selection."
        }
      },
      {
        targetMode: "drag-probe",
        finderDragProbe: {
          result: "blocked",
          reason: "Verification failed (drag): Accessibility permission is required for skfiy."
        }
      },
      {
        targetMode: "item-drag-drop",
        finderItemDragDrop: {
          result: "blocked",
          reason: "Verification failed (drag): Accessibility permission is required for skfiy."
        }
      }
    ];

    for (const blockedCase of blockedCases) {
      expect(classifyFinderSmokeEvidence(createCompletedFinderEvidence(blockedCase))).toBe("blocked");
    }
  });

  it("fails completed Finder organization when required observation evidence is missing", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();
    const completedBase = {
      appLaunchViaOpen: true,
      events: [COMPLETED_EVENT],
      afterTree: EXPECTED_AFTER_TREE
    };

    expect(classifyFinderSmokeEvidence(completedBase)).toBe("failed");
    expect(classifyFinderSmokeEvidence({
      ...completedBase,
      finderObservation: {
        result: "passed",
        screenshotPath: "/tmp/skfiy/finder-before.png",
        frontmostBundleId: "com.apple.finder"
      }
    })).toBe("failed");
  });

});
