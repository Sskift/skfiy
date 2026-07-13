import type { RiskDecision } from "../../shared/types.js";
import {
  evaluateGroundingCoverage,
  type GroundingCoverageEvaluation
} from "./grounding-evaluation.js";
import { extractObservedElementsFromAppState } from "./observed-elements.js";
import type { DesktopAppState, FinderSelectionResult } from "./types.js";
import {
  cloneFinderExecutionReport,
  type FinderExecutionReport
} from "../../shared/finder-execution-report.js";

export interface FinderPlanPreviewTranscriptPayload {
  rootPath: string;
  operationCount: number;
  destructiveOperationCount: number;
  itemCount?: number;
  collisionPolicy?: "cancel" | "skip" | "rename" | "replace";
  collisionCount?: number;
  skippedItemCount?: number;
  replacementCount?: number;
  createFolders: string[];
  moveFiles: Array<{ from: string; to: string }>;
  copyFiles?: Array<{ from: string; to: string }>;
}

export interface ChromeSubmitConfirmationTranscriptPayload {
  schemaVersion: 1;
  url: string;
  fieldSelectors: string[];
  submitSelector: string;
}

export type ComputerUseTurnEvent =
  | { type: "started"; command: string; risk: RiskDecision }
  | { type: "approval_required"; command: string; risk: RiskDecision }
  | {
    type: "submit_confirmation_required";
    command: string;
    binding: ChromeSubmitConfirmationTranscriptPayload;
    reason: string;
  }
  | {
    type: "tool_call";
    turnId: string;
    toolCallId: string;
    command: string;
    route: string;
    status: "planned" | "approval_required" | "running" | "completed" | "denied" | "blocked" | "failed" | "cancelled";
  }
  | {
    type: "approval_decision";
    turnId: string;
    toolCallId: string;
    command: string;
    route: string;
    decision: "approved" | "denied" | "bypassed";
    reason?: string;
  }
  | {
    type: "tool_result";
    turnId: string;
    toolCallId: string;
    command: string;
    route: string;
    status: "completed" | "denied" | "blocked" | "failed" | "cancelled";
    summary?: string;
    evidence?: {
      summary: string;
      artifacts?: string[];
    };
    finderExecutionReport?: FinderExecutionReport;
  }
  | {
    type: "planner_resolved";
    providerLabel: string;
    input: string;
    command: string;
    rationale?: string;
  }
  | { type: "locating_app"; appName: string }
  | { type: "session_opened"; appName: string; title: string; pid: number }
  | { type: "app_activated"; appName: string; bundleId: string; pid?: number }
  | {
    type: "fallback_switch";
    from: string;
    to: string;
    stage: string;
    reason: string;
  }
  | { type: "session_initialized"; title: string; marker: string }
  | {
    type: "action_verified";
    actionType: string;
    status: "passed" | "failed" | "needs_user_confirmation";
    message?: string;
    reason?: string;
  }
  | { type: "verification_failed"; stage: string; code?: string; reason: string }
  | {
    type: "recovery_attempted";
    stage: string;
    action: "activate" | "open" | "reobserve";
    reason: string;
  }
  | { type: "screenshot_before"; path: string; observation: DesktopAppState }
  | { type: "finder_selection_observed"; context: FinderSelectionResult }
  | { type: "plan_preview"; preview: FinderPlanPreviewTranscriptPayload }
  | {
    type: "plan_confirmation_required";
    command: string;
    preview: FinderPlanPreviewTranscriptPayload;
    reason: string;
  }
  | { type: "typing"; command: string }
  | { type: "submitted"; key: "enter" }
  | { type: "screenshot_after"; path: string; observation: DesktopAppState }
  | { type: "completed"; command: string; summary: string }
  | {
    type: "cancelled";
    command: string;
    summary: string;
    finderExecutionReport: FinderExecutionReport;
  };

export interface TurnTranscriptApp {
  name: string;
  bundleId?: string;
  pid?: number;
}

export interface TurnTranscriptScreenshot {
  stage: "before" | "after";
  path: string;
  bundleId: string;
  pid?: number;
  accessibilityTrusted?: boolean;
  grounding: GroundingCoverageEvaluation;
}

