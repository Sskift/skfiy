import { readRecord } from "./record-utils.js";

export const SKFIY_MCP_TOOL_NAMES = [
  "skfiy.status",
  "skfiy.doctor",
  "skfiy.automation.list",
  "skfiy.automation.control"
] as const;

export const SKFIY_MCP_SAFETY_INSTRUCTIONS = [
  "Use skfiy MCP tools for read-only status, diagnostics, and automation inspection.",
  "Automation control can change local skfiy definitions or run a supported read-only check, but it must never mutate the supervised session.",
  "Do not run desktop control without explicit user approval.",
  "This plugin is an adapter to the standalone skfiy app and packaged CLI, not a replacement runtime.",
  "Keep app policy, permission preflight, approval prompts, and replay evidence inside skfiy."
].join(" ");

export type SkfiyMcpToolName = typeof SKFIY_MCP_TOOL_NAMES[number];

export interface SkfiyMcpToolCallInput {
  extensionIds?: string[];
  dashboardUrl?: string;
}

export type SkfiyMcpAutomationToolInput =
  | { action: "list" }
  | {
      action: "upsert-tmux";
      monitorId?: string;
      sessionName: string;
      label?: string;
      intervalMs: number;
      timeoutMs: number;
      maxAttempts: number;
      retryBackoffMs: number;
      localStateTrigger: "app-resume" | null;
      enabled: boolean;
    }
  | {
      action: "run-now" | "stop" | "duplicate" | "pause" | "resume" | "delete";
      monitorId: string;
    };

export interface SkfiyMcpProviders {
  readStatus: (input: SkfiyMcpToolCallInput) => Promise<Record<string, unknown>>;
  readDoctor: (input: SkfiyMcpToolCallInput) => Promise<Record<string, unknown>>;
  runAutomation?: (input: SkfiyMcpAutomationToolInput) => Promise<Record<string, unknown>>;
}

export interface SkfiyMcpStdioServerInput {
  stdin: AsyncIterable<Buffer | Uint8Array | string> | Iterable<Buffer | Uint8Array | string>;
  stdout: {
    write: (chunk: string) => unknown;
  };
  stderr: {
    write: (chunk: string) => unknown;
  };
  providers: SkfiyMcpProviders;
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

export type JsonRpcResponse =
  | {
      jsonrpc: "2.0";
      id: string | number | null;
      result: Record<string, unknown>;
    }
  | {
      jsonrpc: "2.0";
      id: string | number | null;
      error: {
        code: number;
        message: string;
      };
    };

export function createSkfiyMcpToolDefinitions(): Array<Record<string, unknown>> {
  return [
    {
      name: "skfiy.status",
      description: "Read skfiy app, helper, permission, extension, native host, and dashboard status.",
      inputSchema: createToolInputSchema(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    {
      name: "skfiy.doctor",
      description: "Read skfiy diagnostics and concrete remediation actions.",
      inputSchema: createToolInputSchema(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    {
      name: "skfiy.automation.list",
      description: "List local skfiy automation definitions and bounded run history.",
      inputSchema: createEmptyToolInputSchema(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    },
    {
      name: "skfiy.automation.control",
      description: "Create, duplicate, run, stop, pause, resume, or delete a supported local automation without mutating the supervised session.",
      inputSchema: createAutomationControlInputSchema(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true
      }
    }
  ];
}

export async function handleSkfiyMcpRequest(
  request: JsonRpcRequest,
  providers: SkfiyMcpProviders
): Promise<JsonRpcResponse> {
  const id = request.id ?? null;

  if (request.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: {
          name: "skfiy",
          version: "0.1.0"
        },
        instructions: SKFIY_MCP_SAFETY_INSTRUCTIONS,
        capabilities: {
          tools: {
            listChanged: false
          }
        }
      }
    };
  }

  if (request.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: createSkfiyMcpToolDefinitions()
      }
    };
  }

  if (request.method === "tools/call") {
    return handleToolCall(id, request.params, providers);
  }

  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32601,
      message: `Unsupported skfiy MCP method: ${request.method}`
    }
  };
}

