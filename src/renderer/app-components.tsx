import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CirclePause,
  ClipboardList,
  History,
  Play,
  RefreshCw,
  Route as RouteIcon,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  Unplug
} from "lucide-react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  Ref
} from "react";
import { useId } from "react";
import {
  DEFAULT_PET_SKIN_ID,
  getPetSpriteStyle,
  type PetAtlas,
  type PetAtlasState
} from "./pet-atlas";
import {
  getFinderPlanPreviewSummaryViewModel,
  getFinderExecutionReportViewModel,
  getLocalReplayViewModel,
  getPlannerProviderDisplayViewModel,
  getPolicySummary,
  getTaskControlCardViewModel,
  getTaskReplayRows,
  TASK_CONTROL_RECOVERY_LABELS,
  getUserDashboardPanelViewModel
} from "./app-view-model";
import type { TaskView } from "./app-task-state";
import type {
  AppPolicySettings,
  BrowserContextSourceSnapshot,
  DesktopSessionDiagnostics,
  FirstRunReadinessSnapshot,
  FinderCollisionPolicySelectionInput,
  FinderExecutionReport,
  FinderPlanPreview,
  ObserveAppReplayRecord,
  PermissionSettingsTarget,
  PermissionSummary,
  PlannerProviderSettings,
  TaskApprovalDecisionInput,
  TurnReplay
} from "./app-types";
import type { FirstRunReadinessStepId } from "../shared/first-run-readiness";
import type {
  TaskControlRecoveryDescriptor,
  TaskControlSnapshot
} from "../shared/task-control";
import {
  areTaskControlRecoveryDescriptorsEqual,
  readAuthoritativeTaskControlRecoveryDescriptors
} from "./app-task-control-recovery";

const TASK_CONTROL_PREPARED_RECOVERY_LABELS = {
  retry_observation: "Run prepared observation retry",
  retry_verification: "Run prepared verification retry"
} as const;

const FIRST_RUN_STEP_COPY: Record<FirstRunReadinessStepId, string> = {
  "background-agent": "Background Agent",
  "screen-recording": "屏幕录制",
  accessibility: "辅助功能",
  "finder-automation": "Finder Automation",
  "browser-context": "Browser Context"
};

const FIRST_RUN_REQUIREMENT_COPY = {
  "required-for-chat": "聊天必需",
  "computer-use": "Computer Use",
  optional: "可选增强"
} as const;

const FIRST_RUN_STATE_COPY = {
  ready: "已就绪",
  "action-required": "需操作",
  blocked: "受阻",
  unknown: "未知"
} as const;

const FIRST_RUN_WORKFLOW_COPY: Record<
  FirstRunReadinessSnapshot["readyWorkflows"][number],
  string
> = {
  chat: "普通聊天",
  "computer-use": "Computer Use",
  finder: "Finder 工作流",
  "browser-context": "Browser Context"
};

const BROWSER_CONTEXT_STATE_COPY: Record<BrowserContextSourceSnapshot["state"], string> = {
  disconnected: "Disconnected",
  discovering: "Refreshing",
  selecting: "Selecting",
  empty: "Clear",
  ready: "Ready",
  partial: "Partial",
  paused: "Paused",
  blocked: "Blocked",
  blocked_by_chrome_host_permission: "Site access blocked",
  blocked_by_host_policy: "Host policy blocked",
  active_tab_unavailable: "Tab unavailable",
  content_script_not_loaded: "Content script unavailable",
  not_loaded: "Not loaded",
  "sensitive-paused": "Sensitive page paused",
  "not-probed": "Not checked",
  missing: "Missing",
  "target-mismatch": "Target changed",
  stale: "Stale",
  unavailable: "Unavailable"
};

const BROWSER_CONTEXT_CATEGORY_COPY = {
  title: "title",
  url: "url",
  visible_text: "visible text",
  forms: "forms",
  interactive_elements: "interactive elements"
} as const;

function readBrowserContextStateLabel(snapshot: BrowserContextSourceSnapshot): string {
  if (snapshot.state === "ready" && snapshot.freshness.state !== "fresh") {
    return snapshot.freshness.state === "stale" ? "Stale" : "Not ready";
  }
  return BROWSER_CONTEXT_STATE_COPY[snapshot.state];
}

function readBrowserContextFreshnessLabel(snapshot: BrowserContextSourceSnapshot): string {
  if (snapshot.state === "empty" || snapshot.state === "disconnected") return "";
  if (snapshot.freshness.state === "stale") return "Stale";
  if (snapshot.freshness.state !== "fresh") return "Freshness unknown";
  const ageMs = snapshot.freshness.ageMs;
  if (typeof ageMs !== "number" || ageMs < 1_000) return "Fresh now";
  if (ageMs < 60_000) return `Fresh ${Math.floor(ageMs / 1_000)}s`;
  return `Fresh ${Math.floor(ageMs / 60_000)}m`;
}

function readBrowserContextSummary(snapshot: BrowserContextSourceSnapshot): string {
  const hasSelectedSource = snapshot.state !== "empty" && snapshot.state !== "disconnected";
  const stateLabel = readBrowserContextStateLabel(snapshot);
  const freshnessLabel = readBrowserContextFreshnessLabel(snapshot);
  const parts = [
    "Browser Context",
    hasSelectedSource ? snapshot.title : undefined,
    hasSelectedSource ? snapshot.host : undefined,
    hasSelectedSource && Number.isInteger(snapshot.selectedTabId)
      ? `Tab ${snapshot.selectedTabId}`
      : undefined,
    stateLabel,
    freshnessLabel && freshnessLabel !== stateLabel ? freshnessLabel : undefined
  ].filter((part): part is string => Boolean(part));
  return parts.join(" ");
}

