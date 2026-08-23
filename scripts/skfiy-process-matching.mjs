export const SKFIY_APP_PROCESS_PATTERN = "/skfiy\\.app/Contents/(MacOS|Frameworks)/";
export const SKFIY_GHOSTTY_SESSION_PROCESS_PATTERN =
  "/Ghostty\\.app/Contents/MacOS/ghostty";

const SKFIY_APP_PROCESS_REGEX = new RegExp(SKFIY_APP_PROCESS_PATTERN);
const SKFIY_APP_MAIN_PROCESS_REGEX =
  /\/skfiy\.app\/Contents\/MacOS\/skfiy(?:\s|$)/;
const GHOSTTY_EXECUTABLE_PROCESS_REGEX =
  /^\d+\s+\/(?:\S+\/)*Ghostty\.app\/Contents\/MacOS\/ghostty(?:\s|$)/;
const SKFIY_GHOSTTY_SESSION_TITLE_REGEX = /(?:^|\s)--title=skfiy-shell(?:\s|$)/;
const STARTED_PROCESS_LINE_REGEX =
  /^(\d+)\s+(\S+\s+\S+\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.+)$/u;

export function isSkfiyAppProcessLine(line) {
  return SKFIY_APP_PROCESS_REGEX.test(String(line));
}

export function filterSkfiyAppProcessLines(lines) {
  return lines.filter((line) => isSkfiyAppProcessLine(line));
}

export function filterSkfiyLaunchRootProcessLines(lines, remoteDebuggingPort) {
  const launchArgument = `--remote-debugging-port=${remoteDebuggingPort}`;

  return lines.filter((line) => {
    const record = parseProcessRecord(line);
    return record
      && SKFIY_APP_MAIN_PROCESS_REGEX.test(record.command)
      && hasCommandArgument(record.command, launchArgument);
  });
}

export function findProcessTreeLines(rootProcessLines, currentProcessLines) {
  const ownedProcessIds = new Set(parseProcessIds(rootProcessLines));
  const records = currentProcessLines.flatMap((line) => {
    const record = parseProcessRecord(line);
    return record ? [{ line, record }] : [];
  });
  let changed = true;

  while (changed) {
    changed = false;
    for (const { record } of records) {
      if (
        record.parentPid !== undefined
        && ownedProcessIds.has(record.parentPid)
        && !ownedProcessIds.has(record.pid)
      ) {
        ownedProcessIds.add(record.pid);
        changed = true;
      }
    }
  }

  return records
    .filter(({ record }) => ownedProcessIds.has(record.pid))
    .map(({ line }) => line);
}

export function isSkfiyGhosttySessionProcessLine(line) {
  const value = String(line);
  return GHOSTTY_EXECUTABLE_PROCESS_REGEX.test(value)
    && SKFIY_GHOSTTY_SESSION_TITLE_REGEX.test(value);
}

export function filterSkfiyGhosttySessionProcessLines(lines) {
  return lines.filter((line) => isSkfiyGhosttySessionProcessLine(line));
}

export function createStartedProcessIdentityLines(lines) {
  return lines.flatMap((line) => {
    const match = STARTED_PROCESS_LINE_REGEX.exec(String(line).trim());
    if (!match) {
      return [];
    }
    const [, pid, startedAt, command] = match;
    const startFingerprint = startedAt.replace(/\s+/gu, "_");
    return [`${pid} ${command} __skfiy-process-start=${startFingerprint}`];
  });
}

export function parseProcessIds(lines) {
  return lines.flatMap((line) => {
    const record = parseProcessRecord(line);
    return record ? [record.pid] : [];
  });
}

export function findNewProcessLines(baselineLines, currentLines) {
  const baselineProcessIds = new Set(parseProcessIds(baselineLines));

  return currentLines.filter((line) => {
    const record = parseProcessRecord(line);
    return record && !baselineProcessIds.has(record.pid);
  });
}

export function filterTrackedProcessLines(trackedLines, currentLines) {
  const trackedIdentities = new Set(
    trackedLines.flatMap((line) => {
      const record = parseProcessRecord(line);
      return record ? [processIdentity(record)] : [];
    })
  );

  return currentLines.filter((line) => {
    const record = parseProcessRecord(line);
    return record && trackedIdentities.has(processIdentity(record));
  });
}

function parseProcessRecord(line) {
  const value = String(line).trim();
  const parentedMatch = /^(\d+)\s+(\d+)\s+(.+)$/.exec(value);
  if (parentedMatch) {
    return {
      pid: Number(parentedMatch[1]),
      parentPid: Number(parentedMatch[2]),
      command: parentedMatch[3]
    };
  }

  const match = /^(\d+)\s+(.+)$/.exec(value);
  if (!match) {
    return undefined;
  }

  return {
    pid: Number(match[1]),
    command: match[2]
  };
}

function processIdentity(record) {
  return `${record.pid}\0${record.command}`;
}

function hasCommandArgument(command, expectedArgument) {
  return command.split(/\s+/).includes(expectedArgument);
}
