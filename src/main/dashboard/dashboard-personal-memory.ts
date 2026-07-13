import {
  createPersonalMemoryEntryId,
  createSkfiyApplicationSupportPath,
  readPersonalMemorySnapshot,
  type PersonalMemoryTarget
} from "../memory/personal-memory.js";
import {
  readPersonalMemoryJournalEntries,
  type PersonalMemoryJournalEntry
} from "../memory/personal-memory-journal.js";
import {
  readPendingPersonalMemoryWrites,
  type PendingPersonalMemoryWrite
} from "../memory/personal-memory-pending.js";
import { readPersonalMemorySettings } from "../memory/personal-memory-settings.js";
import {
  createPersonalSkillCards,
  readPersonalSkillSettings
} from "../memory/personal-skills.js";
import { createWorkingProfile } from "../memory/working-profile.js";
import {
  readSessionMemoryRecords,
  searchSessionMemory,
  type SessionMemoryRecord
} from "../memory/session-memory.js";

export interface DashboardPersonalMemoryIo {
  exists: (targetPath: string) => boolean;
  readFile: (targetPath: string) => string;
  stat?: (targetPath: string) => { mtimeMs: number };
  homeDir?: () => string | undefined;
}

export function readDashboardPersonalMemory(io: DashboardPersonalMemoryIo): Record<string, unknown> | undefined {
  const homeDir = io.homeDir?.();
  if (!homeDir) {
    return undefined;
  }

  const baseDir = createSkfiyApplicationSupportPath(homeDir);
  const personalMemory = readPersonalMemorySnapshot({
    baseDir,
    io
  });
  const pendingMemoryWrites = readPendingPersonalMemoryWrites({
    baseDir,
    io
  });
  const memoryJournal = readPersonalMemoryJournalEntries({
    baseDir,
    io
  });
  const learning = readPersonalMemorySettings({ baseDir, io });
  const sessions = readSessionMemoryRecords({
    baseDir,
    io
  });
  const personalSkillSettings = readPersonalSkillSettings({
    baseDir,
    io
  });
  const personalSkills = createPersonalSkillCards({
    memory: personalMemory,
    sessions,
    settings: personalSkillSettings
  });
  const workingProfile = createWorkingProfile({
    memory: personalMemory,
    sessions,
    personalSkills
  });
  const latestSession = sessions.at(-1);
  const recentSessions = createDashboardRecentSessionRecall({
    memory: personalMemory,
    personalSkills,
    sessions,
    workingProfile
  });

  return {
    userEntryCount: personalMemory.userEntries.length,
    agentEntryCount: personalMemory.agentEntries.length,
    sessionCount: sessions.length,
    learning,
    ...(personalMemory.latestUpdatedAt ? { latestUpdatedAt: personalMemory.latestUpdatedAt } : {}),
    ...(personalMemory.usage ? { usage: personalMemory.usage } : {}),
    ...(personalSkillSettings.disabledSkillIds.length > 0
      ? { mutedPersonalSkillIds: personalSkillSettings.disabledSkillIds }
      : {}),
    recentUserEntries: personalMemory.userEntries.slice(-5).map(sanitizeDashboardMemoryEntry),
    recentAgentEntries: personalMemory.agentEntries.slice(-5).map(sanitizeDashboardMemoryEntry),
    durableEntries: createDashboardDurableMemoryEntries(personalMemory, memoryJournal),
    ...(pendingMemoryWrites.length > 0
      ? {
        pendingWriteCount: pendingMemoryWrites.length,
        pendingWrites: pendingMemoryWrites.slice(-5).reverse().map((write) => (
          createDashboardPendingMemoryWriteSummary(write, memoryJournal)
        ))
      }
      : {}),
    ...(personalSkills.length > 0
      ? { personalSkills: personalSkills.map(createDashboardPersonalSkillSummary) }
      : {}),
    ...(workingProfile ? { workingProfile: createDashboardWorkingProfileSummary(workingProfile) } : {}),
    ...(memoryJournal.length > 0
      ? { memoryJournal: memoryJournal.slice(-5).reverse().map(createDashboardMemoryJournalSummary) }
      : {}),
    ...(latestSession ? { latestSession: createDashboardSessionSummary(latestSession) } : {}),
    ...(recentSessions.length > 0
      ? { recentSessions: recentSessions.map(createDashboardSessionSummary) }
      : {})
  };
}

