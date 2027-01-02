// Playing by the rule book, the Full way: casting a spell.
//
// The app spends the spell slot and throws every die, never the AI and never
// the browser. A casting goes into the story as one dice line. What the spell
// did to each target's Hit Points is carried inside that line, target by
// target, so how people stand is still read back from the story and from
// nowhere else, and one Undo takes the whole casting back, slot and all.
//
// What the app rolls for a spell is read from the spell's own sentences in
// the book (src/shared/rulebook-spells.ts): a spell attack, a saving throw,
// the damage or the healing. Anything else a spell does is handed to the
// narrator in the book's words, for the reply that follows the casting.

import { COMPULSION, EYEBITE, FEAR, WITHERS, eyeAgain, lasting, takesWilling, witherOf, witherWhy } from "../../shared/rulebook-mind.ts";
import { rollLean } from "./lean.ts";
import type { Ability, SpellEntry } from "../../shared/rulebook.ts";
import { ATTACK_EFFECTS, COVER_AC, PLAIN_ATTACK, conditionsFor, damageNumbers, damageTaken, lessDamage, planAttack, rollDamage, type Attack, type Cover, type DamagePart, type DamageRolled } from "../../shared/rulebook-attack.ts";
import { applyEvent, diceWords, eventLine, noneEndured, onceEndured, pooledDice, vitalsOf, DAMAGE_TYPES, type BookEvent, type DamageType, type Stood } from "../../shared/rulebook-full.ts";
import { DIVINE, FREE_CASTINGS, WISH, divineSpells, divineWaits, freeCastingOf, notDivine, type FreeCasting } from "../../shared/rulebook-free.ts";
import type { GiftDone } from "../../shared/rulebook-born.ts";
import { sleepless, spellOfSpecies } from "../../shared/rulebook-played.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { ABILITY_NAME, abilityModifier, bookCondition, incapacitated, largeOrSmaller, planCheck, type RulebookPlay, type Sheet } from "../../shared/rulebook-play.ts";
import { opensSays } from "../../shared/rulebook-packs.ts";
import { KILL_EFFECT, MASS_HEAL, MASS_HEAL_POOL, POWER_HEAL, POWER_KEEPS, POWER_KILL, POWER_ONE, POWER_STUN, freedSays, goneSays, powerOf, type PowerDoes } from "../../shared/rulebook-power.ts";
import { PHANTASM_EFFECT, isPhantasm, phantasmOf, struckAlready } from "../../shared/rulebook-phantasm.ts";
import { PRISM, PRISM_EFFECT, PRISM_KEEPS, rayDice, raysFor, raysSay, raysWhy, type Ray } from "../../shared/rulebook-prism.ts";
import { LEVITATE, gapOf, heightOf, passesOver, tooHigh } from "../../shared/rulebook-aloft.ts";
import { shoveOf } from "../../shared/rulebook-shove.ts";
import { sentAway } from "./away.ts";
import { BEAD, BEAD_EFFECT, BEAD_KEEPS, beadBursts, beadGrew, isBead } from "../../shared/rulebook-bead.ts";
import { beadNear, beadOf } from "./bead.ts";
import { GUARDIAN, GUARDIAN_EFFECT, AROUND_STEP, noAgain, slowsWords, standsPlain, standsHurt, standsWalks, standsWords, rollsWords, steerLater, steerNowhere, steersWords } from "../../shared/rulebook-area.ts";
import {
  SLOW_FAILS,
  castCost,
  castHead,
  glancedSays,
  castHolds,
  castRollLine,
  castingOf,
  concentrationFreeFrom,
  lastsWith,
  effectDice,
  rangeAt,
  heldLine,
  pickSlot,
  slotsLeft,
  spellAttackBonus,
  spellConditions,
  spellEffect,
  spellSaveDc,
  type CastHow,
  type CastRequest,
  type CastResult,
  type CastRoll,
  type Casting,
  type CastingView,
  type Held,
  type SpellEffect,
  type SpellEvent,
  type SheetSpell,
  type SpellView,
} from "../../shared/rulebook-spells.ts";
import { BOOK_CLASS } from "../../shared/rulebook-spellbook.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookPartFight, fightNow, playViewFight } from "./fight.ts";
import { sizedSheet } from "./grapple.ts";
import { breaksSays, charmedWhy, charmersNow, showsSays } from "./charmed.ts";
import { bookEvents, endureOf, fateOf, hitDiceLeftIn, requireFull, sceneIds, standingIn, standingNow } from "./full.ts";
import { beginRoll, dieOf, noTape, tapeOf, writeRoll } from "./dice.ts";
import { theirAnswer } from "./answer.ts";
import { giftDamage, giftDone, giftIdle, giftReady } from "./gift.ts";
import { quickFor, quickTime, quickUsed, quickView, quickWhy } from "./quickcast.ts";
import { heldNow, holdCheck, spellEvents } from "./hold.ts";
import { dropsNow } from "./drops.ts";
import { easeNow } from "./heldon.ts";
import { allSpells, spellNamed, spellText, srd } from "./library.ts";
import { selfIn } from "./curses.ts";
import { selfAgain } from "../../shared/rulebook-curses.ts";
import { allConditions, countedConditions, getSetting } from "./light.ts";
import { armorNamed, hindersOf } from "../../shared/rulebook-armor.ts";
import { SUBCLASS_LEVEL, classKeyOf, classStateOf, leftOf, resourcesOf, type ClassState, type UseEvent, type UseRoll, levelIn, stateIn, statesOf } from "../../shared/rulebook-classes.ts";
import { AFFINITIES, blastIsFor, dimCastWhy, fartherBy, hurtsBy, selfCasting, selfCastWhy, spearRange } from "../../shared/rulebook-picks.ts";
import { againCost, isLong, legendWhy, missing, cantripCost, reaimed, spellCost, warcastCost, type Cost, type Turned } from "../../shared/rulebook-turn.ts";
import { charge, d4sNow, lastingNow, leanNow, linesNow, plainNow, stanceNow, turnLeftNow } from "./stance.ts";
import { bodily } from "./traits.ts";
import { isSwarm, mending } from "./mends.ts";
import { REFLECTS_AT, SHAPING, SPELL_PROOF_MISS, fixedWhy, reflectsWhy, shellWhy, swarmKeeps, traitOf, walksWebs } from "../../shared/rulebook-traits.ts";
import { fillsArea, passedWhy, turnedWhy, wardOn, wardSave } from "./ward.ts";
import { imageKept, imageOn, imageThrow, unfooled } from "./image.ts";
import { unfooledWhy } from "../../shared/rulebook-image.ts";
import { partsOf, type Casts } from "./components.ts";
import { limpWhy } from "./possess.ts";
import { heldOff } from "./proof.ts";
import { cannotSee, unseenNow } from "./sight.ts";
import { lightWhere } from "./lit.ts";
import { setOffNow } from "./react.ts";
import { reactionSpell } from "../../shared/rulebook-reactions.ts";
import { lessWhy, lessened, meantWhy, type HitAnswer } from "../../shared/rulebook-answers.ts";
import { hiddenWords, hidesWords, isObscured, needsHearing, needsSight, unseenAttackerWhy, unseenSpell, unseenTargetWhy } from "../../shared/rulebook-sight.ts";
import { kindOf, kindRule, kindSaid, kindSave, wrongKind } from "../../shared/rulebook-kind.ts";
import { hitDropped, hitFor, noHitWhy, notTheOneHit, onHit, onHitDamage, onHitSays, wrongHit, type Hit } from "../../shared/rulebook-on-hit.ts";
import { allEaten, blinksWith, feebleDie, GIVEN_CONDITIONS, feebleDamageWhy, lastingFeeble, lastingGuardSave, lastingPlus, GAZE_FEET, gazedBy, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { givenFrom, turnDone, type Leaves } from "../../shared/rulebook-leaves.ts";
import { droppedThisTurn, heldMost, heldRule, isMark, markStrike, plainName } from "../../shared/rulebook-held.ts";
import { inCoven } from "../../shared/rulebook-coven.ts";
import { covenWhy } from "./coven.ts";
import { GOES_AWAY, bodyOf, leaveFirst } from "../../shared/rulebook-possess.ts";
import { freeHands, sizesOver } from "../../shared/rulebook-grapple.ts";
import { dismissSays, endable, fireInHand, goesOn, goneOut, laterWhy, noHandFor } from "../../shared/rulebook-goes-on.ts";
import { tellLine } from "../../shared/rulebook-tell.ts";
import { tetheredIn, tetheredWhy } from "../../shared/rulebook-swallow.ts";
import { shareShots, shotCount, shotsWords, spellShots } from "../../shared/rulebook-shots.ts";
import {
  META_WORDS,
  TRANSMUTE_TYPES,
  empowerPicks,
  empowered as empoweredDice,
  distantRange,
  durationWords,
  extendedDuration,
  growsWith,
  metaCount,
  metaFree,
  metaMost,
  metaName,
  metaOptions,
  metaPlan,
  metaTold,
  metaUnfit,
  type MetaDone,
  type MetaId,
  type MetaPlan,
  type MetaSpell,
  type MetaView,
} from "../../shared/rulebook-metamagic.ts";
import { AID, aidAmount, ridersOf, dashesSays, spellKeeps, spellLeaves, spellMost } from "../../shared/rulebook-spell-leaves.ts";
import { ANIMAL_SHAPES, becomesSays, mutedWhy, reshapedOf, shapeLeaves, shaperBy, shaperOf, type ShapeForm } from "../../shared/rulebook-polymorph.ts";
import { shapeTemp, shapeView, shapesAsked } from "./reshape.ts";
import { DISPEL, DISPEL_KEEPS, UNCURSE, UNCURSE_KEEPS } from "../../shared/rulebook-dispel.ts";
import { MENDING, MENDING_KEEPS, madeWhole, nothingToMend, stings } from "../../shared/rulebook-eaten.ts";
import { AURA, BOND, MAZE, SPHERE, UNBOUND, enclosedIn, hopeMore, hopeWhy, outOfReach, outside, wardSays } from "../../shared/rulebook-wards.ts";
import { diceOrder, exhaustionName } from "../../shared/rulebook-rest.ts";
import { tiredCard } from "./rest.ts";
import { inAura, mustReach } from "./wards.ts";
import { isOwnSpell, ownAgainCost, ownDoes, ownEffect, ownLeavesAt, ownSpell } from "../../shared/rulebook-own-now.ts";
import { callSpirit, spiritArrives } from "./called.ts";
import { cursesOn, dispels, uncurses, type Endings } from "./dispel.ts";
import { ENDS_ANY, TAKEN, cardOff, conditionWord, endedSays, endsKeeps, endsWhich, spellEnds, type Ended } from "../../shared/rulebook-restore.ts";
import { SPARE_KEEPS, isSpare, spareWhy } from "../../shared/rulebook-spare.ts";
import { REVIVE_KEEPS, deathAge, isRevivify, reviveWhy, type DeathAge, type DeathLine } from "../../shared/rulebook-revive.ts";
import { HEAT_EFFECT, HEAT_KEEPS, HEAT_METAL, ONLY_METAL, canDrop, heatedBy, heatedSays, isHeatMetal, letGoOf, metalFor, metalOf } from "../../shared/rulebook-heat-metal.ts";
import { ONLY_WEAPON, isMagicWeapon, magicWeaponBonus, plainWeapons, weaponFor } from "../../shared/rulebook-spell-weapons.ts";
import { mapAim, pressedBy } from "./attack.ts";
import { hideView } from "./hide.ts";
import { searchView } from "./search.ts";
import { readiedNow, readyView, settleReady } from "./ready.ts";
import { readyHeld, type Readied } from "../../shared/rulebook-ready.ts";
import { boardNow, skyNow } from "./board.ts";
import { CALL_LIGHTNING, NO_SKY, stormDice, stormSays } from "../../shared/rulebook-storm.ts";
import { DOOR, DOOR_KEEPS, areaFeet, bodiesOf, castWhy, insideOf, spellFeet, standOf, type Board } from "../../shared/rulebook-board.ts";
import { SQUARE_FEET, coverFrom, feetApart, keyOf, type AreaAt, type Stand } from "../../shared/rulebook-map.ts";
import { IGNITES } from "../../shared/rulebook-spills.ts";
import { alight, oilUnder } from "./spills.ts";
import { CARRIED, areaAt, areaCast, areaWords, bestArea, castOnThing, coreOf, inCore, isCaught, isIn, laidWhy, spellArea, squaresIn } from "../../shared/rulebook-zone.ts";
import { familiarComes, familiarForms, familiarTime, formAsked, isFamiliarSpell } from "../../shared/rulebook-familiar.ts";
import { familiarArrives, makeFamiliar } from "./familiar.ts";
import { hitsOf } from "./hits.ts";
import { wildAgainst } from "../../shared/rulebook-hits.ts";
import { attackFor, checkFor, evenOut } from "./throw.ts";
import { hpRaised, isOn, purseNow, useEvents, usesNow, vitalsNow } from "./used.ts";
import { blowOn } from "./blow.ts";
import { castsNow } from "./casts.ts";
import { ownFormSpells } from "../../shared/rulebook-subclass.ts";
import { SPELL_ANSWER, SPELL_PLUS, ownShot, ownSpellReach, ownTwos, ownFury, ownPoints, ownRecalls, ownRethrows, ownSpellPlus, ownSpellproof, ownTurns, ownWarded, ownWays, pierced, rethrown, rethrownWhy, type OwnDone } from "../../shared/rulebook-subplay.ts";
import { hasAnother, sheetIn } from "./shape.ts";
import { givenShort } from "../../shared/rulebook-short.ts";
import type { ClassKey } from "../../shared/rulebook-classkeys.ts";
import { classLevel, isMulti, partOf } from "../../shared/rulebook-multi.ts";

/** Whether someone may Overchannel: an Evoker of level 14 (classes/wizard/wizard-subclass-evoker/level-14-overchannel). */
const mayOverchannel = (s: ClassState | null): boolean => statesOf(s).some((p) => classKeyOf(p.cls) === "wizard" && p.sub && p.level >= 14);
/** The highest spell slot Overchannel reaches: "a spell slot of levels 1-5". */
export const OVERCHANNEL_TOP = 5;

/** Damage with a number added to one of its parts: the first, or the first of a type. */
function plusOn(parts: readonly DamagePart[], plus: number, kind?: DamageType): DamagePart[] {
  const at = plus > 0 ? parts.findIndex((p) => kind === undefined || p.kind === kind) : -1;
  return parts.map((p, i) => (i === at ? { ...p, plus: p.plus + plus } : p));
}

export const CAST_TARGETS_MOST = 12;
/** Spells of the range Self that the app does something for, and that are on nobody but their caster. */
const OWN_ONLY: ReadonlySet<string> = new Set(["Divine Favor", "False Life", "Shillelagh"]);

const id = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

const effects = new Map<string, SpellEffect | null>();
/** Spells whose own words the reading of a spell's text does not fit, each with what it comes to. */
const OWN_EFFECTS: Readonly<Record<string, SpellEffect>> = { [HEAT_METAL]: HEAT_EFFECT, [GUARDIAN]: GUARDIAN_EFFECT, [BEAD]: BEAD_EFFECT, [POWER_KILL]: KILL_EFFECT, [PRISM]: PRISM_EFFECT };

/** What the app rolls for one of the book's spells. Read once from its text and kept. */
export function effectOf(entry: SpellEntry): SpellEffect | null {
  // A spell of the world's own says it itself, and another world's may have the same name.
  if (isOwnSpell(entry)) return ownEffect(ownDoes(entry.name)?.effect);
  if (!effects.has(entry.id)) {
    // Darts that strike with no roll are no attack and no saving throw, so the spell's words name neither.
    const sure = spellShots(entry.name)?.sure;
    effects.set(entry.id, sure ? { attack: null, save: null, half: false, when: "cast", damage: [{ ...sure, mod: false }], heal: null, perSlot: null, cantrip: null, sure: true } : (OWN_EFFECTS[entry.name] ?? spellEffect(entry, spellText(entry))));
  }
  return effects.get(entry.id) ?? null;
}

const againsts = new Map<string, string[]>();
/** The conditions a spell's saving throw is made to avoid, read once from its text. */
export function againstOf(entry: SpellEntry): string[] {
  if (isOwnSpell(entry)) {
    const l = ownDoes(entry.name)?.leaves;
    return (l?.on === "fail" ? l.leaves : []).map((x) => x.what as string).filter((w) => (GIVEN_CONDITIONS as readonly string[]).includes(w));
  }
  if (!againsts.has(entry.id)) againsts.set(entry.id, spellConditions(spellText(entry)));
  return againsts.get(entry.id) ?? [];
}

/** What the form is told the app keeps of a spell in a fight, and for how many creatures it is. */
function keepsOf(entry: SpellEntry, caster: string): Pick<SpellView, "keeps" | "most" | "more" | "named" | "steers"> {
  const kept = spellLeaves(entry.name);
  const its = ownDoes(entry.name);
  if (its && !kept) return { ...(its.keeps ? { keeps: its.keeps } : {}), ...(its.most ? { most: its.most } : {}), ...(its.more ? { more: true } : {}) };
  if (!kept) return {};
  // What lasts by the minute is kept outside a fight as well: the form says "In a fight" before these words.
  const lasts = kept.leaves.some((l) => l.minutes !== undefined);
  const outside = !lasts ? "" : entry.concentration ? " It is kept outside a fight too, for as long as it is held: a new scene ends it, and so does a rest or the story's clock past its time." : " It is kept outside a fight too, until a rest as long, the story's clock or the end of its scene is past its time.";
  // Charm Person: "It does so with Advantage if you or your allies are fighting it." And what the condition itself
  // keeps them from (rules-glossary/rules-definitions/charmed-condition), which the app holds them to.
  const fought = kept.fought ? ` They make the saving throw with Advantage while ${caster}'s side is fighting them.` : "";
  const spares = kept.leaves.some((l) => l.what === "charmed") ? ` While it lasts the app refuses their attacks on ${caster}, and a spell or feature of theirs that would harm ${caster}.` : "";
  return { keeps: `${spellKeeps(entry.name, caster, entry.concentration)}${outside}${fought}${spares}`, ...(kept.most ? { most: kept.most } : {}), ...(kept.more ? { more: true } : {}), ...(kept.named ? { named: true } : {}), ...(kept.steers ? { steers: true as const } : {}) };
}
const shotsView = (entry: SpellEntry): Pick<SpellView, "shots"> => (spellShots(entry.name) ? { shots: spellShots(entry.name)! } : {});
/** What the form is told of a spell the app keeps for as long as it is held (src/shared/rulebook-held.ts). */
function heldView(entry: SpellEntry): Pick<SpellView, "keeps" | "most" | "more" | "named" | "choice" | "held" | "moves"> {
  const rule = heldRule(entry.name);
  if (!rule) return {};
  return { held: true, ...(isMark(entry.name) ? { moves: true as const } : {}), keeps: rule.keeps, most: rule.most, ...(rule.more ? { more: true } : {}), ...(rule.other ? { named: true } : {}), ...(rule.choice ? { choice: { what: rule.choice.what, options: [...rule.choice.options] } } : {}) };
}

/** A spell whose leavings hang on a choice made with the casting asks it as Guidance asks its skill: Command's word (src/shared/rulebook-command.ts). */
function wordView(entry: SpellEntry): Pick<SpellView, "choice"> {
  // And Darkness can be on a thing that is carried off, in place of somewhere on the ground (docs/rulebook.md R249).
  if (castOnThing(entry.name)) return { choice: { what: "place", options: [CARRIED], none: "In one place" } };
  const its = ownDoes(entry.name);
  // What somebody can become hangs on who is there (shapeView).
  if (shaperOf(entry.name)) return {};
  const asks = spellLeaves(entry.name)?.choice ?? its?.choice ?? (its?.calls ? { what: its.calls.what, options: its.calls.forms.map((f) => f.name) } : undefined);
  return asks ? { choice: { what: asks.what, options: [...asks.options] } } : {};
}

/**
 * A spell that ends a condition on whoever it is cast on (src/shared/rulebook-restore.ts): it is for one creature, who
 * has to be named, and which condition it ends is said only when they have more than one of them.
 */
function endsView(entry: SpellEntry): Pick<SpellView, "ends" | "most" | "named" | "choice"> {
  const rule = spellEnds(entry.name);
  if (!rule) return {};
  // A spell that ends only one condition has nothing to choose.
  return { ends: endsKeeps(entry.name), most: 1, named: true, ...(rule.ends.length > 1 ? { choice: { what: "condition", options: rule.ends.map(conditionWord), none: ENDS_ANY } } : {}) };
}

/**
 * Spare the Dying is for one creature, who has to be named and has to be dying (src/shared/rulebook-spare.ts);
 * Revivify for one who has to be named and has died within the last minute (src/shared/rulebook-revive.ts).
 */
const spareView = (entry: SpellEntry): Pick<SpellView, "ends" | "most" | "named" | "dead"> =>
  isSpare(entry.name) ? { ends: SPARE_KEEPS, most: 1, named: true } : isRevivify(entry.name) ? { ends: REVIVE_KEEPS, most: 1, named: true, dead: true } : {};

/**
 * Magic Weapon is on one nonmagical weapon (src/shared/rulebook-spell-weapons.ts): the form offers the weapons of
 * everybody in the scene, and whoever has only one needs none said.
 */
/** Whether somebody cast this spell, or did it again, since the turn that is on began. */
function doneThisTurn(lines: readonly DiceRoll[], personId: number, spell: string): boolean {
  for (let i = lines.length - 1; i >= 0; i--) {
    const { cast, fight } = lines[i]!;
    if (fight && fight.type !== "join" && fight.type !== "side") return false;
    if (cast?.personId === personId && cast.spell === spell) return true;
  }
  return false;
}
/** How long a spell lasts that needs no Concentration, as the book writes it: what its caster can end before its time. */
const spanOf = (spell: string): string | undefined => {
  const entry = spellNamed(spell);
  return entry && !entry.concentration ? entry.duration : undefined;
};
/** The same for a creature's own Shapechange as well, which it does not concentrate on (docs/rulebook.md R291). */
const spanNow = (on: readonly Given[], by: number) => (spell: string): string | undefined =>
  spanOf(spell) ?? (on.some((g) => g.what === "reshaped" && g.by === by && g.source === spell && !g.spell && !g.lasts) ? spellNamed(spell)?.duration.replace(/^Concentration, up to /i, "") : undefined);
/** The spell whose caster lives on what it deals. */
const SIPS = "Vampiric Touch";
/** Whether a spell of the world's own is on one weapon of somebody's. */
const onOneWeapon = (name: string): boolean => ownDoes(name)?.leaves?.leaves.some((l) => l.what === "honed") === true;
/** What is chosen with it: the damage, and the weapon as well for somebody with more than one. */
const weaponKinds = (name: string, weapons: readonly string[]): string[] => {
  const kinds = ownDoes(name)?.choice?.options ?? [];
  return [...kinds, ...(weapons.length > 1 ? weapons.flatMap((w) => kinds.map((k) => `${w}: ${k}`)) : [])];
};
const weaponView = (entry: SpellEntry, weapons: () => string[]): Pick<SpellView, "choice"> =>
  onOneWeapon(entry.name) ? { choice: { what: "weapon and damage", options: weaponKinds(entry.name, weapons()) } } : isMagicWeapon(entry.name) ? { choice: { what: "weapon", options: weapons(), none: ONLY_WEAPON } } : {};

/**
 * Heat Metal is on one thing of metal somebody holds or wears (src/shared/rulebook-heat-metal.ts), and deals its damage
 * again for a Bonus Action while it is held.
 */
const beadView = (entry: SpellEntry): Pick<SpellView, "keeps" | "repeats"> => (isBead(entry.name) ? { keeps: BEAD_KEEPS, repeats: true } : {});
/** The spells that go by Hit Points, the illusion of a Phantasmal Force and the rays of a Prismatic Spray say what the app does themselves. */
const powerView = (entry: SpellEntry, worn: readonly string[]): Pick<SpellView, "keeps" | "ends" | "most" | "named" | "repeats"> => ({
  ...(POWER_KEEPS[entry.name] && !spellLeaves(entry.name) ? { ends: POWER_KEEPS[entry.name]! } : {}),
  ...(POWER_ONE.has(entry.name) ? { most: 1 } : {}),
  ...(entry.name === POWER_HEAL || entry.name === MASS_HEAL ? { named: true as const } : {}),
  ...(isPhantasm(entry.name) || entry.name === EYEBITE ? { repeats: true as const } : {}),
  ...(ownDoes(entry.name)?.again ? { repeats: true as const } : {}),
  ...(ownSpell(entry.name)?.yours ? { ends: ownSpell(entry.name)!.yours } : {}),
  ...(entry.name === PRISM ? { ends: PRISM_KEEPS } : {}),
  ...(entry.name === DOOR ? { most: 1, ends: DOOR_KEEPS } : {}),
  ...(entry.name === DISPEL ? { most: 1, named: true as const, ends: DISPEL_KEEPS } : {}),
  ...(entry.name === UNCURSE ? { most: 1, named: true as const, ends: UNCURSE_KEEPS } : {}),
  ...(entry.name === MENDING ? { most: 1, ends: `${MENDING_KEEPS}${worn.length > 0 ? ` Eaten away now: ${worn.join(", ")}.` : ""}` } : {}),
});
const heatView = (entry: SpellEntry, metal: () => string[]): Pick<SpellView, "keeps" | "most" | "named" | "choice" | "repeats"> =>
  isHeatMetal(entry.name) ? { keeps: HEAT_KEEPS, most: 1, named: true, choice: { what: "object", options: metal(), none: ONLY_METAL }, repeats: true } : {};

/** Everybody on somebody's side of the fight that is on, themselves among them. */
function friendsOf(world: WorldDb, storyId: number, personId: number): Set<number> {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  return new Set(fighters.filter((f) => f.side === side).map((f) => f.personId));
}

/** What the caster's last Heat Metal was cast on, by its own line: a casting outside a fight leaves nothing else of it. */
function heatedWith(world: WorldDb, storyId: number, caster: number): string {
  for (const m of [...world.listMessages(storyId)].reverse()) {
    const cast = m.kind === "dice" && m.data ? (JSON.parse(m.data) as DiceRoll).cast : undefined;
    if (cast?.personId === caster && cast.spell === HEAT_METAL && cast.how !== "again") return cast.choice ?? "";
  }
  return "";
}

/** How long ago somebody died, read from every line of the story, or null when they are not dead. */
export function diedAgo(world: WorldDb, storyId: number, personId: number): DeathAge | null {
  const lines: (DeathLine | "scene")[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") lines.push("scene");
    else if (m.kind === "dice" && m.data) lines.push(JSON.parse(m.data) as DiceRoll);
  }
  // From the Hit Point maximum they began the story with: what a spell added to it since is in its own line (Aid).
  return deathAge(lines, personId, vitalsNow(world, storyId, personId).hpMax - hpRaised(world, storyId, personId));
}

/** Find Familiar asks its form with the casting, as Guidance asks its skill: the forms this caster may choose (src/shared/rulebook-familiar.ts). */
const formsView = (entry: SpellEntry, cls: ClassState | null): Pick<SpellView, "choice"> => (isFamiliarSpell(entry.name) ? { choice: { what: "form", options: familiarForms(cls).map((f) => f.name) } } : {});

/** Whether an invocation that is for one Warlock cantrip is for this one (src/shared/rulebook-picks.ts, docs/rulebook.md R190). */
function blastOf(sheet: Sheet, id: string, entry: SpellEntry): boolean {
  const cls = stateIn(classStateOf(sheet), "warlock");
  if (entry.level !== 0 || !cls || cls.level < 2) return false;
  const known = (sheet.casting?.spells ?? []).filter((s) => s.born !== true && (!s.of || s.of.includes("warlock"))).flatMap((s) => spellNamed(s.name) ?? []);
  return known.some((s) => s.id === entry.id) && blastIsFor(cls?.picks, id, entry, known);
}
/** How far a spell reaches for whoever has this sheet: "its range increases by a number of feet equal to 30 times your Warlock level" (Eldritch Spear). */
export const reachFor = (sheet: Sheet, entry: SpellEntry): string => {
  const range = rangeAt(entry, sheet.casting?.level ?? 0);
  const own = blastOf(sheet, "eldritch-spear", entry) ? spearRange(range, levelIn(classStateOf(sheet), "warlock")) : range;
  // A feat of the world's own can have a spell with an attack roll reach farther, one that reaches 10 feet at least.
  const more = ownSpellReach(classStateOf(sheet));
  return more > 0 && hurtsBy(entry.name) === "attack" && Number(/^(\d+) feet$/.exec(range)?.[1] ?? 0) >= 10 ? fartherBy(own, more) : own;
};
/** What a line says of someone a Repelling Blast drove back, as a weapon's Push says it. */
export const REPELLING = "Repelling Blast";

/** A spell's heading for the form, with the range it has for a caster of this level (a cantrip's may have grown). */
const metaOf = (e: SpellEntry, range: string): string =>
  `${e.level === 0 ? `${e.school} cantrip` : `Level ${e.level} ${e.school}`}. ${e.castingTime}. ${range}. ${e.duration}.`;

// ---- what the play screen is told ----------------------------------------------------

/** The way a subclass of the world's own lets someone cast a spell now: one that costs nothing at once after another spell, one with a Bonus Action while they have it, or a Reaction when something has just hurt them. */
function wayNow(world: WorldDb, storyId: number, person: { id: number }, entry: SpellEntry): { free: boolean; costs?: Cost[]; says: string; answers?: true; at?: number[] } | null {
  const uses = usesNow(world, storyId, person.id);
  if (!uses) return null;
  const lines = linesNow(world, storyId);
  const turn = turnLeftNow(world, storyId, person.id);
  const blow = blowOn(world, storyId, person.id);
  const ways = ownWays(uses.cls, uses.state.on, entry.name, { casts: castsNow(world, storyId, person.id, turn !== null, lines), hurt: blow !== null });
  const found = (takes: string): (typeof ways)[number] | undefined => ways.find((w) => w.way.takes === takes);
  const free = found("free");
  if (free) return { free: free.way.free === true, costs: [], says: `${free.feature}: it takes no action${free.way.free ? " and no spell slot" : ""}.` };
  const usual = found("usual");
  if (usual) return { free: true, says: `${usual.feature}: no spell slot.` };
  const slot: Cost[] = entry.level > 0 ? ["slot"] : [];
  const bonus = found("bonus");
  if (bonus && turn?.mine && turn.left.bonus) return { free: bonus.way.free === true, costs: ["bonus", ...(bonus.way.free ? [] : slot)], says: `${bonus.feature}: a Bonus Action.` };
  const reaction = found("reaction");
  // In their own turn a Bonus Action spell is cast as ever; what hurt them right before it is still answered.
  if (reaction && turn && (!turn.mine || blow?.late) && (blow?.late ? turn.left.kept : turn.left.reaction)) return { free: reaction.way.free === true, costs: [...(blow?.late ? [] : (["reaction"] as const)), ...(reaction.way.free ? [] : slot)], says: `${reaction.feature}: a Reaction to what has just hurt them.`, answers: true };
  return null;
}

/** The spellcasting of everyone in the scene who has any on their sheet, the player's own character first. */
/**
 * Why someone casts no new spell now, or "".
 *
 * classes/barbarian/barbarian-class-features/level-1-rage: "You can't maintain Concentration, and you can't cast spells."
 * equipment/armor/armor-training: "If you wear Light, Medium, or Heavy armor and lack training with it, you have
 * Disadvantage on any D20 Test that involves Strength or Dexterity, and you can't cast spells."
 * classes/druid/druid-class-features/level-2-wild-shape: "You can't cast spells, but shape-shifting doesn't break your
 * Concentration or otherwise interfere with a spell you've already cast." Until Beast Spells, at Druid level 18.
 */
function noCasting(world: WorldDb, storyId: number, caster: { id: number; name: string }, sheet: Sheet, events?: UseEvent[]): string {
  if (isOn(world, storyId, caster.id, "rage", events)) return `${caster.name} is raging, and no spell is cast in a Rage. End the Rage under Features first.`;
  const shape = reshapedOf(lastingNow(world, storyId), caster.id);
  if (shape && !shaperOf(shape.source)?.keeps.casts) return mutedWhy(caster.name, shape.word ?? "");
  const untrained = hindersOf(sheet).untrained;
  if (untrained) return `${caster.name} wears ${untrained}, and no spell is cast in it. Change what they wear on their sheet first.`;
  if (classLevel(sheet.character, "druid") < 18 && formSpells(sheet).length === 0 && isOn(world, storyId, caster.id, "wild-shape", events)) return `${caster.name} is in a Beast's form, and casts no spell in it. Leave the form under Features first.`;
  return "";
}

/** The spells a Druid's own subclass lets them cast in a Beast's form at their Druid level. */
function formSpells(sheet: Sheet): string[] {
  const druid = sheet.character && partOf(sheet.character, "druid");
  return druid ? ownFormSpells(druid.own, druid.level) : [];
}

/**
 * Why a spell is not cast in a Beast's form by someone with Beast Spells, or "".
 *
 * classes/druid/druid-class-features/level-18-beast-spells: "you can cast spells in Beast form, except for any spell
 * that has a Material component with a cost specified or that consumes its Material component."
 * Before that level a subclass of a world's own can let the spells it prepares be cast in one, and only those.
 */
function notInForm(entry: SpellEntry, caster: string, sheet: Sheet): string {
  // The form keeps class features and feats, and no trait of a species: nor the spells one gives.
  const spell = sheet.casting?.spells.find((s) => s.name.toLowerCase() === entry.name.toLowerCase());
  if (spell && spellOfSpecies(sheet, spell).only) return `${entry.name} comes from ${caster}'s species, and a Beast's form keeps nothing of that. Leave the form under Features first.`;
  if (formSpells(sheet).some((n) => n.toLowerCase() === entry.name.toLowerCase())) return "";
  if (classLevel(sheet.character, "druid") < 18) return `${caster} is in a Beast's form, and casts only the spells of their subclass in it. Leave the form under Features first.`;
  if (!entry.components.material || !/\b[GSC]P\b|consume/i.test(entry.components.materials ?? "")) return "";
  return `${entry.name} has a Material component with a price or one it uses up, and Beast Spells casts no such spell in a Beast's form. Leave the form under Features first.`;
}

/** How often a spell is cast without a spell slot: in a Beast's form, not as often as their species adds. */
const freeOf = (sheet: Sheet, spell: NonNullable<Sheet["casting"]>["spells"][number], shaped: boolean): number => Math.max(0, (spell.free ?? 0) - (shaped ? spellOfSpecies(sheet, spell).free : 0));

/** What lets a Warlock cast it on themselves without a spell slot, and why it does not where they stand (docs/rulebook.md R255). */
function selfGift(world: WorldDb, storyId: number, personId: number, sheet: Sheet, entry: SpellEntry): { feature: string; why: string } | undefined {
  const cls = classStateOf(sheet);
  const mine = cls ? selfCasting(levelIn(cls, "warlock"), stateIn(cls, "warlock")?.picks ?? {}, entry.name) : undefined;
  // "While you're in an area of Dim Light or Darkness". Where the app keeps no light it is the story's to say.
  return mine && { feature: mine.feature, why: mine.dim && ["bright", "sun"].includes(lightWhere(world, storyId, personId) ?? "") ? dimCastWhy(mine.feature) : "" };
}

/** A casting without a spell slot that a feature of their class has left for this very spell. */
function giftNow(uses: ReturnType<typeof usesNow>, entry: SpellEntry): (FreeCasting & { left: number }) | null {
  if (!uses || entry.level < 1 || !uses.resources.some((x) => FREE_CASTINGS.has(x.id))) return null;
  const gift = freeCastingOf(uses.cls, entry.name, { spells: allSpells() });
  const counted = gift && uses.resources.find((x) => x.id === gift.id);
  return gift && counted ? { ...gift, left: Math.max(0, counted.max - (uses.state.spent[gift.id] ?? 0)) } : null;
}

/** The same for the play screen: how many castings without a spell slot are left, whoever counts them. */
function freeView(own: number, used: number, gift: ReturnType<typeof giftNow>, mine?: ReturnType<typeof selfGift>): Pick<SpellView, "free" | "freeBy"> {
  if (mine && !mine.why && own <= used && !gift?.left) return { free: 1, freeBy: { feature: mine.feature, back: "", shared: true, self: true } };
  if (own <= 0 && !gift) return {};
  const left = Math.max(0, own - used);
  return { free: left + (gift?.left ?? 0), ...(gift && gift.left > 0 && left === 0 ? { freeBy: { feature: gift.feature, back: gift.back, ...(gift.shared ? { shared: true as const } : {}) } } : {}) };
}

/**
 * What Divine Intervention cast for somebody and their sheet does not have, where there is something left to do with it:
 * "roll" for as long as the spell lasts, "aim" in the turn a ward turned it from whoever it was cast at. Only that
 * feature casts a spell that is not theirs, so such a casting is known by its spell.
 */
function lentNow(world: WorldDb, storyId: number, personId: number, events: readonly SpellEvent[], holding: string): { entry: SpellEntry; lent: "roll" | "aim" }[] {
  const uses = usesNow(world, storyId, personId);
  if (!uses?.resources.some((x) => x.id === DIVINE)) return [];
  const since = events.map((e) => e.type === "rest" && e.kind === "long" && e.personId === personId).lastIndexOf(true);
  const cast = new Set(events.slice(since + 1).flatMap((e) => (e.type === "cast" && e.personId === personId && e.how !== "again" ? [e.spell] : [])));
  const now = turnLeftNow(world, storyId, personId);
  const turned = now?.mine && now.left.turned?.kind === "spell" ? now.left.turned.name : "";
  const out: { entry: SpellEntry; lent: "roll" | "aim" }[] = [];
  for (const name of cast) {
    const entry = spellNamed(name);
    if (!entry || notDivine(entry, levelIn(uses.cls, "cleric")) !== "") continue;
    if (entry.name === turned) out.push({ entry, lent: "aim" });
    else if (effectOf(entry) && (entry.concentration ? holding === entry.name : !/^instantaneous/i.test(entry.duration))) out.push({ entry, lent: "roll" });
  }
  return out;
}

/**
 * Ritual Adept (classes/wizard/wizard-class-features/level-1-ritual-adept): "You can cast any spell as a Ritual if that
 * spell has the Ritual tag and the spell is in your spellbook. You needn't have the spell prepared, but you must read
 * from the book to cast a spell in this way." These are the spells of the book it is for: the ones not prepared.
 */
function ritualsOfBook(sheet: Sheet): SpellEntry[] {
  const casting = sheet.casting;
  if (!casting?.spellbook || classLevel(sheet.character, BOOK_CLASS) === 0) return [];
  const out: SpellEntry[] = [];
  for (const name of casting.spellbook) {
    const entry = spellNamed(name);
    if (entry && entry.ritual && entry.level >= 1 && !casting.spells.some((s) => s.name.toLowerCase() === entry.name.toLowerCase())) out.push(entry);
  }
  return out;
}

export function castingView(world: WorldDb, storyId: number): CastingView[] {
  const events = spellEvents(world, storyId);
  const held = heldNow(world, storyId, events);
  const lasting = lastingNow(world, storyId);
  const uses = useEvents(world, storyId);
  /** How far each reaches, for a fight on a map to show. */
  const mapped = boardNow(world, storyId) !== null;
  const farOf = (entry: SpellEntry, range: string): Pick<SpellView, "far"> => (mapped ? { far: { range: goesOn(entry.name)?.range ?? range, area: areaFeet(spellText(entry)) } } : {});
  /** What is cast already and strikes again (docs/rulebook.md R246). */
  const goingOf = (entry: SpellEntry, personId: number, holding: string): Pick<SpellView, "going"> => {
    const g = goesOn(entry.name);
    return g && (entry.concentration ? holding === entry.name : lasting.some((x) => x.by === personId && x.source === entry.name)) ? { going: g } : {};
  };
  // The nonmagical weapons of everybody in the scene, by the book's names: what Magic Weapon can be on.
  let armed: string[] | undefined;
  const weapons = (): string[] => (armed ??= [...new Set(sceneIds(world, storyId).flatMap((id) => plainWeapons(sheetIn(world, storyId, id, uses).attacks ?? [])))].sort());
  // And what of theirs is of metal: what Heat Metal can be on.
  let metals: string[] | undefined;
  const metal = (): string[] => (metals ??= [...new Set(sceneIds(world, storyId).flatMap((id) => metalOf(sheetIn(world, storyId, id, uses))))].sort());
  // What Mending can put right, of whoever is here.
  const here = sceneIds(world, storyId);
  const worn = lasting.filter((g) => g.what === "eaten" && here.includes(g.personId) && !allEaten(g)).map((g) => `${g.who}'s ${givenShort(g)}`);
  const out: CastingView[] = [];
  for (const personId of here) {
    const person = world.getPerson(personId);
    const sheet = selfIn(world, storyId, personId);
    const casting = sheet.casting;
    if (!person || !casting) continue;
    const state = castingOf(events, personId);
    const heldOn = held.find((h) => h.by === personId && h.on.length > 0);
    const spells: SpellView[] = [];
    const quickSpent = casting.quick ? quickUsed(world, storyId, personId, casting.quick) : new Map<string, number>();
    const cls = classStateOf(sheet);
    const purse = cls && statesOf(cls).some((p) => p.own) ? purseNow(world, storyId, personId) : null;
    const counted = usesNow(world, storyId, personId, uses);
    const metaView = metaViewOf(world, storyId, personId, cls, abilityModifier(sheet.scores.cha));
    const barred = noCasting(world, storyId, person, sheet, uses);
    const shaped = !barred && isOn(world, storyId, personId, "wild-shape", uses);
    const parts = partsOf(world, storyId, person, sheet, lasting);
    const subtle = metaView?.options.some((o) => o.id === "subtle-spell") === true;
    /** What they are short of for a spell, or what of theirs goes with it. Subtle Spell may yet do without the most of it. */
    const lacks = (entry: SpellEntry, bare = false, given = false): Pick<SpellView, "barred" | "reacts" | "asks"> => {
      const why = parts.why(entry, { bare, subtle, given });
      const says = why ? "" : (parts.things(entry, { bare, given })?.says ?? "");
      return why ? { barred: why, reacts: undefined } : says ? { asks: says } : {};
    };
    /** Why a hag casts none of her Coven Magic now (docs/rulebook.md R277). */
    const coven = inCoven(casting) ? covenWhy(world, storyId, person) : "";
    for (const s of casting.spells) {
      const entry = spellNamed(s.name);
      if (!entry) continue;
      const quick = s.quick ? casting.quick?.find((q) => q.name === s.quick) : undefined;
      const mine = quick ? undefined : selfGift(world, storyId, personId, sheet, entry);
      const how: SpellView["how"] = entry.level === 0 ? "cantrip" : s.per === -1 ? "will" : s.per > 0 ? "day" : "slot";
      spells.push({
        name: entry.name,
        level: entry.level,
        meta: metaOf(quick ? { ...entry, castingTime: quickTime(quick, entry.castingTime) } : entry, reachFor(sheet, entry)),
        castingTime: quick ? quickTime(quick, entry.castingTime) : isFamiliarSpell(entry.name) ? familiarTime(cls, entry.castingTime) : entry.castingTime,
        section: entry.section,
        concentration: entry.concentration && !shaperBy(entry.name, sheet)?.plain,
        freeFrom: concentrationFreeFrom(entry),
        ritual: entry.ritual,
        how,
        left: how === "day" ? Math.max(0, s.per - (state.used[entry.name.toLowerCase()] ?? 0)) : 0,
        asLevel: how === "will" || how === "day" ? s.asLevel || entry.level : 0,
        ...(how === "slot" ? freeView(freeOf(sheet, s, shaped), state.used[entry.name.toLowerCase()] ?? 0, giftNow(counted, entry), mine) : {}),
        ...(how === "will" && mine ? { onSelf: mine.feature } : {}),
        effect: effectOf(entry),
        ...farOf(entry, reachFor(sheet, entry)),
        ...goingOf(entry, personId, state.holding),
        ...(s.ability ? { own: ownNumbers(sheet, s.ability) } : {}),
        ...keepsOf(entry, person.name),
        ...(needsSight(entry.name) ? { sees: true as const } : {}),
        ...shotsView(entry),
        ...heldView(entry),
        ...formsView(entry, cls),
        ...wordView(entry),
        ...shapeView(world, storyId, person, entry.name),
        ...endsView(entry),
        ...spareView(entry),
        ...weaponView(entry, weapons),
        ...heatView(entry, metal),
        ...stormView(world, storyId, personId, entry, state.holding),
        ...beadView(entry),
        ...powerView(entry, worn),
        ...wayView(cls && statesOf(cls).some((p) => p.own) ? wayNow(world, storyId, person, entry) : null),
        ...reactView(setOffNow(world, storyId, person, entry.name)),
        ...(purse && how === "slot" ? pointsView(purse, entry) : {}),
        ...unfitView(metaView, entry, casting.level),
        ...(quick ? { quick: quickView(quick, quickSpent) } : {}),
        ...(s.coven ? { coven: true as const } : {}),
        ...(shaped && notInForm(entry, person.name, sheet) ? { barred: notInForm(entry, person.name, sheet) } : quick && quickWhy(quick, quickSpent) ? { barred: quickWhy(quick, quickSpent), reacts: undefined } : how === "will" && mine?.why ? { barred: mine.why } : s.coven && coven ? { barred: coven } : lacks(entry, quick?.still === true, s.coven !== undefined)),
      });
    }
    /** A spell that is not one of those on their sheet, as it is cast all the same. */
    const beside = (entry: SpellEntry, more: Pick<SpellView, "how"> & Partial<SpellView>): SpellView => ({
      name: entry.name,
      level: entry.level,
      meta: metaOf(entry, reachFor(sheet, entry)),
      castingTime: entry.castingTime,
      section: entry.section,
      concentration: entry.concentration && !shaperBy(entry.name, sheet)?.plain,
      freeFrom: concentrationFreeFrom(entry),
      ritual: entry.ritual,
      left: 0,
      asLevel: 0,
      effect: effectOf(entry),
      ...farOf(entry, reachFor(sheet, entry)),
      ...goingOf(entry, personId, state.holding),
      ...keepsOf(entry, person.name),
      ...(needsSight(entry.name) ? { sees: true as const } : {}),
      ...shotsView(entry),
      ...heldView(entry),
      ...formsView(entry, cls),
      ...wordView(entry),
      ...shapeView(world, storyId, person, entry.name),
      ...endsView(entry),
      ...spareView(entry),
      ...weaponView(entry, weapons),
      ...heatView(entry, metal),
      ...stormView(world, storyId, personId, entry, state.holding),
        ...beadView(entry),
        ...powerView(entry, worn),
      ...more,
    });
    for (const entry of ritualsOfBook(sheet)) {
      const why = shaped ? notInForm(entry, person.name, sheet) : "";
      const { ability } = ofTheirs(sheet, "wizard", "int");
      spells.push(beside(entry, { ...(ability ? { own: ownNumbers(sheet, ability) } : {}), how: "slot", ...(why ? { barred: why } : lacks(entry)), bookOnly: true }));
    }
    // What Divine Intervention cast and is not on their sheet (docs/rulebook.md R151): there to be rolled again for as
    // long as it lasts, or cast at somebody else in the turn a ward turned it from the first.
    const gods = ofTheirs(sheet, "cleric", "wis").ability;
    const ofCleric = gods ? { own: ownNumbers(sheet, gods) } : {};
    for (const { entry, lent } of lentNow(world, storyId, personId, events, state.holding)) {
      if (!spells.some((s) => s.name === entry.name)) spells.push(beside(entry, { ...ofCleric, how: "will", asLevel: entry.level, lent }));
    }
    const divine = counted?.resources.some((x) => x.id === DIVINE) && divineWaits(counted.state.spent) === 0 ? divineSpells(levelIn(counted.cls, "cleric"), allSpells()).map((e) => beside(e, { ...ofCleric, how: e.level === 0 ? "cantrip" : "will", asLevel: e.level, castingTime: "Action", ritual: false })) : [];
    spells.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    const ends = endable(lasting, personId, spanNow(lasting, personId));
    out.push({
      personId,
      name: person.name,
      ability: casting.ability,
      level: casting.level,
      modifier: abilityModifier(sheet.scores[casting.ability]),
      dc: spellSaveDc(sheet, casting) + (isOn(world, storyId, personId, "innate-sorcery") ? 1 : 0),
      bonus: spellAttackBonus(sheet, casting),
      slots: slotsLeft(casting, state),
      holding: state.holding,
      ...(heldOn ? { on: [...heldOn.on] } : {}),
      ...(ends.length > 0 ? { ends } : {}),
      ...(lasting.some((g) => g.what === "cudgel" && g.personId === personId) ? { cudgel: true as const } : {}),
      ...(lasting.some((g) => g.what === "favored" && g.personId === personId) ? { favored: true as const } : {}),
      spells,
      ...(divine.length > 0 ? { divine } : {}),
      ...(ownTurns(cls) ? { turns: ownTurns(cls)!.kind } : {}),
      ...(mayOverchannel(classStateOf(sheet)) ? { overchannel: usesNow(world, storyId, personId)?.state.spent.overchannel ?? 0 } : {}),
      ...(metaView ? { meta: metaView } : {}),
      ...(barred ? { barred } : {}),
    });
  }
  return out;
}

const wayView = (way: ReturnType<typeof wayNow>): Pick<SpellView, "way"> => (way ? { way } : {});

/** Whether the Call Lightning they hold was cast in a storm (docs/rulebook.md R272). */
const heldStorm = (world: WorldDb, storyId: number, personId: number): boolean => linesNow(world, storyId).findLast((l) => l.cast?.personId === personId && l.cast.spell === CALL_LIGHTNING && l.cast.how !== "again")?.cast?.storm === true;
const stormView = (world: WorldDb, storyId: number, personId: number, entry: SpellEntry, holding: string): Pick<SpellView, "storm"> => {
  if (entry.name !== CALL_LIGHTNING) return {};
  if (holding === entry.name) return { storm: heldStorm(world, storyId, personId) };
  const sky = skyNow(world, storyId);
  return sky === "roof" ? {} : { storm: sky === "storm" };
};

/** A Reaction spell (docs/rulebook.md R148): the way it is cast now that something has set it off, or why it waits. */
const reactView = (set: ReturnType<typeof setOffNow>): Pick<SpellView, "way" | "barred" | "reacts"> => (!set ? {} : set.way ? { way: set.way } : { barred: set.why, reacts: true });

/** What Metamagic asks about a spell: `effect` is what the app rolls for this casting of it. */
function metaSpellOf(entry: SpellEntry, effect: SpellEffect | null, casterLevel: number): MetaSpell {
  return {
    name: entry.name,
    level: entry.level,
    castingTime: entry.castingTime,
    range: entry.range,
    duration: entry.duration,
    concentration: entry.concentration,
    save: !!effect?.save,
    kinds: effect ? effectDice(effect, { above: 0, casterLevel, modifier: 0 }).damage.map((p) => p.kind) : [],
    grows: growsWith(entry.scaling),
  };
}

/** A Sorcerer's Metamagic for the play screen: their options, what they have to pay with, and how many one spell takes now. */
function metaViewOf(world: WorldDb, storyId: number, personId: number, cls: ClassState | null, charisma: number): MetaView | null {
  const options = metaOptions(cls);
  if (!cls || options.length === 0) return null;
  const uses = usesNow(world, storyId, personId);
  const hits = hitsOf(world, storyId);
  const now = { level: levelIn(cls, "sorcerer"), innate: isOn(world, storyId, personId, "innate-sorcery"), freeUsed: hits.casts(personId).some((c) => c.free) };
  return {
    options: options.map((m) => ({ id: m.id, name: m.name, cost: m.cost, does: m.does })),
    points: uses ? (leftOf(uses.resources, uses.state)["sorcery-points"] ?? 0) : 0,
    most: metaMost(now),
    ...(metaFree(now) ? { free: true as const } : {}),
    careful: metaCount(charisma),
  };
}

/** Why each of a caster's options cannot change one spell, by the option's id. */
function unfitView(meta: MetaView | null, entry: SpellEntry, casterLevel: number): Pick<SpellView, "unfit"> {
  if (!meta) return {};
  const read = effectOf(entry);
  const spell = metaSpellOf(entry, read?.when === "cast" ? read : null, casterLevel);
  const unfit = Object.fromEntries(meta.options.map((m) => [m.id, metaUnfit(m.id, spell)] as const).filter(([, why]) => why !== ""));
  return Object.keys(unfit).length > 0 ? { unfit } : {};
}

/** A saving throw's lean with Heightened Spell's Disadvantage on it, for its one target. */
const harderFor = <T extends { worse: string[] }>(lean: T, spell: string): T => (spell ? { ...lean, worse: [...lean.worse, META_WORDS.harder(spell)] } : lean);

/** Charm Person and Charm Monster: "It does so with Advantage if you or your allies are fighting it." */
const foughtFor = <T extends { better: string[] }>(lean: T, why: string): T => (why ? { ...lean, better: [...lean.better, why] } : lean);
/** What that Advantage says beside the roll. */
export const foughtWhy = (spell: string, caster: string): string => `${spell}: Advantage, since ${caster}'s side is fighting them.`;
/** Shatter: "A Construct has Disadvantage on the save." What the spell's own words make worse for one kind of creature. */
const worseFor = <T extends { worse: string[] }>(lean: T, why: string): T => (why ? { ...lean, worse: [...lean.worse, why] } : lean);
/** Ensnaring Strike: "A Large or larger creature has Advantage on this save." */
export const LARGE_WHY = "Ensnaring Strike: Advantage for a Large or larger creature.";

/**
 * What a spell leaves, with its time doubled (classes/sorcerer/metamagic-options/extended-spell: "double its duration
 * to a maximum duration of 24 hours"): lasting the fight where it lasted a minute, and twice its minutes where it
 * says them.
 */
const longer = (leaves: readonly Leaves[]): Leaves[] =>
  leaves.map((l) => ({ ...l, ...(l.until === "minute" ? { until: "fight" as const } : {}), ...(l.minutes !== undefined ? { minutes: Math.min(l.minutes * 2, 24 * 60) } : {}), ...(l.then ? { then: longer(l.then) } : {}) }));
function pointsView(purse: NonNullable<ReturnType<typeof purseNow>>, entry: SpellEntry): Pick<SpellView, "points"> {
  const by = ownPoints(purse.cls, entry.name);
  return by ? { points: { cost: entry.level, name: resourcesOf(purse.cls).find((r) => r.id === by.id)?.name ?? by.id, left: purse.purse.left[by.id] ?? 0 } } : {};
}

/** Of somebody with more than one class, the class a spell that is not on their sheet comes of, and its ability where the sheet's own is another. */
const ofTheirs = (sheet: Sheet, key: ClassKey, ability: Ability): Pick<SheetSpell, "of" | "ability"> => (isMulti(sheet.character) ? { of: [key], ...(sheet.casting?.ability === ability ? {} : { ability }) } : {});

/** The numbers of a spell cast with an ability of its own: one a species or a feat gives. */
const ownNumbers = (sheet: Sheet, ability: Ability): NonNullable<SpellView["own"]> => ({
  ability,
  dc: spellSaveDc(sheet, { ability, dc: null }),
  bonus: spellAttackBonus(sheet, { ability, attack: null }),
  modifier: abilityModifier(sheet.scores[ability]),
});

/**
 * What the play screen needs: Light's, Hit Points, the fight, and everyone's spellcasting, with what a spell left on
 * anyone by the minute, a curse that is there until it is lifted, and the Armor Class everyone has for it now.
 */
export function playViewSpells(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewFight(world, storyId);
  if (!view || view.mode !== "full") return view;
  const events = useEvents(world, storyId);
  // A base Armor Class is said with the Dexterity modifier as it is now, on a line from before it was kept as well.
  // And what acid and rust left of somebody's things, whichever fight it was in: one that is gone is told until they have another.
  const lasting = lastingNow(world, storyId)
    .filter((g) => g.minutes !== undefined || (g.lasts && g.what !== "hp-max") || (g.what === "eaten" && !(allEaten(g) && hasAnother(world, storyId, g.personId, g.word ?? ""))))
    .map((g) => (g.what === "ac-base" ? { ...g, dex: abilityModifier(sheetIn(world, storyId, g.personId, events).scores.dex) } : g));
  const acNow: Record<number, number> = {};
  for (const s of view.standing ?? []) acNow[s.personId] = vitalsNow(world, storyId, s.personId, events).ac;
  const hide = hideView(world, storyId);
  const search = view.fight ? searchView(world, storyId, view.fight.turn) : undefined;
  const casting = castingView(world, storyId);
  const ready = view.fight?.fighters.find((f) => f.personId === view.fight!.turn)?.side === "with" ? readyView(world, storyId, view.fight.turn, casting) : undefined;
  const readied = view.fight ? [...readiedNow(world, storyId).values()] : [];
  return { ...view, casting, lasting, acNow, ...(hide ? { hide } : {}), ...(search ? { search } : {}), ...(ready ? { ready } : {}), ...(readied.length > 0 ? { readied } : {}) };
}

// ---- one casting ---------------------------------------------------------------------

/**
 * Cast one spell from someone's sheet, or let go of the one they are
 * concentrating on. The result goes into the story as a dice line, belongs to
 * the next reply, and comes off with Undo like any other roll.
 */
/** The dice lines the narrator has not told of yet, in the scene that is on, oldest first. */
function untoldLines(world: WorldDb, storyId: number): DiceRoll[] {
  const lines: DiceRoll[] = [];
  for (const m of world.pendingEvents(storyId)) {
    if (m.kind === "scene") lines.length = 0;
    if (m.kind === "dice" && m.data) lines.push(JSON.parse(m.data) as DiceRoll);
  }
  return lines;
}

/** How a spell is cast, beside what was asked for. */
export interface CastOpts {
  writing: boolean;
  /** It answers what the app has stopped at (answer.ts), which is what sets a Reaction spell off. */
  answering?: true;
  /** The spell is made again as it was, with a Reaction's answer in it: at whom, and which of the spell's rolls at them (R148). */
  again?: { answer: HitAnswer; at: number; roll: number; /** Whom each of its rolls is at, in order, where one of them has another target now. */ order?: number[] };
  /** The bead of a Delayed Blast Fireball explodes by itself (bead.ts): nobody casts anything. `held`: its spell still is, and ends with it. */
  bursts?: { held: boolean };
  /** It is cast with the Ready action: nothing comes of it yet, and its energy is held for what this says, by the level it is cast at (ready.ts; docs/rulebook.md R215). */
  readies?: (slot: number) => Readied;
  /** What a readied spell waited for has happened. It is cast already, at this level: letting go of it takes the Reaction and nothing else. */
  releases?: { slot: number; why: string };
}

export function castSpell(world: WorldDb, storyId: number, raw: unknown, opts: CastOpts): DiceRoll {
  // Whoever was ready for what was done last does it before anything else happens (ready.ts). What answers that same
  // deed with a Reaction comes first.
  if (!opts.writing && !opts.answering && !opts.again && !opts.bursts && !opts.releases && !opts.readies && readiedNow(world, storyId).size > 0) settleReady(world, storyId);
  // Find Familiar writes more than its line: the familiar itself, its sheet and its coming into the scene. They stand or fall together.
  const spell = raw && typeof raw === "object" ? (raw as Record<string, unknown>).spell : undefined;
  return typeof spell === "string" && isFamiliarSpell(spell) ? world.db.transaction(() => castOnce(world, storyId, raw, opts)) : castOnce(world, storyId, raw, opts);
}

/**
 * A spell as the story tells of it: what is going on already strikes again, and one that is only taken in hand is cast
 * and then turned on whoever it is told to be for (docs/rulebook.md R246). Both together, or neither.
 */
export function castAndStrike(world: WorldDb, storyId: number, r: CastRequest, opts: CastOpts): DiceRoll {
  const entry = spellNamed(r.spell);
  const goes = entry && r.plain !== true && (r.targets?.length ?? 0) > 0 ? goesOn(entry.name) : undefined;
  if (!entry || !goes) return castSpell(world, storyId, r, opts);
  const going = entry.concentration ? castingOf(spellEvents(world, storyId), r.personId).holding === entry.name : lastingNow(world, storyId).some((g) => g.by === r.personId && fireInHand(g) && g.source === entry.name);
  const again: CastRequest = { personId: r.personId, spell: r.spell, targets: r.targets!, again: true };
  if (going) return castSpell(world, storyId, again, opts);
  if (!goes.waits) return castSpell(world, storyId, r, opts);
  return world.db.transaction(() => {
    castSpell(world, storyId, { ...r, targets: [] }, opts);
    return castSpell(world, storyId, again, opts);
  });
}

function castOnce(world: WorldDb, storyId: number, raw: unknown, opts: CastOpts): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const caster = world.getPerson(id(r.personId));
  if (!scene || !caster) throw new UserError("Say who casts the spell.", 404);
  const here = sceneIds(world, storyId);
  if (!here.includes(caster.id)) throw new UserError(`${caster.name} is not in the scene.`);
  const sheet = selfIn(world, storyId, caster.id);
  const casting = sheet.casting;
  if (!casting) throw new UserError(`${caster.name} has no spellcasting on their sheet. A class that casts spells brings it: their sheet opens from their own page under Characters.`);

  const events = bookEvents(world, storyId);
  const spellsSoFar = spellEvents(world, storyId);
  const state = castingOf(spellsSoFar, caster.id);
  const own = standingNow(world, storyId, caster.id, events);
  const write = (text: string, made: DiceRoll): DiceRoll => {
    // A readied spell that is let go of needs no more holding, unless it asks for Concentration of its own from here on.
    const roll: DiceRoll = opts.releases ? { ...made, fires: caster.id, ...(made.cast?.concentration ? {} : { stops: [caster.id, ...(made.stops ?? [])] }) } : made;
    wrote = writeRoll(world, { storyId, sceneId: scene.id, text, data: roll }).id;
    return roll;
  };
  /** The line's own number in the story, once it is written. */
  let wrote = 0;

  if (r.stop === true) {
    if (!state.holding) throw new UserError(`${caster.name} is not concentrating on a spell.`, 409);
    const held: Held = { personId: caster.id, who: caster.name, spell: state.holding, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] };
    return write(heldLine(held), { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, held });
  }

  // spells/casting-spells/duration: "you can dismiss it (no action required) if you don't have the Incapacitated condition."
  if (typeof r.dismiss === "string" && r.dismiss !== "") {
    const on = lastingNow(world, storyId);
    const spell = endable(on, caster.id, spanNow(on, caster.id)).find((n) => plainName(n) === plainName(r.dismiss as string));
    if (!spell) throw new UserError(`${caster.name} has no spell of that name going that they could end.`, 409);
    const still = own.state !== "up" ? "Unconscious" : countedConditions(world, storyId, caster.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
    if (still) throw new UserError(`${still.trim()}: ${caster.name} cannot end a spell before its time.`, 409);
    const tell = { who: "", you: "", says: dismissSays(caster.name, spell) };
    const lifts = on.filter((g) => g.by === caster.id && g.cast && g.source === spell).map((g) => ({ personId: g.personId, what: g.what, by: g.by, source: g.source }));
    return write(tellLine(tell), { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, lifts });
  }

  const itself = opts.bursts !== undefined;
  if (!itself && own.state === "dead") throw new UserError(`${caster.name} is dead, and casts nothing.`, 409);
  if (!itself && own.state !== "up") throw new UserError(`${caster.name} is down, and casts nothing.`, 409);
  const names = (personId: number): string[] => countedConditions(world, storyId, personId).map((c) => c.name);
  // rules-glossary/rules-definitions/incapacitated: no action, Bonus Action or Reaction, so no spell either.
  const stuck = names(caster.id).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck && !itself) throw new UserError(`${stuck.trim()}: ${caster.name} cannot cast a spell.`, 409);
  // From inside somebody nobody goes anywhere else: a ghost leaves the body first (docs/rulebook.md R276).
  const body = itself ? undefined : bodyOf(lastingNow(world, storyId), caster.id);
  const limp = body ? limpWhy(world, storyId, caster.id) || (GOES_AWAY.includes(spellNamed(r.spell as string)?.name ?? "") ? leaveFirst(caster.name, body.who) : "") : "";
  if (limp) throw new UserError(limp, 409);
  // Rolling again what a spell cast before still does is no casting.
  const barred = r.again === true ? "" : noCasting(world, storyId, caster, sheet);
  if (barred) throw new UserError(barred, 409);

  const wanted = typeof r.spell === "string" ? r.spell : "";
  const entry = spellNamed(wanted);
  const prepared = entry ? casting.spells.find((s) => s.name.toLowerCase() === entry.name.toLowerCase()) : undefined;
  // Ritual Adept: a Ritual in a Wizard's spellbook needs no preparing, and is cast no other way while it is not prepared.
  const fromBook = !!entry && !prepared && ritualsOfBook(sheet).some((e) => e.name === entry.name);
  if (fromBook && r.again !== true && (r.ritual !== true || r.points === true || r.free === true)) {
    throw new UserError(`${entry.name} is in ${caster.name}'s spellbook and not prepared. Ritual Adept casts it as a Ritual, straight from the book; any other way it has to be prepared first.`, 409);
  }
  // Divine Intervention (docs/rulebook.md R151): a Cleric spell of their god's, on their sheet or not.
  const divine = r.divine === true && r.again !== true && !!entry;
  if (divine) {
    const uses = usesNow(world, storyId, caster.id);
    if (!uses?.resources.some((x) => x.id === DIVINE)) throw new UserError(`${caster.name} has no Divine Intervention. A Cleric has it from level 10.`);
    const waits = divineWaits(uses.state.spent);
    if (waits > 0) throw new UserError(`${caster.name} has called on Divine Intervention already. It comes back with ${waits === 1 ? "a Long Rest" : `${waits} more Long Rests`}.`, 409);
    const wrong = notDivine(entry, levelIn(uses.cls, "cleric"));
    if (wrong) throw new UserError(wrong);
  }
  // A spell a ward turned from somebody (docs/rulebook.md R102), cast next at somebody it was not turned from: "choose a
  // new target". It is the same casting, so it takes no spell slot and nothing more of the turn.
  const turnNow = turnLeftNow(world, storyId, caster.id);
  const aimedAt = Array.isArray(r.targets) ? r.targets.map(id) : [];
  const reaim = !divine && entry && turnNow?.mine && aimedAt.length > 0 && reaimed(turnNow.left, "spell", entry.name, aimedAt) ? turnNow.left.turned : undefined;
  // One that was cast that way is theirs for as long as it lasts, though it is not on their sheet.
  const lent = !!entry && !prepared && !fromBook && (r.again === true || !!reaim) && lentNow(world, storyId, caster.id, spellsSoFar, state.holding).some((x) => x.entry.name === entry.name);
  const known: SheetSpell | undefined = divine || lent ? { name: entry!.name, per: 0, asLevel: 0, ...ofTheirs(sheet, "cleric", "wis") } : (prepared ?? (fromBook || itself ? { name: entry!.name, per: 0, asLevel: 0, ...(fromBook ? ofTheirs(sheet, "wizard", "int") : {}) } : undefined));
  if (!entry || !known) throw new UserError(`${caster.name} does not have that spell. Their spells are on their sheet, which opens from their own page under Characters.`);
  const notThis = r.again === true || !isOn(world, storyId, caster.id, "wild-shape") ? "" : notInForm(entry, caster.name, sheet);
  if (notThis) throw new UserError(notThis, 409);
  // Find Familiar: "a spirit that takes an animal form you choose". The form is said with the casting, among those
  // the caster may choose, and Pact of the Chain makes the casting a Magic action (src/shared/rulebook-familiar.ts).
  const calls = r.again !== true && isFamiliarSpell(entry.name);
  const form = calls ? formAsked(classStateOf(sheet), r.choice) : undefined;
  if (calls && !form) throw new UserError(`Say which form ${caster.name}'s familiar takes.`);
  // "As part of the same action, you cast that spell": whatever its own casting time is, it takes that one Magic action.
  // A stat block's Bonus Action casts a spell as one, whatever the spell itself takes (docs/rulebook.md R228).
  const quick = r.again === true || divine || lent ? undefined : quickFor(world, caster.id, known);
  if (quick && !opts.releases) {
    const spent = quickWhy(quick, quickUsed(world, storyId, caster.id));
    if (spent) throw new UserError(spent, 409);
  }
  if (known.coven && r.again !== true && !opts.releases) {
    const alone = covenWhy(world, storyId, caster);
    if (alone) throw new UserError(alone, 409);
  }
  const castTime = quick ? quickTime(quick, entry.castingTime) : divine ? "Action" : calls ? familiarTime(classStateOf(sheet), entry.castingTime) : entry.castingTime;

  // What a spell of the world's own does, by its file (docs/rulebook.md R200).
  const its = r.plain === true ? undefined : ownDoes(entry.name);
  // What the casting takes of their voice, their hands and their belongings (docs/rulebook.md R267 to R269). A spell
  // that is let go of, rolled again or turned to somebody else was cast before, and took it then.
  const held = r.again === true || opts.releases || itself || reaim ? null : partsOf(world, storyId, caster, sheet);
  const casts: Casts = { targets: aimedAt.length, subtle: Array.isArray(r.meta) && r.meta.includes("subtle-spell"), bare: quick?.still === true, given: divine || known.coven !== undefined };
  const lacks = held?.why(entry, casts) ?? "";
  if (lacks) throw new UserError(lacks, 409);
  const things = held?.things(entry, casts);

  // How it is paid for.
  const asked = r.slot === undefined || r.slot === null ? 0 : id(r.slot);
  if (!(asked >= 0 && asked <= 9)) throw new UserError("A spell slot has a level from 1 to 9.");
  let how: CastHow;
  let slot = 0;
  // An invocation that casts it on themselves without a spell slot, and whether this casting is that one.
  const mine = quick || divine || lent || fromBook ? undefined : selfGift(world, storyId, caster.id, sheet, entry);
  /** Another casting without a spell slot is left for it, which is for anybody. */
  const elsewhere = (): boolean => freeOf(sheet, known, isOn(world, storyId, caster.id, "wild-shape")) > (state.used[entry.name.toLowerCase()] ?? 0) || (giftNow(usesNow(world, storyId, caster.id), entry)?.left ?? 0) > 0;
  const alone = aimedAt.length > 0 && aimedAt.every((t) => t === caster.id);
  const onSelf = !!mine && r.again !== true && !reaim && (known.per === -1 || (known.per === 0 && r.free === true && !opts.releases && ((alone && !mine.why) || !elsewhere())));
  if (onSelf && mine.why && !opts.releases) throw new UserError(mine.why, 409);
  // What a subclass of the world's own does to the casting, kept beside it: what it spent, and what goes once a turn.
  const owns: OwnDone = { personId: caster.id, who: caster.name, spent: [], done: [] };
  // A Reaction spell waits for what sets it off, on their own turn as on any other (docs/rulebook.md R148).
  const reacts = opts.answering ? undefined : reactionSpell(entry.name);
  if (reacts && r.again === true) throw new UserError(`${entry.name} is over as soon as it has answered, and there is nothing of it to roll again.`, 409);
  const setOff = opts.answering && reactionSpell(entry.name)?.on !== "hurt" ? null : setOffNow(world, storyId, caster, entry.name);
  if (setOff?.why) throw new UserError(setOff.why, 409);
  const way = r.again === true || r.ritual === true || divine || opts.readies || opts.releases ? null : (setOff?.way ?? wayNow(world, storyId, caster, entry));
  /** The casting a spell rolled again was cast with. */
  let earlier: Extract<SpellEvent, { type: "cast" }> | undefined;
  // The bead of a Delayed Blast Fireball that has not exploded yet, which rolling the spell again is (docs/rulebook.md R154).
  const bead = r.again === true && isBead(entry.name) ? beadOf(world, storyId, caster.id) : undefined;
  const beadHeld = bead ? (opts.bursts?.held ?? state.holding === BEAD) : false;
  if (r.again === true) {
    const before = [...spellsSoFar].reverse().find((e) => e.type === "cast" && e.personId === caster.id && e.how !== "again" && e.spell === entry.name);
    if (before?.type === "cast") earlier = before;
    if (!before || before.type !== "cast") throw new UserError(`${caster.name} has not cast ${entry.name} in this story, so there is nothing of it to roll again.`, 409);
    // rules-glossary/rules-definitions/concentration: "If the effect's creator loses Concentration, the effect ends", so
    // there is nothing left of it to roll. Only a spell that does its work as it ends (Delayed Blast Fireball) still has its roll.
    if (before.concentration && state.holding !== entry.name && effectOf(entry)?.when !== "end") {
      throw new UserError(`${caster.name} is no longer concentrating on ${entry.name}, so it has ended. It has to be cast again.`, 409);
    }
    if (goesOn(entry.name)?.waits && !lastingNow(world, storyId).some((g) => g.by === caster.id && fireInHand(g) && g.source === entry.name)) throw new UserError(goneOut(caster.name, entry.name), 409);
    if (isBead(entry.name) && !bead) throw new UserError(`The bead of ${caster.name}'s ${BEAD} has exploded already. It has to be cast again.`, 409);
    how = "again";
    slot = bead?.slot ?? before.slot;
  } else if (divine) {
    how = entry.level === 0 ? "cantrip" : "will";
    slot = entry.level;
  } else if (entry.level === 0) {
    how = "cantrip";
  } else if (opts.releases) {
    // What it is cast with was spent as it was readied.
    how = "will";
    slot = opts.releases.slot;
  } else if (reaim) {
    how = "will";
    slot = reaim.slot ?? entry.level;
  } else if (known.per === -1) {
    how = "will";
    slot = known.asLevel || entry.level;
  } else if (known.per > 0) {
    const used = state.used[entry.name.toLowerCase()] ?? 0;
    if (used >= known.per) {
      throw new UserError(`${caster.name} has cast ${entry.name} ${known.per === 1 ? "once" : `${known.per} times`} today already. It comes back with a Long Rest.`, 409);
    }
    how = "day";
    slot = known.asLevel || entry.level;
  } else if (way?.free) {
    how = "will";
    slot = entry.level;
  } else if (r.points === true) {
    const purse = purseNow(world, storyId, caster.id);
    const by = purse ? ownPoints(purse.cls, entry.name) : undefined;
    if (!purse || !by) throw new UserError(`${caster.name} has nothing but a spell slot to cast ${entry.name} with.`);
    if ((purse.purse.left[by.id] ?? 0) < entry.level) throw new UserError(`${entry.name} takes ${entry.level} of ${resourcesOf(purse.cls).find((x) => x.id === by.id)?.name ?? by.id}, and ${caster.name} has fewer left.`, 409);
    how = "will";
    slot = entry.level;
    owns.spent.push({ id: by.id, by: entry.level });
    owns.done.push({ id: "own-points", name: by.feature, says: `${by.feature}: ${entry.level} spent, and no spell slot.` });
  } else if (onSelf) {
    how = "will";
    slot = entry.level;
  } else if (r.free === true) {
    // "You can cast it without expending a spell slot, but you must finish a Long Rest before you can cast it in this way again."
    const free = freeOf(sheet, known, isOn(world, storyId, caster.id, "wild-shape"));
    const gift = giftNow(usesNow(world, storyId, caster.id), entry);
    if (free <= 0 && !gift) throw new UserError(`${caster.name} has no way to cast ${entry.name} without a spell slot.`);
    const usedUp = (state.used[entry.name.toLowerCase()] ?? 0) >= free;
    if (usedUp && gift) {
      if (gift.left <= 0) throw new UserError(`${caster.name} has had the casting without a spell slot that ${gift.feature} gives. That comes back with ${gift.back}; a spell slot still casts it.`, 409);
      owns.spent.push({ id: gift.id, by: 1 });
      owns.done.push({ id: gift.id, name: gift.feature, says: `${gift.feature}: no spell slot. That comes back with ${gift.back}.` });
    } else if (usedUp) {
      throw new UserError(`${caster.name} has cast ${entry.name} without a spell slot ${free === 1 ? "once" : `${free} times`} already. That comes back with a Long Rest; a spell slot still casts it.`, 409);
    }
    // Counted with the feature, it is none of the castings the spell itself has for the day.
    how = usedUp ? "will" : "day";
    slot = entry.level;
  } else if (r.ritual === true) {
    if (!entry.ritual) throw new UserError(`${entry.name} cannot be cast as a Ritual.`);
    how = "ritual";
    slot = entry.level;
  } else {
    const picked = pickSlot(casting, state, entry.level, asked);
    if ("problem" in picked) throw new UserError(`${caster.name}: ${picked.problem.replace(/^They have/, "they have")}`, 409);
    how = picked.pact ? "pact" : "slot";
    slot = picked.level;
  }

  // A spell cast as a blow lands goes with that blow (src/shared/rulebook-on-hit.ts; docs/rulebook.md R134): "Bonus
  // Action, which you take immediately after hitting a target with a Melee weapon or an Unarmed Strike"
  // (spells/spell-descriptions/divine-smite). In a fight the moment lasts until its caster does anything else or the
  // turn passes; outside one, until the narrator has told of the hit. Cast with nothing rolled, the app asks nothing.
  const goesWith = r.plain === true || how === "again" || reaim ? undefined : onHit(entry.name);
  let struckNow: Hit | undefined;
  /** What the blow it goes with did to whoever it struck, for a spell whose damage takes the place of it. */
  let blowTook = 0;
  if (goesWith) {
    const sceneLines = linesNow(world, storyId);
    const found = hitFor(turnDone(sceneLines, caster.id) !== null ? sceneLines : untoldLines(world, storyId), caster.id);
    if ("none" in found && found.missed && its?.onHit?.orMiss) {
      const wrong = wrongHit(entry.name, goesWith, caster.name, found.missed);
      if (wrong) throw new UserError(wrong, 409);
      struckNow = found.missed;
    } else if ("none" in found) throw new UserError(noHitWhy(entry.name, caster.name, found.none), 409);
    else {
      const wrong = wrongHit(entry.name, goesWith, caster.name, found.hit);
      if (wrong) throw new UserError(wrong, 409);
      struckNow = found.hit;
      blowTook = found.took ?? 0;
    }
  }

  const read = r.plain === true ? null : its && how === "again" ? ownEffect(its.again?.effect ?? (its.leaves?.steers ? its.effect : undefined)) : effectOf(entry);
  // An area that stays where it was cast (src/shared/rulebook-area.ts): in a fight its saving throw is asked of whoever
  // starts a turn there, which the app rolls as that turn begins (area.ts), and nobody makes it at the casting.
  const stays = r.plain !== true && spellLeaves(entry.name)?.area === true && turnDone(linesNow(world, storyId), caster.id) !== null;
  // What it asks of whoever stays in it: as their turn begins there (Web), or as it ends (Spirit Guardians).
  const staysAsks = stays ? spellLeaves(entry.name)?.leaves.find((l) => l.what === "within" && l.enters) : undefined;
  // One that hurts whoever travels in it (Spike Growth; docs/rulebook.md R119).
  const staysWalks = stays ? spellLeaves(entry.name)?.leaves.find((l) => l.what === "within" && l.walks) : undefined;
  if (stays && how === "again") throw new UserError(noAgain(entry.name, staysAsks?.enters?.when === "end" ? "end" : "start"), 409);
  // Grease: its saving throw is made at the casting, and again by whoever ends a turn in it, which the app rolls then.
  const standsIn = r.plain !== true && turnDone(linesNow(world, storyId), caster.id) !== null ? spellLeaves(entry.name)?.stands?.find((s) => s.what === "within" && s.enters) : undefined;
  // Moonbeam: "you can take a Magic action on later turns to move the Cylinder up to 60 feet." Rolled again in a
  // fight, the spell is that move, and its saving throw is that of whoever "the spell's area moves into" the space of.
  const steering = !!standsIn && how === "again" && spellLeaves(entry.name)?.steers === true;
  if (standsIn && how === "again" && !steering) throw new UserError(noAgain(entry.name, "end"), 409);
  // One that goes on and strikes again with a later action (docs/rulebook.md R246).
  const goes = r.plain === true ? undefined : goesOn(entry.name);
  const goesAgain = how === "again" ? goes : undefined;
  // A saving throw the spell asks for later is not made at the casting.
  // Phantasmal Force rolled again is the illusion's own damage, with no saving throw (src/shared/rulebook-phantasm.ts).
  const strikes = r.plain !== true && how === "again" && isPhantasm(entry.name);
  // Flaming Sphere: nobody makes its saving throw as it is made, and when it is rolled whoever's space it comes into does.
  const rolls = standsIn ? spellArea(entry.name)?.rolls !== undefined : false;
  const effect = stays || (rolls && !steering) ? null : strikes ? PHANTASM_EFFECT : how === "again" || read?.when === "cast" ? read : null;
  // What a spell does that goes by the Hit Points somebody has, or gives them all back (src/shared/rulebook-power.ts).
  const power = r.plain === true || how === "again" ? undefined : powerOf(entry.name);
  // Hex and Hunter's Mark: "If the target drops to 0 Hit Points before this spell ends, you can take a Bonus Action"
  // to put it on a new creature. That is no new casting, and nothing is rolled for it.
  const moving = how === "again" && !effect && r.plain !== true && isMark(entry.name);
  if (how === "again" && !effect && !moving && !(its?.again || steering)) throw new UserError(`The app rolls nothing for ${entry.name}, so there is nothing to roll again.`);

  // Compulsion's Bonus Action points a way, and asks no saving throw: it has a button of its own (mind.ts).
  if (how === "again" && r.plain !== true && entry.name === COMPULSION && turnDone(linesNow(world, storyId), caster.id) !== null) throw new UserError(`${COMPULSION} is cast already. Say which way they go, for a Bonus Action; the app rolls their saving throws as they have gone.`, 409);

  const stance = stanceNow(world, storyId);
  const reckless = hitsOf(world, storyId);

  // A Sorcerer's Metamagic on this casting (src/shared/rulebook-metamagic.ts): what was asked for, held to its rules.
  const metaAsked = Array.isArray(r.meta) ? r.meta.filter((x): x is string => typeof x === "string") : [];
  let meta: MetaPlan = { ids: [], costs: {}, total: 0 };
  if (metaAsked.length > 0) {
    if (how === "again") throw new UserError(`Metamagic changes a spell as it is cast, and ${entry.name} is cast already.`);
    const sorcerer = classStateOf(sheet);
    const uses = usesNow(world, storyId, caster.id);
    const planned = metaPlan(
      metaAsked,
      {
        who: caster.name,
        level: levelIn(sorcerer, "sorcerer"),
        options: metaOptions(sorcerer).map((m) => m.id),
        points: uses ? (leftOf(uses.resources, uses.state)["sorcery-points"] ?? 0) : 0,
        innate: isOn(world, storyId, caster.id, "innate-sorcery"),
        freeUsed: reckless.casts(caster.id).some((c) => c.free),
      },
      metaSpellOf(entry, effect, casting.level),
    );
    if ("problem" in planned) throw new UserError(planned.problem, 409);
    meta = planned;
  }
  const bent = (option: MetaId): boolean => meta.ids.includes(option);
  // classes/sorcerer/metamagic-options/quickened-spell: "You can't modify a spell in this way if you've already cast a
  // level 1+ spell on the current turn, nor can you cast a level 1+ spell on this turn after modifying a spell in this way."
  const turnCasts = reckless.fighting ? reckless.casts(caster.id) : [];
  if (steering && turnCasts.some((c) => c.spell === entry.name)) throw new UserError(steerLater(caster.name, entry.name), 409);
  if (goesAgain?.later && turnCasts.some((c) => c.spell === entry.name)) throw new UserError(laterWhy(caster.name, entry.name), 409);
  // "You evoke a fiery blade in your free hand." One that is there already makes room for the new one.
  if (goes?.waits && how !== "again" && freeHands(sheetIn(world, storyId, caster.id).worn, lastingNow(world, storyId).filter((g) => !(fireInHand(g) && g.source === entry.name)), caster.id) < 1) throw new UserError(noHandFor(caster.name, entry.name), 409);
  if (its?.again && how === "again" && reckless.fighting && doneThisTurn(linesNow(world, storyId), caster.id, entry.name)) throw new UserError(`${entry.name} has done its work this turn. It does so again on ${caster.name}'s next turn.`, 409);
  if (bent("quickened-spell") && turnCasts.some((c) => c.of >= 1)) {
    throw new UserError(`${caster.name} has cast a spell of level 1 or higher this turn, and Quickened Spell is not for a spell after that.`, 409);
  }
  if (how !== "again" && !opts.releases && entry.level >= 1 && turnCasts.some((c) => c.quick)) {
    throw new UserError(`${caster.name} quickened a spell this turn, and no spell of level 1 or higher is cast in the same turn after that. A cantrip still is.`, 409);
  }
  /** What each option did to the casting, as the line keeps it. */
  const metaDone: MetaDone[] = [];
  const did = (option: MetaId, says: string, more: Partial<MetaDone> = {}): void => {
    const cost = meta.costs[option] ?? 0;
    metaDone.push({ id: option, name: metaName(option), cost, says: meta.free === option ? `${says} Arcane Apotheosis: no Sorcery Points for it.` : says, ...(meta.free === option ? { free: true as const } : {}), ...more });
  };
  // Twinned Spell: "increase the spell's effective level by 1", which is one more creature.
  const slotFor = slot + (bent("twinned-spell") ? 1 : 0);

  // What it takes of a turn in a fight. A spell rolled again costs what its own words say it does.
  if (opts.readies) noTape();
  else beginRoll("cast", raw, { once: opts.releases !== undefined });
  const charged = charge(world, storyId, caster, ({ left, mine }) => {
    if (opts.releases) {
      const problem = missing(left, false, ["reaction"]);
      return problem ? { problem } : { costs: ["reaction"] };
    }
    // A Legendary Action holds the one spell its words name, and some are cast no other way (docs/rulebook.md R252).
    if (left.legend && mine && how !== "again") return left.legend.spell?.toLowerCase() === entry.name.toLowerCase() ? { costs: ["given"] } : { problem: legendWhy(left.legend) };
    if (quick?.legend) return { problem: `${quick.name} is a Legendary Action of ${caster.name}'s, and comes right after another creature's turn.` };
    // Readying is an action of its own, whatever else would let them cast this spell for less of the turn.
    if (opts.readies) {
      const costs: Cost[] = how === "slot" || how === "pact" ? ["magic", "slot"] : ["magic"];
      const problem = missing(left, mine, costs);
      return problem ? { problem } : { costs };
    }
    if (how === "ritual" || (how !== "again" && isLong(castTime))) return { problem: `${entry.name} takes ${how === "ritual" ? "ten minutes longer as a Ritual" : castTime} to cast, and a turn is six seconds. End the fight first.` };
    // "When the spell ends, the bead explodes": to let go of a spell takes nothing of a turn.
    if (reaim || bead) return { costs: [] };
    // spells/spell-descriptions/phantasmal-force: "On each of your turns, such a phantasm can deal 2d8 Psychic damage".
    if (strikes) return mine ? { costs: [] } : { problem: `The phantasm hurts them on ${caster.name}'s own turn, and it is not that.` };
    if (divine) {
      const problem = missing(left, mine, ["magic"]);
      return problem ? { problem } : { costs: ["magic"] };
    }
    // Quickened Spell: "change the casting time to a Bonus Action for this casting."
    if (bent("quickened-spell")) {
      const costs: Cost[] = how === "slot" || how === "pact" ? ["bonus", "slot"] : ["bonus"];
      const problem = missing(left, mine, costs);
      return problem ? { problem } : { costs };
    }
    // The other ways a subclass gives come first: they never cost more of a turn than the spell itself.
    if (way?.costs) {
      const costs = way.costs.filter((c) => c !== "slot" || how === "slot" || how === "pact");
      const problem = missing(left, mine, costs);
      return problem ? { problem } : { costs };
    }
    // A cantrip can be one of the attacks, for a subclass of the world's own that says so.
    const swap = how === "cantrip" && !left.quick && mine ? cantripCost(left, sheet, castTime, reckless.casts(caster.id).some((c) => spellNamed(c.spell)?.level === 0)) : null;
    if (swap) return swap;
    const war = !left.quick && mine && how !== "again" ? warcastCost(left, sheet, castTime, entry.level, how === "slot" || how === "pact") : null;
    // Only when no action is there for it alone, or the Attack action has begun: a spell that takes the action leaves no attack.
    if (war) return war;
    if (its?.again && how === "again" && !mine) return { problem: `${entry.name} is used again on ${caster.name}'s own turn, and it is not that.` };
    const costs = how === "again" ? (ownAgainCost(its) ?? (goesAgain ? [goesAgain.takes] : againCost(spellText(entry)))) : spellCost(left, castTime, how === "slot" || how === "pact");
    const problem = missing(left, mine, costs);
    return problem ? { problem } : { costs, ...(left.quick && how !== "again" ? { gives: { quick: false } } : {}) };
  });
  if (divine) {
    // classes/cleric/cleric-class-features/level-20-greater-divine-intervention: "you can't use Divine Intervention again
    // until you finish 2d4 Long Rests." Each of those rests takes one off what is spent here.
    const dice = entry.name === WISH ? [dieOf(caster.id, 4), dieOf(caster.id, 4)] : [];
    const rests = dice.length > 0 ? dice.reduce((a, b) => a + b, 0) : 1;
    owns.spent.push({ id: DIVINE, by: rests });
    owns.done.push({ id: DIVINE, name: "Divine Intervention", says: dice.length > 0 ? `Greater Divine Intervention: a Wish, with no spell slot. 2d4 (${dice.join(", ")}): it comes back when ${rests} Long Rests have gone by.` : "Divine Intervention: no spell slot and no Material components. It comes back with a Long Rest." });
  }
  // spells/spell-descriptions/expeditious-retreat: "You take the Dash action". The casting is the Dash as well: the
  // turn it is cast in has the action's feet, and it takes nothing more of the turn than the spell does.
  const dashes = how !== "again" && !reaim && r.plain !== true && spellLeaves(entry.name)?.dashes === true;
  const blows = how === "again" ? its?.again?.attacks : reaim ? undefined : its?.attacks;
  const paid = dashes && charged.spends ? { spends: { ...charged.spends, dash: true } } : blows && charged.spends ? { spends: { ...charged.spends, gives: { ...charged.spends.gives, attacks: (charged.spends.gives?.attacks ?? 0) + blows } } } : charged;

  // Who it is cast at.
  const namedIds = Array.isArray(r.targets) ? r.targets.map(id) : [];
  // Whoever the area stood on already and is named again stays in it: it did not move into their space, and they make
  // no saving throw for the move. The rest of those named are whom it moves onto.
  const stoodIn = steering ? lastingNow(world, storyId).filter((g) => g.what === "within" && g.by === caster.id && g.source === entry.name) : [];
  const staying = stoodIn.filter((g) => namedIds.includes(g.personId));
  let targetIds = [...new Set(namedIds)].filter((t) => !staying.some((g) => g.personId === t));
  // Heat Metal again: "you can take a Bonus Action on each of your later turns to deal this damage again if the object
  // is within range". It is the same thing still, so it is for whoever has that, and for nobody once it was let go of.
  const heats = r.plain !== true && isHeatMetal(entry.name);
  const glowing = heats && how === "again" ? heatedBy(lastingNow(world, storyId), caster.id) : undefined;
  if (heats && how === "again") {
    if (turnCasts.some((c) => c.spell === entry.name)) throw new UserError(`${entry.name} deals its damage again on a later turn than the one it was cast in.`, 409);
    if (glowing && letGoOf(glowing)) throw new UserError(`${glowing.who} let go of the ${glowing.word}, so nobody touches it and nobody is hurt by it. ${entry.name} is still on it.`, 409);
    if (glowing && targetIds.length === 0) targetIds.push(glowing.personId);
    if (glowing && targetIds.some((t) => t !== glowing.personId)) throw new UserError(`${entry.name} is on ${glowing.who}'s ${glowing.word}, and hurts nobody else.`, 409);
  }
  // One that goes on at whoever it was cast at, and at nobody else.
  if (its?.again?.same && how === "again") {
    const first = [...linesNow(world, storyId)].reverse().find((l) => l.cast?.personId === caster.id && l.cast.spell === entry.name && l.cast.how !== "again")?.cast?.results.map((x) => x.targetId) ?? [];
    if (first.length > 0 && targetIds.length === 0) targetIds.push(...first);
    const other = first.length > 0 ? targetIds.find((t) => !first.includes(t)) : undefined;
    if (other !== undefined) throw new UserError(`${entry.name} is on ${first.map((t) => world.getPerson(t)?.name ?? "").join(" and ")}, and on nobody else.`, 409);
  }
  // The illusion hurts whoever believes in it, and nobody else; "On each of your turns" is once in each.
  const haunted = strikes ? phantasmOf(lastingNow(world, storyId), caster.id) : undefined;
  if (strikes) {
    if (haunted && struckAlready(linesNow(world, storyId), caster.id)) throw new UserError(`The phantasm has hurt ${haunted.who} this turn already. It can again on ${caster.name}'s next turn.`, 409);
    if (!haunted && turnNow) throw new UserError(`Nobody believes in ${caster.name}'s phantasm, so it hurts nobody.`, 409);
    if (haunted && targetIds.length === 0) targetIds.push(haunted.personId);
    if (haunted && targetIds.some((t) => t !== haunted.personId)) throw new UserError(`Only ${haunted.who} sees the phantasm, and it hurts nobody else.`, 409);
  }
  // Gaze of Two Minds: "you can cast spells as if you were in your space or the other creature's space if the two of you
  // are within 60 feet of each other." `spot` is whose space it is cast from (docs/rulebook.md R190).
  const spot = r.through === true ? gazeSpot(world, storyId, caster, entry) : caster;
  // On a map the squares of its area say who is in it (docs/rulebook.md R132).
  const reach = reachFor(sheet, entry);
  const distantFar = bent("distant-spell") ? (distantRange(reach) ?? reach) : (goes?.range ?? reach);
  // Darkness on a thing they pick up is around them from then on, wherever they go (docs/rulebook.md R249).
  const carried = how !== "again" && r.plain !== true && castOnThing(entry.name) && r.choice === CARRIED;
  if (carried && spot.id !== caster.id) throw new UserError(`${caster.name} picks up what ${entry.name} is on, so it is cast from their own space.`, 409);
  const laid = bead ? beadLaid(world, storyId, bead) : r.plain !== true && (how !== "again" || steering || goesAgain || spellArea(entry.name)?.shape === "line") ? putArea(world, storyId, caster, entry, { spot: spot.id, asked: r.area, named: [...new Set(namedIds)], range: distantFar, heals: !!effect?.heal, steers: steering, slot, ...(carried ? { carried: true as const } : {}) }) : null;
  if (bead) targetIds = laid ? laid.for : namedIds.length > 0 ? [...new Set(namedIds)] : beadNear(world, storyId, bead);
  else if (laid) {
    const stood = stoodIn.map((g) => g.personId);
    staying.splice(0, staying.length, ...stoodIn.filter((g) => laid.there.includes(g.personId)));
    targetIds = rolls && steering ? laid.core : laid.for.filter((t) => !stood.includes(t));
  } else if (rolls && steering) {
    // With no map it rolls into the space of whoever is named first, and the others named are beside it.
    if (namedIds.length === 0) throw new UserError(steerNowhere(entry.name, []), 409);
    targetIds = namedIds.slice(0, 1);
  } else if (steering && targetIds.length === 0) throw new UserError(steerNowhere(entry.name, staying.map((g) => g.who)), 409);
  /** Whoever a sphere that rolled is beside now and was not before: no saving throw until their turn ends there. */
  const beside = rolls && steering ? [...new Set(laid ? laid.there : namedIds)].filter((t) => !targetIds.includes(t) && !stoodIn.some((g) => g.personId === t)) : [];
  // What lies on the ground does nothing to whoever is above it (docs/rulebook.md R159).
  if (how !== "again" && r.plain !== true) {
    const over = targetIds.filter((t) => passesOver(lastingNow(world, storyId), entry.name, t));
    if (over.length > 0 && !laid) throw new UserError(`${over.map((t) => world.getPerson(t)?.name ?? "").join(" and ")} ${over.length === 1 ? "is" : "are"} up in the air, and ${entry.name} lies on the ground.`, 409);
    targetIds = targetIds.filter((t) => !over.includes(t));
  }
  // Nor is whoever walks on webs caught in one (docs/rulebook.md R243).
  if (entry.name === "Web" && r.plain !== true) {
    const walks = targetIds.filter((t) => traitOf(sheetIn(world, storyId, t), "webs"));
    if (walks.length > 0 && !laid) throw new UserError(walksWebs(walks.map((t) => world.getPerson(t)?.name ?? "").join(" and "), entry.name), 409);
    targetIds = targetIds.filter((t) => !walks.includes(t));
  }
  // Guardian of Faith: "Any enemy that moves to a space within 10 feet of the guardian". Nobody else stands in it.
  const wards = stays ? spellLeaves(entry.name)?.leaves.find((l) => l.foes) : undefined;
  // With no map, those of the caster's own side who are named are within its reach unharmed: whoever comes at them comes into it.
  const friends = wards ? friendsOf(world, storyId, caster.id) : new Set<number>();
  const besideIt = wards && !laid ? targetIds.filter((t) => friends.has(t)) : [];
  if (wards) targetIds = targetIds.filter((t) => !friends.has(t));
  // What the app keeps of it for as long as it is held (src/shared/rulebook-held.ts). A spell of touch on "a willing
  // creature" that names nobody is on its caster.
  const rule = r.plain === true ? undefined : heldRule(entry.name);
  // A spell cast as a blow lands is for the one who was hit: "The target takes an extra 2d8 Radiant damage from the attack."
  if (struckNow) {
    const burst = its?.onHit?.burst;
    if (!burst && targetIds.some((t) => t !== struckNow!.targetId)) throw new UserError(notTheOneHit(entry.name, struckNow.target), 409);
    if (burst) {
      // Everybody about whoever was struck: on a map the squares say who, and without one whoever is named beside them.
      const on = boardNow(world, storyId);
      const at = on && standOf(on, struckNow.targetId);
      const near = on && at ? on.stands.filter((s) => feetApart(s, at) <= burst).map((s) => s.personId).filter((t) => here.includes(t) && standingIn(world, storyId, t).standing.state !== "dead") : targetIds;
      targetIds = [struckNow.targetId, ...near.filter((t) => t !== struckNow!.targetId)];
    } else if (targetIds.length === 0) targetIds.push(struckNow.targetId);
  }
  if (rule?.self && how !== "again" && targetIds.length === 0) targetIds.push(caster.id);
  // spells/spell-descriptions/hellish-rebuke: "The creature that damaged you is momentarily surrounded by hellish flames."
  const back = setOff?.way?.at;
  if (back) {
    if (targetIds.length === 0 && back.length === 1) targetIds.push(back[0]!);
    if (targetIds.length > 1 || targetIds.some((t) => !back.includes(t))) throw new UserError(`${entry.name} is for the creature that damaged ${caster.name}${back.length === 1 ? `: ${world.getPerson(back[0]!)?.name ?? ""}` : ""}, and for nobody else.`, 409);
  }
  // spells/spell-descriptions/holy-aura: "you emit an aura in a 30-foot Emanation": its caster is in it, always.
  if (entry.name === AURA && how !== "again" && r.plain !== true && !targetIds.includes(caster.id)) targetIds.unshift(caster.id);
  // "The oni casts Invisibility on itself", and the unicorn "touches another creature with its horn".
  if (quick?.on === "self" && targetIds.length === 0) targetIds.push(caster.id);
  if (onSelf && targetIds.length === 0 && !opts.readies) targetIds.push(caster.id);
  if (onSelf && targetIds.some((t) => t !== caster.id)) throw new UserError(selfCastWhy(caster.name, mine.feature, entry.name), 409);
  if (quick?.on && targetIds.some((t) => (t === caster.id) !== (quick.on === "self"))) throw new UserError(quick.on === "self" ? `${caster.name} casts ${entry.name} on themselves, and on nobody else.` : `${quick.name} is for another creature, and not for ${caster.name}.`, 409);
  if (targetIds.length > CAST_TARGETS_MOST) throw new UserError(`A casting takes at most ${CAST_TARGETS_MOST} targets at once.`);
  const targets = targetIds.map((t) => {
    const person = world.getPerson(t);
    if (!person) throw new UserError("One of the targets isn't in this world.", 404);
    if (!here.includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
    return person;
  });
  // Whoever is on another plane or shut in a sphere is out of reach (docs/rulebook.md R172). Dispel Magic is for the
  // sphere itself, which is on this side of it.
  const now = lastingNow(world, storyId);
  for (const t of targets) if (!(entry.name === DISPEL && enclosedIn(now, t.id) && !outOfReach(now, caster, { ...t, id: -1 }))) mustReach(world, storyId, caster, t);
  // monsters-a-z/tarrasque: "A swallowed creature has the Blinded and Restrained conditions and can't teleport".
  const tether = how !== "again" && blinksWith(entry.name) ? tetheredIn(now, caster.id) : undefined;
  if (tether) throw new UserError(tetheredWhy(caster.name, world.getPerson(tether.by)?.name ?? "What holds them", tether), 409);
  // spells/spell-descriptions/misty-step: "you teleport up to 30 feet to an unoccupied space you can see."
  if (how !== "again" && entry.name === "Misty Step") {
    const why = cannotSee(world, storyId, caster, { id: -1, name: "" });
    if (why) throw new UserError(`Misty Step goes to a space its caster can see, and ${why}.`, 409);
  }
  if (how !== "again" && r.plain !== true) {
    // "You touch another creature that is willing", and "You touch a willing creature."
    if (entry.name === BOND && targets.some((t) => t.id === caster.id)) throw new UserError(`${BOND} is between ${caster.name} and another: say whom.`);
    const unwilling = entry.name === BOND || entry.name === UNBOUND || entry.name === ANIMAL_SHAPES ? targets.find((t) => fightNow(world, storyId) && !sideWith(world, storyId, caster.id, t.id)) : undefined;
    if (unwilling) throw new UserError(`${unwilling.name} is not willing: ${entry.name} is for somebody who is.`, 409);
    // "encloses a Large or smaller creature".
    const big = entry.name === SPHERE ? targets.find((t) => !largeOrSmaller(sizedSheet(world, storyId, t.id))) : undefined;
    if (big) throw new UserError(`${big.name} is too large for ${SPHERE}: it is for a Large or smaller creature.`, 409);
    if ((entry.name === DISPEL || entry.name === UNCURSE) && targets.length !== 1) throw new UserError(targets.length === 0 ? `Say who ${entry.name} is cast on.` : `${entry.name} is for one creature.`);
  }
  // On a map the squares say whom it reaches (docs/rulebook.md R131). What is cast already is where it was cast.
  const board = (how === "again" && !heats && !goesAgain?.range) || laid ? null : boardNow(world, storyId);
  const stand = board && standOf(board, caster.id);
  const from = board && standOf(board, spot.id);
  if (board && from) {
    const range = distantFar;
    const why = targets.flatMap((t) => {
      const at = standOf(board, t.id);
      return at ? castWhy(board.ground, from, at, range, areaFeet(spellText(entry)), t.name, gapOf(lastingNow(world, storyId), spot.id, t.id)) || [] : [];
    })[0];
    if (why) throw new UserError(why, 409);
  }
  // spells/spell-descriptions/dimension-door: "You can also teleport one willing creature. The creature must be within 5
  // feet of you when you teleport".
  const comes = entry.name === DOOR && r.plain !== true ? targets.filter((t) => t.id !== caster.id) : [];
  if (comes.length > 1) throw new UserError(`${DOOR} takes one other creature along, and no more.`);
  if (comes[0] && !opts.again) {
    const other = comes[0];
    const fast = tetheredIn(now, other.id);
    if (fast) throw new UserError(tetheredWhy(other.name, world.getPerson(fast.by)?.name ?? "What holds them", fast), 409);
    if (fightNow(world, storyId) && !sideWith(world, storyId, caster.id, other.id)) throw new UserError(`${other.name} is not willing: ${DOOR} takes along only somebody who is.`, 409);
    const at = board && standOf(board, other.id);
    if ((stand && at && feetApart(stand, at) > SQUARE_FEET) || gapOf(lastingNow(world, storyId), caster.id, other.id) > SQUARE_FEET) throw new UserError(`${other.name} is more than 5 feet from ${caster.name}, too far to come along.`, 409);
  }
  // With no map, a spell of touch still gets no higher than an arm does.
  if ((how !== "again" || goesAgain) && !board && !laid && /^touch/i.test(distantFar)) {
    const why = targets.map((t) => tooHigh(lastingNow(world, storyId), spot.id, t, 5)).find((w) => w !== "");
    if (why) throw new UserError(why, 409);
  }
  if (power || entry.name === POWER_STUN) {
    if (r.plain !== true && targets.length === 0) throw new UserError(`Say who ${entry.name} is cast at.`);
    if (POWER_ONE.has(entry.name) && targets.length > 1) throw new UserError(`${entry.name} is for one creature.`);
    const dead = how === "again" || r.plain === true ? undefined : targets.find((t) => standingNow(world, storyId, t.id, events).state === "dead");
    if (dead) throw new UserError(`${dead.name} is dead, and ${entry.name} does nothing for the dead.`, 409);
  }
  // An area that stays may be put where nobody stands yet, and one that does its work at once may not.
  if (laid && effect && targets.length === 0 && !bead && !standsIn && !spellLeaves(entry.name)?.stands) throw new UserError(`Nobody ${entry.name} is for stands in it there. Put it where somebody does.`, 409);
  if (effect && targets.length === 0 && !laid && !bead) throw new UserError(`Say who ${entry.name} is cast at.`);
  // The blow it would go with dropped them: its damage is the same blow's, and the app has no second blow to deal.
  if (struckNow && targets[0]) {
    const theirs = standingNow(world, storyId, targets[0].id, events);
    if (theirs.state !== "up" && !its?.onHit?.burst) throw new UserError(hitDropped(entry.name, targets[0].name, theirs.state === "dead"), 409);
  }
  if (effect?.attack && targets.some((t) => t.id === caster.id)) throw new UserError("Nobody attacks themselves.");
  if (OWN_ONLY.has(entry.name) && r.plain !== true && targets.some((t) => t.id !== caster.id)) throw new UserError(`${entry.name} is its caster's own: its range is Self.`);
  // rules-glossary/rules-definitions/charmed-condition: "You can't attack the charmer or target the charmer with
  // damaging abilities or magical effects." A spell the app rolls an attack, a saving throw or damage for is one.
  if (effect && (effect.attack || effect.save || effect.damage.length > 0)) {
    const dear = charmersNow(world, storyId, caster.id);
    const spared = targets.find((t) => dear.includes(t.id));
    if (spared && !bead) throw new UserError(charmedWhy(caster.name, spared.name, `cast ${entry.name} at them`), 409);
  }
  // A spell for "a creature you can see" is not cast at somebody its caster cannot see (docs/rulebook.md R117). A
  // spell already cast that is only rolled again chooses nobody anew; a Hunter's Mark moved does: "to a new creature
  // you can see within range".
  if (needsSight(entry.name) && (how !== "again" || (moving && entry.name.replace(/\u2019/g, "'") === "Hunter's Mark"))) {
    for (const t of targets) {
      const why = cannotSee(world, storyId, caster, t);
      if (why) throw new UserError(unseenSpell(entry.name, why), 409);
    }
  }
  if (needsHearing(entry.name) && how !== "again") {
    const deaf = targets.find((t) => names(t.id).some((n) => bookCondition(n)?.key === "deafened"));
    if (deaf) throw new UserError(`${entry.name} is for somebody who can hear it, and ${deaf.name} cannot hear.`, 409);
  }
  // A spell for one kind of creature is not cast at another (docs/rulebook.md R128): "Choose a Humanoid that you can
  // see within range" (spells/spell-descriptions/hold-person). A spell already cast that is only rolled again chooses
  // nobody anew. Somebody in a Beast's form is what they were: "you retain your creature type".
  const ofKind = kindRule(entry.name);
  if (ofKind && how !== "again") {
    for (const t of targets) {
      const theirs = sheetIn(world, storyId, t.id);
      const why = wrongKind(entry.name, ofKind, t.name, kindOf(theirs), kindSaid(theirs), theirs.size);
      if (why) throw new UserError(why, 409);
    }
  }
  // spells/spell-descriptions/mage-armor: "You touch a willing creature who isn't wearing armor."
  if (entry.name === "Mage Armor" && how !== "again") {
    for (const t of targets.length > 0 ? targets : [caster]) {
      const on = armorNamed(sheetIn(world, storyId, t.id).worn?.armor ?? "");
      if (on) throw new UserError(`${t.name} wears ${on.name}, and Mage Armor is for someone who wears no armor.`, 409);
    }
  }
  // spells/spell-descriptions/spare-the-dying: "Choose a creature within range that has 0 Hit Points and isn't dead."
  // It is for one creature, who is dying: nobody else is chosen, and nothing is spent on them (docs/rulebook.md R139).
  if (isSpare(entry.name) && r.plain !== true && how !== "again") {
    if (targets.length === 0) throw new UserError(`Say who ${entry.name} is cast at.`);
    if (targets.length > 1) throw new UserError(`${entry.name} is for one creature.`);
    const why = spareWhy(targets[0]!.name, standingNow(world, storyId, targets[0]!.id, events).state);
    if (why) throw new UserError(why, 409);
  }
  // spells/spell-descriptions/revivify: "You touch a creature that has died within the last minute." It is for one
  // creature, who is dead and died that lately: nothing is spent on anybody else (docs/rulebook.md R140).
  if (isRevivify(entry.name) && r.plain !== true && how !== "again") {
    if (targets.length === 0) throw new UserError(`Say who ${entry.name} is cast at.`);
    if (targets.length > 1) throw new UserError(`${entry.name} is for one creature.`);
    const why = reviveWhy(targets[0]!.name, diedAgo(world, storyId, targets[0]!.id));
    if (why) throw new UserError(why, 409);
  }
  // What the spell leaves on whom it takes hold of, which a fight's lines keep (src/shared/rulebook-spell-leaves.ts),
  // and the number of creatures its own words give it.
  const kept = r.plain === true ? undefined : spellLeaves(entry.name);
  // spells/spell-descriptions/aid: "Each target's Hit Point maximum and current Hit Points increase by 5 for the
  // duration", and by "5 for each spell slot level above 2". The same spell on somebody already is not added to
  // itself: "the most potent effect ... from those castings applies while their durations overlap".
  const aiding = entry.name === AID && r.plain !== true && how !== "again";
  const aidGain = (id: number): number => (aiding ? Math.max(0, aidAmount(slot) - Math.max(0, lastingNow(world, storyId).reduce((n, g) => (g.what === "hp-max" && g.personId === id && g.cast ? Math.max(n, g.amount ?? 0) : n), 0))) : 0);
  const aidSays = (name: string, gain: number): string => {
    const whole = aidAmount(slot);
    if (gain >= whole) return "";
    return gain > 0
      ? `${name} had ${whole - gain} from ${AID} already: the same spell is not added to itself, so this casting gives the ${gain} it has beyond that.`
      : `${name} has as much from ${AID} already: the same spell is not added to itself, and this casting gives them nothing more.`;
  };
  // Whom the caster's side is fighting: everyone on the other side of the fight that is on, when the caster is in it.
  const foes = new Set<number>();
  if (kept?.fought || its?.safe?.foes) {
    const fight = fightNow(world, storyId);
    const mine = fight?.fighters.find((f) => f.personId === caster.id)?.side;
    if (fight && mine) for (const f of fight.fighters) if (f.side !== mine) foes.add(f.personId);
  }
  // "can't target a creature again if it has succeeded on a save against this casting of the spell."
  if (how === "again" && entry.name === EYEBITE && r.plain !== true) {
    if (targets.length !== 1) throw new UserError(`${EYEBITE} is turned on one creature at a time. Say who.`);
    for (const l of [...linesNow(world, storyId)].reverse()) {
      if (l.cast?.personId !== caster.id || l.cast.spell !== EYEBITE) continue;
      if (l.cast.results.some((x) => x.targetId === targets[0]!.id && x.save?.success)) throw new UserError(eyeAgain(targets[0]!.name), 409);
      if (l.cast.how !== "again") break;
    }
  }
  const most = how === "again" ? 0 : spellMost(entry.name, entry.level, slotFor);
  const ownMost = its?.most && how !== "again" ? its.most + (its.more ? Math.max(0, slotFor - entry.level) : 0) : 0;
  if (!kept && ownMost > 0 && targets.length > ownMost) throw new UserError(`${entry.name} is for ${ownMost === 1 ? "one creature" : `at most ${ownMost} creatures`}.`);
  if (its?.temp?.shared && targets.length === 0) throw new UserError(`Say who ${entry.name} is cast on.`);
  const twinnedWords = bent("twinned-spell") ? ", twinned" : "";
  if (kept && most > 0 && targets.length > most) {
    throw new UserError(`${entry.name} is for ${most === 1 ? "one creature" : `at most ${most} creatures`}${kept.more && entry.level > 0 ? ` with a level ${slot} spell slot${twinnedWords}` : ""}.`);
  }
  if (kept?.named && targets.length === 0) throw new UserError(`Say who ${entry.name} is cast on.`);
  let choice = carried ? CARRIED : "";
  if (rule && how !== "again") {
    const mostNow = heldMost(rule, entry.level, slotFor);
    if (rule.other && (targets.length === 0 || targets.some((t) => t.id === caster.id))) throw new UserError(`Say which creature ${entry.name} is cast on: another than ${caster.name}.`);
    if (targets.length > mostNow) throw new UserError(`${entry.name} is for ${mostNow === 1 ? "one creature" : `at most ${mostNow} creatures`}${rule.more ? ` with a level ${slot} spell slot${twinnedWords}` : ""}.`);
    if (rule.choice) {
      const asked = typeof r.choice === "string" ? r.choice.trim().toLowerCase() : "";
      choice = rule.choice.options.find((o) => o.toLowerCase() === asked) ?? "";
      if (!choice) throw new UserError(`Say which ${rule.choice.what} ${entry.name} is for.`);
    }
  }
  // What a spell that gives another shape makes of each it is cast on (docs/rulebook.md R289).
  const shaper = kept ? shaperBy(entry.name, sheet) : undefined;
  const shapes = new Map<number, ShapeForm>();
  // What the spell leaves hangs on a choice made with the casting (Command's word): asked for before a die is thrown.
  // Eyebite rolled again is its caster looking at somebody else, who is one of the three as the first was (R164).
  const looks = how === "again" && kept !== undefined && entry.name === EYEBITE;
  // A spell of the world's own: what its file has chosen, and for one that is on a weapon, which weapon of theirs.
  let ownWeapon = "";
  const ownChoice = its?.choice ?? (its?.calls ? { what: its.calls.what, options: its.calls.forms.map((f) => f.name) } : undefined);
  if (ownChoice && how !== "again") {
    const [first = "", second = ""] = (typeof r.choice === "string" ? r.choice : "").split(":").map((x) => x.trim());
    const asked = (second || first).toLowerCase();
    choice = ownChoice.options.find((o) => o.toLowerCase() === asked) ?? "";
    if (!choice) throw new UserError(`Say which ${ownChoice.what} ${entry.name} has: ${ownChoice.options.join(", ")}.`);
    if (onOneWeapon(entry.name)) {
      if (targets.length > 1) throw new UserError(`${entry.name} is on one weapon, so it is for one creature.`);
      const wielder = targets[0] ?? caster;
      const which = weaponFor(wielder.name, sheetIn(world, storyId, wielder.id).attacks ?? [], second ? first : "");
      if ("problem" in which) throw new UserError(which.problem.replaceAll("Magic Weapon", entry.name), 409);
      ownWeapon = which.weapon;
    }
  } else if (ownChoice) choice = [...linesNow(world, storyId)].reverse().find((l) => l.cast?.personId === caster.id && l.cast.spell === entry.name && l.cast.choice)?.cast?.choice ?? "";
  else if (shaper && how !== "again") {
    for (const [id, form] of shapesAsked(world, storyId, shaper, targets.length > 0 ? targets : [caster], r)) shapes.set(id, form);
    choice = [...new Set([...shapes.values()].map((form) => form.name))].join(" and ");
  } else if (kept?.choice && (how !== "again" || looks)) {
    const asked = typeof r.choice === "string" ? r.choice.trim().toLowerCase() : "";
    choice = kept.choice.options.find((o) => o.toLowerCase() === asked) ?? "";
    if (!choice) throw new UserError(`Say which ${kept.choice.what} ${entry.name} gives: ${kept.choice.options.join(", ")}.`);
  }
  // Magic Weapon: "You touch a nonmagical weapon." Which weapon of whoever it is cast on, or of its caster's when
  // nobody is named, is settled before anything is spent (src/shared/rulebook-spell-weapons.ts). The line names it.
  if (kept && isMagicWeapon(entry.name) && how !== "again" && targets.length <= 1) {
    const wielder = targets[0] ?? caster;
    const which = weaponFor(wielder.name, sheetIn(world, storyId, wielder.id).attacks ?? [], typeof r.choice === "string" ? r.choice : "");
    if ("problem" in which) throw new UserError(which.problem, 409);
    choice = which.weapon;
  }
  // Heat Metal: "Choose a manufactured metal object, such as a metal weapon or a suit of Heavy or Medium metal armor".
  // Which thing of whom is settled before anything is spent (docs/rulebook.md R167).
  if (heats) {
    if (targets.length !== 1) throw new UserError(targets.length === 0 ? `Say whose metal ${entry.name} is cast on.` : `${entry.name} is on one thing, so it is for one creature.`);
    const holder = targets[0]!;
    const asked = how === "again" ? (glowing?.word ?? heatedWith(world, storyId, caster.id)) : typeof r.choice === "string" ? r.choice : "";
    const which = glowing?.word ? { object: glowing.word } : metalFor(holder.name, sheetIn(world, storyId, holder.id), asked);
    if ("problem" in which) throw new UserError(which.problem, 409);
    choice = which.object;
  }
  // A spell that ends a condition on whoever it is cast on (src/shared/rulebook-restore.ts; docs/rulebook.md R121).
  // "You touch a creature and end one condition on it": one creature, and which condition is settled before anything
  // is spent. Cast with nothing rolled, the app ends nothing.
  const restores = r.plain === true || how === "again" ? undefined : spellEnds(entry.name);
  let ending: Ended | undefined;
  if (restores) {
    if (targets.length !== 1) throw new UserError(targets.length === 0 ? `Say who ${entry.name} is cast on.` : `${entry.name} is for one creature.`);
    const touched = targets[0]!;
    const has = allConditions(world, storyId, touched.id).map((c) => bookCondition(c.name)?.key ?? "");
    if (restores.ends.includes("curse")) {
      const cursed = cursesOn(world, storyId, touched.id);
      if (cursed.touches.length + cursed.spells.length + cursed.cards.length > 0) has.push("curse");
      // What a hit took until a Long Rest (docs/rulebook.md R219).
      for (const [key, what] of Object.entries(TAKEN)) if (lastingNow(world, storyId).some((g) => g.personId === touched.id && g.what === what && (g.rest || g.lasts))) has.push(key);
    }
    const which = endsWhich(entry.name, touched.name, has, restores.ends.length > 1 && typeof r.choice === "string" ? r.choice : "");
    if ("problem" in which) throw new UserError(which.problem, 409);
    // A spell that does more than end it was not cast for nothing where there is nothing to end: its line says only
    // what it leaves.
    ending = restores.more && !which.ended.what ? undefined : which.ended;
  }
  // Careful Spell: "choose a number of those creatures up to your Charisma modifier (minimum of one creature)."
  const charisma = abilityModifier(sheet.scores.cha);
  const safe = new Set<number>();
  if (bent("careful-spell")) {
    const ids = Array.isArray(r.careful) ? [...new Set(r.careful.map(id))] : [];
    const count = metaCount(charisma);
    if (ids.length === 0) throw new UserError(`Say whom Careful Spell keeps safe: ${count === 1 ? "one" : `up to ${count}`} of those ${entry.name} is cast at.`);
    if (ids.length > count) throw new UserError(`Careful Spell keeps ${count === 1 ? "one creature" : `at most ${count} creatures`} safe: ${caster.name}'s Charisma modifier, and at least one.`);
    if (ids.some((i) => !targets.some((t) => t.id === i))) throw new UserError(`Careful Spell keeps safe only those ${entry.name} is cast at.`);
    for (const i of ids) safe.add(i);
  }
  // Heightened Spell: "give one target of the spell Disadvantage on saves against the spell." Rolled again, the
  // spell is still the one that was heightened.
  let harder = earlier?.heightened;
  if (bent("heightened-spell")) {
    const asked = r.heightened === undefined || r.heightened === null ? (targets.length === 1 ? targets[0]!.id : Number.NaN) : id(r.heightened);
    if (!targets.some((t) => t.id === asked)) throw new UserError(`Say which one of those ${entry.name} is cast at has Disadvantage on the saving throw.`);
    harder = asked;
  }
  const heldSoFar = heldNow(world, storyId, spellsSoFar);
  if (moving) {
    const mine = heldSoFar.find((h) => h.by === caster.id && h.spell === entry.name);
    const to = targets[0];
    if (!mine) throw new UserError(`${caster.name} is no longer concentrating on ${entry.name}, so it has ended. It has to be cast again.`, 409);
    if (targets.length !== 1 || !to || to.id === caster.id) throw new UserError(`Say which one creature ${entry.name} moves to.`);
    const from = mine.on[0];
    const was = from === undefined ? null : world.getPerson(from);
    if (was && was.id === to.id) throw new UserError(`${entry.name} is on ${to.name} already.`, 409);
    if (was && standingNow(world, storyId, was.id, events).hp > 0) {
      throw new UserError(`${entry.name} moves on only when the creature it is on has dropped to 0 Hit Points, and ${was.name} has not.`, 409);
    }
    // Hex alone: "on a later turn".
    if (was && entry.name === "Hex" && droppedThisTurn(linesNow(world, storyId), was.id)) throw new UserError(`${was.name} dropped this turn, and Hex moves on "on a later turn". Wait for ${caster.name}'s next turn.`, 409);
  }

  // A spell their species or a feat gives is cast with the ability of that, and is no spell of their class.
  const by = known.ability ? { ability: known.ability, dc: null, attack: null } : casting;
  const ofClass = known.born !== true;
  const modifier = abilityModifier(sheet.scores[by.ability]);
  // What the caster's class adds to a casting.
  const theirs = classStateOf(sheet);
  const levelAs = (key: ClassKey): number => levelIn(theirs, key);
  /** They have the subclass the book gives that class, from a level of it. */
  const subAs = (key: ClassKey, from = SUBCLASS_LEVEL): boolean => stateIn(theirs, key)?.sub === true && levelAs(key) >= Math.max(SUBCLASS_LEVEL, from);
  /** This is a spell of that class of theirs, and no other class's or a species' or a feat's. */
  const spellOf = (key: ClassKey): boolean => ofClass && levelAs(key) > 0 && (!theirs?.parts || known.of?.includes(key) === true);
  // classes/sorcerer/sorcerer-class-features/level-1-innate-sorcery: "The spell save DC of your Sorcerer spells
  // increases by 1", and "You have Advantage on the attack rolls of Sorcerer spells you cast".
  const innate = spellOf("sorcerer") && isOn(world, storyId, caster.id, "innate-sorcery");
  // classes/cleric/cleric-subclass-life-domain/level-3-disciple-of-life: "When a spell you cast with a spell slot
  // restores Hit Points to a creature, that creature regains additional Hit Points on the turn you cast the spell.
  // The additional Hit Points equal 2 plus the spell slot's level."
  const disciple = subAs("cleric") && (how === "slot" || how === "pact") ? 2 + slot : 0;
  // classes/wizard/wizard-subclass-evoker/level-3-potent-cantrip: "When you cast a cantrip at a creature and you miss
  // with the attack roll or the target succeeds on a saving throw against the cantrip, the target takes half the
  // cantrip's damage (if any) but suffers no additional effect."
  const potent = subAs("wizard") && entry.level === 0 && how !== "again";
  const dc = spellSaveDc(sheet, by) + (innate ? 1 : 0);
  const bonus = spellAttackBonus(sheet, by);
  // A dart, ray or beam is its own roll, and its dice never grow: what a higher spell slot or level brings is one more of them.
  const shots = effect ? spellShots(entry.name) : undefined;
  // spells/spell-descriptions/call-lightning: "Under such conditions, the spell's damage increases by 1d10."
  const sky = entry.name === CALL_LIGHTNING && how !== "again" ? skyNow(world, storyId) : undefined;
  if (sky === "roof" && r.storm === true) throw new UserError(NO_SKY, 409);
  const storm = entry.name === CALL_LIGHTNING && (how === "again" ? heldStorm(world, storyId, caster.id) : sky !== "roof" && (typeof r.storm === "boolean" ? r.storm : sky === "storm"));
  let dice = effect ? effectDice(effect, { above: (entry.level > 0 && !shots ? slot - entry.level : 0) + stormDice({ storm }), casterLevel: casting.level, modifier }) : { damage: [], heal: null };
  if (its?.effect?.chosen && choice) dice = { ...dice, damage: dice.damage.map((p) => (p.kind === its.effect!.chosen ? { ...p, kind: choice as DamageType } : p)) };
  // Larger dice for somebody who is hurt already.
  const wounded = its?.effect?.hurtSides && targets.length === 1 ? standingNow(world, storyId, targets[0]!.id, events) : undefined;
  if (wounded && wounded.hp < vitalsNow(world, storyId, targets[0]!.id).hpMax) dice = { ...dice, damage: dice.damage.map((p) => ({ ...p, sides: its!.effect!.hurtSides! })) };
  if (bead && bead.turns > 0) {
    dice = { ...dice, damage: dice.damage.map((p) => ({ ...p, count: p.count + bead.turns })) };
  }
  const turns = r.turned === true && ofClass ? ownTurns(theirs) : undefined;
  if (r.turned === true && !turns) throw new UserError(`The damage of ${caster.name}'s spells is of their own types.`);
  if (turns) dice = { ...dice, damage: dice.damage.map((p) => ({ ...p, kind: turns.kind })) };
  // Transmuted Spell: "change that damage type to one of the other listed types".
  if (bent("transmuted-spell")) {
    const listed = (kind: string): boolean => (TRANSMUTE_TYPES as readonly string[]).includes(kind);
    const want = typeof r.transmuted === "string" ? r.transmuted.trim().toLowerCase() : "";
    const to = TRANSMUTE_TYPES.find((k) => k.toLowerCase() === want);
    if (!to) throw new UserError(`Say which damage type Transmuted Spell makes it: ${TRANSMUTE_TYPES.slice(0, -1).join(", ")} or ${TRANSMUTE_TYPES.at(-1)}.`);
    const from = [...new Set(dice.damage.map((p) => p.kind).filter(listed))];
    if (from.every((k) => k === to)) throw new UserError(`${entry.name} deals ${to} damage already.`);
    dice = { ...dice, damage: dice.damage.map((p) => (listed(p.kind) ? { ...p, kind: to } : p)) };
    did("transmuted-spell", META_WORDS.transmuted(from, to), { kind: to });
  }
  const die = (sides: number): number => dieOf(caster.id, sides);
  const chose = (pick: string, option: string): boolean => (theirs?.picks?.[pick] ?? []).includes(option);
  /** What the caster's class did to this casting, a line each, for the player's screen. */
  const ownWhy: string[] = quick?.yours ? [`For the story to tell: ${quick.yours}`] : [];
  // What went with it of their belongings, and what of that is gone from them. Of a spell that fails as it is cast, or
  // that a Counterspell unmakes, nothing is used up: it is the spell that consumes it.
  const usedUp: Pick<DiceRoll, "goods"> = things?.takes ? { goods: { personId: caster.id, who: caster.name, ...things.takes } } : {};
  const tookSays = things && things.gone.length > 0 ? `It uses up what ${caster.name} had for it: ${things.gone.join(" and ")}.` : "";
  if (things?.says) ownWhy.push(`Material component: ${things.says}.`, ...things.opened.map((p) => opensSays(caster.name, p)));
  // spells/spell-descriptions/slow: "If it casts a spell with a Somatic component, there is a 25 percent chance the
  // spell fails as a result of the target making the spell's gestures too slowly." A d100 for whoever is slowed. The
  // spell was cast all the same: what it took of the turn, the spell slot and the Sorcery Points are spent, and a
  // spell they held is let go of where this one would have been held ("You lose Concentration on an effect the
  // moment you start casting a spell that requires Concentration", rules-glossary/rules-definitions/concentration).
  // Subtle Spell casts "without any Verbal, Somatic, or Material components", so there is nothing to make too slowly.
  // rules-glossary/rules-definitions/hide-action: hidden until "you cast a spell with a Verbal component". A spell
  // that has none, or is cast with Subtle Spell, is said by its line to be one: whoever was hidden stays so.
  if (storm && how !== "again") ownWhy.push(stormSays(caster.name));
  const silent = { ...(storm ? { storm: true as const } : {}), ...(!entry.components.verbal || bent("subtle-spell") || opts.releases ? { silent: true as const } : {}), ...(quick ? { quick: quick.name, ...(quick.reaction ? { quickReaction: true as const } : quick.action ? { quickAction: true as const } : quick.legend ? { quickLegend: true as const } : {}) } : {}) };
  const slowedBy = how !== "again" && !opts.releases && entry.components.somatic && !bent("subtle-spell") ? lastingNow(world, storyId).find((g) => g.what === "slowed" && g.personId === caster.id) : undefined;
  if (slowedBy) {
    const gestures = die(100);
    const says = `${slowedBy.source}: a spell with gestures fails on ${SLOW_FAILS} or lower on a d100. A ${gestures}: `;
    if (gestures <= SLOW_FAILS) {
      const letGo = entry.concentration && state.holding ? state.holding : "";
      // Empowered Spell is paid for when it changes a die, and no die was thrown.
      const paidFor = meta.ids.filter((i) => i !== "empowered-spell");
      const points = paidFor.reduce((sum, i) => sum + (meta.costs[i] ?? 0), 0);
      const spent = how === "slot" || how === "pact" ? `${castCost({ how, slot, level: entry.level })} It is spent all the same.` : how === "day" ? "One of its castings for the day is spent all the same." : "What it took of the turn is spent all the same.";
      const failed: CastRoll = {
        personId: caster.id,
        ...silent,
        who: caster.name,
        spell: entry.name,
        level: entry.level,
        how,
        slot,
        concentration: false,
        dropped: letGo,
        dc,
        bonus,
        rolled: [],
        results: [],
        own: [`${says}the spell fails. ${spent}`],
        ...(paidFor.length > 0 ? { meta: paidFor.map((i) => ({ id: i, name: metaName(i), cost: meta.costs[i] ?? 0, says: `${metaName(i)}: spent on a spell that failed.` })) } : {}),
        fizzled: { source: slowedBy.source, roll: gestures },
      };
      const stopped: Held | undefined = letGo ? { personId: caster.id, who: caster.name, spell: letGo, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] } : undefined;
      return write([castHead(failed), "Nothing comes of the spell.", castHolds(failed)].filter((p) => p !== "").join(" "), {
        label: "",
        sides: 0,
        rolled: 0,
        bonus: 0,
        total: 0,
        cast: failed,
        ...(owns.spent.length > 0 ? { own: [owns] } : {}),
        ...paid,
        ...(stopped ? { held: stopped } : {}),
        ...(points > 0 ? { use: { personId: caster.id, who: caster.name, action: "metamagic", name: "Metamagic", spent: [{ id: "sorcery-points", by: points }], what: paidFor.map(metaName).join(", "), notes: [] } } : {}),
      });
    }
    ownWhy.push(`${says}it is cast.`);
  }
  // rules-glossary/rules-definitions/ready-action: "When you Ready a spell, you cast it as normal (expending any resources
  // used to cast it) but hold its energy, which you release with your Reaction when the trigger occurs." "Holding on to"
  // it "requires Concentration", whether the spell itself does or not, so what they held before is let go of.
  if (opts.readies) {
    const readied = opts.readies(slot);
    const cast: CastRoll = { personId: caster.id, ...silent, who: caster.name, spell: entry.name, level: entry.level, how, slot, concentration: true, dropped: state.holding, dc, bonus, rolled: [], results: [], ...(ownWhy.length > 0 ? { own: ownWhy } : {}), readied: readyHeld(readied) };
    return write([castHead(cast), tookSays, castHolds(cast)].filter((p) => p !== "").join(" "), { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, cast, readied, ...(owns.done.length > 0 ? { own: [owns] } : {}), ...usedUp, ...paid });
  }
  if (bead && bead.turns > 0) ownWhy.push(beadGrew(bead.turns));
  if (reaim) ownWhy.push(`It is the casting of ${entry.name} that was turned from somebody else, at a new target: ${entry.level > 0 ? "no spell slot, and " : ""}nothing more of the turn.`);
  // spells/spell-descriptions/sanctuary: "any creature who targets the warded creature with an attack roll or a
  // damaging spell must succeed on a Wisdom saving throw or either choose a new target or lose the attack or spell.
  // This spell doesn't protect the warded creature from areas of effect." A spell the app rolls an attack or damage
  // for is one, unless it fills an area. The saving throw comes before anything of the spell is rolled; when it fails,
  // the casting is this line, at what the spell costs, and the same spell at somebody else next costs nothing more.
  if (effect && (effect.attack || effect.damage.length > 0) && (effect.attack || !fillsArea(entry.name, spellText(entry)))) {
    for (const t of targets) {
      const ward = wardOn(world, storyId, t.id);
      if (!ward) continue;
      const saved = wardSave(world, storyId, caster, ward);
      if (saved.check.success) {
        ownWhy.push(passedWhy(ward.source, saved, t.name));
        continue;
      }
      const letGo = how !== "again" && entry.concentration && state.holding ? state.holding : "";
      const paidFor = meta.ids.filter((i) => i !== "empowered-spell");
      const points = paidFor.reduce((sum, i) => sum + (meta.costs[i] ?? 0), 0);
      const turned: Turned = { personId: caster.id, who: caster.name, targetId: t.id, target: t.name, source: ward.source, by: ward.by, kind: "spell", name: entry.name, ...(entry.level > 0 ? { slot } : {}) };
      const lost: CastRoll = {
        personId: caster.id,
        ...silent,
        who: caster.name,
        spell: entry.name,
        level: entry.level,
        how,
        slot,
        concentration: false,
        dropped: letGo,
        dc,
        bonus,
        rolled: [],
        results: [],
        own: [...ownWhy, ...saved.check.because, `${ward.source} on ${t.name}: a Wisdom saving throw of ${saved.total} against ${saved.check.dc} fails.`, turnedWhy(turned)],
        ...(paidFor.length > 0 ? { meta: paidFor.map((i) => ({ id: i, name: metaName(i), cost: meta.costs[i] ?? 0, says: `${metaName(i)}: spent on a spell that was turned.` })) } : {}),
        turned: { target: t.name, source: ward.source },
      };
      const stopped: Held | undefined = letGo ? { personId: caster.id, who: caster.name, spell: letGo, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] } : undefined;
      return write([castHead(lost), castHolds(lost)].filter((p) => p !== "").join(" "), {
        label: "",
        sides: 0,
        rolled: 0,
        bonus: 0,
        total: 0,
        cast: lost,
        ...(owns.spent.length > 0 ? { own: [owns] } : {}),
        turned,
        ...paid,
        ...(stopped ? { held: stopped } : {}),
        ...(points > 0 ? { use: { personId: caster.id, who: caster.name, action: "metamagic", name: "Metamagic", spent: [{ id: "sorcery-points", by: points }], what: paidFor.map(metaName).join(", "), notes: [] } } : {}),
      });
    }
  }
  // Who gets how many of its darts, rays or beams: someone named more than once gets one for each time, and what is
  // left over goes round those named (src/shared/rulebook-shots.ts).
  let each = targets;
  const struck = new Map<number, number>();
  if (shots && targets.length > 0) {
    const count = shotCount(shots, { level: entry.level, slot, casterLevel: casting.level });
    const shared = shareShots(count, namedIds);
    if ("problem" in shared) throw new UserError(`${entry.name} has ${shotsWords(shots, count)}${entry.level > 0 && shots.perSlot ? ` with a level ${slot} spell slot` : ""}, and more than that were asked for.`);
    for (const x of shared.to) struck.set(x.id, x.count);
    const whose = (personId: number) => targets.find((t) => t.id === personId)!;
    if (!shots.sure) each = opts.again?.order?.length === count ? opts.again.order.map(whose) : shared.to.flatMap((x) => Array.from({ length: x.count }, () => whose(x.id)));
    if (count > 1) {
      const said = shotsWords(shots, count);
      ownWhy.push(`${said[0]!.toUpperCase()}${said.slice(1)}: ${shared.to.map((x) => `${x.count} at ${whose(x.id).name}`).join(", ")}.`);
    }
  }
  if (way?.answers) owns.done.push({ id: SPELL_ANSWER, name: entry.name, says: way.says });
  else if (way) ownWhy.push(way.says);
  if (turns) ownWhy.push(`${turns.feature}: the damage is ${turns.kind}.`);
  ownWhy.push(...owns.done.map((d) => d.says));
  const spellPlus = how === "again" ? undefined : ownSpellPlus(theirs, hitsOf(world, storyId).used(caster.id));

  // classes/wizard/wizard-subclass-evoker/level-14-overchannel: "When you cast a Wizard spell with a spell slot of
  // levels 1-5 that deals damage, you can deal maximum damage with that spell on the turn you cast it."
  const overchannel = r.overchannel === true;
  if (overchannel) {
    if (!mayOverchannel(theirs)) throw new UserError(`${caster.name} has no Overchannel: it is an Evoker's, from Wizard level 14.`);
    if (!spellOf("wizard")) throw new UserError(`Overchannel is for a Wizard's own spells, and ${entry.name} comes to them another way.`);
    if (how !== "slot" || slot > OVERCHANNEL_TOP) throw new UserError(`Overchannel is for a spell cast with a spell slot of level 1 to ${OVERCHANNEL_TOP}.`);
    if (dice.damage.length === 0) throw new UserError(`The app rolls no damage for ${entry.name}, so there is nothing for Overchannel to raise.`);
    ownWhy.push("Overchannel: every damage die counts as its highest number.");
  }
  const damageDie = overchannel ? (sides: number): number => sides : die;
  // Empowered Spell: "When you roll damage for a spell, you can spend 1 Sorcery Point to reroll a number of the damage
  // dice up to your Charisma modifier (minimum of one), and you must use the new rolls." Asked for with the casting,
  // it is used on the first damage roll that has a die below its average, and costs nothing when none has.
  let empoweredSays = "";
  /** `own`: how many of the parts are the spell's own damage. What a Hex adds besides is not. */
  const empowerNow = (thrown: DamageRolled[], own = thrown.length): DamageRolled[] => {
    if (!bent("empowered-spell") || empoweredSays) return thrown;
    const mine = thrown.slice(0, own);
    const picks = empowerPicks(mine, metaCount(charisma));
    if (picks.length === 0) return thrown;
    const again = empoweredDice(mine, picks, die);
    empoweredSays = META_WORDS.empowered(again.was, again.now);
    return [...again.rolled, ...thrown.slice(own)];
  };
  // spells/spell-descriptions/ray-of-enfeeblement: "it also subtracts 1d8 from all its damage rolls". A spell's damage
  // roll is one of theirs: the d8 is thrown for each roll the casting makes, and never for healing.
  const feeble = lastingFeeble(lastingNow(world, storyId), caster.id);
  const feebleNow = (fell: DamageRolled[]): DamageRolled[] => {
    const thrown = ownTwos(classStateOf(sheet), fell);
    if (!feeble || !thrown.some((d) => d.dice.length > 0)) return thrown;
    const off = die(feebleDie(feeble));
    ownWhy.push(feebleDamageWhy(feeble, off));
    return lessDamage(thrown, off);
  };
  // classes/cleric/cleric-subclass-life-domain/level-17-supreme-healing: "don't roll those dice for the healing;
  // instead use the highest number possible for each die."
  const supreme = subAs("cleric", 17);
  // A feat of the world's own can have a healing die that shows a 1 thrown again.
  const mends = ownRethrows(classStateOf(sheet), "healing");
  let mended = 0;
  const healDie = supreme ? (sides: number): number => sides : mends ? rethrown(die, () => (mended += 1)) : die;

  // What a class adds to a spell's damage. On every damage roll of a cantrip: Potent Spellcasting
  // (classes/cleric/cleric-class-features/level-7-blessed-strikes and classes/druid/druid-class-features/level-7-elemental-fury,
  // "Add your Wisdom modifier to the damage you deal with any Cleric cantrip").
  const everyTime =
    entry.level === 0 && (how !== "again" || goesAgain?.waits) && ((spellOf("cleric") && levelAs("cleric") >= 7 && chose("blessed-strikes", "potent-spellcasting")) || (spellOf("druid") && levelAs("druid") >= 7 && chose("elemental-fury", "potent-spellcasting")))
      ? Math.max(0, abilityModifier(sheet.scores.wis))
      : 0;
  // On one damage roll of the spell: an Evoker's Empowered Evocation (classes/wizard/wizard-subclass-evoker/level-10-empowered-evocation,
  // "Whenever you cast a Wizard spell from the Evocation school, you can add your Intelligence modifier to one damage roll of that spell") ...
  const empowered = spellOf("wizard") && subAs("wizard", 10) && entry.school === "Evocation" && how !== "again" ? Math.max(0, abilityModifier(sheet.scores.int)) : 0;
  // ... and a Draconic Sorcerer's Elemental Affinity (classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-6-elemental-affinity,
  // "when you cast a spell that deals damage of that type, you can add your Charisma modifier to one damage roll of that spell").
  const kin = subAs("sorcerer", 6) && how !== "again" ? AFFINITIES.find((kind) => chose("affinity", kind.toLowerCase())) : undefined;
  const affinity = kin && dice.damage.some((p) => p.kind === kin) ? Math.max(0, abilityModifier(sheet.scores.cha)) : 0;
  // classes/warlock/eldritch-invocation-options/agonizing-blast: "Choose one of your known Warlock cantrips that deals
  // damage. You can add your Charisma modifier to that spell's damage rolls."
  const agonizing =
    spellOf("warlock") && entry.level === 0 && how !== "again" && levelAs("warlock") >= 2 && blastOf(sheet, "agonizing-blast", entry) ? Math.max(0, abilityModifier(sheet.scores.cha)) : 0;
  // classes/warlock/eldritch-invocation-options/repelling-blast: "Choose one of your known Warlock cantrips that requires an
  // attack roll. When you hit a Large or smaller creature with that cantrip, you can push the creature up to 10 feet straight away from you."
  const repels = spellOf("warlock") && entry.level === 0 && how !== "again" && levelAs("warlock") >= 2 && blastOf(sheet, "repelling-blast", entry);
  /** Whom it drove back, and how many feet: they stand beside nobody after it, as after a weapon's Push. */
  const driven = new Map<number, number>();
  const shoves = r.plain === true ? undefined : shoveOf(entry.name);
  /** Whom it drew to its caster, and how many feet. */
  const drawn = new Map<number, number>();
  const everyRoll = plusOn(dice.damage, everyTime + agonizing);
  const firstRoll = plusOn(plusOn(everyRoll, empowered), affinity, kin);
  let first = true;
  /** The damage to roll now: the first roll of the casting carries what a class adds once. */
  const damageNow = (): DamagePart[] => {
    if (!first) return everyRoll;
    first = false;
    if (everyTime > 0) ownWhy.push(`Potent Spellcasting: ${everyTime} more damage, their Wisdom modifier.`);
    if (agonizing > 0) ownWhy.push(`Agonizing Blast: ${agonizing} more on each damage roll, their Charisma modifier.`);
    if (empowered > 0) ownWhy.push(`Empowered Evocation: ${empowered} more on one damage roll, their Intelligence modifier.`);
    if (affinity > 0) ownWhy.push(`Elemental Affinity: ${affinity} more on one roll of ${kin} damage, their Charisma modifier.`);
    return firstRoll;
  };

  // playing-the-game/damage-and-healing/saving-throws-and-damage/damage-against-multiple-targets:
  // "roll the damage once for all the targets". Healing for several is rolled once the same way.
  let rolled: DamageRolled[] = [];
  // Damage that asks nobody for a roll, of a spell of the world's own.
  const sureHurt = its !== undefined && !!effect && !effect.attack && !effect.save && !effect.heal && dice.damage.length > 0;
  if ((effect?.save || sureHurt) && dice.damage.length > 0) rolled = empowerNow(feebleNow(rollDamage(damageNow(), false, damageDie)));
  if (effect?.heal && dice.heal) {
    rolled = rollDamage([dice.heal], false, healDie);
    if (supreme && dice.heal.count > 0) ownWhy.push("Supreme Healing: every healing die counts as its highest number.");
    if (mended > 0) ownWhy.push(rethrownWhy(mends, mended));
  }
  const halved = rolled.map((d) => ({ ...d, total: Math.floor(d.total / 2) }));

  const free = concentrationFreeFrom(entry);
  // Bestow Curse from a level 5 spell slot: "the spell doesn't require Concentration" (src/shared/rulebook-mind.ts).
  const lasts = spellLeaves(entry.name)?.lasts?.(slot);
  const concentration = entry.concentration && how !== "again" && !(free > 0 && slot >= free) && !lasts?.free && !shaper?.plain;
  // "You lose Concentration on an effect the moment you start casting a spell that requires Concentration": should the
  // new spell hurt its own caster, it is the new one that their saving throw keeps.
  const spellsNow: SpellEvent[] = concentration ? [...spellsSoFar, { type: "cast", personId: caster.id, spell: entry.name, how, slot, concentration, ...(bent("extended-spell") ? { extended: true as const } : {}) }] : spellsSoFar;

  // A Goliath's gift, asked for with the casting: it goes with the first of its attack rolls that hits and does damage.
  const wants = r.gift === true && effect?.attack ? giftReady(world, storyId, caster.id) : null;
  let gift: GiftDone | undefined;

  /** No fight is on: nothing is counted by turns. */
  const fighting = turnDone(linesNow(world, storyId), caster.id) !== null;
  const results: CastResult[] = [];
  // Whoever a Sundering Blow's +5 was already used against in this casting: it is for one attack roll, the next.
  const sunderedAt = new Set<number>();
  // What answers a blow once has answered for the whole casting: a page for everyone on it, Relentless Endurance for a second beam.
  const endured = noneEndured();
  // spells/spell-descriptions/mirror-image: the duplicates around whoever a spell attack of this casting hits, and how
  // many each ray leaves (docs/rulebook.md R103). "A creature is unaffected by this spell if it has the Blinded
  // condition, Blindsight, or Truesight."
  const mirrors = new Map<number, { given: Given; was: number; left: number } | null>();
  const mirrorOf = (personId: number): { given: Given; was: number; left: number } | null => {
    if (!mirrors.has(personId)) {
      const given = imageOn(world, storyId, personId);
      mirrors.set(personId, given ? { given, was: given.amount ?? 0, left: given.amount ?? 0 } : null);
    }
    return mirrors.get(personId) ?? null;
  };
  const seesTrue = unfooled(world, storyId, caster.id);
  // The Hit Points each had as the spell reached them, what the spell did to them by those, and what is said of it.
  const hpWas = new Map<number, number>();
  const does = new Map<number, PowerDoes>();
  const said = new Map<CastResult, string[]>();
  const saying = (res: CastResult, words: string): void => void said.set(res, [...(said.get(res) ?? []), words]);
  let pool = MASS_HEAL_POOL;
  /** Whose Death Ward stood before what would have killed them outright. */
  const warded_: number[] = [];
  // Prismatic Spray: the damage of a color is rolled once for all it strikes, and what the other two leave (rulebook-prism.ts).
  const ofColor = new Map<string, DamageRolled[]>();
  const rayLeaves = new Map<number, Leaves[]>();
  let evoked = empowered;
  let kinned = kin ? Math.max(0, abilityModifier(sheet.scores.cha)) : 0;
  const rayDamage = (ray: Ray): DamageRolled[] => {
    if (!ray.kind) return [];
    if (!ofColor.has(ray.color)) {
      const plus = evoked + (ray.kind === kin ? kinned : 0);
      if (evoked > 0) ownWhy.push(`Empowered Evocation: ${evoked} more on one damage roll, their Intelligence modifier.`);
      if (ray.kind === kin && kinned > 0) ownWhy.push(`Elemental Affinity: ${kinned} more on one roll of ${kin} damage, their Charisma modifier.`);
      evoked = 0;
      if (ray.kind === kin) kinned = 0;
      ofColor.set(ray.color, empowerNow(feebleNow(rollDamage([{ ...rayDice(ray.kind), plus }], false, damageDie))));
    }
    return ofColor.get(ray.color)!;
  };
  // monsters-a-z/tarrasque: "If the tarrasque is targeted by a *Magic Missile* spell or a spell that requires a ranged attack
  // roll, roll 1d6." One die for the whole of a casting, whatever it sends at them (docs/rulebook.md R288).
  const shells = new Map<number, { name: string; who: string; rolled: number }>();
  if (effect && (effect.attack === "ranged" || (effect.sure && entry.name === "Magic Missile"))) {
    for (const t of new Set(each)) {
      const shell = traitOf(sheetIn(world, storyId, t.id), "reflects");
      if (!shell || t.id === caster.id) continue;
      const rolled = dieOf(t.id, 6);
      shells.set(t.id, { name: shell.name, who: t.name, rolled });
      ownWhy.push(reflectsWhy(shell.name, rolled, t.name, caster.name));
      if (rolled < REFLECTS_AT) continue;
      // "turning the caster into the target"
      struck.set(caster.id, (struck.get(caster.id) ?? 0) + (struck.get(t.id) ?? 1));
      each = each.map((x) => (x.id === t.id ? caster : x));
    }
  }
  for (const target of each) {
    const targetSheet = sheetIn(world, storyId, target.id);
    const shell = shells.get(target.id);
    // A raging Barbarian takes half of Bludgeoning, Piercing and Slashing damage.
    const plainVitals = vitalsNow(world, storyId, target.id);
    // Somebody whom spells hurt half as much has Resistance to all a spell does.
    const proof = ownSpellproof(classStateOf(targetSheet));
    const theirs_ = proof ? { ...plainVitals, resist: [...DAMAGE_TYPES] } : plainVitals;
    const vitals = pierced(classStateOf(sheet), theirs_, [], true).v;
    const max = vitals.hpMax;
    const before = standingNow(world, storyId, target.id, events);
    // playing-the-game/damage-and-healing: "A dead creature has no Hit Points and can't regain them unless it is first
    // revived." Aid has nothing to add to.
    if (aiding && before.state === "dead") throw new UserError(`${target.name} is dead: ${AID} has no Hit Points to add to. Leave them out of it.`, 409);
    if (effect && before.state === "dead") {
      // One meant for somebody whom an earlier one of the same casting killed is not thrown.
      if (shots && results.some((x) => x.targetId === target.id)) {
        ownWhy.push(`A ${shots.one} meant for ${target.name} was not thrown: they were dead before it left.`);
        continue;
      }
      throw new UserError(`${target.name} is dead. Leave them out of it.`, 409);
    }
    const result: CastResult = { targetId: target.id, target: target.name, damage: [] };
    let crit = false;
    /** What a spell adds to the blow it goes with, thrown before its saving throw; and what it deals in place of the blow. */
    let struckFirst: DamageRolled[] = [];
    let swapped: DamageRolled[] | undefined;
    // What a spell cast as a blow lands adds to that blow (docs/rulebook.md R134): a die more for each spell slot level
    // above its own, and Divine Smite's die more "if the target is a Fiend or an Undead", by their sheet.
    const extra = goesWith && struckNow && struckNow.targetId === target.id ? onHitDamage(entry.name, goesWith, { level: entry.level, slot, target: target.name, kind: kindOf(targetSheet) }) : null;
    if (struckNow && struckNow.targetId === target.id) result.strike = { with: struckNow.name, ...(struckNow.hit ? {} : { missed: true as const }), ...(struckNow.crit && extra && extra.parts.length > 0 ? { crit: true as const } : {}) };
    if (effect?.attack) {
      const attack: Attack = { name: entry.name, reach: effect.attack, span: entry.range, bonus, damage: dice.damage, rider: "" };
      // Hex and Hunter's Mark: "whenever you hit it with an attack roll", and a spell's attack roll is one.
      const mark = how === "again" ? null : markStrike(heldSoFar, caster.id, target.id, theirs);
      const lean = leanNow(world, storyId, caster.id, target.id, target.name, stance, effect.attack === "ranged" ? "ranged" : "melee");
      // A spell's attack roll is an attack roll: someone who attacked recklessly is an easier mark for it too (docs/rulebook.md R60).
      const wild = reckless.fighting && reckless.reckless.has(target.id) ? [wildAgainst(target.name)] : [];
      const within = effect.attack === "melee" || stance.near.get(spot.id)?.has(target.id) === true;
      const blindTo = unseenNow(world, storyId, caster.id, target.id, { close: within });
      const blindOf = unseenNow(world, storyId, target.id, caster.id, { close: within });
      // What of a spell's shot a feat of the world's own passes by (docs/rulebook.md R189).
      const shot = ownShot(classStateOf(sheet), {
        ...PLAIN_ATTACK,
        how: effect.attack,
        close: effect.attack === "melee" || stance.near.get(spot.id)?.has(target.id) === true,
        ...(effect.attack === "ranged" ? { closeFree: getSetting(world).shotsFree === true, crowded: pressedBy(world, storyId, stance, spot.id), cover: mapAim(world, storyId, spot.id, target, { span: "" }, "ranged")?.cover ?? "none" } : {}),
        advantage: r.advantage === true || innate || lean.better.length > 0 || wild.length > 0 || !!mark?.advantage,
        disadvantage: r.disadvantage === true || lean.worse.length > 0,
      }, { ranged: effect.attack === "ranged", spell: true });
      const plan = planAttack(attack, conditionsFor(names(caster.id), own), conditionsFor([...names(target.id), ...(stance.prone.has(target.id) ? ["Prone"] : [])], before), vitals.ac, shot.input, {
        features: sheet.features,
        weapon: false,
        targetFeatures: targetSheet.features,
        ...(plainNow(world, storyId, target.id) ? { plain: plainNow(world, storyId, target.id) } : {}),
        // Who sees whom where a spell's area is Heavily Obscured (docs/rulebook.md R116).
        ...(blindTo ? { unseenTarget: unseenTargetWhy(caster.name, target.name, blindTo) } : {}),
        ...(blindOf ? { unseenAttacker: unseenAttackerWhy(caster.name, target.name, blindOf) } : {}),
      });
      evenOut(world, storyId, caster.id, plan);
      plan.because.push(...shot.why);
      if (innate && r.advantage !== true) plan.because.unshift("Innate Sorcery: Advantage.");
      if (mark?.advantage) plan.because.unshift(mark.advantage);
      plan.because.unshift(...lean.better, ...wild, ...lean.worse, ...lean.notes);
      if (plan.cannot) throw new UserError(plan.cannot, 409);
      // Bless and Bane: a d4 on the attack roll, or off it.
      const d4 = d4sNow(world, storyId, caster.id, (sides) => dieOf(caster.id, sides), { kind: "attack", target: target.id });
      plan.bonus += d4.plus;
      plan.because.push(...d4.because);
      // A Barbarian's Sundering Blow on the target: "the next attack roll made by another creature against the target
      // gains a +5 bonus to the roll", and a spell's attack roll is one.
      const sundered = sunderedAt.has(target.id) ? null : lastingPlus(lastingNow(world, storyId), caster.id, target.id, target.name);
      if (sundered) {
        sunderedAt.add(target.id);
        plan.bonus += sundered.amount;
        plan.because.push(sundered.why);
      }
      // A Reaction that answers this roll of the spell, made again on the same dice (docs/rulebook.md R148).
      const answer = opts.again?.at === target.id && opts.again.roll === results.length ? opts.again.answer : undefined;
      // A Mummy Lord's Whirlwind of Sand: so much more Armor Class against this one alone (R253).
      if (answer?.guard) {
        plan.ac += answer.guard;
        plan.because.push(`${answer.name}: ${answer.guard} more Armor Class against this attack.`);
      }
      if (answer?.off) {
        plan.penalty += answer.off;
        plan.because.push(`${answer.name}: ${answer.off} comes off the attack roll.`);
      }
      // A Goblin Boss's Redirect Attack: the roll was made before this one was its target (docs/rulebook.md R232).
      if (answer?.meant) {
        plan.mode = answer.meant.mode;
        plan.because.push(meantWhy(answer));
      }
      const thrown = attackFor(world, storyId, caster.id, plan);
      // "Each time a creature hits you with an attack roll": a d6 for each duplicate that is left, thrown by whoever
      // has them. Struck, the ray does nothing a hit does, and nothing a miss does either.
      const mirror = thrown.hit ? mirrorOf(target.id) : null;
      const image = mirror && mirror.left > 0 && !seesTrue ? imageThrow(mirror.given, target, mirror.left) : undefined;
      const mirrored = image?.struck === true;
      if (mirror && mirrored) mirror.left = image!.left;
      if (mirrored) {
        thrown.hit = false;
        thrown.crit = false;
      }
      // monsters-a-z/rakshasa: "the attack rolls of spells automatically miss it".
      const proofed = hasFeature(targetSheet.features, "greater-magic-resistance");
      if (shell || proofed) {
        thrown.hit = false;
        thrown.crit = false;
        plan.because.push(shell ? shellWhy(shell.name) : SPELL_PROOF_MISS);
      }
      crit = thrown.crit;
      result.attack = {
        how: plan.how,
        mode: plan.mode,
        dice: thrown.dice,
        bonus: plan.bonus,
        penalty: plan.penalty,
        ac: plan.ac,
        hit: thrown.hit,
        crit: thrown.crit,
        because: [
          ...plan.because.filter((b) => !(b === "Advantage, as asked." && r.advantage !== true) && !(b === "Disadvantage, as asked." && r.disadvantage !== true)),
          ...thrown.notes,
          ...(image ? [image.why] : mirror && mirror.left > 0 && seesTrue ? [unfooledWhy(mirror.given.source, caster.name, seesTrue)] : []),
        ],
        ...(image?.image ? { image: image.image } : {}),
      };
      if (shell) {
        // "the tarrasque is unaffected": nothing that a miss would do does it either.
      } else if (mirrored) {
        // Nothing of the spell reaches them: "The duplicates otherwise ignore all other damage and effects."
      } else if (thrown.hit) {
        const spellParts = damageNow();
        // Bestow Curse: "If you deal damage to the target with an attack roll or a spell", with the attack's own dice.
        const wither = spellParts.length > 0 ? witherOf(lastingNow(world, storyId), caster.id, target.id) : undefined;
        if (wither) result.attack.because.push(witherWhy(wither.source));
        result.damage = empowerNow(feebleNow(rollDamage([...spellParts, ...(mark ? [mark.damage] : []), ...(wither ? [WITHERS] : [])], thrown.crit, damageDie)), spellParts.length);
        // A boon's: a 20 on the die, and the raised score is extra damage of the spell's own type (docs/rulebook.md R187).
        const fury = thrown.used === 20 && result.damage.length > 0 ? ownFury(classStateOf(sheet)) : undefined;
        if (fury) {
          result.damage = [...result.damage, { kind: result.damage[0]!.kind, dice: [], sides: 0, plus: fury.plus, total: fury.plus }];
          result.attack.because.push(`${fury.feature}: a 20 on the die, ${fury.plus} more damage.`);
        }
        if (mark) result.attack.because.push(mark.why);
        if (answer && (answer.halve || answer.less)) {
          const less = lessened(result.damage, answer);
          result.damage = less.parts;
          result.attack.because.push(lessWhy(answer, less.before, less.after));
        }
      }
      // Acid Arrow: "On a miss, the arrow splashes the target with acid for half as much of the initial damage only."
      // An Evoker's Potent Cantrip does the same for a cantrip that misses.
      else if (effect.half || (potent && dice.damage.length > 0)) {
        const whole = empowerNow(feebleNow(rollDamage(damageNow(), false, damageDie)));
        result.damage = whole.map((d) => ({ ...d, total: Math.floor(d.total / 2) }));
        result.attack.because.push(`${effect.half ? "Half the damage on a miss" : "Potent Cantrip: half the damage on a miss"}: ${damageNumbers(whole)}, halved.`);
      }
    } else if (effect?.sure && shots) {
      const count = struck.get(target.id) ?? 1;
      // spells/spell-descriptions/shield: "you take no damage from Magic Missile", until their next turn begins.
      const shield = entry.name === "Magic Missile" && lastingNow(world, storyId).some((g) => g.personId === target.id && g.what === "ac" && g.source === "Shield");
      result.sure = { one: shots.one, count, ...(shield ? { stopped: "their Shield" } : shell ? { stopped: `their ${shell.name}` } : {}) };
      if (!shield && !shell) result.damage = empowerNow(Array.from({ length: count }, () => feebleNow(rollDamage(damageNow(), false, damageDie))).flat());
    } else if (heats && damageTaken(rolled, vitals).taken <= 0) {
      // "If a creature is holding or wearing the object and takes the damage from it": unhurt, there is nothing to save against.
      result.damage = rolled;
      result.more = `The ${choice} does not hurt them, so they make no saving throw.`;
    } else if (sureHurt) {
      result.damage = rolled;
    } else if (its?.onHit?.instead && extra && struckNow) {
      // Its damage takes the place of the blow's: the difference between the two is all there is left to do.
      crit = struckNow.hit && struckNow.crit;
      const whole = rollDamage(extra.parts, crit, damageDie);
      swapped = struckNow.hit ? whole : whole.map((d) => ({ ...d, total: Math.floor(d.total / 2) }));
      ownWhy.push(...extra.why, `${entry.name}: ${damageNumbers(swapped)}${struckNow.hit ? ` in place of the ${blowTook} the blow did` : ", half of it on a miss"}.`);
    } else if (effect?.save && its?.onHit?.atMost !== undefined && extra && before.hp - damageTaken((struckFirst = rollDamage(extra.parts, (crit = struckNow!.crit), damageDie)), vitals).taken > its.onHit.atMost) {
      result.damage = struckFirst;
      ownWhy.push(...extra.why);
      saying(result, `${target.name} has more than ${its.onHit.atMost} Hit Points left, and makes no saving throw.`);
    } else if (effect?.save) {
      // Whatever strikes everybody alike, or the ray that strikes this one of them.
      const struckBy = entry.name === PRISM && r.plain !== true ? raysFor(() => dieOf(caster.id, 8)) : undefined;
      const whole = struckBy ? struckBy.rays.flatMap(rayDamage) : rolled;
      const half = struckBy ? whole.map((d) => ({ ...d, total: Math.floor(d.total / 2) })) : halved;
      if (struckBy) {
        ownWhy.push(raysWhy(target.name, struckBy.rolled, struckBy.rays));
        saying(result, raysSay(target.name, struckBy.rays));
      }
      const theirs = conditionsFor(names(target.id), before);
      // What the spell's own words make of this saving throw for a creature of their kind, by their sheet (docs/rulebook.md R129).
      const ofTheirKind = kindSave(entry.name, kindOf(sheetIn(world, storyId, target.id)));
      const plan = planCheck(targetSheet, theirs, {
        kind: "save",
        againstSpell: true,
        // The conditions the spell's own text says a failure gives: a Halfling is Brave against Fear.
        against: againstOf(entry),
        raging: isOn(world, storyId, target.id, "rage"),
        ability: effect.save,
        skill: "",
        lean: worseFor(
          foughtFor(
            foughtFor(
              foughtFor(
                harderFor(rollLean(world, storyId, target.id, { kind: "save", ability: effect.save, against: againstOf(entry), spell: true, by: caster.id, kinds: dice.damage.map((p) => p.kind) }), harder === target.id ? entry.name : ""),
                kept?.fought && foes.has(target.id) ? foughtWhy(entry.name, caster.name) : "",
              ),
              // spells/spell-descriptions/protection-from-evil-and-good: "the target has Advantage on any new saving
              // throw against the relevant effect", for somebody this spell of this caster already left Charmed or
              // Frightened.
              lastingGuardSave(lastingNow(world, storyId), target.id, entry.name, (id) => kindOf(sheetIn(world, storyId, id)), caster.id)[0] ?? "",
            ),
            // spells/spell-descriptions/ensnaring-strike: "A Large or larger creature has Advantage on this save."
            entry.name === "Ensnaring Strike" && sizesOver(sizedSheet(world, storyId, target.id), { size: "large" }) >= 0 ? LARGE_WHY : "",
          ),
          ofTheirKind?.how === "worse" ? ofTheirKind.why : "",
        ),
        advantage: r.advantage === true,
        disadvantage: r.disadvantage === true,
        needsSight: false,
        needsHearing: false,
        fearOutOfSight: false,
      });
      // spells/spell-descriptions/sleep: "Creatures that don't sleep, such as elves ... automatically succeed on saves against this spell."
      const awake = entry.name === "Sleep" && sleepless(targetSheet);
      let lets = false;
      if (awake) plan.because.push("They do not sleep: no magic can make them.");
      // Careful Spell: "A chosen creature automatically succeeds on its saving throw against the spell, and it takes
      // no damage if it would normally take half damage on a successful save."
      const spared = safe.has(target.id);
      if (spared) plan.because.push(`Careful Spell: they succeed without a roll${whole.length > 0 && !heats ? ", and take no damage" : ""}.`);
      // spells/spell-descriptions/blight: "A Plant creature automatically fails the save."
      // spells/spell-descriptions/flesh-to-stone: "Constructs automatically succeed on the save."
      const fought = its?.safe?.foes === true && foes.has(target.id);
      // monsters-a-z/stone-golem: "The golem can't shape-shift."
      const fixed = SHAPING.has(entry.name) ? traitOf(targetSheet, "fixed") : undefined;
      if (fixed) plan.because.push(fixedWhy(fixed.name));
      const proven = ofTheirKind?.how === "succeeds" || fought || fixed !== undefined;
      if (fought) plan.because.push(`${entry.name}: they succeed without a roll, since ${caster.name}'s side is fighting them.`);
      else if (ofTheirKind?.how === "succeeds") plan.because.push(ofTheirKind.why);
      if (ofTheirKind?.how === "fails" && !spared && !plan.fails && !plan.succeeds) {
        plan.fails = ofTheirKind.why;
        plan.because.push(ofTheirKind.why);
      }
      // spells/spell-descriptions/levitate: "An unwilling creature that succeeds on a Constitution saving throw is unaffected."
      if (entry.name === LEVITATE && how !== "again" && !plan.fails && sideWith(world, storyId, caster.id, target.id)) {
        plan.fails = `${target.name} is willing, and makes no saving throw.`;
        delete plan.succeeds;
        plan.because.push(plan.fails);
        lets = true;
      }
      // Enlarge/Reduce: "If the target is an unwilling creature, it can make a Constitution saving throw." And
      // whoever wants to be calmed lets it happen.
      if (kept && how !== "again" && !plan.fails && takesWilling(entry.name, choice) && (target.id === caster.id || sideWith(world, storyId, caster.id, target.id))) {
        plan.fails = `${target.name} is willing, and makes no saving throw.`;
        delete plan.succeeds;
        plan.because.push(plan.fails);
        lets = true;
      }
      // playing-the-game/combat/cover: "+2 bonus to AC and Dexterity saving throws", or +5. On a map, for what goes
      // out from its caster, and for an area from the point it goes out from.
      const fromCaster = areaFeet(spellText(entry)) === 0 || /^self/i.test(entry.range);
      const lies = laid ? standOf(laid.board, target.id) : undefined;
      const burstAt = its?.onHit?.burst ? struckNow?.targetId : undefined;
      const covered = burstAt !== undefined ? (effect.save === "dex" && burstAt !== target.id ? mapAim(world, storyId, burstAt, target, { span: "" }, "ranged")?.cover : undefined) : effect.save === "dex" && laid && lies && !/no benefit from Half Cover/i.test(spellText(entry)) ? pointCover(laid, lies) : effect.save === "dex" && fromCaster && !/no benefit from Half Cover/i.test(spellText(entry)) ? mapAim(world, storyId, spot.id, target, { span: "" }, "ranged")?.cover : undefined;
      if (!plan.fails && covered && COVER_AC[covered] > 0) {
        plan.extra += COVER_AC[covered];
        plan.because.push(`${covered === "half" ? "Half" : "Three-Quarters"} Cover: ${COVER_AC[covered]} more on the saving throw.`);
      }
      if (!plan.fails && !plan.succeeds && !awake && !spared && !proven) {
        const d4 = d4sNow(world, storyId, target.id, (sides) => dieOf(target.id, sides));
        plan.extra += d4.plus;
        plan.because.push(...d4.because);
      }
      const thrown = awake || spared || proven ? { dice: [], used: 0, total: 0, success: true, notes: [] } : (evenOut(world, storyId, target.id, plan), checkFor(world, storyId, target.id, plan, dc, { kind: "save", spares: lets ? "none" : whole.length === 0 ? "much" : damageTaken(whole, vitals).taken - (effect.half ? damageTaken(half, vitals).taken : 0), ability: effect.save }));
      const because = [...plan.because, ...thrown.notes];
      // Evasion: "subjected to an effect that allows you to make a Dexterity saving throw to take only half damage,
      // you instead take no damage if you succeed on the saving throw and only half damage if you fail", and not while Incapacitated.
      const evades = effect.save === "dex" && effect.half && whole.length > 0 && hasFeature(targetSheet.features, "evasion") && !incapacitated(theirs);
      if (evades) because.push(thrown.success ? "Evasion: no damage on a success." : "Evasion: half the damage on a failure.");
      // Potent Cantrip gives half where a success would give none. Evasion still turns that half into nothing.
      // An aura of the world's own turns the half of a success into nothing.
      const shed = effect.half && thrown.success && whole.length > 0 && inAura(world, storyId, lastingNow(world, storyId)).find((g) => g.what === "proofed" && g.personId === target.id);
      if (shed) because.push(`${shed.source}: no damage on a success.`);
      const stillHalf = potent && !effect.half && thrown.success && whole.length > 0 && !evades;
      if (stillHalf) because.push("Potent Cantrip: half the damage on a success.");
      result.save = {
        ability: effect.save,
        mode: plan.mode,
        dice: thrown.dice,
        bonus: plan.modifier + plan.proficiency + plan.extra,
        penalty: plan.penalty,
        dc,
        success: thrown.success,
        because,
      };
      result.damage = heats ? rolled : spared ? [] : evades ? (thrown.success ? [] : half) : shed ? [] : thrown.success ? (effect.half || stillHalf ? half : []) : whole;
      if (extra && extra.parts.length > 0 && struckNow) {
        // The blow's own part of it, whatever the saving throw came to.
        crit = struckNow.crit;
        if (struckFirst.length === 0) struckFirst = rollDamage(extra.parts, crit, damageDie);
        result.damage = [...struckFirst, ...result.damage];
        ownWhy.push(...extra.why);
      }
      if (struckBy && !thrown.success) rayLeaves.set(target.id, struckBy.rays.flatMap((x) => x.leaves ?? []));
    } else if (struckNow && extra && extra.parts.length > 0) {
      // "The target takes an extra 2d8 Radiant damage from the attack": it is the attack's damage, so the hit's
      // Critical Hit rolls these dice twice as well (playing-the-game/damage-and-healing/critical-hits).
      crit = struckNow.crit;
      result.damage = rollDamage(extra.parts, crit, damageDie);
      ownWhy.push(...extra.why);
    }

    // Bestow Curse again, for a spell that hurts them with no attack roll.
    const withers = !effect?.attack && !struckNow && how !== "ritual" && result.damage.some((d) => d.total > 0) ? witherOf(lastingNow(world, storyId), caster.id, target.id) : undefined;
    if (withers) {
      result.damage = [...result.damage, ...rollDamage([WITHERS], false, die)];
      ownWhy.push(witherWhy(withers.source));
    }

    if (shoves && result.save?.success === false) {
      driven.set(target.id, shoves);
      saying(result, `${target.name} is driven ${shoves} feet back.`);
    }
    if (its?.pulls && how !== "ritual" && (result.attack ? result.attack.hit : result.save?.success === false) && (!its.pullsLarge || largeOrSmaller(sizedSheet(world, storyId, target.id)))) {
      drawn.set(target.id, its.pulls);
      saying(result, `${target.name} is pulled ${its.pulls} feet closer to ${caster.name}.`);
    }
    hpWas.set(target.id, before.hp);
    const deed = power?.({ hp: before.hp, max, pool, ...(result.save ? { saved: result.save.success } : {}), ...(kindOf(targetSheet) ? { kind: kindOf(targetSheet)! } : {}) });
    if (deed) does.set(target.id, deed);
    // Damage that asks for no roll of theirs: Power Word Kill's on whoever it does not kill, and the phantasm's.
    if (strikes || deed?.hurts) result.damage = empowerNow(feebleNow(rollDamage(damageNow(), false, damageDie)));

    // Once a turn, one target of a spell that deals the right damage takes more of it.
    const more = spellPlus && owns.done.every((d) => d.id !== SPELL_PLUS) ? result.damage.findIndex((d) => d.total > 0 && spellPlus.kinds.some((k) => k === d.kind)) : -1;
    if (spellPlus && more >= 0) {
      // Half of the damage is half of all of it.
      const half = (result.save?.success === true && !heats) || (result.attack && !result.attack.hit) || (result.damage === halved);
      const whole = half ? rolled[more] : undefined;
      result.damage = result.damage.map((d, i) => (i !== more ? d : { ...d, plus: d.plus + spellPlus.plus, total: half ? (whole ? Math.floor((whole.total + spellPlus.plus) / 2) : d.total + Math.floor(spellPlus.plus / 2)) : d.total + spellPlus.plus }));
      const says = `${spellPlus.feature}: ${spellPlus.plus} more damage to ${target.name}, once this turn.`;
      owns.done.push({ id: SPELL_PLUS, name: spellPlus.feature, says });
      ownWhy.push(says);
    }

    let event: BookEvent | undefined;
    // The Hit Point maximum this casting leaves them with, where it raises it (Aid).
    let eventMax = max;
    if (deed?.dies && lastingNow(world, storyId).some((g) => g.what === "deathward" && g.personId === target.id)) {
      // spells/spell-descriptions/death-ward: "that effect is negated against the target, and the spell ends."
      warded_.push(target.id);
      saying(result, wardSays(target.name));
    } else if (deed?.dies) {
      // "it dies": no damage is dealt, and nothing that answers a blow answers this. Whoever the world spares is spared.
      event = { type: "dead", personId: target.id, who: target.name, ...(fateOf(world, storyId, target.id) === "spared" ? { fate: "spared" as const } : {}) };
    } else if (deed?.heals !== undefined) {
      const plus = entry.name === MASS_HEAL ? disciple : 0;
      pool -= deed.heals;
      if (deed.heals > 0 || before.state !== "up") {
        event = mending(world, storyId, target, Math.max(1, deed.heals) + plus, max);
        if (plus > 0) result.more = `Disciple of Life: ${plus} more Hit Points.`;
      }
    } else if (effect?.heal && rolled[0]) {
      const best = hopeMore(lastingNow(world, storyId), target.id, rolled[0].dice, rolled[0].sides);
      event = mending(world, storyId, target, Math.max(1, rolled[0].total) + disciple + best, max);
      const adds = [...(disciple > 0 ? [`Disciple of Life: ${disciple} more Hit Points.`] : []), ...(best > 0 ? [hopeWhy(target.name)] : [])];
      if (adds.length > 0) result.more = adds.join(" ");
    } else if (swapped) {
      const took = damageTaken(swapped, vitals);
      const more = took.taken - blowTook;
      const kind = swapped[0]!.kind;
      if (more > 0) event = { type: "damage", personId: target.id, who: target.name, amount: more, kind, taken: more, crit, knockOut: false, max, fate: fateOf(world, storyId, target.id), because: took.because, ...endureOf(world, storyId, target.id) };
      else if (more < 0) event = { type: "heal", personId: target.id, who: target.name, amount: -more, max };
    } else if (its?.temp?.shared) {
      const all = its.temp.amount + (its.temp.more ?? 0) * Math.max(0, slot - entry.level);
      const amount = Math.floor(all / each.length) + (results.length < all % each.length ? 1 : 0);
      if (isSwarm(world, storyId, target.id)) saying(result, swarmKeeps(target.name));
      else if (amount > before.temp && before.state !== "dead") event = { type: "temp", personId: target.id, who: target.name, amount };
      else saying(result, `${target.name} keeps the ${before.temp} Temporary Hit Points they have.`);
    } else if (its?.dice && how !== "again") {
      event = undefined;
    } else if (result.damage.length > 0) {
      if (wants && !gift && result.attack?.hit) {
        const plain = damageTaken(result.damage, vitals).taken;
        const after = applyEvent(before, { type: "damage", personId: target.id, who: target.name, amount: plain, kind: "", taken: plain, crit, knockOut: false, max, fate: fateOf(world, storyId, target.id), because: [], ...endureOf(world, storyId, target.id) });
        const idle = plain > 0 ? giftIdle(world, wants, target, { up: after.state === "up", prone: stance.prone.has(target.id) || names(target.id).some((n) => bookCondition(n)?.key === "prone") }) : "";
        if (idle) result.attack.because.push(idle);
        else if (plain > 0) {
          gift = giftDone(wants, caster, target);
          result.damage = [...result.damage, ...giftDamage(wants, crit, die)];
        }
      }
      const through = damageTaken(result.damage, vitals);
      // A Resistance held on them takes 1d4 off, once a turn (heldon.ts).
      const ease = easeNow(world, storyId, target, result.damage, through.taken);
      const { dealt } = through;
      const taken = ease.taken;
      const kinds = new Set(result.damage.map((d) => d.kind));
      const pierces = pierced(classStateOf(sheet), theirs_, [...kinds], true).why;
      const because = [...(pierces ? [pierces] : []), ...through.because, ...ease.because];
      event = {
        type: "damage",
        personId: target.id,
        who: target.name,
        amount: dealt,
        kind: kinds.size === 1 ? result.damage[0]!.kind : "",
        taken,
        crit,
        knockOut: false,
        max,
        fate: fateOf(world, storyId, target.id),
        because,
        ...endureOf(world, storyId, target.id),
        ...(ease.eased > 0 ? { eased: ease.eased } : {}),
      };
    } else if (entry.name === "Heroism" && rule && how !== "again" && !fighting) {
      // spells/spell-descriptions/heroism: Temporary Hit Points "at the start of each of its turns". Outside a fight
      // nobody waits for a turn: they have them with the casting. In a fight the turn's own line gives them (heldon.ts).
      const amount = Math.max(0, modifier);
      if (isSwarm(world, storyId, target.id)) saying(result, swarmKeeps(target.name));
      else if (amount > before.temp && before.state !== "dead") event = { type: "temp", personId: target.id, who: target.name, amount };
    } else if (isSpare(entry.name) && r.plain !== true && how !== "again" && before.state === "dying") {
      // spells/spell-descriptions/spare-the-dying: "The creature becomes Stable."
      event = { type: "aid", personId: target.id, who: target.name, by: entry.name };
    } else if (isRevivify(entry.name) && r.plain !== true && how !== "again" && before.state === "dead") {
      // spells/spell-descriptions/revivify: "That creature revives with 1 Hit Point."
      event = { type: "revive", personId: target.id, who: target.name, hp: 1, max };
    } else if (aiding) {
      // spells/spell-descriptions/aid: "Each target's Hit Point maximum and current Hit Points increase by 5 for the
      // duration." What the same spell gave them already is not added again: only what this casting gives beyond it.
      const gain = aidGain(target.id);
      if (gain > 0) {
        eventMax = max + gain;
        event = { type: "heal", personId: target.id, who: target.name, amount: gain, max: eventMax, raised: gain };
      }
      const says = aidSays(target.name, gain);
      if (says) result.more = says;
      if (gain === 0) saying(result, `${target.name} has as much from it already, and is no hardier for this.`);
    }
    const shaped = shapes.get(target.id);
    if (shaped && !event && before.state !== "dead" && (kept?.on !== "fail" || result.save?.success === false)) {
      // "The target gains a number of Temporary Hit Points equal to the Hit Points of the Beast form." They are not added
      // to what somebody has already, and whoever has more keeps those.
      saying(result, becomesSays(target.name, shaped.name));
      if (shapeTemp(shaped) > before.temp) event = { type: "temp", personId: target.id, who: target.name, amount: shapeTemp(shaped) };
    }
    if (event) {
      event = bodily(world, storyId, target, before, onceEndured(endured, before, event), swapped ?? result.damage);
      const stood: Stood = { before, after: applyEvent(before, event), max: eventMax };
      result.book = event;
      result.stood = stood;
      // Their own Concentration, if this hurt them while they held a spell.
      const held = holdCheck(world, storyId, target, event.type === "damage" ? event.taken : 0, stood.after, spellsNow, [], caster.id);
      if (held) result.held = held;
      // Someone named twice is not; but the next target must see what this one's blow did to the story so far.
      events.push(event);
    }
    // Nobody who is down is pushed, and nobody is pushed twice by one casting.
    if (repels && result.attack?.hit && !driven.has(target.id) && (result.stood?.after ?? before).state === "up" && largeOrSmaller(targetSheet)) {
      driven.set(target.id, 10);
      result.more = `${REPELLING}: ${target.name} is driven 10 feet back.`;
    }
    results.push(result);
  }

  // What the casting did to the caster themselves, kept beside it in the same line.
  let ownEvent: BookEvent | undefined;
  let ownStood: Stood | undefined;
  let ownHeld: Held | undefined;
  let use: UseRoll | undefined;
  // Their Hit Point maximum as it is now: what a spell added to it counts (Aid).
  const ownMax = vitalsNow(world, storyId, caster.id).hpMax;
  const ownBefore = standingNow(world, storyId, caster.id, events);
  // classes/cleric/cleric-subclass-life-domain/level-6-blessed-healer: "Immediately after you cast a spell with a spell
  // slot that restores Hit Points to a creature other than you, you regain Hit Points equal to 2 plus the spell slot's level."
  const blessed = subAs("cleric", 6) && (how === "slot" || how === "pact") && results.some((x) => x.targetId !== caster.id && x.book?.type === "heal" && !x.book.raised && !x.book.barred);
  if (blessed && ownBefore.state === "up" && ownBefore.hp < ownMax) {
    ownEvent = mending(world, storyId, caster, 2 + slot, ownMax);
    ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
    ownWhy.push(`Blessed Healer: ${2 + slot} Hit Points for ${caster.name}, 2 plus the slot's level.`);
  }
  // spells/spell-descriptions/vampiric-touch: "you regain Hit Points equal to half the amount of Necrotic damage dealt."
  const sipped = entry.name === SIPS ? results.reduce((sum, x) => sum + (x.attack?.hit && x.book?.type === "damage" ? Math.floor(Math.min(x.book.taken, x.damage.reduce((n, d) => n + (d.kind === "Necrotic" ? d.total : 0), 0)) / 2) : 0), 0) : 0;
  if (sipped > 0 && ownBefore.state === "up") {
    if (ownBefore.hp < ownMax) {
      ownEvent = mending(world, storyId, caster, sipped, ownMax);
      ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
    }
    ownWhy.push(`${SIPS}: ${sipped} Hit Points for ${caster.name}, half the Necrotic damage it dealt.${ownBefore.hp < ownMax ? "" : " They are not hurt, so it does nothing for them."}`);
  }
  // Shapechange is its caster's own, and so is an Animal Shapes cast on nobody.
  const selfShape = targets.length === 0 ? shapes.get(caster.id) : undefined;
  if (selfShape) {
    ownWhy.push(becomesSays(caster.name, selfShape.name));
    if (!shaper?.plain && shapeTemp(selfShape) > ownBefore.temp) {
      ownEvent = { type: "temp", personId: caster.id, who: caster.name, amount: shapeTemp(selfShape) };
      ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
    }
  }
  // Aid cast on nobody is its caster's own: the same Hit Points, kept beside the casting in its line.
  if (aiding && targets.length === 0) {
    const gain = aidGain(caster.id);
    if (gain > 0) {
      ownEvent = { type: "heal", personId: caster.id, who: caster.name, amount: gain, max: ownMax + gain, raised: gain };
      ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax + gain };
    }
    const says = aidSays(caster.name, gain);
    if (says) ownWhy.push(says);
  }
  // spells/spell-descriptions/false-life: "You gain 2d4 + 4 Temporary Hit Points." "You gain 5 additional Temporary
  // Hit Points for each spell slot level above 1."
  if (entry.name === "False Life" && how !== "again" && r.plain !== true) {
    // classes/warlock/eldritch-invocation-options/fiendish-vigor: "When you cast the spell with this feature, you
    // don't roll the die for the Temporary Hit Points; you automatically get the highest number on the die."
    const vigor = how === "will" && levelAs("warlock") > 0 && chose("invocations", "fiendish-vigor");
    const thrown = [vigor ? 4 : die(4), vigor ? 4 : die(4)];
    const flat = 4 + 5 * Math.max(0, slot - entry.level);
    const amount = thrown[0]! + thrown[1]! + flat;
    const says = vigor ? `Fiendish Vigor: no roll, each d4 counts as a 4. ${amount} Temporary Hit Points.` : `False Life: 2d4 + ${flat} Temporary Hit Points, a ${thrown[0]} and a ${thrown[1]}: ${amount}.`;
    // "Temporary Hit Points can't be added together": the higher number stays.
    if (amount > ownBefore.temp) {
      ownEvent = { type: "temp", personId: caster.id, who: caster.name, amount };
      ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
      ownWhy.push(says);
    } else ownWhy.push(`${says} They keep the ${ownBefore.temp} they have: Temporary Hit Points are never added together.`);
  }
  if (its?.temp && !its.temp.shared && how !== "again") {
    const amount = its.temp.amount + (its.temp.more ?? 0) * Math.max(0, slot - entry.level);
    if (amount > ownBefore.temp) {
      ownEvent = { type: "temp", personId: caster.id, who: caster.name, amount };
      ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
    } else ownWhy.push(`They keep the ${ownBefore.temp} Temporary Hit Points they have: they are never added together.`);
  }
  if (its?.dice && how !== "again") {
    // Hit Point Dice of their own, spent and rolled.
    const most = its.dice.count + (its.dice.more ?? 0) * Math.max(0, slot - entry.level);
    const has = vitalsOf(sheet).hitDice;
    const pool = has && hitDiceLeftIn(world, storyId, caster.id, has);
    const left = pool?.left ?? 0;
    if (!pool || left === 0) throw new UserError(`${caster.name} has no Hit Point Dice left, and ${entry.name} spends them.`, 409);
    const sizes = diceOrder(pool.kinds, Math.min(most, left));
    const thrown = sizes.map((size) => healDie(size));
    const amount = Math.max(1, thrown.reduce((a, b) => a + b, 0) + modifier);
    ownEvent = mending(world, storyId, caster, amount, ownMax);
    ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
    use = { personId: caster.id, who: caster.name, action: "own-spell", name: entry.name, spent: [], notes: [], hitDice: thrown.length };
    ownWhy.push(`${entry.name}: ${diceWords(pooledDice(sizes.map((size) => ({ count: 1, die: size })))!)} (${thrown.join(", ")}) ${modifier < 0 ? "-" : "+"} ${Math.abs(modifier)}, ${amount} Hit Points. ${left - thrown.length} of their Hit Point Dice left.`);
  }
  if (overchannel) {
    // "The first time you do so, you suffer no adverse effect. If you use this feature again before you finish a Long
    // Rest, you take 2d12 Necrotic damage for each level of the spell slot immediately after you cast it. This damage
    // ignores Resistance and Immunity. Each time you use this feature again before finishing a Long Rest, the Necrotic
    // damage per spell level increases by 1d12."
    const before = usesNow(world, storyId, caster.id)?.state.spent.overchannel ?? 0;
    use = { personId: caster.id, who: caster.name, action: "overchannel", name: "Overchannel", spent: [{ id: "overchannel", by: 1 }], notes: [] };
    if (before >= 1) {
      const burn = Array.from({ length: (before + 1) * slot }, () => die(12));
      const amount = burn.reduce((sum, d) => sum + d, 0);
      ownEvent = { type: "damage", personId: caster.id, who: caster.name, amount, kind: "Necrotic", taken: amount, crit: false, knockOut: false, max: ownMax, fate: fateOf(world, storyId, caster.id), because: ["Overchannel: this damage ignores Resistance and Immunity."], ...endureOf(world, storyId, caster.id) };
      ownEvent = onceEndured(endured, ownBefore, ownEvent);
      ownStood = { before: ownBefore, after: applyEvent(ownBefore, ownEvent), max: ownMax };
      ownHeld = holdCheck(world, storyId, caster, amount, ownStood.after, spellsNow);
      ownWhy.push(`Overchannel, used ${before + 1} times since a Long Rest: ${before + 1}d12 Necrotic damage for each level of the slot, ${burn.length}d12 (${burn.join(", ")}) = ${amount}.`);
    } else {
      ownWhy.push("Overchannel costs them nothing the first time. Again before a Long Rest, it costs 2d12 Necrotic damage for each level of the slot.");
    }
  }

  // What the casting leaves on people, and what a saving throw made again takes off them. Kept only while a fight is
  // on, since its turns and rounds are what end it; but what lasts by the minute is kept outside one as well, with the
  // story's time beside it.
  const gives: Given[] = [];
  const lifts: Lift[] = [];
  const unheld: string[] = [];
  if (kept) {
    const save = effect?.save ? { ability: effect.save, dc } : undefined;
    // Held with Concentration, it lasts no longer than the spell is held.
    const spell = { held: how === "again" ? entry.concentration && state.holding === entry.name : concentration, dc, above: entry.level > 0 ? Math.max(0, slot - entry.level) : 0 };
    // Extended Spell doubles a minute: more rounds than the app counts, so what it leaves lasts the fight.
    const chosen = its ? ownLeavesAt(its, slot, choice) : kept.choice && choice ? kept.choice.leaves(choice) : kept.leaves;
    const leavesWith = (list: readonly Leaves[]): readonly Leaves[] => lasting(bent("extended-spell") ? longer(list) : list, how === "again" ? undefined : lasts);
    const leaves = leavesWith(chosen);
    const hold = (p: { id: number; name: string }): void => {
      const shape = shapes.get(p.id);
      const takes = kept.byHp ? kept.byHp(hpWas.get(p.id) ?? 0) : shaper && shape ? leavesWith(shapeLeaves(shaper)(shape.name)) : leaves;
      // A heightened spell's target makes its saving throws again with Disadvantage as well.
      const theirs = save && harder === p.id ? { ...save, worse: true as const } : save;
      // What they cannot have does not take hold of them (docs/rulebook.md R94), in a fight or out of one.
      const off = heldOff(world, storyId, p, takes, caster.id);
      unheld.push(...off.said);
      gives.push(...givenFrom(off.leaves, { personId: p.id, who: p.name, speed: vitalsNow(world, storyId, p.id).speed, dex: abilityModifier(sheetIn(world, storyId, p.id).scores.dex) }, caster.id, entry.name, theirs, spell));
    };
    const gone = (res: CastResult): boolean => res.stood?.after.state === "dead";
    if (steering && kept.stands) {
      // The area moves: whoever it was on and is not named stands in it no more, and whoever it moved onto does now.
      for (const g of stoodIn) if (!staying.includes(g)) lifts.push({ personId: g.personId, what: "within", by: caster.id, source: entry.name });
      for (const t of [...targets, ...beside.flatMap((x) => world.getPerson(x) ?? [])]) {
        if (results.some((res) => res.targetId === t.id && gone(res)) || staying.some((g) => g.personId === t.id)) continue;
        const stands = givenFrom(kept.stands, { personId: t.id, who: t.name, speed: vitalsNow(world, storyId, t.id).speed }, caster.id, entry.name, undefined, spell);
        // Moved, it is the same spell still: its minute goes on from where it stood, where somebody stood in it,
        // or on a map from the area itself.
        gives.push(...stands.map((g) => (g.until === "minute" && (laid || stoodIn.length > 0) ? { ...g, joins: laid ? caster.id : stoodIn[0]!.personId } : g)));
      }
    } else if (how === "again") {
      // Rolled again, a saving throw that succeeds ends the spell on them; one that fails takes hold of whoever it had not.
      const had = lastingNow(world, storyId);
      for (const res of results) {
        if (!res.save || gone(res)) continue;
        if (res.save.success) lifts.push({ personId: res.targetId, by: caster.id, source: entry.name });
        else if (kept.on === "fail" && !had.some((g) => g.personId === res.targetId && g.by === caster.id && g.source === entry.name)) hold({ id: res.targetId, name: res.target });
      }
    } else if (kept.on === "self") hold(caster);
    // An area is cast around whoever is named, and around nobody when nobody is: its caster stands outside it.
    // Whoever the casting's own damage killed is left nothing.
    else if (kept.on === "target") {
      for (const t of carried && !targets.some((x) => x.id === caster.id) ? [caster, ...targets] : kept.area || targets.length > 0 ? targets : [caster]) if (!results.some((res) => res.targetId === t.id && gone(res))) hold(t);
    } else for (const res of results) if (!gone(res) && (kept.on === "fail" ? res.save && !res.save.success : res.attack?.hit)) hold({ id: res.targetId, name: res.target });
    // An area around its caster (Spirit Guardians): what it asks stays with them, for whoever comes into it later.
    const around = stays ? leaves.find((l) => l.what === "within" && l.around) : undefined;
    if (around) gives.push(...givenFrom([{ ...around, what: "emanates", out: (around.out ?? 0) + AROUND_STEP }], { personId: caster.id, who: caster.name, speed: 0 }, caster.id, entry.name, undefined, spell));
    for (const t of besideIt) {
      const g = givenFrom(leaves.filter((l) => l.foes), { personId: t, who: world.getPerson(t)?.name ?? "", speed: 0 }, caster.id, entry.name, undefined, spell);
      gives.push(...g.map(({ out: _out, ...x }) => ({ ...x, safe: true as const })));
    }
    // Whoever stood within an earlier one of theirs and not within this one stands there no more: the app keeps one.
    if (wards) for (const g of lastingNow(world, storyId)) if (g.what === "within" && g.by === caster.id && g.source === entry.name && !gives.some((x) => x.personId === g.personId)) lifts.push({ personId: g.personId, what: "within", by: caster.id, source: entry.name });
    // On a map an area that stays lies where it was put, whoever is in it now.
    const lies = around ? undefined : (stays ? leaves : (kept.stands ?? [])).find((l) => l.what === "within");
    if (laid && lies) gives.push(...givenFrom([{ ...lies, what: "lays" }], { personId: caster.id, who: caster.name, speed: 0 }, caster.id, entry.name, undefined, spell).map((g) => ({ ...g, at: laid.at, ...(carried ? { carrier: caster.id } : {}), ...(steering ? { passed: true as const } : {}) })));
    // Where everyone it was cast around stands from now on, whatever their saving throw came to (rulebook-area.ts).
    if (how !== "again" && kept.stands) {
      for (const t of laid ? laid.there.flatMap((x) => world.getPerson(x) ?? []) : targets) {
        if (results.some((res) => res.targetId === t.id && gone(res))) continue;
        gives.push(...givenFrom(kept.stands, { personId: t.id, who: t.name, speed: vitalsNow(world, storyId, t.id).speed }, caster.id, entry.name, undefined, spell));
      }
    }
    // What a saving throw that succeeds leaves all the same, at the casting: it is not the spell's hold on them, and
    // does not end with the caster's Concentration.
    if (how !== "again" && kept.saved) {
      for (const res of results) {
        if (gone(res) || !res.save?.success) continue;
        const off = heldOff(world, storyId, { id: res.targetId, name: res.target }, kept.saved, caster.id);
        unheld.push(...off.said);
        gives.push(...givenFrom(off.leaves, { personId: res.targetId, who: res.target, speed: vitalsNow(world, storyId, res.targetId).speed }, caster.id, entry.name, undefined, { held: false }));
      }
    }
    // Outside a fight there are no turns to end it with: the spell's own words are the narrator's to tell, as before.
    if (turnDone(linesNow(world, storyId), caster.id) === null) {
      const lasts = gives.filter((g) => g.minutes !== undefined);
      gives.length = 0;
      gives.push(...lasts);
      lifts.length = 0;
    }
    const since = world.currentScene(storyId)?.storyTime ?? "";
    if (since) for (const [i, g] of gives.entries()) if (g.minutes !== undefined) gives[i] = { ...g, since };
    // Goodberry cast again at the same hour of the story: those ten join the ones of that hour still held, since they
    // end together. Cast at another hour they are kept apart, each with its own 24 hours (src/shared/rulebook-berries.ts).
    for (const [i, g] of gives.entries()) {
      if (g.what !== "berries") continue;
      const same = lastingNow(world, storyId).find((x) => x.what === "berries" && x.personId === g.personId && x.by === g.by && x.source === g.source && x.since === g.since);
      if (same) gives[i] = { ...g, amount: (g.amount ?? 0) + (same.amount ?? 0) };
    }
    // Foresight: "The spell ends early if you cast it again."
    if (entry.name === "Foresight") for (const [i, g] of gives.entries()) gives[i] = { ...g, alone: true };
    // A ward is met with a saving throw against its caster's spell save DC (src/server/rulebook/ward.ts).
    for (const [i, g] of gives.entries()) if (g.what === "warded" || g.what === "hallowed" || g.what === "shunned") gives[i] = { ...g, amount: dc };
    // Maze: "it makes a DC 20 Intelligence (Investigation) check", whatever its caster's spell save DC is.
    if (ownWeapon) for (const [i, g] of gives.entries()) if (g.what === "honed" || g.what === "charged") gives[i] = { ...g, word: ownWeapon, alone: true };
    if (entry.name === MAZE) for (const [i, g] of gives.entries()) if (g.breaks !== undefined) gives[i] = { ...g, breaks: 20 };
    // Magic Weapon: the weapon it is on, and its bonus by the spell slot. "The spell ends early if you cast it
    // again": one at a time from one caster, in a fight or out of one.
    for (const [i, g] of gives.entries()) if (g.what === "honed") if (!its) gives[i] = { ...g, amount: magicWeaponBonus(slot), word: choice, alone: true };
  }
  // An area the app keeps nothing of but where it is, for the map to show.
  const plainly = laid && !kept ? spellArea(entry.name)?.stays : undefined;
  // "Flammable objects in the area that aren't being worn or carried start burning": oil on the ground is one (docs/rulebook.md
  // R271). Of Flaming Sphere it is what the sphere itself touches.
  if (laid && IGNITES.has(entry.name)) {
    const burns = alight(world, storyId, caster, oilUnder(world, storyId, laid.board, spellArea(entry.name)?.rolls ? new Set([keyOf(coreOf(laid.at))]) : squaresIn(laid.board.ground, laid.at)));
    gives.push(...burns.gives);
    lifts.push(...burns.lifts);
  }
  if (laid && plainly && !bead) gives.push(...givenFrom([{ what: "lays", until: /\b1 minute\b/i.test(entry.duration) ? "minute" : "fight", ...(plainly === "plain" ? { flat: true as const } : {}) }], { personId: caster.id, who: caster.name, speed: 0 }, caster.id, entry.name, undefined, { held: concentration, dc }).map((g) => ({ ...g, at: laid.at })));
  // The duplicates this casting's attack rolls destroyed: the ones that are left, or the spell's end with the last.
  for (const m of mirrors.values()) {
    if (!m || m.left >= m.was) continue;
    const after = imageKept(m.given, m.left);
    gives.push(...after.gives);
    lifts.push(...after.lifts);
  }
  // The two rays that deal no damage leave something, which lasts by its own rule: the spell is over (rulebook-prism.ts).
  if (fighting) {
    for (const res of results) {
      const rays = rayLeaves.get(res.targetId);
      if (!rays || rays.length === 0 || res.stood?.after.state === "dead") continue;
      const off = heldOff(world, storyId, { id: res.targetId, name: res.target }, rays, caster.id);
      unheld.push(...off.said);
      gives.push(...givenFrom(off.leaves, { personId: res.targetId, who: res.target, speed: 0 }, caster.id, entry.name, { ability: "con", dc }, { held: false, dc }));
    }
  }
  ownWhy.push(...unheld);
  // What a spell that ends a condition takes off whoever it was cast on: every line of the fight that left it on
  // them. What rides on a poisoning goes with it by itself (src/shared/rulebook-lasting.ts). The spell that gave it is
  // not ended: its caster holds it still, on nobody.
  // What ends on them by Dispel Magic or Remove Curse, or by the curse Greater Restoration lifts (dispel.ts).
  let lifted: (Endings & { cards?: { id: number; name: string }[]; was?: string }) | undefined;
  if (how !== "again" && r.plain !== true && entry.name === DISPEL) lifted = dispels(world, storyId, caster, targets[0]!, by.ability, slot);
  if (how !== "again" && r.plain !== true && entry.name === UNCURSE) lifted = uncurses(world, storyId, targets[0]!, true);
  // Mending on somebody: armor or a weapon of theirs that acid or rust has been at (src/shared/rulebook-eaten.ts).
  if (r.plain !== true && entry.name === MENDING && targets[0]) {
    if (targets.length > 1) throw new UserError(`${MENDING} is for one thing: say whose.`);
    const done = madeWhole(targets[0], now);
    lifted = { lifts: done?.lifts ?? [], stops: [], says: [done?.says ?? nothingToMend(targets[0].name)] };
    gives.push(...(done?.gives ?? []));
  }
  for (const personId of warded_) lifts.push({ personId, what: "deathward" });
  const restored = ending ? results.find((res) => res.targetId === targets[0]?.id) : undefined;
  if (ending && restored) {
    restored.ended = ending;
    const { what } = ending;
    if (what === "curse") lifted = uncurses(world, storyId, targets[0]!, false);
    else if (what === "scores" || what === "maximum") lifts.push(...lastingNow(world, storyId).filter((g) => g.personId === restored.targetId && g.what === TAKEN[what] && g.rest).map((g) => ({ personId: g.personId, what: g.what, by: g.by, source: g.source })));
    else if (what && what !== "exhaustion") {
      lifts.push({ personId: restored.targetId, what });
      for (const g of lastingNow(world, storyId)) if (g.personId === restored.targetId && g.what === what) for (const rider of ridersOf(g.source, what)) lifts.push({ personId: restored.targetId, what: rider, source: g.source });
    }
  }
  // Heat Metal: "must succeed on a Constitution saving throw or drop the object if it can. If it doesn't drop the
  // object, it has Disadvantage on attack rolls and ability checks until the start of your next turn." Whoever is down
  // holds nothing. What it is on is kept while the spell is held, and its minute goes on from the casting.
  const heated = heats ? results[0] : undefined;
  if (heated) {
    const state_ = heated.stood?.after.state ?? "up";
    const dropped = canDrop(choice) && (heated.save?.success === false || state_ !== "up");
    if (heated.save || state_ !== "up") heated.more = heatedSays(heated.target, choice, dropped);
    if (fighting) {
      const on = { personId: heated.targetId, who: heated.target, by: caster.id, source: entry.name, cast: true as const };
      const held = concentration || state.holding === entry.name ? { spell: entry.name } : {};
      gives.push({ ...on, what: "heated", until: "minute", word: choice, amount: dropped ? 0 : 1, alone: true, ...held, ...(how === "again" ? { passed: true as const } : {}) });
      if (heated.save && !dropped && state_ === "up") gives.push({ ...on, what: "scorched", until: "start" });
    }
  }
  // Fear: "must succeed on a Wisdom saving throw or drop whatever it is holding" (docs/rulebook.md R280). Whoever is proof
  // against the fright drops it all the same.
  if (fighting && entry.name === FEAR)
    for (const res of results) {
      if (res.save?.success !== false || res.stood?.after.state === "dead") continue;
      const drops = dropsNow(world, storyId, { id: res.targetId, name: res.target }, caster.id);
      gives.push(...drops.gives);
      lifts.push(...drops.lifts);
      if (drops.says) res.more = [res.more, drops.says].filter(Boolean).join(" ");
    }
  const nearIt = rolls && steering ? [...staying.map((g) => g.personId), ...beside].filter((t) => !targetIds.includes(t)).map((t) => world.getPerson(t)?.name ?? "") : [];
  const steered = rolls && steering ? rollsWords(targets.map((t) => t.name), nearIt, stoodIn.filter((g) => !staying.includes(g) && !targetIds.includes(g.personId)).map((g) => g.who)) : steering ? steersWords(entry.name, targets.map((t) => t.name), staying.map((g) => g.who), stoodIn.filter((g) => !staying.includes(g)).map((g) => g.who)) : "";
  if (stays) {
    const there = targets.map((t) => t.name);
    // An area that asks a saving throw of whoever stays says when; one that only hides them says that (Fog Cloud,
    // Darkness), and one that does both says both (Stinking Cloud).
    if (staysAsks && staysAsks.enters?.ability === "") ownWhy.push(standsHurt(there, entry.name));
    else if (staysAsks) ownWhy.push(standsWords(there, entry.name, ABILITY_NAME[staysAsks.enters?.ability as Ability] ?? "", staysAsks.enters?.when === "end" ? "end" : "start"));
    else if (carried) ownWhy.push(`${hidesWords(entry.name)} It goes along with ${caster.name}.`);
    else if (isObscured(entry.name)) ownWhy.push(hiddenWords(there, entry.name));
    else if (staysWalks?.walks) ownWhy.push(standsWalks(there, entry.name, staysWalks.walks));
    else ownWhy.push(standsPlain(there, entry.name));
    if (staysAsks && isObscured(entry.name) && there.length > 0) ownWhy.push(hidesWords(entry.name));
    // "Any other creature's Speed is halved in the Emanation".
    if (there.length > 0 && gives.some((g) => g.what === "speed" && g.by === caster.id && g.source === entry.name && (g.amount ?? 0) < 0)) ownWhy.push(slowsWords(there));
  }
  if (standsIn?.enters) {
    const there = [...staying.filter((g) => !results.some((res) => res.targetId === g.personId && res.stood?.after.state === "dead")).map((g) => g.who), ...gives.filter((g) => g.what === "within" && g.by === caster.id && g.source === entry.name).map((g) => g.who)];
    ownWhy.push(standsIn.enters.ability === "" ? standsHurt(there, entry.name) : standsWords(there, entry.name, ABILITY_NAME[standsIn.enters.ability as Ability] ?? "", standsIn.enters.when === "end" ? "end" : "start"));
  } else if (how !== "again" && !stays) {
    // Entangle: Difficult Terrain for whoever it was cast around, and no saving throw again.
    const there = gives.filter((g) => g.what === "within" && g.by === caster.id && g.source === entry.name).map((g) => g.who);
    if (there.length > 0) ownWhy.push(standsPlain(there, entry.name));
  }
  // What the casting ended, told with it (docs/rulebook.md R101): the caster's own hiding, since they cast a spell or
  // dealt damage, and a charm on whoever their damage reached.
  const harmed = results.filter((res) => res.book?.type === "damage" && res.book.taken > 0 && res.targetId !== caster.id);
  const ended = [...(how !== "again" || harmed.length > 0 ? showsSays(world, storyId, caster, gives) : []), ...harmed.flatMap((res) => breaksSays(world, storyId, caster.id, { id: res.targetId, name: res.target }))];
  ownWhy.push(...ended);

  // feats/feat-descriptions/epic-boon-feats/boon-of-spell-recall: "Whenever you cast a spell with a level 1–4 spell slot, roll 1d4.
  // If the number you roll is the same as the slot's level, the slot isn't expended."
  const recalls = how === "slot" && slot >= 1 && slot <= 4 ? ownRecalls(classStateOf(sheet)) : "";
  const recall = recalls ? dieOf(caster.id, 4) : 0;
  const recalled = recall > 0 && recall === slot;
  if (recalls) ownWhy.push(recalled ? `${recalls}: a ${recall} on the d4, and the level ${slot} spell slot is not spent.` : `${recalls}: a ${recall} on the d4, and the level ${slot} spell slot is spent.`);
  if (recalled && paid.spends) paid.spends = { ...paid.spends, costs: paid.spends.costs.filter((c) => c !== "slot") };

  // A ward that spells of one school make and mend, when a spell slot paid for this one.
  const purse = how === "slot" || how === "pact" ? purseNow(world, storyId, caster.id) : null;
  const warded = purse ? ownWarded(purse.cls, purse.purse, entry.school, slot) : undefined;
  if (warded) {
    const says = warded.on ? `${warded.name}: made, with ${warded.by}.` : `${warded.name}: ${warded.by} back.`;
    owns.spent.push({ id: warded.id, by: -warded.by });
    owns.done.push({ id: warded.id, name: warded.name, says });
    if (warded.on) owns.on = warded.on;
    ownWhy.push(says);
  }

  // The options that only change what is said of the spell, and the Sorcery Points all of them cost.
  if (bent("careful-spell")) did("careful-spell", META_WORDS.careful(targets.filter((t) => safe.has(t.id)).map((t) => t.name), effect?.half === true), { on: [...safe] });
  if (bent("heightened-spell") && harder !== undefined) did("heightened-spell", META_WORDS.heightened(targets.find((t) => t.id === harder)?.name ?? ""), { on: [harder] });
  if (bent("quickened-spell")) did("quickened-spell", META_WORDS.quickened);
  if (bent("twinned-spell")) did("twinned-spell", META_WORDS.twinned);
  if (bent("distant-spell")) did("distant-spell", META_WORDS.distant(reach, distantFar));
  if (bent("extended-spell")) did("extended-spell", META_WORDS.extended(durationWords(entry.duration), extendedDuration(entry.duration) ?? "", concentration));
  if (bent("subtle-spell")) did("subtle-spell", META_WORDS.subtle);
  if (bent("empowered-spell")) {
    if (empoweredSays) did("empowered-spell", empoweredSays);
    else ownWhy.push(META_WORDS.notEmpowered);
  }
  metaDone.sort((a, b) => meta.ids.indexOf(a.id) - meta.ids.indexOf(b.id));
  ownWhy.push(...metaDone.map((d) => d.says));
  const metaSpent = metaDone.reduce((sum, d) => sum + d.cost, 0);
  // The points go on the line as a use, which is where what is spent is counted from (src/server/rulebook/used.ts).
  if (metaSpent > 0) {
    use = use
      ? { ...use, spent: [...(use.spent ?? []), { id: "sorcery-points", by: metaSpent }] }
      : { personId: caster.id, who: caster.name, action: "metamagic", name: "Metamagic", spent: [{ id: "sorcery-points", by: metaSpent }], what: metaDone.map((d) => d.name).join(", "), notes: [] };
  }

  // A card that says the same goes with it, as the line is written (cards.ts): a sealed one cannot be found through this door.
  const cards: number[] = [];
  const named: { id: number; name: string }[] = [];
  if (lifted) {
    lifts.push(...lifted.lifts);
    for (const c of lifted.cards ?? []) {
      cards.push(c.id);
      lifted.says.push(cardOff(c.name, targets[0]!.name));
    }
    ownWhy.push(...lifted.says);
    if (!ending) ended.push(...lifted.says);
    else if (lifted.was) ended.push(selfAgain(targets[0]!.name, lifted.was));
  }
  // A Black Pudding burns whoever hits it by hand, with a spell as with a blade (docs/rulebook.md R226).
  for (const res of results) if (effect?.attack === "melee" && res.attack?.hit && hasFeature(sheetIn(world, storyId, res.targetId).features, "stinging")) gives.push(stings(caster, res.targetId));
  if (ending?.what === "exhaustion" && restored) {
    // "1 Exhaustion level": the card goes down by one, and is taken off with the last.
    const tired = tiredCard(world, storyId, restored.targetId);
    if (tired && tired.level > 1) named.push({ id: tired.id, name: exhaustionName(tired.level - 1) });
    else if (tired) cards.push(tired.id);
  } else if (ending?.what && restored) {
    for (const c of allConditions(world, storyId, restored.targetId)) {
      if (c.id === undefined || bookCondition(c.name)?.key !== ending.what) continue;
      cards.push(c.id);
      ownWhy.push(cardOff(c.name, restored.target));
    }
  }
  // Every condition a word or a flood of healing ends on somebody: what the lines left, what rides on it, and the cards.
  for (const res of results) {
    const ends = does.get(res.targetId)?.ends ?? [];
    if (ends.length === 0 || res.stood?.after.state === "dead") continue;
    const has = allConditions(world, storyId, res.targetId);
    const free = ends.filter((what) => has.some((c) => bookCondition(c.name)?.key === what));
    if (free.length === 0) continue;
    for (const what of free) {
      lifts.push({ personId: res.targetId, what });
      for (const g of lastingNow(world, storyId)) if (g.personId === res.targetId && g.what === what) for (const rider of ridersOf(g.source, what)) lifts.push({ personId: res.targetId, what: rider, source: g.source });
    }
    for (const c of has) {
      if (c.id === undefined || !free.some((what) => bookCondition(c.name)?.key === what)) continue;
      cards.push(c.id);
      ownWhy.push(cardOff(c.name, res.target));
    }
    res.freed = free;
    saying(res, freedSays(res.target, free.map(conditionWord)));
  }
  // Divine Word: "forced back to its plane of origin". They are gone from the fight once the line is written.
  const sent = results.filter((res) => does.get(res.targetId)?.gone);
  for (const res of sent) saying(res, goneSays(res.target));
  // The familiar is made, or given its new form, before the line that tells of it; it comes into the scene after.
  const spirit = its?.calls && how !== "again" ? callSpirit(world, storyId, caster, entry.name, its.calls, choice, { level: entry.level, slot, attack: bonus, proficiency: sheet.proficiency }) : undefined;
  const came = form ? makeFamiliar(world, storyId, caster, form) : undefined;
  // spells/spell-descriptions/ensnaring-strike: "On a successful save, the vines shrivel away, and the spell ends."
  const over = concentration && kept?.endsSaved === true && results.length > 0 && results.every((res) => res.save?.success === true || (its?.onHit?.atMost !== undefined && !res.save));
  const made: CastRoll = {
    personId: caster.id,
    ...silent,
    who: caster.name,
    spell: entry.name,
    level: entry.level,
    how,
    slot,
    concentration,
    ...(recalled ? { recalled: true as const } : {}),
    ...(shells.size > 0 ? { glanced: [...shells.values()].map((s) => ({ target: s.who, ...(s.rolled >= REFLECTS_AT ? { back: true as const } : {}) })) } : {}),
    ...(over || (bead && beadHeld) ? { over: true as const } : {}),
    // A readied spell that is let go of is the one they were holding, and nothing they held is given up for it.
    dropped: concentration && !opts.releases && state.holding && state.holding !== entry.name ? state.holding : "",
    ...(opts.releases ? { released: opts.releases.why } : {}),
    dc,
    bonus,
    rolled,
    results,
    ...(ownWhy.length > 0 ? { own: ownWhy } : {}),
    ...(unheld.length > 0 ? { off: [...new Set(unheld)] } : {}),
    ...(choice ? { choice } : {}),
    ...(came ? { familiar: { personId: came.id, form: came.form } } : {}),
    ...(moving ? { moves: true as const } : {}),
    ...(steered ? { steered } : {}),
    ...(metaDone.length > 0 ? { meta: metaDone } : {}),
    ...(spot.id !== caster.id ? { from: spot.name } : {}),
  };
  const parts: string[] = [bead ? beadBursts(caster.name, targets.map((t) => t.name)) : castHead(made), glancedSays(made), tookSays, metaTold(metaDone)];
  for (const res of results) {
    if (res.strike) parts.push(onHitSays(made.who, res.strike));
    parts.push(castRollLine(made, res));
    if (res.book && res.stood) parts.push(eventLine(res.book, res.stood));
    else if (res.attack?.hit) parts.push("It does no damage of its own.");
    if (gift?.targetId === res.targetId) parts.push(gift.says);
    if (res.more?.startsWith(`${REPELLING}:`) || ((res === heated || entry.name === FEAR) && res.more)) parts.push(res.more!);
    if (res.held) parts.push(heldLine(res.held));
    parts.push(...(said.get(res) ?? []));
    if (res.ended) parts.push(endedSays(entry.name, res.target, res.ended));
  }
  if (ownEvent && ownStood) {
    if (ownEvent.type === "damage") parts.push(`The spell is more than ${caster.name} can channel unharmed.`);
    parts.push(eventLine(ownEvent, ownStood));
    if (ownHeld) parts.push(heldLine(ownHeld));
  }
  if (paid.spends?.dash) parts.push(dashesSays(caster.name));
  parts.push(bead ? "" : castHolds(made));
  parts.push(...ended);
  if (spirit) parts.push(`${spirit.name} appears, and does as ${caster.name} says.`);
  if (came) parts.push(familiarComes({ holder: caster.name, name: came.name, form: came.form, how: came.how }));
  // An enemy's spell on its own turn of a fight is stopped at, for whoever has a Reaction to it (docs/rulebook.md R148).
  const fight = how === "again" ? null : fightNow(world, storyId);
  const waits = !!fight && fight.turn === caster.id && fight.fighters.some((f) => f.personId === caster.id && f.side === "against");
  // Answered, it stands as it is: none of its dice is thrown again.
  if (opts.again) noTape();
  const line = write(parts.filter((p) => p !== "").join(" "), {
    label: "",
    sides: 0,
    rolled: 0,
    bonus: 0,
    total: 0,
    cast: made,
    ...(itself ? { began: true as const } : {}),
    ...(opts.again ? { answered: opts.again.answer.name } : {}),
    ...(waits ? { waits: true as const } : {}),
    ...usedUp,
    ...paid,
    ...(owns.done.length > 0 ? { own: [owns] } : {}),
    ...(gives.length > 0 ? { gives } : {}),
    ...(lifts.length > 0 ? { lifts } : {}),
    ...(cards.length > 0 ? { cards } : {}),
    ...(named.length > 0 ? { named } : {}),
    ...(lifted && lifted.stops.length > 0 ? { stops: lifted.stops } : {}),
    ...(ownEvent && ownStood ? { book: ownEvent, stood: ownStood } : came?.book && came.stood ? { book: came.book, stood: came.stood } : spirit?.book && spirit.stood ? { book: spirit.book, stood: spirit.stood } : {}),
    ...(ownHeld ? { held: ownHeld } : {}),
    ...(use ? { use } : {}),
    ...(gift ? { gift } : {}),
    ...(laid ? { board: { area: laid.at } } : {}),
    ...(driven.size + drawn.size > 0 ? { away: [...[...driven].map(([personId, feet]) => ({ personId, feet })), ...[...drawn].map(([personId, feet]) => ({ personId, feet, after: caster.id }))] } : comes[0] ? { away: [{ personId: comes[0].id, along: caster.id }] } : {}),
  });
  // An enemy's own answer to it (answer.ts; docs/rulebook.md R231): a Counterspell, or a Shield against what flies at it,
  // has the spell made again with that, and that is the spell then. What answers the harm it did comes once it is done.
  const answers = (late: boolean): ReturnType<typeof theirAnswer> => {
    const tape = tapeOf(wrote);
    return theirAnswer(world, storyId, { id: wrote, roll: tape ? { ...line, tape } : line }, raw, { writing: false, ...(opts.releases ? { releases: opts.releases } : {}) }, late);
  };
  const before = answers(false);
  const turned = before?.before ? before.take() : null;
  if (turned) return turned;
  if (came) familiarArrives(world, storyId, caster, came, opts);
  if (spirit) spiritArrives(world, storyId, caster, spirit, opts);
  for (const res of sent) sentAway(world, storyId, res.targetId);
  for (let more = answers(true); more?.take(); more = answers(true));
  return line;
}

