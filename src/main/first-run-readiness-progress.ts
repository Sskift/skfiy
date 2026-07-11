import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs";
import path from "node:path";

import type { AssistantAgentProviderId } from "./assistant-agent.js";
import {
  FIRST_RUN_READINESS_STEP_ORDER,
  type FirstRunFinderEvidenceState,
  type FirstRunProviderReadiness,
  type FirstRunReadinessStepId
} from "../shared/first-run-readiness.js";

export const FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION = 1 as const;
export const DEFAULT_FIRST_RUN_PROVIDER_PROOF_TTL_MS = 60 * 60_000;
export const DEFAULT_FIRST_RUN_FINDER_PROOF_TTL_MS = 15 * 60_000;

const FIRST_RUN_READINESS_PROGRESS_FILE_NAME = "first-run-readiness-progress.v1.json";
const MAX_PROGRESS_FILE_BYTES = 64 * 1_024;
const MAX_READINESS_TEXT_INPUT_LENGTH = 4_096;
const MAX_READINESS_TEXT_LENGTH = 320;
const PROVIDER_FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/u;
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

export interface FirstRunBackgroundAgentProof {
  providerId: AssistantAgentProviderId;
  fingerprint: string;
  readiness: FirstRunProviderReadiness;
  testedAt: string;
}

export interface FirstRunFinderProof {
  state: FirstRunFinderEvidenceState;
  reason: string;
  nextAction: string;
  testedAt: string;
}

export interface FirstRunReadinessProgress {
  schemaVersion: typeof FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION;
  resumeStepId: FirstRunReadinessStepId | null;
  providerProof?: FirstRunBackgroundAgentProof;
  finderProof?: FirstRunFinderProof;
  finderTestRequested: boolean;
}

export interface FirstRunUsableFinderEvidence {
  state: FirstRunFinderEvidenceState;
  reason?: string;
  nextAction?: string;
}

export interface UsableFirstRunReadinessEvidence {
  resumeStepId: FirstRunReadinessStepId | null;
  providerReadiness: FirstRunProviderReadiness;
  providerProof?: FirstRunBackgroundAgentProof;
  finderAutomation: FirstRunUsableFinderEvidence;
  finderProof?: FirstRunFinderProof;
  finderTestRequested: boolean;
}

export interface FirstRunReadinessProviderEvidenceIdentity {
  providerId: AssistantAgentProviderId;
  fingerprint: string;
}

export interface FirstRunReadinessProgressIo {
  exists: (filePath: string) => boolean;
  mkdir: (dirPath: string) => void;
  readFile: (filePath: string) => string;
  writeFile: (filePath: string, content: string) => void;
  rename: (fromPath: string, toPath: string) => void;
  rm?: (filePath: string) => void;
}

export interface FirstRunReadinessProgressStore {
  read: () => FirstRunReadinessProgress;
  readUsableEvidence: (
    identity: FirstRunReadinessProviderEvidenceIdentity
  ) => UsableFirstRunReadinessEvidence;
  recordProviderProof: (input: {
    providerId: AssistantAgentProviderId;
    fingerprint: string;
    readiness: FirstRunProviderReadiness;
    testedAt?: Date | string;
  }) => FirstRunReadinessProgress;
  clearProviderProof: () => FirstRunReadinessProgress;
  recordFinderProof: (input: {
    state: FirstRunFinderEvidenceState;
    reason: string;
    nextAction: string;
    testedAt?: Date | string;
  }) => FirstRunReadinessProgress;
  setFinderTestRequested: (testRequested: boolean) => FirstRunReadinessProgress;
  setResumeStepId: (
    resumeStepId: FirstRunReadinessStepId | null
  ) => FirstRunReadinessProgress;
}

export function createFirstRunReadinessProgressStatePath(baseDir: string): string {
  if (typeof baseDir !== "string" || !baseDir.trim()) {
    throw new Error("First-run readiness progress base directory must be non-empty.");
  }

  return path.join(baseDir, FIRST_RUN_READINESS_PROGRESS_FILE_NAME);
}

export function createEmptyFirstRunReadinessProgress(): FirstRunReadinessProgress {
  return {
    schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
    resumeStepId: null,
    finderTestRequested: false
  };
}

export function normalizeFirstRunReadinessProgress(
  value: unknown
): FirstRunReadinessProgress {
  try {
    return normalizeFirstRunReadinessProgressUnsafe(value);
  } catch {
    return createEmptyFirstRunReadinessProgress();
  }
}