function createDashboardDurableMemoryEntries(
  memory: ReturnType<typeof readPersonalMemorySnapshot>,
  journal: PersonalMemoryJournalEntry[]
): Array<Record<string, unknown>> {
  return ([
    ...memory.userEntries.map((content) => ({ target: "user" as const, content })),
    ...memory.agentEntries.map((content) => ({ target: "agent" as const, content }))
  ]).map(({ target, content }) => {
    const provenance = findLatestDurableMemoryProvenance(journal, target, content);
    return {
      id: createPersonalMemoryEntryId(target, content),
      target,
      content: sanitizeDashboardMemoryEntry(content),
      ...(provenance ? { provenance } : {})
    };
  });
}

function findLatestDurableMemoryProvenance(
  journal: PersonalMemoryJournalEntry[],
  target: PersonalMemoryTarget,
  content: string
): Record<string, unknown> | undefined {
  let entry: PersonalMemoryJournalEntry | undefined;
  for (let index = journal.length - 1; index >= 0; index -= 1) {
    const candidate = journal[index];
    if (
      candidate.stage === "durable"
      && candidate.target === target
      && candidate.content === content
      && candidate.action !== "remove"
    ) {
      entry = candidate;
      break;
    }
  }
  if (!entry) {
    return undefined;
  }

  return {
    learnedAt: entry.createdAt,
    source: sanitizeDashboardMemoryEntry(entry.source),
    turnId: sanitizeDashboardMemoryEntry(entry.turnId),
    providerLabel: sanitizeDashboardMemoryEntry(entry.providerLabel)
  };
}


function sanitizeDashboardMemoryEntry(value: string): string {
  if (/secret|token=|apikey|api_key|password|bearer\s+|sk-[a-z0-9]/iu.test(value)) {
    return "[redacted sensitive memory]";
  }

  return value;
}

function createDashboardSessionSummary(session: SessionMemoryRecord): Record<string, unknown> {
  return {
    turnId: sanitizeDashboardMemoryEntry(session.turnId),
    createdAt: session.createdAt,
    providerLabel: sanitizeDashboardMemoryEntry(session.providerLabel),
    userInput: sanitizeDashboardMemoryEntry(session.userInput),
    ...(session.recallReason
      ? { recallBasis: sanitizeDashboardMemoryEntry(session.recallReason) }
      : {}),
    ...(session.browserContext?.title
      ? { browserTitle: sanitizeDashboardMemoryEntry(session.browserContext.title) }
      : {}),
    ...(session.browserContext?.url
      ? { browserUrl: sanitizeDashboardMemoryEntry(session.browserContext.url) }
      : {})
  };
}

function createDashboardRecentSessionRecall({
  memory,
  personalSkills,
  sessions,
  workingProfile
}: {
  memory: ReturnType<typeof readPersonalMemorySnapshot>;
  personalSkills: ReturnType<typeof createPersonalSkillCards>;
  sessions: SessionMemoryRecord[];
  workingProfile: ReturnType<typeof createWorkingProfile>;
}): SessionMemoryRecord[] {
  const query = createDashboardSessionRecallQuery({
    memory,
    personalSkills,
    workingProfile
  });
  const recalledSessions = query
    ? searchSessionMemory(sessions, query, 3)
    : [];
  const selectedSessionIds = new Set(recalledSessions.map((session) => session.turnId));
  const recentFallbackSessions = sessions
    .slice(-3)
    .reverse()
    .filter((session) => !selectedSessionIds.has(session.turnId));

  return [
    ...recalledSessions,
    ...recentFallbackSessions
  ].slice(0, 3);
}

