import { describe, expect, it } from "vitest";
import {
  createPlannerProviderSettingsStore,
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

  it("lets the runtime store switch modes while ignoring invalid updates", () => {
    const store = createPlannerProviderSettingsStore(readInitialPlannerProviderSettings({}));

    expect(store.set({ mode: "disabled" })).toMatchObject({ mode: "disabled" });
    expect(store.set({ mode: "invalid" })).toMatchObject({ mode: "disabled" });
  });
});
