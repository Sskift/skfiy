import { describe, expect, it } from "vitest";
import {
  createPersonalMemoryJournalStore,
  readPersonalMemoryJournalEntries,
  type PersonalMemoryJournalIo
} from "./personal-memory-journal";

describe("personal memory journal", () => {
  it("records durable and pending memory learning receipts as append-only JSONL", () => {
    const files = new Map<string, string>();
    const store = createPersonalMemoryJournalStore({
      baseDir: "/tmp/skfiy",
      io: createJournalIo(files),
      now: () => new Date("2026-06-24T10:00:00.000Z")
    });

    store.appendOperations([
      {
        action: "add",
        target: "user",
        content: "User prefers concise Chinese progress updates."
      }
    ], {
      providerLabel: "Hermes",
      reason: "Post-turn review identified a durable communication preference.",
      source: "post-turn-review",
      stage: "durable",
      turnId: "turn-1"
    });
    store.appendOperations([
      {
        action: "replace",
        target: "user",
        previousContent: "User prefers concise Chinese progress updates.",
        content: "User prefers concise Chinese-first progress updates with verification evidence."
      }
    ], {
      providerLabel: "Claude Code",
      reason: "Post-turn review identified a stronger verification preference.",
      source: "post-turn-review",
      stage: "pending",
      turnId: "turn-2"
    });

    expect(store.read()).toEqual([
      expect.objectContaining({
        id: "pmj-20260624T100000000Z-1",
        action: "add",
        target: "user",
        content: "User prefers concise Chinese progress updates.",
        providerLabel: "Hermes",
        source: "post-turn-review",
        stage: "durable",
        turnId: "turn-1",
        reason: "Post-turn review identified a durable communication preference."
      }),
      expect.objectContaining({
        id: "pmj-20260624T100000000Z-2",
        action: "replace",
        target: "user",
        previousContent: "User prefers concise Chinese progress updates.",
        content: "User prefers concise Chinese-first progress updates with verification evidence.",
        providerLabel: "Claude Code",
        stage: "pending",
        turnId: "turn-2"
      })
    ]);
    expect(readPersonalMemoryJournalEntries({
      baseDir: "/tmp/skfiy",
      io: createJournalIo(files)
    })).toHaveLength(2);
    expect(files.get("/tmp/skfiy/memory/memory-journal.jsonl")).not.toContain("以后进度短一点");
  });

  it("migrates legacy raw user prompts to a bounded reason when the writable store starts", () => {
    const files = new Map<string, string>([[
      "/tmp/skfiy/memory/memory-journal.jsonl",
      `${JSON.stringify({
        id: "pmj-legacy",
        createdAt: "2026-06-24T09:00:00.000Z",
        source: "post-turn-review",
        stage: "durable",
        turnId: "turn-legacy",
        providerLabel: "Codex",
        userInput: "raw private prompt that should be removed",
        action: "add",
        target: "user",
        content: "User prefers concise updates."
      })}\n`
    ]]);

    const store = createPersonalMemoryJournalStore({
      baseDir: "/tmp/skfiy",
      io: createJournalIo(files)
    });

    expect(store.read()).toEqual([
      expect.objectContaining({
        id: "pmj-legacy",
        reason: "Legacy learning receipt recorded after a user-visible turn."
      })
    ]);
    expect(files.get("/tmp/skfiy/memory/memory-journal.jsonl")).not.toContain("raw private prompt");
    expect(files.get("/tmp/skfiy/memory/memory-journal.jsonl")).not.toContain("userInput");
  });
});

function createJournalIo(files: Map<string, string>): PersonalMemoryJournalIo {
  return {
    exists: (targetPath) => files.has(targetPath),
    mkdir: () => undefined,
    readFile: (targetPath) => files.get(targetPath) ?? "",
    writeFile: (targetPath, content) => {
      files.set(targetPath, content);
    }
  };
}