function readBrowserContextTabLabel(
  tab: BrowserContextSourceSnapshot["tabs"][number]
): string {
  return tab.title || (Number.isInteger(tab.tabId) ? `Tab ${tab.tabId}` : "Unknown tab");
}

export function BrowserContextSourceControl({
  busy,
  disabled = false,
  expanded,
  onClear,
  onDisconnect,
  onPause,
  onRefresh,
  onResume,
  onSelectTab,
  onToggleExpanded,
  snapshot
}: {
  busy: boolean;
  disabled?: boolean;
  expanded: boolean;
  onClear: () => void;
  onDisconnect: () => void;
  onPause: () => void;
  onRefresh: () => void;
  onResume: () => void;
  onSelectTab: (tabId: number) => void;
  onToggleExpanded: () => void;
  snapshot: BrowserContextSourceSnapshot;
}) {
  const interactionDisabled = busy || disabled;
  const stateLabel = readBrowserContextStateLabel(snapshot);
  const freshnessLabel = readBrowserContextFreshnessLabel(snapshot);
  const canPause = snapshot.state === "ready"
    || snapshot.state === "partial"
    || snapshot.state === "stale";
  const previewAttached = snapshot.state === "ready" && snapshot.freshness.state === "fresh";
  const preview = snapshot.preview;
  const previewCategories = preview?.categories
    .map((category) => BROWSER_CONTEXT_CATEGORY_COPY[category])
    .join(" ");
  const previewCounts = preview ? [
    typeof preview.counts.forms === "number" ? `${preview.counts.forms} forms` : undefined,
    typeof preview.counts.interactiveElements === "number"
      ? `${preview.counts.interactiveElements} interactive`
      : undefined,
    typeof preview.counts.fillableForms === "number"
      ? `${preview.counts.fillableForms} fillable`
      : undefined,
    typeof preview.counts.sensitiveForms === "number"
      ? `${preview.counts.sensitiveForms} sensitive`
      : undefined
  ].filter((value): value is string => Boolean(value)).join(" ") : "";

  return (
    <section
      className="browser-context-source"
      aria-busy={busy}
      aria-label="Browser Context source"
      data-freshness={snapshot.freshness.state}
      data-ready={snapshot.state === "ready" && snapshot.freshness.state === "fresh"}
      data-state={snapshot.state}
    >
      <div className="browser-context-source-summary">
        <span aria-label="Browser Context 状态" role="status">
          {readBrowserContextSummary(snapshot)}
        </span>
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? "收起 Browser Context 来源" : "展开 Browser Context 来源"}
          disabled={interactionDisabled}
          onClick={onToggleExpanded}
        >
          {expanded
            ? <ChevronUp size={12} aria-hidden="true" />
            : <ChevronDown size={12} aria-hidden="true" />}
        </button>
      </div>

      {expanded ? (
        <div className="browser-context-source-details">
          <div className="browser-context-source-actions" aria-label="Browser Context controls">
            <button
              type="button"
              aria-label="刷新 Browser Context"
              disabled={interactionDisabled}
              onClick={onRefresh}
            >
              <RefreshCw size={11} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            {snapshot.state === "paused" ? (
              <button
                type="button"
                aria-label="恢复 Browser Context"
                disabled={interactionDisabled}
                onClick={onResume}
              >
                <Play size={11} aria-hidden="true" />
                <span>Resume</span>
              </button>
            ) : (
              <button
                type="button"
                aria-label="暂停 Browser Context"
                disabled={interactionDisabled || !canPause}
                onClick={onPause}
              >
                <CirclePause size={11} aria-hidden="true" />
                <span>Pause</span>
              </button>
            )}
            <button
              type="button"
              aria-label="清除当前轮 Browser Context"
              disabled={interactionDisabled || snapshot.state === "empty" || snapshot.state === "disconnected"}
              onClick={onClear}
            >
              <Trash2 size={11} aria-hidden="true" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              aria-label="断开 Browser Context"
              disabled={interactionDisabled || snapshot.state === "disconnected"}
              onClick={onDisconnect}
            >
              <Unplug size={11} aria-hidden="true" />
              <span>Disconnect</span>
            </button>
          </div>

          {snapshot.reason || snapshot.nextAction ? (
            <div className="browser-context-source-blocker" data-code={snapshot.code ?? snapshot.state}>
              {snapshot.reason ? <p>{snapshot.reason}</p> : null}
              {snapshot.nextAction && snapshot.nextAction !== snapshot.reason
                ? <small>{snapshot.nextAction}</small>
                : null}
            </div>
          ) : null}

          {preview ? (
            <div
              className="browser-context-source-preview"
              aria-label="Browser Context bounded preview"
              data-attached={previewAttached}
            >
              <strong>
                {previewAttached ? "Will share with this turn" : "Bounded preview · not attached"}
              </strong>
              <span>{previewCategories || "metadata only"}</span>
              <span>{preview.visibleTextChars} text chars</span>
              {previewCounts ? <span>{previewCounts}</span> : null}
            </div>
          ) : null}

          <ol className="browser-context-source-tabs" aria-label="Browser Context 标签页">
            {snapshot.tabs.length > 0 ? snapshot.tabs.map((tab, index) => {
              const label = readBrowserContextTabLabel(tab);
              const selected = Number.isInteger(tab.tabId)
                && tab.tabId === snapshot.selectedTabId;
              const selectable = tab.state === "eligible" && Number.isInteger(tab.tabId);
              const screenshotLabel = tab.screenshot?.state === "available"
                ? "Screenshot available"
                : tab.screenshot?.state === "blocked"
                  ? "Screenshot blocked"
                  : tab.screenshot
                    ? "Screenshot unknown"
                    : undefined;
              return (
                <li
                  aria-label={`Browser Context 标签页 ${label}`}
                  data-code={tab.code ?? tab.state}
                  data-state={tab.state}
                  key={`${tab.tabId ?? "unknown"}-${index}`}
                >
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    aria-label={`选择 Browser Context 标签页 ${label}`}
                    disabled={interactionDisabled || !selectable || selected}
                    onClick={() => {
                      if (typeof tab.tabId === "number") onSelectTab(tab.tabId);
                    }}
                  >
                    <strong>{label}</strong>
                    <span>{[tab.host, Number.isInteger(tab.tabId) ? `Tab ${tab.tabId}` : undefined]
                      .filter(Boolean)
                      .join(" ")}</span>
                  </button>
                  {tab.state === "blocked" ? (
                    <div>
                      {tab.code ? <code>{tab.code}</code> : null}
                      {tab.reason ? <small>{tab.reason}</small> : null}
                      {tab.nextAction && tab.nextAction !== tab.reason
                        ? <small>{tab.nextAction}</small>
                        : null}
                    </div>
                  ) : null}
                  {tab.screenshot && screenshotLabel ? (
                    <div
                      aria-label={`Browser Context screenshot ${label}`}
                      className="browser-context-source-screenshot"
                      data-code={tab.screenshot.code ?? tab.screenshot.state}
                      data-state={tab.screenshot.state}
                    >
                      <strong>{screenshotLabel}</strong>
                      {tab.screenshot.code ? <code>{tab.screenshot.code}</code> : null}
                      {tab.screenshot.reason ? <small>{tab.screenshot.reason}</small> : null}
                      {tab.screenshot.nextAction
                        && tab.screenshot.nextAction !== tab.screenshot.reason
                        ? <small>{tab.screenshot.nextAction}</small>
                        : null}
                    </div>
                  ) : null}
                </li>
              );
            }) : (
              <li data-state="empty">
                <span>No discovered Chrome tabs.</span>
              </li>
            )}
          </ol>
          <span className="browser-context-source-state" aria-live="polite">
            {busy ? "Updating Browser Context" : `${stateLabel}${freshnessLabel ? ` · ${freshnessLabel}` : ""}`}
          </span>
        </div>
      ) : null}
    </section>
  );
}

