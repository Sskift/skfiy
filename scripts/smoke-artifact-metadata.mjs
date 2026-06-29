import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const FULL_COMMIT_SHA = /^[a-f0-9]{40}$/i;

export async function createSmokeArtifactEvidence(
  evidence,
  {
    target,
    rootDir = process.cwd(),
    io = { execFile: execFileAsync }
  } = {}
) {
  const commitSha = readCommitSha(evidence?.commitSha)
    ?? readCommitSha(evidence?.gitCommit)
    ?? await readCurrentGitCommit(rootDir, io);

  return compactRecord({
    ...evidence,
    ...(target ? { target } : {}),
    ...(commitSha ? {
      commitSha,
      gitCommit: commitSha
    } : {})
  });
}

export function inferSmokeTargetFromOutputPath(outputPath) {
  const name = String(outputPath ?? "").split(/[\\/]/u).at(-1)?.toLowerCase() ?? "";
  for (const target of [
    "automation-monitor",
    "chrome",
    "cli",
    "codex-plugin",
    "dashboard",
    "desktop-session",
    "finder",
    "ghostty",
    "money-run",
    "provider-readiness",
    "ui"
  ]) {
    if (name.startsWith(`${target}-`) || name === `${target}.json`) {
      return target;
    }
  }

  return undefined;
}

async function readCurrentGitCommit(rootDir, io) {
  try {
    const { stdout } = await io.execFile("git", ["rev-parse", "HEAD"], {
      cwd: rootDir,
      maxBuffer: 1024
    });

    return readCommitSha(String(stdout).trim());
  } catch {
    return undefined;
  }
}

function readCommitSha(value) {
  return typeof value === "string" && FULL_COMMIT_SHA.test(value.trim())
    ? value.trim().toLowerCase()
    : undefined;
}

function compactRecord(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  );
}
