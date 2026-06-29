import { CheckCircle2, EyeOff, History, Trash2 } from "lucide-react";
import { Card } from "@heroui/react";
import type {
  DashboardPendingPersonalMemoryWrite,
  DashboardPersonalMemoryActionRequest,
  DashboardPersonalMemorySummary,
  DashboardPersonalMemoryUsageBucket,
  DashboardPersonalSkillActionRequest,
  DashboardPersonalSkillCard
} from "./contracts";
import { StatusChip } from "./DashboardStatusChip";

export function PersonalMemoryPanel({
  assistantProviderLabel,
  error,
  isSaving,
  memory,
  notice,
  onForget,
  onMuteSkill
}: {
  assistantProviderLabel: string;
  error: string | null;
  isSaving: boolean;
  memory: DashboardPersonalMemorySummary | undefined;
  notice: string | null;
  onForget: (request: DashboardPersonalMemoryActionRequest) => Promise<void>;
  onMuteSkill: (request: DashboardPersonalSkillActionRequest) => Promise<void>;
}) {
  const userEntries = memory?.recentUserEntries ?? [];
  const agentEntries = memory?.recentAgentEntries ?? [];
  const pendingWrites = memory?.pendingWrites ?? [];
  const personalSkills = memory?.personalSkills ?? [];
  const memoryJournal = memory?.memoryJournal ?? [];

  return (
    <Card.Root
      aria-label="Personal memory"
      className="skfiy-dashboard-card"
      role="region"
      variant="secondary"
    >
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Personalization</Card.Description>
          <Card.Title>Personal memory</Card.Title>
        </div>
        <History size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list" aria-label="Personal memory status">
          <StatusChip tone={memory ? "success" : "warning"}>
            user entries {memory?.userEntryCount ?? 0}
          </StatusChip>
          <StatusChip tone={memory ? "success" : "warning"}>
            agent notes {memory?.agentEntryCount ?? 0}
          </StatusChip>
          <StatusChip tone="neutral">sessions {memory?.sessionCount ?? 0}</StatusChip>
          <StatusChip tone={pendingWrites.length > 0 ? "warning" : "neutral"}>
            pending writes {memory?.pendingWriteCount ?? pendingWrites.length}
          </StatusChip>
          {memory?.usage?.user ? (
            <StatusChip tone={readMemoryUsageTone(memory.usage.user)}>
              user budget {formatMemoryUsage(memory.usage.user)}
            </StatusChip>
          ) : null}
          {memory?.usage?.agent ? (
            <StatusChip tone={readMemoryUsageTone(memory.usage.agent)}>
              agent budget {formatMemoryUsage(memory.usage.agent)}
            </StatusChip>
          ) : null}
          <StatusChip tone="neutral">updated {formatGeneratedAt(memory?.latestUpdatedAt ?? "")}</StatusChip>
        </div>
        <div className="skfiy-dashboard-grid skfiy-dashboard-grid--two">
          <MemoryEntryList
            entries={userEntries}
            isSaving={isSaving}
            onForget={(entry) => onForget({ action: "forget", target: "user", content: entry })}
            title="User preferences"
          />
          <MemoryEntryList
            entries={agentEntries}
            isSaving={isSaving}
            onForget={(entry) => onForget({ action: "forget", target: "agent", content: entry })}
            title="Agent operating notes"
          />
        </div>
        <PendingMemoryWriteList
          isSaving={isSaving}
          onApprove={(write) => onForget({ action: "approve-pending", pendingId: write.id })}
          onReject={(write) => onForget({ action: "reject-pending", pendingId: write.id })}
          writes={pendingWrites}
        />
        <PersonalSkillCardList
          isSaving={isSaving}
          onMute={(skill) => onMuteSkill({ action: "mute", skillId: skill.id })}
          skills={personalSkills}
        />
        <WorkingProfilePanel profile={memory?.workingProfile} />
        <MemoryEvolutionTrail entries={memoryJournal} />
        <MemoryJournalList entries={memoryJournal} />
        <RecentSessionRecallList
          sessions={memory?.recentSessions ?? []}
          targetProviderLabel={assistantProviderLabel}
        />
        <p
          aria-live="polite"
          className="skfiy-dashboard-control-feedback"
          data-tone={error ? "danger" : notice ? "success" : "neutral"}
        >
          {error ?? notice ?? ""}
        </p>
      </Card.Content>
    </Card.Root>
  );
}