/**
 * An enemy's spell that a Counterspell unmade, in place of the line it was taken back from.
 *
 * spells/spell-descriptions/counterspell: "On a failed save, the spell dissipates with no effect, and the action, Bonus
 * Action, or Reaction used to cast it is wasted. If that spell was cast with a spell slot, the slot isn’t expended."
 */
export function castCountered(world: WorldDb, storyId: number, was: DiceRoll, by: string): DiceRoll {
  const cast = was.cast!;
  const scene = world.currentScene(storyId)!;
  const slot = cast.how === "slot" || cast.how === "pact";
  // "You lose Concentration on an effect the moment you start casting a spell that requires Concentration."
  const stopped: Held | undefined = cast.dropped ? { personId: cast.personId, who: cast.who, spell: cast.dropped, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] } : undefined;
  // A casting a feature gave is no spell slot, and is wasted with the rest.
  const own = (was.own ?? []).filter((o) => o.personId === cast.personId && o.spent.length > 0);
  const made: CastRoll = { personId: cast.personId, who: cast.who, spell: cast.spell, level: cast.level, how: slot ? "will" : cast.how, slot: cast.slot, concentration: false, dropped: cast.dropped, dc: cast.dc, bonus: cast.bonus, rolled: [], results: [], countered: { by } };
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, cast: made, answered: "Counterspell", ...(own.length > 0 ? { own } : {}), ...(was.spends ? { spends: { ...was.spends, costs: was.spends.costs.filter((c) => c !== "slot") } } : {}), ...(stopped ? { held: stopped } : {}) };
  noTape();
  writeRoll(world, { storyId, sceneId: scene.id, text: [castHead(made), castHolds(made)].filter((p) => p !== "").join(" "), data: roll });
  return roll;
}

