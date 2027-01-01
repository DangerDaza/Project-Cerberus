// The Ready action in a fight (docs/rulebook.md R215).
//
// rules-glossary/rules-definitions/ready-action: "You take the Ready action to wait for a particular circumstance before
// you act. To do so, you take this action on your turn, which lets you act by taking a Reaction before the start of your
// next turn." "First, you decide what perceivable circumstance will trigger your Reaction. Then, you choose the action
// you will take in response to that trigger". "When the trigger occurs, you can either take your Reaction right after the
// trigger finishes or ignore the trigger."
//
// What somebody readied stands on the line of their Ready action and is read back from there, like everything else that
// lasts. The app makes the blow or lets go of the spell itself the first time what it waits for happens, as it makes an
// Opportunity Attack (src/server/rulebook/ready.ts). That line says whose it was (`fires`), and it is used up.

import { turnTakers } from "./rulebook-fight.ts";
import { letGoIn, type LastingLine } from "./rulebook-lasting.ts";

/** The name its line goes by, and what the line calls itself among the things done with an action (`use.action`). */
export const READY = "Ready";
export const READY_ID = "ready";

/** What the app can see happen, for somebody to wait for. */
export type ReadyOn = "near" | "moves" | "attacks" | "casts";

/** The same for the screens and the telling, the one most often waited for first. */
export const READY_ONS: readonly { id: ReadyOn; name: string }[] = [
  { id: "near", name: "Comes within reach" },
  { id: "moves", name: "Moves" },
  { id: "attacks", name: "Attacks" },
  { id: "casts", name: "Casts a spell" },
];

export const readyOn = (raw: unknown): ReadyOn | undefined => READY_ONS.find((o) => o.id === raw)?.id;

/** What they do when it happens: one attack, or a spell that is cast already and only let go of. */
export type ReadyWith =
  | { kind: "attack"; name: string; how: "melee" | "ranged" }
  | { kind: "spell"; name: string; /** The level it was cast at; 0 for a cantrip. */ slot: number };

/** What somebody readied, as the line of their Ready action keeps it. */
export interface Readied {
  personId: number;
  who: string;
  on: ReadyOn;
  /** Whom they wait for. Left out: anybody against them. */
  of?: { personId: number; who: string };
  with: ReadyWith;
}

/** What somebody could ready now, for the fight's screen. */
export interface ReadyView {
  personId: number;
  attacks: { name: string; how: "melee" | "ranged" }[];
  /** `slots`: the levels of spell slot it could be cast with. Empty for one that takes none. `free`: a casting without a slot is left. */
  spells: { name: string; level: number; slots: number[]; free?: true }[];
  /** The spell that readying another would end, since "holding on to the spell's magic requires Concentration". */
  holding: string;
}

// ---- in words -----------------------------------------------------------------------------------

/** What the button on the fight's screen says it takes. */
export const READY_DOES = "Their action: say what to wait for and what to do then. When it happens, the app does it at once, for their Reaction";

const withRange = (w: ReadyWith): boolean => w.kind === "spell" || w.how === "ranged";

/** "Walter Brask comes within reach", "an enemy casts a spell". */
export function readyWhen(who: string, on: ReadyOn, w: ReadyWith): string {
  if (on === "near") return `${who} comes within ${withRange(w) ? "range" : "reach"}`;
  return `${who} ${on === "moves" ? "moves" : on === "attacks" ? "attacks" : "casts a spell"}`;
}

const waitsFor = (r: Pick<Readied, "on" | "of" | "with">): string => readyWhen(r.of?.who ?? "an enemy", r.on, r.with);

/** The line of a Ready action with an attack. */
export const readySays = (r: Readied): string => `${r.who} gets ready: ${r.with.name}, for when ${waitsFor(r)}.`;
/** What a spell held back waits for, in the line of its casting. */
export const readyHeld = (r: Readied): string => `held back for when ${waitsFor(r)}`;
/** Why a readied blow falls now, before its line. */
export const readyFires = (r: Readied, at: string): string => `Ready for it, as ${readyWhen(at, r.on, r.with)}.`;
/** What somebody has readied, for whoever asks. */
export const readyFor = (r: Readied): string => `${r.with.name}, for when ${waitsFor(r)}`;
/** The same on the fight's screen. */
export const readyNote = (r: Readied): string => `Ready: ${readyFor(r)}`;

/** "Concentration, which you can maintain up to the start of your next turn": a spell nothing set off is lost. */
export const readyLost = (r: Pick<Readied, "who" | "with">): string => `${r.with.name}, held back by ${r.who}, goes unused and is gone.`;

// ---- read back from a fight's lines ----------------------------------------------------------------

/** What of a dice line says who did what, and what was readied. */
export interface ReadyLine extends LastingLine {
  readied?: Readied;
  /** Whose readied deed this line is: it is used up. */
  fires?: number;
  tell?: { moved?: { personId: number; near: readonly number[]; path?: readonly unknown[] } };
}

/**
 * What each fighter has readied now. It lasts until their next turn begins, they do it, or they leave the fight; and a
 * spell only for as long as its caster holds it: "If your Concentration is broken, the spell dissipates without taking effect."
 */
export function readiedOf(lines: readonly ReadyLine[]): Map<number, Readied> {
  const takers = turnTakers();
  const on = new Map<number, Readied>();
  for (const l of lines) {
    const f = l.fight;
    for (const id of takers(f)) on.delete(id);
    if (f?.type === "start" || f?.type === "end" || f?.over) on.clear();
    if (f?.type === "leave" && f.personId !== undefined) on.delete(f.personId);
    if (l.fires !== undefined) on.delete(l.fires);
    for (const id of letGoIn(l)) if (on.get(id)?.with.kind === "spell") on.delete(id);
    if (l.readied) on.set(l.readied.personId, l.readied);
  }
  return on;
}

/** The readied spells that are lost with the newest of these lines, which is not in the story yet: a turn that begins, or a fight that ends. */
export function readyLostWith(before: readonly ReadyLine[], line: ReadyLine): Readied[] {
  const after = readiedOf([...before, line]);
  return [...readiedOf(before).values()].filter((r) => r.with.kind === "spell" && !after.has(r.personId));
}

/** What the newest line of a fight that is somebody's doing was, for whoever waits for it: who did it, and beside whom a move took them. */
export function deedNow(lines: readonly ReadyLine[]): { by: number; does: ReadyOn[]; near: readonly number[] } | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    // What somebody had ready for the same deed is done already, and the rest of them have it still to answer.
    if (l.fires !== undefined) continue;
    if (l.fight || l.readied) return null;
    if (l.attack?.personId !== undefined) return { by: l.attack.personId, does: ["attacks"], near: [] };
    if (l.cast) {
      const strikes = l.cast.results.some((r) => r.attack);
      const does: ReadyOn[] = [...(l.cast.how === "again" ? [] : (["casts"] as const)), ...(strikes ? (["attacks"] as const) : [])];
      return does.length > 0 ? { by: l.cast.personId, does, near: [] } : null;
    }
    const moved = l.tell?.moved;
    if (moved && ((moved.path?.length ?? 0) > 0 || moved.near.length > 0 || moved.path === undefined)) {
      return { by: moved.personId, does: ["moves", ...(moved.near.length > 0 ? (["near"] as const) : [])], near: moved.near };
    }
  }
  return null;
}
