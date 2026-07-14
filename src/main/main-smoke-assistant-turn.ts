import { randomUUID } from "node:crypto";

import type { AssistantAgentTurnResult } from "./assistant-agent.js";
import { selectCommandRoute } from "./task-routing.js";

export interface SmokeAssistantTurnOptions {
  env?: NodeJS.ProcessEnv;
  createId?: () => string;
  now?: () => Date;
  isRetry?: boolean;
}

export function createSmokeAssistantAgentTaskTurn(
  input: string,
  {
    env = process.env,
    createId = () => `assistant-smoke-turn-${randomUUID()}`,
    now = () => new Date(),
    isRetry = false
  }: SmokeAssistantTurnOptions = {}
): AssistantAgentTurnResult | undefined {
  const retryPrompt = env.SKFIY_SMOKE_ASSISTANT_RETRY_PROMPT?.trim();
  const retryReply = env.SKFIY_SMOKE_ASSISTANT_RETRY_REPLY?.trim();
  if (retryPrompt && retryReply && input.trim() === retryPrompt) {
    const id = createId();
    const createdAt = now().toISOString();
    return isRetry
      ? {
          id,
          createdAt,
          status: "completed",
          providerLabel: "Codex",
          message: retryReply,
          route: {
            kind: "chat",
            reason: "UI smoke verifies provider-only safe retry without live provider quota."
          },
          toolCalls: [],
          cancellation: { requested: false }
        }
      : {
          id,
          createdAt,
          status: "failed",
          providerLabel: "Codex",
          message: "Deterministic UI smoke provider failure.",
          error: { message: "Deterministic UI smoke provider failure." },
          route: {
            kind: "chat",
            reason: "UI smoke creates one provider-only failure for safe retry."
          },
          toolCalls: [],
          cancellation: { requested: false }
        };
  }

  const smokePrompt = env.SKFIY_SMOKE_ASSISTANT_PROMPT?.trim();
  const smokeReply = env.SKFIY_SMOKE_ASSISTANT_REPLY?.trim();
  if (smokePrompt && smokeReply && input.trim() === smokePrompt) {
    return {
      id: createId(),
      createdAt: now().toISOString(),
      status: "completed",
      providerLabel: "Codex",
      message: smokeReply,
      route: {
        kind: "chat",
        reason: "UI smoke uses a deterministic assistant reply to avoid live provider quota."
      },
      toolCalls: [],
      cancellation: { requested: false }
    };
  }

  if (env.SKFIY_SMOKE_ASSISTANT_COMPUTER_USE === "1") {
    const route = selectCommandRoute(input);
    if (route.kind === "blocked") {
      const createdAt = now().toISOString();
      return {
        id: createId(),
        createdAt,
        status: "completed",
        providerLabel: "Codex",
        message: "skfiy 的 smoke Background Agent fixture 保留了不可执行的路由结果。",
        route,
        toolCalls: [],
        cancellation: { requested: false }
      };
    }
    if (
      route.kind === "chrome"
      || route.kind === "finder"
      || route.kind === "ghostty"
      || route.kind === "desktop"
      || route.kind === "tmux_supervision"
    ) {
      const createdAt = now().toISOString();
      const id = createId();
      return {
        id,
        createdAt,
        status: "completed",
        providerLabel: "Codex",
        message: "我会通过 skfiy 的 smoke Background Agent fixture 请求受控的 Computer Use。",
        route,
        toolCalls: [
          {
            id: `${id}-tool-1`,
            type: "computer-use",
            name: "desktop-control",
            status: "planned",
            createdAt,
            input: {
              command: input.trim(),
              route
            }
          }
        ],
        cancellation: { requested: false }
      };
    }
  }

  return undefined;
}
