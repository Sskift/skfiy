import type {
  AutomationMonitorCommandRequest,
  AutomationMonitorCommandService
} from "../automation-monitor-command.js";
import type { CliCommandInvocation } from "./cli-command-normalization.js";

export interface AutomationMonitorCliIo {
  write: (chunk: string) => unknown;
}

export async function runAutomationMonitorCli({
  invocation,
  service,
  stdout,
  stderr
}: {
  invocation: Extract<CliCommandInvocation, { kind: "automation" }>;
  service: AutomationMonitorCommandService;
  stdout: AutomationMonitorCliIo;
  stderr: AutomationMonitorCliIo;
}): Promise<number> {
  try {
    const result = await service.execute(readAutomationMonitorCommandRequest(invocation), "cli");
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  } catch (error) {
    stderr.write(`${readErrorMessage(error)}\n`);
    return 1;
  }
}

function readAutomationMonitorCommandRequest(
  invocation: Extract<CliCommandInvocation, { kind: "automation" }>
): AutomationMonitorCommandRequest {
  if (invocation.subcommand === "list") {
    return { action: "list" };
  }
  if (invocation.subcommand === "upsert-tmux") {
    return {
      action: "upsert-tmux",
      ...(invocation.options.monitorId ? { monitorId: invocation.options.monitorId } : {}),
      sessionName: invocation.options.sessionName ?? "",
      ...(invocation.options.label ? { label: invocation.options.label } : {}),
      intervalMs: invocation.options.intervalMs ?? 300_000,
      timeoutMs: invocation.options.timeoutMs ?? 30_000,
      maxAttempts: invocation.options.maxAttempts ?? 1,
      retryBackoffMs: invocation.options.retryBackoffMs ?? 5_000,
      localStateTrigger: invocation.options.localStateTrigger ?? null,
      enabled: invocation.options.enabled !== false
    };
  }

  const monitorId = invocation.options.monitorId ?? "";
  if (invocation.subcommand === "run-now") {
    return { action: "run-now", monitorId };
  }
  if (invocation.subcommand === "stop") {
    return { action: "stop", monitorId };
  }
  if (invocation.subcommand === "duplicate") {
    return { action: "duplicate", monitorId };
  }
  if (invocation.subcommand === "pause" || invocation.subcommand === "resume") {
    return {
      action: "set-enabled",
      monitorId,
      enabled: invocation.subcommand === "resume"
    };
  }
  return { action: "delete", monitorId };
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