/** Whether somebody is the caster, or stands with them in the fight that is on. */
export function sideWith(world: WorldDb, storyId: number, casterId: number, id: number): boolean {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = (x: number): string | undefined => fighters.find((f) => f.personId === x)?.side;
  return id === casterId || (side(id) !== undefined && side(id) === side(casterId));
}

/** Where a casting's area lies on the map, and who is in it. */
interface Laid {
  board: Board;
  at: AreaAt;
  /** Everyone alive in it. */
  there: number[];
  /** Those of them it is cast at. */
  for: number[];
  /** Those whose space the thing in the middle of it is in (Flaming Sphere). */
  core: number[];
  /** Whoever stands in the way of what goes out from it. */
  bodies: Stand[];
}

/** Spells whose words leave their caster out: "Each creature (other than you) in the area when you cast the spell must succeed on a Strength saving throw". */
const NOT_ONESELF: ReadonlySet<string> = new Set(["Entangle"]);

/** Whose space a casting goes out from by a Warlock's Gaze of Two Minds, or why it cannot. */
function gazeSpot(world: WorldDb, storyId: number, caster: { id: number; name: string }, entry: SpellEntry): { id: number; name: string } {
  const on = lastingNow(world, storyId);
  const eye = gazedBy(on, caster.id);
  if (!eye) throw new UserError(`${caster.name} perceives through nobody else's senses now, and casts from their own space.`, 409);
  const board = boardNow(world, storyId);
  const [me, other] = [board && standOf(board, caster.id), board && standOf(board, eye.personId)];
  const feet = Math.max(me && other ? feetApart(me, other) : 0, gapOf(on, caster.id, eye.personId));
  if (feet > GAZE_FEET) throw new UserError(`${eye.who} is ${feet} feet away, and ${caster.name} casts from their space only within ${GAZE_FEET} feet.`, 409);
  // What goes with its caster is around its caster, wherever it was cast from.
  if (spellArea(entry.name)?.shape === "emanation") throw new UserError(`${entry.name} is around whoever casts it, and is cast from ${caster.name}'s own space.`, 409);
  return { id: eye.personId, name: eye.who };
}

