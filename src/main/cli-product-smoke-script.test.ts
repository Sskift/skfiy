import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("CLI product smoke script", () => {
  it("is exposed as an npm script and runs the built binary command matrix", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { scripts?: Record<string, string> };
    const sourcePath = path.join(process.cwd(), "scripts/smoke-cli-product.mjs");

    expect(existsSync(sourcePath)).toBe(true);
    expect(packageJson.scripts).toMatchObject({
      "smoke:cli": "node scripts/smoke-cli-product.mjs",
      "smoke:cli:basic": "node scripts/smoke-cli-product.mjs --profile basic"
    });
  });

  it("parses CLI smoke options for a repeatable binary product run", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-cli-plan.mjs");

    expect(existsSync(modulePath)).toBe(true);

    const {
      CLI_COMMAND_MATRIX,
      CLI_BASIC_COMMAND_IDS,
      createCliSmokeHelpText,
      createCliSmokeCommandRuns,
      createDefaultCliSmokeOptions,
      parseCliSmokeArgs
    } = await import(pathToFileURL(modulePath).href) as {
      CLI_COMMAND_MATRIX: Array<{ id: string; args: string[] }>;
      CLI_BASIC_COMMAND_IDS: string[];
      createCliSmokeHelpText: (defaults: Record<string, unknown>) => string;
      createCliSmokeCommandRuns: (options: Record<string, unknown>) => Array<{ id: string }>;
      createDefaultCliSmokeOptions: (rootDir: string) => Record<string, unknown>;
      parseCliSmokeArgs: (
        argv: string[],
        defaults: Record<string, unknown>
      ) => Record<string, unknown>;
    };
    const defaults = createDefaultCliSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      cliPath: path.join("/repo", "dist", "skfiy"),
      isolatedHomeDir: path.join("/repo", ".skfiy-cli-smoke", "home"),
      timeoutMs: 30_000,
      profile: "full",
      requirePassed: false,
      help: false
    });
    expect(parseCliSmokeArgs([
      "--cli",
      "dist/skfiy",
      "--isolated-home",
      ".skfiy-cli-smoke/home",
      "--output",
      ".skfiy-smoke/cli.json",
      "--timeout-ms",
      "1200",
      "--profile",
      "basic",
      "--require-passed"
    ], defaults)).toMatchObject({
      cliPath: path.resolve("dist/skfiy"),
      isolatedHomeDir: path.resolve(".skfiy-cli-smoke/home"),
      outputPath: path.resolve(".skfiy-smoke/cli.json"),
      timeoutMs: 1200,
      profile: "basic",
      requirePassed: true
    });
    expect(CLI_COMMAND_MATRIX.map((command) => command.id)).toEqual([
      "commands-json",
      "status-json",
      "doctor-json",
      "chrome-status",
      "mcp-serve-json",
      "dashboard-json",
      "smoke-dashboard-json"
    ]);
    expect(CLI_BASIC_COMMAND_IDS).toEqual([
      "commands-json",
      "status-json",
      "doctor-json",
      "chrome-status",
      "mcp-serve-json",
      "dashboard-json"
    ]);
    expect(createCliSmokeCommandRuns({
      ...defaults,
      profile: "basic"
    }).map((command) => command.id)).toEqual(CLI_BASIC_COMMAND_IDS);
    expect(createCliSmokeHelpText(defaults)).toContain("smoke:cli");
    expect(createCliSmokeHelpText(defaults)).toContain("--isolated-home");
    expect(createCliSmokeHelpText(defaults)).toContain("--profile <full|basic>");
  });

  it("classifies CLI smoke evidence by product gates instead of artifact permutations", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-cli-plan.mjs");
    const {
      CLI_BASIC_COMMAND_IDS,
      CLI_COMMAND_MATRIX,
      classifyCliSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      CLI_BASIC_COMMAND_IDS: string[];
      CLI_COMMAND_MATRIX: Array<{ id: string; args: string[] }>;
      classifyCliSmokeEvidence: (input: Record<string, unknown>) => string;
    };

    const createPassedEvidence = (profile: "full" | "basic" = "full") => ({
      cliPath: "/repo/dist/skfiy",
      isolatedHomeDir: "/repo/.skfiy-cli-smoke/home",
      runnerHasTmux: false,
      profile,
      commands: CLI_COMMAND_MATRIX
        .filter((command) => profile === "full" || CLI_BASIC_COMMAND_IDS.includes(command.id))
        .map((command) => createPassingCommandEvidence(command)),
      providerPromptContract: createPassingProviderPromptContract(),
      realTurnIdentityContract: createPassingRealTurnIdentityContract(),
      realBrowserContextContract: createPassingRealBrowserContextContract(),
      repeatedConversationLearningContract: createPassingRepeatedConversationLearningContract(),
      personalMemoryFallbackContract: createPassingPersonalMemoryFallbackContract(),
      personalMemoryPromptSanitizationContract: createPassingPersonalMemoryPromptSanitizationContract(),
      personalMemoryAtomicBatchContract: createPassingPersonalMemoryAtomicBatchContract(),
      postTurnPersonalizationContract: createPassingPostTurnPersonalizationContract(),
      result: "passed"
    });
    const passedEvidence = createPassedEvidence();
    const basicEvidence = createPassedEvidence("basic");

    expect(classifyCliSmokeEvidence(passedEvidence)).toBe("passed");
    expect(classifyCliSmokeEvidence(basicEvidence)).toBe("passed");
    expect(classifyCliSmokeEvidence({
      ...basicEvidence,
      commands: [...basicEvidence.commands, createPassingCommandEvidence(CLI_COMMAND_MATRIX.at(-1)!)]
    })).toBe("failed");

    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      runnerHasTmux: true
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      cliPath: "/repo/scripts/skfiy-cli.mjs"
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      isolatedHomeDir: "/Users/tester"
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command) => command.id === "chrome-status"
        ? {
            ...command,
            stdoutJson: {
              ...command.stdoutJson,
              extension: {
                state: "connected",
                bridge: "native-messaging",
                liveConnection: "connected",
                nativeHostState: "installed",
                manifestPath: "/repo/.skfiy-cli-smoke/home/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
                allowedOrigins: ["chrome-extension://abcdefghijklmnopabcdefghijklmnop/"],
                connection: {
                  state: "connected",
                  liveConnection: "connected",
                  path: "/repo/.skfiy-cli-smoke/home/Library/Application Support/skfiy/chrome-extension-connection.json",
                  ageSeconds: 42,
                  observedAt: "2026-06-19T23:59:18.000Z",
                  launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
                  messageType: "skfiy.page.observe",
                  requestId: "request-smoke"
                }
              }
            }
          }
        : command)
    })).toBe("passed");

    for (const requiredContract of [
      "providerPromptContract",
      "realTurnIdentityContract",
      "realBrowserContextContract",
      "repeatedConversationLearningContract",
      "personalMemoryFallbackContract",
      "personalMemoryPromptSanitizationContract",
      "personalMemoryAtomicBatchContract",
      "postTurnPersonalizationContract"
    ]) {
      expect(classifyCliSmokeEvidence({
        ...passedEvidence,
        [requiredContract]: undefined
      }), requiredContract).toBe("failed");
    }

    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      realBrowserContextContract: {
        ...createPassingRealBrowserContextContract(),
        promptIncludesVisibleText: false
      }
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      personalMemoryPromptSanitizationContract: {
        ...createPassingPersonalMemoryPromptSanitizationContract(),
        unsafeTextReachedPrompt: true
      }
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      personalMemoryAtomicBatchContract: {
        ...createPassingPersonalMemoryAtomicBatchContract(),
        overBudgetBatch: {
          ...createPassingPersonalMemoryAtomicBatchContract().overBudgetBatch,
          durableUserEntryCount: 2
        }
      }
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      postTurnPersonalizationContract: {
        ...createPassingPostTurnPersonalizationContract(),
        stagedWhenApprovalEnabled: {
          ...createPassingPostTurnPersonalizationContract().stagedWhenApprovalEnabled,
          durableUserEntryCount: 1
        }
      }
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.slice(0, -1)
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command, index) => index === 0
        ? { ...command, exitCode: 1 }
        : command)
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command, index) => index === 0
        ? { ...command, tokenLeakDetected: true }
        : command)
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command) => command.id === "chrome-status"
        ? {
            ...command,
            stdoutJson: {
              ...command.stdoutJson,
              extension: undefined
            }
          }
        : command)
    })).toBe("failed");
  });
});