function createDashboardSessionRecallQuery({
  memory,
  personalSkills,
  workingProfile
}: {
  memory: ReturnType<typeof readPersonalMemorySnapshot>;
  personalSkills: ReturnType<typeof createPersonalSkillCards>;
  workingProfile: ReturnType<typeof createWorkingProfile>;
}): string {
  const parts = [
    ...memory.userEntries.slice(-5),
    ...memory.agentEntries.slice(-5),
    ...personalSkills.flatMap((skill) => [
      skill.label,
      skill.description,
      skill.promptHint
    ]),
    ...(workingProfile
      ? [
        workingProfile.summary,
        ...workingProfile.habits
      ]
      : [])
  ];

  return parts
    .map((part) => sanitizeDashboardMemoryEntry(part).replace(/[-_/]+/gu, " "))
    .filter((part) => part && part !== "[redacted sensitive memory]")
    .join(" ");
}

function createDashboardPendingMemoryWriteSummary(
  write: PendingPersonalMemoryWrite,
  journal: PersonalMemoryJournalEntry[]
): Record<string, unknown> {
  const provenance = findPendingMemoryProvenance(write, journal);
  return {
    id: write.id,
    createdAt: write.createdAt,
    source: sanitizeDashboardMemoryEntry(write.source),
    action: write.action,
    target: write.target,
    content: sanitizeDashboardMemoryEntry(write.content),
    ...(provenance ? { provenance } : {}),
    ...(write.previousContent
      ? { previousContent: sanitizeDashboardMemoryEntry(write.previousContent) }
      : {})
  };
}

function findPendingMemoryProvenance(
  write: PendingPersonalMemoryWrite,
  journal: PersonalMemoryJournalEntry[]
): Record<string, unknown> | undefined {
  for (let index = journal.length - 1; index >= 0; index -= 1) {
    const entry = journal[index];
    if (
      entry.stage === "pending"
      && entry.action === write.action
      && entry.target === write.target
      && entry.content === write.content
      && (entry.previousContent ?? "") === (write.previousContent ?? "")
    ) {
      return {
        learnedAt: entry.createdAt,
        source: sanitizeDashboardMemoryEntry(entry.source),
        turnId: sanitizeDashboardMemoryEntry(entry.turnId),
        providerLabel: sanitizeDashboardMemoryEntry(entry.providerLabel),
        reason: sanitizeDashboardMemoryEntry(entry.reason)
      };
    }
  }
  return undefined;
}

function createDashboardMemoryJournalSummary(entry: PersonalMemoryJournalEntry): Record<string, unknown> {
  return {
    id: entry.id,
    createdAt: entry.createdAt,
    source: sanitizeDashboardMemoryEntry(entry.source),
    stage: entry.stage,
    turnId: sanitizeDashboardMemoryEntry(entry.turnId),
    providerLabel: sanitizeDashboardMemoryEntry(entry.providerLabel),
    reason: sanitizeDashboardMemoryEntry(entry.reason),
    action: entry.action,
    target: entry.target,
    content: sanitizeDashboardMemoryEntry(entry.content),
    ...(entry.previousContent
      ? { previousContent: sanitizeDashboardMemoryEntry(entry.previousContent) }
      : {})
  };
}

function createDashboardPersonalSkillSummary(card: ReturnType<typeof createPersonalSkillCards>[number]): Record<string, unknown> {
  return {
    id: card.id,
    kind: card.kind,
    label: sanitizeDashboardMemoryEntry(card.label),
    description: sanitizeDashboardMemoryEntry(card.description),
    promptHint: sanitizeDashboardMemoryEntry(card.promptHint),
    evidenceCount: card.evidenceCount,
    evidence: card.evidence.map(sanitizeDashboardMemoryEntry)
  };
}

function createDashboardWorkingProfileSummary(profile: NonNullable<ReturnType<typeof createWorkingProfile>>): Record<string, unknown> {
  return {
    label: profile.label,
    source: profile.source,
    portability: profile.portability,
    summary: sanitizeDashboardMemoryEntry(profile.summary),
    habits: profile.habits.map(sanitizeDashboardMemoryEntry),
    evidence: profile.evidence.map(sanitizeDashboardMemoryEntry),
    memoryEntryCount: profile.memoryEntryCount,
    sessionCount: profile.sessionCount,
    skillCount: profile.skillCount
  };
}
