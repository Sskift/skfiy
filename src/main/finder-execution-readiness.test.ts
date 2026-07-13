import { constants as fsConstants } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { FinderSelectionResult } from "./computer-use/types";
import {
  areFinderExecutionPreparationsEquivalent,
  areFinderExecutionPlanIntentsEquivalent,
  prepareFinderExecutionReadiness,
  type FinderExecutionReadinessDirectoryEntry,
  type FinderExecutionReadinessIo,
  type FinderExecutionReadinessPathStatus
} from "./finder-execution-readiness";

const ROOT = "/Users/tester/Private/token=secret/finder-fixture";

describe("Finder execution readiness preparation", () => {
  it.each([
    {
      label: "unknown Automation",
      automationStatus: { state: "unknown", finderRunning: true },
      blockerCode: "finder_automation_unproven"
    },
    {
      label: "undetermined Automation",
      automationStatus: { state: "not-determined", finderRunning: true },
      blockerCode: "finder_automation_unproven"
    },
    {
      label: "denied Automation",
      automationStatus: { state: "denied", finderRunning: true },
      blockerCode: "finder_automation_blocked"
    },
    {
      label: "non-running Finder",
      automationStatus: { state: "granted", finderRunning: false },
      blockerCode: "finder_not_running"
    }
  ] as const)("fails $label closed without inspecting Finder or the filesystem", async ({
    automationStatus,
    blockerCode
  }) => {
    const harness = createHarness();

    const result = await prepareFinderExecutionReadiness({
      command: "整理 Finder 选中文件夹",
      automationStatus,
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "blocked",
      blocker: { code: blockerCode }
    });
    expect(harness.getFinderSelection).not.toHaveBeenCalled();
    expectReadIoUnused(harness.io);
  });

  it("prepares an exact plan from only the directly selected Finder files", async () => {
    const harness = createHarness({
      entries: fixtureEntries(),
      selection: {
        source: "finder-applescript",
        targetPath: ROOT,
        selection: [
          { path: path.join(ROOT, "photo.png"), name: "photo.png", kind: "file" },
          { path: path.join(ROOT, "notes.pdf"), name: "notes.pdf", kind: "file" }
        ]
      }
    });

    const result = await prepareFinderExecutionReadiness({
      command: "整理 Finder 选中项目",
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "ready",
      targetKind: "selected_finder_items",
      resolvedRoot: ROOT,
      preview: {
        operationCount: 4,
        itemCount: 2,
        createFolders: [
          path.join(ROOT, "Documents"),
          path.join(ROOT, "Images")
        ],
        moveFiles: [
          { from: path.join(ROOT, "notes.pdf") },
          { from: path.join(ROOT, "photo.png") }
        ]
      },
      executionPlan: {
        targetKind: "selected_finder_items",
        operations: [
          { type: "create_folder", path: path.join(ROOT, "Documents") },
          { type: "move_file", from: path.join(ROOT, "notes.pdf") },
          { type: "create_folder", path: path.join(ROOT, "Images") },
          { type: "move_file", from: path.join(ROOT, "photo.png") }
        ]
      }
    });
    expect(harness.getFinderSelection).toHaveBeenCalledTimes(1);
    expect(harness.io.readDirectoryEntries).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("script.ts");
  });

  it("prepares an identity-bound selected-file rename without enumerating the folder", async () => {
    const harness = createHarness({
      entries: fixtureEntries(),
      selection: {
        source: "finder-applescript",
        targetPath: ROOT,
        selection: [
          { path: path.join(ROOT, "photo.png"), name: "photo.png", kind: "file" }
        ]
      }
    });

    const result = await prepareFinderExecutionReadiness({
      command: "重命名 Finder 选中文件为 holiday-photo.png",
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "ready",
      targetKind: "rename_selected_finder_file",
      preview: {
        operationCount: 1,
        itemCount: 1,
        createFolders: [],
        moveFiles: [{
          from: path.join(ROOT, "photo.png"),
          requestedTo: path.join(ROOT, "holiday-photo.png"),
          to: path.join(ROOT, "holiday-photo.png"),
          resolution: "move"
        }]
      },
      executionPlan: {
        targetKind: "rename_selected_finder_file",
        operations: [{
          type: "move_file",
          from: path.join(ROOT, "photo.png"),
          requestedTo: path.join(ROOT, "holiday-photo.png"),
          expectedSourceIdentity: sourceIdentityForName("photo.png")
        }]
      }
    });
    expect(harness.io.readDirectoryEntries).not.toHaveBeenCalled();
  });

  it("prepares an identity-bound selected-file copy without enumerating the folder", async () => {
    const harness = createHarness({
      entries: fixtureEntries(),
      selection: {
        source: "finder-applescript",
        targetPath: ROOT,
        selection: [
          { path: path.join(ROOT, "photo.png"), name: "photo.png", kind: "file" }
        ]
      }
    });

    const result = await prepareFinderExecutionReadiness({
      command: "复制 Finder 选中文件为 holiday-photo.png",
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "ready",
      targetKind: "copy_selected_finder_file",
      preview: {
        operationCount: 1,
        itemCount: 1,
        createFolders: [],
        moveFiles: [],
        copyFiles: [{
          from: path.join(ROOT, "photo.png"),
          requestedTo: path.join(ROOT, "holiday-photo.png"),
          to: path.join(ROOT, "holiday-photo.png"),
          resolution: "copy"
        }]
      },
      executionPlan: {
        targetKind: "copy_selected_finder_file",
        operations: [{
          type: "copy_file",
          from: path.join(ROOT, "photo.png"),
          requestedTo: path.join(ROOT, "holiday-photo.png"),
          expectedSourceIdentity: sourceIdentityForName("photo.png")
        }]
      }
    });
    expect(harness.io.readDirectoryEntries).not.toHaveBeenCalled();
  });

  it("binds selected-file copy collisions to the chosen rename target", async () => {
    const requestedTo = path.join(ROOT, "holiday-photo.png");
    const renamedTo = path.join(ROOT, "holiday-photo (1).png");
    const harness = createHarness({
      entries: fixtureEntries(),
      selection: {
        source: "finder-applescript",
        targetPath: ROOT,
        selection: [
          { path: path.join(ROOT, "photo.png"), name: "photo.png", kind: "file" }
        ]
      },
      pathStatuses: new Map([[requestedTo, fileStatus({ device: 7, inode: 11 })]])
    });

    const result = await prepareFinderExecutionReadiness({
      command: "复制 Finder 选中文件为 holiday-photo.png",
      automationStatus: readyAutomationStatus(),
      collisionPolicy: "rename",
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "ready",
      preview: {
        collisionPolicy: "rename",
        collisionCount: 1,
        copyFiles: [{ requestedTo, to: renamedTo, resolution: "rename" }],
        collisions: [{ requestedTo, resolvedTo: renamedTo, resolution: "rename" }]
      },
      executionPlan: {
        operations: [{ type: "copy_file", requestedTo, to: renamedTo, resolution: "rename" }]
      }
    });
    expect(harness.io.readDirectoryEntries).not.toHaveBeenCalled();
  });

  it("blocks a missing root without leaking the private path or token", async () => {
    const harness = createHarness({
      rootStatusError: errorWithCode("ENOENT", `missing ${ROOT}`)
    });

    const result = await prepareAbsolute(harness);

    expect(result).toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_root_unavailable" }
    });
    expect(JSON.stringify(result)).not.toContain(ROOT);
    expect(JSON.stringify(result)).not.toContain("token=secret");
    expect(harness.io.readDirectoryEntries).not.toHaveBeenCalled();
  });

  it("blocks a file target before reading entries", async () => {
    const harness = createHarness({ rootStatus: fileStatus() });

    await expect(prepareAbsolute(harness)).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_root_not_directory" }
    });
    expect(harness.io.checkAccess).not.toHaveBeenCalled();
    expect(harness.io.readDirectoryEntries).not.toHaveBeenCalled();
  });

  it("distinguishes unreadable and unwritable roots without exposing errors", async () => {
    const unreadable = createHarness();
    unreadable.io.checkAccess.mockRejectedValueOnce(
      errorWithCode("EACCES", `cannot read ${ROOT} token=secret`)
    );
    const unreadableResult = await prepareAbsolute(unreadable);

    expect(unreadableResult).toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_root_unreadable" }
    });
    expect(JSON.stringify(unreadableResult)).not.toContain("token=secret");
    expect(unreadable.io.readDirectoryEntries).not.toHaveBeenCalled();

    const unwritable = createHarness();
    unwritable.io.checkAccess
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(errorWithCode("EACCES", `cannot write ${ROOT}`));

    await expect(prepareAbsolute(unwritable)).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_root_unwritable" }
    });
    expect(unwritable.io.checkAccess).toHaveBeenNthCalledWith(
      1,
      ROOT,
      fsConstants.R_OK | fsConstants.X_OK
    );
    expect(unwritable.io.checkAccess).toHaveBeenNthCalledWith(
      2,
      ROOT,
      fsConstants.W_OK | fsConstants.X_OK
    );
  });

  it("maps a read-directory failure to one bounded private-data-free blocker", async () => {
    const harness = createHarness();
    harness.io.readDirectoryEntries.mockRejectedValueOnce(
      new Error(`helper failed at ${ROOT} Bearer abc.def token=secret`)
    );

    const result = await prepareAbsolute(harness);

    expect(result).toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_root_unreadable" }
    });
    expect(JSON.stringify(result)).not.toContain(ROOT);
    expect(JSON.stringify(result)).not.toContain("abc.def");
    if (result.kind === "blocked") {
      expect(result.blocker.reason.length).toBeLessThanOrEqual(320);
      expect(result.blocker.nextAction.length).toBeLessThanOrEqual(320);
    }
  });

  it("does not request approval for an empty/no-op plan", async () => {
    const harness = createHarness({
      entries: [directoryEntry("already-organized")]
    });

    await expect(prepareAbsolute(harness)).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_plan_noop" }
    });
  });

  it("blocks an execution plan that exceeds the bounded report capacity", async () => {
    const harness = createHarness({
      entries: Array.from({ length: 2_001 }, (_, index) => fileEntry(`file-${index}.txt`))
    });

    await expect(prepareAbsolute(harness)).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_plan_too_large" }
    });
  });

  it("blocks file names that cannot be represented safely in a result report", async () => {
    const harness = createHarness({ entries: [fileEntry("private\nname.txt")] });

    await expect(prepareAbsolute(harness)).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_plan_unavailable" }
    });
  });

  it("finds existing file and folder destination collisions read-only", async () => {
    const existingFolderAsFile = createHarness({
      entries: [fileEntry("photo.png")],
      pathStatuses: new Map([
        [path.join(ROOT, "Images"), fileStatus()]
      ])
    });
    await expect(prepareAbsolute(existingFolderAsFile)).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_destination_collision" }
    });

    const existingMoveDestination = createHarness({
      entries: [directoryEntry("Images"), fileEntry("photo.png")],
      pathStatuses: new Map([
        [path.join(ROOT, "Images"), directoryStatus()],
        [path.join(ROOT, "Images", "photo.png"), fileStatus({ device: 7, inode: 11 })]
      ])
    });
    await expect(prepareAbsolute(existingMoveDestination)).resolves.toMatchObject({
      kind: "ready",
      preview: {
        collisionPolicy: "cancel",
        collisionCount: 1,
        replacementCount: 0,
        collisions: [{
          resolution: "unresolved",
          replaceEligible: true
        }]
      },
      executionPlan: {
        collisionPolicy: "cancel",
        operations: [{ resolution: "unresolved" }]
      }
    });
  });

  it.each([
    { policy: "skip" as const, resolution: "skip", finalName: "photo.png" },
    { policy: "rename" as const, resolution: "rename", finalName: "photo (2).png" },
    { policy: "replace" as const, resolution: "replace", finalName: "photo.png" }
  ])("binds the $policy collision policy into an exact execution plan", async ({
    finalName,
    policy,
    resolution
  }) => {
    const requestedTo = path.join(ROOT, "Images", "photo.png");
    const harness = createHarness({
      entries: [directoryEntry("Images"), fileEntry("photo.png")],
      pathStatuses: new Map([
        [requestedTo, fileStatus({ device: 7, inode: 11 })],
        [path.join(ROOT, "Images", "photo (1).png"), fileStatus({ device: 7, inode: 12 })]
      ])
    });

    const result = await prepareAbsolute(harness, policy);

    expect(result).toMatchObject({
      kind: "ready",
      preview: {
        collisionPolicy: policy,
        collisionCount: 1,
        skippedItemCount: policy === "skip" ? 1 : 0,
        replacementCount: policy === "replace" ? 1 : 0,
        destructiveOperationCount: policy === "replace" ? 1 : 0,
        moveFiles: [{
          requestedTo,
          to: path.join(ROOT, "Images", finalName),
          resolution
        }]
      },
      executionPlan: {
        collisionPolicy: policy,
        operations: [{
          requestedTo,
          to: path.join(ROOT, "Images", finalName),
          resolution,
          ...(policy === "replace" ? {
            expectedDestinationIdentity: { device: 7, inode: 11 }
          } : {})
        }]
      }
    });
  });

  it("rejects replace when a collision is not a direct regular file", async () => {
    const requestedTo = path.join(ROOT, "Images", "photo.png");
    const harness = createHarness({
      entries: [directoryEntry("Images"), fileEntry("photo.png")],
      pathStatuses: new Map([
        [requestedTo, symbolicLinkStatus()]
      ])
    });

    await expect(prepareAbsolute(harness, "replace")).resolves.toMatchObject({
      kind: "blocked",
      blocker: {
        code: "finder_destination_collision",
        reason: expect.stringContaining("cannot be replaced safely")
      }
    });
  });

  it("fails closed when a destination cannot be inspected", async () => {
    const destination = path.join(ROOT, "Images");
    const harness = createHarness({
      entries: [fileEntry("photo.png")],
      pathStatusErrors: new Map([
        [destination, errorWithCode("EACCES", `${destination} token=secret`)]
      ])
    });

    const result = await prepareAbsolute(harness);

    expect(result).toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_destination_unavailable" }
    });
    expect(JSON.stringify(result)).not.toContain(ROOT);
    expect(JSON.stringify(result)).not.toContain("token=secret");
  });

  it.each([
    { selection: [], label: "zero" },
    {
      selection: [
        selectionItem(ROOT),
        selectionItem("/Users/tester/Private/other-folder")
      ],
      label: "multiple"
    }
  ] as const)("blocks selected-folder grounding with $label selected directories", async ({ selection }) => {
    const harness = createHarness({
      selection: {
        source: "finder-applescript",
        targetPath: path.dirname(ROOT),
        selection: [...selection]
      }
    });

    const result = await prepareFinderExecutionReadiness({
      command: "整理 Finder 选中文件夹",
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_target_unresolved" }
    });
    expect(harness.getFinderSelection).toHaveBeenCalledTimes(1);
    expectReadIoUnused(harness.io);
  });

  it("blocks a current-folder target that has no target path or selected fallback", async () => {
    const harness = createHarness({
      selection: {
        source: "finder-applescript",
        selection: []
      }
    });

    await expect(prepareFinderExecutionReadiness({
      command: "整理 Finder 当前文件夹",
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    })).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_target_unresolved" }
    });
    expectReadIoUnused(harness.io);
  });

  it("sanitizes selection failures and never continues to filesystem inspection", async () => {
    const harness = createHarness();
    harness.getFinderSelection.mockRejectedValueOnce(
      new Error(`Not authorized at ${ROOT} token=secret`)
    );

    const result = await prepareFinderExecutionReadiness({
      command: "整理 Finder 当前文件夹",
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_selection_unavailable" }
    });
    expect(JSON.stringify(result)).not.toContain(ROOT);
    expect(JSON.stringify(result)).not.toContain("token=secret");
    expectReadIoUnused(harness.io);
  });

  it("returns an exact absolute-path preview without reading Finder selection or calling mutations", async () => {
    const harness = createHarness({ entries: fixtureEntries() });
    const mutationCalls = createMutationSpies();
    const input = {
      command: `整理 Finder 测试文件夹 ${ROOT}`,
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection,
      ...mutationCalls
    };

    const result = await prepareFinderExecutionReadiness(input);

    expect(result).toEqual({
      kind: "ready",
      targetKind: "absolute_path",
      resolvedRoot: ROOT,
      preview: expectedFixturePreview(ROOT),
      executionPlan: expectedFixtureExecutionPlan(ROOT, "absolute_path")
    });
    expect(harness.getFinderSelection).not.toHaveBeenCalled();
    expectMutationSpiesUnused(mutationCalls);
  });

  it.each([
    {
      command: "整理 Finder 当前文件夹",
      targetKind: "current_finder_folder" as const,
      selection: {
        source: "finder-applescript" as const,
        targetPath: ROOT,
        selection: []
      }
    },
    {
      command: "整理 Finder 选中文件夹",
      targetKind: "selected_finder_folder" as const,
      selection: {
        source: "finder-applescript" as const,
        targetPath: path.dirname(ROOT),
        selection: [selectionItem(ROOT)]
      }
    }
  ])("prepares an exact $targetKind preview from proven read-only selection", async ({
    command,
    selection,
    targetKind
  }) => {
    const harness = createHarness({ entries: fixtureEntries(), selection });

    const result = await prepareFinderExecutionReadiness({
      command,
      automationStatus: readyAutomationStatus(),
      io: harness.io,
      getFinderSelection: harness.getFinderSelection
    });

    expect(result).toEqual({
      kind: "ready",
      targetKind,
      resolvedRoot: ROOT,
      preview: expectedFixturePreview(ROOT),
      executionPlan: expectedFixtureExecutionPlan(ROOT, targetKind)
    });
    expect(harness.getFinderSelection).toHaveBeenCalledTimes(1);
  });

  it("requires the bounded item drag/drop fixture before readiness", async () => {
    const missingFixture = createHarness({ entries: [fileEntry("notes.pdf")] });

    await expect(prepareFinderExecutionReadiness({
      command: `拖放 Finder 测试文件夹 ${ROOT}`,
      automationStatus: readyAutomationStatus(),
      io: missingFixture.io,
      getFinderSelection: missingFixture.getFinderSelection
    })).resolves.toMatchObject({
      kind: "blocked",
      blocker: { code: "finder_drag_fixture_missing" }
    });

    const validFixture = createHarness({ entries: fixtureEntries() });
    await expect(prepareFinderExecutionReadiness({
      command: `拖放 Finder 测试文件夹 ${ROOT}`,
      automationStatus: readyAutomationStatus(),
      io: validFixture.io,
      getFinderSelection: validFixture.getFinderSelection
    })).resolves.toMatchObject({
      kind: "ready",
      targetKind: "item_drag_drop",
      resolvedRoot: ROOT
    });
  });

  it.each(["cancel", "skip", "rename", "replace"] as const)(
    "blocks non-executable item drag/drop collisions for the %s policy",
    async (collisionPolicy) => {
      const destination = path.join(ROOT, "Images", "photo.png");
      const harness = createHarness({
        entries: [directoryEntry("Images"), fileEntry("photo.png")],
        pathStatuses: new Map([
          [destination, fileStatus({ device: 7, inode: 11 })]
        ])
      });

      await expect(prepareFinderExecutionReadiness({
        command: `拖放 Finder 测试文件夹 ${ROOT}`,
        automationStatus: readyAutomationStatus(),
        collisionPolicy,
        io: harness.io,
        getFinderSelection: harness.getFinderSelection
      })).resolves.toMatchObject({
        kind: "blocked",
        blocker: { code: "finder_destination_collision" }
      });
    }
  );

  it("supports approval-time TOCTOU comparison using repeated read-only preparation", async () => {
    const first = await prepareAbsolute(createHarness({ entries: fixtureEntries() }));
    const same = await prepareAbsolute(createHarness({ entries: fixtureEntries() }));
    const changed = await prepareAbsolute(createHarness({
      entries: [...fixtureEntries(), fileEntry("archive.zip")]
    }));

    expect(first.kind).toBe("ready");
    expect(same.kind).toBe("ready");
    expect(changed.kind).toBe("ready");
    if (first.kind !== "ready" || same.kind !== "ready" || changed.kind !== "ready") {
      throw new Error("Expected ready Finder preparations.");
    }

    expect(areFinderExecutionPreparationsEquivalent(first, same)).toBe(true);
    expect(areFinderExecutionPreparationsEquivalent(first, changed)).toBe(false);
  });

  it("treats a replacement destination identity change as a different approved plan", async () => {
    const destination = path.join(ROOT, "Images", "photo.png");
    const createReplacementHarness = (inode: number) => createHarness({
      entries: [directoryEntry("Images"), fileEntry("photo.png")],
      pathStatuses: new Map([
        [destination, fileStatus({ device: 7, inode })]
      ])
    });
    const first = await prepareAbsolute(createReplacementHarness(11), "replace");
    const changed = await prepareAbsolute(createReplacementHarness(12), "replace");

    expect(first.kind).toBe("ready");
    expect(changed.kind).toBe("ready");
    if (first.kind !== "ready" || changed.kind !== "ready") {
      throw new Error("Expected ready Finder replacement preparations.");
    }
    expect(areFinderExecutionPreparationsEquivalent(first, changed)).toBe(false);
  });

  it("treats a source identity change as a different approved plan", async () => {
    const source = path.join(ROOT, "photo.png");
    const createSourceHarness = (inode: number) => createHarness({
      entries: [fileEntry("photo.png")],
      pathStatuses: new Map([
        [source, fileStatus({ device: 5, inode })]
      ])
    });
    const first = await prepareAbsolute(createSourceHarness(21));
    const changed = await prepareAbsolute(createSourceHarness(22));

    expect(first.kind).toBe("ready");
    expect(changed.kind).toBe("ready");
    if (first.kind !== "ready" || changed.kind !== "ready") {
      throw new Error("Expected ready Finder source preparations.");
    }
    expect(areFinderExecutionPreparationsEquivalent(first, changed)).toBe(false);
  });

  it("allows only policy resolution fields to change during collision reprepare", async () => {
    const destination = path.join(ROOT, "Images", "photo.png");
    const createCollisionHarness = () => createHarness({
      entries: [directoryEntry("Images"), fileEntry("photo.png")],
      pathStatuses: new Map([
        [destination, fileStatus({ device: 7, inode: 11 })]
      ])
    });
    const cancel = await prepareAbsolute(createCollisionHarness(), "cancel");
    const rename = await prepareAbsolute(createCollisionHarness(), "rename");

    expect(cancel.kind).toBe("ready");
    expect(rename.kind).toBe("ready");
    if (cancel.kind !== "ready" || rename.kind !== "ready") {
      throw new Error("Expected ready Finder collision preparations.");
    }
    expect(areFinderExecutionPlanIntentsEquivalent(
      cancel.executionPlan,
      rename.executionPlan
    )).toBe(true);
  });

  it("rejects a collision reprepare when the immutable operation or collision set changes", async () => {
    const photoDestination = path.join(ROOT, "Images", "photo.png");
    const notesDestination = path.join(ROOT, "Documents", "notes.pdf");
    const entries = [
      directoryEntry("Documents"),
      directoryEntry("Images"),
      fileEntry("notes.pdf"),
      fileEntry("photo.png")
    ];
    const first = await prepareAbsolute(createHarness({
      entries,
      pathStatuses: new Map([
        [path.join(ROOT, "Documents"), directoryStatus()],
        [path.join(ROOT, "Images"), directoryStatus()],
        [photoDestination, fileStatus({ device: 7, inode: 11 })]
      ])
    }), "cancel");
    const changed = await prepareAbsolute(createHarness({
      entries,
      pathStatuses: new Map([
        [path.join(ROOT, "Documents"), directoryStatus()],
        [path.join(ROOT, "Images"), directoryStatus()],
        [notesDestination, fileStatus({ device: 7, inode: 12 })]
      ])
    }), "skip");

    expect(first.kind).toBe("ready");
    expect(changed.kind).toBe("ready");
    if (first.kind !== "ready" || changed.kind !== "ready") {
      throw new Error("Expected ready Finder collision preparations.");
    }
    expect(areFinderExecutionPlanIntentsEquivalent(
      first.executionPlan,
      changed.executionPlan
    )).toBe(false);
  });
});

