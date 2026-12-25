// The line being written, on this device and on the server.
//
// This device keeps what is on the line (so it outlives a refresh), and the
// server keeps a copy (so another device opening the story finds it). These
// are the rules for which of the two is believed when they differ. Pure: no
// browser, no server.
//
// The server's copy carries a number that goes up with every change. This
// device remembers the number of the copy it is in step with (`seen`), and
// whether what is on the line has gone up yet (`unsent`). From those:
//
//   - Words typed on this device during this visit are never replaced by
//     anything that arrives. You are looking at them.
//   - A line this device was in step with, and has not touched, follows the
//     server: another device wrote on, or sent it, and this one shows that.
//   - Words the server never had (typed while there was no connection, or
//     kept from before lines followed you) are kept when the server holds
//     nothing, and go up. When the server holds words of its own, written
//     since, those are the newer ones and they win.

import type { KeptDraft } from "../../shared/types.ts";

/** What is on the line. */
export interface Line {
  text: string;
  note: string;
}

/** What this device holds of a story's line. */
export interface Held extends Line {
  /** The number of the server's copy this device is in step with. 0: never yet. */
  seen: number;
  /** What is on the line has not gone up to the server yet. */
  unsent: boolean;
  /** Typed on this device since the story was opened. Not kept across a refresh. */
  here: boolean;
}

export const NOTHING_HELD: Held = { text: "", note: "", seen: 0, unsent: false, here: false };

const has = (line: Line): boolean => line.text !== "" || line.note !== "";
const same = (a: Line, b: Line): boolean => a.text === b.text && a.note === b.note;

/** What was kept on this device, read back. Anything unreadable is an empty line. */
export function heldFrom(saved: unknown): Held {
  if (typeof saved !== "object" || saved === null) return NOTHING_HELD;
  const v = saved as Record<string, unknown>;
  const seen = typeof v.seen === "number" && Number.isSafeInteger(v.seen) && v.seen > 0 ? v.seen : 0;
  return {
    text: typeof v.text === "string" ? v.text : "",
    note: typeof v.note === "string" ? v.note : "",
    seen,
    unsent: v.unsent === true,
    here: false,
  };
}

/**
 * What to keep on this device, or null when there is nothing worth keeping:
 * an empty line that has gone up is the same as no line at all.
 */
export function toKeep(held: Held): { text: string; note: string; seen: number; unsent: boolean } | null {
  if (!has(held) && !held.unsent) return null;
  return { text: held.text, note: held.note, seen: held.seen, unsent: held.unsent };
}

/** The line was changed on this device. The very same line again changes nothing. */
export function typed(held: Held, next: Line): Held {
  if (same(held, next)) return held;
  return { text: next.text, note: next.note, seen: held.seen, unsent: true, here: true };
}

/** The story was fetched, and with it the server's copy of the line. */
export function arrived(held: Held, kept: KeptDraft): Held {
  if (kept.rev <= held.seen) {
    // Words kept here from before lines followed you, and a server that has never held any: they go up.
    if (held.seen === 0 && has(held) && !held.unsent) return { ...held, unsent: true };
    // Nothing newer than what this device is already in step with.
    return held;
  }
  // You are writing here, now.
  if (held.unsent && held.here) return held;
  // Words the server never had, and nothing of its own to set against them: they go up.
  const never = held.unsent || held.seen === 0;
  if (never && has(held) && !has(kept)) return held.unsent ? held : { ...held, unsent: true };
  if (same(held, kept)) return { ...held, seen: kept.rev, unsent: false };
  return { text: kept.text, note: kept.note, seen: kept.rev, unsent: false, here: false };
}

/** The server answered a save of `sent`. Whatever was typed while it was on its way still has to go up. */
export function saved(held: Held, sent: Line, kept: KeptDraft): Held {
  return { ...held, seen: Math.max(held.seen, kept.rev), unsent: !same(held, sent) };
}

/** How long the line rests before it goes up. An emptied line goes at once: it was sent, or wiped by hand. */
export const REST_MS = 700;
export const restFor = (line: Line): number => (has(line) ? REST_MS : 0);
