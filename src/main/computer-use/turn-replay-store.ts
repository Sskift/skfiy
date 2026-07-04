import type { RiskDecision } from "../../shared/types.js";

export interface FinderPlanPreviewTranscriptPayload {
  rootPath: string;
  operationCount: number;
  destructiveOperationCount: number;
  createFolders: string[];
  moveFiles: Array<{ from: string; to: string }>;
}

type IgnoredComputerUseTurnEvent =
  | { type: "locating_app" }
  | { type: "session_initialized" }
  | { type: "action_verified" }
  | { type: "recovery_attempted" }
  | { type: "screenshot_before" }
  | { type: "finder_selection_observed" }
  | { type: "plan_preview" }
  | { type: "submitted" }
  | { type: "screenshot_after" };

export type TurnReplayComputerUseEvent =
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
  | { type: "session_opened"; appName: string; title: string; pid: number }
  | { type: "app_activated"; appName: string; bundleId: string; pid?: number }
  | { type: "verification_failed"; stage: string; reason: string }
  | {
    type: "plan_confirmation_required";
    command: string;
    preview: FinderPlanPreviewTranscriptPayload;
    reason: string;
  }
  | { type: "typing"; command: string }
  | { type: "completed"; command: string; summary: string }
  | IgnoredComputerUseTurnEvent;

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
  latestTaskEvent?: TurnReplayTaskEvent;
}

export interface TurnReplayStoreOptions {
  onReplayChanged?: (replay: TurnReplay | null) => void;
}

export function createTurnReplayStore(options: TurnReplayStoreOptions = {}) {
  let hasReplay = false;
  let transcript = createEmptyTranscript();
  let latestTaskEvent: TurnReplayTaskEvent | undefined;

  const notifyReplayChanged = () => {
    options.onReplayChanged?.(readReplay());
  };

  return {
    startTurn(): void {
      hasReplay = true;
      transcript = createEmptyTranscript();
      latestTaskEvent = undefined;
      notifyReplayChanged();
    },
    recordComputerUseEvent(event: TurnReplayComputerUseEvent): void {
      if (!hasReplay) {
        return;
      }

      applyComputerUseEvent(transcript, event);
      notifyReplayChanged();
    },
    recordTaskEvent(event: TurnReplayTaskEvent): void {
      if (!hasReplay) {
        return;
      }

      latestTaskEvent = { ...event };

      notifyReplayChanged();
    },
    getReplay(): TurnReplay | null {
      return readReplay();
    }
  };

  function readReplay(): TurnReplay | null {
    if (!hasReplay) {
      return null;
    }

    return {
      transcript: readReplayTranscript(transcript, latestTaskEvent),
      ...(latestTaskEvent ? { latestTaskEvent: { ...latestTaskEvent } } : {})
    };
  }
}

function createEmptyTranscript(): TurnReplayTranscript {
  return {
    approvalRequired: false,
    outcome: "running"
  };
}

function readReplayTranscript(
  transcript: TurnReplayTranscript,
  latestTaskEvent: TurnReplayTaskEvent | undefined
): TurnReplayTranscript {
  const finalStatus = latestTaskEvent?.status;
  const replayTranscript = {
    ...transcript,
    ...(transcript.risk ? { risk: { ...transcript.risk } } : {})
  };

  if (
    finalStatus === "failed"
    || finalStatus === "denied"
    || finalStatus === "blocked"
    || finalStatus === "cancelled"
  ) {
    return {
      ...replayTranscript,
      outcome: finalStatus
    };
  }

  return replayTranscript;
}

function applyComputerUseEvent(
  transcript: TurnReplayTranscript,
  event: TurnReplayComputerUseEvent
): void {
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
