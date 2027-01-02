// What helps or hinders someone's check or saving throw besides their sheet and their conditions: what a line of the
// fight left on them, and what a subclass of the world's own says is always so.

import { sizeLean } from "../../shared/rulebook-mind.ts";
import { hexedChecks } from "../../shared/rulebook-held.ts";
import { META_WORDS } from "../../shared/rulebook-metamagic.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { feebleRollWhy, lastingBraced, lastingEnhanced, lastingFeeble, lastingScorched, lastingGuardSave, lastingPenalty, lastingSaves } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME, bookCondition, type RollLean } from "../../shared/rulebook-play.ts";
import { ownBurdens, ownLeans, type LeanAt } from "../../shared/rulebook-subplay.ts";
import { DODGE_WORDS } from "../../shared/rulebook-tell.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { countedConditions } from "./light.ts";
import { heldNow } from "./hold.ts";
import { lastingNow, turnLeftNow } from "./stance.ts";
import { BOND_PLUS, bondOf } from "../../shared/rulebook-wards.ts";
import { inAura } from "./wards.ts";
import { sheetIn } from "./shape.ts";
import { usesNow } from "./used.ts";
import { auraPlus } from "../../shared/rulebook-aura.ts";
import { aurasNow } from "./aura.ts";
import { dodgesNow } from "./dodge.ts";
import { traitRolls } from "./tilts.ts";

export function rollLean(world: WorldDb, storyId: number, personId: number, at: LeanAt): RollLean {
  const uses = usesNow(world, storyId, personId);
  const own = uses ? ownLeans(uses.cls, uses.state.on, { ...at, fights: turnLeftNow(world, storyId, personId) !== null }) : { better: [], worse: [], extra: [] };
  const given = at.kind === "save" ? lastingSaves(inAura(world, storyId, lastingNow(world, storyId)), personId, at.spell ? at.by : undefined, at.ability, at.spell === true) : { better: [], worse: [] };
  const doer = at.kind === "save" && at.by !== undefined && at.by !== personId ? usesNow(world, storyId, at.by) : null;
  const burdens = doer ? ownBurdens(doer.cls, [...doer.state.on, ...(countedConditions(world, storyId, at.by!).some((c) => bookCondition(c.name)?.key === "invisible") ? ["invisible"] : [])], at.kinds ?? [], at.spell === true) : [];
  // spells/spell-descriptions/hex: "The target has Disadvantage on ability checks made with the chosen ability."
  const hexed = at.kind === "check" ? hexedChecks(heldNow(world, storyId), personId, ABILITY_NAME[at.ability]) : [];
  // classes/sorcerer/metamagic-options/heightened-spell: "Disadvantage on saves against the spell", so on the ones
  // it has its target make again as well. Such a saving throw is asked for by the spell's name.
  const heightened = at.kind === "save" && at.label ? lastingNow(world, storyId).filter((g) => g.personId === personId && g.save?.worse && g.source === at.label).slice(0, 1).map((g) => META_WORDS.harder(g.source)) : [];
  // classes/paladin/paladin-class-features/level-6-aura-of-protection: "You and your allies in the aura gain a bonus
  // to saving throws equal to your Charisma modifier". The Paladin's own is in the roll already; this is an ally's.
  const aura = at.kind === "save" ? auraPlus(aurasNow(world, storyId), personId) : undefined;
  // spells/spell-descriptions/slow: "it takes a −2 penalty to AC and Dexterity saving throws".
  const slowed = at.kind === "save" ? lastingPenalty(lastingNow(world, storyId), personId, at.ability) : null;
  // spells/spell-descriptions/warding-bond: "it gains a +1 bonus to AC and saving throws".
  const bond = at.kind === "save" ? bondOf(lastingNow(world, storyId), personId) : undefined;
  // spells/spell-descriptions/ray-of-enfeeblement: "the target has Disadvantage on Strength-based D20 Tests for the
  // duration": a Strength check and a Strength saving throw here, an attack made with Strength in attack.ts.
  const feeble = (at.kind === "check" || at.kind === "save") && at.ability === "str" ? lastingFeeble(lastingNow(world, storyId), personId) : undefined;
  const weak = feeble ? [feebleRollWhy(feeble.source)] : [];
  // spells/spell-descriptions/enlarge-reduce: "Advantage on Strength checks and Strength saving throws", or the reverse.
  const sized = (at.kind === "check" || at.kind === "save") && at.ability === "str" ? sizeLean(lastingNow(world, storyId), personId) : { better: [], worse: [] };
  // spells/spell-descriptions/bestow-curse: "The target has Disadvantage on ability checks and saving throws made with that ability."
  const dulled = at.kind === "check" || at.kind === "initiative" ? lastingNow(world, storyId).filter((g) => g.what === "dulled" && g.personId === personId && g.ability === at.ability).map((g) => `${g.source}: Disadvantage.`) : [];
  // spells/spell-descriptions/protection-from-poison: "the target has Advantage on saving throws to avoid or end the
  // Poisoned condition".
  const braced = at.kind === "save" && at.against && at.against.length > 0 ? lastingBraced(inAura(world, storyId, lastingNow(world, storyId)), personId, at.against) : [];
  // spells/spell-descriptions/protection-from-evil-and-good: "If the target is already possessed, Charmed, or
  // Frightened by such a creature, the target has Advantage on any new saving throw against the relevant effect." A
  // saving throw made again is asked for by the name of what left it.
  const guarded = at.kind === "save" && at.label ? lastingGuardSave(lastingNow(world, storyId), personId, at.label, (id) => kindOf(sheetIn(world, storyId, id)), at.by) : [];
  // spells/spell-descriptions/enhance-ability: "For the duration, the target has Advantage on ability checks using the
  // chosen ability." Initiative is one of them: "they make a Dexterity check that determines their place in the
  // Initiative order" (playing-the-game/combat/the-order-of-combat/initiative).
  const enhanced = at.kind === "check" || at.kind === "initiative" ? lastingEnhanced(lastingNow(world, storyId), personId, at.ability) : [];
  // spells/spell-descriptions/heat-metal: whoever keeps the red-hot thing "has Disadvantage on attack rolls and ability checks".
  const scorched = at.kind === "check" || at.kind === "initiative" ? lastingScorched(lastingNow(world, storyId), personId) : [];
  // rules-glossary/rules-definitions/dodge-action: "you make Dexterity saving throws with Advantage", until their
  // next turn begins and not while they are Incapacitated or their Speed is 0 (dodge.ts).
  const name = at.kind === "save" && at.ability === "dex" ? world.getPerson(personId)?.name : undefined;
  const dodging = name !== undefined && dodgesNow(world, storyId, { id: personId, name }) ? [DODGE_WORDS.save(name)] : [];
  // And what the Traits of a stat block say of it (tilts.ts; docs/rulebook.md R240).
  const tilts = traitRolls(world, storyId, personId, at.kind, at.skill);
  return { ...own, better: [...own.better, ...tilts.better, ...given.better, ...braced, ...guarded, ...dodging, ...enhanced, ...sized.better], worse: [...given.worse, ...tilts.worse, ...burdens, ...hexed, ...heightened, ...weak, ...scorched, ...sized.worse, ...dulled], extra: [...own.extra, ...(aura ? [{ amount: aura.amount, why: aura.why }] : []), ...(slowed ? [slowed] : []), ...(bond ? [{ amount: BOND_PLUS, why: "Warding Bond: +1 on the saving throw." }] : [])] };
}
