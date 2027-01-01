// What of the story goes out word for word. The newest messages do. Older ones
// are told in short: a scene that has ended by its account, and the earlier
// part of a scene still going by the notes that were taken from it.
//
// Nothing here is remembered from one reply to the next. Where the cut falls is
// counted from the messages themselves and moves ten at a time, so a request
// starts with the same words as the one before it and is cheap to re-read.

import type { Fact, Scene } from "../../shared/types.ts";
import { LEAVE_BY } from "../../shared/context.ts";
import type { MessageRow } from "../db/worlddb.ts";

/** Never fewer than this, however small a request has to be. */
export const LEAST_KEPT = 6;

const isSpoken = (m: MessageRow): boolean => m.role !== "event" && m.text.trim() !== "";

/** How many of `n` messages leave, so that at least `keep` stay. 0 keeps them all. */
export function leaving(n: number, keep: number): number {
  return keep <= 0 || n <= keep ? 0 : Math.floor((n - keep) / LEAVE_BY) * LEAVE_BY;
}

export interface Cut {
  /** Ended scenes told by their account, whole or up to the cut. */
  accounts: Map<number, string>;
  /** For a scene told by its account: how many of its last messages still go word for word. */
  tails: Map<number, number>;
  /** A scene whose earlier part is told by its notes: the last message left out, and what stands in its place. */
  earlier: Map<number, { through: number; text: string }>;
  /** Messages that are neither sent nor told by notes that are sent, so memory may bring up what they held. */
  unseen: Set<number>;
  /** Messages left out word for word by this cut. */
  left: number;
}

export interface CutInput {
  /** The story before the reply, oldest first. */
  history: readonly MessageRow[];
  scenes: readonly Scene[];
  /** Scenes already told in short by the setting, and the tails they keep. */
  accounts: ReadonlyMap<number, string>;
  tails: ReadonlyMap<number, number>;
  /** The account of an ended scene, when it has one. */
  accountOf: (sceneId: number) => string;
  /** This story's notes. */
  facts: readonly Fact[];
  nameOf: (id: number) => string;
  /** How many messages leave the word-for-word part. */
  leave: number;
  /** Leave them out even where no notes stand in for them: the request has no room. */
  forced?: boolean;
}

/** As many notes as stand in for the earlier part of one scene. The rest can still be recalled. */
const NOTES_IN_PLACE = 60;

/** The messages that go word for word before anything is cut. */
export const wordForWord = (history: readonly MessageRow[], accounts: ReadonlyMap<number, string>): MessageRow[] => history.filter((m) => isSpoken(m) && !accounts.has(m.scene_id));

export function cutStory(c: CutInput): Cut {
  const out: Cut = { accounts: new Map(c.accounts), tails: new Map(c.tails), earlier: new Map(), unseen: new Set(), left: 0 };
  const spoken = wordForWord(c.history, c.accounts);
  let leave = Math.min(c.leave, Math.max(0, spoken.length - LEAST_KEPT));
  if (leave <= 0) return out;
  // Never between a line and the reply to it.
  if (spoken[leave]?.role === "narrator" && spoken[leave - 1]?.role === "player") leave += 1;
  const going = spoken.slice(0, leave);
  for (const sceneId of new Set(going.map((m) => m.scene_id))) {
    const mine = going.filter((m) => m.scene_id === sceneId);
    const account = c.scenes.find((s) => s.id === sceneId)?.status === "ended" ? c.accountOf(sceneId) : "";
    if (account) {
      out.accounts.set(sceneId, account);
      out.tails.set(sceneId, spoken.filter((m) => m.scene_id === sceneId).length - mine.length);
      for (const m of mine) out.unseen.add(m.id);
      out.left += mine.length;
      continue;
    }
    const ids = new Set(mine.map((m) => m.id));
    const through = mine.at(-1)!.id;
    const notes = c.facts.filter((f) => f.ended === null && f.source?.messageId != null && ids.has(f.source.messageId)).sort((a, b) => a.source!.messageId! - b.source!.messageId! || a.id - b.id);
    // Without notes nothing would stand in for what was said, so it stays.
    if (notes.length === 0 && !c.forced) continue;
    const told = notes.slice(-NOTES_IN_PLACE);
    for (const f of notes.slice(0, -NOTES_IN_PLACE)) out.unseen.add(f.source!.messageId!);
    const line = (f: Fact): string => {
      const knows = f.knowerIds.map(c.nameOf).filter(Boolean);
      const bits = [f.saidById === null ? "" : `${c.nameOf(f.saidById)}'s word, not something the story has shown.`, knows.length === 1 ? `Only ${knows[0]} knows this.` : ""].filter(Boolean);
      return `- ${f.text.trim()}${bits.length > 0 ? ` (${bits.join(" ")})` : ""}`;
    };
    out.earlier.set(sceneId, { through, text: told.length > 0 ? told.map(line).join("\n") : "" });
    out.left += mine.length;
  }
  return out;
}

/** About how many tokens a text is. On the high side for English, so that a limit holds. */
export const tokensIn = (letters: number): number => Math.ceil(letters / 3.7);