export async function runSkfiyMcpStdioServer({
  stdin,
  stdout,
  stderr,
  providers
}: SkfiyMcpStdioServerInput): Promise<number> {
  let pending = "";
  let exitCode = 0;

  for await (const chunk of stdin) {
    pending += decodeStdioChunk(chunk);
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";

    for (const line of lines) {
      const result = await handleStdioLine(line, providers, stdout, stderr);
      if (result !== 0) {
        exitCode = result;
      }
    }
  }

  if (pending.trim().length > 0) {
    const result = await handleStdioLine(pending, providers, stdout, stderr);
    if (result !== 0) {
      exitCode = result;
    }
  }

  return exitCode;
}

async function handleToolCall(
  id: string | number | null,
  params: unknown,
  providers: SkfiyMcpProviders
): Promise<JsonRpcResponse> {
  const record = readRecord(params);
  const toolName = typeof record?.name === "string" ? record.name : "";
  const input = normalizeToolInput(record?.arguments);

  if (toolName === "skfiy.status") {
    return createToolResult(id, await providers.readStatus(input));
  }

  if (toolName === "skfiy.doctor") {
    return createToolResult(id, await providers.readDoctor(input));
  }

  if (toolName === "skfiy.automation.list") {
    if (!providers.runAutomation) {
      return createInvalidParamsResponse(id, "skfiy automation provider is unavailable.");
    }
    const argumentsRecord = readRecord(record?.arguments) ?? {};
    if (Object.keys(argumentsRecord).length > 0) {
      return createInvalidParamsResponse(id, "Automation list does not accept arguments.");
    }
    return invokeAutomationProvider(id, providers.runAutomation, { action: "list" });
  }

  if (toolName === "skfiy.automation.control") {
    if (!providers.runAutomation) {
      return createInvalidParamsResponse(id, "skfiy automation provider is unavailable.");
    }
    const normalized = normalizeAutomationControlInput(record?.arguments);
    if (!normalized.ok) {
      return createInvalidParamsResponse(id, normalized.message);
    }
    return invokeAutomationProvider(id, providers.runAutomation, normalized.input);
  }

  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32602,
      message: `Unknown skfiy MCP tool: ${toolName}`
    }
  };
}

async function handleStdioLine(
  line: string,
  providers: SkfiyMcpProviders,
  stdout: { write: (chunk: string) => unknown },
  stderr: { write: (chunk: string) => unknown }
): Promise<number> {
  const trimmed = line.trim();

  if (!trimmed) {
    return 0;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    stderr.write(`Invalid MCP JSON-RPC message: ${readErrorMessage(error)}\n`);
    return 1;
  }

  const request = readJsonRpcRequest(parsed);
  if (!request) {
    stderr.write("Invalid MCP JSON-RPC message: expected a JSON-RPC 2.0 request object.\n");
    return 1;
  }

  if (request.id === undefined || request.id === null) {
    return 0;
  }

  const response = await handleSkfiyMcpRequest(request, providers);
  stdout.write(`${JSON.stringify(response)}\n`);
  return 0;
}

function readJsonRpcRequest(value: unknown): JsonRpcRequest | undefined {
  const record = readRecord(value);

  if (record?.jsonrpc !== "2.0" || typeof record.method !== "string") {
    return undefined;
  }

  return {
    jsonrpc: "2.0",
    id: typeof record.id === "string" || typeof record.id === "number" || record.id === null
      ? record.id
      : undefined,
    method: record.method,
    ...(Object.hasOwn(record, "params") ? { params: record.params } : {})
  };
}

function decodeStdioChunk(chunk: Buffer | Uint8Array | string): string {
  return typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
}

