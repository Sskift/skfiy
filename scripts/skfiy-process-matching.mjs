import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function readProcessLines(pattern, runner = execFileAsync) {
  try {
    const { stdout } = await runner("pgrep", ["-fl", pattern]);
    return String(stdout).trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
}
