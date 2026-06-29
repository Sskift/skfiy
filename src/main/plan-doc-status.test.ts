import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface LatestAlphaEvidence {
  appName: string;
  tagName: string;
  releaseUrl?: string;
  releaseStatus?: string;
  commitSha: string;
  zipSha256: string;
  smokeArtifacts: {
    ui: string;
    ghostty: string;
    chrome: string;
    finder: string;
    moneyRun: string;
  };
}

const activePlanPath = path.join(
  process.cwd(),
  "docs",
  "superpowers",
  "plans",
  "2026-06-23-pet-agent-browser-dashboard.md"
);

function normalizeMarkdownText(value: string): string {
  return value.replace(/\s+/g, " ");
}

function readLatestAlphaEvidence(): LatestAlphaEvidence {
  return JSON.parse(
    readFileSync(
      path.join(process.cwd(), "docs", "release-evidence", "latest-alpha.json"),
      "utf8"
    )
  ) as LatestAlphaEvidence;
}

describe("implementation plan status docs", () => {
  it("keeps exactly one active implementation plan in repo docs", () => {
    const planDir = path.join(process.cwd(), "docs", "superpowers", "plans");
    const activePlanFiles = existsSync(planDir)
      ? readdirSync(planDir).filter((entry) => entry.endsWith(".md"))
      : [];

    expect(activePlanFiles).toEqual(["2026-06-23-pet-agent-browser-dashboard.md"]);
  });

  it("documents the current local packaged-app evidence in README instead of plan archives", () => {
    const readme = readFileSync(path.join(process.cwd(), "README.md"), "utf8");

    expect(readme).toContain("## Current Local Evidence");
    expect(readme).toContain("<commit>");
    expect(readme).toContain("Finder Automation");
    expect(readme).toContain(".skfiy-smoke/finder-<commit>.json");
    expect(readme).not.toContain("skfiy-alpha-2e292e9");
  });

  it("keeps latest alpha evidence internally consistent without voice artifacts", () => {
    const evidence = readLatestAlphaEvidence();
    const shortSha = evidence.commitSha.slice(0, 7);

    expect(evidence.appName).toBe("skfiy");
    expect(evidence.tagName).toBe(`skfiy-alpha-${shortSha}`);
    if (typeof evidence.releaseUrl === "string") {
      expect(evidence.releaseUrl).toContain(evidence.tagName);
    } else {
      expect(evidence.releaseStatus).toBe("not-published");
    }
    expect(evidence.zipSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(evidence.smokeArtifacts.ui).toContain(shortSha);
    expect(evidence.smokeArtifacts.ghostty).toContain(shortSha);
    expect(evidence.smokeArtifacts.chrome).toContain(shortSha);
    expect(evidence.smokeArtifacts.finder).toContain(shortSha);
    expect(evidence.smokeArtifacts.moneyRun).toContain(shortSha);
    expect(JSON.stringify(evidence.smokeArtifacts)).not.toContain("voice");
  });

  it("documents the active alpha and dogfood workflow around Computer Use gates", () => {
    const readme = readFileSync(path.join(process.cwd(), "README.md"), "utf8");
    const workflow = readFileSync(path.join(process.cwd(), "docs", "development-workflow.md"), "utf8");
    const internalAlpha = readFileSync(path.join(process.cwd(), "docs", "internal-alpha-build.md"), "utf8");
    const activePlan = readFileSync(activePlanPath, "utf8");
    const combined = [readme, workflow, internalAlpha, activePlan].join("\n");

    expect(combined).toContain("agent-first");
    expect(combined).toContain("Computer Use is a tool capability");
    expect(combined).toContain("Screen Recording");
    expect(combined).toContain("Accessibility");
    expect(combined).toContain("npm run smoke:ui");
    expect(combined).toContain("npm run smoke:ghostty");
    expect(combined).toContain("npm run smoke:chrome");
    expect(combined).toContain("npm run smoke:finder");
    expect(combined).toContain("npm run smoke:money-run");
    expect(combined).toContain("dist/skfiy.app");
    expect(combined).toContain("dist/skfiy");
  });

  it("documents generic visible-app control as a staged Computer Use readiness gap", () => {
    const readiness = readFileSync(
      path.join(process.cwd(), "docs", "product-readiness-matrix.md"),
      "utf8"
    );
    const readme = readFileSync(path.join(process.cwd(), "README.md"), "utf8");
    const activePlan = readFileSync(activePlanPath, "utf8");
    const combined = [readiness, readme, activePlan].join("\n");
    const normalizedCombined = normalizeMarkdownText(combined);

    expect(normalizedCombined).toContain("The final Computer Use goal is broad desktop/app control");
    expect(normalizedCombined).toContain("Ghostty, Chromium/Chrome, Finder, and tmux are the verified routes in the current Repair Gate");
    expect(normalizedCombined).toContain("Generic visible-app control remains a staged readiness gap");
    expect(normalizedCombined).toContain("not a permanent Computer Use boundary");
    expect(normalizedCombined).toContain("rather than a closed category");
    expect(normalizeMarkdownText(readiness)).toContain(
      "Shared action-runner and app-capabilities are internal building blocks until a route has an adapter contract and smoke evidence"
    );
    expect(combined).not.toContain("Generic visible-app fallback is not a product route");
    expect(readiness).not.toContain("generic visible apps");
    expect(readiness).not.toContain("Route explicit generic visible-app requests through");
    expect(readiness).not.toContain("app-agnostic observe any visible app");
  });

  it("keeps the active plan focused on pet usability, agent providers, browser context, and dashboard", () => {
    const activePlan = readFileSync(activePlanPath, "utf8");

    expect(activePlan).toContain("# Pet Agent Browser Dashboard Implementation Plan");
    expect(activePlan).toContain("For agentic workers");
    expect(activePlan).toContain("Pet Visual Cleanup And Stable Click Behavior");
    expect(activePlan).toContain("Screen-Aligned Pet Drag Bounds");
    expect(activePlan).toContain("Background Agent Provider Selection In Pet Settings");
    expect(activePlan).toContain("Chrome Extension Page Context For Background Agent");
    expect(activePlan).toContain("Dashboard MVP Polish And Useful Runtime Visibility");
    expect(activePlan).toContain("End-To-End Product Validation");
    expect(activePlan).toContain("Codex");
    expect(activePlan).toContain("Claude Code");
    expect(activePlan).toContain("Computer Use");
    expect(activePlan).toContain("Chrome extension");
    expect(activePlan).toContain("Dashboard");
    expect(activePlan).toContain("dist/skfiy.app");
    expect(activePlan).toContain("dist/skfiy");
    expect(activePlan).not.toContain("smoke:voice");
    expect(activePlan).not.toContain("native-macos voice");
  });

  it("documents panic stop behavior evidence in alpha and report instructions", () => {
    const readme = readFileSync(path.join(process.cwd(), "README.md"), "utf8");
    const workflow = readFileSync(path.join(process.cwd(), "docs", "development-workflow.md"), "utf8");
    const alphaBuild = readFileSync(path.join(process.cwd(), "docs", "internal-alpha-build.md"), "utf8");
    const activePlan = readFileSync(activePlanPath, "utf8");
    const issueTemplate = readFileSync(
      path.join(process.cwd(), ".github", "ISSUE_TEMPLATE", "skfiy-dogfood.yml"),
      "utf8"
    );

    const combined = [readme, workflow, alphaBuild, activePlan, issueTemplate].join("\n");

    expect(combined).toContain("stopTurnBehavior");
    expect(combined).toContain("Task stopped");
  });
});