interface HarnessOptions {
  rootPath?: string;
  rootStatus?: FinderExecutionReadinessPathStatus;
  rootStatusError?: Error;
  entries?: readonly FinderExecutionReadinessDirectoryEntry[];
  selection?: FinderSelectionResult;
  pathStatuses?: ReadonlyMap<string, FinderExecutionReadinessPathStatus>;
  pathStatusErrors?: ReadonlyMap<string, Error>;
}

function createHarness({
  rootPath = ROOT,
  rootStatus = directoryStatus(),
  rootStatusError,
  entries = fixtureEntries(),
  selection = {
    source: "finder-applescript",
    targetPath: rootPath,
    selection: []
  },
  pathStatuses = new Map(),
  pathStatusErrors = new Map()
}: HarnessOptions = {}) {
  const io = {
    statPath: vi.fn(async (candidatePath: string) => {
      if (candidatePath === rootPath) {
        if (rootStatusError) throw rootStatusError;
        return rootStatus;
      }
      const error = pathStatusErrors.get(candidatePath);
      if (error) throw error;
      const status = pathStatuses.get(candidatePath);
      if (status) return status;
      const sourceEntry = entries.find((entry) => (
        !entry.isDirectory()
        && path.join(rootPath, entry.name) === candidatePath
      ));
      if (sourceEntry) return fileStatus(sourceIdentityForName(sourceEntry.name));
      throw errorWithCode("ENOENT", "not found");
    }),
    readDirectoryEntries: vi.fn(async () => entries),
    checkAccess: vi.fn(async () => undefined)
  };
  const getFinderSelection = vi.fn(async () => selection);

  return {
    io,
    getFinderSelection
  };
}