export interface TurnTranscriptPlanner {
  providerLabel: string;
  input: string;
  command: string;
  rationale?: string;
}

export type TurnTranscriptAction =
  | {
    type: "tool_call";
    turnId: string;
    toolCallId: string;
    route: string;
    status: "planned" | "approval_required" | "running" | "completed" | "denied" | "blocked" | "failed" | "cancelled";
    command: string;
  }
  | {
    type: "approval_decision";
    turnId: string;
    toolCallId: string;
    route: string;
    decision: "approved" | "denied" | "bypassed";
    reason?: string;
  }
  | {
    type: "tool_result";
    turnId: string;
    toolCallId: string;
    route: string;
    status: "completed" | "denied" | "blocked" | "failed" | "cancelled";
    summary?: string;
    evidenceSummary?: string;
    artifactCount: number;
    finderExecutionReport?: FinderExecutionReport;
  }
  | { type: "plan"; providerLabel: string; command: string; rationale?: string }
  | { type: "open_session"; appName: string; pid: number }
  | { type: "activate_app"; appName: string; bundleId: string; pid?: number }
  | { type: "type_text"; text: string }
  | { type: "press_key"; key: "enter" }
  | {
    type: "observe_finder_selection";
    source: FinderSelectionResult["source"];
    frontmostBundleId?: string;
    targetPath?: string;
    selectedCount: number;
  }
  | {
    type: "preview_finder_plan";
    rootPath: string;
    operationCount: number;
    destructiveOperationCount: number;
    createFolderCount: number;
    moveFileCount: number;
    copyFileCount?: number;
    itemCount?: number;
    collisionPolicy?: "cancel" | "skip" | "rename" | "replace";
    collisionCount?: number;
    skippedItemCount?: number;
    replacementCount?: number;
  }
  | {
    type: "confirm_finder_plan";
    rootPath: string;
    operationCount: number;
    destructiveOperationCount: number;
    reason: string;
  }
  | {
    type: "confirm_chrome_submit";
    url: string;
    fieldSelectors: string[];
    submitSelector: string;
    reason: string;
  }
  | {
    type: "recover";
    action: "activate" | "open" | "reobserve";
    stage: string;
    reason: string;
  }
  | {
    type: "verify";
    actionType: string;
    status: "passed" | "failed" | "needs_user_confirmation";
    message?: string;
    reason?: string;
  }
  | { type: "switch_control"; from: string; to: string; stage: string; reason: string };

export type TurnTranscriptOutcome =
  | "completed"
  | "approval_required"
  | "needs_confirmation"
  | "needs_clarification"
  | "verification_failed"
  | "denied"
  | "blocked"
  | "cancelled"
  | "failed"
  | "running";

export interface TurnTranscript {
  command?: string;
  risk?: RiskDecision;
  planner?: TurnTranscriptPlanner;
  approvalRequired: boolean;
  apps: TurnTranscriptApp[];
  screenshots: TurnTranscriptScreenshot[];
  actions: TurnTranscriptAction[];
  outcome: TurnTranscriptOutcome;
}

