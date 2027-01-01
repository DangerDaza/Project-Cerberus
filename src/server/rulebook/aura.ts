// Whose Aura of Protection is up in a story, and who stands in it (docs/rulebook.md R95, R221). The rules are in
// src/shared/rulebook-aura.ts; this reads who is near enough from the fight's map, and for whoever has no place on one
// what was last said under each Paladin's Features. It leaves out an aura that is not up: "The aura is inactive while
// you have the Incapacitated condition."

import { classStateOf, levelIn } from "../../shared/rulebook-classes.ts";
import { AURA_LEVEL, auraBonus, auraFeet, auraNames, type Aura } from "../../shared/rulebook-aura.ts";
import { boardOf, standOf, type Board } from "../../shared/rulebook-board.ts";
import { standsAround } from "../../shared/rulebook-zone.ts";
import { incapacitated } from "../../shared/rulebook-play.ts";
import { auraKeeps } from "../../shared/rulebook-proof.ts";
import { fightOf } from "../../shared/rulebook-fight.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { sceneIds, standingIn } from "./full.ts";
import { allConditions, getSetting, sheetOf } from "./light.ts";
import { lastingNow, linesNow } from "./stance.ts";

/** In a fight that is on, who fights on the other side from someone: no ally of theirs, whatever was said. */
export function foesOf(lines: readonly DiceRoll[], personId: number): number[] {
  const fighters = fightOf(lines.flatMap((l) => (l.fight ? [l.fight] : [])))?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  return side === undefined ? [] : fighters.filter((f) => f.side !== side).map((f) => f.personId);
}

/**
 * Who stands in somebody's aura, whether it is up or not. Whoever has a place on the fight's map is in it or not by
 * the map, from a Paladin who has one; of everybody else it is what was last said. `measured`: the map had a say.
 */
function standing(world: WorldDb, storyId: number, by: number, level: number, lines: readonly DiceRoll[], board: Board | null, here: readonly number[]): { in: number[]; measured: boolean } {
  const foes = foesOf(lines, by);
  const said = (auraNames(lines).get(by) ?? []).filter((id) => id !== by && here.includes(id) && !foes.includes(id));
  const me = board ? standOf(board, by) : undefined;
  if (!board || !me) return { in: said, measured: false };
  const fighters = fightOf(lines.flatMap((l) => (l.fight ? [l.fight] : [])))?.fighters ?? [];
  const on = lastingNow(world, storyId);
  const near = fighters.flatMap((f): number[] => {
    const at = f.personId === by || foes.includes(f.personId) || !here.includes(f.personId) ? undefined : standOf(board, f.personId);
    return at && standsAround(board, on, me, at, auraFeet(level)) ? [f.personId] : [];
  });
  return { in: [...near, ...said.filter((id) => !standOf(board, id))], measured: true };
}

/**
 * Every aura that is up in the scene, with who stands in it. Asked for every saving throw and every list of
 * conditions, so where there is no map and nobody has been said to stand in any aura it reads nothing more and
 * answers nothing.
 */
export function aurasNow(world: WorldDb, storyId: number, lines: readonly DiceRoll[] = linesNow(world, storyId)): Aura[] {
  if (getSetting(world).mode !== "full") return [];
  const board = boardOf(lines);
  if (!board && ![...auraNames(lines).values()].some((ids) => ids.length > 0)) return [];
  const here = sceneIds(world, storyId);
  const out: Aura[] = [];
  for (const by of here) {
    const sheet = sheetOf(world, by);
    const cls = classStateOf(sheet);
    const keeps = auraKeeps(cls);
    if (!cls || !keeps.paladin || levelIn(cls, "paladin") < AURA_LEVEL) continue;
    // Read before anything is left out of them: what the aura keeps off its Paladin is no part of whether it is up.
    if (incapacitated(allConditions(world, storyId, by).map((c) => c.name)) || standingIn(world, storyId, by).standing.state !== "up") continue;
    out.push({ by, who: world.getPerson(by)?.name ?? "Someone", amount: auraBonus(sheet.scores.cha), courage: keeps.courage, devotion: keeps.devotion, in: standing(world, storyId, by, levelIn(cls, "paladin"), lines, board, here).in });
  }
  return out;
}

/** Who stands in someone's aura now, whether it is up or not, and whether the fight's map says so: for their Features. */
export function auraOf(world: WorldDb, storyId: number, personId: number, level: number, lines: readonly DiceRoll[] = linesNow(world, storyId)): { in: number[]; measured: boolean } {
  return standing(world, storyId, personId, level, lines, boardOf(lines), sceneIds(world, storyId));
}
