import { parseJson, type WorldDb } from "../db/worlddb.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { quickOften, type QuickCast, type SheetSpell } from "../../shared/rulebook-spells.ts";
import { sheetOf } from "./light.ts";

// What a stat block casts as a Bonus Action (docs/rulebook.md R228), a Reaction (R231), an action of its own (R248) or a Legendary Action (R252): how much of it is left, read back from the story.
// "Divine Aid (2/Day)" is twice for all its spells together. One that waits for a d6 is counted in a fight alone, as
// for a breath (acts.ts): outside one nobody's turns are counted.

/** How often each has been used since it last came back, by its name. */
export function quickUsed(world: WorldDb, storyId: number, personId: number, quick: readonly QuickCast[] = sheetOf(world, personId).casting?.quick ?? []): Map<string, number> {
  const used = new Map<string, number>();
  if (!quick.some((q) => q.day || q.from || q.rest)) return used;
  const back = (when: (q: QuickCast) => boolean): void => quick.forEach((q) => when(q) && used.delete(q.name));
  let fighting = false;
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") back((q) => q.from !== undefined);
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (!d) continue;
    if (d.fight?.type === "start" || d.fight?.type === "end" || (d.fight?.type === "leave" && d.fight.over)) {
      fighting = d.fight.type === "start";
      back((q) => q.from !== undefined);
    }
    if (d.rest?.people.includes(personId)) back((q) => !q.day || d.rest!.kind === "long");
    if (d.recharged?.personId === personId) back((q) => q.from !== undefined && d.recharged!.acts.includes(q.name));
    if (d.cast?.personId !== personId || !d.cast.quick) continue;
    const q = quick.find((x) => x.name === d.cast!.quick);
    if (q && (!q.from || fighting)) used.set(q.name, (used.get(q.name) ?? 0) + 1);
  }
  return used;
}

/** How many times one can still be used, or null where nothing is counted. */
export const quickLeft = (q: QuickCast, used: ReadonlyMap<string, number>): number | null => (q.day || q.from || q.rest ? Math.max(0, (q.day ?? 1) - (used.get(q.name) ?? 0)) : null);

/** Why one cannot be used again yet, or nothing. */
export function quickWhy(q: QuickCast, used: ReadonlyMap<string, number>): string {
  if (quickLeft(q, used) !== 0) return "";
  if (q.from) return `${q.name} is used up. As each of their turns begins a d6 is rolled, and a ${q.from === 6 ? "6" : `${q.from} or higher`} brings it back.`;
  return `${q.name} is used up until they finish a ${q.rest ? "Short or Long" : "Long"} Rest.`;
}

/** The Bonus Action or Reaction that casts a spell on a sheet, for one that has one. */
export const quickFor = (world: WorldDb, personId: number, spell: Pick<SheetSpell, "quick"> | undefined): QuickCast | undefined =>
  spell?.quick ? sheetOf(world, personId).casting?.quick?.find((q) => q.name === spell.quick) : undefined;

/** What a spell takes to be cast so: a Bonus Action or an action whatever the spell itself takes, or the Reaction that the spell is. */
export const quickTime = (q: QuickCast, castingTime: string): string => (q.reaction ? castingTime : q.action || q.legend ? "Action" : "Bonus Action");

/** What a spell list says of one: "Divine Aid, a Bonus Action: 2 left of twice a day." */
export const quickView = (q: QuickCast, used: ReadonlyMap<string, number>): { name: string; left: number | null; often: string; reaction?: true; action?: true; legend?: true; on?: "self" | "other" } => ({ name: q.name, ...(q.reaction ? { reaction: true as const } : q.action ? { action: true as const } : q.legend ? { legend: true as const } : {}), left: quickLeft(q, used), often: quickOften(q), ...(q.on ? { on: q.on } : {}) });