function normalizeFirstRunReadinessProgressUnsafe(
  value: unknown
): FirstRunReadinessProgress {
  const record = readRecord(value);
  if (record?.schemaVersion !== FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION) {
    return createEmptyFirstRunReadinessProgress();
  }

  const providerProof = normalizeProviderProof(record.providerProof);
  const finderProof = normalizeFinderProof(record.finderProof);
  const resumeStepId = isFirstRunReadinessStepId(record.resumeStepId)
    ? record.resumeStepId
    : null;

  return {
    schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
    resumeStepId,
    ...(providerProof ? { providerProof } : {}),
    ...(finderProof ? { finderProof } : {}),
    finderTestRequested: record.finderTestRequested === true || Boolean(finderProof)
  };
}

export function readUsableFirstRunReadinessEvidence(
  progress: unknown,
  {
    providerId,
    fingerprint,
    now = new Date(),
    providerProofTtlMs = DEFAULT_FIRST_RUN_PROVIDER_PROOF_TTL_MS,
    finderProofTtlMs = DEFAULT_FIRST_RUN_FINDER_PROOF_TTL_MS
  }: {
    providerId: AssistantAgentProviderId;
    fingerprint: string;
    now?: Date;
    providerProofTtlMs?: number;
    finderProofTtlMs?: number;
  }
): UsableFirstRunReadinessEvidence {
  const normalized = normalizeFirstRunReadinessProgress(progress);
  const nowMs = now instanceof Date ? now.getTime() : NaN;
  const providerProof = isAssistantAgentProviderId(providerId)
    && isProviderFingerprint(fingerprint)
    && normalized.providerProof?.providerId === providerId
    && normalized.providerProof.fingerprint === fingerprint
    && normalized.providerProof.readiness === "chat-ready"
    && isFreshProof(normalized.providerProof.testedAt, nowMs, providerProofTtlMs)
    ? cloneProviderProof(normalized.providerProof)
    : undefined;
  const finderProof = normalized.finderProof
    && isFreshProof(normalized.finderProof.testedAt, nowMs, finderProofTtlMs)
    ? cloneFinderProof(normalized.finderProof)
    : undefined;

  return {
    resumeStepId: normalized.resumeStepId,
    providerReadiness: providerProof?.readiness ?? "unknown",
    ...(providerProof ? { providerProof } : {}),
    finderAutomation: finderProof
      ? {
        state: finderProof.state,
        reason: finderProof.reason,
        nextAction: finderProof.nextAction
      }
      : { state: "unknown" },
    ...(finderProof ? { finderProof } : {}),
    finderTestRequested: normalized.finderTestRequested
  };
}

