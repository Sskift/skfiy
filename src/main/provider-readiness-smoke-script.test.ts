import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("provider readiness smoke script", () => {
  it("classifies real provider readiness with typed blockers without requiring fixtures", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-provider-readiness-plan.mjs");
    const {
      classifyProviderReadinessEvidence,
      createProviderReadinessSummary
    } = await import(pathToFileURL(modulePath).href) as {
      classifyProviderReadinessEvidence: (evidence: Record<string, unknown>) => string;
      createProviderReadinessSummary: (body: Record<string, unknown>) => Record<string, unknown>;
    };
    const providerSettingsBody = {
      providers: {
        assistant: {
          providers: [
            {
              id: "codex",
              label: "Codex",
              configured: true,
              readiness: "chat-ready",
              version: "codex 1.2.3",
              binaryPath: "codex",
              resolvedBinaryPath: "/opt/homebrew/bin/codex"
            },
            {
              id: "claude-code",
              label: "Claude Code",
              configured: true,
              readiness: "auth-or-permission-blocked",
              version: "2.1.193 (Claude Code)",
              lastError: "Not authenticated. Run claude login."
            },
            {
              id: "hermes",
              label: "Hermes",
              configured: true,
              readiness: "version-check-failed",
              lastError: "Command timed out after 5000ms: hermes --version"
            }
          ]
        }
      }
    };

    const summary = createProviderReadinessSummary(providerSettingsBody);

    expect(summary).toMatchObject({
      result: "collected",
      providerCount: 3,
      chatReadyCount: 1,
      typedBlockerCount: 2,
      providers: [
        {
          id: "codex",
          readiness: "chat-ready",
          binaryVerified: true,
          versionVerified: true,
          chatReady: true
        },
        {
          id: "claude-code",
          readiness: "auth-or-permission-blocked",
          typedBlocker: "auth-or-permission-blocked",
          versionVerified: true,
          chatReady: false
        },
        {
          id: "hermes",
          readiness: "version-check-failed",
          typedBlocker: "version-check-failed",
          versionVerified: false,
          chatReady: false
        }
      ]
    });
    expect(classifyProviderReadinessEvidence({
      command: ["/repo/dist/skfiy", "dashboard", "--no-open", "--port", "0", "--json"],
      cliOutput: {
        command: "dashboard",
        result: "running",
        shouldOpen: false,
        tokenPrinted: false,
        url: "http://127.0.0.1:1234/"
      },
      providerSettingsResponse: {
        status: 200,
        body: providerSettingsBody
      },
      providerReadiness: summary
    })).toBe("collected");
  });

});
