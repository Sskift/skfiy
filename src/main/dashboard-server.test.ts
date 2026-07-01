import { describe, expect, it, vi } from "vitest";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  mkdir,
  mkdtemp,
  rm,
  writeFile
} from "node:fs/promises";
import { createDashboardDescriptor } from "./dashboard-status";
import {
  createDashboardHttpResponse,
  startDashboardServer
} from "./dashboard-server";
import type { DashboardSnapshot } from "./dashboard-data";
import { createDashboardBuildIdentity } from "./dashboard-runtime-identity";

function readUrl(url: string): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let body = "";

      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body
        });
      });
    }).on("error", reject);
  });
}

function requestUrl(
  url: string,
  {
    method = "GET",
    body
  }: {
    method?: string;
    body?: string;
  } = {}
): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const request = http.request(url, {
      method,
      headers: body ? {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body)
      } : undefined
    }, (response) => {
      let responseBody = "";

      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        responseBody += chunk;
      });
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: responseBody
        });
      });
    });

    request.on("error", reject);
    if (body) {
      request.write(body);
    }
    request.end();
  });
}

function readFirstSseEvent(url: string): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  event: string;
}> {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      let event = "";

      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        event += chunk;

        if (event.includes("\n\n")) {
          request.destroy();
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            event: event.slice(0, event.indexOf("\n\n") + 2)
          });
        }
      });
      response.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "ECONNRESET") {
          reject(error);
        }
      });
      response.on("end", () => {
        reject(new Error(`SSE response ended before an event: ${event}`));
      });
    });

    request.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "ECONNRESET") {
        reject(error);
      }
    });
    request.setTimeout(1_000, () => {
      request.destroy(new Error("Timed out waiting for first SSE event."));
    });
  });
}

function createChromeControlDashboardSnapshot({
  extension = {},
  nativeHost = { state: "installed" },
  desktopSession = { state: "controllable" },
  pageControl
}: {
  extension?: Record<string, unknown>;
  nativeHost?: Record<string, unknown>;
  desktopSession?: Record<string, unknown>;
  pageControl?: Record<string, unknown>;
}): DashboardSnapshot {
  const descriptor = createDashboardDescriptor({ port: 8787 });
  return {
    schemaVersion: 1,
    generatedAt: "2026-06-21T10:00:00.000Z",
    descriptor,
    runtimeHealth: {
      dashboard: { state: "running", url: descriptor.url },
      nativeHost,
      desktopSession,
      extension: {
        state: "connected",
        connection: { state: "connected" },
        hostPolicy: { state: "loaded" },
        ...extension,
        ...(pageControl ? { pageControl } : {})
      }
    },
    permissions: {},
    currentTurn: { state: "idle" },
    replay: { state: "empty" },
    longHorizon: { state: "unknown" },
    alerts: []
  };
}

