import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const SKFIY_APP_PROCESS_PATTERN = "/skfiy\\.app/Contents/(MacOS|Frameworks)/";
export const SKFIY_GHOSTTY_SESSION_PROCESS_PATTERN =
  "/Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell";

const execFileAsync = promisify(execFile);
const SKFIY_APP_PROCESS_REGEX = new RegExp(SKFIY_APP_PROCESS_PATTERN);
const SKFIY_GHOSTTY_SESSION_PROCESS_REGEX =
  /^\d+\s+\/Applications\/Ghostty\.app\/Contents\/MacOS\/ghostty(?:\s|$).*--title=skfiy-shell(?:\s|$)/;

export function isSkfiyAppProcessLine(line) {
  return SKFIY_APP_PROCESS_REGEX.test(String(line));
}

export function filterSkfiyAppProcessLines(lines) {
  return lines.filter((line) => isSkfiyAppProcessLine(line));
}

export function isSkfiyGhosttySessionProcessLine(line) {
  return SKFIY_GHOSTTY_SESSION_PROCESS_REGEX.test(String(line));
}

export function filterSkfiyGhosttySessionProcessLines(lines) {
  return lines.filter((line) => isSkfiyGhosttySessionProcessLine(line));
}

export function parseProcessIds(lines) {
  return lines.flatMap((line) => {
    const match = /^(\d+)\s+/.exec(String(line));
    return match ? [Number(match[1])] : [];
  });
}

export async function readProcessLines(pattern, runner = execFileAsync) {
  try {
    const { stdout } = await runner("pgrep", ["-fl", pattern]);
    return String(stdout).trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
}