/**
 * Puts a spell's area on the map: where the caster pointed, or where it catches everyone named, then as many of whom
 * it is meant for and as few of the others as can be. Null for a spell with none, and in a fight on no map.
 */
function putArea(world: WorldDb, storyId: number, caster: { id: number; name: string }, entry: SpellEntry, how: { spot: number; asked: unknown; named: number[]; range: string; heals: boolean; steers: boolean; slot: number; /** It is on a thing they pick up. */ carried?: true; /** Where they will stand when they cast it. */ from?: Stand }): Laid | null {
  const area = areaCast(entry.name, how.slot, how.carried ? CARRIED : "");
  const board = area ? boardNow(world, storyId) : null;
  const me = board && (how.from ?? standOf(board, how.spot));
  if (!area || !board || !me) return null;
  const here = sceneIds(world, storyId);
  const on = lastingNow(world, storyId);
  // Whoever is on another plane or shut in a sphere is in no area (docs/rulebook.md R172).
  const bodies = bodiesOf(board).filter((s) => here.includes(s.personId) && standingIn(world, storyId, s.personId).standing.state !== "dead" && !outOfReach(on, caster, { id: s.personId, name: "" }));
  const nameOf = (id: number): string => world.getPerson(id)?.name ?? "";
  const side = (id: number): string | undefined => fightNow(world, storyId)?.fighters.find((f) => f.personId === id)?.side;
  const most = area.self ? null : spellFeet(how.range);
  // What moves it later goes from where it is, however far that is from its caster.
  const lay = how.steers ? lastingNow(world, storyId).find((g) => g.what === "lays" && g.by === caster.id && g.source === entry.name)?.at : undefined;
  // A sphere of fire on the ground is under whoever is up in the air.
  const low = area.rolls ? bodies.filter((s) => heightOf(on, s.personId) === 0) : bodies;
  const p = how.asked && typeof how.asked === "object" ? (how.asked as Record<string, unknown>) : null;
  let at: AreaAt | null;
  if (p) {
    const [x, y] = [Number(p.x), Number(p.y)];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new UserError(`Say where ${entry.name} goes.`);
    at = areaAt(area, me, { x, y });
    const why = laidWhy(board.ground, me, area, at, most, lay, low);
    if (why) throw new UserError(why, 409);
  } else {
    const must = bodies.filter((s) => how.named.includes(s.personId));
    const friends = bodies.filter((s) => side(s.personId) === side(caster.id));
    const others = bodies.filter((s) => side(s.personId) !== side(caster.id));
    const place = (ok: (x: AreaAt) => boolean): AreaAt | null => bestArea(board.ground, me, area, lay ? null : most, must, how.heals ? friends : others, how.heals ? others : friends, (x) => (ok(x) ? laidWhy(board.ground, me, area, x, most, lay, low) : "No."));
    // Rolled at somebody, it goes into their space where it can, and beside them where it cannot.
    at = (area.rolls && lay && must.length > 0 ? place((x) => inCore(x, must).length > 0) : null) ?? place(() => true);
    if (!at) throw new UserError(must.length > 0 ? `${entry.name} is ${areaWords(area)}${most !== null ? ` within ${most} feet` : ""}, and from here none catches ${must.map((s) => nameOf(s.personId)).join(" and ")}.` : `There is no place for ${entry.name} from here.`, 409);
  }
  const squares = squaresIn(board.ground, at);
  // Whoever casts it inside somebody has it go off in there: on that one, on whoever else is inside, and on themselves (docs/rulebook.md R234).
  const there = bodies.filter((s) => !(area.rolls && passesOver(on, entry.name, s.personId)) && (insideOf(board, caster.id) === undefined ? isCaught(at, squares, s, area.rides ? 0 : caster.id) : !area.self || area.rides || s.personId !== caster.id)).map((s) => s.personId);
  // An area around its caster leaves their own side alone (area.ts, `spared`), whoever comes into it later as well.
  if (area.shape === "emanation" && !area.rides) return { board, at, there, for: there.filter((x) => side(x) !== side(caster.id)), core: [], bodies };
  // "Creatures of your choice": those who were named, and they have to be in it.
  const missed = area.choose ? how.named.find((x) => !there.includes(x)) : undefined;
  if (missed !== undefined) throw new UserError(`${nameOf(missed)} is not in it there.`, 409);
  return { board, at, there, for: area.choose ? how.named : there.filter((x) => x !== caster.id || !NOT_ONESELF.has(entry.name)), core: area.rolls ? inCore(at, low).map((s) => s.personId) : [], bodies };
}

