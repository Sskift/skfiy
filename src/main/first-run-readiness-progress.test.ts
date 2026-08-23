import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
  createFirstRunReadinessProgressStatePath,
  createFirstRunReadinessProgressStore,
  normalizeFirstRunReadinessProgress,
  readUsableFirstRunReadinessEvidence,
  type FirstRunReadinessProgressIo
} from "./first-run-readiness-progress";

const NOW = new Date("2026-07-11T10:00:00.000Z");
const PROVIDER_FINGERPRINT = "a".repeat(64);
const OTHER_PROVIDER_FINGERPRINT = "b".repeat(64);

class MemoryProgressIo implements FirstRunReadinessProgressIo {
  readonly files = new Map<string, string>();
  readonly operations: string[] = [];
  failRename = false;
  failWrite = false;

  exists(filePath: string): boolean {
    return this.files.has(filePath);
  }

  mkdir(dirPath: string): void {
    this.operations.push(`mkdir:${dirPath}`);
  }

  readFile(filePath: string): string {
    const content = this.files.get(filePath);
    if (content === undefined) {
      throw new Error(`missing file: ${filePath}`);
    }
    return content;
  }

  writeFile(filePath: string, content: string): void {
    this.operations.push(`write:${filePath}`);
    if (this.failWrite) {
      throw new Error("write failed");
    }
    this.files.set(filePath, content);
  }

  rename(fromPath: string, toPath: string): void {
    this.operations.push(`rename:${fromPath}->${toPath}`);
    if (this.failRename) {
      throw new Error("rename failed");
    }
    const content = this.readFile(fromPath);
    this.files.set(toPath, content);
    this.files.delete(fromPath);
  }

  rm(filePath: string): void {
    this.operations.push(`rm:${filePath}`);
    this.files.delete(filePath);
  }
}

