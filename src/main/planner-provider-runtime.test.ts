import { describe, expect, it } from "vitest";
import { decidePlannerProviderRuntime } from "./planner-provider-runtime";
import type { PlannerProviderSettings } from "./planner-provider-settings";

function plannerSettings(update: Partial<PlannerProviderSettings> = {}): PlannerProviderSettings {
  return {
    mode: "local-deterministic",
    ...update
  };
}

describe("planner provider runtime gate", () => {
  it("allows local deterministic Computer Use execution", () => {
    expect(decidePlannerProviderRuntime(plannerSettings())).toEqual({
      decision: "run-local-deterministic"
    });
  });

  it("fails closed when Computer Use planner mode is disabled", () => {
    expect(decidePlannerProviderRuntime(plannerSettings({ mode: "disabled" }))).toEqual({
      decision: "unavailable",
      status: "failed",
      message: "Computer Use planner is disabled in settings."
    });
  });
});