/**
 * On a map: everybody a spell's area would catch if they cast it at somebody from there, themselves among them. Undefined
 * for a spell with no area and in a fight on no map, and null where no place of it catches that one.
 */
export function areaCatches(world: WorldDb, storyId: number, caster: { id: number; name: string }, spell: string, slot: number, from: Stand, targetId: number, steers: boolean): number[] | null | undefined {
  const entry = spellNamed(spell);
  if (!entry) return undefined;
  try {
    return putArea(world, storyId, caster, entry, { spot: caster.id, asked: undefined, named: [targetId], range: entry.range, heals: false, steers, slot, from })?.for;
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    return null;
  }
}

/** Where the bead of a Delayed Blast Fireball lies on the map, and who stands near enough to be caught now. */
function beadLaid(world: WorldDb, storyId: number, bead: { at?: AreaAt }): Laid | null {
  const board = bead.at ? boardNow(world, storyId) : null;
  if (!bead.at || !board) return null;
  const here = sceneIds(world, storyId);
  const on = lastingNow(world, storyId);
  const bodies = board.stands.filter((s) => here.includes(s.personId) && standingIn(world, storyId, s.personId).standing.state !== "dead" && !outside(on, s.personId));
  const squares = squaresIn(board.ground, bead.at);
  const there = bodies.filter((s) => isIn(squares, s)).map((s) => s.personId);
  return { board, at: bead.at, there, for: there, core: [], bodies };
}