function WorkingProfilePanel({
  profile
}: {
  profile: DashboardPersonalMemorySummary["workingProfile"];
}) {
  if (!profile) {
    return null;
  }

  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-working-profile">
      <h3>Working profile</h3>
      <div className="skfiy-dashboard-inline-list" aria-label="Working profile status">
        <StatusChip tone="success">{profile.source}</StatusChip>
        <StatusChip tone="neutral">{profile.portability}</StatusChip>
        <StatusChip tone="neutral">profile memory {profile.memoryEntryCount}</StatusChip>
        <StatusChip tone="neutral">profile sessions {profile.sessionCount}</StatusChip>
        <StatusChip tone="neutral">profile skills {profile.skillCount}</StatusChip>
      </div>
      <p>{profile.summary}</p>
      {profile.habits.length > 0 ? (
        <ul aria-label="Working profile habits">
          {profile.habits.map((habit) => (
            <li key={habit}>
              <span>{habit}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {profile.evidence.length > 0 ? (
        <div
          aria-label="Working profile evidence"
          className="skfiy-dashboard-personal-skill-evidence"
          role="list"
        >
          {profile.evidence.map((evidence) => (
            <span key={evidence} role="listitem">{evidence}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MemoryEvolutionTrail({
  entries
}: {
  entries: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-memory-evolution">
      <h3>Memory evolution</h3>
      {entries.length > 0 ? (
        <ol aria-label="Memory evolution trail">
          {entries.map((entry) => (
            <li data-stage={entry.stage} key={`evolution-${entry.id}`}>
              <span>Turn {entry.turnId} · {entry.providerLabel} · {entry.stage}</span>
              <strong>{formatMemoryEvolutionAction(entry)}</strong>
              {entry.previousContent ? <em>from {entry.previousContent}</em> : null}
              <em>to {entry.content}</em>
              <small>learned after: {entry.userInput}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="skfiy-dashboard-empty">No memory evolution has been recorded yet.</p>
      )}
    </div>
  );
}

function formatMemoryEvolutionAction(
  entry: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>[number]
): string {
  const action = entry.action === "replace"
    ? "replace"
    : entry.action === "remove"
      ? "remove"
      : "add";
  return `${action} ${entry.target} memory`;
}

function MemoryJournalList({
  entries
}: {
  entries: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-memory-journal">
      <h3>Memory journal</h3>
      {entries.length > 0 ? (
        <ul aria-label="Memory journal">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span>{entry.providerLabel} · {entry.stage} · {formatMemoryJournalAction(entry)}</span>
              <small>{formatGeneratedAt(entry.createdAt)} · {entry.source}</small>
              <strong>{entry.content}</strong>
              {entry.previousContent ? <em>previous: {entry.previousContent}</em> : null}
              <small>learned from: {entry.userInput}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No learning receipts have been recorded yet.</p>
      )}
    </div>
  );
}

function formatMemoryJournalAction(
  entry: NonNullable<DashboardPersonalMemorySummary["memoryJournal"]>[number]
): string {
  const action = entry.action === "replace"
    ? "replace"
    : entry.action === "remove"
      ? "remove"
      : "add";
  return `${action} ${entry.target}`;
}

function PersonalSkillCardList({
  isSaving,
  onMute,
  skills
}: {
  isSaving: boolean;
  onMute: (skill: DashboardPersonalSkillCard) => Promise<void>;
  skills: DashboardPersonalSkillCard[];
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-personal-skill-list">
      <h3>Personal skill cards</h3>
      {skills.length > 0 ? (
        <ul aria-label="Personal skill cards">
          {skills.map((skill) => (
            <li key={skill.id}>
              <span>{skill.kind} · evidence {skill.evidenceCount}</span>
              <strong>{skill.label}</strong>
              <small>{skill.promptHint}</small>
              <div
                aria-label={`Evidence for ${skill.label}`}
                className="skfiy-dashboard-personal-skill-evidence"
                role="list"
              >
                {skill.evidence.length > 0 ? skill.evidence.map((evidence) => (
                  <span key={evidence} role="listitem">{evidence}</span>
                )) : (
                  <span role="listitem">No retained evidence text.</span>
                )}
              </div>
              <button
                aria-label={`Mute personal skill: ${skill.label}`}
                className="skfiy-dashboard-icon-button"
                disabled={isSaving}
                onClick={() => void onMute(skill)}
                title="Mute personal skill"
                type="button"
              >
                <EyeOff size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No personal skills have been distilled yet.</p>
      )}
    </div>
  );
}

function PendingMemoryWriteList({
  isSaving,
  onApprove,
  onReject,
  writes
}: {
  isSaving: boolean;
  onApprove: (write: DashboardPendingPersonalMemoryWrite) => Promise<void>;
  onReject: (write: DashboardPendingPersonalMemoryWrite) => Promise<void>;
  writes: DashboardPendingPersonalMemoryWrite[];
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-pending-memory-list">
      <h3>Pending memory writes</h3>
      {writes.length > 0 ? (
        <ul aria-label="Pending memory writes">
          {writes.map((write) => (
            <li
              aria-label={`Pending memory revision: ${formatPendingMemoryActionLabel(write)}`}
              key={write.id}
            >
              <span className="skfiy-dashboard-pending-memory-meta">
                <span>{write.source}</span>
                <strong>{formatPendingMemoryActionLabel(write)}</strong>
              </span>
              <small>{formatGeneratedAt(write.createdAt)}</small>
              {write.previousContent ? (
                <div className="skfiy-dashboard-memory-revision">
                  <span>Previous</span>
                  <em>{write.previousContent}</em>
                  <span>Proposed</span>
                  <strong>{write.content}</strong>
                </div>
              ) : (
                <strong>{write.content}</strong>
              )}
              <div className="skfiy-dashboard-pending-memory-actions">
                <button
                  aria-label={`Approve pending memory: ${write.content}`}
                  className="skfiy-dashboard-icon-button"
                  disabled={isSaving}
                  onClick={() => void onApprove(write)}
                  title="Approve pending memory"
                  type="button"
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                </button>
                <button
                  aria-label={`Reject pending memory: ${write.content}`}
                  className="skfiy-dashboard-icon-button"
                  disabled={isSaving}
                  onClick={() => void onReject(write)}
                  title="Reject pending memory"
                  type="button"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No memory writes are waiting for review.</p>
      )}
    </div>
  );
}

function formatPendingMemoryActionLabel(write: DashboardPendingPersonalMemoryWrite): string {
  const action = write.action === "replace"
    ? "replace"
    : write.action === "remove"
      ? "remove"
      : "add";
  return `${action} ${write.target} memory`;
}

function RecentSessionRecallList({
  sessions,
  targetProviderLabel
}: {
  sessions: NonNullable<DashboardPersonalMemorySummary["recentSessions"]>;
  targetProviderLabel: string;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-session-recall-list">
      <h3>Recent session recall</h3>
      {sessions.length > 0 ? (
        <ul aria-label="Recent session recall">
          {sessions.map((session) => {
            const browserLabel = session.browserTitle ?? session.browserUrl;
            return (
              <li key={`${session.createdAt}-${session.providerLabel}-${session.userInput}`}>
                <span>{browserLabel ? `${session.providerLabel} · ${browserLabel}` : session.providerLabel}</span>
                <small>{formatGeneratedAt(session.createdAt)}</small>
                <strong>{session.userInput}</strong>
                <em>volatile session recall</em>
                <small className="skfiy-dashboard-session-recall-route">
                  recalls context -&gt; {targetProviderLabel}
                </small>
                {session.recallBasis ? (
                  <small className="skfiy-dashboard-session-recall-basis">
                    Recall basis: {session.recallBasis}
                  </small>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No recalled sessions have been indexed yet.</p>
      )}
    </div>
  );
}

function readMemoryUsageTone(
  usage: DashboardPersonalMemoryUsageBucket
): "success" | "warning" | "danger" | "neutral" {
  if (usage.percent >= 90) {
    return "danger";
  }
  if (usage.percent >= 75) {
    return "warning";
  }
  return "success";
}

function formatMemoryUsage(usage: DashboardPersonalMemoryUsageBucket): string {
  return `${usage.percent}% - ${formatInteger(usage.usedChars)}/${formatInteger(usage.limitChars)} chars`;
}

function formatInteger(value: number): string {
  return value.toLocaleString("en-US");
}

function MemoryEntryList({
  entries,
  isSaving,
  onForget,
  title
}: {
  entries: string[];
  isSaving: boolean;
  onForget: (entry: string) => Promise<void>;
  title: string;
}) {
  return (
    <div className="skfiy-dashboard-key-value-list skfiy-dashboard-memory-list">
      <h3>{title}</h3>
      {entries.length > 0 ? (
        <ul aria-label={title}>
          {entries.map((entry) => (
            <li key={entry}>
              <span>{entry}</span>
              <button
                aria-label={`Forget memory: ${entry}`}
                className="skfiy-dashboard-icon-button"
                disabled={isSaving}
                onClick={() => void onForget(entry)}
                title="Forget memory"
                type="button"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skfiy-dashboard-empty">No durable memory has been recorded yet.</p>
      )}
    </div>
  );
}

function formatGeneratedAt(value: string): string {
  if (!value) {
    return "unknown";
  }

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}
