import path from "node:path";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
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
  parseProcessIds: (lines: string[]) => number[];
  readFinderSmokeEventEvidence: (input: Record<string, unknown>) => {
    finderSemanticObservation: Record<string, unknown>;
    finderPlanPreview: Record<string, unknown>;
  };
  withSmokeTimeout: <T>(promise: Promise<T>, timeoutMs: number, label: string) => Promise<T>;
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

function createSelectedFolderSemanticObservation(
  fixtureRoot = DEFAULT_FIXTURE_ROOT,
  frontmostBundleId = "com.apple.finder"
) {
  return createPassedFinderSemanticObservation({
    frontmostBundleId,
    targetPath: path.dirname(fixtureRoot),
    selectedCount: 1,
    selectedItems: [{
      path: fixtureRoot,
      name: path.basename(fixtureRoot),
      kind: "directory"
    }]
  });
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
    finderSemanticObservation: targetMode === "selected-finder-folder"
      ? createSelectedFolderSemanticObservation(fixtureRoot)
      : createPassedFinderSemanticObservation({ targetPath: fixtureRoot }),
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

  it("keeps Finder scratch fields out of product smoke evidence", () => {
    const source = readFileSync("scripts/smoke-finder-product.mjs", "utf8");

    expect(source).not.toContain("evidence.fixtureRoot");
    expect(source).not.toContain("evidence.events");
    expect(source).not.toContain("evidence.beforeTree");
    expect(source).not.toContain("evidence.afterTree");
    expect(source).not.toContain("evidence.runtimeStatus");
    expect(source).not.toContain("evidence.startupWarnings");
    expect(source).not.toContain("evidence.appPolicySettings");
    expect(source).not.toContain("evidence.processesAfterLaunch");
    expect(source).not.toContain("evidence.processesAfterCleanup");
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

  it("times out stalled Finder smoke async operations with a labelled error", async () => {
    const {
      withSmokeTimeout
    } = await loadFinderSmokePlan();

    await expect(withSmokeTimeout(
      new Promise(() => undefined),
      1,
      "Finder runCommand"
    )).rejects.toThrow("Finder runCommand timed out after 1ms");

    await expect(withSmokeTimeout(
      Promise.resolve("ok"),
      1_000,
      "Finder quick command"
    )).resolves.toBe("ok");
  });

  it("parses process ids from pgrep output for smoke cleanup", async () => {
    const {
      parseProcessIds
    } = await loadFinderSmokePlan();

    expect(parseProcessIds([
      "65362 /Users/bytedance/Desktop/test/skfiy/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9244",
      "65373 /Users/bytedance/Desktop/test/skfiy/dist/skfiy.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)",
      "not-a-pid /bin/zsh"
    ])).toEqual([65362, 65373]);
  });

  it("classifies a completed Finder organization with expected after tree as passed", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    expect(classifyFinderSmokeEvidence(createCompletedFinderEvidence())).toBe("passed");
  });

  it("classifies a current Finder folder organization only when semantic target matches the fixture", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    const baseEvidence = createCompletedFinderEvidence({
      targetMode: "current-finder-folder",
      fixtureRoot: DEFAULT_FIXTURE_ROOT
    });

    expect(classifyFinderSmokeEvidence(baseEvidence)).toBe("passed");

    expect(classifyFinderSmokeEvidence({
      ...baseEvidence,
      finderPlanConfirmation: undefined
    })).toBe("failed");

    expect(classifyFinderSmokeEvidence({
      ...baseEvidence,
      finderSemanticObservation: createPassedFinderSemanticObservation({
        targetPath: "/tmp/other-folder",
        selectedCount: 0
      })
    })).toBe("failed");
  });

  it("reads the latest Finder smoke evidence that matches the isolated fixture root", async () => {
    const {
      readFinderSmokeEventEvidence
    } = await loadFinderSmokePlan();
    const fixtureRoot = "/tmp/skfiy-finder-smoke-CZSwTE";
    const parentRoot = "/tmp";

    const evidence = readFinderSmokeEventEvidence({
      targetMode: "current-finder-folder",
      fixtureRoot,
      events: [
        {
          status: "observing",
          finderSelection: {
            source: "finder-applescript",
            frontmostBundleId: "com.sskift.skfiy",
            targetPath: parentRoot,
            selection: [
              { path: "/tmp/assessmentagent", name: "assessmentagent", kind: "directory" }
            ]
          }
        },
        {
          status: "executing",
          finderPlanPreview: {
            rootPath: parentRoot,
            operationCount: 12,
            destructiveOperationCount: 0,
            createFolders: ["/tmp/Other"],
            moveFiles: [
              { from: "/tmp/.DS_Store", to: "/tmp/Other/.DS_Store" }
            ]
          }
        },
        {
          status: "observing",
          finderSelection: {
            source: "finder-applescript",
            frontmostBundleId: "com.openai.codex",
            targetPath: fixtureRoot,
            selection: []
          }
        },
        {
          status: "executing",
          finderPlanPreview: createFinderPlanPreviewEvidence(fixtureRoot)
        }
      ]
    });

    expect(evidence.finderSemanticObservation).toMatchObject({
      result: "passed",
      targetPath: fixtureRoot,
      selectedCount: 0
    });
    expect(evidence.finderPlanPreview).toMatchObject({
      result: "passed",
      rootPath: fixtureRoot,
      operationCount: 6
    });
  });

  it("classifies a selected Finder folder organization only when semantic selection contains the fixture directory", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    const baseEvidence = createCompletedFinderEvidence({
      targetMode: "selected-finder-folder",
      fixtureRoot: DEFAULT_FIXTURE_ROOT
    });

    expect(classifyFinderSmokeEvidence(baseEvidence)).toBe("passed");

    expect(classifyFinderSmokeEvidence({
      ...baseEvidence,
      finderSemanticObservation: createPassedFinderSemanticObservation({
        targetPath: "/tmp",
        selectedCount: 1,
        selectedItems: [{
          path: "/tmp/other-folder",
          name: "other-folder",
          kind: "directory"
        }]
      })
    })).toBe("failed");
  });

  it("classifies a Finder drag probe with drag evidence and expected after tree as passed", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    expect(classifyFinderSmokeEvidence(createCompletedFinderEvidence({
      targetMode: "drag-probe",
      finderDragProbe: {
        result: "passed",
        source: "finder-hid-drag",
        frontmostBundleId: "com.apple.finder",
        message: "Verified drag: Finder drag probe from 260,360 to 580,360 over 300ms."
      },
      events: [
        {
          status: "executing",
          message: "Verified drag: Finder drag probe from 260,360 to 580,360 over 300ms."
        },
        COMPLETED_EVENT
      ]
    }))).toBe("passed");
  });

  it("classifies a Finder item drag/drop with layout and filesystem evidence as passed", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();

    expect(classifyFinderSmokeEvidence(createCompletedFinderEvidence({
      targetMode: "item-drag-drop",
      finderItemDragDrop: {
        result: "passed",
        source: "finder-applescript-layout+hid-drag",
        frontmostBundleId: "com.apple.finder",
        folderPath: DEFAULT_FIXTURE_ROOT,
        movedItem: "photo.png",
        targetItem: "Images",
        from: { x: 160, y: 220 },
        to: { x: 360, y: 220 }
      },
      events: [
        {
          status: "executing",
          message: `Verified item_drag_drop: Dragged Finder item: ${DEFAULT_FIXTURE_ROOT}/photo.png -> ${DEFAULT_FIXTURE_ROOT}/Images/photo.png`
        },
        COMPLETED_EVENT
      ]
    }))).toBe("passed");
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

  it("accepts selected-folder semantic evidence when skfiy is frontmost after AppleEvents consent", async () => {
    const {
      classifyFinderSmokeEvidence
    } = await loadFinderSmokePlan();
    const fixtureRoot = "/var/folders/skfiy-finder-smoke-abc123";

    expect(classifyFinderSmokeEvidence(createCompletedFinderEvidence({
      targetMode: "selected-finder-folder",
      fixtureRoot,
      finderSemanticObservation: createSelectedFolderSemanticObservation(
        fixtureRoot,
        "com.sskift.skfiy"
      )
    }))).toBe("passed");
  });

});
