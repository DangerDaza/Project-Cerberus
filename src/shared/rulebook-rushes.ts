// The Bonus Actions of a stat block that move somebody, or that follow a blow with another: a Blink Dog's Teleport, a
// Bulette's Leap, a Troll's Charge, a gnoll's Rampage, an Ettercap's Reel, a Clay Golem's Hasten, a Weretiger's Prowl
// (docs/rulebook.md R229, R257). None asks for a saving throw, so none is among the actions of rulebook-acts.ts. They are kept on the sheet
// beside those, by their words, and share what those have: the button, what a turn pays for it, and how often.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";
import { bloodied, type BookEvent, type Stood } from "./rulebook-full.ts";

export type Does =
  /** Somewhere else in a blink, no farther than this, where they can see. */
  | { is: "teleports"; feet: number; /** Out of a tree they stand by and into another within so many feet of it, seen or not (docs/rulebook.md R279). */ trees?: number }
  /** A jump this far, for so many feet of their movement. */
  | { is: "leaps"; feet: number; costs: number }
  /** Straight at an enemy they can see, as far as their Speed or half of it takes them. */
  | { is: "charges"; half: boolean; /** It swims there: as far as its Swim Speed, and only through deep water (docs/rulebook.md R284). */ swims?: true }
  /** Under water, as far as its Swim Speed or half of it with no opening for anyone. */
  | { is: "darts"; half: boolean }
  /** Right after damage to somebody Bloodied: half their Speed to move, and one attack more, with this one. */
  | { is: "rampages"; attack: string }
  /** Somebody held by what another of their actions left is drawn toward them. */
  | { is: "reels"; within: number; feet: number; by: string }
  /** The Dash and the Disengage action, both at once. */
  | { is: "hastens" }
  /** Their whole Speed to move with no opening for anyone, and the Hide action at the end of it. */
  | { is: "prowls" }
  /** Everybody they have hold of is drawn toward them: an action, and one of those a Multiattack holds (a Roper's Reel; docs/rulebook.md R273). */
  | { is: "hauls"; feet: number }
  /** Up in the air by as much as half their Fly Speed with whoever they have hold of, whom they drop from there (a Roc's Swoop; docs/rulebook.md R286). */
  | { is: "swoops" };

/** Whether it draws in everybody they hold, which a Multiattack has in it. */
export const isHaul = (rush: Pick<Rush, "does">): boolean => rush.does.is === "hauls";

