// The narrator writes plain paragraphs. A paragraph that starts with a name in
// square brackets is that person speaking; everything else is narration.
//
//   Rain ticks against the window.
//
//   [Nine Coins] "You slept through the night."
//
// The format is deliberately simple so any model can write it and it can be
// shown while it is still being written.

export type Block =
  | { type: "narration"; text: string }
  | { type: "speech"; speaker: string; text: string };

/** The pattern of *emphasis* and **strong emphasis**, as the narrator writes them. */
export const EMPHASIS = String.raw`\*\*[^*\n]+\*\*|\*[^*\n]+\*`;

const TAG = /^\[([^\]\n]{1,60})\]\s*/;
const MAX_TAG = 62;

function fallbackSpeaker(paragraph: string, knownNames: readonly string[]): { speaker: string; rest: string } | null {
  // Some models write `Name: "..."` or `**Name:** "..."` whatever they are told.
  // Accept that only for names we already know, so ordinary prose with a colon
  // is never mistaken for speech.
  const m = /^\*{0,2}([^:*\n]{1,60}?)\*{0,2}:\*{0,2}\s+(?=["“'‘])/.exec(paragraph);
  if (!m?.[1]) return null;
  const name = m[1].trim();
  const known = knownNames.find((k) => k.toLowerCase() === name.toLowerCase());
  if (!known) return null;
  return { speaker: known, rest: paragraph.slice(m[0].length) };
}

/**
 * Split narrator text into narration and speech.
 * With `streaming` set, an unfinished speaker tag at the very end is held back
 * so a half-written "[Nine Co" never flashes on screen as narration.
 */
export function parseBlocks(
  text: string,
  opts: { knownNames?: readonly string[]; streaming?: boolean } = {},
): Block[] {
  const known = opts.knownNames ?? [];
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const blocks: Block[] = [];
  paragraphs.forEach((p, i) => {
    const isLast = i === paragraphs.length - 1;
    if (opts.streaming && isLast && p.startsWith("[") && !p.includes("]") && p.length < MAX_TAG) {
      return;
    }
    const tag = TAG.exec(p);
    if (tag?.[1]) {
      const speaker = canonicalName(tag[1].trim(), known);
      blocks.push({ type: "speech", speaker, text: p.slice(tag[0].length).trim() });
      return;
    }
    const fb = fallbackSpeaker(p, known);
    if (fb) {
      blocks.push({ type: "speech", speaker: fb.speaker, text: fb.rest.trim() });
      return;
    }
    blocks.push({ type: "narration", text: p });
  });
  return blocks;
}

/** A run of blocks that stand together on the page: narration, or one person speaking. */
export interface Row {
  /** Who is speaking, or null for narration. */
  speaker: string | null;
  /** Where its blocks are in the list the rows were made from. */
  blocks: number[];
}

/**
 * Puts blocks into rows the way a screen shows them. Each run of narration is
 * one row, and so is each run of one person's speech, so that a speaker's
 * face and name stand once beside all they say before someone else does.
 */
export function rowsOf(blocks: readonly Block[]): Row[] {
  const rows: Row[] = [];
  blocks.forEach((b, i) => {
    const speaker = b.type === "speech" ? b.speaker : null;
    const last = rows[rows.length - 1];
    const carriesOn = last !== undefined && (last.speaker === null ? speaker === null : speaker !== null && last.speaker.toLowerCase() === speaker.toLowerCase());
    if (carriesOn) last.blocks.push(i);
    else rows.push({ speaker, blocks: [i] });
  });
  return rows;
}

function canonicalName(name: string, known: readonly string[]): string {
  return known.find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
}

/** Everyone who speaks in a piece of narrator text, in order of first appearance. */
export function speakersIn(text: string, knownNames: readonly string[] = []): string[] {
  const seen: string[] = [];
  for (const b of parseBlocks(text, { knownNames })) {
    if (b.type === "speech" && !seen.some((s) => s.toLowerCase() === b.speaker.toLowerCase())) {
      seen.push(b.speaker);
    }
  }
  return seen;
}