describe("first-run readiness progress store", () => {
  it("persists a bounded versioned ledger and restores it across store instances", () => {
    const io = new MemoryProgressIo();
    const baseDir = "/Users/alice/Library/Application Support/skfiy";
    const filePath = createFirstRunReadinessProgressStatePath(baseDir);
    const store = createFirstRunReadinessProgressStore({
      baseDir,
      io,
      now: () => NOW
    });

    store.setResumeStepId("finder-automation");
    store.recordProviderProof({
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT,
      readiness: "chat-ready"
    });
    store.setFinderTestRequested(true);
    store.recordFinderProof({
      state: "proven-by-test",
      reason: "skfiy read Finder selection without changing files.",
      nextAction: "Finder workflows are ready for planning and approval."
    });

    expect(filePath).toBe(path.join(baseDir, "first-run-readiness-progress.v1.json"));
    expect(io.operations.some((operation) => operation.startsWith("rename:"))).toBe(true);
    expect(JSON.parse(io.files.get(filePath) ?? "null")).toEqual({
      schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
      resumeStepId: "finder-automation",
      providerProof: {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        readiness: "chat-ready",
        testedAt: NOW.toISOString()
      },
      finderProof: {
        state: "proven-by-test",
        reason: "skfiy read Finder selection without changing files.",
        nextAction: "Finder workflows are ready for planning and approval.",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: true
    });

    const restored = createFirstRunReadinessProgressStore({
      baseDir,
      io,
      now: () => new Date(NOW.getTime() + 1_000)
    });
    const progress = restored.read();

    expect(progress).toEqual(store.read());
    expect(restored.readUsableEvidence({
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT
    }).providerReadiness).toBe("chat-ready");
    expect(readUsableFirstRunReadinessEvidence(progress, {
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT,
      now: new Date(NOW.getTime() + 1_000)
    })).toMatchObject({
      resumeStepId: "finder-automation",
      providerReadiness: "chat-ready",
      finderTestRequested: true,
      finderAutomation: {
        state: "proven-by-test",
        reason: "skfiy read Finder selection without changing files.",
        nextAction: "Finder workflows are ready for planning and approval."
      }
    });
  });

  it("invalidates only the provider proof when its provider or fingerprint changes", () => {
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      resumeStepId: "background-agent",
      providerProof: {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        readiness: "chat-ready",
        testedAt: NOW.toISOString()
      },
      finderProof: {
        state: "blocked",
        reason: "macOS denied Finder Automation.",
        nextAction: "Open Automation settings.",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: true
    });

    for (const selection of [
      { providerId: "claude-code" as const, fingerprint: PROVIDER_FINGERPRINT },
      { providerId: "codex" as const, fingerprint: OTHER_PROVIDER_FINGERPRINT }
    ]) {
      const evidence = readUsableFirstRunReadinessEvidence(progress, {
        ...selection,
        now: NOW
      });

      expect(evidence.providerReadiness).toBe("unknown");
      expect(evidence.providerProof).toBeUndefined();
      expect(evidence.finderAutomation.state).toBe("blocked");
    }
  });

  it("applies independent provider and Finder proof TTLs", () => {
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      resumeStepId: null,
      providerProof: {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        readiness: "chat-ready",
        testedAt: NOW.toISOString()
      },
      finderProof: {
        state: "proven-by-test",
        reason: "Finder read-only test passed.",
        nextAction: "No Finder setup action is required.",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: true
    });
    const later = new Date(NOW.getTime() + 90 * 60_000);

    const providerOnly = readUsableFirstRunReadinessEvidence(progress, {
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT,
      now: later,
      providerProofTtlMs: 2 * 60 * 60_000,
      finderProofTtlMs: 60 * 60_000
    });
    expect(providerOnly.providerReadiness).toBe("chat-ready");
    expect(providerOnly.finderAutomation.state).toBe("unknown");

    const finderOnly = readUsableFirstRunReadinessEvidence(progress, {
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT,
      now: later,
      providerProofTtlMs: 60 * 60_000,
      finderProofTtlMs: 2 * 60 * 60_000
    });
    expect(finderOnly.providerReadiness).toBe("unknown");
    expect(finderOnly.finderAutomation.state).toBe("proven-by-test");

    const io = new MemoryProgressIo();
    const baseDir = "/app-support/skfiy";
    io.files.set(
      createFirstRunReadinessProgressStatePath(baseDir),
      JSON.stringify(progress)
    );
    const boundStore = createFirstRunReadinessProgressStore({
      baseDir,
      io,
      now: () => later,
      providerProofTtlMs: 2 * 60 * 60_000,
      finderProofTtlMs: 60 * 60_000
    });
    expect(boundStore.readUsableEvidence({
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT
    })).toMatchObject({
      providerReadiness: "chat-ready",
      finderAutomation: { state: "unknown" }
    });
  });

  it("keeps negative provider test history without letting it override live discovery", () => {
    for (const readiness of [
      "version-ok",
      "auth-or-permission-blocked",
      "unavailable",
      "unknown"
    ] as const) {
      const progress = normalizeFirstRunReadinessProgress({
        schemaVersion: 1,
        providerProof: {
          providerId: "codex",
          fingerprint: PROVIDER_FINGERPRINT,
          readiness,
          testedAt: NOW.toISOString()
        }
      });
      expect(progress.providerProof?.readiness).toBe(readiness);
      const evidence = readUsableFirstRunReadinessEvidence(progress, {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        now: NOW
      });
      expect(evidence.providerReadiness).toBe("unknown");
      expect(evidence.providerProof).toBeUndefined();
    }
  });

  it("fails closed for invalid, backwards, or non-finite clocks", () => {
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      providerProof: {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        readiness: "chat-ready",
        testedAt: NOW.toISOString()
      },
      finderProof: {
        state: "proven-by-test",
        reason: "Finder test passed.",
        nextAction: "No action required.",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: true
    });

    for (const now of [
      new Date("invalid"),
      new Date(NOW.getTime() - 1),
      new Date(Number.POSITIVE_INFINITY)
    ]) {
      const evidence = readUsableFirstRunReadinessEvidence(progress, {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        now
      });
      expect(evidence.providerReadiness).toBe("unknown");
      expect(evidence.finderAutomation.state).toBe("unknown");
    }

    const io = new MemoryProgressIo();
    const baseDir = "/app-support/skfiy";
    io.files.set(createFirstRunReadinessProgressStatePath(baseDir), JSON.stringify(progress));
    const invalidClockStore = createFirstRunReadinessProgressStore({
      baseDir,
      io,
      now: () => new Date("invalid")
    });
    expect(invalidClockStore.readUsableEvidence({
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT
    })).toMatchObject({
      providerReadiness: "unknown",
      finderAutomation: { state: "unknown" }
    });
    expect(() => invalidClockStore.recordProviderProof({
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT,
      readiness: "chat-ready"
    })).toThrow("clock is invalid");
    expect(invalidClockStore.read().providerProof?.readiness).toBe("chat-ready");
    expect(io.files.size).toBe(1);

    expect(() => createFirstRunReadinessProgressStore({
      baseDir,
      io,
      providerProofTtlMs: 0
    })).toThrow("TTL must be a positive safe integer");
  });

  it("fails closed to empty for corrupt, oversized, or future-schema files", () => {
    const baseDir = "/app-support/skfiy";
    const filePath = createFirstRunReadinessProgressStatePath(baseDir);

    for (const content of [
      "{broken",
      "x".repeat(70_000),
      JSON.stringify({
        schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION + 1,
        resumeStepId: "browser-context",
        providerProof: {
          providerId: "codex",
          fingerprint: PROVIDER_FINGERPRINT,
          readiness: "chat-ready",
          testedAt: NOW.toISOString()
        }
      })
    ]) {
      const io = new MemoryProgressIo();
      io.files.set(filePath, content);
      const store = createFirstRunReadinessProgressStore({ baseDir, io, now: () => NOW });

      expect(store.read()).toEqual({
        schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
        resumeStepId: null,
        finderTestRequested: false
      });
    }
  });

  it("whitelists the schema and redacts secrets, URLs, paths, and oversized text", () => {
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      resumeStepId: "finder-automation",
      providerProof: {
        providerId: "codex",
        fingerprint: PROVIDER_FINGERPRINT,
        readiness: "chat-ready",
        testedAt: NOW.toISOString(),
        executablePath: "/Users/alice/bin/codex",
        token: "provider-secret"
      },
      finderProof: {
        state: "blocked",
        reason: `token=super-secret; Denied at /Users/alice/Desktop/private ${"x".repeat(1_000)}`,
        nextAction: "Open file:///Users/alice/private with Bearer abc.def.ghi or https://example.test/private.",
        testedAt: NOW.toISOString(),
        pageText: "private raw page body"
      },
      finderTestRequested: true,
      permissions: { accessibility: "granted" },
      chrome: { state: "ready", url: "https://private.test" },
      pageText: "private raw page body",
      token: "top-level-secret"
    });
    const serialized = JSON.stringify(progress);

    expect(Object.keys(progress)).toEqual([
      "schemaVersion",
      "resumeStepId",
      "providerProof",
      "finderProof",
      "finderTestRequested"
    ]);
    expect(serialized).not.toContain("/Users/alice");
    expect(serialized).not.toContain("example.test");
    expect(serialized).not.toContain("super-secret");
    expect(serialized).not.toContain("abc.def.ghi");
    expect(serialized).not.toContain("provider-secret");
    expect(serialized).not.toContain("top-level-secret");
    expect(serialized).not.toContain("private raw page body");
    expect(serialized).not.toContain("executablePath");
    expect(serialized).not.toContain("permissions");
    expect(serialized).not.toContain("chrome");
    expect(serialized).toContain("[local path]");
    expect(serialized).toContain("[redacted]");
    expect(progress.finderProof?.reason.length).toBeLessThanOrEqual(320);
  });

  it("redacts quoted secrets, keyed paths, file hosts, and UNC paths", () => {
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      finderProof: {
        state: "blocked",
        reason: 'cwd=/Users/alice/My Secret/project token="very secret value"',
        nextAction: "Open file://localhost/Users/alice/Private File.txt or \\\\server\\share\\customer folder.",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: true
    });
    const serialized = JSON.stringify(progress);

    expect(serialized).not.toContain("/Users/alice");
    expect(serialized).not.toContain("My Secret");
    expect(serialized).not.toContain("very secret value");
    expect(serialized).not.toContain("localhost");
    expect(serialized).not.toContain("File.txt");
    expect(serialized).not.toContain("server");
    expect(serialized).not.toContain("customer");
    expect(serialized).not.toContain("folder");
    expect(serialized).toContain("[local path]");
  });

  it("redacts unkeyed local paths through whitespace-separated filename segments", () => {
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      finderProof: {
        state: "blocked",
        reason: "Blocked at /Users/alice/My Secret/project file.txt",
        nextAction: "Move C:\\Users\\alice\\Private Folder\\report.txt, then retry.",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: true
    });
    const serialized = JSON.stringify(progress);

    expect(serialized).not.toContain("Secret/project");
    expect(serialized).not.toContain("file.txt");
    expect(serialized).not.toContain("Private Folder");
    expect(serialized).not.toContain("report.txt");
    expect(serialized.match(/\[local path\]/gu)?.length).toBe(2);
  });

  it("drops malformed bounded fields instead of coercing them into proof", () => {
    expect(normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      resumeStepId: "not-a-step",
      providerProof: {
        providerId: "/Users/alice/codex",
        fingerprint: "token=secret",
        readiness: "chat-ready",
        testedAt: NOW.toISOString()
      },
      finderProof: {
        state: "granted",
        reason: "ready",
        nextAction: "none",
        testedAt: NOW.toISOString()
      },
      finderTestRequested: "yes"
    })).toEqual({
      schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
      resumeStepId: null,
      finderTestRequested: false
    });
  });

  it.each(["write", "rename"] as const)(
    "does not update committed memory or disk when an atomic %s fails",
    (failureStage) => {
      const io = new MemoryProgressIo();
      const baseDir = "/app-support/skfiy";
      const filePath = createFirstRunReadinessProgressStatePath(baseDir);
      const store = createFirstRunReadinessProgressStore({ baseDir, io, now: () => NOW });
      store.setResumeStepId("background-agent");
      const before = io.files.get(filePath);

      if (failureStage === "write") {
        io.failWrite = true;
      } else {
        io.failRename = true;
      }
      expect(() => store.setResumeStepId("browser-context"))
        .toThrow(`${failureStage} failed`);

      expect(store.read().resumeStepId).toBe("background-agent");
      expect(io.files.get(filePath)).toBe(before);
      expect([...io.files.keys()].filter((entry) => entry !== filePath)).toEqual([]);
      expect(createFirstRunReadinessProgressStore({ baseDir, io, now: () => NOW }).read()
        .resumeStepId).toBe("background-agent");
    }
  );

  it("clears stale proof deliberately without disturbing unrelated progress", () => {
    const io = new MemoryProgressIo();
    const store = createFirstRunReadinessProgressStore({
      baseDir: "/app-support/skfiy",
      io,
      now: () => NOW
    });
    store.setResumeStepId("finder-automation");
    store.recordProviderProof({
      providerId: "codex",
      fingerprint: PROVIDER_FINGERPRINT,
      readiness: "chat-ready"
    });
    store.recordFinderProof({
      state: "proven-by-test",
      reason: "Finder test passed.",
      nextAction: "No action required."
    });

    store.clearProviderProof();
    expect(store.read()).toMatchObject({
      resumeStepId: "finder-automation",
      finderTestRequested: true,
      finderProof: { state: "proven-by-test" }
    });
    expect(store.read().providerProof).toBeUndefined();

    store.setFinderTestRequested(false);
    expect(store.read()).toEqual({
      schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
      resumeStepId: "finder-automation",
      finderTestRequested: false
    });
  });
});
