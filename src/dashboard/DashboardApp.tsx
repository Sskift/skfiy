import {
  Activity,
  ArrowDown,
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  Chrome,
  Eye,
  EyeOff,
  FileSearch,
  Folder,
  Gauge,
  History,
  Home,
  MonitorCog,
  MousePointer2,
  MousePointerClick,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  Type as TypeIcon,
  TriangleAlert
} from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, Chip, ProgressBar, Skeleton } from "@heroui/react";
import {
  fetchChromeHostPolicy,
  fetchDashboardEvidenceSummary,
  fetchDashboardOperatorEvidence,
  fetchDashboardSnapshot,
  fetchProviderSettings,
  postAutomationMonitorAction,
  postChromeControlAction,
  postChromeHostPolicyAction,
  postPersonalMemoryAction,
  postPersonalSkillAction,
  postPlannerProviderSettings,
  subscribeDashboardSnapshotEvents,
  type DashboardSnapshotEventHandlers,
  type DashboardSnapshotEventSubscription
} from "./api";
import { buildChromeControlActionRequest } from "./chrome-control-actions";
import type {
  DashboardAutomationMonitorActionRequest,
  DashboardAutomationMonitorActionResponse,
  DashboardChromeControlActionRequest,
  DashboardChromeHostPolicyAction,
  DashboardChromeHostPolicyActionRequest,
  DashboardChromeHostPolicyResponse,
  DashboardEvidenceSummary,
  DashboardDurablePersonalMemoryEntry,
  DashboardOperatorEvidencePayload,
  DashboardPersonalMemoryActionRequest,
  DashboardPersonalMemoryActionResponse,
  DashboardPersonalMemorySummary,
  DashboardPendingPersonalMemoryWrite,
  DashboardPersonalSkillActionRequest,
  DashboardPersonalSkillActionResponse,
  DashboardPersonalSkillCard,
  DashboardPersonalMemoryUsageBucket,
  DashboardPlannerProviderMode,
  DashboardPlannerProviderSettingsUpdate,
  DashboardAssistantProviderStatus,
  DashboardProviderSettingsAssistant,
  DashboardProviderSettingsPlanner,
  DashboardProviderSettingsResponse,
  DashboardProviderSummary,
  DashboardSnapshot
} from "./contracts";
import {
  readActivityFeedSummary,
  readAgentSupervisionSummary,
  readAlertGroupSummary,
  readAlertMessages,
  readAppReadinessLanes,
  readAutomationSummary,
  readAppsSitesSummary,
  readApprovalQueueSummary,
  readBrowserContextSummary,
  readCapabilitySummaries,
  readChatReadinessSummary,
  readChromeControlCommandHints,
  readChromeControlState,
  readChromeSetupGuideSummary,
  readComputerUseReadiness,
  readDogfoodSummary,
  readDashboardPanelSummary,
  readHomeSummary,
  readKnowledgeGraph,
  readLatestTaskSignal,
  readLongHorizonSummary,
  readNextAction,
  readOperatorEvidenceSummary,
  readOperatorReadinessChecks,
  readPersonalMutationReceipt,
  readProviderSummaries,
  readPromptStackSummary,
  readReadinessSummary,
  readRecentActivity,
  readRouteOutcome,
  readRuntimeEvidenceSummary,
  readRuntimeHealthSummary,
  readRuntimeSnapshotDetails,
  readSmokeArtifactInventory,
  readSmokeArtifactDetails,
  readSnapshotState,
  readUnsupportedSmokeEvidence,
  readUserAttentionSummary,
  type DashboardAgentSupervisionSummary,
  type DashboardActivityFeedSummary,
  type DashboardAlertGroupSummary,
  type DashboardAppReadinessLane,
  type DashboardAppsSitesSummary,
  type DashboardApprovalQueueSummary,
  type DashboardAutomationSummary,
  type DashboardBrowserContextSummary,
  type DashboardCapabilitySummary,
  type DashboardChatReadinessSummary,
  type DashboardChromeControlState,
  type DashboardChromeSetupGuideSummary,
  type DashboardComputerUseReadiness,
  type DashboardPanelCatalogSummary,
  type DashboardDogfoodSummary,
  type DashboardHomeSummary,
  type DashboardLatestTaskSignal,
  type DashboardLongHorizonSummary,
  type DashboardMutationReceipt,
  type DashboardNextAction,
  type DashboardOperatorEvidenceSummary,
  type DashboardOperatorReadinessChecks,
  type DashboardPromptStackSummary,
  type DashboardReadinessSummary,
  type DashboardRecentActivity,
  type DashboardRouteOutcome,
  type DashboardRuntimeEvidenceSummary,
  type DashboardRuntimeHealthSummary,
  type DashboardRuntimeSnapshotDetail,
  type DashboardSmokeArtifactInventory,
  type DashboardSmokeArtifactDetail,
  type DashboardStatusItem,
  type DashboardUserAttentionSummary,
  type Tone
} from "./model";
import { KnowledgeGraph } from "./KnowledgeGraph";

export interface DashboardAppProps {
  loadEvidenceSummary?: () => Promise<DashboardEvidenceSummary>;
  loadOperatorEvidence?: () => Promise<DashboardOperatorEvidencePayload>;
  loadChromeHostPolicy?: () => Promise<DashboardChromeHostPolicyResponse>;
  loadSnapshot?: () => Promise<DashboardSnapshot>;
  loadProviderSettings?: () => Promise<DashboardProviderSettingsResponse>;
  runChromeControlAction?: (
    request: DashboardChromeControlActionRequest
  ) => Promise<Record<string, unknown>>;
  runAutomationMonitorAction?: (
    request: DashboardAutomationMonitorActionRequest
  ) => Promise<DashboardAutomationMonitorActionResponse>;
  runPersonalMemoryAction?: (
    request: DashboardPersonalMemoryActionRequest
  ) => Promise<DashboardPersonalMemoryActionResponse>;
  runPersonalSkillAction?: (
    request: DashboardPersonalSkillActionRequest
  ) => Promise<DashboardPersonalSkillActionResponse>;
  saveChromeHostPolicyAction?: (
    request: DashboardChromeHostPolicyActionRequest
  ) => Promise<DashboardChromeHostPolicyResponse>;
  savePlannerProviderSettings?: (
    update: DashboardPlannerProviderSettingsUpdate
  ) => Promise<DashboardProviderSettingsResponse>;
  subscribeToSnapshotEvents?: (
    handlers: DashboardSnapshotEventHandlers
  ) => DashboardSnapshotEventSubscription;
}

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: Home },
  { id: "provider", label: "Agent", icon: Bot },
  { id: "agent-tools", label: "Tools", icon: MonitorCog },
  { id: "browser", label: "Browser Context", icon: Chrome },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "next-action", label: "Next action", icon: ArrowRight },
  { id: "memory", label: "Memory", icon: History },
  { id: "knowledge-graph", label: "Graph", icon: Gauge }
] as const;

const CHROME_CONTROL_ACTIONS: Array<{
  action: DashboardChromeControlActionRequest["action"];
  label: string;
  icon: typeof Eye;
}> = [
  { action: "observe", label: "Observe current tab", icon: Eye },
  { action: "screenshot", label: "Screenshot current tab", icon: Camera },
  { action: "click", label: "Click selector", icon: MousePointerClick },
  { action: "fill", label: "Fill selector", icon: TypeIcon },
  { action: "submit", label: "Submit form", icon: Send },
  { action: "scroll", label: "Scroll page", icon: ArrowDown }
];

type ChromeHostPolicyControlAction = DashboardChromeHostPolicyAction | "refresh";

const CHROME_HOST_POLICY_ACTIONS: Array<{
  action: ChromeHostPolicyControlAction;
  label: string;
  icon: typeof RefreshCw;
}> = [
  { action: "refresh", label: "Refresh policy", icon: RefreshCw },
  { action: "always-allow", label: "Always allow", icon: ShieldCheck },
  { action: "block", label: "Block", icon: TriangleAlert },
  { action: "ask", label: "Ask", icon: ShieldCheck },
  { action: "reset", label: "Reset policy", icon: RotateCcw }
];

export function DashboardApp({
  loadEvidenceSummary = fetchDashboardEvidenceSummary,
  loadOperatorEvidence = fetchDashboardOperatorEvidence,
  loadChromeHostPolicy = fetchChromeHostPolicy,
  loadSnapshot = fetchDashboardSnapshot,
  loadProviderSettings = fetchProviderSettings,
  runAutomationMonitorAction = postAutomationMonitorAction,
  runChromeControlAction = postChromeControlAction,
  runPersonalMemoryAction = postPersonalMemoryAction,
  runPersonalSkillAction = postPersonalSkillAction,
  saveChromeHostPolicyAction = postChromeHostPolicyAction,
  savePlannerProviderSettings = postPlannerProviderSettings,
  subscribeToSnapshotEvents = subscribeDashboardSnapshotEvents
}: DashboardAppProps) {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [providerSettings, setProviderSettings] = useState<DashboardProviderSettingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [providerSettingsError, setProviderSettingsError] = useState<string | null>(null);
  const [providerSettingsNotice, setProviderSettingsNotice] = useState<string | null>(null);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);
  const [automationError, setAutomationError] = useState<string | null>(null);
  const [automationNotice, setAutomationNotice] = useState<string | null>(null);
  const [isRunningAutomation, setIsRunningAutomation] = useState(false);
  const [memoryMutationReceipt, setMemoryMutationReceipt] = useState<DashboardMutationReceipt | null>(null);
  const [evidenceSummary, setEvidenceSummary] = useState<DashboardEvidenceSummary | null>(null);
  const [evidenceSummaryError, setEvidenceSummaryError] = useState<string | null>(null);
  const [operatorEvidencePayload, setOperatorEvidencePayload] = useState<DashboardOperatorEvidencePayload | null>(null);
  const [operatorEvidenceError, setOperatorEvidenceError] = useState<string | null>(null);
  const [isSavingMemory, setIsSavingMemory] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingEvidenceSummary, setIsLoadingEvidenceSummary] = useState(false);
  const [isLoadingOperatorEvidence, setIsLoadingOperatorEvidence] = useState(false);
  const [isSavingProviderSettings, setIsSavingProviderSettings] = useState(false);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    const [snapshotResult, providerSettingsResult] = await Promise.allSettled([
      loadSnapshot(),
      loadProviderSettings()
    ]);

    if (snapshotResult.status === "fulfilled") {
      setSnapshot(snapshotResult.value);
      setError(null);
    } else {
      setError(readErrorMessage(snapshotResult.reason));
    }

    if (providerSettingsResult.status === "fulfilled") {
      setProviderSettings(providerSettingsResult.value);
      setProviderSettingsError(null);
    } else {
      setProviderSettingsError(readErrorMessage(providerSettingsResult.reason));
    }

    setProviderSettingsNotice(null);
    setIsRefreshing(false);
  }, [loadProviderSettings, loadSnapshot]);

  const submitPersonalMemoryAction = useCallback(async (
    request: DashboardPersonalMemoryActionRequest
  ) => {
    setIsSavingMemory(true);
    setMemoryError(null);
    setMemoryNotice(null);
    setMemoryMutationReceipt(null);
    try {
      const response = await runPersonalMemoryAction(request);
      await refresh();
      setMemoryMutationReceipt(readPersonalMutationReceipt(response));
      setMemoryNotice(readPersonalMemoryNotice(response.result));
    } catch (submitError) {
      setMemoryError(readErrorMessage(submitError));
    } finally {
      setIsSavingMemory(false);
    }
  }, [refresh, runPersonalMemoryAction]);

  const submitPersonalSkillAction = useCallback(async (
    request: DashboardPersonalSkillActionRequest
  ) => {
    setIsSavingMemory(true);
    setMemoryError(null);
    setMemoryNotice(null);
    setMemoryMutationReceipt(null);
    try {
      const response = await runPersonalSkillAction(request);
      await refresh();
      setMemoryMutationReceipt(readPersonalMutationReceipt(response));
      setMemoryNotice(response.result === "unmuted" ? "Personal skill unmuted" : "Personal skill muted");
    } catch (submitError) {
      setMemoryError(readErrorMessage(submitError));
    } finally {
      setIsSavingMemory(false);
    }
  }, [refresh, runPersonalSkillAction]);

  const submitAutomationMonitorAction = useCallback(async (
    request: DashboardAutomationMonitorActionRequest
  ) => {
    setIsRunningAutomation(true);
    setAutomationError(null);
    setAutomationNotice(null);
    try {
      const response = await runAutomationMonitorAction(request);
      await refresh();
      setAutomationNotice(readAutomationMonitorNotice(response.result));
    } catch (submitError) {
      setAutomationError(readErrorMessage(submitError));
    } finally {
      setIsRunningAutomation(false);
    }
  }, [refresh, runAutomationMonitorAction]);

  const submitPlannerProviderSettings = useCallback(async (
    update: DashboardPlannerProviderSettingsUpdate
  ) => {
    setIsSavingProviderSettings(true);
    setProviderSettingsError(null);
    setProviderSettingsNotice(null);
    try {
      await savePlannerProviderSettings(update);
      setProviderSettings(await loadProviderSettings());
      setProviderSettingsNotice("Planner settings saved");
    } catch (submitError) {
      setProviderSettingsError(readErrorMessage(submitError));
    } finally {
      setIsSavingProviderSettings(false);
    }
  }, [loadProviderSettings, savePlannerProviderSettings]);

  const refreshEvidenceSummary = useCallback(async () => {
    setIsLoadingEvidenceSummary(true);
    setEvidenceSummaryError(null);
    try {
      setEvidenceSummary(await loadEvidenceSummary());
    } catch (summaryError) {
      setEvidenceSummaryError(readErrorMessage(summaryError));
    } finally {
      setIsLoadingEvidenceSummary(false);
    }
  }, [loadEvidenceSummary]);

  const refreshOperatorEvidence = useCallback(async () => {
    setIsLoadingOperatorEvidence(true);
    setOperatorEvidenceError(null);
    try {
      setOperatorEvidencePayload(await loadOperatorEvidence());
    } catch (evidenceError) {
      setOperatorEvidenceError(readErrorMessage(evidenceError));
    } finally {
      setIsLoadingOperatorEvidence(false);
    }
  }, [loadOperatorEvidence]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    try {
      const subscription = subscribeToSnapshotEvents({
        onSnapshot: (nextSnapshot) => {
          setSnapshot(nextSnapshot);
          setError(null);
        }
      });

      return () => {
        subscription.close();
      };
    } catch {
      return undefined;
    }
  }, [subscribeToSnapshotEvents]);

  return (
    <div className="skfiy-dashboard-shell">
      <aside className="skfiy-dashboard-sidebar" aria-label="skfiy dashboard">
        <div className="skfiy-dashboard-brand">
          <div className="skfiy-dashboard-brand-mark" aria-hidden="true">s</div>
          <div>
            <h1>skfiy</h1>
            <span>Background Agent workspace</span>
          </div>
        </div>
        <nav aria-label="skfiy dashboard navigation">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={item.id === "overview" ? "page" : undefined}
            >
              <item.icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      </aside>
      <main className="skfiy-dashboard-main">
        <header className="skfiy-dashboard-topbar" aria-label="Dashboard session status">
          <div>
            <span className="skfiy-dashboard-kicker">Local dashboard</span>
            <h2>skfiy agent workspace</h2>
          </div>
          <div className="skfiy-dashboard-topbar-actions">
            <StatusChip
              tone={snapshot ? "success" : error ? "danger" : "neutral"}
              ariaLabel={`Dashboard connection: ${snapshot ? "connected" : error ? "error" : "loading"}`}
            >
              {snapshot ? "connected" : error ? "error" : "loading"}
            </StatusChip>
            <Button
              aria-label="Refresh dashboard"
              className="skfiy-dashboard-button"
              isDisabled={isRefreshing}
              onPress={() => void refresh()}
              size="sm"
              variant="outline"
            >
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </header>
        {error ? (
          <section className="skfiy-dashboard-error" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            {error}
          </section>
        ) : null}
        {snapshot ? (
          <DashboardContent
            snapshot={snapshot}
            providerSettings={providerSettings}
            providerSettingsError={providerSettingsError}
            providerSettingsNotice={providerSettingsNotice}
            evidenceSummary={evidenceSummary}
            evidenceSummaryError={evidenceSummaryError}
            operatorEvidencePayload={operatorEvidencePayload}
            operatorEvidenceError={operatorEvidenceError}
            isProviderSettingsLoading={isRefreshing && !providerSettings}
            isProviderSettingsSaving={isSavingProviderSettings}
            isLoadingEvidenceSummary={isLoadingEvidenceSummary}
            isLoadingOperatorEvidence={isLoadingOperatorEvidence}
            isMemorySaving={isSavingMemory}
            isRunningAutomation={isRunningAutomation}
            automationError={automationError}
            automationNotice={automationNotice}
            memoryError={memoryError}
            memoryMutationReceipt={memoryMutationReceipt}
            memoryNotice={memoryNotice}
            onLoadChromeHostPolicy={loadChromeHostPolicy}
            onRefresh={refresh}
            onRunAutomationMonitorAction={submitAutomationMonitorAction}
            onRunPersonalMemoryAction={submitPersonalMemoryAction}
            onRunPersonalSkillAction={submitPersonalSkillAction}
            onRunChromeControlAction={runChromeControlAction}
            onSaveChromeHostPolicyAction={saveChromeHostPolicyAction}
            onLoadEvidenceSummary={refreshEvidenceSummary}
            onLoadOperatorEvidence={refreshOperatorEvidence}
            onSubmitPlannerProviderSettings={submitPlannerProviderSettings}
          />
        ) : (
          <DashboardLoading />
        )}
      </main>
    </div>
  );
}