describe("dashboard loopback HTTP response helper", () => {
  it("serves a minimal fallback shell when built dashboard assets are missing", () => {
    const response = createDashboardHttpResponse({
      method: "GET",
      url: "http://127.0.0.1:8787/"
    });

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(response.body).toContain("<!doctype html>");
    expect(response.body).toContain("skfiy Dashboard");
    expect(response.body).toContain("Run <code>npm run build</code>");
    expect(response.body).toContain("data-dashboard-root");
    expect(response.body).not.toContain("token=");
  });

  it("serves the built React dashboard shell and assets when renderer output exists", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "skfiy-dashboard-"));

    try {
      const assetsDir = path.join(rootDir, "dist", "renderer", "assets");
      await mkdir(assetsDir, { recursive: true });
      await writeFile(
        path.join(rootDir, "dist", "renderer", "dashboard.html"),
        '<!doctype html><html><body><div id="dashboard-root"></div><script type="module" src="./assets/dashboard-test.js"></script></body></html>'
      );
      await writeFile(path.join(assetsDir, "dashboard-test.js"), "export {};\n");

      const server = await startDashboardServer({ rootDir });
      try {
        const shell = await readUrl(server.url);
        expect(shell.status).toBe(200);
        expect(shell.headers["content-type"]).toBe("text/html; charset=utf-8");
        expect(shell.body).toContain('id="dashboard-root"');
        expect(shell.body).toContain("dashboard-test.js");

        const asset = await readUrl(`${server.url}assets/dashboard-test.js`);
        expect(asset.status).toBe(200);
        expect(asset.headers["content-type"]).toBe("text/javascript; charset=utf-8");
        expect(asset.headers["cache-control"]).toContain("immutable");
        expect(asset.body).toBe("export {};\n");
      } finally {
        await server.close();
      }
    } finally {
      await rm(rootDir, { force: true, recursive: true });
    }
  });

  it("serves and updates redacted provider settings for the dashboard", async () => {
    const server = await startDashboardServer({
      rootDir: process.cwd(),
      assistantAgentSettings: {
        mode: "codex",
        codexBinary: "codex",
        codexBinarySource: "env",
        claudeCodeBinary: "missing-claude",
        claudeCodeBinarySource: "default",
        hermesBinary: "hermes",
        hermesBinarySource: "default",
        cwd: "/repo?token=assistant-secret",
        timeoutMs: 12_000
      },
      assistantExecutableResolver: async (command) => {
        if (command === "codex") {
          return "/opt/homebrew/bin/codex";
        }
        throw new Error(`${command} not found`);
      }
    });
    try {
      const initial = await readUrl(`${server.url}api/provider-settings`);
      expect(initial.status).toBe(200);
      expect(initial.headers["content-type"]).toBe("application/json; charset=utf-8");

      const initialPayload = JSON.parse(initial.body);
      expect(initialPayload.providers.assistant).toMatchObject({
        mode: "codex",
        label: "Codex",
        selectedProvider: "codex",
        timeoutMs: 12_000
      });
      expect(initialPayload.providers.planner.mode).toBe("local-deterministic");

      const writeAttempt = await requestUrl(`${server.url}api/provider-settings`, {
        method: "POST",
        body: JSON.stringify({
          planner: {
            mode: "external-cua",
            externalProviderLabel: "OpenAI CUA",
            externalEndpoint: " https://cua.example.test/plan "
          }
        })
      });

      expect(writeAttempt.status).toBe(405);
      expect(writeAttempt.body).toBe("Method Not Allowed\n");

      const snapshotAfterWriteAttempt = await readUrl(`${server.url}snapshot.json`);
      expect(snapshotAfterWriteAttempt.status).toBe(200);
      const snapshotAfterWriteAttemptPayload = JSON.parse(snapshotAfterWriteAttempt.body);
      expect(snapshotAfterWriteAttemptPayload.providers.planner).toMatchObject({
        mode: "local-deterministic",
        externalApiKeyConfigured: false
      });
    } finally {
      await server.close();
    }
  }, 15_000);

  it("proves Background Agent provider readiness with version checks and bounded dry-runs", async () => {
    const probeCalls: Array<{ command: string; args: string[] }> = [];
    const server = await startDashboardServer({
      rootDir: process.cwd(),
      assistantAgentSettings: {
        mode: "codex",
        codexBinary: "codex",
        codexBinarySource: "default",
        claudeCodeBinary: "claude",
        claudeCodeBinarySource: "default",
        hermesBinary: "hermes",
        hermesBinarySource: "default",
        cwd: "/repo",
        timeoutMs: 12_000
      },
      assistantExecutableResolver: async (command) => `/resolved/${command}`,
      assistantReadinessProbeRunner: async (command, args) => {
        probeCalls.push({ command, args });
        if (args.includes("--version")) {
          return { stdout: `${command} 1.2.3`, stderr: "" };
        }
        if (command.includes("claude")) {
          throw new Error("Not authenticated. Run claude login.");
        }
        return { stdout: "skfiy-ready", stderr: "" };
      }
    });

    try {
      const response = await readUrl(`${server.url}api/provider-settings`);
      const payload = JSON.parse(response.body);

      expect(response.status).toBe(200);
      expect(payload.providers.assistant.providers).toMatchObject([
        {
          id: "codex",
          readiness: "chat-ready",
          version: "/resolved/codex 1.2.3"
        },
        {
          id: "claude-code",
          readiness: "auth-or-permission-blocked",
          version: "/resolved/claude 1.2.3",
          lastError: "Not authenticated. Run claude login."
        },
        {
          id: "hermes",
          readiness: "chat-ready",
          version: "/resolved/hermes 1.2.3"
        }
      ]);
      expect(probeCalls.filter((call) => call.args.includes("--version"))).toHaveLength(3);
      expect(probeCalls.some((call) => (
        call.command === "/resolved/codex"
        && call.args.includes("--sandbox")
        && call.args.includes("read-only")
        && call.args.some((arg) => arg.includes("Reply exactly with skfiy-ready."))
      ))).toBe(true);
      expect(probeCalls.some((call) => (
        call.command === "/resolved/claude"
        && call.args.includes("--print")
        && call.args.includes("--permission-mode")
        && call.args.includes("dontAsk")
      ))).toBe(true);
      expect(probeCalls.some((call) => (
        call.command === "/resolved/hermes"
        && call.args.includes("chat")
        && call.args.includes("--toolsets")
        && call.args.includes("safe")
      ))).toBe(true);
    } finally {
      await server.close();
    }
  });

  it("rejects planner settings writes without probing Background Agent readiness", async () => {
    const probeCalls: Array<{ command: string; args: string[] }> = [];
    const server = await startDashboardServer({
      rootDir: process.cwd(),
      assistantAgentSettings: {
        mode: "codex",
        codexBinary: "codex",
        codexBinarySource: "default",
        claudeCodeBinary: "claude",
        claudeCodeBinarySource: "default",
        hermesBinary: "hermes",
        hermesBinarySource: "default",
        cwd: "/repo",
        timeoutMs: 12_000
      },
      assistantExecutableResolver: async (command) => `/resolved/${command}`,
      assistantReadinessProbeRunner: async (command, args) => {
        probeCalls.push({ command, args });
        return { stdout: "skfiy-ready", stderr: "" };
      }
    });

    try {
      const response = await requestUrl(`${server.url}api/provider-settings`, {
        method: "POST",
        body: JSON.stringify({
          planner: {
            mode: "disabled"
          }
        })
      });

      expect(response.status).toBe(405);
      expect(response.body).toBe("Method Not Allowed\n");
      expect(probeCalls).toEqual([]);
    } finally {
      await server.close();
    }
  });

  it("serves a workspace-backed snapshot when a root directory is provided", () => {
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0"
      })
    };

    const response = createDashboardHttpResponse(
      {
        method: "GET",
        url: "http://127.0.0.1:8787/snapshot.json"
      },
      {
        port: 8787,
        rootDir: "/repo",
        workspaceIo: {
          exists: (targetPath) =>
            Object.hasOwn(files, targetPath)
            || targetPath === "/repo/dist/skfiy",
          readFile: (targetPath) => files[targetPath],
          readdir: () => [],
          stat: () => ({ mtimeMs: 42 })
        }
      }
    );

    expect(response.status).toBe(200);
    const snapshot = JSON.parse(response.body);

    expect(snapshot.runtimeHealth).toMatchObject({
      package: {
        name: "skfiy",
        version: "0.1.0"
      },
      cli: {
        state: "installed",
        path: "/repo/dist/skfiy"
      }
    });
  });

  it("keeps the response helper read-only and minimal for unsupported routes", () => {
    const response = createDashboardHttpResponse({
      method: "POST",
      url: "http://127.0.0.1:8787/descriptor.json"
    });

    expect(response).toMatchObject({
      status: 405,
      body: "Method Not Allowed\n"
    });
    expect(response.headers["allow"]).toBe("GET, HEAD");
  });

  it("starts a loopback-only dashboard server and serves descriptor JSON", async () => {
    const dashboard = await startDashboardServer({
      port: 0,
      requestedHost: "0.0.0.0"
    });

    try {
      expect(dashboard.bind.host).toBe("127.0.0.1");
      expect(dashboard.url).toBe(`http://127.0.0.1:${dashboard.bind.port}/`);

      const response = await readUrl(`${dashboard.url}descriptor.json`);
      expect(response.status).toBe(200);
      expect(response.headers["content-type"]).toBe("application/json; charset=utf-8");

      const descriptor = JSON.parse(response.body);
      expect(descriptor.bind).toEqual(dashboard.bind);
      expect(response.body).not.toContain("0.0.0.0");
      expect(response.body).not.toContain("token=");
    } finally {
      await dashboard.close();
    }
  });

  it("streams an initial snapshot event from the loopback dashboard server", async () => {
    const dashboard = await startDashboardServer({
      port: 0,
      requestedHost: "0.0.0.0",
      createSnapshot: ({ descriptor }) => ({
        schemaVersion: 1,
        generatedAt: "2026-06-20T00:00:00.000Z",
        descriptor,
        runtimeHealth: {
          dashboard: { state: "running" }
        },
        permissions: {},
        currentTurn: { state: "idle" },
        replay: { state: "empty" },
        longHorizon: { state: "unknown" },
        alerts: []
      })
    });

    try {
      const response = await readFirstSseEvent(`${dashboard.url}events`);

      expect(response.status).toBe(200);
      expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
      expect(response.headers["cache-control"]).toBe("no-store, no-transform");
      expect(response.event).toContain("event: snapshot\n");
      expect(response.event).toContain('"generatedAt":"2026-06-20T00:00:00.000Z"');
      expect(response.event).not.toContain("token=");
    } finally {
      await dashboard.close();
    }
  });

  it("serves local Chrome host policy show, set, and reset through the loopback server", async () => {
    const files: Record<string, string> = {};
    const chromeHostPolicyIo = {
      exists: async (targetPath: string) => Object.hasOwn(files, targetPath),
      mkdir: async () => undefined,
      readFile: async (targetPath: string) => files[targetPath],
      writeFile: async (targetPath: string, content: string) => {
        files[targetPath] = content;
      },
      rm: async (targetPath: string) => {
        delete files[targetPath];
      }
    };
    const policyPath = "/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json";
    const dashboard = await startDashboardServer({
      port: 0,
      homeDir: "/Users/tester",
      chromeHostPolicyIo
    });

    try {
      const showDefault = await readUrl(`${dashboard.url}api/chrome-host-policy`);

      expect(showDefault.status).toBe(200);
      expect(showDefault.headers["cache-control"]).toBe("no-store");
      expect(JSON.parse(showDefault.body)).toMatchObject({
        command: "dashboard chrome policy show",
        executesSystemMutation: false,
        hostPolicy: {
          state: "default",
          path: policyPath,
          policy: {
            defaultMode: "ask",
            allowedHosts: [],
            currentTurnAllowedHosts: [],
            blockedHosts: []
          }
        }
      });

      const setResponse = await requestUrl(`${dashboard.url}api/chrome-host-policy`, {
        method: "POST",
        body: JSON.stringify({
          action: "always-allow",
          host: "https://Example.com/docs"
        })
      });

      expect(setResponse.status).toBe(200);
      expect(JSON.parse(setResponse.body)).toMatchObject({
        command: "dashboard chrome policy set",
        source: "dashboard",
        plannedMutation: true,
        executesSystemMutation: true,
        result: "configured",
        action: "always_allow",
        host: "example.com",
        hostPolicy: {
          state: "configured",
          path: policyPath,
          policy: {
            allowedHosts: ["example.com"],
            currentTurnAllowedHosts: [],
            blockedHosts: []
          }
        }
      });
      expect(JSON.parse(files[policyPath])).toMatchObject({
        schemaVersion: 1,
        policy: {
          allowedHosts: ["example.com"]
        }
      });

      const resetResponse = await requestUrl(`${dashboard.url}api/chrome-host-policy`, {
        method: "POST",
        body: JSON.stringify({
          action: "reset"
        })
      });

      expect(resetResponse.status).toBe(200);
      expect(JSON.parse(resetResponse.body)).toMatchObject({
        command: "dashboard chrome policy reset",
        source: "dashboard",
        plannedMutation: true,
        executesSystemMutation: true,
        result: "reset",
        hostPolicy: {
          state: "default",
          path: policyPath
        }
      });
      expect(files[policyPath]).toBeUndefined();
    } finally {
      await dashboard.close();
    }
  });

  it("opens a target-tab Chrome extension recovery page when Browser Context needs popup permissions", async () => {
    const opened: Array<{ url: string; chromeAppName: string }> = [];
    const dashboard = await startDashboardServer({
      port: 0,
      rootDir: "/repo",
      homeDir: "/Users/tester",
      createSnapshot: () => createChromeControlDashboardSnapshot({
        extension: {
          extensionIds: ["plcpkkhlcacihjfohlojdknnkademlno"]
        },
        pageControl: {
          state: "blocked_by_chrome_host_permission",
          capable: false,
          activeTab: {
            state: "available",
            tabId: 1782096947,
            host: "mew-test.bytedance.net",
            scheme: "https"
          },
          hostPolicy: {
            decision: "allowed"
          },
          chromeHostPermission: {
            state: "missing",
            origins: ["https://mew-test.bytedance.net/*"]
          },
          chromeCapturePermission: {
            state: "missing",
            origins: ["<all_urls>"]
          },
          capabilities: {
            domActions: false,
            screenshot: false
          },
          blockers: [{ code: "blocked_by_chrome_host_permission" }]
        }
      }),
      chromeAccessRecoveryOpener: async (input) => {
        opened.push(input);
      }
    });

    try {
      const response = await requestUrl(`${dashboard.url}api/chrome-control-action`, {
        method: "POST",
        body: JSON.stringify({
          action: "open-popup",
          extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
          chromeAppName: "Chromium",
          targetTabId: 1782096947
        })
      });

      expect(response.status).toBe(200);
      const payload = JSON.parse(response.body);
      expect(payload).toMatchObject({
        result: "verified",
        chromeAppName: "Chromium",
        targetTabId: 1782096947
      });
      expect(payload.wakeUrl).toMatch(/^chrome-extension:\/\/plcpkkhlcacihjfohlojdknnkademlno\/popup\.html\?/);
      expect(payload.wakeUrl).toContain("skfiyTargetTabId=1782096947");
      expect(opened).toEqual([{
        chromeAppName: "Chromium",
        url: payload.wakeUrl
      }]);
    } finally {
      await dashboard.close();
    }
  });

  it("blocks Chrome access recovery for unsupported pages", async () => {
    const dashboard = await startDashboardServer({
      port: 0,
      rootDir: "/repo",
      createSnapshot: () => createChromeControlDashboardSnapshot({
        pageControl: {
          state: "unavailable",
          capable: false,
          activeTab: {
            state: "blocked",
            tabId: 1782096947,
            host: "chrome://extensions",
            scheme: "chrome"
          },
          capabilities: {
            domActions: false,
            screenshot: false
          },
          blockers: [{ code: "internal_chrome_page" }]
        }
      })
    });

    try {
      const response = await requestUrl(`${dashboard.url}api/chrome-control-action`, {
        method: "POST",
        body: JSON.stringify({
          action: "open-popup",
          extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
          targetTabId: 1782096947
        })
      });

      expect(response.status).toBe(400);
      expect(JSON.parse(response.body)).toMatchObject({
        command: "dashboard chrome access recovery",
        result: "blocked",
        error: {
          code: "unsupported-page",
          message: expect.stringContaining("ordinary HTTP or HTTPS page")
        }
      });
    } finally {
      await dashboard.close();
    }
  });


});
