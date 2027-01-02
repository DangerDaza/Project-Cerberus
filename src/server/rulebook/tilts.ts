// The Traits of a stat block that tilt a roll (src/shared/rulebook-traits.ts; docs/rulebook.md R240): a Boar that fights
// harder once it is hurt, a Hobgoblin Captain who steadies whoever stands by, a Steam Mephit that is hard to make out, a
// Flesh Golem that shrinks from fire. Asked wherever an attack roll or a saving throw is, so a sheet without Traits
// answers at once.

import { boardOf, standOf } from "../../shared/rulebook-board.ts";
import { fightIn } from "../../shared/rulebook-legends.ts";
import { bloodied } from "../../shared/rulebook-full.ts";
import { incapacitated } from "../../shared/rulebook-play.ts";
import { blursWhy, fierceWhy, leadsWhy, shunsWhy, traitOf, traitsOf, trainedIn, trainedWhy, wiltsWhy } from "../../shared/rulebook-traits.ts";
import { standsAround } from "../../shared/rulebook-zone.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { sceneIds, standingIn } from "./full.ts";
import { allConditions } from "./light.ts";
import { inSun, lightWhere } from "./lit.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { eventsOf } from "./traits.ts";

interface Tilt {
  better: string[];
  worse: string[];
}

/** Whether somebody is on their feet and not Incapacitated. */
export const canAct = (world: WorldDb, storyId: number, personId: number): boolean =>
  standingIn(world, storyId, personId).standing.state === "up" && !incapacitated(allConditions(world, storyId, personId).map((c) => c.name));

const worn = (world: WorldDb, storyId: number, personId: number): boolean => {
  const { standing, max } = standingIn(world, storyId, personId);
  return bloodied(standing, max);
};

/** Why somebody has Advantage from whoever leads them: themselves, or an ally no farther off than it says. "Advantage" is had once, so the first is enough. */
function led(world: WorldDb, storyId: number, personId: number): string[] {
  const lines = linesNow(world, storyId);
  const fighters = fightIn(lines)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  const board = boardOf(lines);
  const here = sceneIds(world, storyId);
  for (const f of side === undefined ? [{ personId, name: world.getPerson(personId)?.name ?? "" }] : fighters.filter((x) => x.side === side && here.includes(x.personId))) {
    const trait = traitOf(sheetIn(world, storyId, f.personId), "leads");
    if (!trait || !canAct(world, storyId, f.personId)) continue;
    const [from, at] = board ? [standOf(board, f.personId), standOf(board, personId)] : [];
    // On no map nobody can know who stands within its feet, and it is for the one who has it alone.
    if (f.personId === personId || (board && from && at && standsAround(board, lastingNow(world, storyId), from, at, trait.does.feet))) return [leadsWhy(trait.name, f.name)];
  }
  return [];
}

/** Whether the damage they shrink from got to them, and the turn of theirs after it is not over yet. */
export function shrinks(world: WorldDb, storyId: number, personId: number): boolean {
  let burnt = false;
  let began = false;
  for (const l of linesNow(world, storyId)) {
    const f = l.fight;
    if (f?.type === "start" || f?.type === "end") burnt = false;
    else if (f?.type === "turn" || (f?.type === "leave" && f.next !== "")) {
      if (burnt && began) burnt = false;
      began = f.turn === personId;
    }
    if (eventsOf(l).some((e) => e.type === "damage" && e.personId === personId && e.burnt)) [burnt, began] = [true, false];
  }
  return burnt;
}

const shrinkWhy = (world: WorldDb, storyId: number, personId: number): string[] => {
  const trait = traitOf(sheetIn(world, storyId, personId), "shuns");
  return trait && shrinks(world, storyId, personId) ? [shunsWhy(trait.name, trait.does.kind)] : [];
};

/** Why the light they stand in is too much for somebody, for this kind of roll (docs/rulebook.md R244). */
function wilting(world: WorldDb, storyId: number, personId: number, roll: "attack" | "check" | "save"): string[] {
  const trait = traitOf(sheetIn(world, storyId, personId), "wilts");
  if (!trait || (roll === "check" && !trait.does.checks) || (roll === "save" && !trait.does.saves)) return [];
  return (trait.does.in === "sun" ? inSun(world, storyId, personId) : lightWhere(world, storyId, personId) === "bright") ? [wiltsWhy(trait.name, trait.does.in)] : [];
}

/** What their Traits make of an attack roll of one person's against another. */
export function traitAims(world: WorldDb, storyId: number, by: number, target: { id: number; name: string }, how: "melee" | "ranged"): Tilt {
  const better: string[] = led(world, storyId, by);
  for (const t of traitsOf(sheetIn(world, storyId, by))) {
    if (t.does.is !== "fierce" || (t.does.melee && how !== "melee")) continue;
    const theirs = standingIn(world, storyId, target.id);
    if (t.does.when === "bloodied" ? worn(world, storyId, by) : theirs.standing.hp < theirs.max) better.push(fierceWhy(t.name, t.does.when, target.name));
  }
  const blurs = traitOf(sheetIn(world, storyId, target.id), "blurs");
  return { better, worse: [...shrinkWhy(world, storyId, by), ...wilting(world, storyId, by, "attack"), ...(blurs && canAct(world, storyId, target.id) ? [blursWhy(blurs.name, target.name)] : [])] };
}

/** And of a saving throw or an ability check of somebody's. */
export function traitRolls(world: WorldDb, storyId: number, personId: number, kind: "check" | "save" | "initiative", skill = ""): Tilt {
  const sheet = sheetIn(world, storyId, personId);
  const trained = kind === "check" && skill !== "" && sheet && trainedIn(sheet) === skill ? traitOf(sheet, "trained") : undefined;
  if (kind !== "save") return { better: trained ? [trainedWhy(trained.name)] : [], worse: [...shrinkWhy(world, storyId, personId), ...wilting(world, storyId, personId, "check")] };
  const fierce = traitsOf(sheetIn(world, storyId, personId)).flatMap((t) => (t.does.is === "fierce" && t.does.saves && worn(world, storyId, personId) ? [fierceWhy(t.name, "bloodied", "")] : []));
  return { better: [...fierce, ...led(world, storyId, personId)], worse: wilting(world, storyId, personId, "save") };
}
