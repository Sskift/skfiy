import { describe, expect, it } from "vitest";

import { createFinderCollisionPolicyBasePlan } from "./finder-collision-policy-plan";
import type { ComputerUsePlanPreview } from "../shared/task-control";
import type { FinderPlanPreview } from "./orchestrator/finder-task";

const basePlan: ComputerUsePlanPreview = {
  planId: "plan-finder-base",
  route: "finder",
  appName: "Finder",
  target: "approved Finder folder",
  risk: {
    level: "medium",
    reason: "Finder organization moves files inside an approved folder.",
    requiresApproval: true
  },
  approvalRequired: true,
  expectedVerification: "Verify exact Finder results.",
  mutating: true
};

describe("Finder collision policy base plan", () => {
  it("raises replace to a distinct high-risk plan", () => {
    const replacement = createFinderCollisionPolicyBasePlan(
      basePlan,
      createPreview("replace", 1)
    );

    expect(replacement).toMatchObject({
      route: "finder",
      risk: { level: "high", requiresApproval: true },
      approvalRequired: true,
      mutating: true
    });
    expect(replacement.planId).not.toBe(basePlan.planId);
  });

  it("returns to the original risk and plan id when replace is changed to rename", () => {
    const replacement = createFinderCollisionPolicyBasePlan(
      basePlan,
      createPreview("replace", 1)
    );
    const renamed = createFinderCollisionPolicyBasePlan(
      basePlan,
      createPreview("rename", 0)
    );

    expect(replacement.risk.level).toBe("high");
    expect(renamed).toEqual(basePlan);
    expect(renamed).not.toBe(basePlan);
    expect(renamed.risk).not.toBe(basePlan.risk);
  });
});

function createPreview(
  collisionPolicy: "rename" | "replace",
  replacementCount: number
): FinderPlanPreview {
  return {
    rootPath: "/tmp/fixture",
    operationCount: 1,
    destructiveOperationCount: replacementCount,
    itemCount: 1,
    collisionPolicy,
    collisionCount: 1,
    skippedItemCount: 0,
    replacementCount,
    createFolders: [],
    moveFiles: [{
      operationId: "finder-op-0001",
      from: "/tmp/fixture/photo.png",
      requestedTo: "/tmp/fixture/Images/photo.png",
      to: collisionPolicy === "rename"
        ? "/tmp/fixture/Images/photo (1).png"
        : "/tmp/fixture/Images/photo.png",
      resolution: collisionPolicy
    }],
    collisions: [{
      operationId: "finder-op-0001",
      from: "/tmp/fixture/photo.png",
      requestedTo: "/tmp/fixture/Images/photo.png",
      resolution: collisionPolicy,
      ...(collisionPolicy === "rename" ? {
        resolvedTo: "/tmp/fixture/Images/photo (1).png"
      } : {}),
      replaceEligible: true
    }]
  };
}
