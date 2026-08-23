import { describe, expect, it } from "vitest";

import {
  isEnabledEnvFlag,
  readAutomationMonitorId,
  readBrowserContextTabId,
  readFiniteNumber,
  readConversationRenameRequest,
  readConversationRetryRequest,
  readConversationSessionId,
  readMode,
  readPermissionSettingsTarget,
  readMeasuredPanelSize,
  readPetPanelPlacement,
  readPetWindowMode,
  readRunCommandRequest,
  readFinderCollisionPolicySelectionRequest,
  readTaskApprovalDecisionRequest,
  readTmuxMonitorInput,
  readVisiblePetRect
} from "./main-ipc-payload";

describe("main IPC payload helpers", () => {
  it("normalizes command and settings mode payloads", () => {
    expect(readMode("quiet")).toBe("quiet");
    expect(readMode("active")).toBe("active");
    expect(readMode("unexpected")).toBe("active");
    expect(readMode(undefined)).toBe("active");

    expect(readPetWindowMode("compact")).toBe("compact");
    expect(readPetWindowMode("expanded")).toBe("expanded");
    expect(readPetWindowMode("wide")).toBeUndefined();

    expect(readPetPanelPlacement("above-left")).toBe("above-left");
    expect(readPetPanelPlacement("above-right")).toBe("above-right");
    expect(readPetPanelPlacement("below-left")).toBe("below-left");
    expect(readPetPanelPlacement("below-right")).toBe("below-right");
    expect(readPetPanelPlacement("center")).toBeUndefined();

    expect(readPermissionSettingsTarget("screen-recording")).toBe("screen-recording");
    expect(readPermissionSettingsTarget("accessibility")).toBe("accessibility");
    expect(readPermissionSettingsTarget("automation-finder")).toBe("automation-finder");
  });

  it("normalizes run-command requests without main-process side effects", () => {
    expect(readRunCommandRequest("  organize Downloads  ", { mode: "quiet" })).toEqual({
      ok: true,
      command: "organize Downloads",
      mode: "quiet"
    });
    expect(readRunCommandRequest("open Chrome", { mode: "unexpected" })).toEqual({
      ok: true,
      command: "open Chrome",
      mode: "active"
    });
    expect(readRunCommandRequest("open Chrome", null)).toEqual({
      ok: true,
      command: "open Chrome",
      mode: "active"
    });

    expect(readRunCommandRequest(42, { mode: "active" })).toEqual({
      ok: false,
      message: "Command must be text."
    });
    expect(readRunCommandRequest("  ", { mode: "quiet" })).toEqual({
      ok: false,
      message: "No command was provided."
    });
  });

  it("accepts only bounded conversation session operation payloads", () => {
    expect(readConversationSessionId("  session-123  ")).toBe("session-123");
    expect(readConversationSessionId(" ")).toBeUndefined();
    expect(readConversationSessionId(42)).toBeUndefined();
    expect(readConversationSessionId("x".repeat(201))).toBeUndefined();

    expect(readConversationRenameRequest({
      sessionId: " session-123 ",
      title: "  Project   notes  "
    })).toEqual({
      sessionId: "session-123",
      title: "Project notes"
    });
    expect(readConversationRenameRequest({
      sessionId: "session-123",
      title: " "
    })).toBeUndefined();
    expect(readConversationRenameRequest({
      sessionId: "session-123",
      title: "x".repeat(121)
    })).toBeUndefined();

    expect(readConversationRetryRequest({
      sessionId: "session-123",
      turnId: "assistant-turn-456",
      requestId: "retry-request-789"
    })).toEqual({
      sessionId: "session-123",
      turnId: "assistant-turn-456",
      requestId: "retry-request-789"
    });
    expect(readConversationRetryRequest({
      sessionId: "session-123",
      turnId: "",
      requestId: "retry-request-789"
    })).toBeUndefined();
    expect(readConversationRetryRequest(null)).toBeUndefined();
  });

  it("accepts only positive bounded Chrome tab identifiers", () => {
    expect(readBrowserContextTabId(42)).toBe(42);
    expect(readBrowserContextTabId(2_147_483_647)).toBe(2_147_483_647);
    expect(readBrowserContextTabId(0)).toBeUndefined();
    expect(readBrowserContextTabId(-1)).toBeUndefined();
    expect(readBrowserContextTabId(1.5)).toBeUndefined();
    expect(readBrowserContextTabId("42")).toBeUndefined();
    expect(readBrowserContextTabId(2_147_483_648)).toBeUndefined();
  });

  it("accepts only exact bounded Task Control approval identities", () => {
    expect(readTaskApprovalDecisionRequest({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc:derived"
    })).toEqual({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc:derived"
    });
    expect(readTaskApprovalDecisionRequest({ planId: "task-plan-abc" })).toBeUndefined();
    expect(readTaskApprovalDecisionRequest({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc",
      stale: true
    })).toBeUndefined();
    expect(readTaskApprovalDecisionRequest({
      executionId: "turn/unsafe",
      planId: "task-plan-abc"
    })).toBeUndefined();
  });

  it("accepts only a narrow plan-bound Finder collision policy selection", () => {
    expect(readFinderCollisionPolicySelectionRequest({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc:derived",
      policy: "rename"
    })).toEqual({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc:derived",
      policy: "rename"
    });
    expect(readFinderCollisionPolicySelectionRequest({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc:derived",
      policy: "cancel"
    })).toBeUndefined();
    expect(readFinderCollisionPolicySelectionRequest({
      executionId: "turn-1:tool-1",
      planId: "task-plan-abc:derived",
      policy: "replace",
      destination: "/tmp/unsafe"
    })).toBeUndefined();
  });

  it("normalizes env flags", () => {
    expect(isEnabledEnvFlag("1")).toBe(true);
    expect(isEnabledEnvFlag("true")).toBe(true);
    expect(isEnabledEnvFlag("on")).toBe(true);
    expect(isEnabledEnvFlag("TRUE")).toBe(false);
    expect(isEnabledEnvFlag(undefined)).toBe(false);
  });

  it("normalizes tmux monitor requests", () => {
    expect(readTmuxMonitorInput({
      monitorId: "tmux-session:money-run:copy",
      sessionName: "money-run",
      label: "Money run",
      intervalMs: 60_000,
      timeoutMs: 12_000,
      maxAttempts: 2,
      retryBackoffMs: 4_000,
      localStateTrigger: "app-resume",
      enabled: false
    })).toEqual({
      monitorId: "tmux-session:money-run:copy",
      sessionName: "money-run",
      label: "Money run",
      intervalMs: 60_000,
      timeoutMs: 12_000,
      maxAttempts: 2,
      retryBackoffMs: 4_000,
      localStateTrigger: "app-resume",
      enabled: false
    });
    expect(readTmuxMonitorInput({ sessionName: "money-run", intervalMs: Number.NaN })).toEqual({
      sessionName: "money-run",
      intervalMs: 300_000
    });
    expect(readTmuxMonitorInput(null)).toEqual({
      sessionName: "",
      intervalMs: 300_000
    });
  });

  it("accepts only bounded tmux automation monitor identifiers", () => {
    expect(readAutomationMonitorId(" tmux-session:money-run ")).toBe(
      "tmux-session:money-run"
    );
    expect(readAutomationMonitorId("tmux-session:money-run:copy-2")).toBe(
      "tmux-session:money-run:copy-2"
    );
    expect(readAutomationMonitorId("money-run")).toBeUndefined();
    expect(readAutomationMonitorId("tmux-session:money run")).toBeUndefined();
    expect(readAutomationMonitorId(`tmux-session:${"a".repeat(200)}`)).toBeUndefined();
    expect(readAutomationMonitorId(null)).toBeUndefined();
  });

  it("reads finite numbers and visible pet rectangles defensively", () => {
    expect(readFiniteNumber(12)).toBe(12);
    expect(readFiniteNumber(Number.NaN)).toBeUndefined();
    expect(readFiniteNumber("12")).toBeUndefined();

    expect(readVisiblePetRect({
      x: 10,
      y: 20,
      width: 64,
      height: 64
    })).toEqual({
      x: 10,
      y: 20,
      width: 64,
      height: 64
    });
    expect(readVisiblePetRect({ x: 10, y: 20, width: 0, height: 64 })).toBeUndefined();
    expect(readVisiblePetRect({ x: 10, y: 20, width: 64 })).toBeUndefined();
    expect(readVisiblePetRect(null)).toBeUndefined();

    expect(readMeasuredPanelSize({ width: 268.5, height: 310.25 })).toEqual({
      width: 268.5,
      height: 310.25
    });
    expect(readMeasuredPanelSize({ width: 0, height: 300 })).toBeUndefined();
    expect(readMeasuredPanelSize({ width: 300, height: Number.POSITIVE_INFINITY })).toBeUndefined();
    expect(readMeasuredPanelSize({ width: 5000, height: 300 })).toBeUndefined();
    expect(readMeasuredPanelSize(null)).toBeUndefined();
  });
});
