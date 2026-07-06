import { describe, expect, it } from "vitest";
import {
  decideAppPolicy,
  readInitialAppPolicySettings
} from "./app-policy-settings";

describe("app policy settings", () => {
  it("starts with current pet app routes only", () => {
    const settings = readInitialAppPolicySettings();

    expect(settings.apps).toEqual([
      { name: "Ghostty", bundleId: "com.mitchellh.ghostty", policy: "allow" },
      { name: "Finder", bundleId: "com.apple.finder", policy: "ask" }
    ]);
  });

  it("decides allow, ask, and deny policies by bundle id", () => {
    const settings = readInitialAppPolicySettings();
    const deniedSettings = {
      apps: [{ name: "Ghostty", bundleId: "com.mitchellh.ghostty", policy: "deny" as const }]
    };

    for (const [inputSettings, bundleId, decision, reason] of [
      [settings, "com.mitchellh.ghostty", "allow", "Ghostty is allowed by app policy."],
      [settings, "com.apple.finder", "ask", "Finder requires approval by app policy."],
      [deniedSettings, "com.mitchellh.ghostty", "deny", "Ghostty is denied by app policy."]
    ] as const) {
      expect(decideAppPolicy(inputSettings, bundleId)).toEqual({ decision, reason });
    }
  });
});
