import type {
  AssistantAgentProviderState,
  AssistantAgentSettings,
  AssistantAgentTurnResult
} from "./assistant-agent.js";
import {
  readStopTurnHotkeyStatus,
  type StopTurnHotkeyStatus
} from "./stop-turn-hotkey.js";

export { createBrowserPageContextReadFailure } from "./chrome/main-browser-context-reader.js";
export { readAssistantComputerUseToolCall } from "./main-assistant-computer-use-plan.js";

export interface AssistantAgentSettingsResponse {
  settings: AssistantAgentSettings;
  providers: AssistantAgentProviderState[];
}

export interface RuntimeStatusResponse {
  stopTurnHotkey: StopTurnHotkeyStatus;
}

export function createAssistantAgentSettingsResponse(
  settings: AssistantAgentSettings,
  providers: AssistantAgentProviderState[]
): AssistantAgentSettingsResponse {
  return {
    settings,
    providers
  };
}

export function createRuntimeStatusResponse(
  stopTurnHotkeyRegistered: boolean
): RuntimeStatusResponse {
  return {
    stopTurnHotkey: readStopTurnHotkeyStatus(stopTurnHotkeyRegistered)
  };
}

export function createAssistantAgentTaskMessage(turn: AssistantAgentTurnResult): string {
  if (turn.status === "completed") {
    return `${turn.providerLabel}: ${turn.message}`;
  }

  if (turn.status === "cancelled") {
    return `${turn.providerLabel} turn stopped.`;
  }

  // Provider errors can contain full CLI arguments, recalled memory, Browser Context,
  // or stderr. Keep those details out of renderer events and durable conversation history.
  return `${turn.providerLabel} failed to complete this reply. Check Background Agent readiness and retry.`;
}
