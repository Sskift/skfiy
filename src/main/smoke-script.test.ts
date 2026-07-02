import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

function scriptModuleUrl(fileName: string) {
  return pathToFileURL(path.join(process.cwd(), "scripts", fileName)).href;
}

async function runScriptModuleExpression(fileName: string, expression: string) {
  const modulePath = path.join(process.cwd(), "scripts", fileName);
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      [
        "import { pathToFileURL } from 'node:url';",
        `const module = await import(pathToFileURL(${JSON.stringify(modulePath)}).href);`,
        expression
      ].join("\n")
    ],
    { cwd: process.cwd() }
  );

  return stdout;
}

async function runJsonScript(fileName: string, args: string[] = []) {
  const scriptPath = path.join(process.cwd(), "scripts", fileName);
  const { stdout } = await execFileAsync(process.execPath, [scriptPath, ...args]);
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe("quiet smoke scripts", () => {
  it("reports quiet typed blockers for control lanes", async () => {
    const lanes = ["ghostty", "finder", "ui", "chrome"];
    const fieldReports = await Promise.all(
      lanes.map((lane) => runJsonScript("smoke-field-blocker.mjs", ["--lane", lane]))
    );

    expect(fieldReports).toEqual(lanes.map((lane) => ({
      lane,
      result: "blocked",
      reason: expect.any(String)
    })));
    expect(await runJsonScript("smoke-money-run-supervision.mjs", ["--session", "money-run"])).toMatchObject({
      sessionName: "money-run",
      result: "blocked",
      reason: expect.any(String)
    });
  });

  it("does not let direct tmux diagnostics satisfy require-passed", async () => {
    const stdout = await runScriptModuleExpression("smoke-money-run-supervision.mjs", `
      const checks = [
        module.readMoneyRunProcessExitCode({ result: "passed" }, { requirePassed: true }),
        module.readMoneyRunProcessExitCode({ status: "observing" }, { requirePassed: false }),
        module.readMoneyRunProcessExitCode({ result: "blocked" }, { requirePassed: false }),
        module.readMoneyRunProcessExitCode({ status: "observing" }, { requirePassed: true }),
        module.readMoneyRunProcessExitCode({ result: "needs_attention" }, { requirePassed: true })
      ];
      console.log(JSON.stringify(checks));
    `);

    expect(JSON.parse(stdout)).toEqual([0, 0, 0, 2, 2]);
  });

  it("keeps packaged-app smoke locks out of the repo and releases cleanly", async () => {
    const { acquireSmokeLock } = await import(scriptModuleUrl("smoke-lock.mjs"));
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "skfiy-smoke-lock-"));
    let smokeLockParent: string | undefined;

    try {
      const first = await acquireSmokeLock({ rootDir, scriptName: "ghostty" });
      smokeLockParent = path.dirname(first.lockPath);

      expect(first.lockPath).not.toContain(rootDir);
      await expect(
        acquireSmokeLock({ rootDir, scriptName: "finder" })
      ).rejects.toThrow(/Another packaged-app smoke run is already active/);

      await first.release();
      const second = await acquireSmokeLock({ rootDir, scriptName: "finder" });
      expect(second).toMatchObject({
        lockPath: first.lockPath
      });
      await second.release();
    } finally {
      await rm(rootDir, { force: true, recursive: true });
      if (smokeLockParent) {
        await rm(smokeLockParent, { force: true, recursive: true });
      }
    }
  });

});
