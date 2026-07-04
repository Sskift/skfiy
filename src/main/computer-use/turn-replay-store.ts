import type { RiskDecision } from "../../shared/types.js";
import type { DesktopAppState, FinderSelectionResult } from "./types.js";

export interface FinderPlanPreviewTranscriptPayload {
  rootPath: string;
  operationCount: number;
  destructiveOperationCount: number;
  createFolders: string[];
  moveFiles: Array<{ from: string; to: string }>;
}

export type ComputerUseTurnEvent =
  | { type: "started"; command: string; risk: RiskDecision }
  | { type: "approval_required"; command: string; risk: RiskDecision }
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
  }
  | { type: "locating_app"; appName: string }
  | { type: "session_opened"; appName: string; title: string; pid: number }
  | { type: "app_activated"; appName: string; bundleId: string; pid?: number }
  | { type: "session_initialized"; title: string; marker: string }
  | {
    type: "action_verified";
    actionType: string;
    status: "passed" | "failed" | "needs_user_confirmation";
    message?: string;
    reason?: string;
  }
  | { type: "verification_failed"; stage: string; reason: string }
  | { type: "recovery_attempted"; stage: string; action: "activate" | "open"; reason: string }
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
  | { type: "completed"; command: string; summary: string };

export type TurnReplayTaskStatus =
  | "idle"
  | "planned"
  | "observing"
  | "executing"
  | "approval_required"
  | "needs_confirmation"
  | "running"
  | "completed"
  | "denied"
  | "blocked"
  | "cancelled"
  | "failed";

export interface TurnReplayTaskEvent {
  status: TurnReplayTaskStatus;
  message?: string;
  command?: string;
  turnId?: string;
  toolCallId?: string;
  route?: string;
}

export type TurnReplayOutcome =
  | "completed"
  | "approval_required"
  | "verification_failed"
  | "denied"
  | "blocked"
  | "cancelled"
  | "failed"
  | "running";

export interface TurnReplayTranscript {
  command?: string;
  risk?: RiskDecision;
  approvalRequired: boolean;
  approvalState?: "approved" | "denied" | "bypassed";
  targetApp?: string;
  targetBundleId?: string;
  outcome: TurnReplayOutcome;
}

export interface TurnReplay {
  transcript: TurnReplayTranscript;
  timeline: TurnReplayTaskEvent[];
}

export interface TurnReplayStoreOptions {
  onReplayChanged?: (replay: TurnReplay | null) => void;
}

export function createTurnReplayStore(options: TurnReplayStoreOptions = {}) {
  let active = false;
  let hasReplay = false;
  let computerUseEvents: ComputerUseTurnEvent[] = [];
  let timeline: TurnReplayTaskEvent[] = [];

  const notifyReplayChanged = () => {
    options.onReplayChanged?.(readReplay());
  };

  return {
    startTurn(): void {
      active = true;
      hasReplay = true;
      computerUseEvents = [];
      timeline = [];
      notifyReplayChanged();
    },
    recordComputerUseEvent(event: ComputerUseTurnEvent): void {
      if (!hasReplay) {
        return;
      }

      computerUseEvents = [...computerUseEvents, event];

      if (event.type === "completed") {
        active = false;
      }
      notifyReplayChanged();
    },
    recordTaskEvent(event: TurnReplayTaskEvent): void {
      if (!hasReplay) {
        return;
      }

      timeline = [...timeline, { ...event }];

      if (
        event.status === "completed"
        || event.status === "failed"
        || event.status === "denied"
        || event.status === "blocked"
        || event.status === "cancelled"
        || event.status === "needs_confirmation"
        || event.status === "idle"
      ) {
        active = false;
      }
      notifyReplayChanged();
    },
    getReplay(): TurnReplay | null {
      return readReplay();
    }
  };

  function readReplay(): TurnReplay | null {
    if (!hasReplay && !active) {
      return null;
    }

    return {
      transcript: createReplayTranscript(computerUseEvents, timeline),
      timeline: timeline.map((event) => ({ ...event }))
    };
  }
}

function createReplayTranscript(
  events: readonly ComputerUseTurnEvent[],
  timeline: readonly TurnReplayTaskEvent[]
): TurnReplayTranscript {
  const transcript = summarizeComputerUseEvents(events);
  const finalStatus = timeline.at(-1)?.status;

  if (
    finalStatus === "failed"
    || finalStatus === "denied"
    || finalStatus === "blocked"
    || finalStatus === "cancelled"
  ) {
    return {
      ...transcript,
      outcome: finalStatus
    };
  }

  return transcript;
}

function summarizeComputerUseEvents(events: readonly ComputerUseTurnEvent[]): TurnReplayTranscript {
  const transcript: TurnReplayTranscript = {
    approvalRequired: false,
    outcome: "running"
  };

  for (const event of events) {
    switch (event.type) {
      case "started":
        transcript.command = event.command;
        transcript.risk = event.risk;
        break;
      case "approval_required":
        transcript.command = event.command;
        transcript.risk = event.risk;
        transcript.approvalRequired = true;
        transcript.outcome = "approval_required";
        break;
      case "tool_call":
        transcript.command = event.command;
        if (event.status === "approval_required") {
          transcript.approvalRequired = true;
          transcript.outcome = "approval_required";
        } else if (event.status === "running" || event.status === "planned") {
          transcript.outcome = "running";
        } else {
          transcript.outcome = event.status;
        }
        break;
      case "approval_decision":
        transcript.command = event.command;
        transcript.approvalRequired = true;
        transcript.approvalState = event.decision;
        break;
      case "tool_result":
        transcript.command = event.command;
        transcript.outcome = event.status;
        break;
      case "app_activated":
        transcript.targetApp = event.appName;
        transcript.targetBundleId = event.bundleId;
        break;
      case "session_opened":
        transcript.targetApp = event.appName;
        break;
      case "plan_confirmation_required":
        transcript.command = event.command;
        transcript.approvalRequired = true;
        transcript.outcome = "approval_required";
        break;
      case "typing":
      case "completed":
        transcript.command = event.command;
        if (event.type === "completed") {
          transcript.outcome = "completed";
        }
        break;
      case "verification_failed":
        transcript.outcome = "verification_failed";
        break;
    }
  }

  return transcript;
}