function readPersonalMemoryNotice(result: DashboardPersonalMemoryActionResponse["result"]): string {
  if (result === "learning-enabled") {
    return "Post-turn learning enabled";
  }
  if (result === "learning-disabled") {
    return "Post-turn learning disabled";
  }
  if (result === "reset") {
    return "Durable memory reset";
  }
  if (result === "added") {
    return "Memory added";
  }
  if (result === "edited") {
    return "Memory edited";
  }
  if (result === "unchanged") {
    return "Memory was already present";
  }
  if (result === "approved") {
    return "Pending memory approved";
  }
  if (result === "rejected") {
    return "Pending memory rejected";
  }
  if (result === "not-found") {
    return "Memory was already absent";
  }
  return "Memory forgotten";
}

function readAutomationMonitorNotice(result: DashboardAutomationMonitorActionResponse["result"]): string {
  if (result === "checked") {
    return "Automation monitor checked";
  }
  if (result === "configured") {
    return "Automation monitor configured";
  }
  if (result === "duplicated") {
    return "Automation monitor duplicated and paused";
  }
  if (result === "stopped") {
    return "Automation monitor run stopped";
  }
  if (result === "paused") {
    return "Automation monitor paused";
  }
  if (result === "resumed") {
    return "Automation monitor resumed";
  }
  if (result === "deleted") {
    return "Automation monitor deleted";
  }
  if (result === "blocked") {
    return "Automation monitor blocked";
  }
  return "Automation monitor updated";
}

