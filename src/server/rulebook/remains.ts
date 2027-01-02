// What rises out of the body of somebody who was killed by a Shadow or a Wight, hours later (src/shared/rulebook-remains.ts;
// docs/rulebook.md R273).
//
// monsters-a-z/shadow: "If a Humanoid is slain by this attack, a Shadow rises from the corpse 1d4 hours later." And a Wight's
// Life Drain: "A Humanoid slain by this attack rises 24 hours later as a Zombie under the wight’s control, unless the
// Humanoid is restored to life or its body is destroyed."
//
// The line of the blow keeps what will come and when it was struck. Once the story's clock has gone that far, and the
// story is where the body lies, it comes: a person of the world made for it with the book's own stat block, as for a
// Wraith's Specter (raises.ts), and a line that says so. Nobody who is somewhere else is told of it.

import { madeByRising } from "../../shared/enemies.ts";
import { opponentSummary } from "../../shared/rulebook-encounter.ts";
import type { BookEvent, Stood } from "../../shared/rulebook-full.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import type { Stand } from "../../shared/rulebook-map.ts";
import { risenSays, type Rises, type Rising } from "../../shared/rulebook-remains.ts";
import { hoursBetween } from "../../shared/time.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { diedAgo } from "./cast.ts";
import { tells } from "./clings.ts";
import { setPresent } from "./companion.ts";
import { dieOf } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { sceneIds, standingNow } from "./full.ts";
import { getSetting, setSheet, sheetOf } from "./light.ts";
import { blockNamed } from "./raises.ts";
import { pieceOf } from "./split.ts";

type Person = { id: number; name: string };

/** What a blow that killed somebody has rise out of their body, for its line, or nothing. */
export function willRise(world: WorldDb, storyId: number, by: Person, them: Person, does: Rises, event: BookEvent | undefined, stood: Stood | undefined): Rising | undefined {
  const since = world.currentScene(storyId)?.storyTime;
  // With no hour on the story's clock no hour is ever over.
  if (!since || !event || !stood || stood.before.state === "dead" || stood.after.state !== "dead" || (event.type === "damage" && event.gone)) return undefined;
  if ((kindOf(sheetOf(world, them.id)) ?? "Humanoid") !== "Humanoid") return undefined;
  const { hours: h } = does;
  const hours = typeof h === "number" ? h : Array.from({ length: h.count }, () => dieOf(by.id, h.sides)).reduce((a, b) => a + b, 0);
  return { personId: them.id, who: them.name, into: does.into, hours, since, by: by.id, byName: by.name, ...(does.most !== undefined ? { most: does.most } : {}) };
}

/** The dice lines of a story that say who will rise or who has, with the scene each was in. */
function told(world: WorldDb, storyId: number): { sceneId: number; line: DiceRoll }[] {
  return world.listMessages(storyId).flatMap((m) => (m.kind === "dice" && m.data && /"rises"|"risen"/.test(m.data) ? [{ sceneId: m.scene_id, line: JSON.parse(m.data) as DiceRoll }] : []));
}

/** Whose body got to its feet again in this story, and as whom. A Shadow leaves the body where it lies. */
export function walkingDead(world: WorldDb, storyId: number): Map<number, number> {
  const lines = told(world, storyId).map((t) => t.line);
  const walks = new Set(lines.flatMap((l) => (l.rises ?? []).filter((r) => r.most !== undefined).map((r) => r.personId)));
  return new Map(lines.flatMap((l) => (l.risen && walks.has(l.risen.personId) ? [[l.risen.personId, l.risen.as] as const] : [])));
}

const placeOf = (world: WorldDb, sceneId: number): string => (world.getScene(sceneId)?.place ?? "").trim().toLowerCase();

/** Brings whatever has had its hours, where the story is where the body lies. Asked whenever the story's clock may have gone on, outside a fight. */
export function settleRisen(world: WorldDb, storyId: number): void {
  const scene = world.currentScene(storyId);
  if (!scene?.storyTime || getSetting(world).mode !== "full" || fightNow(world, storyId)) return;
  const all = told(world, storyId);
  const risen = new Map(all.flatMap(({ line }) => (line.risen ? [[line.risen.personId, line.risen.as] as const] : [])));
  for (const { sceneId, line } of all) {
    for (const r of line.rises ?? []) {
      if (risen.has(r.personId) || (hoursBetween(r.since, scene.storyTime) ?? 0) < r.hours) continue;
      const here = placeOf(world, sceneId);
      if (sceneId !== scene.id && !(here !== "" && here === placeOf(world, scene.id)) && !sceneIds(world, storyId).includes(r.personId)) continue;
      // Brought back to life since, or with no body left to rise out of.
      const body = world.getPerson(r.personId);
      if (!body || standingNow(world, storyId, body.id).state !== "dead" || diedAgo(world, storyId, body.id)?.gone) continue;
      // "The wight can have no more than twelve zombies under its control at a time."
      const serve = all.flatMap(({ line: l }) => (l.rises ?? []).filter((x) => x.by === r.by && x.most !== undefined && risen.has(x.personId) && standingNow(world, storyId, risen.get(x.personId)!).state !== "dead"));
      if (r.most !== undefined && serve.length >= r.most) continue;
      const as = comes(world, storyId, r, body);
      if (as) risen.set(r.personId, as);
    }
  }
}

function comes(world: WorldDb, storyId: number, r: Rising, body: Person): number | undefined {
  const block = blockNamed(r.into);
  if (!block) return undefined;
  const { made } = block;
  const person = pieceOf(world, storyId, body, made.sizes[0]!.toLowerCase() as Stand["size"], made.name, () => ({
    summary: opponentSummary(made.name, made.sizes, made.type),
    privateNotes: madeByRising(body.name),
    sheet: block.sheet,
  }));
  setSheet(world, person.id, { ...sheetOf(world, person.id), piece: { of: body.id, by: r.by } });
  tells(world, storyId, risenSays(r, person.name), { risen: { personId: body.id, as: person.id } });
  setPresent(world, storyId, person, true);
  return person.id;
}
