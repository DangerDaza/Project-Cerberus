// Whose Aura of Protection is up in a story, and who is said to stand in it (docs/rulebook.md R95). The rules are in
// src/shared/rulebook-aura.ts; this reads the scene's lines for what was last said under each Paladin's Features, and
// leaves out an aura that is not up: "The aura is inactive while you have the Incapacitated condition."

import { classStateOf, levelIn } from "../../shared/rulebook-classes.ts";
import { AURA_LEVEL, auraBonus, auraNames, type Aura } from "../../shared/rulebook-aura.ts";
import { incapacitated } from "../../shared/rulebook-play.ts";
import { auraKeeps } from "../../shared/rulebook-proof.ts";
import { fightOf } from "../../shared/rulebook-fight.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { sceneIds, standingIn } from "./full.ts";
import { allConditions, getSetting, sheetOf } from "./light.ts";
import { linesNow } from "./stance.ts";

/** In a fight that is on, who fights on the other side from someone: no ally of theirs, whatever was said. */
export function foesOf(lines: readonly DiceRoll[], personId: number): number[] {
  const fighters = fightOf(lines.flatMap((l) => (l.fight ? [l.fight] : [])))?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  return side === undefined ? [] : fighters.filter((f) => f.side !== side).map((f) => f.personId);
}

/**
 * Every aura that is up in the scene, with who is said to stand in it. Asked for every saving throw and every list
 * of conditions, so where nobody has been said to stand in any aura it reads nothing more and answers nothing.
 */
export function aurasNow(world: WorldDb, storyId: number, lines: readonly DiceRoll[] = linesNow(world, storyId)): Aura[] {
  if (getSetting(world).mode !== "full") return [];
  const named = auraNames(lines);
  if (![...named.values()].some((ids) => ids.length > 0)) return [];
  const here = sceneIds(world, storyId);
  const out: Aura[] = [];
  for (const by of here) {
    const sheet = sheetOf(world, by);
    const cls = classStateOf(sheet);
    const keeps = auraKeeps(cls);
    if (!cls || !keeps.paladin || levelIn(cls, "paladin") < AURA_LEVEL) continue;
    // Read before anything is left out of them: what the aura keeps off its Paladin is no part of whether it is up.
    if (incapacitated(allConditions(world, storyId, by).map((c) => c.name)) || standingIn(world, storyId, by).standing.state !== "up") continue;
    const foes = foesOf(lines, by);
    out.push({ by, who: world.getPerson(by)?.name ?? "Someone", amount: auraBonus(sheet.scores.cha), courage: keeps.courage, devotion: keeps.devotion, in: (named.get(by) ?? []).filter((id) => id !== by && here.includes(id) && !foes.includes(id)) });
  }
  return out;
}

/** Who is said to stand in someone's aura now, whether it is up or not: for their Features. */
export function auraOf(world: WorldDb, storyId: number, personId: number, lines: readonly DiceRoll[] = linesNow(world, storyId)): number[] {
  const here = sceneIds(world, storyId);
  const foes = foesOf(lines, personId);
  return (auraNames(lines).get(personId) ?? []).filter((id) => id !== personId && here.includes(id) && !foes.includes(id));
}
