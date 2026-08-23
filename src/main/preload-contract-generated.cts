/**
 * AUTO-GENERATED — do not edit manually.
 * Source: src/shared/route-outcome.ts
 * Generator: scripts/generate-preload-contract.mjs
 *
 * This file provides the canonical route/outcome vocabulary as CJS constants
 * for preload.cts, which cannot import ES modules directly.
 */

export const TASK_STATUSES = [
  "idle",
  "planned",
  "waiting",
  "observing",
  "executing",
  "verifying",
  "running",
  "approval_required",
  "needs_confirmation",
  "needs_clarification",
  "completed",
  "denied",
  "blocked",
  "failed",
  "cancelled"
] as const;

export const TURN_TRANSCRIPT_OUTCOMES = [
  "completed",
  "approval_required",
  "needs_confirmation",
  "needs_clarification",
  "verification_failed",
  "denied",
  "blocked",
  "cancelled",
  "failed",
  "running"
] as const;

export const ROUTE_OUTCOME_KINDS = [
  "idle",
  "running",
  "approval_required",
  "needs_confirmation",
  "needs_clarification",
  "app_policy_denied",
  "chrome_host_policy_denied",
  "user_denied",
  "blocked",
  "cancelled",
  "stopped",
  "failed",
  "completed",
  "unknown"
] as const;

export const ROUTE_OUTCOME_TONES = [
  "success",
  "warning",
  "danger",
  "neutral"
] as const;

export type TaskStatus = typeof TASK_STATUSES[number];
export type TurnTranscriptOutcome = typeof TURN_TRANSCRIPT_OUTCOMES[number];
export type RouteOutcomeKind = typeof ROUTE_OUTCOME_KINDS[number];
export type RouteOutcomeTone = typeof ROUTE_OUTCOME_TONES[number];