async function prepareAbsolute(
  harness: ReturnType<typeof createHarness>,
  collisionPolicy: "cancel" | "skip" | "rename" | "replace" = "cancel"
) {
  return prepareFinderExecutionReadiness({
    command: `整理 Finder 测试文件夹 ${ROOT}`,
    automationStatus: readyAutomationStatus(),
    collisionPolicy,
    io: harness.io,
    getFinderSelection: harness.getFinderSelection
  });
}

function fixtureEntries(): FinderExecutionReadinessDirectoryEntry[] {
  return [
    fileEntry("photo.png"),
    fileEntry("notes.pdf"),
    fileEntry("script.ts")
  ];
}

function expectedFixturePreview(rootPath: string) {
  return {
    rootPath,
    operationCount: 6,
    destructiveOperationCount: 0,
    itemCount: 3,
    collisionPolicy: "cancel",
    collisionCount: 0,
    skippedItemCount: 0,
    replacementCount: 0,
    createFolders: [
      path.join(rootPath, "Documents"),
      path.join(rootPath, "Images"),
      path.join(rootPath, "Code")
    ],
    moveFiles: [
      {
        operationId: "finder-op-0002",
        from: path.join(rootPath, "notes.pdf"),
        requestedTo: path.join(rootPath, "Documents", "notes.pdf"),
        to: path.join(rootPath, "Documents", "notes.pdf"),
        resolution: "move"
      },
      {
        operationId: "finder-op-0004",
        from: path.join(rootPath, "photo.png"),
        requestedTo: path.join(rootPath, "Images", "photo.png"),
        to: path.join(rootPath, "Images", "photo.png"),
        resolution: "move"
      },
      {
        operationId: "finder-op-0006",
        from: path.join(rootPath, "script.ts"),
        requestedTo: path.join(rootPath, "Code", "script.ts"),
        to: path.join(rootPath, "Code", "script.ts"),
        resolution: "move"
      }
    ],
    collisions: []
  };
}

