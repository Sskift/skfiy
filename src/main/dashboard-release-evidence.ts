import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  ACCEPTED_DOGFOOD_LABEL,
  DOGFOOD_WORKFLOW_LABEL_PREFIX,
  REQUIRED_DOGFOOD_WORKFLOWS,
  SYNTHETIC_TESTER_ID_PREFIXES
} from "./dashboard-data-constants.js";
import { readRecord } from "./dashboard-record-utils.js";
import type { DashboardWorkspaceIo } from "./dashboard-data.js";

export function readWorkspaceDogfoodRelease(
  rootDir: string,
  io: DashboardWorkspaceIo
): Record<string, unknown> {
  const latestAlpha = readWorkspaceLatestAlpha(rootDir, io);
  const manifest = readWorkspaceLatestAlphaManifest(rootDir, latestAlpha, io);
  const cohort = readWorkspaceDogfoodCohort(rootDir, io);
  const currentHead = readWorkspaceGitHead(rootDir, io);

  return {
    state: readDogfoodReleaseState(latestAlpha, cohort),
    latestAlpha,
    currentHead,
    releaseDrift: readWorkspaceReleaseDrift(latestAlpha, currentHead),
    manifest,
    cohort
  };
}

function readWorkspaceGitHead(rootDir: string, io: DashboardWorkspaceIo): Record<string, unknown> {
  try {
    const injected = io.gitHead?.(rootDir);
    if (injected) {
      return normalizeGitHead(rootDir, injected);
    }
  } catch (error) {
    return {
      state: "unknown",
      rootDir,
      reason: error instanceof Error ? error.message : String(error)
    };
  }

  const result = spawnSync("git", ["-C", rootDir, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (result.status !== 0) {
    return {
      state: "unknown",
      rootDir,
      reason: readSpawnMessage(result, "current git HEAD could not be read.")
    };
  }

  return normalizeGitHead(rootDir, {
    state: "present",
    commitSha: `${result.stdout ?? ""}`.trim()
  });
}

function normalizeGitHead(rootDir: string, value: Record<string, unknown>): Record<string, unknown> {
  const commitSha = typeof value.commitSha === "string" ? value.commitSha.trim() : "";
  if (!/^[a-f0-9]{40}$/i.test(commitSha)) {
    return {
      state: "unknown",
      rootDir,
      reason: typeof value.reason === "string"
        ? value.reason
        : "current git HEAD is not a full commit SHA."
    };
  }

  return {
    state: "present",
    rootDir,
    commitSha,
    shortCommit: commitSha.slice(0, 7)
  };
}

function readWorkspaceReleaseDrift(
  latestAlpha: Record<string, unknown>,
  currentHead: Record<string, unknown>
): Record<string, unknown> {
  const releaseCommitSha = typeof latestAlpha.commitSha === "string" ? latestAlpha.commitSha : undefined;
  const currentHeadCommitSha = typeof currentHead.commitSha === "string" ? currentHead.commitSha : undefined;

  if (!releaseCommitSha || !currentHeadCommitSha) {
    return {
      state: "unknown",
      ...(releaseCommitSha ? { releaseCommitSha } : {}),
      ...(currentHeadCommitSha ? { currentHeadCommitSha } : {}),
      reason: "release and current HEAD commits are both required to detect drift."
    };
  }

  return releaseCommitSha === currentHeadCommitSha
    ? { state: "current", releaseCommitSha, currentHeadCommitSha }
    : { state: "behind-head", releaseCommitSha, currentHeadCommitSha };
}

function readWorkspaceLatestAlpha(rootDir: string, io: DashboardWorkspaceIo): Record<string, unknown> {
  const latestAlphaPath = path.join(rootDir, "docs", "release-evidence", "latest-alpha.json");

  if (!io.exists(latestAlphaPath)) {
    return {
      state: "missing",
      path: latestAlphaPath,
      reason: "latest alpha release evidence is missing."
    };
  }

  try {
    const record = readRecord(JSON.parse(io.readFile(latestAlphaPath)));
    if (!record) {
      return {
        state: "invalid",
        path: latestAlphaPath,
        reason: "latest alpha release evidence is not an object."
      };
    }

    const commitSha = typeof record.commitSha === "string" ? record.commitSha : undefined;
    const manifestPath = typeof record.manifestPath === "string"
      ? resolveWorkspacePath(rootDir, record.manifestPath)
      : undefined;
    const zipPath = typeof record.zipPath === "string"
      ? resolveWorkspacePath(rootDir, record.zipPath)
      : undefined;

    return {
      state: typeof record.releaseUrl === "string" ? "published" : "present",
      path: latestAlphaPath,
      ...(typeof record.appName === "string" ? { appName: record.appName } : {}),
      ...(typeof record.tagName === "string" ? { tagName: record.tagName } : {}),
      ...(typeof record.releaseUrl === "string" ? { releaseUrl: record.releaseUrl } : {}),
      ...(commitSha ? { commitSha, shortCommit: commitSha.slice(0, 7) } : {}),
      ...(typeof record.artifactBaseName === "string" ? { artifactBaseName: record.artifactBaseName } : {}),
      ...(manifestPath ? { manifestPath } : {}),
      ...(zipPath ? { zipPath } : {}),
      ...(typeof record.zipSha256 === "string" ? { zipSha256: record.zipSha256 } : {}),
      ...(typeof record.dogfoodStatus === "string" ? { dogfoodStatus: record.dogfoodStatus } : {}),
      ...(typeof record.publishedAt === "string" ? { publishedAt: record.publishedAt } : {})
    };
  } catch (error) {
    return {
      state: "invalid",
      path: latestAlphaPath,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

function readWorkspaceLatestAlphaManifest(
  rootDir: string,
  latestAlpha: Record<string, unknown>,
  io: DashboardWorkspaceIo
): Record<string, unknown> {
  const manifestPath = typeof latestAlpha.manifestPath === "string" ? latestAlpha.manifestPath : undefined;
  if (!manifestPath) {
    return {
      state: "unknown",
      reason: "latest alpha manifest path is missing."
    };
  }
  if (!io.exists(manifestPath)) {
    return {
      state: "missing",
      path: manifestPath,
      reason: "latest alpha manifest is not present in this workspace."
    };
  }

  try {
    const manifestText = io.readFile(manifestPath);
    const manifest = readRecord(JSON.parse(manifestText));
    if (!manifest) {
      return {
        state: "invalid",
        path: manifestPath,
        reason: "latest alpha manifest is not an object."
      };
    }
    const zip = readRecord(manifest.zip);

    return {
      state: "present",
      path: manifestPath,
      sha256: createHash("sha256").update(manifestText).digest("hex"),
      ...(typeof manifest.appName === "string" ? { appName: manifest.appName } : {}),
      ...(typeof manifest.commitSha === "string" ? { commitSha: manifest.commitSha } : {}),
      ...(typeof manifest.bundleIdentifier === "string" ? { bundleIdentifier: manifest.bundleIdentifier } : {}),
      ...(typeof manifest.artifactBaseName === "string" ? { artifactBaseName: manifest.artifactBaseName } : {}),
      ...(typeof zip?.sha256 === "string" ? { zipSha256: zip.sha256 } : {})
    };
  } catch (error) {
    return {
      state: "invalid",
      path: manifestPath,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

function readWorkspaceDogfoodCohort(rootDir: string, io: DashboardWorkspaceIo): Record<string, unknown> {
  const cohortPath = path.join(rootDir, ".skfiy-dogfood", "internal-alpha-cohort.json");
  const emptyCoverage = createWorkflowCoverage([]);

  if (!io.exists(cohortPath)) {
    return {
      state: "missing",
      path: cohortPath,
      totalReports: 0,
      acceptedReportCount: 0,
      distinctRealTesterCount: 0,
      ready: false,
      passedReady: false,
      workflowCoverage: emptyCoverage.workflowCoverage,
      passedWorkflowCoverage: emptyCoverage.passedWorkflowCoverage,
      acceptedReportIssueUrls: []
    };
  }

  try {
    const cohort = readRecord(JSON.parse(io.readFile(cohortPath)));
    if (!cohort) {
      return {
        state: "invalid",
        path: cohortPath,
        reason: "dogfood cohort is not an object."
      };
    }
    const reports = Array.isArray(cohort.reports)
      ? cohort.reports.map((report) => readRecord(report)).filter((report): report is Record<string, unknown> => Boolean(report))
      : [];
    const acceptedReports = reports.filter(isAcceptedDogfoodReport);
    const workflowCoverage = createWorkflowCoverage(acceptedReports.filter(isRealTesterReport));
    const distinctRealTesterIds = collectDistinctRealTesterIds(acceptedReports);
    const ready = distinctRealTesterIds.length >= 3
      && distinctRealTesterIds.length <= 5
      && allWorkflowsCovered(workflowCoverage.workflowCoverage);

    return {
      state: "present",
      path: cohortPath,
      ...(typeof cohort.cohortName === "string" ? { cohortName: cohort.cohortName } : {}),
      ...(typeof cohort.manifestPath === "string" ? { manifestPath: resolveWorkspacePath(rootDir, cohort.manifestPath) } : {}),
      totalReports: reports.length,
      acceptedReportCount: acceptedReports.length,
      distinctRealTesterCount: distinctRealTesterIds.length,
      ready,
      passedReady: ready && allWorkflowsCovered(workflowCoverage.passedWorkflowCoverage),
      workflowCoverage: workflowCoverage.workflowCoverage,
      passedWorkflowCoverage: workflowCoverage.passedWorkflowCoverage,
      acceptedReportIssueUrls: acceptedReports
        .map((report) => readAcceptedIssueUrl(report))
        .filter((issueUrl): issueUrl is string => typeof issueUrl === "string")
    };
  } catch (error) {
    return {
      state: "invalid",
      path: cohortPath,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

function readDogfoodReleaseState(
  latestAlpha: Record<string, unknown>,
  cohort: Record<string, unknown>
): string {
  if (latestAlpha.state !== "published" && latestAlpha.state !== "present") {
    return `alpha-${String(latestAlpha.state ?? "unknown")}`;
  }
  if (cohort.passedReady === true) {
    return "passed-cohort-ready";
  }
  if (cohort.ready === true) {
    return "cohort-ready";
  }

  return typeof latestAlpha.dogfoodStatus === "string"
    ? latestAlpha.dogfoodStatus
    : "waiting-for-dogfood";
}

function createWorkflowCoverage(reports: Array<Record<string, unknown>>): {
  workflowCoverage: Record<string, boolean>;
  passedWorkflowCoverage: Record<string, boolean>;
} {
  return {
    workflowCoverage: Object.fromEntries(REQUIRED_DOGFOOD_WORKFLOWS.map((workflow) => [
      workflow,
      reports.some((report) => reportCoversWorkflow(report, workflow))
    ])),
    passedWorkflowCoverage: Object.fromEntries(REQUIRED_DOGFOOD_WORKFLOWS.map((workflow) => [
      workflow,
      reports.some((report) => report.result === "passed" && reportCoversWorkflow(report, workflow))
    ]))
  };
}

function reportCoversWorkflow(report: Record<string, unknown>, workflow: string): boolean {
  return Array.isArray(report.workflows)
    && report.workflows.includes(workflow)
    && sourceHasLabel(report, `${DOGFOOD_WORKFLOW_LABEL_PREFIX}${workflow}`);
}

function isAcceptedDogfoodReport(report: Record<string, unknown>): boolean {
  return readAcceptedIssueUrl(report) !== undefined && sourceHasLabel(report, ACCEPTED_DOGFOOD_LABEL);
}

function isRealTesterReport(report: Record<string, unknown>): boolean {
  const testerId = typeof report.testerId === "string" ? report.testerId.trim().toLowerCase() : "";
  return testerId.length > 0
    && !SYNTHETIC_TESTER_ID_PREFIXES.some((prefix) => testerId.startsWith(prefix));
}

function collectDistinctRealTesterIds(reports: Array<Record<string, unknown>>): string[] {
  return [...new Set(
    reports
      .filter(isRealTesterReport)
      .map((report) => String(report.testerId).trim())
      .filter(Boolean)
  )];
}

function allWorkflowsCovered(coverage: Record<string, boolean>): boolean {
  return REQUIRED_DOGFOOD_WORKFLOWS.every((workflow) => coverage[workflow] === true);
}

function sourceHasLabel(report: Record<string, unknown>, label: string): boolean {
  const source = readRecord(report.source);
  return Array.isArray(source?.issueLabels) && source.issueLabels.includes(label);
}

function readAcceptedIssueUrl(report: Record<string, unknown>): string | undefined {
  const source = readRecord(report.source);
  return source?.type === "github-issue" && typeof source.issueUrl === "string"
    ? source.issueUrl
    : undefined;
}

function resolveWorkspacePath(rootDir: string, value: string): string {
  return path.isAbsolute(value) ? value : path.join(rootDir, value);
}

function readSpawnMessage(result: ReturnType<typeof spawnSync>, fallback: string): string {
  if (result.error) {
    return result.error.message;
  }

  return `${result.stderr ?? ""}${result.stdout ?? ""}`.trim() || fallback;
}
