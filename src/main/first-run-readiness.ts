import {
  createFirstRunReadinessSnapshot,
  type FirstRunDesktopSessionState,
  type FirstRunPermissionState,
  type FirstRunProviderReadiness,
  type FirstRunReadinessSnapshot,
  type FirstRunReadinessStepId
} from "../shared/first-run-readiness.js";
import type { AssistantAgentProviderId } from "./assistant-agent.js";
import {
  type FirstRunReadinessProgressStore
} from "./first-run-readiness-progress.js";
import {
  createUnknownFinderAutomationReadiness,
  type FinderAutomationReadiness
} from "./main-finder-automation-readiness.js";
import type { BrowserReadinessEvidence } from "./chrome/main-browser-readiness.js";

export interface FirstRunReadinessControllerDependencies {
  readProviderReadiness: () => Promise<FirstRunProviderReadiness>;
  testBackgroundAgentReadiness: () => Promise<FirstRunProviderReadiness>;
  readPermissions: () => Promise<{
    screenRecording: { state: FirstRunPermissionState };
    accessibility: { state: FirstRunPermissionState };
  }>;
  readDesktopSession: () => Promise<{
    state: FirstRunDesktopSessionState;
    reason?: string;
  }>;
  readBrowserReadiness: () => Promise<BrowserReadinessEvidence>;
  testFinderAutomation: () => Promise<FinderAutomationReadiness>;
  progressStore?: FirstRunReadinessProgressStore;
  readProviderEvidenceIdentity?: () => {
    providerId: AssistantAgentProviderId;
    fingerprint: string;
  };
}

export interface FirstRunReadinessController {
  read: () => Promise<FirstRunReadinessSnapshot>;
  testBackgroundAgent: () => Promise<FirstRunReadinessSnapshot>;
  testFinderAutomation: () => Promise<FirstRunReadinessSnapshot>;
  resetBackgroundAgentTest: () => void;
}

