import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createSmokeArtifactEvidence } from "./smoke-artifact-metadata.mjs";

export const PRODUCT_PATH = "dist/skfiy dashboard --no-open -> /api/provider-settings real provider readiness";
export const DEFAULT_TIMEOUT_MS = 20_000;
export const REQUIRED_PROVIDER_IDS = ["codex", "claude-code", "hermes"];
const TYPED_BLOCKER_READINESS = new Set([
  "auth-or-permission-blocked",
  "unconfigured",
  "unavailable",
  "version-check-failed"
]);

export function createDefaultProviderReadinessSmokeOptions(rootDir) {
  return {
    cliPath: path.join(rootDir, "dist", "skfiy"),
    timeoutMs: DEFAULT_TIMEOUT_MS,
    outputPath: undefined,
    requireCollected: false,
    help: false
  };
}

export function parseProviderReadinessSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--cli":
        options.cliPath = path.resolve(readRequiredValue(argv, index, arg));
        index += 1;
        break;
      case "--timeout-ms":
        options.timeoutMs = readPositiveInteger(readRequiredValue(argv, index, arg), arg);
        index += 1;
        break;
      case "--output":
        options.outputPath = path.resolve(readRequiredValue(argv, index, arg));
        index += 1;
        break;
      case "--require-collected":
        options.requireCollected = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown provider readiness smoke option: ${arg}`);
    }
  }

  return options;
}

export function createProviderReadinessHelpText(defaults) {
  return [
    "Usage: npm run smoke:provider-readiness -- [options]",
    "",
    "Options:",
    `  --cli <path>          Built skfiy CLI path (default: ${defaults.cliPath})`,
    `  --timeout-ms <ms>     Timeout for dashboard launch and API calls (default: ${defaults.timeoutMs})`,
    "  --output <path>       Write provider readiness smoke artifact JSON",
    "  --require-collected   Exit 2 unless provider readiness was collected",
    "  -h, --help            Show this help",
    ""
  ].join("\n");
}

export function classifyProviderReadinessEvidence(evidence) {
  if (
    !evidence
    || evidence.productPath !== PRODUCT_PATH
    || !isProviderReadinessDashboardCommand(evidence.command)
    || evidence.cliOutput?.command !== "dashboard"
    || evidence.cliOutput?.result !== "running"
    || evidence.cliOutput?.shouldOpen !== false
    || evidence.cliOutput?.tokenPrinted !== false
    || typeof evidence.cliOutput?.url !== "string"
    || evidence.providerSettingsResponse?.status !== 200
    || evidence.providerReadiness?.result !== "collected"
  ) {
    return "failed";
  }

  const providerIds = new Set(
    Array.isArray(evidence.providerReadiness?.providers)
      ? evidence.providerReadiness.providers.map((provider) => provider?.id)
      : []
  );

  return REQUIRED_PROVIDER_IDS.every((id) => providerIds.has(id))
    ? "collected"
    : "failed";
}

export function createProviderReadinessSummary(body) {
  const providers = Array.isArray(body?.providers?.assistant?.providers)
    ? body.providers.assistant.providers
    : [];
  const normalizedProviders = providers
    .map(normalizeProviderReadiness)
    .filter(Boolean);
  const missingProviderIds = REQUIRED_PROVIDER_IDS.filter(
    (id) => !normalizedProviders.some((provider) => provider.id === id)
  );
  const typedBlockers = normalizedProviders.filter((provider) => provider.typedBlocker);

  return {
    result: missingProviderIds.length === 0 ? "collected" : "missing-provider",
    providerCount: normalizedProviders.length,
    requiredProviderIds: REQUIRED_PROVIDER_IDS,
    missingProviderIds,
    chatReadyCount: normalizedProviders.filter((provider) => provider.chatReady).length,
    typedBlockerCount: typedBlockers.length,
    typedBlockers: typedBlockers.map((provider) => ({
      id: provider.id,
      readiness: provider.readiness,
      typedBlocker: provider.typedBlocker,
      lastError: provider.lastError
    })),
    providers: normalizedProviders
  };
}

export function createProviderSettingsResponseEvidence(response) {
  return compactRecord({
    status: response?.status,
    headers: response?.headers,
    jsonParseError: response?.jsonParseError,
    body: sanitizeProviderSettingsBody(response?.body)
  });
}

export async function writeProviderReadinessSmokeEvidence(
  outputPath,
  evidence,
  io = { mkdir, writeFile }
) {
  const artifact = await createSmokeArtifactEvidence(evidence, {
    target: "provider-readiness"
  });
  await io.mkdir(path.dirname(outputPath), { recursive: true });
  await io.writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
}

function normalizeProviderReadiness(provider) {
  const id = readString(provider?.id);
  const readiness = readString(provider?.readiness) ?? "unknown";

  if (!id) {
    return undefined;
  }

  const version = readString(provider?.version);
  const resolvedBinaryPath = readString(provider?.resolvedBinaryPath);
  const binaryPath = readString(provider?.binaryPath);
  const typedBlocker = TYPED_BLOCKER_READINESS.has(readiness)
    ? readiness
    : undefined;

  return compactRecord({
    id,
    label: readString(provider?.label) ?? id,
    configured: provider?.configured === true,
    binaryPath,
    resolvedBinaryPath,
    binaryVerified: Boolean(binaryPath || resolvedBinaryPath),
    version,
    versionVerified: Boolean(version) && readiness !== "version-check-failed",
    readiness,
    readinessDetail: readString(provider?.readinessDetail),
    lastError: sanitizeProviderLastError(provider?.lastError),
    chatReady: readiness === "chat-ready",
    typedBlocker
  });
}

function sanitizeProviderSettingsBody(body) {
  if (!body || typeof body !== "object") {
    return undefined;
  }

  const assistant = body.providers?.assistant;
  const planner = body.providers?.planner;
  return compactRecord({
    schemaVersion: body.schemaVersion,
    command: readString(body.command),
    generatedAt: readString(body.generatedAt),
    source: readString(body.source),
    plannedMutation: body.plannedMutation === true,
    executesSystemMutation: body.executesSystemMutation === true,
    result: readString(body.result),
    providers: compactRecord({
      assistant: assistant && typeof assistant === "object"
        ? compactRecord({
          provider: readString(assistant.provider),
          mode: readString(assistant.mode),
          label: readString(assistant.label),
          health: readString(assistant.health),
          configured: assistant.configured === true,
          readiness: readString(assistant.readiness),
          selectedProvider: readString(assistant.selectedProvider),
          timeoutMs: Number.isFinite(assistant.timeoutMs) ? assistant.timeoutMs : undefined,
          providers: Array.isArray(assistant.providers)
            ? assistant.providers.map(sanitizeAssistantProviderForEvidence).filter(Boolean)
            : undefined,
          detail: readString(assistant.detail),
          lastError: sanitizeProviderLastError(assistant.lastError)
        })
        : undefined,
      planner: planner && typeof planner === "object"
        ? compactRecord({
          provider: readString(planner.provider),
          mode: readString(planner.mode),
          label: readString(planner.label),
          health: readString(planner.health),
          externalProviderLabel: readString(planner.externalProviderLabel),
          endpointConfigured: planner.endpointConfigured === true,
          externalApiKeyConfigured: planner.externalApiKeyConfigured === true
        })
        : undefined
    })
  });
}

function sanitizeAssistantProviderForEvidence(provider) {
  if (!provider || typeof provider !== "object") {
    return undefined;
  }

  return compactRecord({
    id: readString(provider.id),
    label: readString(provider.label),
    selected: provider.selected === true,
    configured: provider.configured === true,
    readiness: readString(provider.readiness),
    binarySource: readString(provider.binarySource),
    binaryPath: readString(provider.binaryPath),
    resolvedBinaryPath: readString(provider.resolvedBinaryPath),
    version: readString(provider.version),
    readinessDetail: readString(provider.readinessDetail),
    lastError: sanitizeProviderLastError(provider.lastError)
  });
}

function sanitizeProviderLastError(value) {
  const text = readString(value);
  if (!text) {
    return undefined;
  }

  const markerIndexes = [
    "You are skfiy",
    "Reply exactly with skfiy-ready"
  ].map((marker) => text.indexOf(marker)).filter((index) => index >= 0);
  if (markerIndexes.length > 0) {
    const promptIndex = Math.min(...markerIndexes);
    const prefix = text.slice(0, promptIndex).trimEnd();
    return `${prefix} [dry-run prompt omitted]`.trim();
  }

  return text.length > 500
    ? `${text.slice(0, 497)}...`
    : text;
}

function isProviderReadinessDashboardCommand(command) {
  return (
    Array.isArray(command)
    && command.length >= 5
    && command[1] === "dashboard"
    && command.includes("--no-open")
    && command.includes("--port")
    && command.includes("0")
    && command.includes("--json")
  );
}

function readRequiredValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

function readPositiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }
  return parsed;
}

function readString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function compactRecord(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  );
}