export function createFirstRunReadinessProgressStore({
  baseDir,
  io = createDefaultProgressIo(),
  now = () => new Date(),
  providerProofTtlMs = DEFAULT_FIRST_RUN_PROVIDER_PROOF_TTL_MS,
  finderProofTtlMs = DEFAULT_FIRST_RUN_FINDER_PROOF_TTL_MS
}: {
  baseDir: string;
  io?: FirstRunReadinessProgressIo;
  now?: () => Date;
  providerProofTtlMs?: number;
  finderProofTtlMs?: number;
}): FirstRunReadinessProgressStore {
  requireValidTtl(providerProofTtlMs, "Background Agent proof");
  requireValidTtl(finderProofTtlMs, "Finder proof");
  const filePath = createFirstRunReadinessProgressStatePath(baseDir);
  let committed = readProgressFile(filePath, io);

  const read = (): FirstRunReadinessProgress => cloneProgress(committed);

  const commit = (next: unknown): FirstRunReadinessProgress => {
    const normalized = normalizeFirstRunReadinessProgress(next);
    const content = `${JSON.stringify(normalized, null, 2)}\n`;
    if (Buffer.byteLength(content, "utf8") > MAX_PROGRESS_FILE_BYTES) {
      throw new Error("First-run readiness progress exceeds its storage boundary.");
    }

    const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
    try {
      io.mkdir(path.dirname(filePath));
      io.writeFile(tempPath, content);
      io.rename(tempPath, filePath);
    } catch (error) {
      try {
        io.rm?.(tempPath);
      } catch {
        // The committed file remains authoritative even if best-effort temp cleanup fails.
      }
      throw error;
    }

    committed = normalized;
    return read();
  };

  const readTestedAt = (value: Date | string | undefined): string => {
    const candidate = value ?? readValidClock(now);
    const testedAt = normalizeTimestamp(candidate);
    if (!testedAt) {
      throw new Error("First-run readiness proof timestamp must be a canonical ISO timestamp.");
    }
    return testedAt;
  };

  return {
    read,
    readUsableEvidence(identity) {
      let evidenceNow: Date;
      try {
        evidenceNow = readValidClock(now);
      } catch {
        evidenceNow = new Date(NaN);
      }
      return readUsableFirstRunReadinessEvidence(committed, {
        ...identity,
        now: evidenceNow,
        providerProofTtlMs,
        finderProofTtlMs
      });
    },
    recordProviderProof(input) {
      const providerProof = normalizeProviderProof({
        providerId: input.providerId,
        fingerprint: input.fingerprint,
        readiness: input.readiness,
        testedAt: readTestedAt(input.testedAt)
      });
      if (!providerProof) {
        throw new Error("Background Agent readiness proof is invalid or outside its bounds.");
      }

      return commit({
        ...committed,
        providerProof
      });
    },
    clearProviderProof() {
      const { providerProof: _providerProof, ...withoutProviderProof } = committed;
      return commit(withoutProviderProof);
    },
    recordFinderProof(input) {
      const finderProof = normalizeFinderProof({
        state: input.state,
        reason: input.reason,
        nextAction: input.nextAction,
        testedAt: readTestedAt(input.testedAt)
      });
      if (!finderProof) {
        throw new Error("Finder readiness proof is invalid or outside its bounds.");
      }

      return commit({
        ...committed,
        finderProof,
        finderTestRequested: true
      });
    },
    setFinderTestRequested(testRequested) {
      if (typeof testRequested !== "boolean") {
        throw new Error("Finder test-requested state must be boolean.");
      }
      const { finderProof: _finderProof, ...withoutFinderProof } = committed;
      return commit({
        ...withoutFinderProof,
        finderTestRequested: testRequested
      });
    },
    setResumeStepId(resumeStepId) {
      if (resumeStepId !== null && !isFirstRunReadinessStepId(resumeStepId)) {
        throw new Error("First-run resume step is invalid.");
      }
      return commit({
        ...committed,
        resumeStepId
      });
    }
  };
}

function readProgressFile(
  filePath: string,
  io: FirstRunReadinessProgressIo
): FirstRunReadinessProgress {
  try {
    if (!io.exists(filePath)) {
      return createEmptyFirstRunReadinessProgress();
    }

    const content = io.readFile(filePath);
    if (Buffer.byteLength(content, "utf8") > MAX_PROGRESS_FILE_BYTES) {
      return createEmptyFirstRunReadinessProgress();
    }
    return normalizeFirstRunReadinessProgress(JSON.parse(content) as unknown);
  } catch {
    return createEmptyFirstRunReadinessProgress();
  }
}

function normalizeProviderProof(value: unknown): FirstRunBackgroundAgentProof | undefined {
  const record = readRecord(value);
  const testedAt = normalizeTimestamp(record?.testedAt);
  if (
    !record
    || !isAssistantAgentProviderId(record.providerId)
    || !isProviderFingerprint(record.fingerprint)
    || !isFirstRunProviderReadiness(record.readiness)
    || !testedAt
  ) {
    return undefined;
  }

  return {
    providerId: record.providerId,
    fingerprint: record.fingerprint,
    readiness: record.readiness,
    testedAt
  };
}

function normalizeFinderProof(value: unknown): FirstRunFinderProof | undefined {
  const record = readRecord(value);
  const reason = sanitizeReadinessText(record?.reason);
  const nextAction = sanitizeReadinessText(record?.nextAction);
  const testedAt = normalizeTimestamp(record?.testedAt);
  if (
    !record
    || !isFirstRunFinderEvidenceState(record.state)
    || !reason
    || !nextAction
    || !testedAt
  ) {
    return undefined;
  }

  return {
    state: record.state,
    reason,
    nextAction,
    testedAt
  };
}

