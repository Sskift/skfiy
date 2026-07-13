import { copyFile, link, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createFinderExecutionPlanBinding,
  createFinderPlanPreviewFromExecutionPlan,
  restoreFinderReplacementBackupNoClobber as restoreFinderReplacementBackupNoClobberInternal,
  runFinderOrganizationTask as runFinderOrganizationTaskInternal,
  type FinderExecutionPlanBinding,
  type FinderFileClient,
  type FinderPlanPreview
} from "./finder-task";
import type {
  DesktopActionResult,
  DesktopExecutableAction,
  DesktopSessionStatus,
  FinderItemLayoutResult
} from "../computer-use/types";
import type { FinderExecutionReport } from "../../shared/finder-execution-report";

async function collectEvents(task: AsyncGenerator<{ type: string }>) {
  const events: Array<Record<string, unknown>> = [];

  for await (const event of task) {
    events.push(event);
  }

  return events;
}

const testFinderFileClient: FinderFileClient = {
  atomicCopyFileNoReplace: async (request) => {
    let source;
    try {
      source = await lstat(request.sourcePath);
    } catch (error) {
      return { state: readTestErrorCode(error) === "ENOENT" ? "source-missing" : "filesystem-error" };
    }
    const expected = request.expectedSourceIdentity;
    if (
      !source.isFile()
      || source.isSymbolicLink()
      || source.dev !== expected.device
      || source.ino !== expected.inode
      || source.size !== expected.size
      || source.mtimeMs !== expected.modifiedAtMs
      || source.ctimeMs !== expected.changedAtMs
    ) {
      return { state: "source-changed" };
    }
    try {
      await copyFile(request.sourcePath, request.destinationPath, 1);
      return { state: "copied" };
    } catch (error) {
      const code = readTestErrorCode(error);
      if (code === "EEXIST") return { state: "destination-exists" };
      if (code === "EACCES" || code === "EPERM") return { state: "permission-denied" };
      return { state: "filesystem-error" };
    }
  },
  atomicMoveFileNoReplace: async (request) => {
    let source;
    try {
      source = await lstat(request.sourcePath);
    } catch (error) {
      return { state: readTestErrorCode(error) === "ENOENT" ? "source-missing" : "filesystem-error" };
    }
    const expected = request.expectedSourceIdentity;
    if (
      !source.isFile()
      || source.isSymbolicLink()
      || source.dev !== expected.device
      || source.ino !== expected.inode
      || source.size !== expected.size
      || source.mtimeMs !== expected.modifiedAtMs
      || source.ctimeMs !== expected.changedAtMs
    ) {
      return { state: "source-changed" };
    }
    try {
      await link(request.sourcePath, request.destinationPath);
      await unlink(request.sourcePath);
      return { state: "moved" };
    } catch (error) {
      const code = readTestErrorCode(error);
      if (code === "EEXIST") return { state: "destination-exists" };
      if (code === "EXDEV") return { state: "cross-device" };
      if (code === "EACCES" || code === "EPERM") return { state: "permission-denied" };
      return { state: "filesystem-error" };
    }
  }
};

function readTestErrorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    && typeof error.code === "string"
    ? error.code
    : undefined;
}

function runFinderOrganizationTask(
  input: string,
  options: Parameters<typeof runFinderOrganizationTaskInternal>[1] = {}
) {
  return runFinderOrganizationTaskInternal(input, {
    fileClient: testFinderFileClient,
    ...options
  });
}

function restoreFinderReplacementBackupNoClobber(
  backupPath: string,
  destinationPath: string,
  expectedIdentity: Parameters<typeof restoreFinderReplacementBackupNoClobberInternal>[2]
) {
  return restoreFinderReplacementBackupNoClobberInternal(
    backupPath,
    destinationPath,
    expectedIdentity,
    testFinderFileClient
  );
}

async function createFixture() {
  const rootPath = await mkdtemp(path.join(os.tmpdir(), "skfiy-finder-task-"));
  await writeFile(path.join(rootPath, "photo.png"), "image");
  await writeFile(path.join(rootPath, "notes.pdf"), "document");
  await writeFile(path.join(rootPath, "script.ts"), "code");

  return rootPath;
}

async function createPhotoCollisionFixture() {
  const rootPath = await mkdtemp(path.join(os.tmpdir(), "skfiy-finder-collision-"));
  await mkdir(path.join(rootPath, "Images"));
  await writeFile(path.join(rootPath, "photo.png"), "image");
  await writeFile(path.join(rootPath, "Images", "photo.png"), "existing");
  return rootPath;
}

async function createPhotoCollisionExecutionPlan(
  rootPath: string,
  policy: "cancel" | "skip" | "rename" | "replace"
): Promise<FinderExecutionPlanBinding> {
  const requestedTo = path.join(rootPath, "Images", "photo.png");
  const binding = createFinderExecutionPlanBinding(rootPath, "absolute_path", [{
    type: "move_file",
    from: path.join(rootPath, "photo.png"),
    to: requestedTo
  }]);
  binding.collisionPolicy = policy;
  const move = binding.operations[0];
  if (move.type !== "move_file") throw new Error("Expected Finder move operation.");
  const destination = await lstat(requestedTo);
  const source = await lstat(path.join(rootPath, "photo.png"));
  Object.assign(move, {
    expectedSourceIdentity: {
      device: source.dev,
      inode: source.ino,
      size: source.size,
      modifiedAtMs: source.mtimeMs,
      changedAtMs: source.ctimeMs
    }
  });
  move.replaceEligible = true;
  move.resolution = policy === "cancel" ? "unresolved" : policy;
  if (policy === "rename") {
    move.to = path.join(rootPath, "Images", "photo (1).png");
  }
  if (policy === "replace") {
    move.expectedDestinationIdentity = {
      device: destination.dev,
      inode: destination.ino,
      size: destination.size,
      modifiedAtMs: destination.mtimeMs,
      changedAtMs: destination.ctimeMs
    };
  }
  return binding;
}