function expectedFixtureExecutionPlan(
  rootPath: string,
  targetKind: "absolute_path" | "current_finder_folder" | "selected_finder_folder" | "selected_finder_items" | "rename_selected_finder_file"
) {
  return {
    schemaVersion: 1,
    targetKind,
    rootPath,
    collisionPolicy: "cancel",
    operations: [
      {
        operationId: "finder-op-0001",
        type: "create_folder",
        path: path.join(rootPath, "Documents")
      },
      {
        operationId: "finder-op-0002",
        type: "move_file",
        from: path.join(rootPath, "notes.pdf"),
        requestedTo: path.join(rootPath, "Documents", "notes.pdf"),
        to: path.join(rootPath, "Documents", "notes.pdf"),
        resolution: "move",
        replaceEligible: false,
        expectedSourceIdentity: sourceIdentityForName("notes.pdf")
      },
      {
        operationId: "finder-op-0003",
        type: "create_folder",
        path: path.join(rootPath, "Images")
      },
      {
        operationId: "finder-op-0004",
        type: "move_file",
        from: path.join(rootPath, "photo.png"),
        requestedTo: path.join(rootPath, "Images", "photo.png"),
        to: path.join(rootPath, "Images", "photo.png"),
        resolution: "move",
        replaceEligible: false,
        expectedSourceIdentity: sourceIdentityForName("photo.png")
      },
      {
        operationId: "finder-op-0005",
        type: "create_folder",
        path: path.join(rootPath, "Code")
      },
      {
        operationId: "finder-op-0006",
        type: "move_file",
        from: path.join(rootPath, "script.ts"),
        requestedTo: path.join(rootPath, "Code", "script.ts"),
        to: path.join(rootPath, "Code", "script.ts"),
        resolution: "move",
        replaceEligible: false,
        expectedSourceIdentity: sourceIdentityForName("script.ts")
      }
    ]
  };
}

