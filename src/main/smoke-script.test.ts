import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

async function runJsonScript(fileName: string, args: string[] = []) {
  const scriptPath = path.join(process.cwd(), "scripts", fileName);
  const { stdout } = await execFileAsync(process.execPath, [scriptPath, ...args]);
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe("quiet smoke scripts", () => {
  it("reports quiet typed blockers for control lanes", async () => {
    const lanes = ["ghostty", "finder", "ui", "chrome", "money-run"];
    const fieldReports = await Promise.all(
      lanes.map((lane) => runJsonScript("smoke-field-blocker.mjs", ["--lane", lane]))
    );

    expect(fieldReports).toEqual(lanes.map((lane) => ({
      lane,
      result: "blocked",
      reason: expect.any(String)
    })));
  });
});
