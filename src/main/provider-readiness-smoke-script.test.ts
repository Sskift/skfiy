import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("provider readiness smoke script", () => {
  it("is exposed as a quiet real provider readiness smoke lane", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { scripts?: Record<string, string> };
    const sourcePath = path.join(process.cwd(), "scripts/smoke-provider-readiness-product.mjs");
    const planSourcePath = path.join(process.cwd(), "scripts/smoke-provider-readiness-plan.mjs");

    expect(existsSync(sourcePath)).toBe(true);
    expect(existsSync(planSourcePath)).toBe(true);
    expect(packageJson.scripts).toMatchObject({
      "smoke:provider-readiness": "node scripts/smoke-provider-readiness-product.mjs"
    });

    const source = readFileSync(sourcePath, "utf8");
    const planSource = readFileSync(planSourcePath, "utf8");

    expect(source).toContain("acquireSmokeLock");
    expect(source).toContain("\"dashboard\"");
    expect(source).toContain("\"--no-open\"");
    expect(source).toContain("\"--port\"");
    expect(source).toContain("\"0\"");
    expect(source).toContain("\"--json\"");
    expect(source).toContain("/api/provider-settings");
    expect(source).toContain("stealsFocus: false");
    expect(source).toContain("requiresFocusSteal: false");
    expect(planSource).toContain("target: \"provider-readiness\"");
  });

  it("classifies real provider readiness with typed blockers without requiring fixtures", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-provider-readiness-plan.mjs");
    const {
      PRODUCT_PATH,
      classifyProviderReadinessEvidence,
      createProviderReadinessSummary
    } = await import(pathToFileURL(modulePath).href) as {
      PRODUCT_PATH: string;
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
      productPath: PRODUCT_PATH,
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

  it("summarizes provider settings responses without storing full dry-run prompts", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-provider-readiness-plan.mjs");
    const { createProviderSettingsResponseEvidence } = await import(pathToFileURL(modulePath).href) as {
      createProviderSettingsResponseEvidence: (response: Record<string, unknown>) => Record<string, unknown>;
    };
    const responseEvidence = createProviderSettingsResponseEvidence({
      status: 200,
      rawBody: "{\"secret\":\"full body should not be stored\"}",
      body: {
        providers: {
          assistant: {
            providers: [
              {
                id: "codex",
                readiness: "auth-or-permission-blocked",
                version: "codex-cli 0.142.4",
                lastError: "Command timed out after 5000ms: codex exec [dry-run prompt omitted]"
              }
            ]
          }
        }
      }
    });

    expect(JSON.stringify(responseEvidence)).not.toContain("Reply exactly with skfiy-ready");
    expect(JSON.stringify(responseEvidence)).not.toContain("full body should not be stored");
    expect(responseEvidence).toMatchObject({
      status: 200,
      body: {
        providers: {
          assistant: {
            providers: [
              {
                id: "codex",
                readiness: "auth-or-permission-blocked",
                version: "codex-cli 0.142.4",
                lastError: "Command timed out after 5000ms: codex exec [dry-run prompt omitted]"
              }
            ]
          }
        }
      }
    });
  });

  it("writes provider readiness smoke artifacts with target and commit metadata", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-provider-readiness-plan.mjs");
    const { writeProviderReadinessSmokeEvidence } = await import(pathToFileURL(modulePath).href) as {
      writeProviderReadinessSmokeEvidence: (
        outputPath: string,
        evidence: Record<string, unknown>,
        io: {
          mkdir: (target: string, options: { recursive: boolean }) => Promise<void>;
          writeFile: (target: string, content: string) => Promise<void>;
        }
      ) => Promise<void>;
    };
    const commitSha = "abcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const writes: string[] = [];

    await writeProviderReadinessSmokeEvidence("/tmp/skfiy/provider-readiness.json", {
      result: "collected",
      gitCommit: commitSha
    }, {
      async mkdir() {},
      async writeFile(_target, content) {
        writes.push(content);
      }
    });

    expect(JSON.parse(writes[0] ?? "{}")).toMatchObject({
      target: "provider-readiness",
      result: "collected",
      gitCommit: commitSha,
      commitSha
    });
  });
});
