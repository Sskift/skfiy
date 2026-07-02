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

describe("product smoke scripts", () => {
  it("reports quiet typed blockers for field lanes and money-run", async () => {
    const scriptPath = path.join(process.cwd(), "scripts/smoke-field-blocker.mjs");
    const moneyRunScriptPath = path.join(process.cwd(), "scripts/smoke-money-run-supervision.mjs");
    const [ghostty, finder, moneyRun] = await Promise.all([
      execFileAsync(process.execPath, [scriptPath, "--lane", "ghostty"]),
      execFileAsync(process.execPath, [scriptPath, "--lane", "finder"]),
      execFileAsync(process.execPath, [moneyRunScriptPath, "--session", "money-run"])
    ]);

    expect(JSON.parse(ghostty.stdout)).toEqual({
      lane: "ghostty",
      result: "blocked",
      reason: "smoke:ghostty field lane requires manual desktop control and is disabled in the quiet Repair Gate."
    });
    expect(JSON.parse(finder.stdout)).toEqual({
      lane: "finder",
      result: "blocked",
      reason: "smoke:finder field lane requires manual desktop control and is disabled in the quiet Repair Gate."
    });
    expect(JSON.parse(moneyRun.stdout)).toEqual({
      sessionName: "money-run",
      result: "blocked",
      reason: "smoke:money-run desktop-control lane requires manual control and is disabled in the quiet Repair Gate."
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

  it("keeps Chrome smoke in the quiet launch lane", async () => {
    const {
      createDefaultChromeSmokeOptions
    } = await import(scriptModuleUrl("smoke-chrome-plan.mjs"));
    const defaults = createDefaultChromeSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      launchMode: "quiet-background"
    });
  });

  it("accepts visible pet edge checks when renderer display and usable bounds use different global origins", async () => {
    const {
      isVisibleEdgeAligned
    } = await import(scriptModuleUrl("smoke-ui-product.mjs"));
    const snapshot = {
      visiblePet: {
        top: 2359,
        right: 2129,
        bottom: 2422,
        left: 2042
      },
      screenBounds: {
        displayBounds: {
          x: 617,
          y: 0,
          width: 1512,
          height: 982
        },
        usableBounds: {
          x: 617,
          y: 1473,
          width: 1512,
          height: 949
        }
      }
    };

    expect(isVisibleEdgeAligned("bottom", snapshot)).toBe(true);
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
