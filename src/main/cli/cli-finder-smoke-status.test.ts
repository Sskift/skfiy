import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  FINDER_SMOKE_FRESHNESS_MS,
  createFinderAutomationState,
  readLatestFinderSmokeEvidence
} from "./cli-finder-smoke-status";

describe("CLI Finder smoke freshness", () => {
  it("does not promote proven smoke without explicit fresh evidence", () => {
    expect(createFinderAutomationState("unknown", {
      automationEvidence: "proven"
    })).toBe("unknown");
    expect(createFinderAutomationState("unknown", {
      automationEvidence: "proven",
      stale: true
    })).toBe("unknown");
    expect(createFinderAutomationState("unknown", {
      automationEvidence: "proven",
      stale: false
    })).toBe("proven-by-smoke");
  });

  it("derives stale from the Finder artifact mtime", () => {
    const rootDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-finder-readiness-"));
    const smokeDir = path.join(rootDir, ".skfiy-smoke");
    const artifactPath = path.join(smokeDir, "finder-readiness.json");
    const nowMs = Date.parse("2026-07-11T10:00:00.000Z");

    try {
      mkdirSync(smokeDir);
      writeFileSync(artifactPath, JSON.stringify({
        target: "finder",
        result: "passed",
        finderObservation: { result: "passed" }
      }));
      const staleSeconds = (nowMs - FINDER_SMOKE_FRESHNESS_MS - 1_000) / 1_000;
      utimesSync(artifactPath, staleSeconds, staleSeconds);

      expect(readLatestFinderSmokeEvidence(rootDir, () => nowMs)).toMatchObject({
        automationEvidence: "proven",
        stale: true
      });

      const freshSeconds = (nowMs - 1_000) / 1_000;
      utimesSync(artifactPath, freshSeconds, freshSeconds);
      expect(readLatestFinderSmokeEvidence(rootDir, () => nowMs)).toMatchObject({
        automationEvidence: "proven",
        stale: false
      });

      const futureSeconds = (nowMs + 1_000) / 1_000;
      utimesSync(artifactPath, futureSeconds, futureSeconds);
      expect(readLatestFinderSmokeEvidence(rootDir, () => nowMs)).toMatchObject({
        stale: true
      });
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
    }
  });

  it("does not treat plain Finder observation as Automation proof", () => {
    const rootDir = mkdtempSync(path.join(os.tmpdir(), "skfiy-finder-readiness-"));
    const smokeDir = path.join(rootDir, ".skfiy-smoke");
    const artifactPath = path.join(smokeDir, "finder-readiness.json");
    const nowMs = Date.parse("2026-07-11T10:00:00.000Z");

    try {
      mkdirSync(smokeDir);
      writeFileSync(artifactPath, JSON.stringify({
        target: "finder",
        result: "blocked",
        finderObservation: { result: "passed" },
        finderSemanticObservation: {
          result: "blocked",
          reason: "Not authorized to send Apple events to Finder. (-1743)"
        }
      }));
      const freshSeconds = (nowMs - 1_000) / 1_000;
      utimesSync(artifactPath, freshSeconds, freshSeconds);

      expect(readLatestFinderSmokeEvidence(rootDir, () => nowMs)).toMatchObject({
        automationEvidence: "blocked",
        state: "blocked-by-permission",
        stale: false
      });
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