export interface Rush {
  /** Its name, without how often it can be used. */
  name: string;
  /** It takes the action, and no Bonus Action. */
  action?: true;
  limit?: ActLimit;
  does: Does;
  /** What of it is for the story to tell. */
  yours: string;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";
const DARTS = `^While underwater, the ${IT} moves up to (half )?its Swim Speed without provoking Opportunity Attacks\\.$`;

const READS: readonly { says: RegExp; reads: (m: RegExpExecArray) => { does: Does; yours?: string } }[] = [
  {
    says: new RegExp(`^The ${IT} teleports (?:itself or (a willing ${IT} within \\d+ feet of itself) )?up to (\\d+) feet to an unoccupied space (?:it|the ${IT}) can see\\.$`),
    reads: (m) => ({ does: { is: "teleports", feet: Number(m[2]) }, ...(m[1] ? { yours: `It can send ${m[1]} instead of itself.` } : {}) }),
  },
  // monsters-a-z/dryad. Five feet to the first tree, and five from the second.
  {
    says: new RegExp(`^If within 5 feet of a Large or bigger tree, the ${IT} teleports to an unoccupied space within 5 feet of a second Large or bigger tree that is within (\\d+) feet of the previous tree\\.$`),
    reads: (m) => ({ does: { is: "teleports", feet: Number(m[1]) + 10, trees: Number(m[1]) } }),
  },
  { says: new RegExp(`^The ${IT} jumps up to (\\d+) feet by spending (\\d+) feet of movement\\.$`), reads: (m) => ({ does: { is: "leaps", feet: Number(m[1]), costs: Number(m[2]) } }) },
  // "or Burrow Speed": through the earth there is no map.
  { says: new RegExp(`^The ${IT} moves up to (half )?its Speed(?: or Burrow Speed)? straight toward an enemy it can (?:see|sense)\\.$`), reads: (m) => ({ does: { is: "charges", half: m[1] !== undefined } }) },
  // monsters-a-z/sahuagin-warrior
  { says: new RegExp(`^The ${IT} swims up to its Swim Speed straight toward an enemy it can see\\.$`), reads: () => ({ does: { is: "charges", half: false, swims: true } }) },
  // animals/giant-seahorse
  { says: new RegExp(DARTS), reads: (m) => ({ does: { is: "darts", half: m[1] !== undefined } }) },
  {
    says: new RegExp(`^Immediately after dealing damage to a creature that (?:is|was) already Bloodied, the ${IT} (?:moves|can move) up to half its Speed, and it makes one (${IT}) attack\\.$`),
    reads: (m) => ({ does: { is: "rampages", attack: m[1]! } }),
  },
  {
    says: new RegExp(`^The ${IT} pulls one creature within (\\d+) feet of itself that is Restrained by its (${IT}) up to (\\d+) feet straight toward itself\\.$`),
    reads: (m) => ({ does: { is: "reels", within: Number(m[1]), by: m[2]!, feet: Number(m[3]) } }),
  },
  // monsters-a-z/roc
  { says: new RegExp(`^If the ${IT} has a creature Grappled, the ${IT} flies up to half its Fly Speed without provoking Opportunity Attacks and drops that creature\\.$`), reads: () => ({ does: { is: "swoops" } }) },
  { says: new RegExp(`^The ${IT} takes the Dash and Disengage actions\\.$`), reads: () => ({ does: { is: "hastens" } }) },
  {
    says: new RegExp(`^The ${IT} moves up to its Speed without provoking Opportunity Attacks\\. At the end of this movement, the ${IT} can take the Hide action\\.$`),
    reads: () => ({ does: { is: "prowls" } }),
  },
];

const HAULS = new RegExp(`^The ${IT} pulls each creature Grappled by it up to (\\d+) feet straight toward it\\.$`);

/** Reads one of them, or nothing when the app does not play it. */
export function readRush(act: ActWords): Rush | undefined {
  const text = words(act.text);
  if (!act.bonus) {
    if (act.trait || act.legend || act.reaction) return undefined;
    const m = HAULS.exec(text);
    if (m) return { ...limitOf(act.name), action: true, does: { is: "hauls", feet: Number(m[1]) }, yours: "", text };
    // animals/seahorse: the small one's takes its action.
    const darts = new RegExp(DARTS).exec(text);
    return darts ? { ...limitOf(act.name), action: true, does: { is: "darts", half: darts[1] !== undefined }, yours: "", text } : undefined;
  }
  for (const { says, reads } of READS) {
    const m = says.exec(text);
    if (!m) continue;
    const { does, yours = "" } = reads(m);
    return { ...limitOf(act.name), does, yours, text };
  }
  return undefined;
}

const known = new Map<string, Rush | undefined>();
/** Those of a sheet that the app plays. Read once for each, since a fight asks often. */
export function rushesOf(sheet: { acts?: readonly ActWords[] }): Rush[] {
  return (sheet.acts ?? []).flatMap((a) => {
    const key = `${a.bonus ? "bonus/" : ""}${a.name}/${a.text}`;
    if (!known.has(key)) known.set(key, readRush(a));
    return known.get(key) ?? [];
  });
}

/** What of a line says whose doing it was, and what it did to whose Hit Points. */
export interface RushLine {
  spends?: { personId: number };
  attack?: { personId?: number };
  cast?: { personId: number; results?: readonly { book?: BookEvent; stood?: Stood }[] };
  use?: { personId: number; results?: readonly { book?: BookEvent; stood?: Stood }[] };
  tell?: { moved?: { personId: number } };
  fight?: { type: string };
  book?: BookEvent;
  stood?: Stood;
}

/**
 * Whom somebody has just damaged who was Bloodied before, or nothing. "Immediately after": it is open while the last
 * thing they did is that blow, and gone once they walk, strike again or do anything else.
 */
export function bloodOn(lines: readonly RushLine[], personId: number): number | undefined {
  for (let n = lines.length - 1; n >= 0; n--) {
    const l = lines[n]!;
    if (l.fight) return undefined;
    const doer = l.attack?.personId ?? l.cast?.personId ?? l.use?.personId ?? l.tell?.moved?.personId ?? l.spends?.personId;
    if (doer !== personId) continue;
    const hurt = [l, ...(l.cast?.results ?? []), ...(l.use?.results ?? [])].find(
      ({ book, stood }) => book?.type === "damage" && book.personId !== personId && (book.taken ?? 0) > 0 && stood !== undefined && stood.before.hp > 0 && bloodied(stood.before, stood.max),
    );
    return hurt?.book?.personId;
  }
  return undefined;
}
