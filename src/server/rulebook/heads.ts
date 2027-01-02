// A Hydra loses heads, and grows two for each (docs/rulebook.md R254).
//
// monsters-a-z/hydra: "Whenever the hydra takes 25 damage or more on a single turn, one of its heads dies. The hydra dies if all
// its heads are dead." That is asked after every line (wards.ts). "At the end of each of its turns when it has at least one
// living head, the hydra grows two heads for each of its heads that died since its last turn, unless it has taken Fire damage
// since its last turn. The hydra regains 20 Hit Points when it grows new heads." Nobody decides any of it.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { applyEvent, eventLine } from "../../shared/rulebook-full.ts";
import { headDies, headsGrow, headsKept, headsOf } from "../../shared/rulebook-heads.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { apart, noTape, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { fateOf, standingIn } from "./full.ts";
import { mending } from "./mends.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { eventsOf } from "./traits.ts";

type Person = { id: number; name: string };

/** Whether a line has a turn begin. */
const begins = (l: DiceRoll): boolean => l.fight?.type === "start" || l.fight?.type === "turn" || (l.fight?.type === "leave" && l.fight.next !== "") || l.legend !== undefined;

function write(world: WorldDb, storyId: number, who: Person, name: string, says: string, more: Partial<DiceRoll>): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  apart(() => {
    noTape();
    const use = { personId: who.id, who: who.name, action: `${ACT_ID}${name}`, name, spent: [], notes: [] };
    writeRoll(world, { storyId, sceneId: scene.id, text: `${name}. ${says}`, data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, began: true, use, ...more } });
  });
}

const counts = (who: Person, source: string, amount: number): Given => ({ what: "heads", personId: who.id, who: who.name, by: who.id, source, until: "fight", amount });
/** A head that died, as its line has it: fewer than there were, and no Hit Points with it. */
const died = (l: DiceRoll, id: number, name: string): boolean => l.use?.personId === id && l.use.action === `${ACT_ID}${name}` && l.book?.type !== "heal";

/** Takes a head off everybody who has more than one and was hurt enough since this turn began. */
export function settleHeads(world: WorldDb, storyId: number): void {
  for (const f of fightNow(world, storyId)?.fighters ?? []) {
    const sheet = sheetIn(world, storyId, f.personId);
    const heads = headsOf(sheet, lastingNow(world, storyId), f.personId);
    const trait = heads ? traitOf(sheet, "heads") : undefined;
    if (!heads || !trait) continue;
    const lines = linesNow(world, storyId);
    const turn = lines.slice(lines.findLastIndex(begins) + 1);
    const hurt = turn.flatMap(eventsOf).reduce((n, e) => n + (e.type === "damage" && e.personId === f.personId ? e.taken : 0), 0);
    if (hurt < trait.does.least || turn.some((l) => died(l, f.personId, trait.name))) continue;
    const { standing: before, max } = standingIn(world, storyId, f.personId);
    if (before.state === "dead") continue;
    const who = { id: f.personId, name: f.name };
    if (heads > 1) {
      write(world, storyId, who, trait.name, headDies(f.name, heads - 1), { gives: [counts(who, trait.name, heads - 1)] });
      continue;
    }
    const book = { type: "dead" as const, personId: f.personId, who: f.name, ...(fateOf(world, storyId, f.personId) === "spared" ? { fate: "spared" as const } : {}) };
    const stood = { before, after: applyEvent(before, book), max };
    write(world, storyId, who, trait.name, `${headDies(f.name, 0)} ${eventLine(book, stood)}`, { book, stood });
  }
}

/** As a turn of its own ends: two grow for each that died since the last one ended, unless it was burnt. */
export function growsHeads(world: WorldDb, storyId: number, personId: number): void {
  const person = world.getPerson(personId);
  const sheet = sheetIn(world, storyId, personId);
  const heads = headsOf(sheet, lastingNow(world, storyId), personId);
  const trait = heads ? traitOf(sheet, "heads") : undefined;
  if (!person || !heads || !trait) return;
  const { standing: before, max } = standingIn(world, storyId, personId);
  if (before.state === "dead") return;
  const all = linesNow(world, storyId);
  const lines = all.slice(all.findLastIndex((l) => l.fight?.type === "start"));
  // Back past the turn that ends now, to where the one before it ended: the first turn that began after it.
  const turns = lines.flatMap((l, i) => (l.legend === undefined && begins(l) ? [i] : []));
  const last = turns.filter((i) => (lines[i]!.fight as { turn?: number }).turn === personId).at(-2);
  const since = lines.slice((last === undefined ? 0 : (turns.find((i) => i > last) ?? last)) + 1);
  const lost = since.filter((l) => died(l, personId, trait.name)).length;
  if (lost === 0) return;
  if (since.flatMap(eventsOf).some((e) => e.type === "damage" && e.personId === personId && e.burnt)) return write(world, storyId, person, trait.name, headsKept(person.name, trait.does.stops), { tell: { who: "", you: "", says: `${trait.name}. ${headsKept(person.name, trait.does.stops)}` } });
  const grown = lost * trait.does.grows;
  const book = mending(world, storyId, person, trait.does.amount, max);
  const stood = { before, after: applyEvent(before, book), max };
  write(world, storyId, person, trait.name, `${headsGrow(person.name, grown, heads + grown)} ${eventLine(book, stood)}`, { book, stood, gives: [counts(person, trait.name, heads + grown)] });
}