export function createFirstRunReadinessController(
  dependencies: FirstRunReadinessControllerDependencies
): FirstRunReadinessController {
  const persistedProgress = dependencies.progressStore?.read();
  let finderAutomation = createUnknownFinderAutomationReadiness();
  let previousResumeStepId: FirstRunReadinessStepId | undefined =
    persistedProgress?.resumeStepId ?? undefined;
  let testedProviderReadiness: {
    identityKey: string;
    readiness: FirstRunProviderReadiness;
  } | undefined;
  let providerProofPersisted = false;
  let providerTestGeneration = 0;
  let finderRevalidationAttempted = false;

  const readProviderIdentity = () => dependencies.readProviderEvidenceIdentity?.();
  const readProviderIdentityKey = () => {
    const identity = readProviderIdentity();
    return identity ? `${identity.providerId}\0${identity.fingerprint}` : "legacy";
  };

  const readPersistedProviderReadiness = (): FirstRunProviderReadiness | undefined => {
    const identity = readProviderIdentity();
    if (!identity || !dependencies.progressStore) {
      return undefined;
    }
    const evidence = dependencies.progressStore.readUsableEvidence(identity);
    return evidence.providerProof ? evidence.providerReadiness : undefined;
  };

  const readTestedProviderReadiness = (): FirstRunProviderReadiness | undefined => {
    if (dependencies.progressStore && readProviderIdentity()) {
      const persistedReadiness = readPersistedProviderReadiness();
      if (persistedReadiness) {
        return persistedReadiness;
      }
      if (providerProofPersisted) {
        return undefined;
      }
    }
    const identityKey = readProviderIdentityKey();
    if (testedProviderReadiness?.identityKey === identityKey) {
      return testedProviderReadiness.readiness;
    }
    return undefined;
  };

  const recordFinderProof = (readiness: FinderAutomationReadiness): void => {
    try {
      dependencies.progressStore?.recordFinderProof({
        state: readiness.state,
        reason: readiness.reason,
        nextAction: readiness.nextAction,
        ...(readiness.testedAt ? { testedAt: readiness.testedAt } : {})
      });
    } catch {
      // Readiness remains usable in this process when optional persistence fails.
    }
  };

  const refreshTestedFinderAutomation = async (): Promise<void> => {
    if (finderRevalidationAttempted) {
      return;
    }
    const finderTestRequested = finderAutomation.evidenceSource === "finder-selection-test"
      || dependencies.progressStore?.read().finderTestRequested === true;
    if (!finderTestRequested) {
      return;
    }

    finderRevalidationAttempted = true;
    try {
      const refreshed = await dependencies.testFinderAutomation();
      finderAutomation = refreshed;
      recordFinderProof(refreshed);
    } catch {
      // Finder is optional; failed automatic revalidation stays unknown and retryable.
    }
  };

  const createSnapshot = async (
    providerReadiness: FirstRunProviderReadiness
  ): Promise<FirstRunReadinessSnapshot> => {
    const [permissions, desktopSession, browser] = await Promise.all([
      dependencies.readPermissions(),
      dependencies.readDesktopSession(),
      dependencies.readBrowserReadiness()
    ]);
    const snapshot = createFirstRunReadinessSnapshot({
      providerReadiness,
      permissions: {
        screenRecording: permissions.screenRecording.state,
        accessibility: permissions.accessibility.state
      },
      desktopSession,
      finderAutomation: {
        state: finderAutomation.state,
        reason: finderAutomation.reason,
        nextAction: finderAutomation.nextAction
      },
      chrome: {
        nativeHostState: browser.nativeHostState,
        liveConnectionState: normalizeChromeLiveConnectionState(browser.liveConnectionState),
        browserContext: {
          state: browser.browserContextState,
          reason: browser.reason,
          nextAction: browser.nextAction
        }
      },
      previousResumeStepId
    });

    if (dependencies.progressStore?.read().resumeStepId !== snapshot.resumeStepId) {
      try {
        dependencies.progressStore?.setResumeStepId(snapshot.resumeStepId);
      } catch {
        // The live snapshot remains authoritative when optional persistence fails.
      }
    }
    previousResumeStepId = snapshot.resumeStepId ?? undefined;
    return snapshot;
  };

  return {
    async read() {
      await refreshTestedFinderAutomation();
      return createSnapshot(
        readTestedProviderReadiness() ?? await dependencies.readProviderReadiness()
      );
    },
    async testBackgroundAgent() {
      const generation = ++providerTestGeneration;
      const readiness = await dependencies.testBackgroundAgentReadiness();
      await refreshTestedFinderAutomation();

      if (generation !== providerTestGeneration) {
        return createSnapshot(
          readTestedProviderReadiness() ?? await dependencies.readProviderReadiness()
        );
      }

      const identity = readProviderIdentity();
      testedProviderReadiness = {
        identityKey: readProviderIdentityKey(),
        readiness
      };
      if (identity && dependencies.progressStore) {
        try {
          dependencies.progressStore.recordProviderProof({
            ...identity,
            readiness
          });
          providerProofPersisted = true;
        } catch {
          providerProofPersisted = false;
        }
      }
      return createSnapshot(readiness);
    },
    async testFinderAutomation() {
      const tested = await dependencies.testFinderAutomation();
      finderAutomation = tested;
      recordFinderProof(tested);
      return createSnapshot(
        readTestedProviderReadiness() ?? await dependencies.readProviderReadiness()
      );
    },
    resetBackgroundAgentTest() {
      providerTestGeneration += 1;
      testedProviderReadiness = undefined;
      providerProofPersisted = false;
      try {
        dependencies.progressStore?.clearProviderProof();
      } catch {
        // A changed provider fingerprint still invalidates the old proof if disk cleanup fails.
      }
    }
  };
}

function normalizeChromeLiveConnectionState(
  state: BrowserReadinessEvidence["liveConnectionState"]
): "connected" | "stale" | "disconnected" | "invalid" | "unknown" {
  return state === "connected" || state === "stale" || state === "invalid"
    ? state
    : state === "unknown"
      ? "unknown"
      : "disconnected";
}