function DashboardContent({
  snapshot,
  providerSettings,
  providerSettingsError,
  providerSettingsNotice,
  evidenceSummary,
  evidenceSummaryError,
  operatorEvidencePayload,
  operatorEvidenceError,
  isProviderSettingsLoading,
  isProviderSettingsSaving,
  isLoadingEvidenceSummary,
  isLoadingOperatorEvidence,
  isMemorySaving,
  isRunningAutomation,
  automationError,
  automationNotice,
  memoryError,
  memoryMutationReceipt,
  memoryNotice,
  onLoadChromeHostPolicy,
  onRefresh,
  onRunAutomationMonitorAction,
  onRunPersonalMemoryAction,
  onRunPersonalSkillAction,
  onRunChromeControlAction,
  onSaveChromeHostPolicyAction,
  onLoadEvidenceSummary,
  onLoadOperatorEvidence,
  onSubmitPlannerProviderSettings
}: {
  snapshot: DashboardSnapshot;
  providerSettings: DashboardProviderSettingsResponse | null;
  providerSettingsError: string | null;
  providerSettingsNotice: string | null;
  evidenceSummary: DashboardEvidenceSummary | null;
  evidenceSummaryError: string | null;
  operatorEvidencePayload: DashboardOperatorEvidencePayload | null;
  operatorEvidenceError: string | null;
  isProviderSettingsLoading: boolean;
  isProviderSettingsSaving: boolean;
  isLoadingEvidenceSummary: boolean;
  isLoadingOperatorEvidence: boolean;
  isMemorySaving: boolean;
  isRunningAutomation: boolean;
  automationError: string | null;
  automationNotice: string | null;
  memoryError: string | null;
  memoryMutationReceipt: DashboardMutationReceipt | null;
  memoryNotice: string | null;
  onLoadChromeHostPolicy: () => Promise<DashboardChromeHostPolicyResponse>;
  onRefresh: () => Promise<void>;
  onRunAutomationMonitorAction: (
    request: DashboardAutomationMonitorActionRequest
  ) => Promise<void>;
  onRunPersonalMemoryAction: (
    request: DashboardPersonalMemoryActionRequest
  ) => Promise<void>;
  onRunPersonalSkillAction: (
    request: DashboardPersonalSkillActionRequest
  ) => Promise<void>;
  onRunChromeControlAction: (
    request: DashboardChromeControlActionRequest
  ) => Promise<Record<string, unknown>>;
  onSaveChromeHostPolicyAction: (
    request: DashboardChromeHostPolicyActionRequest
  ) => Promise<DashboardChromeHostPolicyResponse>;
  onLoadEvidenceSummary: () => Promise<void>;
  onLoadOperatorEvidence: () => Promise<void>;
  onSubmitPlannerProviderSettings: (
    update: DashboardPlannerProviderSettingsUpdate
  ) => Promise<void>;
}) {
  const stateItems = useMemo(() => readSnapshotState(snapshot), [snapshot]);
  const readiness = useMemo(() => readReadinessSummary(snapshot), [snapshot]);
  const readinessChecks = useMemo(() => readOperatorReadinessChecks(snapshot), [snapshot]);
  const capabilities = useMemo(() => readCapabilitySummaries(snapshot), [snapshot]);
  const panelCatalog = useMemo(() => readDashboardPanelSummary(snapshot), [snapshot]);
  const chromeControl = useMemo(() => readChromeControlState(snapshot), [snapshot]);
  const browserContext = useMemo(() => readBrowserContextSummary(snapshot), [snapshot]);
  const chatReadiness = useMemo(() => readChatReadinessSummary(snapshot), [snapshot]);
  const chromeSetupGuide = useMemo(() => readChromeSetupGuideSummary(snapshot), [snapshot]);
  const computerUse = useMemo(() => readComputerUseReadiness(snapshot), [snapshot]);
  const agentSupervision = useMemo(() => readAgentSupervisionSummary(snapshot), [snapshot]);
  const appReadiness = useMemo(() => readAppReadinessLanes(snapshot), [snapshot]);
  const automation = useMemo(() => readAutomationSummary(snapshot), [snapshot]);
  const smokeArtifactInventory = useMemo(() => readSmokeArtifactInventory(snapshot), [snapshot]);
  const smokeArtifactDetails = useMemo(() => readSmokeArtifactDetails(snapshot), [snapshot]);
  const unsupportedSmoke = useMemo(() => readUnsupportedSmokeEvidence(snapshot), [snapshot]);
  const providers = useMemo(() => readProviderSummaries(snapshot), [snapshot]);
  const promptStack = useMemo(() => readPromptStackSummary(snapshot), [snapshot]);
  const activity = useMemo(() => readRecentActivity(snapshot), [snapshot]);
  const homeSummary = useMemo(() => readHomeSummary(snapshot), [snapshot]);
  const appsSitesSummary = useMemo(() => readAppsSitesSummary(snapshot), [snapshot]);
  const activityFeed = useMemo(() => readActivityFeedSummary(snapshot), [snapshot]);
  const alertGroups = useMemo(() => readAlertGroupSummary(snapshot), [snapshot]);
  const routeOutcome = useMemo(() => readRouteOutcome(snapshot), [snapshot]);
  const approvalQueue = useMemo(() => readApprovalQueueSummary(snapshot), [snapshot]);
  const latestSignal = useMemo(() => readLatestTaskSignal(snapshot), [snapshot]);
  const runtimeEvidence = useMemo(() => readRuntimeEvidenceSummary(snapshot), [snapshot]);
  const runtimeHealth = useMemo(() => readRuntimeHealthSummary(snapshot), [snapshot]);
  const operatorEvidence = useMemo(() => readOperatorEvidenceSummary(snapshot), [snapshot]);
  const runtimeSnapshotDetails = useMemo(() => readRuntimeSnapshotDetails(snapshot), [snapshot]);
  const longHorizon = useMemo(() => readLongHorizonSummary(snapshot), [snapshot]);
  const dogfood = useMemo(() => readDogfoodSummary(snapshot), [snapshot]);
  const nextAction = useMemo(() => readNextAction(snapshot), [snapshot]);
  const userAttention = useMemo(() => readUserAttentionSummary(snapshot), [snapshot]);
  const alerts = useMemo(() => readAlertMessages(snapshot), [snapshot]);
  const knowledgeGraph = useMemo(() => readKnowledgeGraph(snapshot), [snapshot]);
  const dashboardUrl = formatDashboardUrl(snapshot.descriptor.url);

  return (
    <div className="skfiy-dashboard-content">
      <section
        id="overview"
        className="skfiy-dashboard-section skfiy-dashboard-section--operator"
        aria-labelledby="overview-title"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Overview</span>
            <h2 id="overview-title">Operator workspace</h2>
          </div>
          <StatusChip tone={readiness.tone}>
            {readiness.label}
          </StatusChip>
        </div>
        <div className="skfiy-dashboard-overview-panel">
          <div className="skfiy-dashboard-overview-copy">
            <span className="skfiy-dashboard-kicker">Operator readiness</span>
            <h3>{readiness.title}</h3>
            <p>{readiness.detail}</p>
          </div>
          <div className="skfiy-dashboard-overview-meta">
            <div>
              <span>Updated</span>
              <strong>{formatGeneratedAt(snapshot.generatedAt)}</strong>
            </div>
            <div>
              <span>Dashboard</span>
              <strong title={dashboardUrl}>{dashboardUrl}</strong>
            </div>
            <div>
              <span>Alerts</span>
              <strong>{alerts.length === 0 ? "none" : String(alerts.length)}</strong>
            </div>
          </div>
        </div>
        <DashboardFirstScan
          browserContext={browserContext}
          chatReadiness={chatReadiness}
          chromeControl={chromeControl}
          userAttention={userAttention}
        />
        <FirstRunReadinessCard readiness={snapshot.firstRunReadiness} />
      </section>

      <section
        id="provider"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
        aria-labelledby="provider-title"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Connection</span>
            <h2 id="provider-title">Background Agent</h2>
          </div>
        </div>
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--two">
          {providers
            .filter((provider) => provider.provider !== "planner")
            .map((provider) => (
              <ProviderCard key={`${provider.mode}-${provider.label}`} provider={provider} />
            ))}
          <AssistantProviderSettingsPanel
            assistant={providerSettings?.providers.assistant}
            error={providerSettingsError}
            isLoading={isProviderSettingsLoading}
          />
          <PromptStackCard summary={promptStack} />
        </div>
      </section>

      <section
        id="agent-tools"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
        aria-labelledby="agent-tools-title"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Tool layer</span>
            <h2 id="agent-tools-title">Agent tools</h2>
          </div>
        </div>
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--two">
          <Card.Root className="skfiy-dashboard-card skfiy-dashboard-readiness-card" variant="secondary">
            <Card.Header className="skfiy-dashboard-card-header">
              <div>
                <Card.Description>Computer Use</Card.Description>
                <Card.Title>Computer Use tool</Card.Title>
              </div>
              <MonitorCog size={18} aria-hidden="true" />
            </Card.Header>
            <Card.Content className="skfiy-dashboard-card-content">
              <p className="skfiy-dashboard-muted-message">
                Permissioned desktop/app-control tool invoked by the selected Background Agent.
              </p>
              <div className="skfiy-dashboard-inline-list" aria-label="Computer Use permission summary">
                <StatusChip tone={computerUse.permissionSummary.tone}>
                  {computerUse.permissionSummary.value}
                </StatusChip>
                <span>{computerUse.permissionSummary.detail}</span>
              </div>
              <StatusRow
                icon={<MousePointer2 size={16} aria-hidden="true" />}
                label="Desktop session"
                tone={computerUse.desktop.tone}
                value={computerUse.desktop.value}
                detail={computerUse.desktop.detail}
              />
              <div className="skfiy-dashboard-permission-grid" aria-label="Computer use permissions">
                {computerUse.permissions.map((permission) => (
                  <StatusRow
                    key={permission.label}
                    label={permission.label}
                    tone={permission.tone}
                    value={permission.value}
                  />
                ))}
              </div>
              {computerUse.accessSteps.length > 0 ? (
                <div className="skfiy-dashboard-control-panel">
                  <h4>Finder Automation access checklist</h4>
                  <ul
                    aria-label="Finder Automation access checklist"
                    className="skfiy-dashboard-evidence-list"
                  >
                    {computerUse.accessSteps.map((step) => (
                      <li key={step.id}>
                        <StatusChip tone={step.tone}>{step.label}</StatusChip>
                        <span>{step.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Card.Content>
          </Card.Root>
          <PlannerProviderSettingsForm
            settings={providerSettings}
            error={providerSettingsError}
            notice={providerSettingsNotice}
            isLoading={isProviderSettingsLoading}
            isSaving={isProviderSettingsSaving}
            onSubmit={onSubmitPlannerProviderSettings}
          />
          <AutomationMonitorsCard
            automation={automation}
            error={automationError}
            isSaving={isRunningAutomation}
            notice={automationNotice}
            onRunAutomationMonitorAction={onRunAutomationMonitorAction}
          />
          <AgentSupervisionCard summary={agentSupervision} />
          {appReadiness.map((lane) => (
            <AppReadinessCard key={lane.id} lane={lane} />
          ))}
          {unsupportedSmoke ? (
            <div className="skfiy-dashboard-inline-list skfiy-dashboard-grid-note">
              <StatusChip tone="warning">{unsupportedSmoke}</StatusChip>
            </div>
          ) : null}
          <SmokeArtifactInventoryCard summary={smokeArtifactInventory} />
          <SmokeArtifactDetailsCard details={smokeArtifactDetails} />
        </div>
      </section>

      <section
        id="browser"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
        aria-labelledby="browser-title"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Bridge</span>
            <h2 id="browser-title">Browser</h2>
          </div>
        </div>
        <AppsSitesSummaryCard summary={appsSitesSummary} />
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--main">
          <Card.Root className="skfiy-dashboard-card skfiy-dashboard-readiness-card" variant="secondary">
            <Card.Header className="skfiy-dashboard-card-header">
              <div>
                <Card.Description>Apps and sites</Card.Description>
                <Card.Title>Browser control</Card.Title>
              </div>
              <Chrome size={18} aria-hidden="true" />
            </Card.Header>
            <Card.Content className="skfiy-dashboard-card-content">
              <div className="skfiy-dashboard-key-value">
                <span>State</span>
                <StatusChip tone={chromeControl.tone}>{chromeControl.label}</StatusChip>
                <span>Extension id</span>
                <strong>{chromeControl.extensionId ?? "unknown"}</strong>
                <span>Active tab</span>
                <strong>{chromeControl.activeTabLabel}</strong>
                <span>Browser Context</span>
                <StatusChip tone={chromeControl.browserContext.tone}>{chromeControl.browserContext.state}</StatusChip>
                <span>Page title</span>
                <strong>{chromeControl.browserContext.title ?? "unknown"}</strong>
                <span>Page URL</span>
                <strong>{chromeControl.browserContext.url ?? "unknown"}</strong>
                <span>Chrome</span>
                <strong>{chromeControl.liveConnection}</strong>
                <span>Native host</span>
                <strong>{chromeControl.nativeHostState}</strong>
                <span>Script</span>
                <strong>{chromeControl.contentScript ?? "unknown"}</strong>
                <span>Screenshot</span>
                <strong>{chromeControl.screenshotLane}</strong>
                <span>Tab discovery</span>
                <strong>{chromeControl.tabDiscoveryLabel}</strong>
                <span>Host policy</span>
                <StatusChip tone={chromeControl.hostPolicy.tone}>{chromeControl.hostPolicy.state}</StatusChip>
              </div>
              <p className="skfiy-dashboard-muted-message">{chromeControl.reason}</p>
              <p className="skfiy-dashboard-muted-message">{chromeControl.browserContext.reason}</p>
              {chromeControl.browserContext.nextAction ? (
                <p className="skfiy-dashboard-muted-message">{chromeControl.browserContext.nextAction}</p>
              ) : null}
              {chromeControl.nextAction ? (
                <p className="skfiy-dashboard-muted-message">{chromeControl.nextAction}</p>
              ) : null}
              {chromeControl.tabDiscoveryReason ? (
                <p className="skfiy-dashboard-muted-message">{chromeControl.tabDiscoveryReason}</p>
              ) : null}
              {chromeControl.browserContextAccessSteps.length > 0 ? (
                <div className="skfiy-dashboard-control-panel">
                  <h4>Browser Context access checklist</h4>
                  <ul
                    aria-label="Browser Context access checklist"
                    className="skfiy-dashboard-evidence-list"
                  >
                    {chromeControl.browserContextAccessSteps.map((step) => (
                      <li key={step.id}>
                        <StatusChip tone={step.tone}>{step.label}</StatusChip>
                        <span>{step.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="skfiy-dashboard-inline-list">
                {chromeControl.capabilities.length > 0 ? (
                  chromeControl.capabilities.map((capability) => (
                    <StatusChip key={capability} tone="success">{capability}</StatusChip>
                  ))
                ) : (
                  <StatusChip tone="neutral">no actions</StatusChip>
                )}
              </div>
              <div className="skfiy-dashboard-control-panel" aria-label="Chrome host policy state">
                <div className="skfiy-dashboard-key-value">
                  <span>Reason</span>
                  <strong>{chromeControl.hostPolicy.reason ?? "No host policy reason reported."}</strong>
                  <span>Default</span>
                  <strong>{chromeControl.hostPolicy.defaultMode}</strong>
                </div>
                <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Chrome host policy details">
                  {chromeControl.hostPolicy.items.map((item) => (
                    <li key={item.label}>
                      <span>{item.label}</span>
                      <strong>{item.value}</strong>
                      <small>{item.tone}</small>
                    </li>
                  ))}
                </ul>
                <div className="skfiy-dashboard-inline-list">
                  {chromeControl.hostPolicy.entries.length > 0 ? (
                    chromeControl.hostPolicy.entries.map((entry) => (
                      <StatusChip key={entry} tone="neutral">{entry}</StatusChip>
                    ))
                  ) : (
                    <StatusChip tone="neutral">none</StatusChip>
                  )}
                </div>
              </div>
              <ChromeControlActions
                chromeControl={chromeControl}
                onRefresh={onRefresh}
                onRunAction={onRunChromeControlAction}
              />
              <ChromeSetupGuidePanel setupGuide={chromeSetupGuide} />
              <ChromeHostPolicyControls
                chromeControl={chromeControl}
                onLoadPolicy={onLoadChromeHostPolicy}
                onRefresh={onRefresh}
                onSavePolicyAction={onSaveChromeHostPolicyAction}
              />
            </Card.Content>
          </Card.Root>
        </div>
      </section>

      <section
        id="activity"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
        aria-label="Activity"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Runtime</span>
            <h2>Activity</h2>
          </div>
        </div>
        <DashboardCommandCenter
          activity={activity}
          alerts={alerts}
          capabilities={capabilities}
          chromeControl={chromeControl}
          computerUse={computerUse}
          dogfood={dogfood}
          knowledgeGraph={knowledgeGraph}
          nextAction={nextAction}
          readiness={readiness}
          routeOutcome={routeOutcome}
          runtimeEvidence={runtimeEvidence}
          stateItems={stateItems}
        />
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--two">
          <OperatorReadinessChecksCard summary={readinessChecks} />
          <RuntimeHealthCard summary={runtimeHealth} />
          <DashboardPanelCatalogCard summary={panelCatalog} />
          <HomeSummaryCard summary={homeSummary} />
        </div>
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--two">
          <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
            <Card.Header className="skfiy-dashboard-card-header">
              <div>
                <Card.Title>Current turn</Card.Title>
                <Card.Description>Latest user-facing runtime state</Card.Description>
              </div>
              <History size={18} aria-hidden="true" />
            </Card.Header>
            <Card.Content className="skfiy-dashboard-card-content">
              <p className="skfiy-dashboard-message">{activity.latestMessage}</p>
              <div className="skfiy-dashboard-inline-list">
                <StatusChip tone={activity.turnState === "failed" ? "danger" : "neutral"}>
                  turn {activity.turnState}
                </StatusChip>
                <StatusChip tone="neutral">
                  replay {activity.replayState}
                </StatusChip>
                {activity.command ? <StatusChip tone="neutral">{activity.command}</StatusChip> : null}
                {activity.targetApp ? <StatusChip tone="neutral">{activity.targetApp}</StatusChip> : null}
              </div>
              <div className="skfiy-dashboard-activity-counts">
                <ActivityCount label="Actions" value={activity.actionCount} />
                <ActivityCount label="Screenshots" value={activity.screenshotCount} />
                <ActivityCount label="Checks" value={activity.verificationCount} />
              </div>
            </Card.Content>
          </Card.Root>
          <ActivityFeedCard summary={activityFeed} />
          <AlertGroupCard summary={alertGroups} />
          <RouteOutcomeCard outcome={routeOutcome} />
          <ApprovalQueueCard summary={approvalQueue} />
          <LatestSignalCard signal={latestSignal} />
          <RuntimeEvidenceCard evidence={runtimeEvidence} />
          <RuntimeSnapshotDetailsCard details={runtimeSnapshotDetails} />
          <LongHorizonCard summary={longHorizon} />
          <EvidenceSummaryCard
            error={evidenceSummaryError}
            isLoading={isLoadingEvidenceSummary}
            onLoad={onLoadEvidenceSummary}
            summary={evidenceSummary}
          />
          <OperatorEvidenceCard
            error={operatorEvidenceError}
            isLoading={isLoadingOperatorEvidence}
            onLoad={onLoadOperatorEvidence}
            payload={operatorEvidencePayload}
            summary={operatorEvidence}
          />
          <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
            <Card.Header className="skfiy-dashboard-card-header">
              <div>
                <Card.Title>Release gate</Card.Title>
                <Card.Description>Release drift and cohort status</Card.Description>
              </div>
              <Activity size={18} aria-hidden="true" />
            </Card.Header>
            <Card.Content className="skfiy-dashboard-card-content">
              <p className="skfiy-dashboard-message">{dogfood.detail}</p>
              <div className="skfiy-dashboard-inline-list">
                <StatusChip tone={dogfood.tone}>release {dogfood.releaseDriftState}</StatusChip>
                <StatusChip tone="neutral">dogfood {dogfood.releaseState}</StatusChip>
                <StatusChip tone="neutral">{dogfood.cohortLabel}</StatusChip>
                <StatusChip tone="neutral">replay {activity.replayState}</StatusChip>
              </div>
              <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Release gate details">
                {dogfood.items.map((item) => (
                  <li key={item.label}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                    <small>{item.tone}</small>
                  </li>
                ))}
              </ul>
            </Card.Content>
          </Card.Root>
        </div>
      </section>

      <section
        id="next-action"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
        aria-labelledby="next-action-title"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Action</span>
            <h2 id="next-action-title">Next action</h2>
          </div>
        </div>
        <Card.Root className="skfiy-dashboard-card skfiy-dashboard-next-action" variant="secondary">
          <Card.Header className="skfiy-dashboard-card-header">
            <div>
              <Card.Description>{nextAction.source}</Card.Description>
              <Card.Title>{nextAction.title}</Card.Title>
            </div>
            <ArrowRight size={18} aria-hidden="true" />
          </Card.Header>
          <Card.Content className="skfiy-dashboard-card-content">
            <p className="skfiy-dashboard-next-action-copy">{nextAction.detail}</p>
            <div className="skfiy-dashboard-inline-list">
              <StatusChip tone={nextAction.tone}>{nextAction.tone}</StatusChip>
              <StatusChip tone={alerts.length > 0 ? "warning" : "success"}>
                {alerts.length === 0 ? "no alerts" : `${alerts.length} alert${alerts.length === 1 ? "" : "s"}`}
              </StatusChip>
            </div>
          </Card.Content>
        </Card.Root>
      </section>

      <section
        id="memory"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
        aria-labelledby="memory-title"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Local knowledge</span>
            <h2 id="memory-title">Memory</h2>
          </div>
        </div>
        <PersonalMemoryPanel
          assistantProviderLabel={snapshot.providers?.assistant?.label ?? "Background Agent"}
          error={memoryError}
          isSaving={isMemorySaving}
          memory={snapshot.personalMemory}
          mutationReceipt={memoryMutationReceipt}
          notice={memoryNotice}
          onForget={onRunPersonalMemoryAction}
          onMuteSkill={onRunPersonalSkillAction}
        />
      </section>

      <section
        id="knowledge-graph"
        className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main skfiy-dashboard-section--graph"
      >
        <div className="skfiy-dashboard-section-heading">
          <div>
            <span>Evidence map</span>
            <h2 id="knowledge-graph-title">Knowledge graph</h2>
          </div>
          <StatusChip tone="neutral">{knowledgeGraph.nodes.length} nodes</StatusChip>
        </div>
        <KnowledgeGraph nodes={knowledgeGraph.nodes} edges={knowledgeGraph.edges} />
      </section>
    </div>
  );
}

function DashboardFirstScan({
  browserContext,
  chatReadiness,
  chromeControl,
  userAttention
}: {
  browserContext: DashboardBrowserContextSummary;
  chatReadiness: DashboardChatReadinessSummary;
  chromeControl: DashboardChromeControlState;
  userAttention: DashboardUserAttentionSummary;
}) {
  const browserMeta: DashboardStatusItem[] = [
    {
      label: "host",
      value: chromeControl.host,
      tone: chromeControl.host === "No active ordinary page" ? "warning" : "neutral"
    },
    {
      label: "context",
      value: browserContext.state,
      tone: browserContext.tone
    },
    {
      label: "pageControl",
      value: chromeControl.label,
      tone: chromeControl.tone
    },
    {
      label: "host policy",
      value: chromeControl.hostPolicy.state,
      tone: chromeControl.hostPolicy.tone
    },
    {
      label: "access",
      value: chromeControl.browserContextAccessSteps.length === 0
        ? "access ready"
        : `${chromeControl.browserContextAccessSteps.length} recovery steps`,
      tone: chromeControl.browserContextAccessSteps.length === 0 ? "success" : "warning"
    }
  ];
  const browserSummary = {
    title: "Browser Context",
    value: browserContext.title ?? browserContext.url ?? chromeControl.host,
    detail: browserContext.nextAction ?? browserContext.reason,
    tone: browserContext.tone,
    meta: browserMeta
  };

  return (
    <div className="skfiy-dashboard-first-scan" aria-label="Default dashboard scan path">
      <FirstScanCard
        description="Background Agent"
        icon={<Bot size={18} aria-hidden="true" />}
        summary={chatReadiness}
      />
      <FirstScanCard
        description="Current tab"
        icon={<Chrome size={18} aria-hidden="true" />}
        summary={browserSummary}
      />
      <FirstScanCard
        description={userAttention.source}
        icon={<TriangleAlert size={18} aria-hidden="true" />}
        summary={userAttention}
      />
    </div>
  );
}

function FirstRunReadinessCard({
  readiness
}: {
  readiness: DashboardSnapshot["firstRunReadiness"];
}) {
  if (!readiness) {
    return null;
  }

  return (
    <Card.Root
      aria-label="First-run readiness"
      className="skfiy-dashboard-card skfiy-dashboard-card--wide"
      role="region"
      variant="secondary"
    >
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Shared pet and CLI contract</Card.Description>
          <Card.Title>First-run readiness</Card.Title>
        </div>
        <StatusChip tone={readiness.chatReady ? "success" : "warning"}>
          chat {readiness.chatReady ? "ready" : "needs action"}
        </StatusChip>
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={readiness.computerUseReady ? "success" : "warning"}>
            Computer Use {readiness.computerUseReady ? "ready" : "optional setup"}
          </StatusChip>
          <span>resume {readiness.resumeStepId ?? "complete"}</span>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="First-run readiness steps">
          {readiness.steps.map((step) => (
            <li key={step.id} data-state={step.state}>
              <span>{step.id}</span>
              <strong>{step.state}</strong>
              <small>{step.requirement}</small>
              {step.state !== "ready" ? (
                <p>{step.reason} {step.nextAction}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function FirstScanCard({
  description,
  icon,
  summary
}: {
  description: string;
  icon: ReactNode;
  summary: DashboardChatReadinessSummary | DashboardUserAttentionSummary;
}) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-first-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header skfiy-dashboard-first-card-header">
        <div>
          <Card.Description>{description}</Card.Description>
          <Card.Title>{summary.title}</Card.Title>
        </div>
        <div className="skfiy-dashboard-first-card-icon" data-tone={summary.tone}>
          {icon}
        </div>
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content skfiy-dashboard-first-card-content">
        <div className="skfiy-dashboard-first-card-value">
          <strong>{summary.value}</strong>
          <StatusChip tone={summary.tone}>{summary.tone}</StatusChip>
        </div>
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-first-card-meta">
          {summary.meta.map((item) => (
            <div key={`${summary.title}-${item.label}`}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
      </Card.Content>
    </Card.Root>
  );
}

function DashboardCommandCenter({
  activity,
  alerts,
  capabilities,
  chromeControl,
  computerUse,
  dogfood,
  knowledgeGraph,
  nextAction,
  readiness,
  routeOutcome,
  runtimeEvidence,
  stateItems
}: {
  activity: DashboardRecentActivity;
  alerts: string[];
  capabilities: DashboardCapabilitySummary[];
  chromeControl: DashboardChromeControlState;
  computerUse: DashboardComputerUseReadiness;
  dogfood: DashboardDogfoodSummary;
  knowledgeGraph: ReturnType<typeof readKnowledgeGraph>;
  nextAction: DashboardNextAction;
  readiness: DashboardReadinessSummary;
  routeOutcome: DashboardRouteOutcome;
  runtimeEvidence: DashboardRuntimeEvidenceSummary;
  stateItems: DashboardStatusItem[];
}) {
  const routeTone = routeOutcome.kind === "idle" ? "success" : routeOutcome.tone;
  const routeScore = routeOutcome.kind === "idle" ? 100 : readToneScore(routeOutcome.tone);
  const radarMetrics = [
    { label: "Readiness", score: readToneScore(readiness.tone), tone: readiness.tone },
    { label: "Desktop", score: readToneScore(computerUse.desktop.tone), tone: computerUse.desktop.tone },
    { label: "Browser", score: readToneScore(chromeControl.tone), tone: chromeControl.tone },
    { label: "Route", score: routeScore, tone: routeTone },
    { label: "Evidence", score: readToneScore(runtimeEvidence.tone), tone: runtimeEvidence.tone },
    { label: "Release", score: readToneScore(dogfood.tone), tone: dogfood.tone },
    { label: "Alerts", score: alerts.length === 0 ? 100 : Math.max(10, 80 - alerts.length * 18), tone: alerts.length === 0 ? "success" as const : "warning" as const }
  ];
  const operationalScore = Math.round(
    radarMetrics.reduce((sum, metric) => sum + metric.score, 0) / Math.max(1, radarMetrics.length)
  );
  const flowNodes = [
    { label: "Agent", detail: capabilities[0]?.value ?? "provider", tone: capabilities[0]?.tone ?? "neutral" },
    { label: "Memory", detail: `${knowledgeGraph.nodes.filter((node) => node.kind === "memory").length} nodes`, tone: readGraphTone(knowledgeGraph, "memory") },
    { label: "Browser", detail: chromeControl.label, tone: chromeControl.tone },
    { label: "Tool layer", detail: computerUse.desktop.value, tone: computerUse.desktop.tone },
    { label: "Route", detail: routeOutcome.value, tone: routeTone },
    { label: "Evidence", detail: runtimeEvidence.value, tone: runtimeEvidence.tone }
  ];
  const activityBars = [
    { label: "Actions", value: activity.actionCount ?? 0, tone: "success" as const },
    { label: "Screenshots", value: activity.screenshotCount ?? 0, tone: "neutral" as const },
    { label: "Checks", value: activity.verificationCount ?? 0, tone: "warning" as const }
  ];
  const progressItems = [
    ...stateItems.map((item) => ({
      label: item.label,
      value: item.value,
      score: readToneScore(item.tone),
      tone: item.tone
    })),
    {
      label: "Browser context",
      value: chromeControl.browserContext.state,
      score: readToneScore(chromeControl.browserContext.tone),
      tone: chromeControl.browserContext.tone
    },
    {
      label: "Route outcome",
      value: routeOutcome.value,
      score: routeScore,
      tone: routeTone
    },
    {
      label: "Next action",
      value: nextAction.title,
      score: readToneScore(nextAction.tone),
      tone: nextAction.tone
    }
  ];

  return (
    <Card.Root
      aria-label="Agent workspace"
      className="skfiy-dashboard-card skfiy-dashboard-command-center"
      role="region"
      variant="secondary"
    >
      <Card.Content className="skfiy-dashboard-command-grid">
        <section className="skfiy-dashboard-command-brief" aria-label="Live command brief">
          <span className="skfiy-dashboard-kicker">Background Agent workspace</span>
          <h3>{readiness.title}</h3>
          <p>{readiness.detail}</p>
          <div className="skfiy-dashboard-command-next">
            <span>Next</span>
            <strong>{nextAction.title}</strong>
            <p>{nextAction.detail}</p>
          </div>
          <ProgressMeter
            label="Operational confidence"
            score={operationalScore}
            tone={readiness.tone}
            valueLabel={`${operationalScore}%`}
          />
        </section>
        <section className="skfiy-dashboard-command-chart" aria-label="Readiness radar">
          <SignalRadarChart metrics={radarMetrics} score={operationalScore} />
        </section>
        <section className="skfiy-dashboard-command-flow" aria-label="Runtime flow">
          <RuntimeFlowChart nodes={flowNodes} />
        </section>
        <section className="skfiy-dashboard-command-evidence" aria-label="Evidence and activity">
          <div className="skfiy-dashboard-mini-chart-heading">
            <span>Activity texture</span>
            <strong>{activity.turnState}</strong>
          </div>
          <ActivityBarChart items={activityBars} />
          <div className="skfiy-dashboard-progress-stack">
            {progressItems.map((item) => (
              <ProgressMeter
                key={`${item.label}-${item.value}`}
                label={item.label}
                score={item.score}
                tone={item.tone}
                valueLabel={item.value}
              />
            ))}
          </div>
        </section>
      </Card.Content>
    </Card.Root>
  );
}

function OperatorReadinessChecksCard({ summary }: { summary: DashboardOperatorReadinessChecks }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Command surface and runtime proof</Card.Description>
        </div>
        <Gauge size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Operator readiness checks">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function RuntimeHealthCard({ summary }: { summary: DashboardRuntimeHealthSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Local process and bridge state</Card.Description>
        </div>
        <MonitorCog size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Runtime health details">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function DashboardPanelCatalogCard({ summary }: { summary: DashboardPanelCatalogSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Local descriptor surface</Card.Description>
        </div>
        <FileSearch size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
          {summary.items.map((item) => (
            <StatusChip key={`${item.label}-${item.value}`} tone={item.tone}>
              {item.label} {item.value}
            </StatusChip>
          ))}
        </div>
        <ul className="skfiy-dashboard-evidence-list" aria-label="Dashboard panel catalog">
          {summary.panels.map((panel) => (
            <li key={panel.id}>
              <StatusChip tone={panel.tone}>{panel.id}</StatusChip>
              <strong>{panel.title}</strong>
              <span>{panel.signalCount} signals · {panel.actionCount} actions</span>
              <small>
                {panel.actions.length > 0
                  ? `actions: ${panel.actions.join(", ")}`
                  : "read-only panel"}
              </small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function HomeSummaryCard({ summary }: { summary: DashboardHomeSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Assistant task snapshot</Card.Description>
        </div>
        <Home size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Home summary details">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function AppsSitesSummaryCard({ summary }: { summary: DashboardAppsSitesSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Browser access snapshot</Card.Description>
        </div>
        <Chrome size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Apps and sites details">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function ProgressMeter({
  label,
  score,
  tone,
  valueLabel
}: {
  label: string;
  score: number;
  tone: Tone;
  valueLabel: string;
}) {
  const boundedScore = clampScore(score);

  return (
    <ProgressBar.Root
      aria-label={label}
      className="skfiy-dashboard-progress"
      maxValue={100}
      minValue={0}
      value={boundedScore}
    >
      <div className="skfiy-dashboard-progress-copy">
        <span>{label}</span>
        <ProgressBar.Output>{valueLabel}</ProgressBar.Output>
      </div>
      <ProgressBar.Track className="skfiy-dashboard-progress-track">
        <ProgressBar.Fill className="skfiy-dashboard-progress-fill" data-tone={tone} />
      </ProgressBar.Track>
    </ProgressBar.Root>
  );
}

function SignalRadarChart({
  metrics,
  score
}: {
  metrics: Array<{ label: string; score: number; tone: Tone }>;
  score: number;
}) {
  const center = 96;
  const radius = 70;
  const polygon = metrics
    .map((metric, index) => {
      const point = readRadarPoint(index, metrics.length, center, radius * (clampScore(metric.score) / 100));
      return `${point.x},${point.y}`;
    })
    .join(" ");

  return (
    <div className="skfiy-dashboard-radar">
      <svg aria-label="Readiness radar chart" role="img" viewBox="0 0 192 192">
        <defs>
          <linearGradient id="skfiy-dashboard-radar-fill" x1="20%" x2="100%" y1="20%" y2="100%">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.72" />
            <stop offset="52%" stopColor="#60a5fa" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.36" />
          </linearGradient>
        </defs>
        {[0.33, 0.66, 1].map((scale) => (
          <polygon
            className="skfiy-dashboard-radar-grid"
            key={scale}
            points={metrics
              .map((_, index) => {
                const point = readRadarPoint(index, metrics.length, center, radius * scale);
                return `${point.x},${point.y}`;
              })
              .join(" ")}
          />
        ))}
        {metrics.map((metric, index) => {
          const edge = readRadarPoint(index, metrics.length, center, radius);
          const dot = readRadarPoint(index, metrics.length, center, radius * (clampScore(metric.score) / 100));
          return (
            <g key={metric.label}>
              <line className="skfiy-dashboard-radar-axis" x1={center} x2={edge.x} y1={center} y2={edge.y} />
              <circle className="skfiy-dashboard-radar-dot" cx={dot.x} cy={dot.y} data-tone={metric.tone} r="3.8" />
              <text className="skfiy-dashboard-radar-label" x={edge.x} y={edge.y}>{metric.label}</text>
            </g>
          );
        })}
        <polygon className="skfiy-dashboard-radar-shape" points={polygon} />
      </svg>
      <div className="skfiy-dashboard-radar-score">
        <span>{score}%</span>
        <strong>confidence</strong>
      </div>
    </div>
  );
}

function RuntimeFlowChart({
  nodes
}: {
  nodes: Array<{ label: string; detail: string; tone: Tone }>;
}) {
  return (
    <div className="skfiy-dashboard-flow-chart" role="img" aria-label="Agent runtime flow chart">
      {nodes.map((node, index) => (
        <div className="skfiy-dashboard-flow-node" data-tone={node.tone} key={`${node.label}-${index}`}>
          <span>{node.label}</span>
          <strong>{node.detail}</strong>
        </div>
      ))}
    </div>
  );
}

function ActivityBarChart({
  items
}: {
  items: Array<{ label: string; value: number; tone: Tone }>;
}) {
  const maxValue = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className="skfiy-dashboard-activity-chart" role="img" aria-label="Activity bar chart">
      {items.map((item) => (
        <div className="skfiy-dashboard-activity-bar" key={item.label}>
          <span>{item.label}</span>
          <div>
            <i data-tone={item.tone} style={{ width: `${Math.max(8, Math.round((item.value / maxValue) * 100))}%` }} />
          </div>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

function readRadarPoint(
  index: number,
  total: number,
  center: number,
  radius: number
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index / Math.max(1, total)) * Math.PI * 2;
  return {
    x: Math.round((center + Math.cos(angle) * radius) * 100) / 100,
    y: Math.round((center + Math.sin(angle) * radius) * 100) / 100
  };
}

function readGraphTone(
  graph: ReturnType<typeof readKnowledgeGraph>,
  kind: string
): Tone {
  const nodes = graph.nodes.filter((node) => node.kind === kind);
  if (nodes.some((node) => node.tone === "danger")) {
    return "danger";
  }
  if (nodes.some((node) => node.tone === "warning")) {
    return "warning";
  }
  if (nodes.some((node) => node.tone === "success")) {
    return "success";
  }
  return "neutral";
}

function readToneScore(tone: Tone): number {
  if (tone === "success") {
    return 100;
  }
  if (tone === "warning") {
    return 48;
  }
  if (tone === "danger") {
    return 16;
  }
  return 68;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function PersonalMemoryPanel({
  assistantProviderLabel,
  error,
  isSaving,
  memory,
  mutationReceipt,
  notice,
  onForget,
  onMuteSkill
}: {
  assistantProviderLabel: string;
  error: string | null;
  isSaving: boolean;
  memory: DashboardPersonalMemorySummary | undefined;
  mutationReceipt: DashboardMutationReceipt | null;
  notice: string | null;
  onForget: (request: DashboardPersonalMemoryActionRequest) => Promise<void>;
  onMuteSkill: (request: DashboardPersonalSkillActionRequest) => Promise<void>;
}) {
  const userEntries = memory?.recentUserEntries ?? [];
  const agentEntries = memory?.recentAgentEntries ?? [];
  const pendingWrites = memory?.pendingWrites ?? [];
  const personalSkills = memory?.personalSkills ?? [];
  const mutedSkillIds = memory?.mutedPersonalSkillIds ?? [];
  const memoryJournal = memory?.memoryJournal ?? [];
  const hasStableDurableEntries = Array.isArray(memory?.durableEntries);
  const durableEntries = memory?.durableEntries ?? [
    ...userEntries.map((content, index) => ({
      id: `legacy-user-${index}`,
      target: "user" as const,
      content
    })),
    ...agentEntries.map((content, index) => ({
      id: `legacy-agent-${index}`,
      target: "agent" as const,
      content
    }))
  ];

  return (
    <Card.Root
      aria-label="Personal memory"
      className="skfiy-dashboard-card"
      role="region"
      variant="secondary"
    >
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Personalization</Card.Description>
          <Card.Title>Personal memory</Card.Title>
        </div>
        <History size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list" aria-label="Personal memory status">
          <StatusChip tone={memory ? "success" : "warning"}>
            user entries {memory?.userEntryCount ?? 0}
          </StatusChip>
          <StatusChip tone={memory ? "success" : "warning"}>
            agent notes {memory?.agentEntryCount ?? 0}
          </StatusChip>
          <StatusChip tone="neutral">sessions {memory?.sessionCount ?? 0}</StatusChip>
          <StatusChip tone={pendingWrites.length > 0 ? "warning" : "neutral"}>
            pending writes {memory?.pendingWriteCount ?? pendingWrites.length}
          </StatusChip>
          {memory?.usage?.user ? (
            <StatusChip tone={readMemoryUsageTone(memory.usage.user)}>
              user budget {formatMemoryUsage(memory.usage.user)}
            </StatusChip>
          ) : null}
          {memory?.usage?.agent ? (
            <StatusChip tone={readMemoryUsageTone(memory.usage.agent)}>
              agent budget {formatMemoryUsage(memory.usage.agent)}
            </StatusChip>
          ) : null}
          <StatusChip tone="neutral">updated {formatGeneratedAt(memory?.latestUpdatedAt ?? "")}</StatusChip>
        </div>
        <MemoryLayerSummary
          durableCount={(memory?.userEntryCount ?? 0) + (memory?.agentEntryCount ?? 0)}
          sessionCount={memory?.sessionCount ?? 0}
        />
        <MemoryLifecycleControls
          isSaving={isSaving}
          learningEnabled={memory?.learning?.postTurnLearningEnabled ?? true}
          onAction={onForget}
        />
        <AddMemoryEntryForm
          isSaving={isSaving}
          onAdd={onForget}
        />
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--two">
          <MemoryEntryList
            entries={durableEntries.filter((entry) => entry.target === "user")}
            hasStableIds={hasStableDurableEntries}
            isSaving={isSaving}
            onAction={onForget}
            title="User preferences"
          />
          <MemoryEntryList
            entries={durableEntries.filter((entry) => entry.target === "agent")}
            hasStableIds={hasStableDurableEntries}
            isSaving={isSaving}
            onAction={onForget}
            title="Agent operating notes"
          />
        </div>
        <PendingMemoryWriteList
          isSaving={isSaving}
          onApprove={(write) => onForget({ action: "approve-pending", pendingId: write.id })}
          onReject={(write) => onForget({ action: "reject-pending", pendingId: write.id })}
          writes={pendingWrites}
        />
        <PersonalSkillCardList
          isSaving={isSaving}
          onMute={(skill) => onMuteSkill({ action: "mute", skillId: skill.id })}
          onUnmute={(skillId) => onMuteSkill({ action: "unmute", skillId })}
          mutedSkillIds={mutedSkillIds}
          skills={personalSkills}
        />
        <WorkingProfilePanel profile={memory?.workingProfile} />
        <MemoryEvolutionTrail entries={memoryJournal} />
        <MemoryJournalList entries={memoryJournal} />
        <RecentSessionRecallList
          sessions={memory?.recentSessions ?? []}
          targetProviderLabel={assistantProviderLabel}
        />
        <PersonalMutationReceiptPanel receipt={mutationReceipt} />
        <p
          aria-live="polite"
          className="skfiy-dashboard-control-feedback"
          data-tone={error ? "danger" : notice ? "success" : "neutral"}
        >
          {error ?? notice ?? ""}
        </p>
      </Card.Content>
    </Card.Root>
  );
}

function MemoryLayerSummary({
  durableCount,
  sessionCount
}: {
  durableCount: number;
  sessionCount: number;
}) {
  return (
    <div aria-label="Memory layers" className="skfiy-dashboard-memory-layers" role="list">
      <div role="listitem">
        <strong>Durable profile</strong>
        <span>{durableCount} locally stored entries</span>
        <small>Included in future Background Agent prompts until edited, forgotten, or reset.</small>
      </div>
      <div role="listitem">
        <strong>Session recall</strong>
        <span>{sessionCount} locally indexed sessions</span>
        <small>Bounded historical context; managed separately from durable profile memory.</small>
      </div>
      <div role="listitem">
        <strong>Current-turn context</strong>
        <span>Not persisted as durable memory</span>
        <small>Browser Context and working evidence are assembled only for the active request.</small>
      </div>
    </div>
  );
}

function MemoryLifecycleControls({
  isSaving,
  learningEnabled,
  onAction
}: {
  isSaving: boolean;
  learningEnabled: boolean;
  onAction: (request: DashboardPersonalMemoryActionRequest) => Promise<void>;
}) {
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const reset = async () => {
    await onAction({ action: "reset-durable", confirmed: true });
    setIsConfirmingReset(false);
  };

  return (
    <div className="skfiy-dashboard-memory-lifecycle-controls">
      <div>
        <strong>Learning and local data</strong>
        <small>
          Post-turn learning is {learningEnabled ? "on" : "off"}. Ordinary chat and session recall stay available.
        </small>
      </div>
      <div className="skfiy-dashboard-memory-lifecycle-actions">
        <button
          aria-label={`${learningEnabled ? "Disable" : "Enable"} post-turn learning`}
          className="skfiy-dashboard-secondary-button"
          disabled={isSaving}
          onClick={() => void onAction({ action: "set-learning", enabled: !learningEnabled })}
          type="button"
        >
          {learningEnabled ? "Pause learning" : "Resume learning"}
        </button>
        <a
          className="skfiy-dashboard-secondary-button"
          download="skfiy-memory-export.json"
          href="/api/personal-memory?action=export"
        >
          Export memory
        </a>
        <button
          aria-label="Reset durable memory"
          className="skfiy-dashboard-danger-button"
          disabled={isSaving}
          onClick={() => setIsConfirmingReset(true)}
          type="button"
        >
          Reset durable memory
        </button>
      </div>
      {isConfirmingReset ? (
        <div
          aria-label="Confirm durable memory reset"
          className="skfiy-dashboard-memory-reset-confirmation"
          role="region"
        >
          <strong>Reset durable memory?</strong>
          <p>This removes durable user preferences, agent notes, and pending proposals. Session recall stays available.</p>
          <div>
            <button
              aria-label="Confirm durable memory reset"
              className="skfiy-dashboard-danger-button"
              disabled={isSaving}
              onClick={() => void reset()}
              type="button"
            >
              Confirm reset
            </button>
            <button
              aria-label="Cancel durable memory reset"
              className="skfiy-dashboard-secondary-button"
              disabled={isSaving}
              onClick={() => setIsConfirmingReset(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PersonalMutationReceiptPanel({
  receipt
}: {
  receipt: DashboardMutationReceipt | null;
}) {
  if (!receipt) {
    return null;
  }

  return (
    <div
      aria-label="Personal memory mutation receipt"
      className="skfiy-dashboard-control-panel"
      role="region"
    >
      <h3>{receipt.title}</h3>
      <div className="skfiy-dashboard-inline-list">
        <StatusChip tone={receipt.tone}>result {receipt.result}</StatusChip>
        {receipt.items.map((item) => (
          <StatusChip key={`${item.label}-${item.value}`} tone={item.tone}>
            {item.label} {item.value}
          </StatusChip>
        ))}
      </div>
    </div>
  );
}

function WorkingProfilePanel({
  profile
}: {
  profile: DashboardPersonalMemorySummary["workingProfile"];
}) {
  if (!profile) {
    return null;
  }

  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-working-profile">
      <h3>Working profile</h3>
      <div className="skfiy-dashboard-inline-list" aria-label="Working profile status">
        <StatusChip tone="success">{profile.source}</StatusChip>
        <StatusChip tone="neutral">{profile.portability}</StatusChip>
        <StatusChip tone="neutral">profile memory {profile.memoryEntryCount}</StatusChip>
        <StatusChip tone="neutral">profile sessions {profile.sessionCount}</StatusChip>
        <StatusChip tone="neutral">profile skills {profile.skillCount}</StatusChip>
      </div>
      <p>{profile.summary}</p>
      {profile.habits.length > 0 ? (
        <ul aria-label="Working profile habits">
          {profile.habits.map((habit) => (
            <li key={habit}>
              <span>{habit}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {profile.evidence.length > 0 ? (
        <div
          aria-label="Working profile evidence"
          className="skfiy-dashboard-personal-skill-evidence"
          role="list"
        >
          {profile.evidence.map((evidence) => (
            <span key={evidence} role="listitem">{evidence}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MemoryEvolutionTrail({
  entries
}: {
  entries: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-memory-evolution">
      <h3>Memory evolution</h3>
      {entries.length > 0 ? (
        <ol aria-label="Memory evolution trail">
          {entries.map((entry) => (
            <li data-stage={entry.stage} key={`evolution-${entry.id}`}>
              <span>Turn {entry.turnId} · {entry.providerLabel} · {entry.stage}</span>
              <strong>{formatMemoryEvolutionAction(entry)}</strong>
              {entry.previousContent ? <em>from {entry.previousContent}</em> : null}
              <em>to {entry.content}</em>
              <small>reason: {readMemoryJournalReason(entry)}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="skfiy-dashboard-empty">No memory evolution has been recorded yet.</p>
      )}
    </div>
  );
}

function formatMemoryEvolutionAction(
  entry: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>[number]
): string {
  const action = entry.action === "replace"
    ? "replace"
    : entry.action === "remove"
      ? "remove"
      : "add";
  return `${action} ${entry.target} memory`;
}

function MemoryJournalList({
  entries
}: {
  entries: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-memory-journal">
      <h3>Memory journal</h3>
      {entries.length > 0 ? (
        <ul aria-label="Memory journal">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span>{entry.providerLabel} · {entry.stage} · {formatMemoryJournalAction(entry)}</span>
              <small>{formatGeneratedAt(entry.createdAt)} · {entry.source}</small>
              <strong>{entry.content}</strong>
              {entry.previousContent ? <em>previous: {entry.previousContent}</em> : null}
              <small>reason: {readMemoryJournalReason(entry)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No learning receipts have been recorded yet.</p>
      )}
    </div>
  );
}

function formatMemoryJournalAction(
  entry: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>[number]
): string {
  const action = entry.action === "replace"
    ? "replace"
    : entry.action === "remove"
      ? "remove"
      : "add";
  return `${action} ${entry.target}`;
}

function readMemoryJournalReason(
  entry: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>[number]
): string {
  return entry.reason ?? "Legacy learning receipt recorded after a user-visible turn.";
}

function PersonalSkillCardList({
  isSaving,
  mutedSkillIds,
  onMute,
  onUnmute,
  skills
}: {
  isSaving: boolean;
  mutedSkillIds: string[];
  onMute: (skill: DashboardPersonalSkillCard) => Promise<void>;
  onUnmute: (skillId: string) => Promise<void>;
  skills: DashboardPersonalSkillCard[];
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-personal-skill-list">
      <h3>Personal skill cards</h3>
      {skills.length > 0 ? (
        <ul aria-label="Personal skill cards">
          {skills.map((skill) => (
            <li key={skill.id}>
              <span>{skill.kind} · evidence {skill.evidenceCount}</span>
              <strong>{skill.label}</strong>
              <small>{skill.promptHint}</small>
              <div
                aria-label={`Evidence for ${skill.label}`}
                className="skfiy-dashboard-personal-skill-evidence"
                role="list"
              >
                {skill.evidence.length > 0 ? skill.evidence.map((evidence) => (
                  <span key={evidence} role="listitem">{evidence}</span>
                )) : (
                  <span role="listitem">No retained evidence text.</span>
                )}
              </div>
              <button
                aria-label={`Mute personal skill: ${skill.label}`}
                className="skfiy-dashboard-icon-button"
                disabled={isSaving}
                onClick={() => void onMute(skill)}
                title="Mute personal skill"
                type="button"
              >
                <EyeOff size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No personal skills have been distilled yet.</p>
      )}
      {mutedSkillIds.length > 0 ? (
        <>
          <h4>Muted personal skills</h4>
          <ul aria-label="Muted personal skills">
            {mutedSkillIds.map((skillId) => (
              <li key={skillId}>
                <span>muted</span>
                <strong>{formatMutedPersonalSkillLabel(skillId)}</strong>
                <small>{skillId}</small>
                <button
                  aria-label={`Unmute personal skill: ${skillId}`}
                  className="skfiy-dashboard-icon-button"
                  disabled={isSaving}
                  onClick={() => void onUnmute(skillId)}
                  title="Unmute personal skill"
                  type="button"
                >
                  <Eye size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function formatMutedPersonalSkillLabel(skillId: string): string {
  return skillId.trim().replace(/-/gu, " ");
}

function PendingMemoryWriteList({
  isSaving,
  onApprove,
  onReject,
  writes
}: {
  isSaving: boolean;
  onApprove: (write: DashboardPendingPersonalMemoryWrite) => Promise<void>;
  onReject: (write: DashboardPendingPersonalMemoryWrite) => Promise<void>;
  writes: DashboardPendingPersonalMemoryWrite[];
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-pending-memory-list">
      <h3>Pending memory writes</h3>
      {writes.length > 0 ? (
        <ul aria-label="Pending memory writes">
          {writes.map((write) => (
            <li
              aria-label={`Pending memory revision: ${formatPendingMemoryActionLabel(write)}`}
              key={write.id}
            >
              <span className="skfiy-dashboard-pending-memory-meta">
                <span>{write.source}</span>
                <strong>{formatPendingMemoryActionLabel(write)}</strong>
              </span>
              <small>{formatGeneratedAt(write.createdAt)}</small>
              {write.provenance ? (
                <small className="skfiy-dashboard-pending-memory-provenance">
                  {write.provenance.providerLabel} · turn {write.provenance.turnId} · {write.provenance.reason}
                </small>
              ) : null}
              {write.previousContent ? (
                <div className="skfiy-dashboard-memory-revision">
                  <span>Previous</span>
                  <em>{write.previousContent}</em>
                  <span>Proposed</span>
                  <strong>{write.content}</strong>
                </div>
              ) : (
                <strong>{write.content}</strong>
              )}
              <div className="skfiy-dashboard-pending-memory-actions">
                <button
                  aria-label={`Approve pending memory: ${write.content}`}
                  className="skfiy-dashboard-icon-button"
                  disabled={isSaving}
                  onClick={() => void onApprove(write)}
                  title="Approve pending memory"
                  type="button"
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                </button>
                <button
                  aria-label={`Reject pending memory: ${write.content}`}
                  className="skfiy-dashboard-icon-button"
                  disabled={isSaving}
                  onClick={() => void onReject(write)}
                  title="Reject pending memory"
                  type="button"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No memory writes are waiting for review.</p>
      )}
    </div>
  );
}

function formatPendingMemoryActionLabel(write: DashboardPendingPersonalMemoryWrite): string {
  const action = write.action === "replace"
    ? "replace"
    : write.action === "remove"
      ? "remove"
      : "add";
  return `${action} ${write.target} memory`;
}

function RecentSessionRecallList({
  sessions,
  targetProviderLabel
}: {
  sessions: NonNullable<DashboardPersonalMemorySummary["recentSessions"]>;
  targetProviderLabel: string;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-session-recall-list">
      <h3>Recent session recall</h3>
      {sessions.length > 0 ? (
        <ul aria-label="Recent session recall">
          {sessions.map((session) => {
            const browserLabel = session.browserTitle ?? session.browserUrl;
            return (
              <li key={`${session.createdAt}-${session.providerLabel}-${session.userInput}`}>
                <span>{browserLabel ? `${session.providerLabel} · ${browserLabel}` : session.providerLabel}</span>
                <small>{formatGeneratedAt(session.createdAt)}</small>
                <strong>{session.userInput}</strong>
                <em>volatile session recall</em>
                <small className="skfiy-dashboard-session-recall-route">
                  recalls context -&gt; {targetProviderLabel}
                </small>
                {session.recallBasis ? (
                  <small className="skfiy-dashboard-session-recall-basis">
                    Recall basis: {session.recallBasis}
                  </small>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No recalled sessions have been indexed yet.</p>
      )}
    </div>
  );
}

function readMemoryUsageTone(
  usage: DashboardPersonalMemoryUsageBucket
): "success" | "warning" | "danger" | "neutral" {
  if (usage.percent >= 90) {
    return "danger";
  }
  if (usage.percent >= 75) {
    return "warning";
  }
  return "success";
}

function formatMemoryUsage(usage: DashboardPersonalMemoryUsageBucket): string {
  return `${usage.percent}% - ${formatInteger(usage.usedChars)}/${formatInteger(usage.limitChars)} chars`;
}

function formatInteger(value: number): string {
  return value.toLocaleString("en-US");
}

function MemoryEntryList({
  entries,
  hasStableIds,
  isSaving,
  onAction,
  title
}: {
  entries: DashboardDurablePersonalMemoryEntry[];
  hasStableIds: boolean;
  isSaving: boolean;
  onAction: (request: DashboardPersonalMemoryActionRequest) => Promise<void>;
  title: string;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");

  const startEditing = (entry: DashboardDurablePersonalMemoryEntry) => {
    setEditingId(entry.id);
    setEditingContent(entry.content);
  };
  const cancelEditing = () => {
    setEditingId(null);
    setEditingContent("");
  };
  const saveEditing = async (entry: DashboardDurablePersonalMemoryEntry) => {
    const content = editingContent.trim();
    if (!content) {
      return;
    }
    await onAction(hasStableIds
      ? { action: "edit", memoryId: entry.id, content }
      : {
        action: "edit",
        target: entry.target,
        previousContent: entry.content,
        content
      });
    cancelEditing();
  };
  const forgetEntry = (entry: DashboardDurablePersonalMemoryEntry) => onAction(hasStableIds
    ? { action: "forget", memoryId: entry.id }
    : { action: "forget", target: entry.target, content: entry.content });

  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-memory-list">
      <h3>{title}</h3>
      {entries.length > 0 ? (
        <ul aria-label={title}>
          {entries.map((entry) => (
            <li key={entry.id}>
              {editingId === entry.id ? (
                <input
                  aria-label={`Edit memory content: ${entry.content}`}
                  disabled={isSaving}
                  maxLength={500}
                  onChange={(event) => setEditingContent(event.target.value)}
                  value={editingContent}
                />
              ) : (
                <span>{entry.content}</span>
              )}
              {entry.provenance ? (
                <small>
                  {entry.provenance.providerLabel} · turn {entry.provenance.turnId} · {entry.provenance.source}
                </small>
              ) : (
                <small>Local durable memory · provenance unavailable</small>
              )}
              <div className="skfiy-dashboard-memory-entry-actions">
                {editingId === entry.id ? (
                  <>
                    <button
                      aria-label={`Save memory: ${entry.content}`}
                      className="skfiy-dashboard-icon-button"
                      disabled={isSaving || !editingContent.trim()}
                      onClick={() => void saveEditing(entry)}
                      title="Save memory"
                      type="button"
                    >
                      <Save size={14} aria-hidden="true" />
                    </button>
                    <button
                      aria-label={`Cancel editing memory: ${entry.content}`}
                      className="skfiy-dashboard-icon-button"
                      disabled={isSaving}
                      onClick={cancelEditing}
                      title="Cancel editing memory"
                      type="button"
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      aria-label={`Edit memory: ${entry.content}`}
                      className="skfiy-dashboard-icon-button"
                      disabled={isSaving}
                      onClick={() => startEditing(entry)}
                      title="Edit memory"
                      type="button"
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button
                      aria-label={`Forget memory: ${entry.content}`}
                      className="skfiy-dashboard-icon-button"
                      disabled={isSaving}
                      onClick={() => void forgetEntry(entry)}
                      title="Forget memory"
                      type="button"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No durable memory has been recorded yet.</p>
      )}
    </div>
  );
}

function AddMemoryEntryForm({
  isSaving,
  onAdd
}: {
  isSaving: boolean;
  onAdd: (request: DashboardPersonalMemoryActionRequest) => Promise<void>;
}) {
  const [target, setTarget] = useState<"user" | "agent">("user");
  const [content, setContent] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedContent = content.trim();
    if (!normalizedContent) {
      return;
    }
    await onAdd({ action: "add", target, content: normalizedContent });
    setContent("");
  };

  return (
    <form
      aria-label="Add durable memory"
      className="skfiy-dashboard-memory-add-form"
      onSubmit={(event) => void submit(event)}
    >
      <div>
        <strong>Add durable memory</strong>
        <small>Stored locally and included in future Background Agent prompts.</small>
      </div>
      <label>
        <span>Target</span>
        <select
          aria-label="Memory target"
          disabled={isSaving}
          onChange={(event) => setTarget(event.target.value as "user" | "agent")}
          value={target}
        >
          <option value="user">User preference</option>
          <option value="agent">Agent operating note</option>
        </select>
      </label>
      <label>
        <span>Content</span>
        <input
          aria-label="Memory content"
          disabled={isSaving}
          maxLength={500}
          onChange={(event) => setContent(event.target.value)}
          placeholder="A durable preference or operating fact"
          value={content}
        />
      </label>
      <Button isDisabled={isSaving || !content.trim()} type="submit" variant="primary">
        Add memory
      </Button>
    </form>
  );
}

function AssistantProviderSettingsPanel({
  assistant,
  error,
  isLoading
}: {
  assistant: DashboardProviderSettingsAssistant | undefined;
  error: string | null;
  isLoading: boolean;
}) {
  const providers = assistant?.providers ?? [];

  return (
    <Card.Root
      aria-label="Assistant provider health"
      className="skfiy-dashboard-card skfiy-dashboard-assistant-provider-card"
      role="region"
      variant="secondary"
    >
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Assistant settings</Card.Description>
          <Card.Title>Assistant providers</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list" aria-label="Assistant provider settings status">
          <StatusChip tone={readHealthTone(assistant?.health ?? "unknown")}>
            {assistant?.health ?? (isLoading ? "loading settings" : "unknown")}
          </StatusChip>
          <StatusChip tone={assistant?.selectedProvider ? "success" : "warning"}>
            selected {assistant?.selectedProvider ?? "unknown"}
          </StatusChip>
          <StatusChip tone="neutral">timeout {assistant?.timeoutMs ?? 0}ms</StatusChip>
          <StatusChip tone="neutral">last health {formatGeneratedAt(assistant?.lastHealthAt ?? "")}</StatusChip>
        </div>
        {providers.length > 0 ? (
          <div className="skfiy-dashboard-assistant-provider-list">
            {providers.map((provider) => (
              <AssistantProviderStateItem key={provider.id} provider={provider} />
            ))}
          </div>
        ) : (
          <div className="skfiy-dashboard-empty">
            {isLoading ? "Loading assistant provider health." : "Assistant provider health has not been reported."}
          </div>
        )}
        {error && !assistant ? (
          <div className="skfiy-dashboard-error skfiy-dashboard-provider-form-message" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            {error}
          </div>
        ) : null}
      </Card.Content>
    </Card.Root>
  );
}

function AssistantProviderStateItem({
  provider
}: {
  provider: DashboardAssistantProviderStatus;
}) {
  const resolvedBinaryPath = provider.resolvedBinaryPath && provider.resolvedBinaryPath !== provider.binaryPath
    ? provider.resolvedBinaryPath
    : undefined;

  return (
    <div className="skfiy-dashboard-assistant-provider-item">
      <div className="skfiy-dashboard-assistant-provider-heading">
        <div>
          <h3>{provider.label}</h3>
          <span>{provider.id}</span>
        </div>
        <StatusChip tone={provider.selected ? "success" : "neutral"}>
          {provider.selected ? "selected" : "standby"}
        </StatusChip>
      </div>
      <div className="skfiy-dashboard-inline-list">
        <StatusChip tone={readAssistantReadinessTone(provider.readiness)}>
          readiness {provider.readiness}
        </StatusChip>
        <StatusChip tone={provider.configured ? "success" : "warning"}>
          {provider.configured ? "configured" : "unconfigured"}
        </StatusChip>
        <StatusChip tone="neutral">source {provider.binarySource}</StatusChip>
      </div>
      <div className="skfiy-dashboard-key-value">
        <span>Binary</span>
        <strong>{provider.binaryPath ?? "not configured"}</strong>
        {resolvedBinaryPath ? (
          <>
            <span>Resolved</span>
            <strong>{resolvedBinaryPath}</strong>
          </>
        ) : null}
      </div>
      {provider.lastError ? (
        <p className="skfiy-dashboard-muted-message">{provider.lastError}</p>
      ) : null}
    </div>
  );
}

function PlannerProviderSettingsForm({
  error,
  isLoading,
  isSaving,
  notice,
  onSubmit,
  settings
}: {
  error: string | null;
  isLoading: boolean;
  isSaving: boolean;
  notice: string | null;
  onSubmit: (update: DashboardPlannerProviderSettingsUpdate) => Promise<void>;
  settings: DashboardProviderSettingsResponse | null;
}) {
  const planner = settings?.providers.planner;
  const [mode, setMode] = useState<DashboardPlannerProviderMode>("codex-vision");
  const [externalProviderLabel, setExternalProviderLabel] = useState("External CUA");
  const [externalEndpoint, setExternalEndpoint] = useState("");
  const [externalApiKey, setExternalApiKey] = useState("");

  useEffect(() => {
    if (!planner) {
      return;
    }

    setMode(readPlannerProviderMode(planner.mode));
    setExternalProviderLabel(planner.externalProviderLabel || planner.label || "External CUA");
    setExternalEndpoint(readPlannerProviderEndpoint(planner));
    setExternalApiKey("");
  }, [planner]);

  const controlsDisabled = isLoading || isSaving || !planner;
  const apiKeyConfigured = planner?.externalApiKeyConfigured;
  const plannerDetail = planner ? readPlannerProviderSettingsDetail(planner) : undefined;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const apiKey = externalApiKey.trim();
    setExternalApiKey("");

    void onSubmit({
      mode,
      externalProviderLabel: externalProviderLabel.trim(),
      externalEndpoint: externalEndpoint.trim(),
      ...(apiKey.length > 0 ? { externalApiKey: apiKey } : {})
    });
  };

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-provider-settings-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Computer Use advanced</Card.Description>
          <Card.Title>Computer Use Planner settings</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-muted-message">
          Advanced Computer Use tool-layer planner. Not a Background Agent chat provider.
        </p>
        {plannerDetail ? (
          <p className="skfiy-dashboard-muted-message">{plannerDetail}</p>
        ) : null}
        <form
          aria-label="Computer Use Planner settings"
          className="skfiy-dashboard-provider-form"
          onSubmit={handleSubmit}
        >
          <div className="skfiy-dashboard-inline-list" aria-label="Computer Use Planner settings status">
            <StatusChip tone={readHealthTone(planner?.health ?? "unknown")}>
              {planner?.health ?? (isLoading ? "loading settings" : "unknown")}
            </StatusChip>
            <StatusChip tone={apiKeyConfigured ? "success" : apiKeyConfigured === false ? "warning" : "neutral"}>
              {apiKeyConfigured ? "api key configured" : apiKeyConfigured === false ? "api key missing" : "api key unknown"}
            </StatusChip>
          </div>
          <div className="skfiy-dashboard-provider-form-grid">
            <div className="skfiy-dashboard-field">
              <label htmlFor="planner-provider-mode">Mode</label>
              <select
                id="planner-provider-mode"
                disabled={controlsDisabled}
                onChange={(event) => setMode(readPlannerProviderMode(event.target.value))}
                value={mode}
              >
                <option value="codex-vision">codex-vision</option>
                <option value="local-deterministic">local-deterministic</option>
                <option value="external-cua">external-cua</option>
                <option value="disabled">disabled</option>
              </select>
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="planner-provider-label">External provider label</label>
              <input
                id="planner-provider-label"
                disabled={controlsDisabled}
                onChange={(event) => setExternalProviderLabel(event.target.value)}
                required
                type="text"
                value={externalProviderLabel}
              />
            </div>
            <div className="skfiy-dashboard-field skfiy-dashboard-field--wide">
              <label htmlFor="planner-provider-endpoint">Endpoint</label>
              <input
                id="planner-provider-endpoint"
                disabled={controlsDisabled}
                onChange={(event) => setExternalEndpoint(event.target.value)}
                placeholder="https://"
                type="url"
                value={externalEndpoint}
              />
            </div>
            <div className="skfiy-dashboard-field skfiy-dashboard-field--wide">
              <label htmlFor="planner-provider-api-key">API key</label>
              <input
                id="planner-provider-api-key"
                autoComplete="off"
                disabled={controlsDisabled}
                onChange={(event) => setExternalApiKey(event.target.value)}
                placeholder={apiKeyConfigured ? "Configured" : "Missing"}
                type="password"
                value={externalApiKey}
              />
            </div>
          </div>
          {error ? (
            <div className="skfiy-dashboard-error skfiy-dashboard-provider-form-message" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="skfiy-dashboard-empty skfiy-dashboard-provider-form-message" aria-live="polite">
              {notice}
            </div>
          ) : null}
          <div className="skfiy-dashboard-provider-form-actions">
            <button
              className="skfiy-dashboard-button button"
              disabled={controlsDisabled}
              type="submit"
            >
              <Save size={15} aria-hidden="true" />
              {isSaving ? "Saving planner settings" : "Save planner settings"}
            </button>
          </div>
        </form>
      </Card.Content>
    </Card.Root>
  );
}

function ProviderCard({
  provider
}: {
  provider: DashboardProviderSummary;
}) {
  const description = provider.provider
    ? `${provider.provider} · ${provider.mode}`
    : provider.mode;
  const detail = readProviderDetail(provider);

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-provider-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>{description}</Card.Description>
          <Card.Title>{provider.label}</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-provider-summary">
          <span>{detail}</span>
          <StatusChip tone={readHealthTone(provider.health)}>{provider.health}</StatusChip>
        </div>
        {typeof provider.externalApiKeyConfigured === "boolean" ? (
          <div className="skfiy-dashboard-inline-list">
            <StatusChip tone={provider.externalApiKeyConfigured ? "success" : "warning"}>
              {provider.externalApiKeyConfigured ? "api key configured" : "api key missing"}
            </StatusChip>
            {typeof provider.endpointConfigured === "boolean" ? (
              <StatusChip tone={provider.endpointConfigured ? "success" : "warning"}>
                {provider.endpointConfigured ? "endpoint configured" : "endpoint missing"}
              </StatusChip>
            ) : null}
          </div>
        ) : null}
      </Card.Content>
    </Card.Root>
  );
}

function PromptStackCard({ summary }: { summary: DashboardPromptStackSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Background Agent context</Card.Description>
          <Card.Title>{summary.title}</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
          {summary.items.map((item) => (
            <StatusChip key={`${item.label}-${item.value}`} tone={item.tone}>
              {item.label} {item.value}
            </StatusChip>
          ))}
        </div>
        <ul className="skfiy-dashboard-evidence-list" aria-label="Prompt stack blocks">
          {summary.blocks.map((block) => (
            <li key={block.id}>
              <StatusChip tone={block.tone}>{block.value}</StatusChip>
              <strong>{block.label}</strong>
              <span>{block.detail}</span>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function ChromeControlActions({
  chromeControl,
  onRefresh,
  onRunAction
}: {
  chromeControl: DashboardChromeControlState;
  onRefresh: () => Promise<void>;
  onRunAction: (
    request: DashboardChromeControlActionRequest
  ) => Promise<Record<string, unknown>>;
}) {
  const [selector, setSelector] = useState("");
  const [text, setText] = useState("");
  const [dy, setDy] = useState("600");
  const [busyAction, setBusyAction] = useState<DashboardChromeControlActionRequest["action"] | null>(null);
  const [feedback, setFeedback] = useState("");
  const [feedbackTone, setFeedbackTone] = useState<Tone>("neutral");
  const canRun = chromeControl.actionable
    && Boolean(chromeControl.extensionId)
    && Number.isInteger(chromeControl.tabId);
  const canOpenAccessPage = chromeControl.browserContextAccessSteps.some(
    (step) => step.id === "open-skfiy-chrome-popup"
  )
    && Boolean(chromeControl.extensionId)
    && Number.isInteger(chromeControl.tabId);
  const commandHints = useMemo(() => readChromeControlCommandHints(chromeControl), [chromeControl]);

  const launchAction = async (action: DashboardChromeControlActionRequest["action"]) => {
    const requestResult = buildChromeControlActionRequest({
      action,
      chromeControl,
      dy,
      selector,
      text
    });
    if (!requestResult.ok) {
      setFeedbackTone("warning");
      setFeedback(requestResult.message);
      return;
    }

    setBusyAction(action);
    setFeedbackTone("neutral");
    setFeedback(`Running Chrome ${action}...`);
    try {
      const payload = await onRunAction(requestResult.request);
      setFeedbackTone("success");
      setFeedback(formatChromeActionFeedback(action, payload));
      await onRefresh();
    } catch (error) {
      setFeedbackTone("danger");
      setFeedback(readErrorMessage(error));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <form
      aria-label="Chrome control actions"
      className="skfiy-dashboard-control-form"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="skfiy-dashboard-control-fields">
        <div className="skfiy-dashboard-field">
          <label htmlFor="chrome-control-selector">Selector</label>
          <input
            id="chrome-control-selector"
            aria-label="Chrome action selector"
            autoComplete="off"
            onChange={(event) => setSelector(event.target.value)}
            placeholder="#selector"
            spellCheck={false}
            type="text"
            value={selector}
          />
        </div>
        <div className="skfiy-dashboard-field">
          <label htmlFor="chrome-control-fill-text">Text</label>
          <input
            id="chrome-control-fill-text"
            aria-label="Chrome fill text"
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
            placeholder="fill text"
            type="text"
            value={text}
          />
        </div>
        <div className="skfiy-dashboard-field">
          <label htmlFor="chrome-control-scroll-delta">dy</label>
          <input
            id="chrome-control-scroll-delta"
            aria-label="Chrome scroll delta"
            inputMode="numeric"
            onChange={(event) => setDy(event.target.value)}
            type="number"
            value={dy}
          />
        </div>
      </div>
      <div className="skfiy-dashboard-control-actions">
        {canOpenAccessPage ? (
          <button
            className="skfiy-dashboard-button button"
            disabled={busyAction !== null}
            onClick={() => void launchAction("open-popup")}
            type="button"
          >
            <ShieldCheck size={15} aria-hidden="true" />
            {busyAction === "open-popup" ? "Opening access page" : "Open access page"}
          </button>
        ) : null}
        {CHROME_CONTROL_ACTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.action}
              className="skfiy-dashboard-button button"
              disabled={busyAction !== null}
              onClick={() => void launchAction(item.action)}
              type="button"
            >
              <Icon size={15} aria-hidden="true" />
              {busyAction === item.action ? `Running ${item.action}` : item.label}
            </button>
          );
        })}
      </div>
      {chromeControl.actionUnavailableReason ? (
        <p className="skfiy-dashboard-muted-message">{chromeControl.actionUnavailableReason}</p>
      ) : null}
      {commandHints.length > 0 ? (
        <ul className="skfiy-dashboard-evidence-command-list" aria-label="Chrome control command hints">
          {commandHints.map((command) => (
            <li key={command.id}>
              <span>{command.label}</span>
              <code>{command.command}</code>
              <StatusChip tone={command.mutates ? "warning" : "neutral"}>
                {command.mutates ? "mutates" : "read-only"}
              </StatusChip>
            </li>
          ))}
        </ul>
      ) : null}
      <p
        aria-live="polite"
        className="skfiy-dashboard-control-feedback"
        data-tone={feedbackTone}
      >
        {feedback}
      </p>
    </form>
  );
}

function ChromeSetupGuidePanel({ setupGuide }: { setupGuide: DashboardChromeSetupGuideSummary }) {
  return (
    <div className="skfiy-dashboard-control-panel" aria-label="Chrome setup guide" role="region">
      <h4>Chrome setup guide</h4>
      <div className="skfiy-dashboard-key-value">
        <span>Source</span>
        <strong>{setupGuide.source}</strong>
        <span>Native host</span>
        <strong>{setupGuide.nativeHostState}</strong>
        <span>Live connection</span>
        <strong>{setupGuide.liveConnectionState}</strong>
      </div>
      {setupGuide.nextActions.length > 0 ? (
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Chrome setup next actions">
          {setupGuide.nextActions.map((action) => (
            <li key={action}>
              <span>next</span>
              <strong>{action}</strong>
              <small>action</small>
            </li>
          ))}
        </ul>
      ) : null}
      {setupGuide.commands.length > 0 ? (
        <ul className="skfiy-dashboard-evidence-command-list" aria-label="Chrome setup command hints">
          {setupGuide.commands.map((command) => (
            <li key={`${command.id}-${command.command}`}>
              <span>{command.label}</span>
              <code>{command.command}</code>
              <StatusChip tone={command.mutates ? "warning" : "neutral"}>
                {command.mutates ? "mutates" : "read-only"}
              </StatusChip>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ChromeHostPolicyControls({
  chromeControl,
  onLoadPolicy,
  onRefresh,
  onSavePolicyAction
}: {
  chromeControl: DashboardChromeControlState;
  onLoadPolicy: () => Promise<DashboardChromeHostPolicyResponse>;
  onRefresh: () => Promise<void>;
  onSavePolicyAction: (
    request: DashboardChromeHostPolicyActionRequest
  ) => Promise<DashboardChromeHostPolicyResponse>;
}) {
  const [host, setHost] = useState("");
  const [busyAction, setBusyAction] = useState<ChromeHostPolicyControlAction | null>(null);
  const [feedback, setFeedback] = useState("");
  const [feedbackTone, setFeedbackTone] = useState<Tone>("neutral");
  const currentHost = readChromeHostPolicyCurrentHost(chromeControl);

  const updatePolicy = async (action: ChromeHostPolicyControlAction) => {
    const trimmedHost = host.trim();
    if (action !== "refresh" && action !== "reset" && !trimmedHost) {
      setFeedbackTone("warning");
      setFeedback("Enter a host before setting policy.");
      return;
    }

    setBusyAction(action);
    setFeedbackTone("neutral");
    setFeedback(action === "refresh" ? "Refreshing policy..." : "Updating policy...");
    try {
      if (action === "refresh") {
        await onLoadPolicy();
        setFeedbackTone("success");
        setFeedback("Policy refreshed.");
        await onRefresh();
        return;
      }

      const payload = await onSavePolicyAction(
        action === "reset" ? { action } : { action, host: trimmedHost }
      );
      setFeedbackTone("success");
      setFeedback(formatChromePolicyFeedback(payload));
      await onRefresh();
    } catch (error) {
      setFeedbackTone("danger");
      setFeedback(readErrorMessage(error));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <form
      aria-label="Chrome host policy controls"
      className="skfiy-dashboard-control-form"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="skfiy-dashboard-control-fields skfiy-dashboard-control-fields--policy">
        <div className="skfiy-dashboard-field">
          <label htmlFor="chrome-host-policy-host">Host</label>
          <input
            id="chrome-host-policy-host"
            aria-label="Chrome host policy host"
            autoComplete="off"
            onChange={(event) => setHost(event.target.value)}
            placeholder={chromeControl.host === "No active ordinary page" ? "example.com" : chromeControl.host}
            spellCheck={false}
            type="text"
            value={host}
          />
        </div>
      </div>
      <div className="skfiy-dashboard-control-actions">
        <button
          className="skfiy-dashboard-button button"
          disabled={busyAction !== null || !currentHost}
          onClick={() => {
            if (currentHost) {
              setHost(currentHost);
              setFeedbackTone("neutral");
              setFeedback(`Current host selected: ${currentHost}`);
            }
          }}
          type="button"
        >
          <MousePointer2 size={15} aria-hidden="true" />
          Use current host
        </button>
        {CHROME_HOST_POLICY_ACTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.action}
              className="skfiy-dashboard-button button"
              disabled={busyAction !== null}
              onClick={() => void updatePolicy(item.action)}
              type="button"
            >
              <Icon size={15} aria-hidden="true" />
              {busyAction === item.action ? "Working" : item.label}
            </button>
          );
        })}
      </div>
      <p
        aria-live="polite"
        className="skfiy-dashboard-control-feedback"
        data-tone={feedbackTone}
      >
        {feedback}
      </p>
    </form>
  );
}

function readChromeHostPolicyCurrentHost(
  chromeControl: DashboardChromeControlState
): string | undefined {
  const host = chromeControl.host.trim();
  return host && host !== "No active ordinary page" ? host : undefined;
}

function EvidenceSummaryCard({
  error,
  isLoading,
  onLoad,
  summary
}: {
  error: string | null;
  isLoading: boolean;
  onLoad: () => Promise<void>;
  summary: DashboardEvidenceSummary | null;
}) {
  const tone = readEvidenceSummaryTone(summary?.status.state);

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>Evidence summary</Card.Title>
          <Card.Description>Compact local readiness contract</Card.Description>
        </div>
        <Gauge size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">
          Readiness, plugin, and Chrome bridge lanes grouped for handoff review.
        </p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary ? tone : "neutral"}>
            summary {summary?.status.state ?? "not loaded"}
          </StatusChip>
          {summary ? (
            <>
              <StatusChip tone="neutral">lanes {summary.status.laneCount}</StatusChip>
              <StatusChip tone="success">ready {summary.status.readyLaneCount}</StatusChip>
              <StatusChip tone="warning">attention {summary.status.attentionLaneCount}</StatusChip>
              <StatusChip tone="danger">blocked {summary.status.blockedLaneCount}</StatusChip>
            </>
          ) : null}
        </div>
        <div
          className="skfiy-dashboard-inline-list skfiy-dashboard-operator-actions"
          aria-label="Evidence summary actions"
        >
          <button
            className="skfiy-dashboard-button button"
            disabled={isLoading}
            onClick={() => void onLoad()}
            type="button"
          >
            <RefreshCw size={15} aria-hidden="true" />
            {isLoading ? "Loading summary" : "Load evidence summary"}
          </button>
          <a
            className="skfiy-dashboard-button button"
            href="/api/evidence-summary"
            rel="noreferrer"
            target="_blank"
          >
            <Eye size={14} aria-hidden="true" />
            Evidence summary JSON
          </a>
        </div>
        {summary ? (
          <ul
            aria-label="Evidence summary contract"
            className="skfiy-dashboard-evidence-detail-list"
          >
            <li>
              <span>endpoint</span>
              <strong>{summary.dashboard.endpoint}</strong>
            </li>
            <li>
              <span>token free</span>
              <strong>{summary.outputPolicy?.tokenFree ? "yes" : "unknown"}</strong>
            </li>
            <li>
              <span>source</span>
              <strong>{summary.outputPolicy?.source ?? "unknown"}</strong>
            </li>
          </ul>
        ) : null}
        {summary?.lanes.length ? (
          <ul className="skfiy-dashboard-evidence-list" aria-label="Evidence summary lanes">
            {summary.lanes.map((lane) => (
              <li key={lane.id}>
                <span>{lane.title}</span>
                <strong>{lane.state}</strong>
                <small>{lane.summary}</small>
                {lane.checks.length > 0 ? (
                  <ul
                    aria-label={`Checks for ${lane.title}`}
                    className="skfiy-dashboard-evidence-detail-list"
                  >
                    {lane.checks.map((check) => (
                      <li key={check.id}>
                        <span>{check.label}</span>
                        <strong>{formatEvidenceCheckValue(check.value, check.state)}</strong>
                        <small>{check.stale ? `${check.state} · stale` : check.state}</small>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {lane.nextActions.length > 0 ? (
                  <ul
                    aria-label={`Next actions for ${lane.title}`}
                    className="skfiy-dashboard-evidence-detail-list"
                  >
                    {lane.nextActions.map((action) => (
                      <li key={action}>
                        <span>{action}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {lane.setupGuide ? (
                  <ul
                    aria-label={`Setup guide for ${lane.title}`}
                    className="skfiy-dashboard-evidence-detail-list"
                  >
                    <li>
                      <span>source</span>
                      <strong>{lane.setupGuide.source}</strong>
                    </li>
                    <li>
                      <span>native host</span>
                      <strong>{lane.setupGuide.nativeHostState}</strong>
                    </li>
                    <li>
                      <span>live connection</span>
                      <strong>{lane.setupGuide.liveConnectionState}</strong>
                    </li>
                  </ul>
                ) : null}
                {lane.commands?.length ? (
                  <ul
                    aria-label={`Commands for ${lane.title}`}
                    className="skfiy-dashboard-evidence-command-list"
                  >
                    {lane.commands.map((command) => (
                      <li key={`${command.id}-${command.command}`}>
                        <span>{command.label}</span>
                        <code>{command.command}</code>
                        <StatusChip tone={command.mutates ? "warning" : "neutral"}>
                          {command.mutates ? "mutates" : "read-only"}
                        </StatusChip>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {error ? (
          <p className="skfiy-dashboard-control-feedback" data-tone="danger" role="alert">
            {error}
          </p>
        ) : null}
      </Card.Content>
    </Card.Root>
  );
}

function formatEvidenceCheckValue(
  value: DashboardEvidenceSummary["lanes"][number]["checks"][number]["value"],
  fallback: string
): string {
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    return String(value);
  }
  return value ?? fallback;
}

function readEvidenceSummaryTone(state: DashboardEvidenceSummary["status"]["state"] | undefined): Tone {
  if (state === "ready") {
    return "success";
  }
  if (state === "blocked") {
    return "danger";
  }
  if (state === "needs-evidence") {
    return "warning";
  }
  return "neutral";
}

function SmokeArtifactInventoryCard({
  summary
}: {
  summary: DashboardSmokeArtifactInventory;
}) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Smoke evidence</Card.Description>
          <Card.Title>{summary.title}</Card.Title>
        </div>
        <FileSearch size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Smoke artifact inventory">
          {summary.items.map((item, index) => (
            <li key={`${item.label}-${index}`}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function SmokeArtifactDetailsCard({
  details
}: {
  details: DashboardSmokeArtifactDetail[];
}) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Smoke evidence</Card.Description>
          <Card.Title>Artifact probes</Card.Title>
        </div>
        <CheckCircle2 size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        {details.map((detail) => (
          <div key={detail.id} className="skfiy-dashboard-control-panel">
            <div className="skfiy-dashboard-inline-list">
              <StatusChip tone={detail.tone}>{detail.title}</StatusChip>
              <StatusChip tone={detail.tone}>{detail.value}</StatusChip>
            </div>
            <ul
              aria-label={`${detail.title} artifact details`}
              className="skfiy-dashboard-evidence-detail-list"
            >
              {detail.items.map((item) => (
                <li key={`${detail.id}-${item.label}`}>
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                  <small>{item.tone}</small>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card.Content>
    </Card.Root>
  );
}

function AppReadinessCard({ lane }: { lane: DashboardAppReadinessLane }) {
  const Icon = lane.id === "chrome"
    ? Chrome
    : lane.id === "finder"
      ? Folder
      : Terminal;

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-readiness-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>{lane.source}</Card.Description>
          <Card.Title>{lane.title}</Card.Title>
        </div>
        <Icon size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <StatusRow
          label={lane.title.replace(" readiness", "")}
          tone={lane.tone}
          value={lane.value}
          detail={lane.detail}
        />
      </Card.Content>
    </Card.Root>
  );
}

function AutomationMonitorsCard({
  automation,
  error,
  isSaving,
  notice,
  onRunAutomationMonitorAction
}: {
  automation: DashboardAutomationSummary;
  error: string | null;
  isSaving: boolean;
  notice: string | null;
  onRunAutomationMonitorAction: (
    request: DashboardAutomationMonitorActionRequest
  ) => Promise<void>;
}) {
  const [sessionName, setSessionName] = useState(automation.monitors[0]?.sessionName ?? "");
  const [label, setLabel] = useState(automation.monitors[0]?.label ?? "");
  const [intervalMinutes, setIntervalMinutes] = useState("5");
  const [timeoutSeconds, setTimeoutSeconds] = useState("30");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [retryBackoffSeconds, setRetryBackoffSeconds] = useState("5");
  const [runOnAppResume, setRunOnAppResume] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const feedback = inputError ?? error ?? notice ?? "";
  const feedbackTone: Tone = inputError || error ? "danger" : notice ? "success" : "neutral";

  const submitMonitor = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSessionName = sessionName.trim();
    const intervalMs = readAutomationIntervalMs(intervalMinutes);
    const timeoutMs = readAutomationTimeoutMs(timeoutSeconds);
    const parsedMaxAttempts = readAutomationMaxAttempts(maxAttempts);
    const retryBackoffMs = readAutomationRetryBackoffMs(retryBackoffSeconds);
    if (!trimmedSessionName) {
      setInputError("Enter a tmux session name.");
      return;
    }
    if (intervalMs === undefined) {
      setInputError("Enter a numeric interval.");
      return;
    }
    if (timeoutMs === undefined) {
      setInputError("Enter a timeout between 1 and 300 seconds.");
      return;
    }
    if (parsedMaxAttempts === undefined) {
      setInputError("Enter 1 to 3 total attempts; 1 disables automatic retry.");
      return;
    }
    if (retryBackoffMs === undefined) {
      setInputError("Enter a retry backoff between 1 and 300 seconds.");
      return;
    }

    const editingMonitor = automation.monitors.find((monitor) => monitor.id === editingId);
    setInputError(null);
    void onRunAutomationMonitorAction({
      action: "upsert-tmux",
      ...(editingMonitor ? { monitorId: editingMonitor.id } : {}),
      sessionName: trimmedSessionName,
      label: label.trim() || trimmedSessionName,
      intervalMs,
      timeoutMs,
      maxAttempts: parsedMaxAttempts,
      retryBackoffMs,
      localStateTrigger: runOnAppResume ? "app-resume" : null,
      enabled: editingMonitor?.enabled ?? true
    }).then(() => setEditingId(null));
  };

  const startEditing = (monitor: DashboardAutomationSummary["monitors"][number]) => {
    setEditingId(monitor.id);
    setSessionName(monitor.sessionName ?? "");
    setLabel(monitor.label);
    setIntervalMinutes(String((monitor.intervalMs ?? 300_000) / 60_000));
    setTimeoutSeconds(String(monitor.timeoutMs / 1_000));
    setMaxAttempts(String(monitor.maxAttempts));
    setRetryBackoffSeconds(String(monitor.retryBackoffMs / 1_000));
    setRunOnAppResume(monitor.localStateTrigger === "app-resume");
    setInputError(null);
  };

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-readiness-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>skfiy automation</Card.Description>
          <Card.Title>Automation monitors</Card.Title>
        </div>
        <MonitorCog size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={automation.scheduler.tone}>{automation.scheduler.label}</StatusChip>
          <StatusChip tone={automation.tone}>{automation.activeCount} active</StatusChip>
          <StatusChip tone={automation.attentionCount > 0 ? "warning" : "success"}>
            {automation.attentionCount} attention
          </StatusChip>
          <StatusChip tone={automation.schedulerInactiveCount > 0 ? "warning" : "success"}>
            {automation.schedulerInactiveCount} scheduler inactive
          </StatusChip>
        </div>
        <p className="skfiy-dashboard-muted-message">
          {automation.scheduler.detail}
        </p>
        <form
          aria-label="Automation monitor settings"
          className="skfiy-dashboard-control-form"
          onSubmit={submitMonitor}
        >
          <div className="skfiy-dashboard-control-fields skfiy-dashboard-control-fields--policy">
            <div className="skfiy-dashboard-field">
              <label htmlFor="automation-monitor-session">tmux session</label>
              <input
                id="automation-monitor-session"
                aria-label="Automation tmux session"
                autoComplete="off"
                disabled={isSaving || Boolean(editingId)}
                onChange={(event) => setSessionName(event.target.value)}
                placeholder="money-run-goal"
                spellCheck={false}
                type="text"
                value={sessionName}
              />
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="automation-monitor-label">label</label>
              <input
                id="automation-monitor-label"
                aria-label="Automation monitor label"
                autoComplete="off"
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Goal observer"
                spellCheck={false}
                type="text"
                value={label}
              />
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="automation-monitor-interval">interval minutes</label>
              <input
                id="automation-monitor-interval"
                aria-label="Automation interval minutes"
                inputMode="numeric"
                min="1"
                onChange={(event) => setIntervalMinutes(event.target.value)}
                type="number"
                value={intervalMinutes}
              />
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="automation-monitor-timeout">timeout seconds</label>
              <input
                id="automation-monitor-timeout"
                aria-label="Automation timeout seconds"
                inputMode="numeric"
                max="300"
                min="1"
                onChange={(event) => setTimeoutSeconds(event.target.value)}
                type="number"
                value={timeoutSeconds}
              />
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="automation-monitor-attempts">total attempts</label>
              <input
                id="automation-monitor-attempts"
                aria-label="Automation total attempts"
                inputMode="numeric"
                max="3"
                min="1"
                onChange={(event) => setMaxAttempts(event.target.value)}
                step="1"
                type="number"
                value={maxAttempts}
              />
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="automation-monitor-retry-backoff">retry backoff seconds</label>
              <input
                id="automation-monitor-retry-backoff"
                aria-label="Automation retry backoff seconds"
                inputMode="numeric"
                max="300"
                min="1"
                onChange={(event) => setRetryBackoffSeconds(event.target.value)}
                step="1"
                type="number"
                value={retryBackoffSeconds}
              />
            </div>
          </div>
          <div className="skfiy-dashboard-control-actions">
            <label className="skfiy-dashboard-checkbox-field">
              <input
                aria-label="Run automation after Mac resumes from sleep"
                checked={runOnAppResume}
                disabled={isSaving}
                onChange={(event) => setRunOnAppResume(event.target.checked)}
                type="checkbox"
              />
              <span>Run after Mac resumes from sleep</span>
            </label>
            <button
              className="skfiy-dashboard-button button"
              disabled={isSaving}
              type="submit"
            >
              <MonitorCog size={15} aria-hidden="true" />
              {isSaving ? "Working" : editingId ? "Save monitor" : "Monitor tmux session"}
            </button>
          </div>
        </form>
        <div className="skfiy-dashboard-automation-preview" aria-label="Automation definition preview">
          <strong>Definition preview</strong>
          <span>target tmux session {sessionName.trim() || "not selected"}</span>
          <span>manual + scheduled trigger · every {intervalMinutes || "?"}m</span>
          <span>Read-only tmux supervision; no session mutation.</span>
          <span>No macOS permissions requested · approval not required</span>
          <span>timeout {timeoutSeconds || "?"}s · verifies session, windows, panes, and bounded recent output</span>
          <span>{maxAttempts || "?"} total attempt{maxAttempts === "1" ? "" : "s"} · retry backoff {retryBackoffSeconds || "?"}s</span>
          <span>local-state trigger · {runOnAppResume ? "after Mac resumes from sleep" : "off"}</span>
        </div>
        {automation.monitors.length > 0 ? (
          <ul className="skfiy-dashboard-evidence-list" aria-label="Automation monitors">
            {automation.monitors.map((monitor) => (
              <li key={monitor.id}>
                <StatusChip tone={monitor.tone}>{monitor.status}</StatusChip>
                <div>
                  <strong>{monitor.label}</strong>
                  <span>{monitor.status} · {monitor.cadence}</span>
                  <span>{monitor.detail}</span>
                  <span>
                    session {monitor.observedSession ?? monitor.sessionName ?? "unknown"}
                    {" · "}
                    last result {monitor.lastResult ?? monitor.status}
                    {" · "}
                    mutates session {monitor.mutatesSession ? "yes" : "no"}
                  </span>
                  <span>
                    last check {monitor.lastCheckedAt ?? "never"}
                    {" · "}
                    next check {monitor.nextCheckAt ?? "not scheduled"}
                  </span>
                  <span>
                    {monitor.maxAttempts} total attempt{monitor.maxAttempts === 1 ? "" : "s"}
                    {" · "}
                    retry backoff {monitor.retryBackoffMs / 1_000}s
                  </span>
                  <span>
                    local-state trigger · {monitor.localStateTrigger === "app-resume"
                      ? "after Mac resumes from sleep"
                      : "off"}
                  </span>
                  {monitor.latestRun ? (
                    <div className="skfiy-dashboard-automation-run">
                      <span>
                        run {monitor.latestRun.status} · {monitor.latestRun.trigger} · {monitor.latestRun.timelineEventCount}
                        {monitor.latestRun.timelineEventCount === 1 ? " timeline event" : " timeline events"}
                      </span>
                      <span>step {monitor.latestRun.currentStep}</span>
                      <span>verification {monitor.latestRun.latestVerification ?? "pending"}</span>
                      <span>next {monitor.latestRun.nextAction}</span>
                    </div>
                  ) : null}
                </div>
                <div className="skfiy-dashboard-automation-actions">
                  <button
                    aria-label={`Edit automation monitor: ${monitor.label}`}
                    className="skfiy-dashboard-button button"
                    disabled={isSaving}
                    onClick={() => startEditing(monitor)}
                    type="button"
                  >
                    <Pencil size={15} aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    aria-label={`Run automation monitor: ${monitor.label}`}
                    className="skfiy-dashboard-button button"
                    disabled={isSaving || !monitor.enabled}
                    onClick={() => void onRunAutomationMonitorAction({
                      action: "run-now",
                      monitorId: monitor.id
                    })}
                    type="button"
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                    Run
                  </button>
                  {monitor.latestRun?.status === "running" || monitor.latestRun?.status === "waiting" ? (
                    <button
                      aria-label={`Stop automation monitor run: ${monitor.label}`}
                      className="skfiy-dashboard-button button"
                      disabled={isSaving}
                      onClick={() => void onRunAutomationMonitorAction({
                        action: "stop",
                        monitorId: monitor.id
                      })}
                      type="button"
                    >
                      Stop run
                    </button>
                  ) : null}
                  <button
                    aria-label={`Duplicate automation monitor: ${monitor.label}`}
                    className="skfiy-dashboard-button button"
                    disabled={isSaving}
                    onClick={() => void onRunAutomationMonitorAction({
                      action: "duplicate",
                      monitorId: monitor.id
                    })}
                    type="button"
                  >
                    Duplicate
                  </button>
                  <button
                    aria-label={`${monitor.enabled ? "Pause" : "Resume"} automation monitor: ${monitor.label}`}
                    className="skfiy-dashboard-button button"
                    disabled={isSaving}
                    onClick={() => void onRunAutomationMonitorAction({
                      action: "set-enabled",
                      monitorId: monitor.id,
                      enabled: !monitor.enabled
                    })}
                    type="button"
                  >
                    {monitor.enabled ? "Pause" : "Resume"}
                  </button>
                  <button
                    aria-label={`Delete automation monitor: ${monitor.label}`}
                    className="skfiy-dashboard-button button"
                    disabled={isSaving}
                    onClick={() => void onRunAutomationMonitorAction({
                      action: "delete",
                      monitorId: monitor.id
                    })}
                    type="button"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="skfiy-dashboard-muted-message">
            No skfiy-owned monitors are configured yet.
          </p>
        )}
        <p
          aria-live="polite"
          className="skfiy-dashboard-control-feedback"
          data-tone={feedbackTone}
        >
          {feedback}
        </p>
      </Card.Content>
    </Card.Root>
  );
}

function readAutomationIntervalMs(value: string): number | undefined {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }

  return Math.round(parsed * 60_000);
}

function readAutomationTimeoutMs(value: string): number | undefined {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 300) {
    return undefined;
  }

  return Math.round(parsed * 1_000);
}

function readAutomationMaxAttempts(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 3 ? parsed : undefined;
}

function readAutomationRetryBackoffMs(value: string): number | undefined {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 300) {
    return undefined;
  }

  return Math.round(parsed * 1_000);
}

function readScrollDelta(value: string): number | undefined {
  if (!value.trim()) {
    return 600;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
function formatChromeActionFeedback(
  action: DashboardChromeControlActionRequest["action"],
  payload: Record<string, unknown>
): string {
  const activityEntry = readRecord(payload.activityEntry);
  const title = readPayloadString(activityEntry?.title) ?? `Chrome ${action}`;
  const result = readPayloadString(activityEntry?.result)
    ?? readPayloadString(payload.result)
    ?? "reported";
  const blockerReason = readPayloadString(activityEntry?.blockerReason);
  return blockerReason ? `${title}: ${result} - ${blockerReason}` : `${title}: ${result}`;
}

function formatChromePolicyFeedback(payload: DashboardChromeHostPolicyResponse): string {
  const result = payload.result === "reset" ? "reset" : payload.result ?? "updated";
  return `Policy ${result}.`;
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readPayloadString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function readProviderDetail(provider: DashboardProviderSummary): string {
  if (provider.detail) {
    return provider.detail;
  }
  if (typeof provider.endpointConfigured === "boolean") {
    return provider.endpointConfigured ? "endpoint configured" : "endpoint missing";
  }

  return provider.endpoint ?? provider.binaryPath ?? provider.mode;
}

function readPlannerProviderSettingsDetail(planner: DashboardProviderSettingsPlanner): string {
  if (planner.mode === "disabled") {
    return "Computer Use Planner is disabled.";
  }

  if (planner.mode === "external-cua") {
    if (planner.externalEndpoint && planner.externalApiKeyConfigured) {
      return "External CUA endpoint and API key are configured.";
    }
    if (planner.externalEndpoint) {
      return "External CUA endpoint is configured; API key is missing.";
    }
    return "External CUA endpoint is missing.";
  }

  if (planner.mode === "codex-vision") {
    return "Read-only Codex vision planner is selected for the bounded desktop loop.";
  }

  return "Local deterministic planner is selected for Computer Use.";
}

function StatusRow({
  detail,
  icon,
  label,
  tone,
  value
}: {
  detail?: string;
  icon?: ReactNode;
  label: string;
  tone: Tone;
  value: string;
}) {
  return (
    <div className="skfiy-dashboard-status-row">
      <div className="skfiy-dashboard-status-row-icon" data-tone={tone} aria-hidden="true">
        {icon ?? <CircleForTone tone={tone} />}
      </div>
      <div>
        <strong>{label}</strong>
        {detail ? <span>{detail}</span> : null}
      </div>
      <StatusChip tone={tone}>{value}</StatusChip>
    </div>
  );
}

function ActivityCount({ label, value }: { label: string; value?: number }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value ?? 0}</strong>
    </div>
  );
}

function RouteOutcomeCard({ outcome }: { outcome: DashboardRouteOutcome }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>Route outcome</Card.Title>
          <Card.Description>{outcome.source}</Card.Description>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">
          <strong>{outcome.title}</strong>
          <span> {outcome.detail}</span>
        </p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={outcome.tone}>{outcome.value}</StatusChip>
          <StatusChip tone="neutral">state {outcome.state}</StatusChip>
          <StatusChip tone="neutral">route {outcome.routeLabel}</StatusChip>
          {outcome.denialKind ? (
            <StatusChip tone="neutral">denial {outcome.denialKind}</StatusChip>
          ) : null}
          {outcome.policyKind ? (
            <StatusChip tone="neutral">policy {outcome.policyKind}</StatusChip>
          ) : null}
        </div>
      </Card.Content>
    </Card.Root>
  );
}

function LatestSignalCard({ signal }: { signal: DashboardLatestTaskSignal }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{signal.title}</Card.Title>
          <Card.Description>{signal.source}</Card.Description>
        </div>
        <CircleForTone tone={signal.tone} />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{signal.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={signal.tone}>{signal.value}</StatusChip>
        </div>
      </Card.Content>
    </Card.Root>
  );
}

function RuntimeEvidenceCard({ evidence }: { evidence: DashboardRuntimeEvidenceSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{evidence.title}</Card.Title>
          <Card.Description>Smoke and replay proof</Card.Description>
        </div>
        <Activity size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{evidence.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={evidence.tone}>{evidence.value}</StatusChip>
        </div>
      </Card.Content>
    </Card.Root>
  );
}

function OperatorEvidenceCard({
  error,
  isLoading,
  onLoad,
  payload,
  summary
}: {
  error: string | null;
  isLoading: boolean;
  onLoad: () => Promise<void>;
  payload: DashboardOperatorEvidencePayload | null;
  summary: DashboardOperatorEvidenceSummary;
}) {
  const loadedItems = payload ? readOperatorEvidencePayloadItems(payload) : [];
  const status = readRecord(payload?.status);
  const loadedState = readPayloadString(status?.state);

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Read-only dashboard evidence payload</Card.Description>
        </div>
        <Eye size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
          <StatusChip tone={payload ? readEvidenceSummaryTone(loadedState) : "neutral"}>
            loaded {loadedState ?? "not loaded"}
          </StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Operator evidence details">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
        <div className="skfiy-dashboard-inline-list skfiy-dashboard-operator-actions" aria-label="Operator evidence actions">
          <button
            className="skfiy-dashboard-button button"
            disabled={isLoading}
            onClick={() => void onLoad()}
            type="button"
          >
            <RefreshCw size={15} aria-hidden="true" />
            {isLoading ? "Loading evidence" : "Load operator evidence"}
          </button>
          <a
            className="skfiy-dashboard-button button"
            href="/api/operator-evidence"
            rel="noreferrer"
            target="_blank"
          >
            <Eye size={14} aria-hidden="true" />
            Operator evidence JSON
          </a>
        </div>
        {loadedItems.length > 0 ? (
          <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Loaded operator evidence status">
            {loadedItems.map((item) => (
              <li key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <small>{item.tone}</small>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? (
          <p className="skfiy-dashboard-control-feedback" data-tone="danger" role="alert">
            {error}
          </p>
        ) : null}
      </Card.Content>
    </Card.Root>
  );
}

function readOperatorEvidencePayloadItems(
  payload: DashboardOperatorEvidencePayload
): DashboardStatusItem[] {
  const status = readRecord(payload.status) ?? {};
  return [
    createOperatorEvidenceItem("endpoint", "/api/operator-evidence"),
    createOperatorEvidenceItem("generated", payload.generatedAt),
    createOperatorEvidenceItem("token free", payload.outputPolicy?.tokenFree ? "yes" : "unknown", payload.outputPolicy?.tokenFree ? "success" : "neutral"),
    createOperatorEvidenceItem("source", payload.outputPolicy?.source),
    createOperatorEvidenceItem("state", status.state, readEvidenceSummaryTone(readPayloadString(status.state))),
    createOperatorEvidenceItem("current turn", status.currentTurnState),
    createOperatorEvidenceItem("route outcome", status.routeOutcomeKind),
    createOperatorEvidenceItem("route state", status.routeOutcomeState),
    createOperatorEvidenceItem("route", status.routeOutcomeRouteLabel),
    createOperatorEvidenceItem("denial", status.routeOutcomeDenialKind),
    createOperatorEvidenceItem("policy", status.routeOutcomePolicyKind),
    createOperatorEvidenceItem("readiness", status.readinessState),
    createOperatorEvidenceItem("alerts", status.alertCount),
    createOperatorEvidenceItem("smoke artifacts", status.smokeArtifactCount)
  ].filter((item): item is DashboardStatusItem => Boolean(item));
}

function createOperatorEvidenceItem(
  label: string,
  value: unknown,
  tone: Tone = "neutral"
): DashboardStatusItem | undefined {
  const formatted = formatOperatorEvidenceValue(value);
  return formatted ? { label, value: formatted, tone } : undefined;
}

function formatOperatorEvidenceValue(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value.trim().length > 0 ? value : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return undefined;
}

function RuntimeSnapshotDetailsCard({ details }: { details: DashboardRuntimeSnapshotDetail[] }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>Runtime snapshots</Card.Title>
          <Card.Description>Current turn and replay freshness</Card.Description>
        </div>
        <History size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">
          Latest runtime snapshot details from the local operator state.
        </p>
        <ul className="skfiy-dashboard-evidence-list" aria-label="Runtime snapshot panels">
          {details.map((detail) => (
            <li key={detail.id}>
              <span>{detail.title}</span>
              <strong>{detail.value}</strong>
              <small>{detail.id}</small>
              <ul
                aria-label={`${detail.title} details`}
                className="skfiy-dashboard-evidence-detail-list"
              >
                {detail.items.map((item) => (
                  <li key={`${detail.id}-${item.label}`}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                    <small>{item.tone}</small>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function ActivityFeedCard({ summary }: { summary: DashboardActivityFeedSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Recent actions and replay</Card.Description>
        </div>
        <MousePointerClick size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Activity feed details">
          {summary.items.map((item, index) => (
            <li key={`${item.label}-${index}`}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function AlertGroupCard({ summary }: { summary: DashboardAlertGroupSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Grouped blocker areas</Card.Description>
        </div>
        <TriangleAlert size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        {summary.groups.length > 0 ? (
          <ul className="skfiy-dashboard-evidence-list" aria-label="Alert groups">
            {summary.groups.map((group) => (
              <li key={group.id}>
                <span>{group.title}</span>
                <strong>{group.value}</strong>
                <small>{group.tone}</small>
                <ul
                  aria-label={`${group.title} alerts`}
                  className="skfiy-dashboard-evidence-detail-list"
                >
                  {group.items.map((item) => (
                    <li key={`${group.id}-${item.label}`}>
                      <span>{item.label}</span>
                      <strong>{item.value}</strong>
                      <small>{item.tone}</small>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="skfiy-dashboard-empty">No dashboard alerts are active.</p>
        )}
      </Card.Content>
    </Card.Root>
  );
}

function ApprovalQueueCard({ summary }: { summary: DashboardApprovalQueueSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Local approval queue</Card.Description>
        </div>
        <ShieldCheck size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        {summary.items.length > 0 ? (
          <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Approval queue details">
            {summary.items.map((item) => (
              <li key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <small>{item.tone}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="skfiy-dashboard-empty">No approval requests are waiting.</p>
        )}
      </Card.Content>
    </Card.Root>
  );
}

function AgentSupervisionCard({ summary }: { summary: DashboardAgentSupervisionSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Read-only Background Agent supervision</Card.Description>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Agent supervision details">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function LongHorizonCard({ summary }: { summary: DashboardLongHorizonSummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-card--wide" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Title>{summary.title}</Card.Title>
          <Card.Description>Read-only money-run supervision</Card.Description>
        </div>
        <Activity size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-message">{summary.detail}</p>
        <div className="skfiy-dashboard-inline-list">
          <StatusChip tone={summary.tone}>{summary.value}</StatusChip>
        </div>
        <ul className="skfiy-dashboard-evidence-detail-list" aria-label="Long-horizon supervision details">
          {summary.items.map((item) => (
            <li key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.tone}</small>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card.Root>
  );
}

function CapabilityCard({ capability }: { capability: DashboardCapabilitySummary }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-capability-card" variant="tertiary">
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-capability-card-heading">
          <h3>{capability.title}</h3>
          <StatusChip tone={capability.tone}>{capability.value}</StatusChip>
        </div>
        <p>{capability.detail}</p>
      </Card.Content>
    </Card.Root>
  );
}

function MetricCard({ item }: { item: { label: string; value: string; tone: Tone } }) {
  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-metric" variant="tertiary">
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-metric-icon" data-tone={item.tone}>
          {item.tone === "success" ? (
            <ShieldCheck size={17} aria-hidden="true" />
          ) : item.tone === "warning" ? (
            <TriangleAlert size={17} aria-hidden="true" />
          ) : (
            <Gauge size={17} aria-hidden="true" />
          )}
        </div>
        <div>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      </Card.Content>
    </Card.Root>
  );
}

function CircleForTone({ tone }: { tone: Tone }) {
  return tone === "success" ? (
    <CheckCircle2 size={16} aria-hidden="true" />
  ) : tone === "danger" || tone === "warning" ? (
    <TriangleAlert size={16} aria-hidden="true" />
  ) : (
    <Gauge size={16} aria-hidden="true" />
  );
}

function DashboardLoading() {
  return (
    <div className="skfiy-dashboard-content" aria-busy="true" aria-label="Loading dashboard">
      <div className="skfiy-dashboard-grid skfiy-dashboard-grid--three">
        <Skeleton.Root className="skfiy-dashboard-skeleton" animationType="pulse" />
        <Skeleton.Root className="skfiy-dashboard-skeleton" animationType="pulse" />
        <Skeleton.Root className="skfiy-dashboard-skeleton" animationType="pulse" />
      </div>
      <Skeleton.Root className="skfiy-dashboard-skeleton skfiy-dashboard-skeleton--wide" animationType="pulse" />
      <Skeleton.Root className="skfiy-dashboard-skeleton skfiy-dashboard-skeleton--wide" animationType="pulse" />
    </div>
  );
}

function StatusChip({
  ariaLabel,
  children,
  tone
}: {
  ariaLabel?: string;
  children: ReactNode;
  tone: Tone;
}) {
  return (
    <Chip.Root
      aria-label={ariaLabel}
      className="skfiy-dashboard-chip"
      color={readChipColor(tone)}
      data-tone={tone}
      size="sm"
      variant="soft"
    >
      <Chip.Label>{children}</Chip.Label>
    </Chip.Root>
  );
}

function readChipColor(tone: Tone): "default" | "success" | "warning" | "danger" {
  if (tone === "success" || tone === "warning" || tone === "danger") {
    return tone;
  }

  return "default";
}

function readHealthTone(health: string): Tone {
  if (health === "available") {
    return "success";
  }
  if (health === "unavailable") {
    return "danger";
  }

  return "warning";
}

function readAssistantReadinessTone(readiness: string): Tone {
  if (readiness === "chat-ready") {
    return "success";
  }
  if (
    readiness === "unavailable"
    || readiness === "unconfigured"
    || readiness === "auth-or-permission-blocked"
  ) {
    return "danger";
  }

  return "warning";
}

function readPlannerProviderMode(value: unknown): DashboardPlannerProviderMode {
  return value === "codex-vision"
    || value === "local-deterministic"
    || value === "external-cua"
    || value === "disabled"
    ? value
    : "codex-vision";
}

function readPlannerProviderEndpoint(planner: DashboardProviderSettingsPlanner): string {
  return planner.externalEndpoint ?? planner.endpoint ?? "";
}

function readErrorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

function formatGeneratedAt(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "unknown";
  }

  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric"
  }).format(date);
}

function formatDashboardUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.host}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return value.replace(/[?#].*$/u, "") || "unknown";
  }
}