/** How much cover somebody has from the point an area goes out from. Whoever part of it still reaches has no Total Cover from it. */
function pointCover(laid: Laid, to: Stand): Cover {
  if (laid.at.shape === "emanation") return "none";
  const cover = coverFrom(laid.board.ground, laid.at.from, to, laid.bodies.filter((b) => b.personId !== to.personId));
  return cover === "total" ? "three-quarters" : cover;
}

// ---- what the narrator is told ---------------------------------------------------------

const SPELLS = `Spells
A spell that the dice have a say in is cast by the dice, too. A dice line that begins "Spell" says who cast which spell, at whom, and how it came out for each of them: an attack roll that hit or missed, a saving throw that succeeded or failed, who was hurt or healed by it. Before your reply a block named <spells> may give what a spell just cast does, in the rule book's own words, and say who is concentrating on a spell. Both are settled.
- Write the spell as it came out. A miss is a miss. A saving throw that succeeded means the spell did not take hold of them, or took hold less than it would have.
- The rule book's words tell you what the spell does and how long it lasts. Show that in the story's own words. Never quote them, and never write a spell slot, a spell's level, a saving throw or any other word of the game.
- Someone concentrating on a spell keeps it up, and it shows in what they can give their attention to. It lasts until a line says it ended. You do not end it, and you do not have them cast another like it.
- You do not decide what a spell does, and it is not cast until you call for it. Outside a fight, whenever the player's character or anyone else casts a spell, lays healing hands on someone, gives a potion of healing or first aid, write the story up to that moment and stop there. Then call the spell tool, if you have one. If you have none, end your reply with one line of this form instead for each of them, alone on the last lines:

<spell who="Name" name="Cure Wounds" at="Name" />

- who is whoever casts, spelled exactly as in the cast; leave it out for the player's character. name is the spell by its name in the rule book, or Lay On Hands, Potion of Healing, First Aid. at is whom it is for, with commas between several; someone in the story who is not in the cast is named in the story's own words.
- The app casts it at once, on the caster's own sheet, and gives you the result in a <dice> line, and you go on from there. Anything you write after the request is thrown away. Never call again for one a <dice> line has settled.
- A line that begins "Not cast" says why it could not be. Then it did not happen: let the story show that, in its own words.
- A spell meant to harm someone is the beginning of a fight, and is called as one.`;

