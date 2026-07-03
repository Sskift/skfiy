export type PlannerProviderMode =
  | "local-deterministic"
  | "disabled";

export interface PlannerProviderSettings {
  mode: PlannerProviderMode;
}

export function readInitialPlannerProviderSettings(
  env: {
    SKFIY_PLANNER_MODE?: string;
  }
): PlannerProviderSettings {
  return {
    mode: isPlannerProviderMode(env.SKFIY_PLANNER_MODE)
      ? env.SKFIY_PLANNER_MODE
      : "local-deterministic"
  };
}

export function createPlannerProviderSettingsStore(
  initialSettings: PlannerProviderSettings
) {
  let settings = initialSettings;

  return {
    get(): PlannerProviderSettings {
      return settings;
    },
    set(update: {
      mode?: unknown;
    }): PlannerProviderSettings {
      settings = {
        ...settings,
        mode: isPlannerProviderMode(update.mode) ? update.mode : settings.mode
      };

      return settings;
    }
  };
}

export function summarizePlannerProviderSettings(
  settings: PlannerProviderSettings
) {
  return {
    provider: "planner",
    mode: settings.mode
  };
}

function isPlannerProviderMode(value: unknown): value is PlannerProviderMode {
  return (
    value === "local-deterministic"
    || value === "disabled"
  );
}
