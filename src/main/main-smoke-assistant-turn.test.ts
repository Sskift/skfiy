import { describe, expect, it } from "vitest";

import { createSmokeAssistantAgentTaskTurn } from "./main-smoke-assistant-turn";

const createdAt = "2026-07-10T06:00:00.000Z";

describe("main smoke assistant turn", () => {
  it("creates a deterministic Computer Use tool turn for supported smoke routes", () => {
    expect(createSmokeAssistantAgentTaskTurn("观察 Chrome 当前页面并提取正文", {
      env: { SKFIY_SMOKE_ASSISTANT_COMPUTER_USE: "1" },
      createId: () => "assistant-smoke-turn-test",
      now: () => new Date(createdAt)
    })).toEqual({
      id: "assistant-smoke-turn-test",
      createdAt,
      status: "completed",
      providerLabel: "Codex",
      message: "我会通过 skfiy 的 smoke Background Agent fixture 请求受控的 Computer Use。",
      route: {
        kind: "chrome",
        bundleId: "com.google.Chrome"
      },
      toolCalls: [{
        id: "assistant-smoke-turn-test-tool-1",
        type: "computer-use",
        name: "desktop-control",
        status: "planned",
        createdAt,
        input: {
          command: "观察 Chrome 当前页面并提取正文",
          route: {
            kind: "chrome",
            bundleId: "com.google.Chrome"
          }
        }
      }],
      cancellation: { requested: false }
    });
  });

  it("creates a bounded chat reply only for the configured smoke prompt", () => {
    const options = {
      env: {
        SKFIY_SMOKE_ASSISTANT_PROMPT: "Who are you?",
        SKFIY_SMOKE_ASSISTANT_REPLY: "I am skfiy.",
        SKFIY_SMOKE_ASSISTANT_COMPUTER_USE: "1"
      },
      createId: () => "assistant-smoke-turn-chat",
      now: () => new Date(createdAt)
    };

    expect(createSmokeAssistantAgentTaskTurn("Who are you?", options)).toMatchObject({
      id: "assistant-smoke-turn-chat",
      createdAt,
      status: "completed",
      message: "I am skfiy.",
      route: { kind: "chat" },
      toolCalls: []
    });
    expect(createSmokeAssistantAgentTaskTurn("Different prompt", options)).toBeUndefined();
  });

  it("creates a deterministic provider failure that only succeeds on safe retry", () => {
    const options = {
      env: {
        SKFIY_SMOKE_ASSISTANT_RETRY_PROMPT: "Retry this provider turn",
        SKFIY_SMOKE_ASSISTANT_RETRY_REPLY: "Provider retry recovered.",
        SKFIY_SMOKE_ASSISTANT_COMPUTER_USE: "1"
      },
      createId: () => "assistant-smoke-turn-retry",
      now: () => new Date(createdAt)
    };

    expect(createSmokeAssistantAgentTaskTurn("Retry this provider turn", options)).toMatchObject({
      id: "assistant-smoke-turn-retry",
      status: "failed",
      error: { message: "Deterministic UI smoke provider failure." },
      route: { kind: "chat" },
      toolCalls: []
    });
    expect(createSmokeAssistantAgentTaskTurn("Retry this provider turn", {
      ...options,
      isRetry: true
    })).toMatchObject({
      id: "assistant-smoke-turn-retry",
      status: "completed",
      message: "Provider retry recovered.",
      route: { kind: "chat" },
      toolCalls: []
    });
  });

  it("creates a generic desktop smoke turn for named visible-app goals", () => {
    expect(createSmokeAssistantAgentTaskTurn("在 Safari 点击登录按钮", {
      env: { SKFIY_SMOKE_ASSISTANT_COMPUTER_USE: "1" },
      createId: () => "assistant-smoke-turn-desktop",
      now: () => new Date(createdAt)
    })).toMatchObject({
      id: "assistant-smoke-turn-desktop",
      status: "completed",
      route: {
        kind: "desktop",
        bundleId: "skfiy.unresolved.desktop-target"
      },
      toolCalls: [{
        input: {
          command: "在 Safari 点击登录按钮",
          route: { kind: "desktop" }
        }
      }]
    });
  });

  it("keeps policy-blocked smoke routes deterministic without planning an executable tool call", () => {
    expect(createSmokeAssistantAgentTaskTurn("在 Ghostty 执行 rm -rf ~/Desktop/demo", {
      env: { SKFIY_SMOKE_ASSISTANT_COMPUTER_USE: "1" },
      createId: () => "assistant-smoke-turn-blocked",
      now: () => new Date(createdAt)
    })).toEqual({
      id: "assistant-smoke-turn-blocked",
      createdAt,
      status: "completed",
      providerLabel: "Codex",
      message: "skfiy 的 smoke Background Agent fixture 保留了不可执行的路由结果。",
      route: {
        kind: "blocked",
        reason: "Route policy blocks destructive or sensitive terminal commands before Computer Use.",
        targetRoute: {
          kind: "ghostty",
          bundleId: "com.mitchellh.ghostty"
        }
      },
      toolCalls: [],
      cancellation: { requested: false }
    });
  });
});