function createToolResult(
  id: string | number | null,
  structuredContent: Record<string, unknown>
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      isError: false,
      content: [
        {
          type: "text",
          text: JSON.stringify(structuredContent)
        }
      ],
      structuredContent
    }
  };
}

async function invokeAutomationProvider(
  id: string | number | null,
  provider: NonNullable<SkfiyMcpProviders["runAutomation"]>,
  input: SkfiyMcpAutomationToolInput
): Promise<JsonRpcResponse> {
  try {
    return createToolResult(id, await provider(input));
  } catch (error) {
    const rawMessage = readErrorMessage(error);
    const message = /^Unknown automation monitor: tmux-session:[A-Za-z0-9_.:-]+$/u.test(rawMessage)
      ? rawMessage
      : "Automation monitor command failed.";
    const structuredContent = {
      schemaVersion: 1,
      command: "automation monitor",
      result: "error",
      code: "automation-command-failed",
      message,
      executesSystemMutation: false,
      mutatesSession: false
    };
    return {
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify(structuredContent)
          }
        ],
        structuredContent
      }
    };
  }
}

function createInvalidParamsResponse(
  id: string | number | null,
  message: string
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32602,
      message
    }
  };
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createToolInputSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      extensionIds: {
        type: "array",
        items: { type: "string" },
        description: "Chrome extension ids to include when reading Native Messaging host status."
      },
      dashboardUrl: {
        type: "string",
        description: "Optional loopback dashboard URL to probe."
      }
    }
  };
}

function createEmptyToolInputSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    properties: {}
  };
}

function createAutomationControlInputSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["action"],
    properties: {
      action: {
        type: "string",
        enum: ["upsert-tmux", "run-now", "stop", "duplicate", "pause", "resume", "delete"]
      },
      monitorId: {
        type: "string",
        description: "Existing tmux-session:<name> automation monitor id."
      },
      sessionName: {
        type: "string",
        pattern: "^[A-Za-z0-9_.:-]+$"
      },
      label: {
        type: "string",
        minLength: 1,
        maxLength: 160
      },
      intervalMs: {
        type: "integer",
        minimum: 30_000
      },
      timeoutMs: {
        type: "integer",
        minimum: 1_000,
        maximum: 300_000
      },
      maxAttempts: {
        type: "integer",
        minimum: 1,
        maximum: 3,
        description: "Total bounded observation attempts. Defaults to 1 (no retry)."
      },
      retryBackoffMs: {
        type: "integer",
        minimum: 1_000,
        maximum: 300_000
      },
      localStateTrigger: {
        anyOf: [
          { type: "string", enum: ["app-resume"] },
          { type: "null" }
        ],
        description: "Supported local state trigger. Null disables local-state triggering."
      },
      enabled: {
        type: "boolean"
      }
    }
  };
}

function normalizeToolInput(value: unknown): SkfiyMcpToolCallInput {
  const record = readRecord(value) ?? {};
  const extensionIds = Array.isArray(record.extensionIds)
    ? record.extensionIds.filter((item): item is string => typeof item === "string")
    : undefined;

  return {
    ...(extensionIds ? { extensionIds } : {}),
    ...(typeof record.dashboardUrl === "string" ? { dashboardUrl: record.dashboardUrl } : {})
  };
}

