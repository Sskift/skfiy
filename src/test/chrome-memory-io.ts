import type { ChromeHostPolicy } from "../main/chrome-host-policy";

export function createChromeHostPolicyFixture(overrides: Partial<ChromeHostPolicy> = {}): ChromeHostPolicy {
  return {
    defaultMode: "ask",
    allowedHosts: ["Example.com"],
    currentTurnGrants: [{
      host: "turn.example",
      turnId: "turn-123",
      expiresAt: "2026-06-20T00:05:00.000Z"
    }],
    blockedHosts: ["blocked.example"],
    ...overrides
  };
}

export function createChromeHostPolicyStateFile(policy = createChromeHostPolicyFixture()): string {
  return JSON.stringify({
    schemaVersion: 1,
    policy
  });
}

export function createMemoryChromeIo(files: Record<string, string> = {}) {
  const store = files;

  return {
    files: store,
    exists: async (targetPath: string) => Object.hasOwn(store, targetPath),
    mkdir: async (targetPath: string) => {
      store[targetPath] = store[targetPath] ?? "__dir__";
    },
    readFile: async (targetPath: string) => store[targetPath],
    writeFile: async (targetPath: string, content: string) => {
      store[targetPath] = content;
    },
    rm: async (targetPath: string) => {
      delete store[targetPath];
    }
  };
}