export function FirstRunReadinessPanel({
  actionStepId,
  focusRef,
  loading,
  onOpenPermissionSettings,
  onRefresh,
  onTestBackgroundAgent,
  onTestFinderAutomation,
  snapshot
}: {
  actionStepId: FirstRunReadinessStepId | null;
  focusRef?: Ref<HTMLElement>;
  loading: boolean;
  onOpenPermissionSettings: (target: PermissionSettingsTarget) => void;
  onRefresh: () => void;
  onTestBackgroundAgent: () => void;
  onTestFinderAutomation: () => void;
  snapshot: FirstRunReadinessSnapshot;
}) {
  return (
    <section
      ref={focusRef}
      className="first-run-readiness"
      aria-label="首次运行就绪检查"
      data-resume-step={snapshot.resumeStepId ?? "complete"}
      tabIndex={-1}
    >
      <div className="first-run-heading">
        <div>
          <strong>首次运行</strong>
          <span>{snapshot.chatReady ? "普通聊天可用" : "Background Agent 需要处理"}</span>
        </div>
        <button
          type="button"
          aria-label="刷新首次运行就绪状态"
          disabled={loading}
          onClick={onRefresh}
        >
          <RefreshCw size={12} aria-hidden="true" />
        </button>
      </div>
      <p className="first-run-scope">
        {snapshot.computerUseReady ? "Computer Use 已就绪" : "Computer Use 可稍后设置"}
      </p>
      <div
        aria-label="当前可用工作流"
        aria-live="polite"
        className="first-run-ready-workflows"
      >
        <strong>现在可用</strong>
        {snapshot.readyWorkflows.length > 0 ? (
          snapshot.readyWorkflows.map((workflow) => (
            <span key={workflow}>{FIRST_RUN_WORKFLOW_COPY[workflow]}</span>
          ))
        ) : (
          <span data-state="empty">尚无已验证工作流</span>
        )}
      </div>
      <ol className="first-run-list" aria-label="首次运行步骤">
        {snapshot.steps.map((step) => {
          const label = FIRST_RUN_STEP_COPY[step.id];
          const actionBusy = actionStepId === step.id;
          return (
            <li
              className="first-run-step"
              aria-current={snapshot.resumeStepId === step.id ? "step" : undefined}
              aria-label={`${label} 就绪项`}
              data-requirement={step.requirement}
              data-step-id={step.id}
              data-state={step.state}
              key={step.id}
            >
              <div className="first-run-step-heading">
                <span aria-hidden="true">
                  {step.state === "ready" ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                </span>
                <strong>{label}</strong>
                <em>{FIRST_RUN_REQUIREMENT_COPY[step.requirement]}</em>
                <b>{FIRST_RUN_STATE_COPY[step.state]}</b>
              </div>
              {step.state !== "ready" ? (
                <div className="first-run-step-detail">
                  <p>{step.reason}</p>
                  <small>{step.nextAction}</small>
                  <div className="first-run-step-actions">
                    {step.id === "background-agent" ? (
                      <button
                        type="button"
                        aria-label="安全测试 Background Agent"
                        disabled={actionBusy}
                        onClick={onTestBackgroundAgent}
                      >
                        {actionBusy ? "测试中" : "安全测试"}
                      </button>
                    ) : null}
                    {step.id === "screen-recording" ? (
                      <button
                        type="button"
                        aria-label="打开屏幕录制设置"
                        disabled={actionBusy}
                        onClick={() => onOpenPermissionSettings("screen-recording")}
                      >
                        打开设置
                      </button>
                    ) : null}
                    {step.id === "accessibility" ? (
                      <button
                        type="button"
                        aria-label="打开辅助功能设置"
                        disabled={actionBusy}
                        onClick={() => onOpenPermissionSettings("accessibility")}
                      >
                        打开设置
                      </button>
                    ) : null}
                    {step.id === "finder-automation" ? (
                      <>
                        {step.state === "blocked" ? (
                          <button
                            type="button"
                            aria-label="打开 Finder Automation 设置"
                            disabled={actionBusy}
                            onClick={() => onOpenPermissionSettings("automation-finder")}
                          >
                            打开设置
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label="只读测试 Finder Automation"
                          disabled={actionBusy}
                          onClick={onTestFinderAutomation}
                        >
                          {actionBusy ? "测试中" : step.state === "blocked" ? "重新测试" : "只读测试"}
                        </button>
                      </>
                    ) : null}
                    {step.id === "browser-context" ? (
                      <button
                        type="button"
                        aria-label="刷新 Browser Context"
                        disabled={actionBusy || loading}
                        onClick={onRefresh}
                      >
                        刷新状态
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {step.state === "ready" && step.id === "finder-automation" ? (
                <div className="first-run-step-actions first-run-step-actions-ready">
                  <button
                    type="button"
                    aria-label="只读测试 Finder Automation"
                    disabled={actionBusy}
                    onClick={onTestFinderAutomation}
                  >
                    {actionBusy ? "测试中" : "重新测试"}
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function TaskReplay({ records }: { records: ObserveAppReplayRecord[] }) {
  const rows = getTaskReplayRows(records);

  if (rows.length === 0) return null;

  return (
    <div className="task-replay" aria-label="Computer Use replay">
      {rows.map((row) => (
        <div className="task-replay-row" key={row.key}>
          <strong>{row.stage}</strong>
          <span title={row.screenshotPath}>{row.screenshotPath}</span>
          <em data-state={row.accessibilityState}>
            {row.accessibilityLabel}
          </em>
          {row.ocrLabel ? <em data-state="ok">{row.ocrLabel}</em> : null}
        </div>
      ))}
    </div>
  );
}

export function FinderPlanPreviewSummary({ preview }: { preview: FinderPlanPreview }) {
  const previewViewModel = getFinderPlanPreviewSummaryViewModel(preview);

  return (
    <div className="finder-plan-preview" aria-label="Finder plan preview">
      <strong>Finder plan preview</strong>
      <div className="finder-plan-stats">
        <span>{previewViewModel.operationCount} operations</span>
        <span>{previewViewModel.itemCount} items</span>
        <span>{previewViewModel.destructiveOperationCount} destructive</span>
        <span>{previewViewModel.moveCount} moves</span>
        <span>{previewViewModel.copyCount} copies</span>
        <span>{previewViewModel.collisionCount} collisions</span>
        <span>{previewViewModel.skippedItemCount} skipped</span>
        <span>{previewViewModel.replacementCount} replacements</span>
      </div>
      <div className="finder-plan-moves">
        {previewViewModel.moveItems.map((move) => <em key={move.key}>{move.label}</em>)}
        {previewViewModel.copyItems.map((copy) => <em key={copy.key}>Copy: {copy.label}</em>)}
      </div>
      {previewViewModel.collisionItems.length > 0 ? (
        <div className="finder-plan-collisions" aria-label="Finder collision resolutions">
          {previewViewModel.collisionItems.map((collision) => (
            <em key={collision.key}>{collision.label}</em>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function FinderExecutionReportSummary({ report }: { report: FinderExecutionReport }) {
  const view = getFinderExecutionReportViewModel(report);
  return (
    <section className="finder-execution-report" aria-label="Finder execution report">
      <strong>Finder result</strong>
      <span>{view.summary}</span>
      {view.completedItems.length > 0 ? (
        <div aria-label="Finder completed items">
          {view.completedItems.map((item) => <em key={item.key}>{item.label}</em>)}
        </div>
      ) : null}
      {view.failedItems.length > 0 ? (
        <div aria-label="Finder failed items">
          {view.failedItems.map((item) => <em key={item.key}>{item.label}</em>)}
        </div>
      ) : null}
    </section>
  );
}

export function TaskControlCard({
  actionError,
  approvalDecisionPending,
  cardRef,
  onApprove,
  onDeny,
  onOpenReplay,
  onDispatchRecovery = () => undefined,
  onRecover,
  onSelectFinderCollisionPolicy = () => undefined,
  onStop,
  recoveryFeedback,
  preparedRecoveryDescriptor,
  recoveryDispatchPending = false,
  recoveryPreparationPending = false,
  snapshot,
  stopPending
}: {
  actionError?: string;
  approvalDecisionPending: boolean;
  cardRef?: Ref<HTMLElement>;
  onApprove: (input: TaskApprovalDecisionInput) => void;
  onDeny: (input: TaskApprovalDecisionInput) => void;
  onOpenReplay: () => void;
  onDispatchRecovery?: (descriptor: TaskControlRecoveryDescriptor) => void;
  onRecover: (descriptor: TaskControlRecoveryDescriptor) => void;
  onSelectFinderCollisionPolicy?: (input: FinderCollisionPolicySelectionInput) => void;
  onStop: () => void;
  recoveryFeedback?: string;
  preparedRecoveryDescriptor?: TaskControlRecoveryDescriptor;
  recoveryDispatchPending?: boolean;
  recoveryPreparationPending?: boolean;
  snapshot: TaskControlSnapshot;
  stopPending: boolean;
}) {
  const headingId = useId();
  const view = getTaskControlCardViewModel(snapshot);
  const recoveryDescriptors = readAuthoritativeTaskControlRecoveryDescriptors(snapshot);
  const approvalInput = snapshot.approval ? {
    executionId: snapshot.executionId,
    planId: snapshot.approval.planId
  } : null;
  const finderPreviewView = snapshot.approval?.finderPlanPreview
    ? getFinderPlanPreviewSummaryViewModel(snapshot.approval.finderPlanPreview)
    : null;
  const replaceAvailable = snapshot.approval?.finderPlanPreview?.collisions?.every(
    (collision) => collision.replaceEligible
  ) ?? false;

  return (
    <section
      ref={cardRef}
      className="task-control-card"
      aria-label="Computer Use task control"
      aria-labelledby={headingId}
      data-phase={snapshot.phase}
      data-status={snapshot.status}
      tabIndex={-1}
    >
      <div className="task-control-heading">
        <div>
          <h2 id={headingId}>Task Control</h2>
          <span>{view.statusLabel}</span>
        </div>
        <code>{snapshot.status}</code>
      </div>

      <p
        className="task-control-message"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <span className="sr-only">
          {`Task status ${snapshot.status}. ${view.statusLabel}.`}
        </span>
        {view.message}
        {snapshot.phase === "terminal" ? (
          <span className="sr-only">{` ${view.sideEffectMessage}`}</span>
        ) : null}
      </p>

      <dl className="task-control-plan" aria-label="Computer Use plan preview">
        <div>
          <dt>App</dt>
          <dd>{snapshot.plan.appName}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{view.target}</dd>
        </div>
        <div>
          <dt>Risk</dt>
          <dd><strong>{view.riskLabel}</strong><span>{view.riskDetail}</span></dd>
        </div>
        <div>
          <dt>Approval</dt>
          <dd>{view.approvalLabel}</dd>
        </div>
        <div>
          <dt>Expected verification</dt>
          <dd>{view.verification}</dd>
        </div>
      </dl>

      {view.canApprove && snapshot.approval?.finderPlanPreview ? (
        <FinderPlanPreviewSummary preview={snapshot.approval.finderPlanPreview} />
      ) : null}

      {view.canApprove && approvalInput && finderPreviewView && finderPreviewView.collisionCount > 0 ? (
        <fieldset
          className="finder-collision-policy"
          aria-busy={approvalDecisionPending ? "true" : undefined}
          disabled={approvalDecisionPending}
        >
          <legend>Collision policy</legend>
          <button
            type="button"
            className="finder-collision-cancel"
            data-finder-collision-cancel="true"
            onClick={() => onDeny(approvalInput)}
          >
            Cancel task
          </button>
          {(["skip", "rename", "replace"] as const).map((policy) => (
            <label key={policy}>
              <input
                type="radio"
                name={`finder-collision-policy-${snapshot.executionId}`}
                data-finder-collision-policy={policy}
                checked={finderPreviewView.collisionPolicy === policy}
                disabled={policy === "replace" && !replaceAvailable}
                onChange={() => onSelectFinderCollisionPolicy({ ...approvalInput, policy })}
              />
              {policy === "skip" ? "Skip existing" : policy === "rename" ? "Keep both (rename)" : "Replace approved files"}
            </label>
          ))}
          {!replaceAvailable ? (
            <p>Replace is unavailable because one or more destinations are not direct regular files.</p>
          ) : null}
          {finderPreviewView.requiresCollisionPolicy ? (
            <p role="status">Choose skip, rename, replace, or cancel before approval.</p>
          ) : null}
        </fieldset>
      ) : null}

      {snapshot.phase === "terminal" ? (
        <div className="task-control-result" aria-label="Task Control completion summary">
          <strong>{view.statusLabel}</strong>
          <span>{view.sideEffectMessage}</span>
        </div>
      ) : null}

      {actionError ? <p className="task-control-error" role="alert">{actionError}</p> : null}
      {recoveryFeedback ? (
        <p className="task-control-recovery-feedback" role="status" aria-live="polite">
          {recoveryFeedback}
        </p>
      ) : null}

      <div
        className="task-control-actions"
        aria-busy={approvalDecisionPending || stopPending ? "true" : undefined}
        aria-label="Task Control actions"
        role="group"
      >
        {view.active ? (
          <button
            type="button"
            aria-keyshortcuts="Escape"
            aria-label={stopPending ? "Stopping task" : "Stop task"}
            data-task-control-action="stop"
            disabled={stopPending}
            onClick={onStop}
          >
            <CirclePause size={13} aria-hidden="true" />
            <span>{stopPending ? "Stopping…" : "Stop"}</span>
          </button>
        ) : null}
        {view.canApprove && approvalInput ? (
          <>
            <button
              type="button"
              aria-label="Approve task plan"
              data-task-control-action="approve"
              disabled={approvalDecisionPending || finderPreviewView?.requiresCollisionPolicy}
              onClick={() => onApprove(approvalInput)}
            >
              <Play size={13} aria-hidden="true" />
              <span>Approve</span>
            </button>
            {finderPreviewView?.collisionCount ? null : (
              <button
                type="button"
                aria-label="Deny task plan"
                data-task-control-action="deny"
                disabled={approvalDecisionPending}
                onClick={() => onDeny(approvalInput)}
              >
                <CirclePause size={13} aria-hidden="true" />
                <span>Deny</span>
              </button>
            )}
          </>
        ) : null}
        {snapshot.replayAvailable ? (
          <button
            type="button"
            aria-label="Open task replay"
            data-task-control-action="replay"
            onClick={onOpenReplay}
          >
            <History size={13} aria-hidden="true" />
            <span>Open replay</span>
          </button>
        ) : null}
      </div>

      {recoveryDescriptors.length > 0 ? (
        <div
          className="task-control-recovery"
          aria-busy={recoveryPreparationPending || recoveryDispatchPending ? "true" : undefined}
          aria-label="Task recovery actions"
          role="group"
        >
          <strong>Recovery</strong>
          <div>
            {recoveryDescriptors.map((descriptor, index) => {
              const prepared = preparedRecoveryDescriptor
                && areTaskControlRecoveryDescriptorsEqual(
                  descriptor,
                  preparedRecoveryDescriptor
                )
                ? preparedRecoveryDescriptor
                : null;
              const preparationDisabled = recoveryPreparationPending || Boolean(prepared);
              return (
                <span key={descriptor.recoveryId}>
                  <button
                    type="button"
                    aria-disabled={preparationDisabled ? "true" : undefined}
                    aria-label={TASK_CONTROL_RECOVERY_LABELS[descriptor.action]}
                    data-task-control-primary-recovery={index === 0 ? "true" : undefined}
                    onClick={() => {
                      if (!preparationDisabled) onRecover(descriptor);
                    }}
                    onKeyDown={(event) => {
                      if (
                        preparationDisabled
                        && (event.key === "Enter" || event.key === " ")
                      ) {
                        event.preventDefault();
                        event.stopPropagation();
                      }
                    }}
                  >
                    {TASK_CONTROL_RECOVERY_LABELS[descriptor.action]}
                  </button>
                  {prepared && prepared.action in TASK_CONTROL_PREPARED_RECOVERY_LABELS ? (
                    <button
                      type="button"
                      aria-disabled={recoveryDispatchPending ? "true" : undefined}
                      aria-label={TASK_CONTROL_PREPARED_RECOVERY_LABELS[
                        prepared.action as keyof typeof TASK_CONTROL_PREPARED_RECOVERY_LABELS
                      ]}
                      data-task-control-action="dispatch-recovery"
                      onClick={() => {
                        if (!recoveryDispatchPending) onDispatchRecovery(prepared);
                      }}
                      onKeyDown={(event) => {
                        if (
                          recoveryDispatchPending
                          && (event.key === "Enter" || event.key === " ")
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                        }
                      }}
                    >
                      {TASK_CONTROL_PREPARED_RECOVERY_LABELS[
                        prepared.action as keyof typeof TASK_CONTROL_PREPARED_RECOVERY_LABELS
                      ]}
                    </button>
                  ) : null}
                </span>
              );
            })}
          </div>
        </div>
      ) : snapshot.recoveryActions.length > 0 ? (
        <p
          className="task-control-recovery-unavailable"
          aria-label="Task recovery unavailable"
          role="note"
        >
          Task recovery is unavailable because authoritative recovery details are missing.
        </p>
      ) : null}
    </section>
  );
}

export function LocalReplayViewer({
  focusRef,
  replay
}: {
  focusRef?: Ref<HTMLElement>;
  replay: TurnReplay | null;
}) {
  const replayViewModel = getLocalReplayViewModel(replay);

  return (
    <section
      ref={focusRef}
      className="turn-replay-panel"
      aria-label="本地回放"
      tabIndex={-1}
    >
      <div className="turn-replay-heading">
        <strong>本地回放</strong>
        <span>{replayViewModel.headingOutcome}</span>
      </div>
      {replayViewModel.hasTranscript ? (
        <>
          <div className="turn-replay-summary">
            <span>命令</span>
            <strong>{replayViewModel.command}</strong>
            <span>风险</span>
            <strong>{replayViewModel.riskLevel}</strong>
          </div>
          <ReplayList title="规划" items={replayViewModel.plannerItems} />
          <ReplayList title="动作" items={replayViewModel.actionItems} />
          {replayViewModel.finderExecutionReport ? (
            <FinderExecutionReportSummary report={replayViewModel.finderExecutionReport} />
          ) : null}
          <ReplayList title="截图" items={replayViewModel.screenshotItems} />
          <ReplayList title="时间线" items={replayViewModel.timelineItems} />
        </>
      ) : (
        <p>暂无回放</p>
      )}
    </section>
  );
}

function ReplayList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="turn-replay-list">
      <span>{title}</span>
      {items.map((item, index) => (
        <em key={`${title}-${index}`}>{item}</em>
      ))}
    </div>
  );
}

function DashboardSignal({
  detail,
  icon,
  label,
  tone
}: {
  detail: string;
  icon: ReactNode;
  label: string;
  tone: "success" | "warning" | "danger" | "neutral";
}) {
  return (
    <div className="dashboard-signal" data-tone={tone}>
      <span aria-hidden="true">{icon}</span>
      <div>
        <strong>{label}</strong>
        <em>{detail}</em>
      </div>
    </div>
  );
}

export function UserDashboardPanel({
  appPolicySettings,
  desktopSessionDiagnostics,
  onApprove,
  onDeny,
  onRefresh,
  onStop,
  permissions,
  permissionsLoading,
  plannerProviderSettings,
  task,
  turnReplay
}: {
  appPolicySettings: AppPolicySettings;
  desktopSessionDiagnostics: DesktopSessionDiagnostics;
  onApprove: () => void;
  onDeny: () => void;
  onRefresh: () => void;
  onStop: () => void;
  permissions: PermissionSummary;
  permissionsLoading: boolean;
  plannerProviderSettings: PlannerProviderSettings;
  task: TaskView;
  turnReplay: TurnReplay | null;
}) {
  const plannerProviderDisplay = getPlannerProviderDisplayViewModel(plannerProviderSettings);
  const { canApprove, canStop, permissionHealth, recent, risk, routeOutcomeSignal, status } =
    getUserDashboardPanelViewModel({ desktopSessionDiagnostics, permissions, task, turnReplay });

  return (
    <section className="dashboard-panel" aria-label="用户态 dashboard">
      <div className="dashboard-heading">
        <div>
          <strong>助手状态</strong>
          <span>{status.detail}</span>
        </div>
        <em data-tone={status.tone}>{status.label}</em>
      </div>

      <div className="dashboard-signals">
        <DashboardSignal
          icon={<ClipboardList size={14} />}
          label="当前任务"
          detail={status.label}
          tone={status.tone}
        />
        <DashboardSignal
          icon={permissionHealth.tone === "success" ? <ShieldCheck size={14} /> : <ShieldQuestion size={14} />}
          label={permissionsLoading ? "正在检查授权" : permissionHealth.label}
          detail={`${permissionHealth.detail} · ${getPolicySummary(appPolicySettings)}`}
          tone={permissionHealth.tone}
        />
        <DashboardSignal
          icon={risk.tone === "success" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          label={risk.label}
          detail={risk.detail}
          tone={risk.tone}
        />
        <DashboardSignal
          icon={<RouteIcon size={14} />}
          label={routeOutcomeSignal.label}
          detail={routeOutcomeSignal.detail}
          tone={routeOutcomeSignal.tone}
        />
        <DashboardSignal
          icon={<History size={14} />}
          label={recent.label}
          detail={recent.detail}
          tone={recent.tone}
        />
      </div>

      <div className="dashboard-actions" aria-label="任务操作">
        <button
          type="button"
          className="dashboard-icon-action"
          aria-label="刷新 dashboard 状态"
          onClick={onRefresh}
        >
          <RefreshCw size={13} aria-hidden="true" />
        </button>
        {!task.taskControl && canStop ? (
          <button type="button" aria-label="停止任务" onClick={onStop}>
            <CirclePause size={13} aria-hidden="true" />
            <span>停止</span>
          </button>
        ) : null}
        {!task.taskControl && canApprove ? (
          <>
            <button type="button" aria-label="确认" onClick={onApprove}>
              <Play size={13} aria-hidden="true" />
              <span>确认</span>
            </button>
            <button type="button" aria-label="拒绝" onClick={onDeny}>
              <CirclePause size={13} aria-hidden="true" />
              <span>拒绝</span>
            </button>
          </>
        ) : null}
      </div>

      <div className="dashboard-runtime-strip" aria-label="运行偏好">
        <span>agent</span>
        <span>{plannerProviderDisplay.runtimeLabel}</span>
      </div>
    </section>
  );
}

export type PetSkinSettingsFeedback = {
  kind: "status" | "error";
  message: string;
};

export function PetSkinSettingsPanel({
  activeAtlas,
  installedAtlas,
  previewAtlas,
  busy,
  feedback,
  onSelectCandidate,
  onBeginImport,
  onApplyPreview,
  onCancelPreview,
  onReset
}: {
  activeAtlas: PetAtlas;
  installedAtlas: PetAtlas | null;
  previewAtlas: PetAtlas | null;
  busy: boolean;
  feedback: PetSkinSettingsFeedback | null;
  onSelectCandidate: (skinId: string) => void;
  onBeginImport: () => void;
  onApplyPreview: () => void;
  onCancelPreview: () => void;
  onReset: () => void;
}) {
  const choiceName = useId();
  const candidateAtlas = previewAtlas ?? activeAtlas;
  const localAtlas = previewAtlas?.source === "custom-user"
    ? previewAtlas
    : installedAtlas ?? (activeAtlas.source === "custom-user" ? activeAtlas : null);

  return (
    <section
      className="app-policy-panel pet-skin-panel"
      aria-busy={busy}
      aria-label="Pet skin 设置"
      data-active-skin={activeAtlas.slug}
      data-preview-skin={previewAtlas?.slug ?? ""}
    >
      <div className="app-policy-heading pet-skin-heading">
        <strong>Pet skin</strong>
        <span>当前：{activeAtlas.displayName}</span>
      </div>

      <fieldset
        className="pet-skin-choices"
        aria-label="皮肤候选"
        disabled={busy}
        role="radiogroup"
      >
        <legend className="sr-only">皮肤候选</legend>
        <label className="pet-skin-choice" data-selected={candidateAtlas.slug === DEFAULT_PET_SKIN_ID}>
          <input
            type="radio"
            name={choiceName}
            value={DEFAULT_PET_SKIN_ID}
            checked={candidateAtlas.slug === DEFAULT_PET_SKIN_ID}
            onChange={() => onSelectCandidate(DEFAULT_PET_SKIN_ID)}
          />
          <span>
            <strong>默认黑猫</strong>
            <small>内置皮肤</small>
          </span>
          {activeAtlas.slug === DEFAULT_PET_SKIN_ID ? <em>当前</em> : null}
        </label>

        {localAtlas ? (
          <label className="pet-skin-choice" data-selected={candidateAtlas.slug === localAtlas.slug}>
            <input
              type="radio"
              name={choiceName}
              value={localAtlas.slug}
              checked={candidateAtlas.slug === localAtlas.slug}
              onChange={() => onSelectCandidate(localAtlas.slug)}
            />
            <span>
              <strong>{localAtlas.displayName}</strong>
              <small>仅本机</small>
            </span>
            {activeAtlas.slug === localAtlas.slug ? <em>当前</em> : null}
          </label>
        ) : null}
      </fieldset>

      <div className="pet-skin-import">
        <button
          type="button"
          aria-label="选择本地图片"
          aria-busy={busy}
          disabled={busy}
          onClick={onBeginImport}
        >
          {busy ? "正在处理…" : "选择本地图片"}
        </button>
        <div className="pet-skin-guidance">
          <p>支持 PNG、GIF、SVG、单扫描基线 JPEG，最大 16 MB。</p>
          <p>仅保存在本机；请只选择你有权使用的图片。</p>
        </div>
      </div>

      {previewAtlas ? (
        <div className="pet-skin-preview" data-state="pending">
          <div
            className="pet-skin-preview-artwork"
            role="img"
            aria-label="皮肤预览"
            data-pet-skin={previewAtlas.slug}
            style={getPetSpriteStyle("idle", previewAtlas)}
          >
            <PetSkinArtwork atlas={previewAtlas} state="idle" />
          </div>
          <div className="pet-skin-preview-copy">
            <strong>{previewAtlas.displayName}</strong>
            <span>预览中，尚未应用</span>
          </div>
          <div className="pet-skin-preview-actions">
            <button
              type="button"
              aria-label="应用并保存"
              disabled={busy}
              onClick={onApplyPreview}
            >
              应用并保存
            </button>
            <button
              type="button"
              aria-label="取消预览"
              disabled={busy}
              onClick={onCancelPreview}
            >
              取消预览
            </button>
          </div>
        </div>
      ) : null}

      {feedback ? (
        feedback.kind === "error" ? (
          <p className="pet-skin-feedback" role="alert" data-kind="error">
            {feedback.message}
          </p>
        ) : (
          <p className="pet-skin-feedback" role="status" aria-live="polite" data-kind="status">
            {feedback.message}
          </p>
        )
      ) : null}

      <div className="pet-skin-reset">
        <button
          type="button"
          aria-label="恢复默认外观"
          disabled={busy}
          onClick={onReset}
        >
          恢复默认外观
        </button>
        <span>不会删除已导入皮肤，可随时再次选择。</span>
      </div>
    </section>
  );
}

export function PetSkinArtwork({
  atlas,
  state
}: {
  atlas: PetAtlas;
  state: PetAtlasState;
}) {
  const animation = atlas.states[state];

  return (
    <span
      className={`pet-artwork pet-state-${state}`}
      aria-hidden="true"
      data-pet-artwork={atlas.slug}
      data-atlas-state={state}
      data-frame-count={animation.frames}
      style={getPetSpriteStyle(state, atlas)}
    >
      <span className="pet-motion-frame" aria-hidden="true">
        <span className="pet-sprite-frame" />
      </span>
    </span>
  );
}

export function DesktopPet({
  buttonRef,
  state,
  statusLabel,
  atlas,
  onClick,
  onContextMenu,
  onOpenSettingsFromKeyboard,
  onPointerCancel,
  onPointerDown,
  onPointerMove,
  onPointerUp
}: {
  buttonRef: Ref<HTMLButtonElement>;
  state: PetAtlasState;
  statusLabel: string;
  atlas: PetAtlas;
  onClick: () => void;
  onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onOpenSettingsFromKeyboard: () => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const animation = atlas.states[state];

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.repeat) return;
    if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      event.preventDefault();
      onOpenSettingsFromKeyboard();
      return;
    }
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      onClick();
    }
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-keyshortcuts="Enter Space Shift+F10"
      aria-label={`skfiy desktop pet, ${statusLabel}. Enter opens chat; Shift+F10 opens settings.`}
      className={`skfiy-pet pet-state-${state}`}
      data-pet-skin={atlas.slug}
      data-atlas-state={state}
      data-frame-count={animation.frames}
      data-drag-mode="manual"
      data-agent-entry="left-click"
      data-settings-entry="right-click"
      onClick={onClick}
      onContextMenu={onContextMenu}
      onKeyDown={handleKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      style={getPetSpriteStyle(state, atlas)}
    >
      <PetSkinArtwork atlas={atlas} state={state} />
    </button>
  );
}