function normalizeAutomationControlInput(value: unknown):
  | { ok: true; input: Exclude<SkfiyMcpAutomationToolInput, { action: "list" }> }
  | { ok: false; message: string } {
  const record = readRecord(value) ?? {};
  const action = record.action;
  if (
    action !== "upsert-tmux"
    && action !== "run-now"
    && action !== "stop"
    && action !== "duplicate"
    && action !== "pause"
    && action !== "resume"
    && action !== "delete"
  ) {
    return {
      ok: false,
      message: "Automation control requires action upsert-tmux, run-now, stop, duplicate, pause, resume, or delete."
    };
  }

  if (action === "upsert-tmux") {
    if (!hasOnlyKeys(record, [
      "action",
      "monitorId",
      "sessionName",
      "label",
      "intervalMs",
      "timeoutMs",
      "maxAttempts",
      "retryBackoffMs",
      "localStateTrigger",
      "enabled"
    ])) {
      return { ok: false, message: "Automation upsert-tmux contains unsupported fields." };
    }
    if (typeof record.sessionName !== "string" || !isAutomationSessionName(record.sessionName)) {
      return {
        ok: false,
        message: "Automation upsert-tmux requires a valid tmux sessionName."
      };
    }
    if (record.monitorId !== undefined && (
      typeof record.monitorId !== "string" || !isAutomationMonitorId(record.monitorId)
    )) {
      return { ok: false, message: "Automation monitorId must use a valid tmux-session:<name> id." };
    }
    if (
      record.label !== undefined
      && (
        typeof record.label !== "string"
        || record.label.trim().length === 0
        || record.label.length > 160
      )
    ) {
      return { ok: false, message: "Automation label must contain 1 to 160 characters." };
    }
    const intervalMs = readBoundedInteger(record.intervalMs, 300_000, 30_000);
    if (intervalMs === undefined) {
      return { ok: false, message: "Automation intervalMs must be an integer of at least 30000." };
    }
    const timeoutMs = readBoundedInteger(record.timeoutMs, 30_000, 1_000, 300_000);
    if (timeoutMs === undefined) {
      return { ok: false, message: "Automation timeoutMs must be an integer from 1000 to 300000." };
    }
    const maxAttempts = readBoundedInteger(record.maxAttempts, 1, 1, 3);
    if (maxAttempts === undefined) {
      return { ok: false, message: "Automation maxAttempts must be an integer from 1 to 3." };
    }
    const retryBackoffMs = readBoundedInteger(record.retryBackoffMs, 5_000, 1_000, 300_000);
    if (retryBackoffMs === undefined) {
      return { ok: false, message: "Automation retryBackoffMs must be an integer from 1000 to 300000." };
    }
    if (
      record.localStateTrigger !== undefined
      && record.localStateTrigger !== null
      && record.localStateTrigger !== "app-resume"
    ) {
      return { ok: false, message: "Automation localStateTrigger must be app-resume or null." };
    }
    if (record.enabled !== undefined && typeof record.enabled !== "boolean") {
      return { ok: false, message: "Automation enabled must be boolean when provided." };
    }
    return {
      ok: true,
      input: {
        action,
        ...(typeof record.monitorId === "string" ? { monitorId: record.monitorId } : {}),
        sessionName: record.sessionName,
        ...(typeof record.label === "string" ? { label: record.label } : {}),
        intervalMs,
        timeoutMs,
        maxAttempts,
        retryBackoffMs,
        localStateTrigger: record.localStateTrigger === "app-resume" ? "app-resume" : null,
        enabled: record.enabled !== false
      }
    };
  }

  if (!hasOnlyKeys(record, ["action", "monitorId"])) {
    return { ok: false, message: `Automation ${action} contains unsupported fields.` };
  }
  if (typeof record.monitorId !== "string" || !isAutomationMonitorId(record.monitorId)) {
    return {
      ok: false,
      message: `Automation ${action} requires a valid tmux-session:<name> monitorId.`
    };
  }
  return {
    ok: true,
    input: { action, monitorId: record.monitorId }
  };
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

function isAutomationSessionName(value: string): boolean {
  return /^[A-Za-z0-9_.:-]+$/u.test(value);
}

function isAutomationMonitorId(value: string): boolean {
  return value.startsWith("tmux-session:")
    && isAutomationSessionName(value.slice("tmux-session:".length));
}

function readBoundedInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum = Number.MAX_SAFE_INTEGER
): number | undefined {
  const number = value === undefined ? fallback : value;
  return typeof number === "number"
    && Number.isSafeInteger(number)
    && number >= minimum
    && number <= maximum
    ? number
    : undefined;
}
