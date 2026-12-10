export interface SRGroup {
  from: number;
  to: number;
  alternatives: string[];
  raw: string;
  isLocal: boolean;   // true for {{!...}} preset groups (per-page state)
  ordinal: number;    // nth identical {{!...}} group in the text, counted from 0
}

const SR_REGEX = /\{\{(!?)([^}]+)\}\}/g;

export function parseSRGroups(text: string): SRGroup[] {
  const groups: SRGroup[] = [];
  let match: RegExpExecArray | null;

  const seen = new Map<string, number>();
  SR_REGEX.lastIndex = 0;

  while ((match = SR_REGEX.exec(text)) !== null) {
    const isLocal = match[1] === "!";
    const inner = match[2];
    const alternatives = inner
      .split("|")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (alternatives.length < 1) continue;

    const words = alternatives.join("|");
    const ordinal = isLocal ? seen.get(words) ?? 0 : 0;
    if (isLocal) seen.set(words, ordinal + 1);

    groups.push({
      from: match.index,
      to: match.index + match[0].length,
      alternatives,
      raw: match[0],
      isLocal,
      ordinal,
    });
  }

  return groups;
}

// Global groups: keyed by alternatives (shared across vault)
// Local groups: keyed by file + words + which copy, so typing above never resets them
export function groupKey(group: SRGroup, filePath?: string): string {
  const words = group.alternatives.join("|");
  if (group.isLocal && filePath !== undefined) {
    return `local::${filePath}::${words}::${group.ordinal}`;
  }
  return words;
}

// The chosen word's position, always within range. Falls back to the
// position-based key that 1.0.1 used for local groups.
export function wordIndex(
  state: Record<string, number>, group: SRGroup, key: string, filePath?: string, position?: number
): number {
  const legacy = group.isLocal ? state[`local::${filePath}::${position}`] : undefined;
  return (state[key] ?? legacy ?? 0) % group.alternatives.length;
}
