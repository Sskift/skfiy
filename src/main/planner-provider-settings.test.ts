import { describe, expect, it } from "vitest";
import {
  readInitialPlannerProviderSettings
} from "./planner-provider-settings";

describe("planner provider settings", () => {
  it.each([
    [{}, "local-deterministic"],
    [{ SKFIY_PLANNER_MODE: "local-deterministic" }, "local-deterministic"],
    [{ SKFIY_PLANNER_MODE: "disabled" }, "disabled"],
    [{ SKFIY_PLANNER_MODE: "surprise" }, "local-deterministic"]
  ])("reads initial mode from env %#", (env, mode) => {
    expect(readInitialPlannerProviderSettings(env)).toEqual({ mode });
  });
});
