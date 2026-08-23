import { describe, expect, it } from "vitest";
import { createPetNotificationCoordinator } from "./pet-notification";

describe("pet notification coordinator", () => {
  it("suppresses native notifications while the pet window is focused", () => {
    const coordinator = createPetNotificationCoordinator();

    expect(coordinator.take({
      kind: "approval",
      executionId: "execution-1"
    }, { windowFocused: true })).toBeNull();
  });

  it("deduplicates each attention kind within one execution", () => {
    const coordinator = createPetNotificationCoordinator();
    const request = { kind: "failure", executionId: "execution-1" } as const;

    expect(coordinator.take(request, { windowFocused: false })).toMatchObject({
      kind: "failure",
      title: "任务需要处理"
    });
    expect(coordinator.take(request, { windowFocused: false })).toBeNull();
    expect(coordinator.take({
      kind: "completed",
      executionId: "execution-1"
    }, { windowFocused: false })).toMatchObject({ kind: "completed" });
  });

  it("fails closed for requests carrying arbitrary task content", () => {
    const coordinator = createPetNotificationCoordinator();

    expect(coordinator.take({
      kind: "failure",
      executionId: "execution-1",
      command: "cat /Users/example/secret.txt"
    }, { windowFocused: false })).toBeNull();
  });
});
