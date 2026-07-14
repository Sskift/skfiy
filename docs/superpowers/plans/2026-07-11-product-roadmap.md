# skfiy Product Roadmap

> This is the repository's single active implementation plan.

## Product Goal

skfiy is a local-first macOS desktop pet whose main capability is dependable
Computer Use. A user should be able to describe a goal in ordinary language,
watch the pet observe and act, approve meaningful side effects, stop the task,
and inspect the verified result.

The pet is the primary product surface. Dashboard, CLI, MCP, memory, and
automations are supporting surfaces and must not displace the Computer Use
experience.

## Current Product Gap

The repository already has useful foundations:

- a floating pet and conversation surface;
- packaged macOS screenshot, OCR, Accessibility, pointer, keyboard, and app
  activation primitives;
- Chrome DOM context and actions;
- approval, policy, stop, replay, and redaction foundations;
- bounded Finder and Ghostty workflows.

The missing core is an agent loop. Today a provider emits one intent and rigid
route parsers dispatch a fixed workflow. Tool results are not repeatedly fed
back into a planner that can inspect the changed screen and choose the next
action. This is the highest-priority product problem.

## Product Contract

### Real Computer Use Loop

For an approved goal, skfiy must be able to repeat this bounded cycle:

1. Resolve and bind the target application.
2. Observe the application with a screenshot plus bounded structured context.
3. Ask the Computer Use planner for exactly one typed next decision.
4. Validate the decision against target, action, risk, permission, and budget
   policy.
5. Execute through skfiy's packaged helper, never through provider tools.
6. Observe the result again.
7. Continue, ask the user, refuse, fail, or finish with verification.

The loop must have a step budget, timeout, abort signal, one bound target app,
and a visible terminal result. Provider CLIs remain read-only planners and do
not receive direct mutation authority.

### Observation

The first loop combines:

- a fresh target-app screenshot;
- app identity and window bounds;
- bounded OCR labels;
- action history without secret values.

Chrome DOM and native Accessibility metadata are enhancements to the same
observation contract. They are not separate chat modes.

### Actions

The first generic action vocabulary is intentionally small:

- click;
- type text;
- press a key or bounded shortcut;
- scroll;
- drag;
- wait;
- finish, ask, or refuse.

Shell commands, file APIs, arbitrary scripts, credential entry, payments,
external messaging, installers, and destructive workflows are not generic
actions. Existing explicit adapters may support some of those jobs behind their
own stronger policy.

### Safety

- Screen Recording gates observation.
- Accessibility gates pointer and keyboard execution.
- The exact target application is bound before approval and rechecked before
  every action.
- Unknown applications require approval.
- The first generic loop requires approval before execution and refuses
  external or credential side effects.
- Stop prevents further actions but does not claim to undo completed effects.
- Screenshots are temporary and excluded from normal logs and replay payloads.
- Planner output is schema-validated and treated as untrusted input.

## Immediate Feature Order

### 1. Generic Frontmost/Named-App Loop

Status: implemented and headless-verified; opt-in packaged acceptance pending.

Deliver one packaged pet path that:

- accepts a normal-language Computer Use goal;
- resolves a named running app, or a non-skfiy frontmost app;
- shows one bounded approval plan;
- observes with screenshot and OCR;
- obtains schema-constrained planner decisions;
- executes and re-observes until verified, stopped, blocked, or budget-exhausted;
- reports concise progress and final verification in Task Control and replay.

Acceptance:

- No command-template phrase is required.
- At least two actions can be chosen from two different observations.
- The second action may differ because the screen changed.
- The planner cannot execute local tools directly.
- A changed target, invalid action, locked desktop, missing permission, stop, or
  exhausted budget terminates without another mutation.
- The path runs from the packaged pet, not only a unit harness or CLI.

### 2. Real Task Benchmarks

Status: pending after the loop is wired.

Maintain a small, human-readable benchmark set:

1. Observe and navigate a real Chrome page, then return the requested fact.
2. Enter and save content in a supported native macOS application.
3. Complete a bounded cross-app Chrome-to-editor-to-Finder workflow.