/** The rule book's standing part of the prompt: everything before it, and in a world played the Full way what a spell is. */
export function bookPartSpells(world: WorldDb): string {
  const part = bookPartFight(world);
  return getSetting(world).mode === "full" ? `${part}\n\n${SPELLS}` : part;
}

const TOLD_MOST = 1400;

/**
 * A spell's description for the narrator: its range and how long it lasts,
 * then the book's words, without the lines about spell slots. `slot` is the
 * level of the slot it was cast with, which for some spells changes how long.
 */
export function toldOf(entry: SpellEntry, slot = 0, casterLevel = 0, range = rangeAt(entry, casterLevel)): string {
  const lines = spellText(entry).split("\n");
  const from = lines.findIndex((l) => l.startsWith("Duration:"));
  const body = lines
    .slice(from + 1)
    .filter((l) => !/^(Using a Higher-Level Spell Slot|Cantrip Upgrade)\./.test(l))
    .join(" ")
    .trim();
  let text = body;
  if (text.length > TOLD_MOST) {
    const cut = text.slice(0, TOLD_MOST);
    const end = cut.lastIndexOf(". ");
    text = end > 0 ? cut.slice(0, end + 1) : cut;
  }
  const lasts = lastsWith(entry, slot).replace(/^Concentration, up to/, "for as long as its caster concentrates, up to");
  return `Range: ${range}. It lasts: ${lasts}. ${text}`;
}