function fileEntry(name: string): FinderExecutionReadinessDirectoryEntry {
  return {
    name,
    isDirectory: () => false
  };
}

function directoryEntry(name: string): FinderExecutionReadinessDirectoryEntry {
  return {
    name,
    isDirectory: () => true
  };
}

function directoryStatus(): FinderExecutionReadinessPathStatus {
  return { isDirectory: () => true };
}

function fileStatus(identity?: {
  device: number;
  inode: number;
  size?: number;
  modifiedAtMs?: number;
  changedAtMs?: number;
}): FinderExecutionReadinessPathStatus {
  return {
    isDirectory: () => false,
    isFile: () => true,
    isSymbolicLink: () => false,
    ...(identity ? {
      dev: identity.device,
      ino: identity.inode,
      size: identity.size ?? 64,
      mtimeMs: identity.modifiedAtMs ?? 100,
      ctimeMs: identity.changedAtMs ?? 200
    } : {})
  };
}

function sourceIdentityForName(name: string): {
  device: number;
  inode: number;
  size: number;
  modifiedAtMs: number;
  changedAtMs: number;
} {
  return {
    device: 5,
    inode: 1_000 + [...name].reduce((total, character) => total + character.codePointAt(0)!, 0),
    size: 64,
    modifiedAtMs: 100,
    changedAtMs: 200
  };
}