async function createSelectedFileCopyCollisionExecutionPlan(
  rootPath: string
): Promise<FinderExecutionPlanBinding> {
  const sourcePath = path.join(rootPath, "photo.png");
  const destinationPath = path.join(rootPath, "holiday-photo.png");
  const binding = createFinderExecutionPlanBinding(rootPath, "copy_selected_finder_file", [{
    type: "copy_file",
    from: sourcePath,
    to: destinationPath
  }]);
  binding.collisionPolicy = "replace";
  const operation = binding.operations[0];
  if (operation.type !== "copy_file") throw new Error("Expected Finder copy operation.");
  const source = await lstat(sourcePath);
  const destination = await lstat(destinationPath);
  Object.assign(operation, {
    resolution: "replace",
    replaceEligible: true,
    expectedSourceIdentity: {
      device: source.dev,
      inode: source.ino,
      size: source.size,
      modifiedAtMs: source.mtimeMs,
      changedAtMs: source.ctimeMs
    },
    expectedDestinationIdentity: {
      device: destination.dev,
      inode: destination.ino,
      size: destination.size,
      modifiedAtMs: destination.mtimeMs,
      changedAtMs: destination.ctimeMs
    }
  });
  return binding;
}

function createFinderItemLayout(
  rootPath: string,
  includeTarget: boolean
): FinderItemLayoutResult {
  return {
    source: "finder-applescript-layout",
    frontmostBundleId: "com.apple.finder",
    folderPath: rootPath,
    items: [
      {
        path: path.join(rootPath, "photo.png"),
        name: "photo.png",
        kind: "file",
        center: { x: 160, y: 220 },
        bounds: { x: 128, y: 188, width: 64, height: 64 }
      },
      ...(includeTarget
        ? [{
            path: path.join(rootPath, "Images"),
            name: "Images",
            kind: "directory" as const,
            center: { x: 360, y: 220 },
            bounds: { x: 328, y: 188, width: 64, height: 64 }
          }]
        : [])
    ]
  };
}