Each benchmark records success, failure reason, action count, planner retries,
elapsed time, stop behavior, and final verification. Product progress is the
real-task success rate, not test count.

### 3. Pet Experience

Status: pending after one benchmark passes.

- Make observing, planning, acting, waiting, verifying, and blocked states
  understandable in the compact pet surface.
- Keep approval and stop one action away.
- Remove operator detail that obscures the current goal and next action.

### 4. Adapter Enhancements

Status: later.

Chrome DOM, Finder semantics, and app-specific Accessibility adapters should
improve reliability within the shared loop. They must not replace the loop with
independent phrase parsers.

### 5. Supporting Product Surfaces

Status: frozen until the benchmark loop is useful.

Do not expand automation monitors, memory management, Dashboard panels, CLI,
MCP, dogfood orchestration, adapter marketplaces, or release evidence unless a
small change is required to run or diagnose the active Computer Use benchmark.

## Lean Test Policy

Tests protect product behavior; they are not the product milestone.

### Keep focused unit tests only for

- approval and permission bypass prevention;
- secret redaction and bounded serialization;
- planner decision validation;
- target binding and action policy;
- cancellation, idempotency, and atomic file operations;
- pure geometry or parsing with meaningful edge cases.

### Prefer vertical integration tests for

- pet request to provider intent to Computer Use dispatch;
- observe to plan to execute to re-observe to verify;
- approval and stop across renderer, preload, main, and helper boundaries;
- one coherent Chrome, Finder, or generic-app user journey.

### Delete or avoid

- source-text and wiring-string assertions;
- one test per copied status field across Pet, Dashboard, CLI, and MCP;
- tests of private helper implementation details;
- duplicate fixtures that prove the same state transition in several layers;
- tests added only to increase coverage or case count;
- tests for smoke-script implementation details instead of product contracts.

Feature work should normally add one vertical integration scenario. A real
packaged acceptance path is an explicit, opt-in operator check because it
launches and controls local apps. Add a unit test only when a small pure
contract has meaningful failure risk.

Test cleanup is not a standalone multi-week project. When a feature touches a
path, collapse or remove redundant tests in that path as part of the same
feature cut.

## Active Feature Cut

Task: implement the first bounded generic Computer Use loop.

Likely owners:

- `src/main/computer-use/agent-loop.ts`
- `src/main/computer-use/agent-loop-planner.ts`
- `src/main/task-routing.ts`
- `src/main/main.ts`
- `src/main/computer-use-plan-preview.ts`
- shared Task Control route contracts

Required verification:

```bash
git diff --check
npm run typecheck -- --pretty false
npx vitest run src/main/computer-use/agent-loop.integration.test.ts --reporter=dot
npm run build
```

Do not launch the packaged app as part of normal development verification.
`npm run smoke:ui` is an explicit operator acceptance check and may run only
when the user asks for it or grants permission. It may report an exact macOS
permission or locked-session blocker, and it must not claim a Computer Use pass
without at least two real loop observations and one executed action.

## Success Criteria

The roadmap is working when:

- a user asks the pet to operate a named or current app in ordinary language;
- the planner sees the current screen and chooses a typed action;
- skfiy executes only after its own policy and approval checks;
- the next planner decision is based on a fresh post-action observation;
- the user can stop the loop immediately;
- completion includes fresh verification;
- real benchmark success improves over time without expanding rigid phrase
  parsers.

## Deferred Scope

- hidden autonomous mutation;
- generic credentials, payments, purchases, external messages, or installers;
- broad new Dashboard, automation, memory, CLI, or MCP features;
- a plugin marketplace;
- claims of arbitrary-app reliability before benchmark evidence exists;
- test count, line count, or internal refactoring as a milestone.

## Plan Maintenance

- Keep exactly one active plan in `docs/superpowers/plans/`.
- Update this plan when product priorities materially change.
- Keep implementation history in git rather than adding parallel plans,
  handoffs, cleanup queues, or archived planning directories.