function sanitizeReadinessText(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const compact = value
    .slice(0, MAX_READINESS_TEXT_INPUT_LENGTH)
    .replace(/[\u0000-\u001f\u007f]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (!compact) {
    return undefined;
  }

  const redacted = compact
    .replace(
      /\bBearer\s+(?:"[^"]*"|'[^']*'|[^,;)]*)/giu,
      "Bearer [redacted]"
    )
    .replace(
      /\b((?:api[_-]?key|authorization|cookie|token|secret|password)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^,;)]*)/giu,
      "$1[redacted]"
    )
    .replace(/\bsk-[A-Za-z0-9._~-]{8,}\b/gu, "[redacted]")
    .replace(
      /\b((?:binary|cwd|directory|executable|file|manifest|path|workspace)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|(?:~\/|\/(?!\/)|[A-Za-z]:\\|\\\\)[^,;)]*)/giu,
      "$1[local path]"
    )
    .replace(/file:\/\/[^,;)]*/giu, "[local path]")
    .replace(/https?:\/\/[^\s,;)'"]+/giu, "[page]")
    .replace(/(["'])(?:~\/|\/(?!\/)|[A-Za-z]:\\|\\\\)[^"']+\1/gu, "$1[local path]$1")
    .replace(
      /(^|[\s(`'"])(?:~\/|\/(?!\/)|[A-Za-z]:\\|\\\\)[^,;)]*/gu,
      "$1[local path]"
    )
    .trim();

  return redacted ? redacted.slice(0, MAX_READINESS_TEXT_LENGTH) : undefined;
}

function normalizeTimestamp(value: unknown): string | undefined {
  const candidate = value instanceof Date && Number.isFinite(value.getTime())
    ? value.toISOString()
    : value;
  if (typeof candidate !== "string" || !TIMESTAMP_PATTERN.test(candidate)) {
    return undefined;
  }
  const timestampMs = Date.parse(candidate);
  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }
  const canonical = new Date(timestampMs).toISOString();
  return canonical === candidate ? canonical : undefined;
}

function readValidClock(now: () => Date): Date {
  let value: Date;
  try {
    value = now();
  } catch {
    throw new Error("First-run readiness progress clock is invalid.");
  }
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new Error("First-run readiness progress clock is invalid.");
  }
  return value;
}

function isFreshProof(testedAt: string, nowMs: number, ttlMs: number): boolean {
  const testedAtMs = Date.parse(testedAt);
  if (
    !Number.isFinite(nowMs)
    || !Number.isFinite(testedAtMs)
    || !Number.isSafeInteger(ttlMs)
    || ttlMs <= 0
  ) {
    return false;
  }

  const ageMs = nowMs - testedAtMs;
  return ageMs >= 0 && ageMs <= ttlMs;
}

function requireValidTtl(ttlMs: number, label: string): void {
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new Error(`${label} TTL must be a positive safe integer.`);
  }
}

function isFirstRunReadinessStepId(value: unknown): value is FirstRunReadinessStepId {
  return typeof value === "string"
    && (FIRST_RUN_READINESS_STEP_ORDER as readonly string[]).includes(value);
}

function isFirstRunProviderReadiness(value: unknown): value is FirstRunProviderReadiness {
  return value === "chat-ready"
    || value === "version-ok"
    || value === "binary-found"
    || value === "binary-configured"
    || value === "auth-or-permission-blocked"
    || value === "unconfigured"
    || value === "unavailable"
    || value === "unknown";
}

function isFirstRunFinderEvidenceState(value: unknown): value is FirstRunFinderEvidenceState {
  return value === "proven-by-test" || value === "blocked" || value === "unknown";
}

function isAssistantAgentProviderId(value: unknown): value is AssistantAgentProviderId {
  return value === "codex" || value === "claude-code" || value === "hermes";
}

function isProviderFingerprint(value: unknown): value is string {
  return typeof value === "string" && PROVIDER_FINGERPRINT_PATTERN.test(value);
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function cloneProgress(progress: FirstRunReadinessProgress): FirstRunReadinessProgress {
  return {
    schemaVersion: FIRST_RUN_READINESS_PROGRESS_SCHEMA_VERSION,
    resumeStepId: progress.resumeStepId,
    ...(progress.providerProof ? { providerProof: cloneProviderProof(progress.providerProof) } : {}),
    ...(progress.finderProof ? { finderProof: cloneFinderProof(progress.finderProof) } : {}),
    finderTestRequested: progress.finderTestRequested
  };
}

function cloneProviderProof(proof: FirstRunBackgroundAgentProof): FirstRunBackgroundAgentProof {
  return { ...proof };
}

function cloneFinderProof(proof: FirstRunFinderProof): FirstRunFinderProof {
  return { ...proof };
}

function createDefaultProgressIo(): FirstRunReadinessProgressIo {
  return {
    exists: (filePath) => existsSync(filePath),
    mkdir: (dirPath) => {
      mkdirSync(dirPath, { recursive: true, mode: 0o700 });
    },
    readFile: (filePath) => readFileSync(filePath, "utf8"),
    writeFile: (filePath, content) => {
      writeFileSync(filePath, content, { encoding: "utf8", mode: 0o600 });
    },
    rename: (fromPath, toPath) => renameSync(fromPath, toPath),
    rm: (filePath) => rmSync(filePath, { force: true })
  };
}
