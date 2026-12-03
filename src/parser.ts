export interface SRGroup {
  from: number;
  to: number;
  alternatives: string[];
  raw: string;
  isLocal: boolean;   // true for {{!...}} preset groups (per-page state)
}

const SR_REGEX = /\{\{(!?)([^}]+)\}\}/g;

export function parseSRGroups(text: string): SRGroup[] {
  const groups: SRGroup[] = [];
  let match: RegExpExecArray | null;

  SR_REGEX.lastIndex = 0;

  while ((match = SR_REGEX.exec(text)) !== null) {
    const isLocal = match[1] === "!";
    const inner = match[2];
    const alternatives = inner
      .split("|")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (alternatives.length < 1) continue;

    groups.push({
      from: match.index,
      to: match.index + match[0].length,
      alternatives,
      raw: match[0],
      isLocal,
    });
  }

  return groups;
}

// Global groups: keyed by alternatives (shared across vault)
// Local groups: keyed by filePath + position (independent per bubble)
export function groupKey(group: SRGroup, filePath?: string, position?: number): string {
  if (group.isLocal && filePath !== undefined && position !== undefined) {
    return `local::${filePath}::${position}`;
  }
  return group.alternatives.join("|");
}
