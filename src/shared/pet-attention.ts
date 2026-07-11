export const PET_ATTENTION_KINDS = [
  "approval",
  "completed",
  "failure",
  "long-running"
] as const;

export type PetAttentionKind = typeof PET_ATTENTION_KINDS[number];
export const PET_LONG_RUNNING_ATTENTION_DELAY_MS = 30_000;

export interface PetAttentionRequest {
  kind: PetAttentionKind;
  executionId: string;
}

export interface PetAttentionNotice extends PetAttentionRequest {
  title: string;
  body: string;
  urgency: "polite" | "assertive";
}

export interface PetAttentionTaskState {
  executionId: string;
  phase: "waiting" | "approval" | "executing" | "verifying" | "terminal";
  status: string;
  longRunning?: boolean;
}

const MAX_EXECUTION_ID_LENGTH = 160;
const ACTIVE_LONG_RUNNING_PHASES = new Set<PetAttentionTaskState["phase"]>([
  "waiting",
  "executing",
  "verifying"
]);
const FAILURE_ATTENTION_STATUSES = new Set([
  "blocked",
  "confirmation_required",
  "failed"
]);

const PET_ATTENTION_COPY: Record<
  PetAttentionKind,
  Pick<PetAttentionNotice, "title" | "body" | "urgency">
> = {
  approval: {
    title: "需要确认",
    body: "请在 skfiy 中查看计划并决定。",
    urgency: "assertive"
  },
  completed: {
    title: "任务已完成",
    body: "回到 skfiy 查看结果和本地回放。",
    urgency: "polite"
  },
  failure: {
    title: "任务需要处理",
    body: "回到 skfiy 查看状态和安全恢复选项。",
    urgency: "assertive"
  },
  "long-running": {
    title: "任务仍在进行",
    body: "skfiy 正在继续处理；可随时返回查看或停止。",
    urgency: "polite"
  }
};

export function readPetAttentionRequest(value: unknown): PetAttentionRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate);
  if (keys.length !== 2 || !keys.includes("kind") || !keys.includes("executionId")) {
    return null;
  }

  if (!PET_ATTENTION_KINDS.includes(candidate.kind as PetAttentionKind)) {
    return null;
  }

  const executionId = typeof candidate.executionId === "string"
    ? candidate.executionId.trim()
    : "";
  if (!executionId || executionId.length > MAX_EXECUTION_ID_LENGTH) {
    return null;
  }

  return {
    kind: candidate.kind as PetAttentionKind,
    executionId
  };
}

export function createPetAttentionNotice(request: PetAttentionRequest): PetAttentionNotice {
  return {
    ...request,
    ...PET_ATTENTION_COPY[request.kind]
  };
}

export function createPetAttentionRequestForTask(
  task: PetAttentionTaskState
): PetAttentionRequest | null {
  const executionId = task.executionId.trim();
  if (!executionId || executionId.length > MAX_EXECUTION_ID_LENGTH) {
    return null;
  }

  if (task.phase === "approval" && task.status === "approval_required") {
    return { kind: "approval", executionId };
  }

  if (task.phase === "terminal") {
    if (task.status === "completed") {
      return { kind: "completed", executionId };
    }
    if (FAILURE_ATTENTION_STATUSES.has(task.status)) {
      return { kind: "failure", executionId };
    }
    return null;
  }

  if (task.longRunning && ACTIVE_LONG_RUNNING_PHASES.has(task.phase)) {
    return { kind: "long-running", executionId };
  }

  return null;
}
