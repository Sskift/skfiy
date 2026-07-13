export interface RunClaimedTaskApprovalContinuationInput {
  announceClaimed: () => void;
  continueTask: () => Promise<void>;
  finishFailure: (error: unknown) => void | Promise<void>;
}

export type ClaimedTaskApprovalContinuationResult =
  | { status: "continued" }
  | { status: "failed" };

export async function runClaimedTaskApprovalContinuation({
  announceClaimed,
  continueTask,
  finishFailure
}: RunClaimedTaskApprovalContinuationInput): Promise<ClaimedTaskApprovalContinuationResult> {
  try {
    announceClaimed();
    await continueTask();
    return { status: "continued" };
  } catch (error) {
    await finishFailure(error);
    return { status: "failed" };
  }
}
