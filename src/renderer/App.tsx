import {
  CirclePause,
  Copy,
  ExternalLink,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Trash2
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  type FormEvent,
  useMemo,
  type MouseEvent as ReactMouseEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import {
  DEFAULT_PET_SKIN_ID,
  PET_ATLAS,
  getConfiguredPetAtlas,
  isPetAtlasManifest,
  resolvePetAtlas,
  type PetAtlas
} from "./pet-atlas";
import {
  createPetWindowLayoutStyle,
  readPetWindowModeMeasurement,
  type PetWindowLayout
} from "./app-pet-window-layout";
import {
  getAppShellViewModel,
  readAssistantAgentProviderDetail,
  readAssistantAgentReadinessLabel,
  readExternalCuaStatusLabel
} from "./app-view-model";
import {
  BrowserContextSourceControl,
  DesktopPet,
  FirstRunReadinessPanel,
  FinderExecutionReportSummary,
  FinderPlanPreviewSummary,
  LocalReplayViewer,
  PetSkinSettingsPanel,
  TaskControlCard,
  TaskReplay,
  UserDashboardPanel,
  type PetSkinSettingsFeedback
} from "./app-components";
import {
  ConversationAssistantHeader,
  ConversationSessionNavigator,
  ConversationTranscript,
  type ConversationActionState
} from "./app-conversation-components";
import {
  createConversationRetryRequest,
  createEmptyConversationHistorySnapshot,
  readActiveConversationSession
} from "./app-conversation-state";
import {
  createFirstRunReadinessSnapshot,
  type FirstRunReadinessStepId
} from "../shared/first-run-readiness";
import { BROWSER_CONTEXT_SOURCE_FRESHNESS_MS } from "../shared/browser-context-source";
import { getDesktopApi } from "./app-desktop-api";
import {
  appendAssistantConversationSubmission,
  appendAssistantConversationSubmissionFailure,
  createAssistantInputSubmissionTransition,
  createConversationRetryTaskView,
  createInitialTaskView,
  createAssistantSubmissionFailureTaskView,
  createTaskActionFailureView,
  createTaskEventUiTransition,
  createTaskViewFromTaskControl,
  createStopTurnUiTransition,
  createTaskStatusView,
  preserveActiveTaskControlView,
  updateAssistantConversationForTaskEvent,
  updateReplayRecordsForTaskEvent,
  shouldStopCurrentTurnFromKeyboard,
  shouldSubmitAssistantInputFromKeyboard,
  type AssistantConversationMessage,
  type TaskView
} from "./app-task-state";
import {
  INITIAL_PANEL_STATE,
  createPetClickPanelTransition,
  reducePanelState,
  type PanelStateAction
} from "./app-panel-state";
import {
  UNKNOWN_DESKTOP_SESSION_DIAGNOSTICS,
  UNKNOWN_PERMISSIONS,
  createPermissionOnboardingRefreshTransition,
  createUnknownPermissionRefreshState,
} from "./app-permission-state";
import {
  createPetDragState,
  createPetDragMoveTransition,
  isMatchingPetDragPointer,
  readVisiblePetRect,
  shouldStartPetDrag,
  shouldSuppressPetClickAfterDrag,
  type PetDragState
} from "./app-pet-drag-state";
import {
  APP_POLICY_OPTIONS,
  ASSISTANT_AGENT_OPTIONS,
  DEFAULT_APP_POLICY_SETTINGS,
  DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE,
  DEFAULT_PLANNER_PROVIDER_SETTINGS,
  PLANNER_PROVIDER_OPTIONS
} from "./app-settings-state";
import type {
  AppPolicy,
  AppPolicySettings,
  AutomationMonitorRuntime,
  AutomationMonitorSnapshot,
  AssistantAgentMode,
  AssistantAgentSettingsResponse,
  BrowserContextSourceSnapshot,
  ConversationHistorySnapshot,
  DesktopSessionDiagnostics,
  FinderCollisionPolicySelectionInput,
  ObserveAppReplayRecord,
  PermissionSettingsTarget,
  PermissionSummary,
  PlannerProviderMode,
  PlannerProviderSettings,
  PetSkinState,
  StartupWarning,
  TaskApprovalDecisionInput,
  TaskEvent,
  TurnReplay
} from "./app-types";
import type {
  TaskControlRecoveryDescriptor,
  TaskControlSnapshot
} from "../shared/task-control";
import { createTaskControlRecoveryRequest } from "../shared/task-control";
import {
  areTaskControlRecoveryDescriptorsEqual,
  createPreparedTaskRecovery,
  createPreparedTaskRecoveryStage,
  isTaskControlRecoveryDescriptorCurrent,
  reconcilePreparedTaskRecovery,
  reconcilePreparedTaskRecoveryStage,
  releasePreparedTaskRecovery,
  type PreparedTaskRecovery,
  type PreparedTaskRecoveryStage
} from "./app-task-control-recovery";
import {
  PET_LONG_RUNNING_ATTENTION_DELAY_MS,
  createPetAttentionNotice,
  createPetAttentionRequestForTask,
  type PetAttentionNotice,
  type PetAttentionRequest
} from "../shared/pet-attention";

export type {
  AppPolicy,
  AppPolicySettings,
  AssistantAgentMode,
  AssistantAgentProviderReadiness,
  AssistantAgentProviderState,
  AssistantAgentSettings,
  AssistantAgentSettingsResponse,
  ControlledAppPolicyEntry,
  DesktopApi,
  DesktopSessionDiagnosticState,
  DesktopSessionDiagnostics,
  DesktopSessionStatus,
  FinderPlanPreview,
  FinderSelectionResult,
  ManualMode,
  ObserveAppReplayRecord,
  PermissionDiagnostics,
  PermissionSettingsTarget,
  PermissionState,
  PermissionSummary,
  PetWindowMode,
  PlannerProviderMode,
  PlannerProviderSettings,
  RiskLevel,
  RuntimeStatus,
  StartupWarning,
  StartupWarningId,
  TaskEvent,
  TaskStatus,
  TurnReplay,
  TurnTranscript,
  TurnTranscriptOutcome,
  VisiblePetRect,
  WindowBounds
} from "./app-types";

type TaskControlFocusTarget =
  | "approve"
  | "composer"
  | "finder-policy"
  | "readiness"
  | "replay"
  | "stop"
  | "terminal";

interface TaskControlFocusRequest {
  origin: Element | null;
  target: TaskControlFocusTarget;
}

interface PendingTaskControlRecoveryPreparation {
  composerDraft: string;
  descriptor: TaskControlRecoveryDescriptor;
  focusOrigin: Element | null;
  revision: number;
}

interface PendingTaskControlRecoveryDispatch {
  descriptor: TaskControlRecoveryDescriptor;
  revision: number;
}

const EMPTY_AUTOMATION_MONITOR_SNAPSHOT: AutomationMonitorSnapshot = {
  schemaVersion: 1,
  generatedAt: new Date(0).toISOString(),
  activeCount: 0,
  attentionCount: 0,
  schedulerInactiveCount: 0,
  scheduler: {
    state: "inactive",
    scope: "app-process",
    owner: "skfiy",
    activeTimerCount: 0,
    mutatesSession: false,
    reason: "Open skfiy to resume interval checks."
  },
  monitors: []
};

export default function App() {
  const api = useMemo(getDesktopApi, []);
  const [petAtlas, setPetAtlas] = useState<PetAtlas>(() => getConfiguredPetAtlas());
  const [installedPetAtlas, setInstalledPetAtlas] = useState<PetAtlas | null>(null);
  const [previewPetAtlas, setPreviewPetAtlas] = useState<PetAtlas | null>(null);
  const [petSkinBusy, setPetSkinBusy] = useState(false);
  const [petSkinFeedback, setPetSkinFeedback] = useState<PetSkinSettingsFeedback | null>(null);
  const [panelState, setPanelState] = useState(INITIAL_PANEL_STATE);
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantInputSubmitting, setAssistantInputSubmitting] = useState(false);
  const [browserContextSource, setBrowserContextSource] = useState<BrowserContextSourceSnapshot>({
    state: "disconnected",
    tabs: [],
    freshness: { state: "unknown" }
  });
  const [browserContextSourceExpanded, setBrowserContextSourceExpanded] = useState(false);
  const [browserContextSourceBusy, setBrowserContextSourceBusy] = useState(false);
  const [assistantConversation, setAssistantConversation] = useState<AssistantConversationMessage[]>([]);
  const [conversationHistory, setConversationHistory] = useState<ConversationHistorySnapshot>(
    createEmptyConversationHistorySnapshot
  );
  const [conversationHistoryAvailable, setConversationHistoryAvailable] = useState(false);
  const [conversationHistoryLoading, setConversationHistoryLoading] = useState(true);
  const [conversationNavigatorOpen, setConversationNavigatorOpen] = useState(false);
  const [conversationAction, setConversationAction] = useState<ConversationActionState | null>(null);
  const [conversationFeedback, setConversationFeedback] = useState("");
  const [advancedSettingsOpen, setAdvancedSettingsOpen] = useState(false);
  const [firstRunReadiness, setFirstRunReadiness] = useState(() =>
    createFirstRunReadinessSnapshot({})
  );
  const [firstRunReadinessLoaded, setFirstRunReadinessLoaded] = useState(false);
  const [firstRunReadinessLoading, setFirstRunReadinessLoading] = useState(false);
  const [firstRunActionStepId, setFirstRunActionStepId] =
    useState<FirstRunReadinessStepId | null>(null);
  const [permissions, setPermissions] = useState<PermissionSummary>(UNKNOWN_PERMISSIONS);
  const [desktopSessionDiagnostics, setDesktopSessionDiagnostics] =
    useState<DesktopSessionDiagnostics>(UNKNOWN_DESKTOP_SESSION_DIAGNOSTICS);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [startupWarnings, setStartupWarnings] = useState<StartupWarning[]>([]);
  const [appPolicySettings, setAppPolicySettings] = useState<AppPolicySettings>(
    DEFAULT_APP_POLICY_SETTINGS
  );
  const [assistantAgentSettings, setAssistantAgentSettings] =
    useState<AssistantAgentSettingsResponse>(DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE);
  const [plannerProviderSettings, setPlannerProviderSettings] =
    useState<PlannerProviderSettings>(DEFAULT_PLANNER_PROVIDER_SETTINGS);
  const [automationMonitors, setAutomationMonitors] = useState<AutomationMonitorSnapshot>(
    EMPTY_AUTOMATION_MONITOR_SNAPSHOT
  );
  const [automationMonitorsLoading, setAutomationMonitorsLoading] = useState(false);
  const [automationMonitorBusyId, setAutomationMonitorBusyId] = useState<string | null>(null);
  const [automationMonitorFeedback, setAutomationMonitorFeedback] = useState("");
  const [turnReplay, setTurnReplay] = useState<TurnReplay | null>(null);
  const [task, setTask] = useState<TaskView>(() => createInitialTaskView());
  const [petAttentionNotice, setPetAttentionNotice] = useState<PetAttentionNotice | null>(null);
  const [taskControlActionError, setTaskControlActionError] = useState("");
  const [taskControlDecisionPending, setTaskControlDecisionPending] = useState(false);
  const [preparedTaskRecovery, setPreparedTaskRecovery] =
    useState<PreparedTaskRecovery | null>(null);
  const [preparedTaskRecoveryStage, setPreparedTaskRecoveryStage] =
    useState<PreparedTaskRecoveryStage | null>(null);
  const [taskRecoveryPreparationPending, setTaskRecoveryPreparationPending] = useState(false);
  const [taskRecoveryDispatchPending, setTaskRecoveryDispatchPending] = useState(false);
  const [taskRecoveryFeedback, setTaskRecoveryFeedback] = useState("");
  const [taskStopPending, setTaskStopPending] = useState(false);
  const [taskControlFocusRevision, setTaskControlFocusRevision] = useState(0);
  const [replayRecords, setReplayRecords] = useState<ObserveAppReplayRecord[]>([]);
  const assistantInputRef = useRef<HTMLTextAreaElement | null>(null);
  const assistantPanelRef = useRef<HTMLElement | null>(null);
  const firstRunReadinessFocusRef = useRef<HTMLElement | null>(null);
  const replayFocusRef = useRef<HTMLElement | null>(null);
  const taskControlCardRef = useRef<HTMLElement | null>(null);
  const petButtonRef = useRef<HTMLButtonElement | null>(null);
  const petDragRef = useRef<PetDragState | null>(null);
  const petWindowLayoutRevisionRef = useRef(0);
  const assistantInputValueRef = useRef(assistantInput);
  const pendingAssistantPromptRef = useRef<string | null>(null);
  const conversationHistoryAvailableRef = useRef(false);
  const conversationHistoryEventReceivedRef = useRef(false);
  const browserContextSourceEventReceivedRef = useRef(false);
  const browserContextSourceActionPendingRef = useRef(false);
  const browserContextSourceRevisionRef = useRef(0);
  const taskControlEventReceivedRef = useRef(false);
  const taskControlSnapshotRef = useRef<TaskView["taskControl"]>(undefined);
  const petAttentionTaskControlRef = useRef<TaskView["taskControl"]>(task.taskControl);
  const pendingTaskControlDecisionRef = useRef<TaskApprovalDecisionInput | null>(null);
  const pendingTaskControlRecoveryRef =
    useRef<PendingTaskControlRecoveryPreparation | null>(null);
  const pendingTaskControlRecoveryDispatchRef =
    useRef<PendingTaskControlRecoveryDispatch | null>(null);
  const taskRecoveryFeedbackDescriptorRef = useRef<TaskControlRecoveryDescriptor | null>(null);
  const taskControlRecoveryRevisionRef = useRef(0);
  const taskControlFocusRequestRef = useRef<TaskControlFocusRequest | null>(null);
  const taskStopPendingRef = useRef(false);
  const suppressNextPetClickRef = useRef(false);
  const pendingPetSkinPreviewIdRef = useRef<string | null>(null);
  const petSkinInteractionRevisionRef = useRef(0);
  const firstRunReadinessRevisionRef = useRef(0);
  const [petWindowLayout, setPetWindowLayout] = useState<PetWindowLayout>({
    placement: "below-right",
    petOffset: { x: 1, y: 1 },
    windowSize: { width: 90, height: 90 }
  });
  const [petWindowLayoutInvalidation, setPetWindowLayoutInvalidation] = useState(0);
  const { assistantPanelOpen, detailsOpen, permissionOnboardingOpen } = panelState;
  const activeConversationSession = useMemo(
    () => readActiveConversationSession(conversationHistory),
    [conversationHistory]
  );
  const conversationRetrying = conversationAction?.action === "retry";
  assistantInputValueRef.current = assistantInput;

  const transitionPanelState = useCallback((action: PanelStateAction) => {
    setPanelState((state) => reducePanelState(state, action));
  }, []);

  const requestTaskControlFocus = useCallback((target: TaskControlFocusTarget) => {
    taskControlFocusRequestRef.current = {
      origin: document.activeElement,
      target
    };
    setTaskControlFocusRevision((revision) => revision + 1);
  }, []);

  function clearTaskRecoveryFeedback() {
    taskRecoveryFeedbackDescriptorRef.current = null;
    setTaskRecoveryFeedback("");
  }

  const requestTaskControlTransitionFocus = useCallback((
    previous: TaskControlSnapshot | undefined,
    next: TaskControlSnapshot
  ) => {
    const activeElement = document.activeElement;
    const focusIsBody = !activeElement
      || activeElement === document.body
      || activeElement === document.documentElement;
    const focusIsComposer = activeElement === assistantInputRef.current;
    const focusIsTaskControl = Boolean(
      activeElement && taskControlCardRef.current?.contains(activeElement)
    );
    const focusIsDecision = activeElement instanceof Element
      && activeElement.matches(
        '[data-task-control-action="approve"], [data-task-control-action="deny"], [data-finder-collision-cancel], [data-finder-collision-policy]'
      );
    const newExecution = previous?.executionId !== next.executionId;
    const newApproval = next.phase === "approval"
      && next.status === "approval_required"
      && next.approval !== undefined
      && next.plan.approvalRequired
      && next.plan.risk.level !== "blocked"
      && (
        previous?.phase !== "approval"
        || previous.approval?.planId !== next.approval.planId
        || newExecution
      );

    if (
      newApproval
      && (
        focusIsBody
        || focusIsComposer
        || (focusIsTaskControl && (newExecution || previous?.phase === "terminal"))
      )
    ) {
      const finderPreview = next.approval?.finderPlanPreview;
      const needsFinderPolicy = (finderPreview?.collisionCount ?? 0) > 0
        && (finderPreview?.collisionPolicy ?? "cancel") === "cancel";
      requestTaskControlFocus(needsFinderPolicy ? "finder-policy" : "approve");
      return;
    }

    if (
      next.phase === "terminal"
      && (
        (
          previous?.phase !== "terminal"
          && (focusIsBody || focusIsComposer || focusIsTaskControl)
        )
        || (
          previous?.phase === "terminal"
          && focusIsTaskControl
          && haveTaskControlTerminalFocusTargetsChanged(previous, next)
        )
      )
    ) {
      requestTaskControlFocus("terminal");
      return;
    }

    if (
      previous?.phase === "approval"
      && next.phase !== "approval"
      && next.phase !== "terminal"
      && (focusIsBody || focusIsDecision)
    ) {
      requestTaskControlFocus("stop");
    }
  }, [requestTaskControlFocus]);

  const applyPetSkinState = useCallback((state: PetSkinState) => {
    const installedAtlas = isPetAtlasManifest(state.installedSkin)
      ? resolvePetAtlas({
          selectedSkinId: state.installedSkin.slug,
          customManifest: state.installedSkin
        })
      : null;

    setInstalledPetAtlas(installedAtlas);
    setPetAtlas(
      installedAtlas && state.selectedSkinId === installedAtlas.slug
        ? installedAtlas
        : resolvePetAtlas({ selectedSkinId: state.selectedSkinId })
    );
  }, []);

  const applyConversationHistorySnapshot = useCallback((snapshot: ConversationHistorySnapshot) => {
    setConversationHistory(snapshot);
    setConversationHistoryAvailable(true);
    setConversationHistoryLoading(false);
    setAssistantConversation([]);
  }, []);

  const applyBrowserContextSourceSnapshot = useCallback((snapshot: BrowserContextSourceSnapshot) => {
    setBrowserContextSource(snapshot);
  }, []);

  const runBrowserContextSourceAction = useCallback(async (
    operation: () => Promise<BrowserContextSourceSnapshot>
  ) => {
    if (browserContextSourceActionPendingRef.current) return;

    browserContextSourceActionPendingRef.current = true;
    const revision = ++browserContextSourceRevisionRef.current;
    setBrowserContextSourceBusy(true);
    try {
      const snapshot = await operation();
      if (browserContextSourceRevisionRef.current === revision) {
        applyBrowserContextSourceSnapshot(snapshot);
      }
    } catch {
      if (browserContextSourceRevisionRef.current === revision) {
        setBrowserContextSource((current) => ({
          state: "unavailable",
          code: "renderer_action_failed",
          reason: "Browser Context action failed. Refresh and try again.",
          nextAction: "Refresh Browser Context.",
          tabs: current.tabs,
          freshness: { state: "unknown" }
        }));
      }
    } finally {
      browserContextSourceActionPendingRef.current = false;
      setBrowserContextSourceBusy(false);
    }
  }, [applyBrowserContextSourceSnapshot]);

  const refreshConversationHistory = useCallback(async () => {
    try {
      const snapshot = await api.getConversationHistory();
      applyConversationHistorySnapshot(snapshot);
      return snapshot;
    } catch {
      setConversationHistoryLoading(false);
      setConversationFeedback((current) =>
        current || "本地会话历史不可用，已有历史不会被空数据覆盖。"
      );
      return null;
    }
  }, [api, applyConversationHistorySnapshot]);

  useEffect(() => {
    conversationHistoryAvailableRef.current = conversationHistoryAvailable;
  }, [conversationHistoryAvailable]);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = api.onConversationHistoryChanged((snapshot) => {
      if (!cancelled) {
        conversationHistoryEventReceivedRef.current = true;
        applyConversationHistorySnapshot(snapshot);
      }
    });

    void api.getConversationHistory().then((snapshot) => {
      if (!cancelled && !conversationHistoryEventReceivedRef.current) {
        applyConversationHistorySnapshot(snapshot);
      }
    }).catch(() => {
      if (!cancelled) {
        setConversationHistoryLoading(false);
        setConversationFeedback((current) =>
          current || "本地会话历史不可用，已有历史不会被空数据覆盖。"
        );
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [api, applyConversationHistorySnapshot]);

  useEffect(() => {
    let cancelled = false;
    const hydrationRevision = browserContextSourceRevisionRef.current;
    const unsubscribe = api.onBrowserContextSourceChanged((snapshot) => {
      if (cancelled) return;
      browserContextSourceEventReceivedRef.current = true;
      browserContextSourceRevisionRef.current += 1;
      applyBrowserContextSourceSnapshot(snapshot);
    });

    void api.getBrowserContextSource().then((snapshot) => {
      if (
        !cancelled
        && !browserContextSourceEventReceivedRef.current
        && browserContextSourceRevisionRef.current === hydrationRevision
      ) {
        applyBrowserContextSourceSnapshot(snapshot);
      }
    }).catch(() => {
      if (
        !cancelled
        && !browserContextSourceEventReceivedRef.current
        && browserContextSourceRevisionRef.current === hydrationRevision
      ) {
        setBrowserContextSource({
          state: "unavailable",
          code: "renderer_hydration_failed",
          reason: "Browser Context source is unavailable.",
          nextAction: "Refresh Browser Context.",
          tabs: [],
          freshness: { state: "unknown" }
        });
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [api, applyBrowserContextSourceSnapshot]);

  useEffect(() => {
    const observedAt = browserContextSource.freshness.observedAt;
    if (browserContextSource.freshness.state !== "fresh" || !observedAt) {
      return undefined;
    }
    const observedAtMs = Date.parse(observedAt);
    if (!Number.isFinite(observedAtMs)) {
      return undefined;
    }
    const expiresAt = observedAtMs + BROWSER_CONTEXT_SOURCE_FRESHNESS_MS;
    const expire = () => {
      setBrowserContextSource((current) => {
        if (
          current.freshness.state !== "fresh"
          || current.freshness.observedAt !== observedAt
        ) {
          return current;
        }
        return {
          ...current,
          ...(current.state === "ready"
            ? {
                state: "stale" as const,
                code: "context_stale",
                reason: "Browser Context is older than the current-turn freshness window.",
                nextAction: "Refresh the selected Chrome tab before sending this turn."
              }
            : {}),
          freshness: {
            state: "stale",
            observedAt,
            ageMs: Math.max(0, Date.now() - observedAtMs)
          }
        };
      });
    };
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      expire();
      return undefined;
    }
    const timeout = window.setTimeout(expire, remainingMs);
    return () => window.clearTimeout(timeout);
  }, [browserContextSource.freshness.observedAt, browserContextSource.freshness.state]);

  useEffect(() => {
    return api.onTaskEvent((event) => {
      const transition = createTaskEventUiTransition(event, pendingAssistantPromptRef.current);
      const activeTaskControl = taskControlSnapshotRef.current;
      const preserveActiveTaskControl = Boolean(
        activeTaskControl
        && activeTaskControl.phase !== "terminal"
        && !event.taskControl
      );

      taskControlEventReceivedRef.current = true;
      if (event.taskControl) {
        requestTaskControlTransitionFocus(activeTaskControl, event.taskControl);
        taskControlSnapshotRef.current = event.taskControl;
        setTaskControlActionError("");
        const pendingDecision = pendingTaskControlDecisionRef.current;
        const nextApproval = event.taskControl.approval;
        if (
          pendingDecision
          && (
            event.taskControl.phase !== "approval"
            || !nextApproval
            || event.taskControl.executionId !== pendingDecision.executionId
            || nextApproval.planId !== pendingDecision.planId
          )
        ) {
          pendingTaskControlDecisionRef.current = null;
          setTaskControlDecisionPending(false);
        }
        if (event.taskControl.phase === "terminal") {
          taskStopPendingRef.current = false;
          setTaskStopPending(false);
        }
      } else if (
        !preserveActiveTaskControl
        && (
        event.status === "completed"
        || event.status === "denied"
        || event.status === "blocked"
        || event.status === "failed"
        || event.status === "cancelled"
        )
      ) {
        taskControlSnapshotRef.current = undefined;
        pendingTaskControlDecisionRef.current = null;
        taskStopPendingRef.current = false;
        setTaskControlDecisionPending(false);
        setTaskStopPending(false);
      }

      setTask((current) => preserveActiveTaskControlView(current, transition.task));
      setReplayRecords((records) => updateReplayRecordsForTaskEvent(records, event));

      if (transition.clearPendingAssistantPrompt) pendingAssistantPromptRef.current = null;

      if (
        transition.conversationAction !== "none"
        && !conversationHistoryAvailableRef.current
      ) {
        setAssistantConversation((messages) =>
          updateAssistantConversationForTaskEvent(messages, event, transition.conversationAction)
        );
      }

      if (transition.finishAssistantInputSubmitting) setAssistantInputSubmitting(false);

      if (transition.panelAction) {
        transitionPanelState({ type: transition.panelAction });
      }
    });
  }, [api, requestTaskControlTransitionFocus, transitionPanelState]);

  useEffect(() => api.onPetWindowLayoutInvalidated(() => {
    setPetWindowLayoutInvalidation((revision) => revision + 1);
  }), [api]);

  const publishPetAttention = useCallback((request: PetAttentionRequest) => {
    setPetAttentionNotice(createPetAttentionNotice(request));
    void api.notifyPetAttention(request).catch(() => {
      // The in-app announcement remains available when native notifications are unavailable.
    });
  }, [api]);

  useEffect(() => {
    if (!advancedSettingsOpen) {
      return;
    }

    let cancelled = false;
    setAutomationMonitorsLoading(true);
    setAutomationMonitorFeedback("");
    void api.getAutomationMonitors().then((snapshot) => {
      if (!cancelled) {
        setAutomationMonitors(snapshot);
      }
    }).catch(() => {
      if (!cancelled) {
        setAutomationMonitorFeedback("无法读取 Automation monitors。");
      }
    }).finally(() => {
      if (!cancelled) {
        setAutomationMonitorsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [advancedSettingsOpen, api]);

  async function runPetAutomationMonitorAction(
    action: "run" | "stop" | "toggle" | "duplicate" | "delete",
    monitor: AutomationMonitorRuntime
  ) {
    if (
      automationMonitorBusyId
      && !(action === "stop" && automationMonitorBusyId === monitor.id)
    ) {
      return;
    }

    setAutomationMonitorBusyId(monitor.id);
    setAutomationMonitorFeedback("");
    try {
      const snapshot = action === "run"
        ? await api.runAutomationMonitorNow(monitor.id)
        : action === "stop"
          ? await api.stopAutomationMonitorRun(monitor.id)
          : action === "toggle"
            ? await api.setAutomationMonitorEnabled(monitor.id, !monitor.enabled)
            : action === "duplicate"
              ? await api.duplicateAutomationMonitor(monitor.id)
              : await api.deleteAutomationMonitor(monitor.id);
      setAutomationMonitors(snapshot);
      const latestRun = snapshot.monitors.find(
        (candidate) => candidate.id === monitor.id
      )?.runs?.[0];
      setAutomationMonitorFeedback(
        action === "run"
          ? latestRun?.status === "cancelled"
            ? "监控运行已停止。"
            : "监控检查完成。"
          : action === "stop"
            ? "监控运行已停止。"
            : action === "duplicate"
              ? "监控定义已复制，副本保持暂停。"
              : action === "delete"
                ? "监控已删除。"
                : monitor.enabled
                  ? "监控已暂停。"
                  : "监控已恢复。"
      );
    } catch {
      setAutomationMonitorFeedback("Automation monitor 操作失败，请重试。");
    } finally {
      setAutomationMonitorBusyId(null);
    }
  }

  async function savePetAutomationMonitor(input: {
    monitorId?: string;
    sessionName: string;
    label?: string;
    intervalMs: number;
    timeoutMs?: number;
    maxAttempts?: number;
    retryBackoffMs?: number;
    localStateTrigger?: "app-resume" | null;
    enabled?: boolean;
  }): Promise<boolean> {
    if (automationMonitorBusyId) {
      return false;
    }

    setAutomationMonitorBusyId("automation-monitor-definition");
    setAutomationMonitorFeedback("");
    try {
      const snapshot = await api.upsertTmuxMonitor(input);
      setAutomationMonitors(snapshot);
      setAutomationMonitorFeedback(
        input.enabled
          ? "监控定义已保存并启用。"
          : "监控定义已保存，当前保持暂停。"
      );
      return true;
    } catch {
      setAutomationMonitorFeedback("Automation monitor 定义保存失败，请检查输入。");
      return false;
    } finally {
      setAutomationMonitorBusyId(null);
    }
  }

  petAttentionTaskControlRef.current = task.taskControl;

  useEffect(() => {
    const feedbackDescriptor = taskRecoveryFeedbackDescriptorRef.current;
    if (
      feedbackDescriptor
      && !isTaskControlRecoveryDescriptorCurrent(task.taskControl, feedbackDescriptor)
    ) {
      clearTaskRecoveryFeedback();
    }

    const pending = pendingTaskControlRecoveryRef.current;
    if (
      pending
      && !isTaskControlRecoveryDescriptorCurrent(task.taskControl, pending.descriptor)
    ) {
      taskControlRecoveryRevisionRef.current += 1;
      pendingTaskControlRecoveryRef.current = null;
      setTaskRecoveryPreparationPending(false);
      setTaskControlActionError(
        "The recovery source changed before preparation completed. Nothing was applied."
      );
    }

    if (!preparedTaskRecovery) return;
    const reconciliation = reconcilePreparedTaskRecovery(
      preparedTaskRecovery,
      assistantInputValueRef.current,
      task.taskControl
    );
    if (!("stale" in reconciliation)) return;

    setPreparedTaskRecovery(null);
    setAssistantInput(reconciliation.draft);
    clearTaskRecoveryFeedback();
    setConversationFeedback(reconciliation.editedDraftPreserved
      ? "The prepared recovery became stale. Your edited text was preserved and was not sent."
      : "The prepared recovery became stale, so its generated draft was cleared. Nothing was sent.");
  }, [preparedTaskRecovery, task.taskControl]);

  useEffect(() => {
    if (!preparedTaskRecoveryStage) return;
    if (reconcilePreparedTaskRecoveryStage(
      preparedTaskRecoveryStage,
      task.taskControl
    )) {
      return;
    }

    setPreparedTaskRecoveryStage(null);
  }, [preparedTaskRecoveryStage, task.taskControl]);

  useEffect(() => {
    const snapshot = task.taskControl;
    if (!snapshot) {
      setPetAttentionNotice(null);
      return;
    }

    const taskState = {
      executionId: snapshot.executionId,
      phase: snapshot.phase,
      status: snapshot.status
    };
    const immediateRequest = createPetAttentionRequestForTask(taskState);
    if (immediateRequest) {
      publishPetAttention(immediateRequest);
      return;
    }

    if (snapshot.phase === "terminal") {
      setPetAttentionNotice(null);
      return;
    }

    setPetAttentionNotice((current) =>
      current?.executionId === snapshot.executionId && current.kind === "long-running"
        ? current
        : null
    );
  }, [
    publishPetAttention,
    task.taskControl?.executionId,
    task.taskControl?.phase,
    task.taskControl?.status
  ]);

  const longRunningAttentionEligible = task.taskControl?.phase === "waiting"
    || task.taskControl?.phase === "executing"
    || task.taskControl?.phase === "verifying";

  useEffect(() => {
    const executionId = task.taskControl?.executionId;
    if (!executionId || !longRunningAttentionEligible) {
      return;
    }

    const timeout = window.setTimeout(() => {
      const latestSnapshot = petAttentionTaskControlRef.current;
      if (!latestSnapshot || latestSnapshot.executionId !== executionId) return;
      const longRunningRequest = createPetAttentionRequestForTask({
        executionId,
        phase: latestSnapshot.phase,
        status: latestSnapshot.status,
        longRunning: true
      });
      if (longRunningRequest) publishPetAttention(longRunningRequest);
    }, PET_LONG_RUNNING_ATTENTION_DELAY_MS);

    return () => window.clearTimeout(timeout);
  }, [
    longRunningAttentionEligible,
    publishPetAttention,
    task.taskControl?.executionId
  ]);

  useEffect(() => {
    if (
      !assistantInputSubmitting
      && (!task.taskControl || task.taskControl.phase === "terminal")
    ) {
      taskStopPendingRef.current = false;
      setTaskStopPending(false);
    }
  }, [assistantInputSubmitting, task.taskControl]);

  useEffect(() => {
    let cancelled = false;

    void api.getTaskControl().then((snapshot) => {
      if (!cancelled && !taskControlEventReceivedRef.current && snapshot) {
        requestTaskControlTransitionFocus(undefined, snapshot);
        taskControlSnapshotRef.current = snapshot;
        setTask(createTaskViewFromTaskControl(snapshot));
        transitionPanelState({ type: "non-idle-task-event" });
      }
    }).catch(() => {
      // Task Control hydration is optional for older main-process builds.
    });

    return () => {
      cancelled = true;
    };
  }, [api, requestTaskControlTransitionFocus, transitionPanelState]);

  useEffect(() => {
    let cancelled = false;
    const hydrationRevision = petSkinInteractionRevisionRef.current;

    void api.getPetSkinState().then((state) => {
      if (
        !cancelled
        && petSkinInteractionRevisionRef.current === hydrationRevision
      ) {
        applyPetSkinState(state);
      }
    }).catch(() => {
      // A missing skin state should quietly keep the bundled fallback.
    });

    return () => {
      cancelled = true;
    };
  }, [api, applyPetSkinState]);

  useEffect(() => () => {
    const previewId = pendingPetSkinPreviewIdRef.current;
    pendingPetSkinPreviewIdRef.current = null;
    if (previewId) {
      void api.cancelPetSkinImport(previewId).catch(() => {
        // Preview expiry remains a main-process cleanup backstop.
      });
    }
  }, [api]);

  useEffect(() => {
    let cancelled = false;

    void api.getStartupWarnings().then((warnings) => {
      if (!cancelled) {
        setStartupWarnings(warnings);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    let cancelled = false;

    void api.getAppPolicySettings().then((settings) => {
      if (!cancelled) {
        setAppPolicySettings(settings);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    let cancelled = false;

    void api.getPlannerProviderSettings().then((settings) => {
      if (!cancelled) {
        setPlannerProviderSettings(settings);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [api]);

  const refreshAssistantAgentSettings = useCallback(async () => {
    try {
      setAssistantAgentSettings(await api.getAssistantAgentSettings());
    } catch {
      setAssistantAgentSettings(DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE);
    }
  }, [api]);

  useEffect(() => {
    void refreshAssistantAgentSettings();
  }, [refreshAssistantAgentSettings]);

  const refreshPermissions = useCallback(async () => {
    setPermissionsLoading(true);

    try {
      const [nextPermissions, nextDesktopSessionDiagnostics] = await Promise.all([
        api.getPermissions(),
        api.getDesktopSessionDiagnostics()
      ]);
      setPermissions(nextPermissions);
      setDesktopSessionDiagnostics(nextDesktopSessionDiagnostics);
      return nextPermissions;
    } catch {
      const fallbackState = createUnknownPermissionRefreshState();
      setPermissions(fallbackState.permissions);
      setDesktopSessionDiagnostics(fallbackState.desktopSessionDiagnostics);
      return fallbackState.permissions;
    } finally {
      setPermissionsLoading(false);
    }
  }, [api]);

  const refreshFirstRunReadiness = useCallback(async () => {
    const revision = ++firstRunReadinessRevisionRef.current;
    setFirstRunActionStepId(null);
    setFirstRunReadinessLoading(true);
    try {
      const snapshot = await api.getFirstRunReadiness();
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunReadiness(snapshot);
      }
    } catch {
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunReadiness(createFirstRunReadinessSnapshot({}));
      }
    } finally {
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunReadinessLoaded(true);
        setFirstRunReadinessLoading(false);
      }
    }
  }, [api]);

  const refreshTurnReplay = useCallback(async () => {
    try {
      setTurnReplay(await api.getTurnReplay());
    } catch {
      setTurnReplay(null);
    }
  }, [api]);

  const refreshDashboardStatus = useCallback(() => {
    void refreshAssistantAgentSettings();
    void refreshFirstRunReadiness();
    void refreshPermissions();
    void refreshTurnReplay();
  }, [
    refreshAssistantAgentSettings,
    refreshFirstRunReadiness,
    refreshPermissions,
    refreshTurnReplay
  ]);

  useEffect(() => {
    if (assistantPanelOpen && !conversationNavigatorOpen) {
      assistantInputRef.current?.focus();
    } else if (!assistantPanelOpen) {
      setConversationNavigatorOpen(false);
      setBrowserContextSourceExpanded(false);
    }
  }, [assistantPanelOpen, conversationNavigatorOpen]);

  useEffect(() => {
    if (detailsOpen) {
      void refreshAssistantAgentSettings();
      void refreshFirstRunReadiness();
      void refreshPermissions();
      void refreshTurnReplay();
    } else {
      setAdvancedSettingsOpen(false);
    }
  }, [
    detailsOpen,
    refreshAssistantAgentSettings,
    refreshFirstRunReadiness,
    refreshPermissions,
    refreshTurnReplay
  ]);

  const stopCurrentTurn = useCallback(async () => {
    if (taskStopPendingRef.current) {
      return;
    }

    if (task.taskControl && task.taskControl.phase !== "terminal") {
      setTaskControlActionError("");
      taskStopPendingRef.current = true;
      setTaskStopPending(true);
      transitionPanelState({ type: "non-idle-task-event" });

      try {
        await api.stopTask();
      } catch {
        taskStopPendingRef.current = false;
        setTaskStopPending(false);
        setTaskControlActionError("Stop request failed. The task state has not changed.");
      }
      return;
    }

    if (assistantInputSubmitting || conversationRetrying) {
      taskStopPendingRef.current = true;
      setTaskStopPending(true);
      try {
        await api.stopTask();
      } catch {
        taskStopPendingRef.current = false;
        setTaskStopPending(false);
        setTask((current) => preserveActiveTaskControlView(
          current,
          createTaskActionFailureView("stop-current-turn")
        ));
      }
      return;
    }

    const transition = createStopTurnUiTransition(task.status);
    if (!transition) {
      return;
    }

    taskStopPendingRef.current = true;
    setTaskStopPending(true);
    transitionPanelState({ type: transition.panelAction });
    setTask((current) => preserveActiveTaskControlView(current, transition.task));

    try {
      await api.stopTask();
    } catch {
      taskStopPendingRef.current = false;
      setTaskStopPending(false);
      setTask((current) => preserveActiveTaskControlView(
        current,
        createTaskActionFailureView("stop-current-turn")
      ));
    }
  }, [
    api,
    assistantInputSubmitting,
    conversationRetrying,
    task.status,
    task.taskControl,
    transitionPanelState
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!shouldStopCurrentTurnFromKeyboard({ key: event.key })) {
        return;
      }

      event.preventDefault();
      if (
        conversationNavigatorOpen
        && !assistantInputSubmitting
        && !conversationRetrying
        && !createStopTurnUiTransition(task.status)
      ) {
        setConversationNavigatorOpen(false);
        window.setTimeout(() => {
          document.querySelector<HTMLElement>('button[aria-label="打开会话导航"]')?.focus();
        }, 0);
        return;
      }
      void stopCurrentTurn();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    assistantInputSubmitting,
    conversationNavigatorOpen,
    conversationRetrying,
    stopCurrentTurn,
    task.status
  ]);

  useEffect(() => {
    if (conversationNavigatorOpen) {
      document.querySelector<HTMLElement>(
        '#skfiy-conversation-navigator [data-conversation-focus="true"]:not(:disabled)'
      )?.focus();
    }
  }, [conversationNavigatorOpen]);

  useEffect(() => {
    return api.onStopTurnHotkey(() => {
      void stopCurrentTurn();
    });
  }, [api, stopCurrentTurn]);

  async function approveTask(input: TaskApprovalDecisionInput) {
    await submitTaskControlDecision("approved", input);
  }

  async function denyTask(input: TaskApprovalDecisionInput) {
    await submitTaskControlDecision("denied", input);
  }

  async function selectFinderCollisionPolicy(input: FinderCollisionPolicySelectionInput) {
    const snapshot = taskControlSnapshotRef.current;
    if (
      !snapshot
      || snapshot.phase !== "approval"
      || snapshot.executionId !== input.executionId
      || snapshot.approval?.planId !== input.planId
      || (snapshot.approval.finderPlanPreview?.collisionCount ?? 0) < 1
    ) {
      setTaskControlActionError("This collision policy is stale and was not sent. Review the current plan.");
      return;
    }
    if (pendingTaskControlDecisionRef.current) return;

    pendingTaskControlDecisionRef.current = {
      executionId: input.executionId,
      planId: input.planId
    };
    setTaskControlDecisionPending(true);
    setTaskControlActionError("");
    try {
      await api.selectFinderCollisionPolicy(input);
    } catch {
      const pending = pendingTaskControlDecisionRef.current;
      if (pending?.executionId === input.executionId && pending.planId === input.planId) {
        pendingTaskControlDecisionRef.current = null;
        setTaskControlDecisionPending(false);
        setTaskControlActionError("Collision policy preparation failed. The current plan was not changed.");
      }
    }
  }

  async function submitTaskControlDecision(
    decision: "approved" | "denied",
    input: TaskApprovalDecisionInput
  ) {
    const snapshot = taskControlSnapshotRef.current;
    if (
      !snapshot
      || snapshot.phase !== "approval"
      || !snapshot.approval
      || snapshot.executionId !== input.executionId
      || snapshot.approval.planId !== input.planId
    ) {
      setTaskControlActionError("This approval is stale and was not sent. Review the current plan.");
      return;
    }
    if (pendingTaskControlDecisionRef.current) {
      return;
    }

    pendingTaskControlDecisionRef.current = { ...input };
    setTaskControlDecisionPending(true);
    setTaskControlActionError("");

    try {
      if (decision === "approved") {
        await api.approveTask(input);
      } else {
        await api.denyTask(input);
      }
    } catch {
      const pending = pendingTaskControlDecisionRef.current;
      if (pending?.executionId === input.executionId && pending.planId === input.planId) {
        pendingTaskControlDecisionRef.current = null;
        setTaskControlDecisionPending(false);
        setTaskControlActionError(decision === "approved"
          ? "Approval request failed. The plan is still waiting for a decision."
          : "Denial request failed. The plan is still waiting for a decision.");
      }
    }
  }

  function rejectUnboundLegacyApproval() {
    setTask((current) => preserveActiveTaskControlView(
      current,
      createTaskStatusView(
        "failed",
        "审批请求缺少当前 Task Control 计划绑定，未发送审批决定."
      )
    ));
  }

  function cancelPendingTaskRecoveryPreparation() {
    if (!pendingTaskControlRecoveryRef.current) return;
    taskControlRecoveryRevisionRef.current += 1;
    pendingTaskControlRecoveryRef.current = null;
    setTaskRecoveryPreparationPending(false);
  }

  async function recoverTaskControl(descriptor: TaskControlRecoveryDescriptor) {
    const snapshot = taskControlSnapshotRef.current;
    if (!isTaskControlRecoveryDescriptorCurrent(snapshot, descriptor)) {
      clearTaskRecoveryFeedback();
      setTaskControlActionError(
        "This recovery option is stale and was not prepared. Review the current task state."
      );
      return;
    }

    if (descriptor.action === "open_readiness" && descriptor.mode === "navigation") {
      requestTaskControlFocus("readiness");
      setAdvancedSettingsOpen(false);
      transitionPanelState({ type: "open-details" });
      return;
    }

    if (preparedTaskRecovery) {
      requestTaskControlFocus("composer");
      transitionPanelState({ type: "open-assistant" });
      setConversationFeedback(
        "A prepared recovery is already bound. Use it as a new request or clear it first."
      );
      return;
    }

    if (preparedTaskRecoveryStage) {
      setTaskControlActionError(
        "A recovery stage is already prepared. Run it explicitly or wait for the task state to change."
      );
      return;
    }

    if (assistantInput.trim()) {
      requestTaskControlFocus("composer");
      transitionPanelState({ type: "open-assistant" });
      setConversationFeedback("已有草稿，未覆盖。清空或发送后再准备恢复操作。");
      return;
    }

    if (pendingTaskControlRecoveryRef.current) return;

    const revision = ++taskControlRecoveryRevisionRef.current;
    const pending: PendingTaskControlRecoveryPreparation = {
      composerDraft: assistantInputValueRef.current,
      descriptor: { ...descriptor },
      focusOrigin: document.activeElement,
      revision
    };
    pendingTaskControlRecoveryRef.current = pending;
    setTaskRecoveryPreparationPending(true);
    setTaskControlActionError("");
    clearTaskRecoveryFeedback();

    try {
      const result = await api.prepareTaskRecovery(
        createTaskControlRecoveryRequest(descriptor)
      );
      if (pendingTaskControlRecoveryRef.current?.revision !== revision) return;

      const currentSnapshot = taskControlSnapshotRef.current;
      if (!isTaskControlRecoveryDescriptorCurrent(currentSnapshot, descriptor)) {
        setTaskControlActionError(
          "This recovery option became stale and was not prepared. Review the current task state."
        );
        return;
      }
      if (result.state === "rejected") {
        setTaskControlActionError(result.message);
        return;
      }
      if (!areTaskControlRecoveryDescriptorsEqual(result.descriptor, descriptor)) {
        setTaskControlActionError(
          "The prepared recovery did not match the current task and was not applied."
        );
        return;
      }
      if (
        descriptor.mode === "draft_only"
        && assistantInputValueRef.current !== pending.composerDraft
      ) {
        setTaskControlActionError(
          "Composer changed while recovery was being prepared. Your draft was preserved and recovery was not bound."
        );
        return;
      }

      const noActionFeedback = withNoComputerUseActionRan(result.message);
      if (descriptor.mode === "prepare_only") {
        const preparedStage = createPreparedTaskRecoveryStage(result);
        if (!preparedStage) {
          setTaskControlActionError(
            "The prepared recovery did not include a valid stage binding."
          );
          return;
        }
        setPreparedTaskRecoveryStage(preparedStage);
        taskRecoveryFeedbackDescriptorRef.current = { ...descriptor };
        setTaskRecoveryFeedback(noActionFeedback);
        return;
      }

      const prepared = createPreparedTaskRecovery(result);
      if (!prepared) {
        setTaskControlActionError(
          "The prepared recovery did not include the required main-process draft."
        );
        return;
      }

      setPreparedTaskRecovery(prepared);
      setAssistantInput(prepared.generatedDraft);
      setConversationFeedback(noActionFeedback);
      taskRecoveryFeedbackDescriptorRef.current = { ...descriptor };
      setTaskRecoveryFeedback(noActionFeedback);

      const activeElement = document.activeElement;
      const focusCanSafelyMove = !activeElement
        || activeElement === document.body
        || activeElement === document.documentElement
        || activeElement === pending.focusOrigin;
      if (focusCanSafelyMove) {
        requestTaskControlFocus("composer");
        transitionPanelState({ type: "open-assistant" });
      }
    } catch {
      if (pendingTaskControlRecoveryRef.current?.revision === revision) {
        setTaskControlActionError(
          "Recovery preparation failed. The task state has not changed."
        );
      }
    } finally {
      if (pendingTaskControlRecoveryRef.current?.revision === revision) {
        pendingTaskControlRecoveryRef.current = null;
        setTaskRecoveryPreparationPending(false);
      }
    }
  }

  async function dispatchPreparedTaskRecovery(
    descriptor: TaskControlRecoveryDescriptor
  ) {
    const prepared = preparedTaskRecoveryStage;
    const snapshot = taskControlSnapshotRef.current;
    if (
      !prepared
      || !areTaskControlRecoveryDescriptorsEqual(prepared.descriptor, descriptor)
      || !isTaskControlRecoveryDescriptorCurrent(snapshot, descriptor)
    ) {
      setPreparedTaskRecoveryStage(null);
      clearTaskRecoveryFeedback();
      setTaskControlActionError(
        "This prepared recovery is stale and was not dispatched. Review the current task state."
      );
      return;
    }
    if (pendingTaskControlRecoveryDispatchRef.current) return;

    const revision = ++taskControlRecoveryRevisionRef.current;
    pendingTaskControlRecoveryDispatchRef.current = {
      descriptor: { ...descriptor },
      revision
    };
    setTaskRecoveryDispatchPending(true);
    setTaskControlActionError("");

    try {
      const result = await api.dispatchTaskRecovery(prepared.request);
      if (pendingTaskControlRecoveryDispatchRef.current?.revision !== revision) return;
      if (result.state === "rejected") {
        setTaskControlActionError(result.message);
        return;
      }
      if (!areTaskControlRecoveryDescriptorsEqual(result.descriptor, descriptor)) {
        setTaskControlActionError(
          "The dispatched recovery did not match the prepared stage and was not accepted."
        );
        return;
      }

      setPreparedTaskRecoveryStage(null);
      taskRecoveryFeedbackDescriptorRef.current = { ...descriptor };
      setTaskRecoveryFeedback(result.message);
    } catch {
      if (pendingTaskControlRecoveryDispatchRef.current?.revision === revision) {
        setTaskControlActionError(
          "Recovery dispatch failed. No original task mutation was replayed."
        );
      }
    } finally {
      if (pendingTaskControlRecoveryDispatchRef.current?.revision === revision) {
        pendingTaskControlRecoveryDispatchRef.current = null;
        setTaskRecoveryDispatchPending(false);
      }
    }
  }

  function releasePreparedTaskRecoveryBinding(
    intent: "clear_prepared_recovery" | "use_as_new_request"
  ) {
    if (!preparedTaskRecovery) return;
    const release = releasePreparedTaskRecovery(
      preparedTaskRecovery,
      assistantInput,
      intent
    );
    setPreparedTaskRecovery(null);
    setAssistantInput(release.draft);
    clearTaskRecoveryFeedback();
    setConversationFeedback(intent === "use_as_new_request"
      ? "Recovery binding removed. Review the text, then send it as a new request when ready."
      : release.editedDraftPreserved
        ? "Prepared recovery cleared. Your edited text was preserved and was not sent."
        : "Prepared recovery and its generated draft were cleared. Nothing was sent.");
    requestTaskControlFocus("composer");
  }

  function openTaskControlReplay() {
    requestTaskControlFocus("replay");
    setAdvancedSettingsOpen(true);
    transitionPanelState({ type: "open-details" });
    void refreshTurnReplay();
  }

  async function openPermissionSettings(permission: PermissionSettingsTarget) {
    try {
      await api.openPermissionSettings(permission);
      const nextPermissions = await refreshPermissions();
      const transition = createPermissionOnboardingRefreshTransition({
        announceReady: false,
        permissionOnboardingOpen,
        permissions: nextPermissions
      });

      if (transition.closePermissionOnboarding) {
        transitionPanelState({ type: "close-permission-onboarding" });
      }
      await refreshFirstRunReadiness();
    } catch {
      setTask((current) => preserveActiveTaskControlView(
        current,
        createTaskActionFailureView("open-permission-settings")
      ));
    }
  }

  async function refreshPermissionOnboarding() {
    const nextPermissions = await refreshPermissions();
    const transition = createPermissionOnboardingRefreshTransition({
      announceReady: true,
      permissionOnboardingOpen: true,
      permissions: nextPermissions
    });

    if (transition.closePermissionOnboarding) {
      transitionPanelState({ type: "close-permission-onboarding" });
    }

    if (transition.readyTaskMessage) {
      setTask((current) => preserveActiveTaskControlView(
        current,
        createTaskStatusView("idle", transition.readyTaskMessage)
      ));
    }
  }

  async function selectAppPolicy(bundleId: string, policy: AppPolicy) {
    try {
      setAppPolicySettings(await api.setAppPolicy({ bundleId, policy }));
    } catch {
      setTask((current) => preserveActiveTaskControlView(
        current,
        createTaskActionFailureView("set-app-policy")
      ));
    }
  }

  async function selectAssistantAgentMode(mode: AssistantAgentMode) {
    try {
      setAssistantAgentSettings(await api.setAssistantAgentSettings({ mode }));
      await refreshFirstRunReadiness();
    } catch {
      setTask((current) => preserveActiveTaskControlView(
        current,
        createTaskActionFailureView("set-assistant-agent")
      ));
    }
  }

  async function releasePendingPetSkinPreview(): Promise<
    { released: true } | { released: false; message: string }
  > {
    const previewId = pendingPetSkinPreviewIdRef.current;
    if (!previewId) return { released: true };

    try {
      const result = await api.cancelPetSkinImport(previewId);
      if (result.result === "blocked" && result.reason !== "unknown-preview") {
        return { released: false, message: result.message };
      }
      pendingPetSkinPreviewIdRef.current = null;
      return { released: true };
    } catch {
      return {
        released: false,
        message: "无法清理本地预览，请重试取消或关闭 skfiy。"
      };
    }
  }

  async function selectPetSkinCandidate(skinId: string) {
    petSkinInteractionRevisionRef.current += 1;
    const candidate = skinId === DEFAULT_PET_SKIN_ID
      ? PET_ATLAS
      : installedPetAtlas?.slug === skinId
        ? installedPetAtlas
        : null;
    if (!candidate) {
      setPetSkinFeedback({ kind: "error", message: "此皮肤当前不可用。" });
      return;
    }

    setPetSkinBusy(true);
    const release = await releasePendingPetSkinPreview();
    if (!release.released) {
      setPetSkinFeedback({ kind: "error", message: release.message });
      setPetSkinBusy(false);
      return;
    }
    setPreviewPetAtlas(candidate);
    setPetSkinFeedback({ kind: "status", message: "正在预览，尚未应用。" });
    setPetSkinBusy(false);
  }

  async function beginPetSkinImport() {
    petSkinInteractionRevisionRef.current += 1;
    setPetSkinBusy(true);
    setPetSkinFeedback(null);

    try {
      const release = await releasePendingPetSkinPreview();
      if (!release.released) {
        setPetSkinFeedback({ kind: "error", message: release.message });
        return;
      }
      setPreviewPetAtlas(null);

      const result = await api.beginPetSkinImport();
      if (result.result === "cancelled") {
        return;
      }
      if (result.result === "blocked") {
        setPetSkinFeedback({ kind: "error", message: result.message });
        return;
      }
      if (
        !isPetAtlasManifest(result.manifest)
        || result.manifest.source !== "custom-user"
      ) {
        setPetSkinFeedback({
          kind: "error",
          message: "无法验证此皮肤文件，请选择有效的本地图像。"
        });
        void api.cancelPetSkinImport(result.previewId).catch(() => undefined);
        return;
      }

      pendingPetSkinPreviewIdRef.current = result.previewId;
      setPreviewPetAtlas(resolvePetAtlas({
        selectedSkinId: result.manifest.slug,
        customManifest: result.manifest
      }));
      setPetSkinFeedback({ kind: "status", message: "图片验证通过，可先预览再应用。" });
    } catch {
      setPetSkinFeedback({ kind: "error", message: "无法导入皮肤，请稍后重试。" });
    } finally {
      setPetSkinBusy(false);
    }
  }

  async function applyPetSkinPreview() {
    const candidate = previewPetAtlas;
    if (!candidate) return;

    petSkinInteractionRevisionRef.current += 1;
    setPetSkinBusy(true);
    setPetSkinFeedback(null);
    const previewId = pendingPetSkinPreviewIdRef.current;
    pendingPetSkinPreviewIdRef.current = null;
    try {
      const result = previewId
        ? await api.confirmPetSkinImport(previewId)
        : await api.selectPetSkin(candidate.slug);
      if (result.result === "blocked") {
        setPreviewPetAtlas(null);
        setPetSkinFeedback({ kind: "error", message: result.message });
        return;
      }

      applyPetSkinState(result.state);
      setPreviewPetAtlas(null);
      setPetSkinFeedback({ kind: "status", message: `${candidate.displayName} 已应用。` });
    } catch {
      if (previewId) {
        void api.cancelPetSkinImport(previewId).catch(() => undefined);
      }
      setPreviewPetAtlas(null);
      setPetSkinFeedback({ kind: "error", message: "应用皮肤失败，请重新预览。" });
    } finally {
      setPetSkinBusy(false);
    }
  }

  async function cancelPetSkinPreview() {
    petSkinInteractionRevisionRef.current += 1;
    setPetSkinBusy(true);
    try {
      const release = await releasePendingPetSkinPreview();
      if (!release.released) {
        setPetSkinFeedback({ kind: "error", message: release.message });
        return;
      }
      setPreviewPetAtlas(null);
      setPetSkinFeedback({ kind: "status", message: "已取消预览。" });
    } finally {
      setPetSkinBusy(false);
    }
  }

  async function resetPetSkin() {
    petSkinInteractionRevisionRef.current += 1;
    setPetSkinBusy(true);
    setPetSkinFeedback(null);
    try {
      const release = await releasePendingPetSkinPreview();
      if (!release.released) {
        setPetSkinFeedback({ kind: "error", message: release.message });
        return;
      }
      setPreviewPetAtlas(null);
      const result = await api.resetPetSkin();
      if (result.result === "blocked") {
        setPetSkinFeedback({ kind: "error", message: result.message });
        return;
      }
      applyPetSkinState(result.state);
      setPetSkinFeedback({ kind: "status", message: "已恢复默认外观，本地皮肤仍保留。" });
    } catch {
      setPetSkinFeedback({ kind: "error", message: "恢复默认外观失败，请重试。" });
    } finally {
      setPetSkinBusy(false);
    }
  }

  async function testBackgroundAgentReadiness() {
    const revision = ++firstRunReadinessRevisionRef.current;
    setFirstRunActionStepId("background-agent");
    try {
      const snapshot = await api.testBackgroundAgent();
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunReadiness(snapshot);
        setFirstRunReadinessLoaded(true);
      }
    } catch {
      if (revision === firstRunReadinessRevisionRef.current) {
        setTask((current) => preserveActiveTaskControlView(
          current,
          createTaskStatusView("failed", "Background Agent 安全测试失败，请重试.")
        ));
      }
    } finally {
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunActionStepId(null);
        setFirstRunReadinessLoading(false);
      }
    }
  }

  async function testFinderReadiness() {
    const revision = ++firstRunReadinessRevisionRef.current;
    setFirstRunActionStepId("finder-automation");
    try {
      const snapshot = await api.testFinderAutomation();
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunReadiness(snapshot);
        setFirstRunReadinessLoaded(true);
      }
    } catch {
      if (revision === firstRunReadinessRevisionRef.current) {
        setTask((current) => preserveActiveTaskControlView(
          current,
          createTaskStatusView("failed", "Finder Automation 只读测试失败，请重试.")
        ));
      }
    } finally {
      if (revision === firstRunReadinessRevisionRef.current) {
        setFirstRunActionStepId(null);
        setFirstRunReadinessLoading(false);
      }
    }
  }

  async function openFirstRunPermissionSettings(permission: PermissionSettingsTarget) {
    const stepId: FirstRunReadinessStepId = permission === "screen-recording"
      ? "screen-recording"
      : permission === "accessibility"
        ? "accessibility"
        : "finder-automation";
    setFirstRunActionStepId(stepId);
    try {
      await openPermissionSettings(permission);
    } finally {
      setFirstRunActionStepId(null);
    }
  }

  async function selectPlannerProviderMode(mode: PlannerProviderMode) {
    try {
      setPlannerProviderSettings(await api.setPlannerProviderSettings({ mode }));
    } catch {
      setTask((current) => preserveActiveTaskControlView(
        current,
        createTaskActionFailureView("set-planner-provider")
      ));
    }
  }

  async function runConversationSnapshotAction(
    action: ConversationActionState,
    operation: () => Promise<ConversationHistorySnapshot>,
    options: { closeNavigator?: boolean } = {}
  ) {
    setConversationAction(action);
    setConversationFeedback("");
    try {
      applyConversationHistorySnapshot(await operation());
      if (options.closeNavigator) {
        setConversationNavigatorOpen(false);
      }
    } catch {
      setConversationFeedback("会话操作失败，请重试。");
    } finally {
      setConversationAction(null);
    }
  }

  async function startConversationSession() {
    await runConversationSnapshotAction(
      { action: "start" },
      () => api.startConversationSession(),
      { closeNavigator: true }
    );
  }

  async function switchConversationSession(sessionId: string) {
    await runConversationSnapshotAction(
      { action: "switch", sessionId },
      () => api.switchConversationSession(sessionId),
      { closeNavigator: true }
    );
  }

  async function renameConversationSession(sessionId: string, title: string) {
    await runConversationSnapshotAction(
      { action: "rename", sessionId },
      () => api.renameConversationSession({ sessionId, title })
    );
  }

  async function archiveConversationSession(sessionId: string) {
    await runConversationSnapshotAction(
      { action: "archive", sessionId },
      () => api.archiveConversationSession(sessionId)
    );
  }

  async function deleteConversationSession(sessionId: string) {
    await runConversationSnapshotAction(
      { action: "delete", sessionId },
      () => api.deleteConversationSession(sessionId)
    );
  }

  async function restoreConversationSession(sessionId: string) {
    await runConversationSnapshotAction(
      { action: "restore", sessionId },
      () => api.restoreConversationSession(sessionId)
    );
  }

  async function retryConversationTurn(
    session: Parameters<typeof createConversationRetryRequest>[0],
    turn: Parameters<typeof createConversationRetryRequest>[1]
  ) {
    const request = createConversationRetryRequest(
      session,
      turn,
      createConversationRetryRequestId
    );
    if (!request) {
      setConversationFeedback("此轮不能安全重试，避免重复 Computer Use。");
      return;
    }
    if (
      taskControlSnapshotRef.current
      && taskControlSnapshotRef.current.phase !== "terminal"
    ) {
      setConversationFeedback("先完成或停止当前 Computer Use，再安全重试 Background Agent。");
      return;
    }

    setConversationAction({ action: "retry", sessionId: session.id, turnId: turn.id });
    setConversationFeedback("");
    taskControlSnapshotRef.current = undefined;
    pendingTaskControlDecisionRef.current = null;
    setTaskControlDecisionPending(false);
    setTask(createTaskStatusView(
      "planned",
      "Retrying the Background Agent only. Computer Use remains disabled."
    ));
    try {
      const result = await api.retryConversationTurn(request);
      applyConversationHistorySnapshot(result.snapshot);
      setConversationFeedback(result.message);
      setTask(createConversationRetryTaskView(result));
    } catch {
      setConversationFeedback("安全重试失败，请稍后再试。");
      setTask(createTaskStatusView("failed", "Background Agent 安全重试失败。"));
    } finally {
      setConversationAction(null);
    }
  }

  async function submitAssistantInput(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (preparedTaskRecovery) {
      setConversationFeedback(
        "This text is still bound to a prepared recovery. Use it as a new request or clear it first."
      );
      assistantInputRef.current?.focus();
      return;
    }
    const transition = createAssistantInputSubmissionTransition(
      assistantInput,
      assistantInputSubmitting
        || conversationAction?.action === "retry"
        || Boolean(task.taskControl && task.taskControl.phase !== "terminal")
    );

    if (transition.type === "blocked") {
      assistantInputRef.current?.focus();
      return;
    }

    pendingAssistantPromptRef.current = transition.command;
    if (!conversationHistoryAvailable) {
      setAssistantConversation((messages) => appendAssistantConversationSubmission(messages, transition.command));
    }
    setAssistantInputSubmitting(true);
    taskStopPendingRef.current = false;
    setTaskStopPending(false);
    transitionPanelState({ type: transition.panelAction });
    setTask((current) => preserveActiveTaskControlView(current, transition.task));
    setAssistantInput("");

    try {
      await api.runCommand(transition.command, { mode: "active" });
      if (conversationHistoryAvailable) {
        await refreshConversationHistory();
      }
    } catch {
      pendingAssistantPromptRef.current = null;
      if (!conversationHistoryAvailable) {
        setAssistantConversation(appendAssistantConversationSubmissionFailure);
      } else {
        await refreshConversationHistory();
      }
      setTask((current) => preserveActiveTaskControlView(
        current,
        createAssistantSubmissionFailureTaskView()
      ));
    } finally {
      setAssistantInputSubmitting(false);
    }
  }

  function submitAssistantInputFromKeyboard(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (shouldSubmitAssistantInputFromKeyboard({
      key: event.key,
      shiftKey: event.shiftKey
    })) {
      event.preventDefault();
      void submitAssistantInput();
    }
  }

  function startPetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!shouldStartPetDrag({ button: event.button })) {
      return;
    }

    petDragRef.current = createPetDragState({
      pointerId: event.pointerId,
      screenX: event.screenX,
      screenY: event.screenY
    }, readVisiblePetRect(event.currentTarget.getBoundingClientRect()));
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function movePetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = petDragRef.current;

    if (!isMatchingPetDragPointer(drag, event.pointerId)) {
      return;
    }

    const move = createPetDragMoveTransition({
      drag,
      taskStatus: task.status,
      visibleRectOnStart: drag.moved
        ? undefined
        : readVisiblePetRect(event.currentTarget.getBoundingClientRect()),
      pointer: {
        pointerId: event.pointerId,
        screenX: event.screenX,
        screenY: event.screenY
      }
    });

    if (!move) {
      return;
    }

    petDragRef.current = move.nextDrag;

    const dragTransition = move.panelTransition;

    if (dragTransition) {
      const preserveTaskRecovery = Boolean(
        preparedTaskRecovery || pendingTaskControlRecoveryRef.current
      );
      if (pendingTaskControlRecoveryRef.current) {
        cancelPendingTaskRecoveryPreparation();
      }
      if (dragTransition.resetTaskBubble && !preserveTaskRecovery) {
        setTask((current) => preserveActiveTaskControlView(current, createTaskStatusView("idle")));
      }
      if (dragTransition.clearReplayRecords && !preserveTaskRecovery) setReplayRecords([]);
      transitionPanelState(dragTransition.panelAction);
    }

    api.moveWindowBy(move.deltaX, move.deltaY, move.nextDrag.visibleRect);
  }

  function stopPetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = petDragRef.current;

    if (!isMatchingPetDragPointer(drag, event.pointerId)) {
      return;
    }

    event.currentTarget.releasePointerCapture?.(event.pointerId);
    petDragRef.current = null;

    if (shouldSuppressPetClickAfterDrag(drag)) {
      suppressNextPetClickRef.current = true;
      if (panelVisibility.showPanel) {
        setPetWindowLayoutInvalidation((revision) => revision + 1);
      }
    }
  }

  function cancelPetDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = petDragRef.current;

    if (!isMatchingPetDragPointer(drag, event.pointerId)) {
      return;
    }

    event.currentTarget.releasePointerCapture?.(event.pointerId);
    petDragRef.current = null;
    if (drag.moved && panelVisibility.showPanel) {
      setPetWindowLayoutInvalidation((revision) => revision + 1);
    }
  }

  function openAssistantPanelFromPet() {
    const transition = createPetClickPanelTransition({
      suppressNextClick: suppressNextPetClickRef.current,
      taskStatus: task.status
    });

    suppressNextPetClickRef.current = transition.nextSuppressNextClick;

    const preserveTaskRecovery = Boolean(
      preparedTaskRecovery || pendingTaskControlRecoveryRef.current
    );
    if (transition.panelAction && pendingTaskControlRecoveryRef.current) {
      cancelPendingTaskRecoveryPreparation();
    }
    if (transition.resetTaskBubble && !preserveTaskRecovery) {
      setTask((current) => preserveActiveTaskControlView(current, createTaskStatusView("idle")));
    }
    if (transition.clearReplayRecords && !preserveTaskRecovery) setReplayRecords([]);
    if (transition.panelAction) transitionPanelState(transition.panelAction);
  }

  function toggleDetailsFromPet(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    transitionPanelState({ type: "toggle-details" });
  }

  function openDetailsFromPetKeyboard() {
    transitionPanelState({ type: "open-details" });
  }

  useLayoutEffect(() => {
    const request = taskControlFocusRequestRef.current;
    if (!request) {
      return;
    }

    const focusTarget = (() => {
      const card = taskControlCardRef.current;
      switch (request.target) {
        case "approve":
          return card?.querySelector<HTMLElement>('[data-task-control-action="approve"]') ?? null;
        case "composer":
          return assistantInputRef.current;
        case "finder-policy":
          return card?.querySelector<HTMLElement>('[data-finder-collision-policy]:not(:disabled)')
            ?? card?.querySelector<HTMLElement>('[data-finder-collision-cancel]')
            ?? null;
        case "readiness":
          return firstRunReadinessFocusRef.current;
        case "replay":
          return replayFocusRef.current;
        case "stop":
          return card?.querySelector<HTMLElement>('[data-task-control-action="stop"]') ?? null;
        case "terminal":
          return card?.querySelector<HTMLElement>('[data-task-control-action="replay"]')
            ?? card?.querySelector<HTMLElement>('[data-task-control-primary-recovery="true"]')
            ?? card;
      }
    })();

    const activeElement = document.activeElement;
    const focusCanSafelyMove = !activeElement
      || activeElement === document.body
      || activeElement === document.documentElement
      || activeElement === request.origin
      || activeElement === focusTarget;
    if (!focusCanSafelyMove) {
      taskControlFocusRequestRef.current = null;
      return;
    }

    if (!focusTarget || (focusTarget instanceof HTMLButtonElement && focusTarget.disabled)) {
      return;
    }

    focusTarget.focus();
    if (document.activeElement === focusTarget) {
      taskControlFocusRequestRef.current = null;
    }
  }, [
    advancedSettingsOpen,
    assistantPanelOpen,
    detailsOpen,
    firstRunReadinessLoaded,
    task.taskControl?.executionId,
    task.taskControl?.phase,
    task.taskControl?.recoveryActions,
    task.taskControl?.recoveryDescriptors,
    task.taskControl?.replayAvailable,
    task.taskControl?.status,
    taskControlDecisionPending,
    taskControlFocusRevision,
    taskRecoveryPreparationPending,
    taskStopPending
  ]);

  const activeTaskControl = Boolean(task.taskControl && task.taskControl.phase !== "terminal");
  const {
    assistantInputPanel,
    panelVisibility,
    permissionOnboardingDisplayRows,
    permissionPanelViewModel,
    petState,
    plannerProviderDisplay,
    selectedAssistantAgentProvider,
    startupWarning,
    status
  } = getAppShellViewModel({
    assistantAgentSettings,
    assistantInput,
    assistantInputSubmitting: assistantInputSubmitting || conversationRetrying,
    desktopSessionDiagnostics,
    fallbackAssistantAgentProvider: DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE.providers[0],
    panelState,
    permissions,
    permissionsLoading,
    plannerProviderSettings,
    startupWarnings,
    taskStatus: task.status
  });

  useLayoutEffect(() => {
    let disposed = false;
    let requestPending = false;
    let rerunRequested = false;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    const mode = panelVisibility.showPanel ? "expanded" : "compact";
    const panel = panelVisibility.showPanel ? assistantPanelRef.current : null;

    const waitForLayoutPaint = () => new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        window.setTimeout(resolve, 0);
      }
    });

    const requestLayout = async (): Promise<void> => {
      if (requestPending) {
        rerunRequested = true;
        return;
      }

      requestPending = true;
      const revision = ++petWindowLayoutRevisionRef.current;
      const measurement = readPetWindowModeMeasurement(
        petButtonRef.current,
        panel
      );
      const layoutRequest = measurement.visiblePetRect
        ? api.setWindowMode(
            mode,
            measurement.visiblePetRect,
            measurement.panelSize
          )
        : api.setWindowMode(mode);

      try {
        const layout = await layoutRequest;
        if (
          !disposed
          && revision === petWindowLayoutRevisionRef.current
          && layout
        ) {
          setPetWindowLayout(layout);
          await waitForLayoutPaint();
        }
      } catch {
        // Keep the last stable layout when the window IPC is unavailable.
      } finally {
        requestPending = false;
        if (!disposed && rerunRequested) {
          rerunRequested = false;
          void requestLayout();
        }
      }
    };

    void (async () => {
      await requestLayout();
      if (disposed || !panel) return;

      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(() => void requestLayout());
        resizeObserver.observe(panel);
      }
      if (typeof MutationObserver === "function") {
        mutationObserver = new MutationObserver(() => void requestLayout());
        mutationObserver.observe(panel, {
          childList: true,
          characterData: true,
          subtree: true
        });
      }
      await requestLayout();
    })();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [
    api,
    panelVisibility.settingsBubble,
    panelVisibility.showPanel,
    petAtlas.slug,
    petWindowLayoutInvalidation
  ]);

  const visibleTaskRecoveryFeedback = taskRecoveryFeedback
    && taskRecoveryFeedbackDescriptorRef.current
    && isTaskControlRecoveryDescriptorCurrent(
      task.taskControl,
      taskRecoveryFeedbackDescriptorRef.current
    )
    ? taskRecoveryFeedback
    : "";
  const visibleTaskRecoveryPreparationPending = Boolean(
    taskRecoveryPreparationPending
    && pendingTaskControlRecoveryRef.current
    && isTaskControlRecoveryDescriptorCurrent(
      task.taskControl,
      pendingTaskControlRecoveryRef.current.descriptor
    )
  );
  const visiblePreparedTaskRecoveryStage = preparedTaskRecoveryStage
    && isTaskControlRecoveryDescriptorCurrent(
      task.taskControl,
      preparedTaskRecoveryStage.descriptor
    )
    ? preparedTaskRecoveryStage
    : null;
  const taskControlCard = task.taskControl ? (
    <TaskControlCard
      actionError={taskControlActionError}
      approvalDecisionPending={taskControlDecisionPending}
      cardRef={taskControlCardRef}
      onApprove={(input) => void approveTask(input)}
      onDeny={(input) => void denyTask(input)}
      onDispatchRecovery={(descriptor) => void dispatchPreparedTaskRecovery(descriptor)}
      onOpenReplay={openTaskControlReplay}
      onRecover={(descriptor) => void recoverTaskControl(descriptor)}
      onSelectFinderCollisionPolicy={(input) => void selectFinderCollisionPolicy(input)}
      onStop={() => void stopCurrentTurn()}
      recoveryFeedback={visibleTaskRecoveryFeedback}
      preparedRecoveryDescriptor={visiblePreparedTaskRecoveryStage?.descriptor}
      recoveryDispatchPending={taskRecoveryDispatchPending}
      recoveryPreparationPending={visibleTaskRecoveryPreparationPending}
      snapshot={task.taskControl}
      stopPending={taskStopPending}
    />
  ) : null;

  return (
    <main
      className={`pet-stage status-${task.status}${panelVisibility.showPanel ? " panel-open" : ""}`}
      aria-label="skfiy desktop stage"
      data-pet-panel-placement={petWindowLayout.placement}
      style={createPetWindowLayoutStyle(petWindowLayout)}
    >
      <div
        className="status-orb"
        role="status"
        aria-label="Task status"
        aria-live={task.taskControl ? "off" : undefined}
      >
        <strong>{status.label}</strong>
        <span>{status.pulse}</span>
      </div>

      {petAttentionNotice ? (
        <div
          aria-label="skfiy attention"
          aria-live={petAttentionNotice.urgency}
          className="pet-attention-announcement"
          data-attention-kind={petAttentionNotice.kind}
          role="status"
        >
          <strong>{petAttentionNotice.title}</strong>
          <span>{petAttentionNotice.body}</span>
        </div>
      ) : null}

      {panelVisibility.showPanel ? (
        <section
          ref={assistantPanelRef}
          className={`assistant-bubble${panelVisibility.settingsBubble ? " settings-bubble" : ""}`}
          data-panel-preferred-width={panelVisibility.settingsBubble ? 306 : 268}
          aria-label={panelVisibility.bubbleAriaLabel}
        >
          {detailsOpen ? (
            <>
              {taskControlCard}
              <UserDashboardPanel
                appPolicySettings={appPolicySettings}
                desktopSessionDiagnostics={desktopSessionDiagnostics}
                onApprove={rejectUnboundLegacyApproval}
                onDeny={rejectUnboundLegacyApproval}
                onRefresh={refreshDashboardStatus}
                onStop={() => void stopCurrentTurn()}
                permissions={permissions}
                permissionsLoading={permissionsLoading}
                plannerProviderSettings={plannerProviderSettings}
                task={task}
                turnReplay={turnReplay}
              />
              {firstRunReadinessLoaded ? (
                <FirstRunReadinessPanel
                  actionStepId={firstRunActionStepId}
                  focusRef={firstRunReadinessFocusRef}
                  loading={firstRunReadinessLoading}
                  onOpenPermissionSettings={(permission) => {
                    void openFirstRunPermissionSettings(permission);
                  }}
                  onRefresh={() => void refreshFirstRunReadiness()}
                  onTestBackgroundAgent={() => void testBackgroundAgentReadiness()}
                  onTestFinderAutomation={() => void testFinderReadiness()}
                  snapshot={firstRunReadiness}
                />
              ) : (
                <div className="first-run-readiness-loading" role="status">
                  正在检查首次运行就绪状态
                </div>
              )}
              <div className="settings-layout">
                <div className="settings-section-heading">
                  <strong>日常设置</strong>
                  <span>Agent 与应用策略</span>
                </div>
                <div className="settings-grid">
                  <PetSkinSettingsPanel
                    activeAtlas={petAtlas}
                    installedAtlas={installedPetAtlas}
                    previewAtlas={previewPetAtlas}
                    busy={petSkinBusy}
                    feedback={petSkinFeedback}
                    onSelectCandidate={(skinId) => void selectPetSkinCandidate(skinId)}
                    onBeginImport={() => void beginPetSkinImport()}
                    onApplyPreview={() => void applyPetSkinPreview()}
                    onCancelPreview={() => void cancelPetSkinPreview()}
                    onReset={() => void resetPetSkin()}
                  />
                  <div className="app-policy-panel" aria-label="Background Agent 设置">
                    <div className="app-policy-heading">
                      <strong>Background Agent</strong>
                      <span>{selectedAssistantAgentProvider.label}</span>
                    </div>
                    <div className="provider-switch" role="group" aria-label="Background Agent provider">
                      {ASSISTANT_AGENT_OPTIONS.map((option) => (
                        <button
                          type="button"
                          key={option.mode}
                          aria-label={option.aria}
                          aria-pressed={assistantAgentSettings.settings.mode === option.mode}
                          onClick={() => void selectAssistantAgentMode(option.mode)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                    <div className="provider-status-card" aria-label="Background Agent 状态">
                      <strong>{readAssistantAgentReadinessLabel(selectedAssistantAgentProvider.readiness)}</strong>
                      <p>{readAssistantAgentProviderDetail(assistantAgentSettings, selectedAssistantAgentProvider)}</p>
                      {selectedAssistantAgentProvider.lastError ? (
                        <p>{selectedAssistantAgentProvider.lastError}</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="app-policy-panel" aria-label="Computer Use 设置">
                    <div className="app-policy-heading">
                      <strong>应用策略</strong>
                      <span>Computer Use</span>
                    </div>
                    <div className="app-policy-list">
                      {appPolicySettings.apps.map((entry) => (
                        <div className="app-policy-row" key={entry.bundleId}>
                          <span>{entry.name}</span>
                          <div className="app-policy-switch" role="group" aria-label={`${entry.name} policy`}>
                            {APP_POLICY_OPTIONS.map((option) => (
                              <button
                                type="button"
                                key={option.policy}
                                aria-label={`${option.label} ${entry.name}`}
                                aria-pressed={entry.policy === option.policy}
                                onClick={() => void selectAppPolicy(entry.bundleId, option.policy)}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <details
                  className="advanced-panel"
                  aria-label="诊断/高级"
                  open={advancedSettingsOpen}
                  onToggle={(event) => setAdvancedSettingsOpen(event.currentTarget.open)}
                >
                  <summary>
                    <span>
                      <SlidersHorizontal size={13} aria-hidden="true" />
                      诊断/高级
                    </span>
                    <em>回放与 Computer Use Planner</em>
                  </summary>
                  {advancedSettingsOpen ? (
                    <div className="advanced-panel-body">
                    <AutomationMonitorPanel
                      busyId={automationMonitorBusyId}
                      feedback={automationMonitorFeedback}
                      loading={automationMonitorsLoading}
                      onAction={(action, monitor) => void runPetAutomationMonitorAction(action, monitor)}
                      onSave={savePetAutomationMonitor}
                      snapshot={automationMonitors}
                    />
                    <div className="app-policy-panel" aria-label="Computer Use Planner">
                      <div className="app-policy-heading">
                        <strong>Computer Use Planner</strong>
                        <span>{plannerProviderDisplay.settingsHeading}</span>
                      </div>
                      <div className="provider-switch" role="group" aria-label="Computer Use planner">
                        {PLANNER_PROVIDER_OPTIONS.map((option) => (
                          <button
                            type="button"
                            key={option.mode}
                            aria-label={option.aria}
                            aria-pressed={plannerProviderSettings.mode === option.mode}
                            onClick={() => void selectPlannerProviderMode(option.mode)}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                      {plannerProviderDisplay.showExternalStatus ? (
                        <div className="provider-status-card" aria-label="External CUA 连接状态">
                          <strong>{readExternalCuaStatusLabel(plannerProviderSettings)}</strong>
                          <p>在 dashboard 中配置</p>
                        </div>
                      ) : null}
                    </div>
                      <LocalReplayViewer focusRef={replayFocusRef} replay={turnReplay} />
                    </div>
                  ) : null}
                </details>
                <div className="permissions-panel" aria-label="权限">
                  <div className="permissions-heading">
                    <strong>权限</strong>
                    <button type="button" aria-label="刷新权限状态" onClick={() => void refreshPermissions()}>
                      <RefreshCw size={12} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="permissions-list">
                    <div className="permission-row desktop-session-row">
                      <span>桌面会话</span>
                      <strong data-state={permissionPanelViewModel.desktopSession.state}>
                        {permissionPanelViewModel.desktopSession.stateLabel}
                      </strong>
                    </div>
                    {permissionPanelViewModel.desktopSession.showReason ? (
                      <p className="permission-hint" aria-label="桌面会话阻塞原因">
                        {permissionPanelViewModel.desktopSession.reason}
                      </p>
                    ) : null}
                    {permissionPanelViewModel.permissionRows.map((permission) => (
                      <div className="permission-row" key={permission.key}>
                        <span>{permission.label}</span>
                        <strong data-state={permission.state}>{permission.stateLabel}</strong>
                        <button
                          type="button"
                          aria-label={`打开${permission.label}设置`}
                          onClick={() => void openPermissionSettings(permission.settingsTarget)}
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : permissionOnboardingOpen ? (
            <>
              {taskControlCard}
              <p>需要授权</p>
              <div className="permissions-panel" aria-label="缺失权限">
                <div className="permissions-heading">
                  <strong>权限</strong>
                  <button
                    type="button"
                    aria-label="刷新权限状态"
                    onClick={() => void refreshPermissionOnboarding()}
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                  </button>
                </div>
                <div className="permissions-list">
                  {permissionOnboardingDisplayRows.map((permission) => (
                    <div className="permission-row" key={permission.key}>
                      <span>{permission.label}</span>
                      <strong data-state={permission.state}>{permission.stateLabel}</strong>
                      <button
                        type="button"
                        aria-label={`打开${permission.label}设置`}
                        onClick={() => void openPermissionSettings(permission.settingsTarget)}
                      >
                        <ExternalLink size={12} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : assistantPanelOpen ? (
            <div
              className="assistant-input-panel"
              aria-label="skfiy assistant input"
            >
              {taskControlCard}
              <ConversationAssistantHeader
                action={conversationAction}
                activeSession={activeConversationSession}
                historyAvailable={conversationHistoryAvailable}
                navigatorOpen={conversationNavigatorOpen}
                onStartSession={() => void startConversationSession()}
                onToggleNavigator={() => setConversationNavigatorOpen((open) => !open)}
                providerLabel={selectedAssistantAgentProvider.label}
                providerReadiness={selectedAssistantAgentProvider.readiness}
                providerReadinessLabel={readAssistantAgentReadinessLabel(
                  selectedAssistantAgentProvider.readiness
                )}
              />
              <BrowserContextSourceControl
                busy={browserContextSourceBusy
                  || browserContextSource.state === "discovering"
                  || browserContextSource.state === "selecting"}
                disabled={assistantInputSubmitting
                  || conversationRetrying
                  || activeTaskControl
                  || Boolean(preparedTaskRecovery)}
                expanded={browserContextSourceExpanded}
                onClear={() => void runBrowserContextSourceAction(
                  () => api.clearBrowserContextSource()
                )}
                onDisconnect={() => void runBrowserContextSourceAction(
                  () => api.disconnectBrowserContextSource()
                )}
                onPause={() => void runBrowserContextSourceAction(
                  () => api.pauseBrowserContextSource()
                )}
                onRefresh={() => void runBrowserContextSourceAction(
                  () => api.refreshBrowserContextSource()
                )}
                onResume={() => void runBrowserContextSourceAction(
                  () => api.resumeBrowserContextSource()
                )}
                onSelectTab={(tabId) => void runBrowserContextSourceAction(
                  () => api.selectBrowserContextTab(tabId)
                )}
                onToggleExpanded={() => setBrowserContextSourceExpanded((expanded) => !expanded)}
                snapshot={browserContextSource}
              />
              {conversationHistoryLoading && !conversationHistoryAvailable ? (
                <div className="conversation-history-loading" role="status">
                  正在载入本地会话
                </div>
              ) : null}
              {conversationNavigatorOpen && conversationHistoryAvailable ? (
                <ConversationSessionNavigator
                  action={conversationAction}
                  activeSessionId={activeConversationSession?.id}
                  onArchive={(sessionId) => void archiveConversationSession(sessionId)}
                  onDelete={(sessionId) => void deleteConversationSession(sessionId)}
                  onRename={(sessionId, title) => void renameConversationSession(sessionId, title)}
                  onRestore={(sessionId) => void restoreConversationSession(sessionId)}
                  onSwitch={(sessionId) => void switchConversationSession(sessionId)}
                  snapshot={conversationHistory}
                />
              ) : conversationHistoryAvailable ? (
                <ConversationTranscript
                  activeSession={activeConversationSession}
                  busyTurnId={conversationAction?.action === "retry"
                    ? conversationAction.turnId
                    : undefined}
                  onRetry={(session, turn) => void retryConversationTurn(session, turn)}
                />
              ) : assistantConversation.length > 0 ? (
                <div className="assistant-thread" aria-label="skfiy conversation">
                  {assistantConversation.map((message, index) => (
                    <div
                      className="assistant-message"
                      data-role={message.role}
                      data-state={message.state ?? "done"}
                      aria-label={message.role === "user" ? "你发送给 skfiy" : "skfiy 回复"}
                      key={`${message.role}-${index}-${message.text}`}
                    >
                      {message.text}
                    </div>
                  ))}
                </div>
              ) : null}
              <p
                className="conversation-feedback"
                aria-live="polite"
                data-visible={conversationFeedback ? "true" : "false"}
              >
                {conversationFeedback}
              </p>
              {preparedTaskRecovery ? (
                <section
                  className="prepared-task-recovery"
                  aria-label="Prepared Task Control recovery"
                  data-recovery-action={preparedTaskRecovery.descriptor.action}
                >
                  <strong>Prepared recovery · not executed</strong>
                  <p id="skfiy-prepared-task-recovery-note">
                    This draft is bound to the failed {preparedTaskRecovery.descriptor.route} task.
                    Edits are notes only; no Computer Use action has run.
                  </p>
                  <div role="group" aria-label="Prepared recovery controls">
                    <button
                      type="button"
                      onClick={() => releasePreparedTaskRecoveryBinding("use_as_new_request")}
                    >
                      Use as new request
                    </button>
                    <button
                      type="button"
                      onClick={() => releasePreparedTaskRecoveryBinding("clear_prepared_recovery")}
                    >
                      Clear prepared recovery
                    </button>
                  </div>
                </section>
              ) : null}
              <textarea
                ref={assistantInputRef}
                aria-label="Ask skfiy"
                aria-describedby={preparedTaskRecovery
                  ? "skfiy-prepared-task-recovery-note"
                  : undefined}
                value={assistantInput}
                placeholder="Ask skfiy..."
                rows={3}
                disabled={assistantInputSubmitting || conversationRetrying || activeTaskControl}
                onChange={(event) => setAssistantInput(event.currentTarget.value)}
                onKeyDown={submitAssistantInputFromKeyboard}
              />
              <div className="assistant-input-actions">
                <span>{conversationRetrying ? "安全重试中" : assistantInputPanel.statusLabel}</span>
                {(assistantInputSubmitting || conversationRetrying) && !activeTaskControl ? (
                  <button
                    className="assistant-turn-stop"
                    type="button"
                    aria-label={taskStopPending
                      ? "Stopping Background Agent turn"
                      : "Stop Background Agent turn"}
                    disabled={taskStopPending}
                    onClick={() => void stopCurrentTurn()}
                  >
                    <CirclePause size={13} aria-hidden="true" />
                    <span>{taskStopPending ? "Stopping…" : "Stop"}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="发送给 skfiy"
                  disabled={assistantInputPanel.submitDisabled
                    || activeTaskControl
                    || Boolean(preparedTaskRecovery)}
                  onClick={() => void submitAssistantInput()}
                >
                  <Play size={13} aria-hidden="true" />
                  <span>{conversationRetrying ? "重试中" : assistantInputPanel.submitLabel}</span>
                </button>
              </div>
            </div>
          ) : task.taskControl ? (
            <>
              {taskControlCard}
              {task.finderExecutionReport ? (
                <FinderExecutionReportSummary report={task.finderExecutionReport} />
              ) : null}
            </>
          ) : task.status === "approval_required" ? (
            <>
              <p>{task.message}</p>
              {task.finderPlanPreview ? (
                <FinderPlanPreviewSummary preview={task.finderPlanPreview} />
              ) : null}
              <div className="approval-actions">
                <button type="button" aria-label="确认" onClick={rejectUnboundLegacyApproval}>
                  <Play size={14} aria-hidden="true" />
                  <span>确认</span>
                </button>
                <button type="button" aria-label="拒绝" onClick={rejectUnboundLegacyApproval}>
                  <CirclePause size={14} aria-hidden="true" />
                  <span>拒绝</span>
                </button>
              </div>
            </>
          ) : panelVisibility.showStartupWarning && startupWarning ? (
            <div className="startup-warning" aria-label="启动警告">
              <strong>{startupWarning.title}</strong>
              <span>{startupWarning.message}</span>
            </div>
          ) : (
            <>
              <p>{task.message}</p>
              {task.finderExecutionReport ? (
                <FinderExecutionReportSummary report={task.finderExecutionReport} />
              ) : null}
              <TaskReplay records={replayRecords} />
            </>
          )}
        </section>
      ) : null}

      <DesktopPet
        buttonRef={petButtonRef}
        state={petState}
        statusLabel={status.label}
        atlas={petAtlas}
        onClick={openAssistantPanelFromPet}
        onContextMenu={toggleDetailsFromPet}
        onOpenSettingsFromKeyboard={openDetailsFromPetKeyboard}
        onPointerCancel={cancelPetDrag}
        onPointerDown={startPetDrag}
        onPointerMove={movePetDrag}
        onPointerUp={stopPetDrag}
      />
    </main>
  );
}

function AutomationMonitorPanel({
  busyId,
  feedback,
  loading,
  onAction,
  onSave,
  snapshot
}: {
  busyId: string | null;
  feedback: string;
  loading: boolean;
  onAction: (action: "run" | "stop" | "toggle" | "duplicate" | "delete", monitor: AutomationMonitorRuntime) => void;
  onSave: (input: {
    monitorId?: string;
    sessionName: string;
    label?: string;
    intervalMs: number;
    timeoutMs?: number;
    maxAttempts?: number;
    retryBackoffMs?: number;
    localStateTrigger?: "app-resume" | null;
    enabled?: boolean;
  }) => Promise<boolean>;
  snapshot: AutomationMonitorSnapshot;
}) {
  const [sessionName, setSessionName] = useState("");
  const [label, setLabel] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState("5");
  const [timeoutSeconds, setTimeoutSeconds] = useState("30");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [retryBackoffSeconds, setRetryBackoffSeconds] = useState("5");
  const [runOnAppResume, setRunOnAppResume] = useState(false);
  const [enableAfterSave, setEnableAfterSave] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [inputError, setInputError] = useState("");
  const formBusy = busyId === "automation-monitor-definition";

  function resetDefinitionForm() {
    setSessionName("");
    setLabel("");
    setIntervalMinutes("5");
    setTimeoutSeconds("30");
    setMaxAttempts("1");
    setRetryBackoffSeconds("5");
    setRunOnAppResume(false);
    setEnableAfterSave(false);
    setEditingId(null);
    setInputError("");
  }

  function editMonitor(monitor: AutomationMonitorRuntime) {
    setSessionName(monitor.sessionName);
    setLabel(monitor.label);
    setIntervalMinutes(String(monitor.intervalMs / 60_000));
    setTimeoutSeconds(String(monitor.timeoutMs / 1_000));
    setMaxAttempts(String(monitor.maxAttempts ?? 1));
    setRetryBackoffSeconds(String((monitor.retryBackoffMs ?? 5_000) / 1_000));
    setRunOnAppResume(monitor.localStateTrigger === "app-resume");
    setEnableAfterSave(monitor.enabled);
    setEditingId(monitor.id);
    setInputError("");
  }

  async function submitDefinition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyId) return;

    const normalizedSessionName = sessionName.trim();
    const normalizedLabel = label.trim();
    const parsedIntervalMinutes = Number(intervalMinutes);
    const parsedTimeoutSeconds = Number(timeoutSeconds);
    const parsedMaxAttempts = Number(maxAttempts);
    const parsedRetryBackoffSeconds = Number(retryBackoffSeconds);
    if (!/^[A-Za-z0-9_.:-]+$/u.test(normalizedSessionName)) {
      setInputError("请输入有效的 tmux session 名称，只能包含字母、数字、点、冒号、下划线和连字符。");
      return;
    }
    if (!Number.isInteger(parsedMaxAttempts) || parsedMaxAttempts < 1 || parsedMaxAttempts > 3) {
      setInputError("总尝试次数需为 1 到 3 的整数；1 表示失败后不自动重试。");
      return;
    }
    if (
      !Number.isFinite(parsedRetryBackoffSeconds)
      || parsedRetryBackoffSeconds < 1
      || parsedRetryBackoffSeconds > 300
    ) {
      setInputError("重试退避需在 1 到 300 秒之间。");
      return;
    }
    if (!Number.isFinite(parsedIntervalMinutes) || parsedIntervalMinutes < 0.5) {
      setInputError("检查间隔不能少于 0.5 分钟。");
      return;
    }
    if (
      !Number.isFinite(parsedTimeoutSeconds)
      || parsedTimeoutSeconds < 1
      || parsedTimeoutSeconds > 300
    ) {
      setInputError("单次检查超时需在 1 到 300 秒之间。");
      return;
    }

    setInputError("");
    const saved = await onSave({
      ...(editingId ? { monitorId: editingId } : {}),
      sessionName: normalizedSessionName,
      ...(normalizedLabel ? { label: normalizedLabel } : {}),
      intervalMs: Math.round(parsedIntervalMinutes * 60_000),
      timeoutMs: Math.round(parsedTimeoutSeconds * 1_000),
      maxAttempts: parsedMaxAttempts,
      retryBackoffMs: Math.round(parsedRetryBackoffSeconds * 1_000),
      localStateTrigger: runOnAppResume ? "app-resume" : null,
      enabled: enableAfterSave
    });
    if (saved) resetDefinitionForm();
  }

  return (
    <section className="app-policy-panel automation-monitor-panel" aria-label="Automation monitors">
      <div className="app-policy-heading">
        <strong>Automation monitors</strong>
        <span>{snapshot.activeCount} active · {snapshot.attentionCount} attention</span>
      </div>
      <form
        className="automation-monitor-definition"
        aria-label="Automation monitor definition"
        onSubmit={(event) => void submitDefinition(event)}
      >
        <div className="automation-monitor-fields">
          <label>
            <span>tmux session</span>
            <input
              aria-label="Automation tmux session"
              autoComplete="off"
              disabled={Boolean(busyId) || Boolean(editingId)}
              maxLength={128}
              onChange={(event) => setSessionName(event.currentTarget.value)}
              placeholder="session-name"
              required
              value={sessionName}
            />
          </label>
          <label>
            <span>Label</span>
            <input
              aria-label="Automation monitor label"
              autoComplete="off"
              disabled={Boolean(busyId)}
              maxLength={160}
              onChange={(event) => setLabel(event.currentTarget.value)}
              placeholder="Optional"
              value={label}
            />
          </label>
          <label>
            <span>Interval min</span>
            <input
              aria-label="Automation interval minutes"
              disabled={Boolean(busyId)}
              inputMode="decimal"
              min="0.5"
              onChange={(event) => setIntervalMinutes(event.currentTarget.value)}
              step="0.5"
              type="number"
              value={intervalMinutes}
            />
          </label>
          <label>
            <span>Timeout sec</span>
            <input
              aria-label="Automation timeout seconds"
              disabled={Boolean(busyId)}
              inputMode="numeric"
              max="300"
              min="1"
              onChange={(event) => setTimeoutSeconds(event.currentTarget.value)}
              step="1"
              type="number"
              value={timeoutSeconds}
            />
          </label>
          <label>
            <span>Total attempts</span>
            <input
              aria-label="Automation total attempts"
              disabled={Boolean(busyId)}
              inputMode="numeric"
              max="3"
              min="1"
              onChange={(event) => setMaxAttempts(event.currentTarget.value)}
              step="1"
              type="number"
              value={maxAttempts}
            />
          </label>
          <label>
            <span>Retry backoff sec</span>
            <input
              aria-label="Automation retry backoff seconds"
              disabled={Boolean(busyId)}
              inputMode="numeric"
              max="300"
              min="1"
              onChange={(event) => setRetryBackoffSeconds(event.currentTarget.value)}
              step="1"
              type="number"
              value={retryBackoffSeconds}
            />
          </label>
        </div>
        <div className="automation-monitor-preview" aria-label="Automation monitor safety preview">
          <span>target tmux session {sessionName.trim() || "not selected"}</span>
          <span>manual + scheduled trigger · read-only</span>
          <span>no macOS permissions · approval not required</span>
          <span>every {intervalMinutes || "?"}m · timeout {timeoutSeconds || "?"}s</span>
          <span>{maxAttempts || "?"} total attempt{maxAttempts === "1" ? "" : "s"} · retry backoff {retryBackoffSeconds || "?"}s</span>
          <span>local-state trigger · {runOnAppResume ? "after Mac resumes from sleep" : "off"}</span>
        </div>
        <label className="automation-monitor-enable">
          <input
            checked={runOnAppResume}
            disabled={Boolean(busyId)}
            onChange={(event) => setRunOnAppResume(event.currentTarget.checked)}
            type="checkbox"
          />
          <span>Run after Mac resumes from sleep</span>
        </label>
        <label className="automation-monitor-enable">
          <input
            checked={enableAfterSave}
            disabled={Boolean(busyId)}
            onChange={(event) => setEnableAfterSave(event.currentTarget.checked)}
            type="checkbox"
          />
          <span>Enable automation after save</span>
        </label>
        <div className="automation-monitor-definition-actions">
          <button disabled={Boolean(busyId)} type="submit">
            {editingId ? "Save monitor changes" : "Save paused monitor"}
          </button>
          {editingId ? (
            <button disabled={Boolean(busyId)} onClick={resetDefinitionForm} type="button">
              Cancel edit
            </button>
          ) : null}
          {formBusy ? <span role="status">正在保存…</span> : null}
        </div>
        <p className="automation-monitor-input-error" aria-live="polite">{inputError}</p>
      </form>
      {loading ? (
        <p className="automation-monitor-empty" role="status">正在读取监控…</p>
      ) : snapshot.monitors.length > 0 ? (
        <ul className="automation-monitor-list">
          {snapshot.monitors.map((monitor) => {
            const busy = busyId === monitor.id;
            const latestRun = monitor.runs?.[0];
            return (
              <li key={monitor.id}>
                <div className="automation-monitor-copy">
                  <strong>{monitor.label}</strong>
                  <span>{monitor.status} · {formatAutomationMonitorInterval(monitor.intervalMs)}</span>
                  <span>target tmux session {monitor.sessionName}</span>
                  <span>
                    {monitor.preview.readWriteBehavior} · timeout {monitor.timeoutMs / 1_000}s · {monitor.maxAttempts ?? 1} total attempt{(monitor.maxAttempts ?? 1) === 1 ? "" : "s"} · retry backoff {(monitor.retryBackoffMs ?? 5_000) / 1_000}s
                  </span>
                  <span>local-state trigger · {monitor.localStateTrigger === "app-resume" ? "after Mac resumes from sleep" : "off"}</span>
                  <p>{monitor.lastSummary ?? "等待首次只读检查。"}</p>
                  {latestRun ? (
                    <div className="automation-monitor-run">
                      <span>
                        run {latestRun.status} · {latestRun.trigger} · {latestRun.timeline.length}
                        {latestRun.timeline.length === 1 ? " event" : " events"}
                      </span>
                      <span>step {latestRun.currentStep}</span>
                      <span>verification {latestRun.latestVerification ?? "pending"}</span>
                      <span>next {latestRun.nextAction}</span>
                    </div>
                  ) : null}
                </div>
                <div className="automation-monitor-actions">
                  <button
                    type="button"
                    aria-label={`编辑监控 ${monitor.label}`}
                    disabled={Boolean(busyId)}
                    onClick={() => editMonitor(monitor)}
                  >
                    <SlidersHorizontal size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`运行监控 ${monitor.label}`}
                    disabled={Boolean(busyId) || !monitor.enabled}
                    onClick={() => onAction("run", monitor)}
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                  </button>
                  {monitor.activeRunId || latestRun?.status === "running" || latestRun?.status === "waiting" ? (
                    <button
                      type="button"
                      aria-label={`停止运行监控 ${monitor.label}`}
                      disabled={Boolean(busyId && busyId !== monitor.id)}
                      onClick={() => onAction("stop", monitor)}
                    >
                      <Square size={11} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`复制监控 ${monitor.label}`}
                    disabled={Boolean(busyId)}
                    onClick={() => onAction("duplicate", monitor)}
                  >
                    <Copy size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${monitor.enabled ? "暂停" : "恢复"}监控 ${monitor.label}`}
                    disabled={Boolean(busyId)}
                    onClick={() => onAction("toggle", monitor)}
                  >
                    {monitor.enabled
                      ? <CirclePause size={12} aria-hidden="true" />
                      : <Play size={12} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    aria-label={`删除监控 ${monitor.label}`}
                    disabled={Boolean(busyId)}
                    onClick={() => onAction("delete", monitor)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
                {busy ? <span className="automation-monitor-busy" role="status">处理中…</span> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="automation-monitor-empty">暂无已配置的监控。</p>
      )}
      <p className="automation-monitor-feedback" aria-live="polite">{feedback}</p>
    </section>
  );
}

function formatAutomationMonitorInterval(intervalMs: number): string {
  if (intervalMs % 60_000 === 0) {
    return `every ${intervalMs / 60_000}m`;
  }
  return `every ${Math.round(intervalMs / 1_000)}s`;
}

function withNoComputerUseActionRan(message: string): string {
  if (/no\s+(?:computer use\s+)?action\s+(?:has\s+)?(?:run|ran)/iu.test(message)) {
    return message;
  }
  return `${message} No Computer Use action has run.`;
}

function haveTaskControlTerminalFocusTargetsChanged(
  previous: TaskControlSnapshot,
  next: TaskControlSnapshot
): boolean {
  if (
    previous.executionId !== next.executionId
    || previous.replayAvailable !== next.replayAvailable
  ) {
    return true;
  }

  const previousRecoveryIds = previous.recoveryDescriptors?.map(
    (descriptor) => descriptor.recoveryId
  ) ?? [];
  const nextRecoveryIds = next.recoveryDescriptors?.map(
    (descriptor) => descriptor.recoveryId
  ) ?? [];
  return previousRecoveryIds.length !== nextRecoveryIds.length
    || previousRecoveryIds.some((recoveryId, index) => recoveryId !== nextRecoveryIds[index]);
}

function createConversationRetryRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `conversation-retry-${globalThis.crypto.randomUUID()}`;
  }

  return `conversation-retry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