function createPassingCommandEvidence(command: { id: string; args: string[] }) {
  const base = {
    id: command.id,
    command: ["/repo/dist/skfiy", ...command.args],
    exitCode: 0,
    stdoutJson: {
      schemaVersion: 1,
      command: command.args.slice(0, 2).join(" "),
      result: "not-run"
    },
    stderr: "",
    tokenLeakDetected: false
  };

  if (command.id === "dashboard-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "dashboard",
        result: "running",
        tokenPrinted: false,
        bind: { host: "127.0.0.1", port: 51234 }
      },
      cleanup: { exited: true }
    };
  }

  if (command.id === "commands-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "commands",
        result: "available",
        commandCount: 4,
        surface: {
          schemaVersion: 1,
          commands: [
            { path: "commands" },
            { path: "status" },
            { path: "mcp serve" },
            { path: "smoke codex-plugin" }
          ]
        }
      }
    };
  }

  if (command.id === "status-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "status",
        readiness: {
          state: "needs-action",
          ready: false,
          blockers: [
            {
              area: "dashboard",
              code: "dashboard-not-running",
              state: "not-running"
            }
          ],
          checks: {
            runtime: {
              state: "ready",
              ready: true,
              blockers: []
            },
            dashboard: {
              state: "needs-action",
              ready: false,
              blockers: [
                {
                  code: "dashboard-not-running",
                  state: "not-running"
                }
              ]
            },
            extension: {
              state: "unknown",
              ready: false,
              blockers: []
            },
            moneyRun: {
              state: "needs-action",
              ready: false,
              session: "money-run",
              moneyRunState: "blocked",
              mutatesSession: false,
              blockers: [
                {
                  code: "money-run-not-observing",
                  state: "blocked"
                }
              ]
            }
          }
        },
        moneyRun: {
          state: "blocked",
          session: "money-run",
          source: "tmux-read-only-probe",
          mutatesSession: false,
          summary: {
            windowCount: 0,
            paneCount: 0,
            activePaneIds: [],
            deadPaneIds: []
          },
          recommendation: {
            action: "inspect_state",
            reason: "tmux session money-run was not found.",
            mutatesSession: false
          }
        }
      }
    };
  }

  if (command.id === "smoke-dashboard-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "smoke dashboard",
        result: "passed",
        exitCode: 0,
        smoke: {
          result: "passed",
          runnerHasTmux: false
        }
      }
    };
  }

  if (command.id === "chrome-status") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "chrome status",
        executesSystemMutation: false,
        nativeHost: {
          state: "missing",
          hostName: "com.sskift.skfiy",
          manifestPath: "/repo/.skfiy-cli-smoke/home/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
          cliShimPath: "/repo/dist/skfiy",
          allowedOrigins: [],
          reason: "Chrome Native Messaging host manifest is not installed."
        },
        extension: {
          state: "native-host-missing",
          bridge: "native-messaging",
          liveConnection: "unknown",
          nativeHostState: "missing",
          manifestPath: "/repo/.skfiy-cli-smoke/home/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
          reason: "Chrome Native Messaging host manifest is not installed."
        }
      }
    };
  }

  return base;
}

function createPassingProviderPromptContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    providers: [
      {
        mode: "codex",
        label: "Codex",
        commandBasename: "codex",
        skfiyIdentityBeforeUser: true,
        memoryBeforeBrowserContext: true,
        sessionRecallAfterMemory: true,
        sessionRecallBeforeBrowserContext: true,
        sessionRecallBasisPresent: true,
        workingProfileBeforeBrowserContext: true,
        workingProfileBeforeUser: true,
        personalSkillBeforeWorkingProfile: true,
        workingProfileRedactsToken: true,
        sessionRecallRedactsToken: true,
        browserContextBeforeUser: true,
        providerIdentityInternalized: true,
        identitySelfAcceptancePresent: true,
        providerDefaultOverridePresent: true,
        replyPrefixBlocked: true,
        providerBoundaryPresent: true,
        usesReadOnlySandbox: true,
        rejectsDirectDesktopControl: true,
        dangerousFlagsAbsent: true
      },
      {
        mode: "claude-code",
        label: "Claude Code",
        commandBasename: "claude",
        skfiyIdentityBeforeUser: true,
        memoryBeforeBrowserContext: true,
        sessionRecallAfterMemory: true,
        sessionRecallBeforeBrowserContext: true,
        sessionRecallBasisPresent: true,
        workingProfileBeforeBrowserContext: true,
        workingProfileBeforeUser: true,
        personalSkillBeforeWorkingProfile: true,
        workingProfileRedactsToken: true,
        sessionRecallRedactsToken: true,
        browserContextBeforeUser: true,
        providerIdentityInternalized: true,
        identitySelfAcceptancePresent: true,
        providerDefaultOverridePresent: true,
        replyPrefixBlocked: true,
        providerBoundaryPresent: true,
        usesSystemIdentityPrompt: true,
        disallowsMutatingTools: true,
        rejectsDirectDesktopControl: true,
        dangerousFlagsAbsent: true
      },
      {
        mode: "hermes",
        label: "Hermes",
        commandBasename: "hermes",
        skfiyIdentityBeforeUser: true,
        memoryBeforeBrowserContext: true,
        sessionRecallAfterMemory: true,
        sessionRecallBeforeBrowserContext: true,
        sessionRecallBasisPresent: true,
        workingProfileBeforeBrowserContext: true,
        workingProfileBeforeUser: true,
        personalSkillBeforeWorkingProfile: true,
        workingProfileRedactsToken: true,
        sessionRecallRedactsToken: true,
        browserContextBeforeUser: true,
        providerIdentityInternalized: true,
        identitySelfAcceptancePresent: true,
        providerDefaultOverridePresent: true,
        replyPrefixBlocked: true,
        providerBoundaryPresent: true,
        usesBoundedChatToolset: true,
        rejectsDirectDesktopControl: true,
        dangerousFlagsAbsent: true
      }
    ]
  };
}

function createPassingRealTurnIdentityContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    providers: [
      {
        mode: "codex",
        label: "Codex",
        commandBasename: "codex",
        status: "completed",
        identityChannel: "query-prompt",
        runnerSawSkfiyIdentity: true,
        runnerSawUserPrompt: true,
        skfiyIdentityBeforeUser: true,
        providerBoundaryPresent: true,
        providerDefaultOverridePresent: true,
        replyPrefixBlocked: true,
        responseProviderLabel: "Codex",
        responseMessage: "我是 skfiy。"
      },
      {
        mode: "claude-code",
        label: "Claude Code",
        commandBasename: "claude",
        status: "completed",
        identityChannel: "system-prompt",
        runnerSawSkfiyIdentity: true,
        runnerSawUserPrompt: true,
        userPromptHasNoDuplicateIdentity: true,
        providerBoundaryPresent: true,
        providerDefaultOverridePresent: true,
        replyPrefixBlocked: true,
        responseProviderLabel: "Claude Code",
        responseMessage: "我是 skfiy。"
      },
      {
        mode: "hermes",
        label: "Hermes",
        commandBasename: "hermes",
        status: "completed",
        identityChannel: "query-prompt",
        runnerSawSkfiyIdentity: true,
        runnerSawUserPrompt: true,
        skfiyIdentityBeforeUser: true,
        providerBoundaryPresent: true,
        providerDefaultOverridePresent: true,
        replyPrefixBlocked: true,
        responseProviderLabel: "Hermes",
        responseMessage: "我是 skfiy。"
      }
    ]
  };
}

function createPassingRealBrowserContextContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    providerLabel: "Codex",
    responseMessage: "我看到当前 Chrome 页面。",
    connectionState: "connected",
    contextState: "ready",
    contextUrl: "https://example.test/skfiy-browser-context",
    promptIncludesCurrentChromePage: true,
    promptIncludesUrl: true,
    promptIncludesTitle: true,
    promptIncludesVisibleText: true,
    browserContextBeforeUser: true,
    runnerSawSkfiyIdentity: true
  };
}

function createPassingRepeatedConversationLearningContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    firstTurn: {
      providerLabel: "Codex",
      status: "completed",
      sessionCount: 1,
      durableUserEntries: [
        "User prefers dense work-focused dashboard surfaces.",
        "User dislikes marketing-style hero/card-heavy dashboard layouts."
      ]
    },
    secondTurn: {
      providerLabel: "Hermes",
      status: "completed",
      responseMessage: "我记得你喜欢密集、可扫读的工作台。",
      recalledSessionCount: 1,
      promptIncludesMemory: true,
      promptIncludesRecalledSession: true,
      promptIncludesPersonalSkill: true,
      promptIncludesWorkingProfile: true,
      memoryBeforeRecalledSession: true,
      recalledSessionBeforePersonalSkill: true,
      personalSkillBeforeWorkingProfile: true,
      workingProfileBeforeUser: true,
      personalSkillBeforeUser: true
    }
  };
}

function createPassingPersonalMemoryFallbackContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    explicitPreference: {
      operationCount: 1,
      operations: [
        { action: "add", target: "user", content: "User prefers concise Chinese progress updates." }
      ]
    },
    dashboardStylePreference: {
      operationCount: 2,
      operations: [
        { action: "add", target: "user", content: "User prefers dense work-focused dashboard surfaces." },
        { action: "add", target: "user", content: "User dislikes marketing-style hero/card-heavy dashboard layouts." }
      ]
    },
    explicitRemember: {
      operationCount: 1,
      operations: [
        { action: "add", target: "user", content: "User explicitly asked skfiy to remember: 以后回答我时先给结论，再给验证证据." }
      ]
    },
    explicitForget: {
      operationCount: 1,
      operations: [
        { action: "remove", target: "user", content: "User explicitly asked skfiy to remember: 以后回答我时先给结论，再给验证证据." }
      ]
    },
    secretLikeRequest: {
      operationCount: 0
    },
    oneOffRequest: {
      operationCount: 0
    },
    duplicatePreference: {
      operationCount: 0
    }
  };
}

function createPassingPersonalMemoryPromptSanitizationContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    rawSnapshotKeepsUnsafeEntry: true,
    safeMemoryStillInjected: true,
    blockedPlaceholderInjected: true,
    unsafeTextReachedPrompt: false,
    promptBlockIncludesFence: true
  };
}

function createPassingPersonalMemoryAtomicBatchContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    overBudgetBatch: {
      applied: 0,
      blockedCount: 1,
      durableUserEntryCount: 0
    },
    removeThenAddBatch: {
      applied: 2,
      blockedCount: 0,
      durableUserEntryCount: 2,
      keptExistingEntry: true,
      addedReplacementEntry: true
    },
    unsafeBatch: {
      applied: 0,
      blockedCount: 1,
      durableUserEntryCount: 0
    }
  };
}

function createPassingPostTurnPersonalizationContract() {
  return {
    result: "passed",
    tokenLeakDetected: false,
    durableReviewWrite: {
      sessionCount: 1,
      durableUserEntries: ["User prefers dense work-focused dashboard surfaces."],
      reviewPromptIncludesDurableInstruction: true,
      reviewPromptReceivesExistingMemory: true,
      memoryJournalEntryCount: 1,
      memoryJournalStage: "durable",
      memoryJournalSource: "post-turn-review",
      memoryJournalProviderLabel: "Codex"
    },
    fallbackWrite: {
      durableUserEntries: ["User prefers concise Chinese progress updates."],
      memoryJournalEntryCount: 1,
      memoryJournalStage: "durable",
      memoryJournalSource: "local-fallback",
      memoryJournalProviderLabel: "Hermes"
    },
    stagedWhenApprovalEnabled: {
      durableUserEntryCount: 0,
      pendingWriteCount: 1,
      pendingSource: "post-turn-review",
      pendingContent: "User prefers dense work-focused dashboard surfaces.",
      memoryJournalEntryCount: 1,
      memoryJournalStage: "pending",
      memoryJournalSource: "post-turn-review",
      memoryJournalProviderLabel: "Claude Code"
    }
  };
}
