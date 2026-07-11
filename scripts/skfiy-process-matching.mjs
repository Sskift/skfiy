export const SKFIY_APP_PROCESS_PATTERN = "/skfiy\\.app/Contents/(MacOS|Frameworks)/";
export const SKFIY_GHOSTTY_SESSION_PROCESS_PATTERN =
  "/Ghostty\\.app/Contents/MacOS/ghostty";

const SKFIY_APP_PROCESS_REGEX = new RegExp(SKFIY_APP_PROCESS_PATTERN);
const GHOSTTY_EXECUTABLE_PROCESS_REGEX =
  /^\d+\s+\/(?:\S+\/)*Ghostty\.app\/Contents\/MacOS\/ghostty(?:\s|$)/;
const SKFIY_GHOSTTY_SESSION_TITLE_REGEX = /(?:^|\s)--title=skfiy-shell(?:\s|$)/;

export function isSkfiyAppProcessLine(line) {
  return SKFIY_APP_PROCESS_REGEX.test(String(line));
}

export function filterSkfiyAppProcessLines(lines) {
  return lines.filter((line) => isSkfiyAppProcessLine(line));
}

export function isSkfiyGhosttySessionProcessLine(line) {
  const value = String(line);
  return GHOSTTY_EXECUTABLE_PROCESS_REGEX.test(value)
    && SKFIY_GHOSTTY_SESSION_TITLE_REGEX.test(value);
}

export function filterSkfiyGhosttySessionProcessLines(lines) {
  return lines.filter((line) => isSkfiyGhosttySessionProcessLine(line));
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
  const match = /^(\d+)\s+(.+)$/.exec(String(line).trim());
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
