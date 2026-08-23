import {
  createFirstRunReadinessSnapshot,
  type FirstRunBrowserContextState,
  type FirstRunChromeLiveConnectionState,
  type FirstRunChromeNativeHostState,
  type FirstRunDesktopSessionState,
  type FirstRunFinderEvidenceState,
  type FirstRunPermissionState,
  type FirstRunProviderReadiness,
  type FirstRunReadinessSnapshot
} from "../shared/first-run-readiness.js";
import type { AssistantAgentSettings } from "./assistant-agent.js";
import { createAssistantAgentSettingsFingerprint } from "./assistant-agent-settings.js";
import {
  readUsableFirstRunReadinessEvidence,
  type FirstRunReadinessProgress
} from "./first-run-readiness-progress.js";
import { readRecord } from "./record-utils.js";

export function createFirstRunReadinessFromStatus(
  status: Record<string, unknown>
): FirstRunReadinessSnapshot {
  const providers = readRecord(status.providers);
  const backgroundAgent = readRecord(status.backgroundAgent)
    ?? readRecord(providers?.assistant);
  const permissions = readRecord(status.permissions);
  const desktopSession = readRecord(status.desktopSession);
  const finder = readRecord(status.finder);
  const finderAutomation = readRecord(finder?.automation);
  const latestFinderSmoke = readRecord(finder?.latestSmoke);
  const nativeHost = readRecord(status.nativeHost);
  const extension = readRecord(status.extension);
  const browserContext = readRecord(extension?.browserContext)
    ?? readRecord(extension?.pageControl);
  const firstRunProgress = readRecord(status.firstRunProgress);
  const previousResumeStepId = readFirstRunReadinessStepId(firstRunProgress?.resumeStepId);

  return createFirstRunReadinessSnapshot({
    providerReadiness: readProviderReadiness(backgroundAgent?.readiness),
    permissions: {
      screenRecording: readPermissionState(permissions?.screenRecording),
      accessibility: readPermissionState(permissions?.accessibility)
    },
    desktopSession: {
      state: readDesktopSessionState(desktopSession?.state),
      ...(readString(desktopSession?.reason) ? { reason: readString(desktopSession?.reason) } : {})
    },
    finderAutomation: {
      state: readFinderEvidenceState(finderAutomation?.state, latestFinderSmoke),
      ...(readString(finderAutomation?.reason) ? { reason: readString(finderAutomation?.reason) } : {}),
      ...(readString(finderAutomation?.nextAction)
        ? { nextAction: readString(finderAutomation?.nextAction) }
        : {})
    },
    chrome: {
      nativeHostState: readChromeNativeHostState(nativeHost?.state),
      liveConnectionState: readChromeLiveConnectionState(extension),
      browserContext: {
        state: readBrowserContextState(browserContext?.state),
        ...(readString(browserContext?.reason) ? { reason: readString(browserContext?.reason) } : {}),
        ...(readString(browserContext?.nextAction)
          ? { nextAction: readString(browserContext?.nextAction) }
          : {})
      }
    },
    ...(previousResumeStepId ? { previousResumeStepId } : {})
  });
}

export function createFirstRunPersistedStatusEvidence({
  settings,
  progress,
  now = new Date()
}: {
  settings: AssistantAgentSettings;
  progress: FirstRunReadinessProgress;
  now?: Date;
}): {
  backgroundAgent: Record<string, unknown>;
  finder: { automation: Record<string, unknown> };
  firstRunProgress: { resumeStepId: string | null };
} {
  const provider = readSelectedProvider(settings);
  const evidence = readUsableFirstRunReadinessEvidence(progress, {
    providerId: settings.mode,
    fingerprint: createAssistantAgentSettingsFingerprint(settings),
    now
  });
  const providerReadiness = evidence.providerProof
    ? evidence.providerReadiness
    : provider.configured
      ? "binary-configured"
      : "unconfigured";
  const finderAutomation = evidence.finderProof
    ? {
        state: evidence.finderAutomation.state,
        reason: evidence.finderAutomation.reason,
        nextAction: evidence.finderAutomation.nextAction,
        evidenceSource: "finder-selection-test",
        testedAt: evidence.finderProof.testedAt
      }
    : evidence.finderTestRequested
      ? {
          state: "unknown",
          reason: "The previous Finder Automation test proof is stale and must be refreshed.",
          nextAction: "Run the read-only Finder Automation readiness test again.",
          evidenceSource: "stale-finder-selection-test"
        }
      : {
          state: "unknown",
          reason: "Finder Automation readiness has not been proven by a test.",
          nextAction: "Run the read-only Finder Automation readiness test.",
          evidenceSource: "not-tested"
        };

  return {
    backgroundAgent: {
      id: settings.mode,
      label: provider.label,
      configured: provider.configured,
      readiness: providerReadiness,
      evidenceSource: evidence.providerProof ? "pet-safe-test" : "configuration",
      reason: createPersistedProviderReadinessReason(provider.label, providerReadiness),
      ...(evidence.providerProof ? { testedAt: evidence.providerProof.testedAt } : {})
    },
    finder: { automation: finderAutomation },
    firstRunProgress: { resumeStepId: evidence.resumeStepId }
  };
}

