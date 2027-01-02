// Multiattack, as a stat block prints it: "The bandit makes two attacks, using Scimitar and Pistol in any combination."
// The sentence is kept on the sheet, and read here into what one Multiattack action may hold (docs/rulebook.md R58).
//
// Beside attack rolls it holds what the stat block "uses": a breath, a gaze, a roar (src/shared/rulebook-acts.ts, docs/rulebook.md
// R225). A spell it casts there, and a use the app does not play, is left out.

import type { Attack } from "./rulebook-attack.ts";

/**
 * One way to make it: each slot is one attack or one use, by the names it may be made with. `swap`: how many times one of
 * `for` may be made instead. `per`: how many attacks each of those takes the place of, where it is more than one.
 */
export interface Combination {
  slots: string[][];
  swap: number;
  for: string[];
  per?: number;
}

export const MULTIATTACK_MOST = 600;

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const plain = (name: string): string => name.replace(/\s*\(.*$/, "").trim().toLowerCase();

/** The attacks of a sheet that a piece of the sentence names, by the names on the sheet. */
function named(piece: string, attacks: readonly Pick<Attack, "name">[]): string[] {
  const text = ` ${piece.toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ")} `;
  return attacks.filter((a) => text.includes(` ${plain(a.name)} `)).map((a) => a.name);
}

/** What the sentence allows, or nothing when it names no attack of theirs. `uses`: what else of their stat block the app plays. */
export function readMultiattack(says: string | undefined, attacks: readonly Pick<Attack, "name">[], uses: readonly { name: string }[] = []): Combination[] {
  if (!says) return [];
  const [makes = "", ...rest] = says.split(/(?<=\.)\s+/);
  let swap = 0;
  let instead: string[] = [];
  let per = 1;
  for (const line of rest) {
    const m = /can replace (one|two|three|any|the \w+) attacks? with (.+)/i.exec(line);
    const used = m ? named(m[2]!, uses) : [];
    const names = m ? [...named(m[2]!, attacks), ...used] : [];
    if (!m || names.length === 0) continue;
    swap = NUMBERS[m[1]!.toLowerCase()] ?? (m[1]!.toLowerCase() === "any" ? 6 : 1);
    // "It can replace two attacks with a use of Sleep Breath": one use, in place of both.
    if (used.length > 0 && swap > 1 && /^a use of/i.test(m[2]!) && !/^any$/i.test(m[1]!)) [swap, per] = [1, swap];
    instead = names;
  }
  return makes
    // "The planetar makes three Radiant Sword attacks or uses Holy Burst twice."
    .split(/,? or it makes |,? or (?=uses )/i)
    // "or it makes three Slam attacks if it used Hasten this turn": the app does not know whether it did.
    .filter((way) => !/ if it /i.test(way))
    .map((way): Combination => {
      const slots: string[][] = [];
      // monsters/hydra: "The hydra has five heads".
      // How many it has by now stands behind it on the sheet a story plays by (rulebook-heads.ts).
      const heads = /as many (.+?) attacks? as it has heads(?: \((\d+)\))?/i.exec(way);
      const many = heads ? [["", heads[2] ?? "five", heads[1]!]] : [...way.matchAll(/\b(one|two|three|four|five|six) (.*?)\battacks?\b(, using ([^.]+?) in any combination)?/gi)].map((m) => ["", m[1]!, m[4] ?? m[2]!]);
      for (const [, count, piece] of many) {
        const names = named(piece!, attacks);
        if (names.length > 0) for (let i = 0; i < (NUMBERS[count!.toLowerCase()] ?? Number(count)); i++) slots.push(names);
      }
      // "The chuul makes two Pincer attacks and uses Paralyzing Tentacles."
      for (const m of way.matchAll(/\b(?:uses|can use) (.+?)( twice)?(?=,? and makes |\.|$)/gi)) {
        const names = named(m[1]!, uses);
        if (names.length > 0) for (let i = 0; i < (m[2] ? 2 : 1); i++) slots.push(names);
      }
      return { slots, swap: Math.min(swap, slots.length), for: instead, ...(per > 1 ? { per } : {}) };
    })
    .filter((c) => c.slots.length > 0);
}

/** Whether one Multiattack can hold these attacks, in any order. */
export function holds(ways: readonly Combination[], made: readonly string[]): boolean {
  const fits = (slots: string[][], swap: number, c: Combination, left: readonly string[]): boolean => {
    const [first, ...others] = left;
    if (first === undefined) return true;
    if (slots.length === 0) return false;
    if (swap > 0 && c.for.includes(first) && slots.length >= (c.per ?? 1) && fits(slots.slice(c.per ?? 1), swap - 1, c, others)) return true;
    return slots.some((s, i) => s.includes(first) && fits(slots.filter((_, at) => at !== i), swap, c, others));
  };
  return made.length > 0 && ways.some((c) => fits(c.slots, c.swap, c, made));
}

/** How many attacks a Multiattack holds that begins with this one. */
export const mostWith = (ways: readonly Combination[], name: string): number => Math.max(...ways.filter((c) => holds([c], [name])).map((c) => c.slots.length));

/** The attacks of the way that is worth most, for whoever the app plays. */
export function bestOf(ways: readonly Combination[], worth: (name: string) => number): string[] {
  const top = (names: readonly string[]): string => names.reduce((best, n) => (worth(n) > worth(best) ? n : best));
  const total = (names: readonly string[]): number => names.reduce((sum, n) => sum + worth(n), 0);
  let best: string[] = [];
  for (const c of ways) {
    const made = c.slots.map(top);
    if (c.for.length > 0) {
      const other = top(c.for);
      // The weakest make way first.
      const order = made.map((_, i) => i).sort((a, b) => worth(made[a]!) - worth(made[b]!));
      for (const i of order.slice(0, c.swap)) if (worth(other) > worth(made[i]!)) made[i] = other;
    }
    if (total(made) > total(best)) best = made;
  }
  return best;
}
