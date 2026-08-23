import type { ComputerUsePlanPreview } from "../shared/task-control.js";
import { createDerivedComputerUsePlanId } from "./computer-use-plan-preview.js";
import type { FinderPlanPreview } from "./orchestrator/finder-task.js";

export function createFinderCollisionPolicyBasePlan(
  basePlan: ComputerUsePlanPreview,
  preview: FinderPlanPreview
): ComputerUsePlanPreview {
  if ((preview.replacementCount ?? 0) === 0) {
    return { ...basePlan, risk: { ...basePlan.risk } };
  }
  const risk = {
    level: "high" as const,
    reason: "Finder replacement irreversibly removes the approved destination after a recoverable swap.",
    requiresApproval: true
  };
  return {
    ...basePlan,
    planId: createDerivedComputerUsePlanId(basePlan.planId, {
      collisionPolicy: "replace",
      replacementCount: preview.replacementCount,
      destructiveOperationCount: preview.destructiveOperationCount,
      risk
    }),
    risk,
    approvalRequired: true,
    mutating: true
  };
}