function symbolicLinkStatus(): FinderExecutionReadinessPathStatus {
  return {
    isDirectory: () => false,
    isFile: () => false,
    isSymbolicLink: () => true,
    dev: 7,
    ino: 99,
    size: 64,
    mtimeMs: 100,
    ctimeMs: 200
  };
}

function selectionItem(candidatePath: string) {
  return {
    path: candidatePath,
    name: path.basename(candidatePath),
    kind: "directory" as const
  };
}

function errorWithCode(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function readyAutomationStatus() {
  return {
    state: "granted" as const,
    finderRunning: true
  };
}

function expectReadIoUnused(io: FinderExecutionReadinessIo): void {
  expect(io.statPath).not.toHaveBeenCalled();
  expect(io.checkAccess).not.toHaveBeenCalled();
  expect(io.readDirectoryEntries).not.toHaveBeenCalled();
}

function createMutationSpies() {
  return {
    activateApp: vi.fn(),
    openFinder: vi.fn(),
    captureScreenshot: vi.fn(),
    getFinderItemLayout: vi.fn(),
    createDirectory: vi.fn(),
    moveFile: vi.fn(),
    drag: vi.fn()
  };
}

function expectMutationSpiesUnused(spies: ReturnType<typeof createMutationSpies>): void {
  for (const spy of Object.values(spies)) {
    expect(spy).not.toHaveBeenCalled();
  }
}