describe("runFinderOrganizationTask", () => {
  it("requires approval before reading the selected Finder folder", async () => {
    const events = await collectEvents(
      runFinderOrganizationTask("整理 Finder 选中文件夹")
    );

    expect(events).toEqual([
      {
        type: "started",
        command: "Finder selected folder",
        risk: expect.objectContaining({
          level: "medium",
          requiresApproval: true
        })
      },
      {
        type: "approval_required",
        command: "Finder selected folder",
        risk: expect.objectContaining({
          level: "medium",
          requiresApproval: true
        })
      }
    ]);
  });

  it("requires approval before reading the current Finder folder", async () => {
    const events = await collectEvents(
      runFinderOrganizationTask("整理 Finder 当前文件夹")
    );

    expect(events).toEqual([
      {
        type: "started",
        command: "Finder current folder",
        risk: expect.objectContaining({
          level: "medium",
          requiresApproval: true
        })
      },
      {
        type: "approval_required",
        command: "Finder current folder",
        risk: expect.objectContaining({
          level: "medium",
          requiresApproval: true
        })
      }
    ]);
  });

  it("requires approval before organizing files", async () => {
    const rootPath = await createFixture();

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`)
      );

      expect(events.map((event) => event.type)).toEqual(["started", "approval_required"]);
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("previews the Finder organization plan before filesystem changes after approval", async () => {
    const rootPath = await createFixture();

    try {
      const task = runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, { approved: true });

      expect(await task.next()).toMatchObject({
        value: { type: "started" },
        done: false
      });

      const preview = await task.next();
      expect(preview).toMatchObject({
        value: {
          type: "plan_preview",
          preview: {
            rootPath,
            operationCount: 6,
            destructiveOperationCount: 0,
            createFolders: expect.arrayContaining([
              path.join(rootPath, "Images"),
              path.join(rootPath, "Documents"),
              path.join(rootPath, "Code")
            ]),
            moveFiles: expect.arrayContaining([
              expect.objectContaining({
                from: path.join(rootPath, "photo.png"),
                to: path.join(rootPath, "Images", "photo.png")
              }),
              expect.objectContaining({
                from: path.join(rootPath, "notes.pdf"),
                to: path.join(rootPath, "Documents", "notes.pdf")
              }),
              expect.objectContaining({
                from: path.join(rootPath, "script.ts"),
                to: path.join(rootPath, "Code", "script.ts")
              })
            ])
          }
        },
        done: false
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);

      for await (const _event of task) {
        // Drain the task after proving preview happens before mutation.
      }
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("requires a second confirmation after preview before changing the current Finder folder", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 10, y: 20, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 当前文件夹", {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "plan_preview",
        "plan_confirmation_required"
      ]);
      expect(events.at(-1)).toMatchObject({
        type: "plan_confirmation_required",
        command: "Finder current folder",
        reason: "Finder current-folder organization needs confirmation after plan preview."
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("organizes a test folder after approval without deleting files", async () => {
    const rootPath = await createFixture();

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, { approved: true })
      );

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "plan_preview",
        "locating_app",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "completed"
      ]);
      const publicEvents = events.filter((event) => (
        event.type === "action_verified" || event.type === "completed"
      ));
      expect(JSON.stringify(publicEvents)).not.toContain(rootPath);
      expect(publicEvents).toContainEqual(expect.objectContaining({
        type: "action_verified",
        message: "Moved file: photo.png -> Images/photo.png"
      }));
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Documents", "notes.pdf"), "utf8"))
        .resolves.toBe("document");
      await expect(readFile(path.join(rootPath, "Code", "script.ts"), "utf8"))
        .resolves.toBe("code");
      await expect(stat(path.join(rootPath, "photo.png"))).rejects.toThrow();
      await expect(stat(path.join(rootPath, "notes.pdf"))).rejects.toThrow();
      await expect(stat(path.join(rootPath, "script.ts"))).rejects.toThrow();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails before any filesystem mutation when the atomic file helper is unavailable", async () => {
    const rootPath = await createFixture();

    try {
      const events = await collectEvents(
        runFinderOrganizationTaskInternal(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true
        })
      );

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "plan_preview",
        "verification_failed"
      ]);
      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "file_operation",
        reason: "Finder file operations are unavailable because the atomic file helper is not configured."
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("finalizes a stop requested while an atomic move is in flight with exact partial results", async () => {
    const rootPath = await createFixture();
    const controller = new AbortController();
    const reports: FinderExecutionReport[] = [];
    const fileClient: FinderFileClient = {
      atomicCopyFileNoReplace: testFinderFileClient.atomicCopyFileNoReplace,
      atomicMoveFileNoReplace: async (request) => {
        const result = await testFinderFileClient.atomicMoveFileNoReplace(request);
        controller.abort(new Error("User requested Stop."));
        return result;
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTaskInternal(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          fileClient,
          onExecutionReport: (report) => reports.push(report),
          signal: controller.signal
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "cancelled",
        finderExecutionReport: {
          outcome: "partial",
          counts: {
            completed: 2,
            failed: 1,
            notRun: 3
          },
          failedItems: [{ failureCode: "cancelled" }]
        }
      });
      expect(reports.at(-1)).toEqual(events.at(-1)?.finderExecutionReport);
      await expect(readFile(path.join(rootPath, "Documents", "notes.pdf"), "utf8"))
        .resolves.toBe("document");
      await expect(readFile(path.join(rootPath, "notes.pdf"), "utf8"))
        .rejects.toThrow();
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "script.ts"), "utf8"))
        .resolves.toBe("code");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("blocks before activating Finder when the desktop session is locked", async () => {
    const rootPath = await createFixture();
    const executeAction = vi.fn(async (_action: DesktopExecutableAction): Promise<DesktopActionResult> => ({
      ok: true
    }));
    const getDesktopSessionStatus = vi.fn(async (): Promise<DesktopSessionStatus> => ({
      controllable: false,
      frontmostBundleId: "com.apple.loginwindow",
      frontmostLocalizedName: "loginwindow",
      frontmostProcessIdentifier: 591,
      mainDisplayAsleep: true
    }));

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient: {
            executeAction,
            getDesktopSessionStatus
          },
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "plan_preview",
        "locating_app",
        "verification_failed"
      ]);
      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "desktop_session",
        reason: "Main display is asleep and desktop session is locked by loginwindow (pid 591). Wake and unlock the Mac, then retry."
      });
      expect(executeAction).not.toHaveBeenCalled();
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("organizes one selected Finder folder from semantic selection", async () => {
    const rootPath = await createFixture();
    const parentPath = path.dirname(rootPath);
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(parentPath),
                layer: 0,
                bounds: { x: 10, y: 20, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: parentPath,
          selection: [
            {
              path: rootPath,
              name: path.basename(rootPath),
              kind: "directory" as const
            }
          ]
        };
      }
    };

    try {
      const previewEvents = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中文件夹", {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );
      const approvedPlanPreview = previewEvents.find((event) => event.type === "plan_preview")
        ?.preview as FinderPlanPreview | undefined;
      expect(approvedPlanPreview).toBeDefined();

      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中文件夹", {
          approved: true,
          planApproved: true,
          approvedPlanPreview,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "plan_preview",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "completed"
      ]);
      expect(events.find((event) => event.type === "finder_selection_observed")).toMatchObject({
        type: "finder_selection_observed",
        context: {
          targetPath: parentPath,
          selection: [
            {
              path: rootPath,
              kind: "directory"
            }
          ]
        }
      });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Documents", "notes.pdf"), "utf8"))
        .resolves.toBe("document");
      await expect(readFile(path.join(rootPath, "Code", "script.ts"), "utf8"))
        .resolves.toBe("code");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("organizes only directly selected Finder files after exact preview confirmation", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: [
            {
              path: path.join(rootPath, "photo.png"),
              name: "photo.png",
              kind: "file" as const
            },
            {
              path: path.join(rootPath, "notes.pdf"),
              name: "notes.pdf",
              kind: "file" as const
            }
          ]
        };
      }
    };

    try {
      const previewEvents = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中项目", {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );
      const approvedPlanPreview = previewEvents.find((event) => event.type === "plan_preview")
        ?.preview as FinderPlanPreview | undefined;
      expect(approvedPlanPreview).toMatchObject({ operationCount: 4, itemCount: 2 });
      expect(JSON.stringify(approvedPlanPreview)).not.toContain("script.ts");

      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中项目", {
          approved: true,
          planApproved: true,
          approvedPlanPreview,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "plan_preview",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "completed"
      ]);
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Documents", "notes.pdf"), "utf8"))
        .resolves.toBe("document");
      await expect(readFile(path.join(rootPath, "script.ts"), "utf8"))
        .resolves.toBe("code");
      await expect(stat(path.join(rootPath, "Code"))).rejects.toThrow();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("rejects selected Finder items when the selection changes after preview", async () => {
    const rootPath = await createFixture();
    let selectedNames = ["photo.png"];
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        return action.type === "observe_app"
          ? {
              bundleId: "com.apple.finder",
              isRunning: true,
              isActive: true,
              screenshotPath: action.screenshotOutputPath,
              frontmostBundleId: "com.apple.finder",
              accessibilityTrusted: true,
              windows: []
            }
          : { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          targetPath: rootPath,
          selection: selectedNames.map((name) => ({
            path: path.join(rootPath, name),
            name,
            kind: "file" as const
          }))
        };
      }
    };

    try {
      const previewEvents = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中项目", {
          approved: true,
          desktopClient
        })
      );
      const approvedPlanPreview = previewEvents.find((event) => event.type === "plan_preview")
        ?.preview as FinderPlanPreview | undefined;
      expect(approvedPlanPreview).toMatchObject({ itemCount: 1 });

      selectedNames = ["photo.png", "notes.pdf"];
      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中项目", {
          approved: true,
          planApproved: true,
          approvedPlanPreview,
          desktopClient
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "selection",
        reason: "Finder approved plan no longer matches the current Finder target."
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("renames exactly one selected Finder file after preview confirmation", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        return action.type === "observe_app"
          ? {
              bundleId: "com.apple.finder",
              isRunning: true,
              isActive: true,
              screenshotPath: action.screenshotOutputPath,
              frontmostBundleId: "com.apple.finder",
              accessibilityTrusted: true,
              windows: []
            }
          : { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          targetPath: rootPath,
          selection: [{
            path: path.join(rootPath, "photo.png"),
            name: "photo.png",
            kind: "file" as const
          }]
        };
      }
    };

    try {
      const command = "重命名 Finder 选中文件为 holiday-photo.png";
      const previewEvents = await collectEvents(runFinderOrganizationTask(command, {
        approved: true,
        desktopClient
      }));
      const approvedPlanPreview = previewEvents.find((event) => event.type === "plan_preview")
        ?.preview as FinderPlanPreview | undefined;
      expect(approvedPlanPreview).toMatchObject({
        operationCount: 1,
        moveFiles: [{
          from: path.join(rootPath, "photo.png"),
          to: path.join(rootPath, "holiday-photo.png")
        }]
      });

      const events = await collectEvents(runFinderOrganizationTask(command, {
        approved: true,
        planApproved: true,
        approvedPlanPreview,
        desktopClient
      }));

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "plan_preview",
        "action_verified",
        "completed"
      ]);
      await expect(readFile(path.join(rootPath, "holiday-photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(stat(path.join(rootPath, "photo.png"))).rejects.toThrow();
      await expect(readFile(path.join(rootPath, "notes.pdf"), "utf8"))
        .resolves.toBe("document");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("copies exactly one selected Finder file after preview confirmation", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        return action.type === "observe_app"
          ? {
              bundleId: "com.apple.finder",
              isRunning: true,
              isActive: true,
              screenshotPath: action.screenshotOutputPath,
              frontmostBundleId: "com.apple.finder",
              accessibilityTrusted: true,
              windows: []
            }
          : { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          targetPath: rootPath,
          selection: [{
            path: path.join(rootPath, "photo.png"),
            name: "photo.png",
            kind: "file" as const
          }]
        };
      }
    };

    try {
      const command = "复制 Finder 选中文件为 holiday-photo.png";
      const previewEvents = await collectEvents(runFinderOrganizationTask(command, {
        approved: true,
        desktopClient
      }));
      const approvedPlanPreview = previewEvents.find((event) => event.type === "plan_preview")
        ?.preview as FinderPlanPreview | undefined;
      expect(approvedPlanPreview).toMatchObject({
        operationCount: 1,
        moveFiles: [],
        copyFiles: [{
          from: path.join(rootPath, "photo.png"),
          to: path.join(rootPath, "holiday-photo.png")
        }]
      });

      const events = await collectEvents(runFinderOrganizationTask(command, {
        approved: true,
        planApproved: true,
        approvedPlanPreview,
        desktopClient
      }));

      expect(events.map((event) => event.type)).toEqual([
        "started",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "plan_preview",
        "action_verified",
        "completed"
      ]);
      expect(events.find((event) => event.type === "action_verified")).toMatchObject({
        actionType: "copy_file"
      });
      await expect(readFile(path.join(rootPath, "holiday-photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8"))
        .resolves.toBe("image");
      const source = await lstat(path.join(rootPath, "photo.png"));
      const destination = await lstat(path.join(rootPath, "holiday-photo.png"));
      expect(destination.ino).not.toBe(source.ino);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("replaces only the exact approved copy destination and keeps the source", async () => {
    const rootPath = await createFixture();
    await writeFile(path.join(rootPath, "holiday-photo.png"), "existing");
    const executionPlan = await createSelectedFileCopyCollisionExecutionPlan(rootPath);
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        return action.type === "observe_app"
          ? {
              bundleId: "com.apple.finder",
              isRunning: true,
              isActive: true,
              screenshotPath: action.screenshotOutputPath,
              frontmostBundleId: "com.apple.finder",
              accessibilityTrusted: true,
              windows: []
            }
          : { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          targetPath: rootPath,
          selection: [{
            path: path.join(rootPath, "photo.png"),
            name: "photo.png",
            kind: "file" as const
          }]
        };
      }
    };

    try {
      const events = await collectEvents(runFinderOrganizationTask(
        "复制 Finder 选中文件为 holiday-photo.png",
        {
          approved: true,
          planApproved: true,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan),
          executionPlan,
          desktopClient
        }
      ));

      expect(events.at(-1)).toMatchObject({ type: "completed" });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "holiday-photo.png"), "utf8"))
        .resolves.toBe("image");
      expect((await readdir(rootPath)).some((name) => name.includes(".skfiy-replace-")))
        .toBe(false);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails closed when selected Finder folder grounding has zero or multiple folders", async () => {
    const rootPath = await createFixture();
    const otherPath = await mkdtemp(path.join(os.tmpdir(), "skfiy-finder-other-"));
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: path.dirname(rootPath),
          selection: [
            {
              path: rootPath,
              name: path.basename(rootPath),
              kind: "directory" as const
            },
            {
              path: otherPath,
              name: path.basename(otherPath),
              kind: "directory" as const
            }
          ]
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 选中文件夹", {
          approved: true,
          desktopClient
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "selection",
        reason: "Finder selected-folder organization needs exactly one selected folder."
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
      await rm(otherPath, { recursive: true, force: true });
    }
  });

  it("organizes the current Finder folder from semantic Finder context", async () => {
    const rootPath = await createFixture();
    const actions: DesktopExecutableAction[] = [];
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        actions.push(action);

        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 10, y: 20, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      }
    };

    try {
      const previewEvents = await collectEvents(
        runFinderOrganizationTask("整理 Finder 当前文件夹", {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );
      const approvedPlanPreview = previewEvents.find((event) => event.type === "plan_preview")
        ?.preview as FinderPlanPreview | undefined;
      expect(approvedPlanPreview).toBeDefined();
      actions.length = 0;

      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 当前文件夹", {
          approved: true,
          planApproved: true,
          approvedPlanPreview,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(actions.slice(0, 2)).toEqual([
        { type: "activate_app", bundleId: "com.apple.finder" },
        {
          type: "observe_app",
          bundleId: "com.apple.finder",
          screenshotOutputPath: "/tmp/skfiy-finder-before.png"
        }
      ]);
      expect(events.map((event) => event.type)).toEqual([
        "started",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "plan_preview",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "completed"
      ]);
      expect(events.find((event) => event.type === "finder_selection_observed")).toMatchObject({
        type: "finder_selection_observed",
        context: {
          targetPath: rootPath,
          selection: []
        }
      });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Documents", "notes.pdf"), "utf8"))
        .resolves.toBe("document");
      await expect(readFile(path.join(rootPath, "Code", "script.ts"), "utf8"))
        .resolves.toBe("code");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails closed when semantic Finder approval has no bound plan preview", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true
          };
        }
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      }
    };

    try {
      const events = await collectEvents(runFinderOrganizationTask("整理 Finder 当前文件夹", {
        approved: true,
        planApproved: true,
        desktopClient
      }));

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "selection",
        reason: "Finder approved plan no longer matches the current Finder target."
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("does not execute a current-folder plan when the approved preview root changes before resume", async () => {
    const approvedRoot = await createFixture();
    const shiftedRoot = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(shiftedRoot),
                layer: 0,
                bounds: { x: 10, y: 20, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: shiftedRoot,
          selection: []
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 当前文件夹", {
          approved: true,
          planApproved: true,
          desktopClient,
          approvedPlanPreview: {
            rootPath: approvedRoot,
            operationCount: 6,
            destructiveOperationCount: 0,
            createFolders: [
              path.join(approvedRoot, "Documents"),
              path.join(approvedRoot, "Images"),
              path.join(approvedRoot, "Code")
            ],
            moveFiles: [
              {
                from: path.join(approvedRoot, "notes.pdf"),
                to: path.join(approvedRoot, "Documents", "notes.pdf")
              },
              {
                from: path.join(approvedRoot, "photo.png"),
                to: path.join(approvedRoot, "Images", "photo.png")
              },
              {
                from: path.join(approvedRoot, "script.ts"),
                to: path.join(approvedRoot, "Code", "script.ts")
              }
            ]
          }
        } as Parameters<typeof runFinderOrganizationTask>[1] & {
          approvedPlanPreview: unknown;
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "selection",
        reason: "Finder approved plan no longer matches the current Finder target."
      });
      expect(await readdir(shiftedRoot)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(approvedRoot, { recursive: true, force: true });
      await rm(shiftedRoot, { recursive: true, force: true });
    }
  });

  it("fails closed when the current Finder folder cannot be grounded semantically", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          selection: []
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask("整理 Finder 当前文件夹", {
          approved: true,
          desktopClient
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "selection",
        reason: "Finder current-folder organization needs a Finder window target path or one selected folder."
      });
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("activates and observes Finder before moving files when a desktop client is available", async () => {
    const rootPath = await createFixture();
    const actions: DesktopExecutableAction[] = [];
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        actions.push(action);

        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: "skfiy-finder-smoke",
                layer: 0,
                bounds: { x: 10, y: 20, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(actions.slice(0, 2)).toEqual([
        { type: "activate_app", bundleId: "com.apple.finder" },
        {
          type: "observe_app",
          bundleId: "com.apple.finder",
          screenshotOutputPath: "/tmp/skfiy-finder-before.png"
        }
      ]);
      expect(events.map((event) => event.type)).toEqual([
        "started",
        "plan_preview",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "completed"
      ]);
      expect(events.find((event) => event.type === "screenshot_before")).toMatchObject({
        type: "screenshot_before",
        path: "/tmp/skfiy-finder-before.png",
        observation: {
          bundleId: "com.apple.finder",
          frontmostBundleId: "com.apple.finder",
          accessibilityTrusted: true
        }
      });
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("performs a Finder drag probe through the desktop client before filesystem organization", async () => {
    const rootPath = await createFixture();
    const actions: DesktopExecutableAction[] = [];
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        actions.push(action);

        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 100, y: 120, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`探测 Finder 拖拽测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(actions.slice(0, 3)).toEqual([
        { type: "activate_app", bundleId: "com.apple.finder" },
        {
          type: "observe_app",
          bundleId: "com.apple.finder",
          screenshotOutputPath: "/tmp/skfiy-finder-before.png"
        },
        {
          type: "drag",
          from: { x: 260, y: 360 },
          to: { x: 580, y: 360 },
          durationMs: 300
        }
      ]);
      expect(events.map((event) => event.type)).toEqual([
        "started",
        "plan_preview",
        "locating_app",
        "app_activated",
        "screenshot_before",
        "finder_selection_observed",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "action_verified",
        "completed"
      ]);
      expect(events.find((event) => (
        event.type === "action_verified"
        && "actionType" in event
        && event.actionType === "drag"
      ))).toMatchObject({
        type: "action_verified",
        actionType: "drag",
        status: "passed",
        message: "Finder drag probe from 260,360 to 580,360 over 300ms."
      });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("performs a Finder item drag/drop and verifies the file moved before organizing the rest", async () => {
    const rootPath = await createFixture();
    const actions: DesktopExecutableAction[] = [];
    const layoutRequests: Array<{ folderPath: string; itemNames: readonly string[] }> = [];
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        actions.push(action);

        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 100, y: 120, width: 640, height: 480 }
              }
            ]
          };
        }

        if (action.type === "drag") {
          await rename(path.join(rootPath, "photo.png"), path.join(rootPath, "Images", "photo.png"));
          return { ok: true };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout(folderPath: string, itemNames: readonly string[]) {
        layoutRequests.push({ folderPath, itemNames: [...itemNames] });
        if (itemNames.length === 1) {
          await expect(stat(path.join(rootPath, "Images"))).rejects.toThrow();
          return {
            source: "finder-applescript-layout" as const,
            frontmostBundleId: "com.apple.finder",
            folderPath,
            items: [
              {
                path: path.join(rootPath, "photo.png"),
                name: "photo.png",
                kind: "file" as const,
                center: { x: 160, y: 220 },
                bounds: { x: 128, y: 188, width: 64, height: 64 }
              }
            ]
          };
        }

        await expect(stat(path.join(rootPath, "Images"))).resolves.toMatchObject({
          isDirectory: expect.any(Function)
        });

        return {
          source: "finder-applescript-layout" as const,
          frontmostBundleId: "com.apple.finder",
          folderPath,
          items: [
            {
              path: path.join(rootPath, "photo.png"),
              name: "photo.png",
              kind: "file" as const,
              center: { x: 160, y: 220 },
              bounds: { x: 128, y: 188, width: 64, height: 64 }
            },
            {
              path: path.join(rootPath, "Images"),
              name: "Images",
              kind: "directory" as const,
              center: { x: 360, y: 220 },
              bounds: { x: 328, y: 188, width: 64, height: 64 }
            }
          ]
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(layoutRequests).toEqual([
        { folderPath: rootPath, itemNames: ["photo.png"] },
        { folderPath: rootPath, itemNames: ["photo.png", "Images"] }
      ]);
      expect(actions).toContainEqual({
        type: "drag",
        from: { x: 160, y: 220 },
        to: { x: 360, y: 220 },
        durationMs: 300
      });
      expect(events).toContainEqual({
        type: "action_verified",
        actionType: "item_drag_drop",
        status: "passed",
        message: "Dragged Finder item: photo.png -> Images/photo.png"
      });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Documents", "notes.pdf"), "utf8"))
        .resolves.toBe("document");
      await expect(readFile(path.join(rootPath, "Code", "script.ts"), "utf8"))
        .resolves.toBe("code");
      await expect(stat(path.join(rootPath, "photo.png"))).rejects.toThrow();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails item drag/drop verification when the approved file changes in place during drag", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [{
              title: path.basename(rootPath),
              layer: 0,
              bounds: { x: 100, y: 120, width: 640, height: 480 }
            }]
          };
        }
        if (action.type === "drag") {
          const destination = path.join(rootPath, "Images", "photo.png");
          await rename(path.join(rootPath, "photo.png"), destination);
          await writeFile(destination, "tampered during drag");
        }
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout(_folderPath: string, itemNames: readonly string[]) {
        return createFinderItemLayout(rootPath, itemNames.length > 1);
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      const terminal = events.at(-1);
      expect(terminal).toMatchObject({
        type: "verification_failed",
        stage: "after"
      });
      expect((terminal?.finderExecutionReport as {
        failedItems: Array<{ failureCode: string }>;
      }).failedItems).toEqual(expect.arrayContaining([
        expect.objectContaining({ failureCode: "verification_failed" }),
        expect.objectContaining({ failureCode: "cleanup_incomplete" })
      ]));
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("tampered during drag");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails closed without organizing files when Finder item layout is blocked", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 100, y: 120, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout() {
        await expect(stat(path.join(rootPath, "Images"))).rejects.toThrow();
        throw new Error("Automation permission is required to read Finder item layout.");
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(events).toContainEqual(expect.objectContaining({
        type: "verification_failed",
        stage: "layout",
        reason: "Automation permission is required to read Finder item layout."
      }));
      expect(events.map((event) => event.type)).not.toContain("completed");
      expect(events).not.toContainEqual(expect.objectContaining({
        type: "action_verified",
        actionType: "move_file"
      }));
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("stops a permission-blocked Finder drag probe without mutating the fixture", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 100, y: 120, width: 640, height: 480 }
              }
            ]
          };
        }

        if (action.type === "drag") {
          return { ok: false, message: "Accessibility permission is required for skfiy." };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`探测 Finder 拖拽测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient
        })
      );

      expect(events).toContainEqual(expect.objectContaining({
        type: "verification_failed",
        stage: "drag",
        reason: "Accessibility permission is required for skfiy."
      }));
      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "drag"
      });
      expect(events.map((event) => event.type)).not.toContain("completed");
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8"))
        .resolves.toBe("image");
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("never removes a pre-existing item drag/drop target folder after layout failure", async () => {
    const rootPath = await createFixture();
    await mkdir(path.join(rootPath, "Images"));
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: path.basename(rootPath),
                layer: 0,
                bounds: { x: 100, y: 120, width: 640, height: 480 }
              }
            ]
          };
        }
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout(folderPath: string, itemNames: readonly string[]) {
        if (itemNames.length === 1) {
          return {
            source: "finder-applescript-layout" as const,
            frontmostBundleId: "com.apple.finder",
            folderPath,
            items: [
              {
                path: path.join(rootPath, "photo.png"),
                name: "photo.png",
                kind: "file" as const,
                center: { x: 160, y: 220 },
                bounds: { x: 128, y: 188, width: 64, height: 64 }
              }
            ]
          };
        }
        throw new Error("Finder target layout changed before drag.");
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "layout",
        reason: "Finder target layout changed before drag."
      });
      await expect(stat(path.join(rootPath, "Images"))).resolves.toMatchObject({
        isDirectory: expect.any(Function)
      });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails closed when Finder selection observation throws", async () => {
    const rootPath = await createFixture();
    let dragCalls = 0;
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }
        if (action.type === "drag") dragCalls += 1;
        return { ok: true };
      },
      async getFinderSelection(): Promise<never> {
        throw new Error("Finder selection became unavailable.");
      },
      async getFinderItemLayout() {
        return createFinderItemLayout(rootPath, true);
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "selection",
        reason: "Finder selection became unavailable."
      });
      expect(dragCalls).toBe(0);
      expect(events.map((event) => event.type)).not.toContain("completed");
      expect(await readdir(rootPath)).toEqual(["notes.pdf", "photo.png", "script.ts"]);
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it.each(["folder", "bundle", "source_path", "target_path"] as const)(
    "rejects an item layout with a mismatched %s binding before dragging",
    async (mismatch) => {
      const rootPath = await createFixture();
      let dragCalls = 0;
      const desktopClient = {
        async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
          if (action.type === "observe_app") {
            return {
              bundleId: "com.apple.finder",
              isRunning: true,
              isActive: true,
              screenshotPath: action.screenshotOutputPath,
              frontmostBundleId: "com.apple.finder",
              accessibilityTrusted: true,
              windows: []
            };
          }
          if (action.type === "drag") dragCalls += 1;
          return { ok: true };
        },
        async getFinderSelection() {
          return {
            source: "finder-applescript" as const,
            frontmostBundleId: "com.apple.finder",
            targetPath: rootPath,
            selection: []
          };
        },
        async getFinderItemLayout(_folderPath: string, itemNames: readonly string[]) {
          const layout = createFinderItemLayout(rootPath, itemNames.length > 1);
          if (itemNames.length === 1) return layout;

          if (mismatch === "folder") layout.folderPath = path.join(rootPath, "Other");
          if (mismatch === "bundle") layout.frontmostBundleId = "com.google.Chrome";
          if (mismatch === "source_path") {
            layout.items[0] = { ...layout.items[0], path: path.join(rootPath, "notes.pdf") };
          }
          if (mismatch === "target_path") {
            layout.items[1] = { ...layout.items[1], path: path.join(rootPath, "Documents") };
          }
          return layout;
        }
      };

      try {
        const events = await collectEvents(
          runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
            approved: true,
            desktopClient
          })
        );

        expect(events.at(-1)).toMatchObject({
          type: "verification_failed",
          stage: "layout"
        });
        expect(dragCalls).toBe(0);
        expect(events.map((event) => event.type)).not.toContain("completed");
        await expect(stat(path.join(rootPath, "Images"))).rejects.toThrow();
        await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
      } finally {
        await rm(rootPath, { recursive: true, force: true });
      }
    }
  );

  it("does not create a target folder after cancellation during source layout", async () => {
    const rootPath = await createFixture();
    const controller = new AbortController();
    let dragCalls = 0;
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }
        if (action.type === "drag") dragCalls += 1;
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout() {
        controller.abort();
        return createFinderItemLayout(rootPath, false);
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          signal: controller.signal
        })
      );

      expect(dragCalls).toBe(0);
      expect(events.map((event) => event.type)).not.toContain("completed");
      expect(events.at(-1)).toMatchObject({
        type: "cancelled",
        finderExecutionReport: {
          outcome: "failed",
          failedItems: [expect.objectContaining({ failureCode: "cancelled" })]
        }
      });
      await expect(stat(path.join(rootPath, "Images"))).rejects.toThrow();
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("cleans up its target folder after cancellation during target layout", async () => {
    const rootPath = await createFixture();
    const controller = new AbortController();
    let dragCalls = 0;
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }
        if (action.type === "drag") dragCalls += 1;
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout(_folderPath: string, itemNames: readonly string[]) {
        if (itemNames.length > 1) {
          await expect(stat(path.join(rootPath, "Images"))).resolves.toMatchObject({
            isDirectory: expect.any(Function)
          });
          controller.abort();
        }
        return createFinderItemLayout(rootPath, itemNames.length > 1);
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          signal: controller.signal
        })
      );

      expect(dragCalls).toBe(0);
      expect(events.map((event) => event.type)).not.toContain("completed");
      expect(events.at(-1)).toMatchObject({
        type: "cancelled",
        finderExecutionReport: {
          outcome: "failed",
          failedItems: [expect.objectContaining({ failureCode: "cancelled" })]
        }
      });
      await expect(stat(path.join(rootPath, "Images"))).rejects.toThrow();
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("reports partial state when drag creates the wrong destination file", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: []
          };
        }
        if (action.type === "drag") {
          await writeFile(path.join(rootPath, "Images", "photo.png"), "replacement");
          await rm(path.join(rootPath, "photo.png"));
        }
        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: []
        };
      },
      async getFinderItemLayout(_folderPath: string, itemNames: readonly string[]) {
        return createFinderItemLayout(rootPath, itemNames.length > 1);
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`拖放 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "after",
        reason: expect.stringContaining("destination is not the approved source file")
      });
      expect(events.at(-1)).toMatchObject({
        reason: expect.stringContaining("review partial state")
      });
      expect(events.map((event) => event.type)).not.toContain("completed");
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("replacement");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("emits Finder semantic selection context when the desktop client can read it", async () => {
    const rootPath = await createFixture();
    const desktopClient = {
      async executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult> {
        if (action.type === "observe_app") {
          return {
            bundleId: "com.apple.finder",
            isRunning: true,
            isActive: true,
            screenshotPath: action.screenshotOutputPath,
            frontmostBundleId: "com.apple.finder",
            accessibilityTrusted: true,
            windows: [
              {
                title: "skfiy-finder-smoke",
                layer: 0,
                bounds: { x: 10, y: 20, width: 640, height: 480 }
              }
            ]
          };
        }

        return { ok: true };
      },
      async getFinderSelection() {
        return {
          source: "finder-applescript" as const,
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: [
            {
              path: path.join(rootPath, "photo.png"),
              name: "photo.png",
              kind: "file" as const
            }
          ]
        };
      }
    };

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          desktopClient,
          createScreenshotPath: () => "/tmp/skfiy-finder-before.png"
        })
      );

      expect(events.find((event) => event.type === "finder_selection_observed")).toMatchObject({
        type: "finder_selection_observed",
        context: {
          source: "finder-applescript",
          frontmostBundleId: "com.apple.finder",
          targetPath: rootPath,
          selection: [
            {
              name: "photo.png",
              kind: "file"
            }
          ]
        }
      });
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("refuses to execute an unresolved Finder collision plan", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "cancel");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "file_operation",
        reason: expect.stringContaining("require skip, rename, replace, or cancel")
      });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("existing");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("executes an approved skip collision policy without mutating either file", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "skip");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({ type: "completed" });
      expect(events.at(-1)).toMatchObject({
        finderExecutionReport: {
          outcome: "completed",
          counts: { planned: 1, completed: 0, failed: 0, skipped: 1, notRun: 0 }
        }
      });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("existing");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("executes only the deterministic approved rename collision target", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "rename");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({ type: "completed" });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("existing");
      await expect(readFile(path.join(rootPath, "Images", "photo (1).png"), "utf8"))
        .resolves.toBe("image");
      await expect(stat(path.join(rootPath, "photo.png"))).rejects.toThrow();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("replaces only the exact approved destination identity and removes its backup", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "replace");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({ type: "completed" });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("image");
      expect(await readdir(path.join(rootPath, "Images"))).toEqual(["photo.png"]);
      await expect(stat(path.join(rootPath, "photo.png"))).rejects.toThrow();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails closed when a replacement destination identity changes after approval", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "replace");
    await rm(path.join(rootPath, "Images", "photo.png"));
    await writeFile(path.join(rootPath, "Images", "photo.png"), "changed");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "file_operation",
        reason: "Finder replacement destination changed after approval."
      });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("changed");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails before touching a replacement destination when the approved source identity changes", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "replace");
    await rm(path.join(rootPath, "photo.png"));
    await writeFile(path.join(rootPath, "photo.png"), "changed source");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "file_operation",
        reason: "Finder source changed after approval."
      });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8"))
        .resolves.toBe("changed source");
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("existing");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("detects an in-place replacement destination edit after approval", async () => {
    const rootPath = await createPhotoCollisionFixture();
    const executionPlan = await createPhotoCollisionExecutionPlan(rootPath, "replace");
    await writeFile(path.join(rootPath, "Images", "photo.png"), "edited in place");

    try {
      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, {
          approved: true,
          executionPlan,
          approvedPlanPreview: createFinderPlanPreviewFromExecutionPlan(executionPlan)
        })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "file_operation",
        reason: "Finder replacement destination changed after approval."
      });
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8")).resolves.toBe("image");
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("edited in place");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("restores a replacement backup without overwriting a concurrently created destination", async () => {
    const rootPath = await mkdtemp(path.join(os.tmpdir(), "skfiy-finder-restore-"));
    const backupPath = path.join(rootPath, ".photo.png.skfiy-backup");
    const destinationPath = path.join(rootPath, "photo.png");
    await writeFile(backupPath, "approved original");
    const backup = await lstat(backupPath);
    await writeFile(destinationPath, "concurrent destination");

    try {
      await expect(restoreFinderReplacementBackupNoClobber(
        backupPath,
        destinationPath,
        {
          device: backup.dev,
          inode: backup.ino,
          size: backup.size,
          modifiedAtMs: backup.mtimeMs,
          changedAtMs: backup.ctimeMs
        }
      )).resolves.toBe(false);
      await expect(readFile(destinationPath, "utf8")).resolves.toBe("concurrent destination");
      await expect(readFile(backupPath, "utf8")).resolves.toBe("approved original");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("restores the exact replacement backup into a missing destination", async () => {
    const rootPath = await mkdtemp(path.join(os.tmpdir(), "skfiy-finder-restore-"));
    const backupPath = path.join(rootPath, ".photo.png.skfiy-backup");
    const destinationPath = path.join(rootPath, "photo.png");
    await writeFile(backupPath, "approved original");
    const backup = await lstat(backupPath);

    try {
      await expect(restoreFinderReplacementBackupNoClobber(
        backupPath,
        destinationPath,
        {
          device: backup.dev,
          inode: backup.ino,
          size: backup.size,
          modifiedAtMs: backup.mtimeMs,
          changedAtMs: backup.ctimeMs
        }
      )).resolves.toBe(true);
      await expect(readFile(destinationPath, "utf8")).resolves.toBe("approved original");
      await expect(lstat(backupPath)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it("fails closed instead of overwriting an existing destination file", async () => {
    const rootPath = await createFixture();

    try {
      await mkdir(path.join(rootPath, "Images"), { recursive: true });
      await writeFile(path.join(rootPath, "Images", "photo.png"), "existing");

      const events = await collectEvents(
        runFinderOrganizationTask(`整理 Finder 测试文件夹 ${rootPath}`, { approved: true })
      );

      expect(events.at(-1)).toMatchObject({
        type: "verification_failed",
        stage: "file_operation",
        reason: expect.stringContaining("Destination already exists"),
        finderExecutionReport: {
          outcome: "partial",
          counts: { planned: 5, completed: 2, failed: 1, skipped: 0, notRun: 2 },
          completedItems: [
            {
              kind: "create_folder",
              destinationRelativePath: "Documents"
            },
            {
              kind: "move_file",
              sourceRelativePath: "notes.pdf",
              destinationRelativePath: "Documents/notes.pdf"
            }
          ],
          failedItems: [{
            kind: "move_file",
            sourceRelativePath: "photo.png",
            destinationRelativePath: "Images/photo.png",
            failureCode: "collision"
          }]
        }
      });
      await expect(readFile(path.join(rootPath, "Images", "photo.png"), "utf8"))
        .resolves.toBe("existing");
      await expect(readFile(path.join(rootPath, "photo.png"), "utf8"))
        .resolves.toBe("image");
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });
});