export function createTurnTranscript(
  events: readonly ComputerUseTurnEvent[]
): TurnTranscript {
  const apps = new Map<string, TurnTranscriptApp>();
  const screenshots: TurnTranscriptScreenshot[] = [];
  const actions: TurnTranscriptAction[] = [];
  let command: string | undefined;
  let risk: RiskDecision | undefined;
  let planner: TurnTranscriptPlanner | undefined;
  let approvalRequired = false;
  let outcome: TurnTranscriptOutcome = "running";

  for (const event of events) {
    switch (event.type) {
      case "started":
        command = sanitizeTurnTranscriptReplayText(event.command);
        risk = event.risk;
        break;
      case "approval_required":
        command = sanitizeTurnTranscriptReplayText(event.command);
        risk = event.risk;
        approvalRequired = true;
        outcome = "approval_required";
        break;
      case "submit_confirmation_required":
        command = sanitizeTurnTranscriptReplayText(event.command);
        approvalRequired = true;
        outcome = "approval_required";
        actions.push({
          type: "confirm_chrome_submit",
          url: sanitizeTurnTranscriptReplayText(event.binding.url),
          fieldSelectors: event.binding.fieldSelectors.map(sanitizeTurnTranscriptReplayText),
          submitSelector: sanitizeTurnTranscriptReplayText(event.binding.submitSelector),
          reason: sanitizeTurnTranscriptReplayText(event.reason)
        });
        mergeApp(apps, {
          name: "Chrome",
          bundleId: "com.google.Chrome"
        });
        break;
      case "tool_call":
        command = sanitizeTurnTranscriptReplayText(event.command);
        if (event.status === "approval_required") {
          approvalRequired = true;
          outcome = "approval_required";
        } else if (event.status === "running" || event.status === "planned") {
          outcome = "running";
        } else {
          outcome = event.status;
        }
        actions.push({
          type: "tool_call",
          turnId: event.turnId,
          toolCallId: event.toolCallId,
          route: event.route,
          status: event.status,
          command: sanitizeTurnTranscriptReplayText(event.command)
        });
        break;
      case "approval_decision":
        command = sanitizeTurnTranscriptReplayText(event.command);
        approvalRequired = true;
        actions.push({
          type: "approval_decision",
          turnId: event.turnId,
          toolCallId: event.toolCallId,
          route: event.route,
          decision: event.decision,
          reason: event.reason
        });
        break;
      case "tool_result":
        command = sanitizeTurnTranscriptReplayText(event.command);
        outcome = event.status;
        actions.push({
          type: "tool_result",
          turnId: event.turnId,
          toolCallId: event.toolCallId,
          route: event.route,
          status: event.status,
          summary: event.summary
            ? sanitizeTurnTranscriptReplayText(event.summary)
            : undefined,
          evidenceSummary: event.evidence?.summary
            ? sanitizeTurnTranscriptReplayText(event.evidence.summary)
            : undefined,
          artifactCount: event.evidence?.artifacts?.length ?? 0,
          ...(event.finderExecutionReport ? {
            finderExecutionReport: cloneFinderExecutionReport(event.finderExecutionReport)
          } : {})
        });
        break;
      case "planner_resolved":
        planner = {
          providerLabel: event.providerLabel,
          input: sanitizeTurnTranscriptReplayText(event.input),
          command: sanitizeTurnTranscriptReplayText(event.command),
          rationale: event.rationale
            ? sanitizeTurnTranscriptReplayText(event.rationale)
            : undefined
        };
        actions.push({
          type: "plan",
          providerLabel: event.providerLabel,
          command: sanitizeTurnTranscriptReplayText(event.command),
          rationale: event.rationale
            ? sanitizeTurnTranscriptReplayText(event.rationale)
            : undefined
        });
        break;
      case "session_opened":
        actions.push({ type: "open_session", appName: event.appName, pid: event.pid });
        mergeApp(apps, { name: event.appName, pid: event.pid });
        break;
      case "app_activated":
        actions.push({
          type: "activate_app",
          appName: event.appName,
          bundleId: event.bundleId,
          pid: event.pid
        });
        mergeApp(apps, {
          name: event.appName,
          bundleId: event.bundleId,
          pid: event.pid
        });
        break;
      case "recovery_attempted":
        actions.push({
          type: "recover",
          action: event.action,
          stage: event.stage,
          reason: event.reason
        });
        break;
      case "fallback_switch":
        actions.push({
          type: "switch_control",
          from: event.from,
          to: event.to,
          stage: event.stage,
          reason: event.reason
        });
        break;
      case "screenshot_before":
      case "screenshot_after":
        screenshots.push(createScreenshot(event));
        break;
      case "finder_selection_observed":
        actions.push({
          type: "observe_finder_selection",
          source: event.context.source,
          frontmostBundleId: event.context.frontmostBundleId,
          targetPath: event.context.targetPath
            ? sanitizeTurnTranscriptReplayText(event.context.targetPath)
            : undefined,
          selectedCount: event.context.selection.length
        });
        mergeApp(apps, {
          name: "Finder",
          bundleId: "com.apple.finder"
        });
        break;
      case "plan_preview":
        actions.push({
          type: "preview_finder_plan",
          rootPath: sanitizeTurnTranscriptReplayText(event.preview.rootPath),
          operationCount: event.preview.operationCount,
          destructiveOperationCount: event.preview.destructiveOperationCount,
          createFolderCount: event.preview.createFolders.length,
          moveFileCount: event.preview.moveFiles.length,
          copyFileCount: event.preview.copyFiles?.length ?? 0,
          ...(event.preview.itemCount !== undefined ? { itemCount: event.preview.itemCount } : {}),
          ...(event.preview.collisionPolicy ? {
            collisionPolicy: event.preview.collisionPolicy
          } : {}),
          ...(event.preview.collisionCount !== undefined ? {
            collisionCount: event.preview.collisionCount
          } : {}),
          ...(event.preview.skippedItemCount !== undefined ? {
            skippedItemCount: event.preview.skippedItemCount
          } : {}),
          ...(event.preview.replacementCount !== undefined ? {
            replacementCount: event.preview.replacementCount
          } : {})
        });
        mergeApp(apps, {
          name: "Finder",
          bundleId: "com.apple.finder"
        });
        break;
      case "plan_confirmation_required":
        command = sanitizeTurnTranscriptReplayText(event.command);
        approvalRequired = true;
        outcome = "needs_confirmation";
        actions.push({
          type: "confirm_finder_plan",
          rootPath: sanitizeTurnTranscriptReplayText(event.preview.rootPath),
          operationCount: event.preview.operationCount,
          destructiveOperationCount: event.preview.destructiveOperationCount,
          reason: event.reason
        });
        mergeApp(apps, {
          name: "Finder",
          bundleId: "com.apple.finder"
        });
        break;
      case "typing":
        actions.push({ type: "type_text", text: event.command });
        break;
      case "submitted":
        actions.push({ type: "press_key", key: event.key });
        break;
      case "action_verified":
        actions.push({
          type: "verify",
          actionType: event.actionType,
          status: event.status,
          message: event.message ? sanitizeTurnTranscriptReplayText(event.message) : undefined,
          reason: event.reason ? sanitizeTurnTranscriptReplayText(event.reason) : undefined
        });

        if (event.status === "needs_user_confirmation") {
          outcome = "needs_confirmation";
        } else if (event.status !== "passed") {
          outcome = "verification_failed";
        }
        break;
      case "verification_failed":
        outcome = "failed";
        break;
      case "completed":
        command = sanitizeTurnTranscriptReplayText(event.command);
        outcome = "completed";
        break;
      case "cancelled":
        command = sanitizeTurnTranscriptReplayText(event.command);
        outcome = "cancelled";
        break;
    }
  }

  return {
    command,
    risk,
    planner,
    approvalRequired,
    apps: Array.from(apps.values()),
    screenshots,
    actions,
    outcome
  };
}

function sanitizeTurnTranscriptReplayText(value: string): string {
  return value
    .replace(/\b(token|password|secret|api[_-]?key)=([^\s&]+)/gi, "$1=[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [redacted]")
    .replace(/(?:file:\/\/)?\/(?:Users|tmp|private\/tmp|var|repo)(?:\/[^\s"'`<>)]*)?/gu, "[path]");
}

function mergeApp(apps: Map<string, TurnTranscriptApp>, next: TurnTranscriptApp): void {
  const key = `${next.name}:${next.pid ?? ""}`;
  apps.set(key, {
    ...apps.get(key),
    ...next
  });
}

function createScreenshot(
  event: Extract<ComputerUseTurnEvent, { type: "screenshot_before" | "screenshot_after" }>
): TurnTranscriptScreenshot {
  return {
    stage: event.type === "screenshot_before" ? "before" : "after",
    path: event.path,
    bundleId: event.observation.bundleId,
    pid: event.observation.pid,
    accessibilityTrusted: event.observation.accessibilityTrusted,
    grounding: evaluateGroundingCoverage({
      state: event.observation,
      elements: extractObservedElementsFromAppState(event.observation),
      ocrLabels: event.observation.ocrLabels
    })
  };
}