function readProviderReadiness(value: unknown): FirstRunProviderReadiness {
  return value === "chat-ready"
    || value === "version-ok"
    || value === "binary-found"
    || value === "binary-configured"
    || value === "auth-or-permission-blocked"
    || value === "unconfigured"
    || value === "unavailable"
    ? value
    : "unknown";
}

function readFirstRunReadinessStepId(value: unknown) {
  return value === "background-agent"
    || value === "screen-recording"
    || value === "accessibility"
    || value === "finder-automation"
    || value === "browser-context"
    ? value
    : undefined;
}

function readSelectedProvider(settings: AssistantAgentSettings): {
  label: "Codex" | "Claude Code" | "Hermes";
  configured: boolean;
} {
  if (settings.mode === "codex") {
    return { label: "Codex", configured: settings.codexBinary.trim().length > 0 };
  }
  if (settings.mode === "claude-code") {
    return { label: "Claude Code", configured: settings.claudeCodeBinary.trim().length > 0 };
  }
  return { label: "Hermes", configured: settings.hermesBinary.trim().length > 0 };
}

function createPersistedProviderReadinessReason(
  label: string,
  readiness: FirstRunProviderReadiness
): string {
  if (readiness === "chat-ready") {
    return `${label} passed the bounded Background Agent safe test.`;
  }
  if (readiness === "auth-or-permission-blocked") {
    return `${label} safe test is blocked by authentication or provider permissions.`;
  }
  if (readiness === "unavailable") {
    return `${label} is unavailable.`;
  }
  if (readiness === "unconfigured") {
    return `${label} is not configured.`;
  }
  if (readiness === "unknown") {
    return `${label} safe-test readiness is unknown.`;
  }
  return `${label} binary is configured; a safe chat test has not been proven.`;
}

function readPermissionState(value: unknown): FirstRunPermissionState {
  const state = readStateValue(value);
  return state === "granted"
    || state === "denied"
    || state === "not-determined"
    || state === "unknown"
    ? state
    : "unknown";
}

function readDesktopSessionState(value: unknown): FirstRunDesktopSessionState {
  return value === "controllable" || value === "blocked" ? value : "unknown";
}

function readFinderEvidenceState(
  value: unknown,
  latestSmoke: Record<string, unknown> | undefined
): FirstRunFinderEvidenceState {
  if (value === "proven-by-test") {
    return "proven-by-test";
  }
  if (
    value === "proven-by-smoke"
    && latestSmoke?.stale === false
    && latestSmoke.automationEvidence === "proven"
  ) {
    return "proven-by-test";
  }
  if (value === "blocked" || value === "blocked-by-permission") {
    return "blocked";
  }
  return "unknown";
}

function readChromeNativeHostState(value: unknown): FirstRunChromeNativeHostState {
  return value === "installed"
    || value === "missing"
    || value === "mismatched"
    || value === "cli-missing"
    || value === "invalid"
    ? value
    : "unknown";
}

function readChromeLiveConnectionState(
  extension: Record<string, unknown> | undefined
): FirstRunChromeLiveConnectionState {
  const liveConnection = readString(extension?.liveConnection)
    ?? readString(readRecord(extension?.connection)?.state);
  if (liveConnection === "connected" || liveConnection === "stale" || liveConnection === "invalid") {
    return liveConnection;
  }
  if (liveConnection === "disconnected") {
    return "disconnected";
  }

  const extensionState = readString(extension?.state);
  if (extensionState === "connected") {
    return "connected";
  }
  if (extensionState && extensionState !== "unknown") {
    return "disconnected";
  }
  return "unknown";
}

function readBrowserContextState(value: unknown): FirstRunBrowserContextState {
  return value === "ready"
    || value === "partial"
    || value === "blocked"
    || value === "blocked_by_chrome_host_permission"
    || value === "blocked_by_host_policy"
    || value === "active_tab_unavailable"
    || value === "content_script_not_loaded"
    || value === "not_loaded"
    || value === "sensitive-paused"
    || value === "not-probed"
    || value === "missing"
    || value === "stale"
    || value === "unavailable"
    ? value
    : "unknown";
}

function readStateValue(value: unknown): string | undefined {
  return readString(readRecord(value)?.state) ?? readString(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