/**
 * For the reply about to be written: who is concentrating on what, and what
 * each spell cast since the last reply does, in the rule book's words. Empty
 * when there is nothing to say.
 */
export function spellLines(world: WorldDb, storyId: number): string {
  if (getSetting(world).mode !== "full") return "";
  const events = spellEvents(world, storyId);
  const lines: string[] = [];
  for (const personId of sceneIds(world, storyId)) {
    const holding = castingOf(events, personId).holding;
    const person = world.getPerson(personId);
    if (holding && person) lines.push(`- ${person.name} is concentrating on ${holding}.`);
  }
  // Each spell's name, the slot it was last cast with, and who cast it: a cantrip's range may have grown with them.
  const cast = new Map<string, number>();
  const castBy = new Map<string, number>();
  for (const m of world.listMessages(storyId)) {
    if (m.role === "narrator") cast.clear();
    else if (m.kind === "dice") {
      const roll = parseJson<DiceRoll>(m.data);
      // A fight told in short stands for every spell cast in it.
      if (roll?.fight?.type === "end" && roll.fight.summary) cast.clear();
      const made = roll?.cast;
      if (made && !made.countered) {
        cast.set(made.spell, made.slot);
        castBy.set(made.spell, made.personId);
      }
    }
  }
  // And each spell that is still held, however long ago it was cast.
  for (const personId of sceneIds(world, storyId)) {
    const holding = castingOf(events, personId).holding;
    if (!holding || cast.has(holding)) continue;
    const made = events.findLast((e) => e.type === "cast" && e.personId === personId && e.spell === holding && e.how !== "again");
    cast.set(holding, made?.type === "cast" ? made.slot : 0);
  }
  for (const [name, slot] of cast) {
    const entry = spellNamed(name);
    const by = castBy.get(name);
    if (entry) lines.push(`What ${entry.name} does, in the rule book's words. ${by === undefined ? toldOf(entry, slot) : toldOf(entry, slot, 0, reachFor(sheetIn(world, storyId, by), entry))}`);
  }
  if (lines.length === 0) return "";
  return `<spells>\n${lines.join("\n")}\n</spells>`;
}
