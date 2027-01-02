// Playing by the rule book, the Full way: one attack.
//
// The app rolls the d20 and the damage, never the AI and never the browser.
// The attack goes into the story as one dice line. When it hits and does
// damage, that same line carries what happened to the target's Hit Points
// (`book`), so how they stand is still read back from the story and from
// nowhere else.

import { SIZE_DIE, WITHERS, largerWhy, smallerWhy, witherOf, witherWhy } from "../../shared/rulebook-mind.ts";
import { theirAnswer } from "./answer.ts";
import { inAura, mustReach } from "./wards.ts";
import { gapOf, tooHigh } from "../../shared/rulebook-aloft.ts";
import { bodyOf } from "../../shared/rulebook-possess.ts";
import { outside } from "../../shared/rulebook-wards.ts";
import { fightNow } from "./fight.ts";
import { stuckBy } from "./forms.ts";
import { barredWhy } from "../../shared/rulebook-forms.ts";
import { sticksSays } from "../../shared/rulebook-traits.ts";
import { rollLean } from "./lean.ts";
import {
  ATTACK_EFFECTS,
  UNARMED,
  averageOf,
  COVERS,
  PLAIN_ATTACK,
  attackLine,
  attacksOf,
  conditionsFor,
  damageTaken,
  howOf,
  lessDamage,
  planAttack,
  rollDamage,
  type Attack,
  type AttackInput,
  type DamagePart,
  type AttackRoll,
  type DamageRolled,
} from "../../shared/rulebook-attack.ts";
import { applyEvent, bloodied, damageAgainst, eventLine, vitalsOf, type BookEvent, type DamageType, type Stood, type Standing } from "../../shared/rulebook-full.ts";
import type { Apart } from "../../shared/rulebook-tell.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { CreatureSize, RollLean, Sheet } from "../../shared/rulebook-play.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookEvents, fateOf, hitDiceLeftIn, requireFull, sceneIds, standingNow } from "./full.ts";
import { endureOf } from "./full.ts";
import { giftDamage, giftDone, giftIdle, giftReady } from "./gift.ts";
import { beginRoll, diceSoFar, dieOf, noTape, withMend, writeRoll } from "./dice.ts";
import { castingNow, heldNow, holdCheck } from "./hold.ts";
import { easeNow } from "./heldon.ts";
import { markOf, markStrike } from "../../shared/rulebook-held.ts";
import { selfIn } from "./curses.ts";
import { countedConditions, getSetting, withDice } from "./light.ts";
import { armorNamed, hindersOf } from "../../shared/rulebook-armor.ts";
import { askedOf, lessenedBy, meantWhy, type Drawn, type HitAnswer } from "../../shared/rulebook-answers.ts";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { heldLine, slotsLeft } from "../../shared/rulebook-spells.ts";
import { BURNS } from "../../shared/rulebook-fire.ts";
import { leavesSays, partWords, readRider, riderHolds, riderPlayed, riderWhy, stateSays, type RiderDoes, type RiderScene } from "../../shared/rulebook-rider.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { bornOf } from "../../shared/rulebook-played.ts";
import { GRAPPLE, grabDc, grabWhy, handsWhy, heldBy, holding, riderDone, sizesOver, type RiderDone } from "../../shared/rulebook-grapple.ts";
import { clingSays, clingsTo, smotherSays, tiedWhy } from "../../shared/rulebook-clings.ts";
import { LIFEDRINKER, LIFEDRINKER_HEAL, SMITE, strikeOf } from "../../shared/rulebook-strikes.ts";
import { hitDieHeals } from "../../shared/rulebook-rest.ts";
import { QUICK_ATTACK, chainCost, chainForgone, chainFree, chainKind, chainQuick, chainTurned, chainTurns, castAgain, hasChain, hasInvestment, isChainTick, isInvested, noAttack } from "../../shared/rulebook-familiar.ts";
import { ABILITY_NAME, abilityModifier, bookCondition, largeOrSmaller, planCheck } from "../../shared/rulebook-play.ts";
import { droppedFor, droppedWhy, pickedUpWhy } from "../../shared/rulebook-heat-metal.ts";
import { fellFor, pickedUp, picksWhy } from "../../shared/rulebook-drops.ts";
import { lostNow } from "./drops.ts";
import { CORROSIVE, eatable, shotGoneSays, stings } from "../../shared/rulebook-eaten.ts";
import { DIVINE_FAVOR, honedOn, spelledAttack } from "../../shared/rulebook-spell-weapons.ts";
import { SWAPS, canSwap, masteryOf, modifierWith, riderOpen, type Mastery, type MasteryDone } from "../../shared/rulebook-mastery.ts";
import type { Stance } from "../../shared/rulebook-tell.ts";
import type { GiftDone } from "../../shared/rulebook-born.ts";
import { GIANT, classStateOf, levelIn, retaliates, saveTotal, useSaveLine, type UseRoll } from "../../shared/rulebook-classes.ts";
import { STRIKES, attackCost, attacksWith, barelyWhy, cantripCost, critStep, loadingWhy, missing, lastStriker, reaimed, spellCost, spent as loadSpent, type Spends } from "../../shared/rulebook-turn.ts";
import { madeWith } from "../../shared/rulebook-on-hit.ts";
import { charge, d4sNow, lastingNow, leanNow, linesNow, openingNow, plainNow, stanceNow, turnLeftNow } from "./stance.ts";
import { bodily, type Firm } from "./traits.ts";
import { mending } from "./mends.ts";
import { metComing, readiedNow, settleReady } from "./ready.ts";
import { comesOver, reachInside, walkIn } from "./area.ts";
import { markTell } from "./fight.ts";
import { breaksSays, charmedWhy, charmersNow, showsSays } from "./charmed.ts";
import { strayWhy } from "./raves.ts";
import { passedWhy, turnedAttack, wardOn, wardSave } from "./ward.ts";
import { imageKept, imageOn, imageThrow, unfooled, type ImageThrown } from "./image.ts";
import { unfooledWhy } from "../../shared/rulebook-image.ts";
import { hitsOf } from "./hits.ts";
import { limbsCut } from "./web.ts";
import { willRise } from "./remains.ts";
import type { Rising } from "../../shared/rulebook-remains.ts";
import { GREAT, RECKLESS, SAVAGE, featsOf, greatWeapon, greatWhy, heldTicks, savage, strengthKnown, twoHands, wildAgainst, withStrength } from "../../shared/rulebook-hits.ts";
import { freeTicks, strikeTicks } from "../../shared/rulebook-strikes.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { SNEAK, packWhy, sneakWhy } from "../../shared/rulebook-sneak.ts";
import { isCrossbow, isRangedWeapon, propertiesOf, weaponOf } from "../../shared/rulebook-mastery.ts";
import { attackFor, checkFor, evenOut } from "./throw.ts";
import { isOn, purseNow, usesNow, vitalsNow } from "./used.ts";
import { feebleDie, chargeWhy, feebleDamageWhy, feebleRollWhy, lastingCharge, lastingFeeble, lastingPlus, type Given, type GivenCondition, type Lift } from "../../shared/rulebook-lasting.ts";
import { FOLLOW, STAGGERED_WHY, STAGGERING, brutalDone, isBrutalTick, type BrutalId } from "../../shared/rulebook-brutal.ts";
import { slowedBy } from "../../shared/rulebook-tell.ts";
import { ownBolts, ownPoint, ownShot, ownSoaks, ownFury, ownRethrows, pierced, rethrown, rethrownWhy, OWN, strikeOrders, ownFlees, awayOf, dcOf, diceShape, givenBy, riderDamage, ridersOf, strikeWaits, type OwnDone, type Rider } from "../../shared/rulebook-subplay.ts";
import { limpWhy } from "./possess.ts";
import { keptOff, keptOffWhy } from "./proof.ts";
import { unseenNow } from "./sight.ts";
import { noOpeningAsked, unseenAttackerWhy, unseenTargetWhy } from "../../shared/rulebook-sight.ts";
import { sheetIn } from "./shape.ts";
import { useFeature } from "./uses.ts";
import { roll as grabRoll, sizedSheet } from "./grapple.ts";
import { takesRoot } from "./curses.ts";
import { woundOn, woundSays, woundedAlready } from "../../shared/rulebook-wound.ts";
import { cannotWalkUp } from "../../shared/rulebook-breakfree.ts";
import { reachFeet, standsIn, walkFirst } from "../../shared/rulebook-area.ts";
import { shotWhy } from "../../shared/rulebook-wield.ts";
import { wieldingNow } from "./wield.ts";
import { eats } from "./goods.ts";
import { isMagic } from "../../shared/rulebook-spell-weapons.ts";
import { aimAt, ranAt, standOf, type Aim } from "../../shared/rulebook-board.ts";
import type { Armed } from "../../shared/rulebook-water.ts";
import { swimmerAt } from "./water.ts";
import { feetApart } from "../../shared/rulebook-map.ts";
import { chained } from "../../shared/rulebook-spills.ts";
import { boardNow } from "./board.ts";

const id = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** Whether an enemy who could make something of it stands within reach of them: a shot or a spell at range has Disadvantage then. */
export function pressedBy(world: WorldDb, storyId: number, stance: Stance, personId: number): boolean {
  const events = bookEvents(world, storyId);
  return [...(stance.near.get(personId) ?? [])].some((id) => {
    if (standingNow(world, storyId, id, events).state !== "up") return false;
    // playing-the-game/combat/ranged-attacks: "an enemy who can see you and doesn't have the Incapacitated condition".
    if (countedConditions(world, storyId, id).some((c) => /^blinded$/i.test(c.name.trim()) || ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction)) return false;
    // Nor one who is above or below them, farther than 5 feet (docs/rulebook.md R159).
    if (gapOf(lastingNow(world, storyId), id, personId) > 5) return false;
    // Nor one who cannot see them through fog (docs/rulebook.md R116).
    return unseenNow(world, storyId, id, personId, { close: true }) === undefined;
  });
}

/** Whether "at least one of your allies is within 5 feet of the target" and "doesn't have the Incapacitated condition", for a Sneak Attack and for Pack Tactics. */
function allyBeside(world: WorldDb, storyId: number, stance: Stance, personId: number, targetId: number): boolean {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  const events = bookEvents(world, storyId);
  const on = lastingNow(world, storyId);
  return fighters.some(
    (f) =>
      f.personId !== personId &&
      f.side === side &&
      stance.near.get(targetId)?.has(f.personId) === true &&
      standingNow(world, storyId, f.personId, events).state === "up" &&
      !countedConditions(world, storyId, f.personId).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction) &&
      // Nor one somewhere else for now, or high above them (docs/rulebook.md R172, R159).
      (!outside(on, f.personId) || bodyOf(on, f.personId) !== undefined) &&
      gapOf(on, f.personId, targetId) <= 5,
  );
}

/**
 * Roll one attack by someone in the scene against someone else in it. The
 * result goes into the story as a dice line, belongs to the next reply, and
 * comes off with Undo like any other roll.
 */
export function attackWith(world: WorldDb, storyId: number, raw: unknown, opts: AttackOpts): DiceRoll {
  // A roll of it that was mended before a Reaction answered it is mended the same way as it is made again
  // (src/shared/rulebook-mend.ts): the die that was added is the one it was, and what it cost stays paid.
  const mended = opts.again?.mended;
  // Whoever was ready for what was done last does it before anything else happens, and whoever waits for this one to come
  // within reach strikes before the blow they come for (ready.ts; docs/rulebook.md R215).
  if (!opts.writing && !opts.again && !opts.chance && !opts.lashes && (raw as { back?: unknown } | null)?.back !== true && readiedNow(world, storyId).size > 0) {
    settleReady(world, storyId);
    const hand = byHand(world, storyId, raw);
    if (hand && metComing(world, storyId, hand.attacker, hand.target.id)) return linesNow(world, storyId).at(-1)!;
  }
  if (!mended)
    return world.db.transaction(() => {
      if (opts.again || opts.chance || opts.lashes) return attackOnce(world, storyId, raw, opts);
      tellToStrike(world, storyId, raw, opts);
      // Walking up to somebody who stands in a spell's area takes them into it first (docs/rulebook.md R109). The
      // way in, its saving throw and the blow are one thing they did; a saving throw that fails ends it there.
      const hand = byHand(world, storyId, raw);
      const went = hand ? walkIn(world, storyId, hand.attacker, hand.target, hand.reach, opts) : null;
      if (went?.stopped) return went.stopped;
      // Whoever has a spell's area around them brings it over somebody they walk up to (docs/rulebook.md R113):
      // that one's saving throw comes before the blow, and is part of the same thing done.
      const over = hand ? comesOver(world, storyId, hand.attacker, hand.target, { ...opts, walked: went !== null }) : null;
      const first = went?.first ?? over?.first;
      const together = (): void => {
        if (first !== undefined) markTell(world, storyId, first, world.listMessages(storyId).filter((m) => m.id >= first).length);
      };
      if (over?.stopped) {
        together();
        return over.stopped;
      }
      const roll = attackOnce(world, storyId, raw, opts);
      together();
      return roll;
    });
  const { made: _made, ...mend } = mended;
  return withMend(mend, {}, () => attackOnce(world, storyId, raw, opts));
}

/**
 * A companion strikes when whoever it belongs to tells it to. An attack chosen for it is that word: when no strike is
 * left, the first use of its holder's that has it strike is made before the blow, and costs them what it costs.
 */
function tellToStrike(world: WorldDb, storyId: number, raw: unknown, opts: AttackOpts): void {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const turn = r.back === true ? null : turnLeftNow(world, storyId, id(r.personId));
  if (!turn?.holder || turn.left.strikes > 0) return;
  let why: UserError | undefined;
  for (const order of strikeOrders(usesNow(world, storyId, turn.holder.id)?.cls)) {
    try {
      useFeature(world, storyId, { personId: turn.holder.id, ...order }, { writing: opts.writing });
      return;
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      why ??= err;
    }
  }
  if (why) throw why;
}

/**
 * A blow by hand, in their own turn: where the one it is for stands in a spell's area that stays, the way to them
 * leads into it, and where the one who strikes has an area around them, it comes with them (area.ts). Only for a
 * blow the turn still holds, so that nobody walks anywhere for an attack the app would then refuse. Null for any
 * other attack.
 */
function byHand(world: WorldDb, storyId: number, raw: unknown): { attacker: { id: number; name: string }; target: { id: number; name: string }; reach: number } | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (r.back === true || r.close === false) return null;
  const attacker = world.getPerson(id(r.personId));
  const target = world.getPerson(id(r.targetId));
  if (!attacker || !target || attacker.id === target.id) return null;
  const turn = turnLeftNow(world, storyId, attacker.id);
  if (!turn?.mine) return null;
  const sheet = sheetIn(world, storyId, attacker.id);
  const wanted = typeof r.attack === "string" ? r.attack.trim().toLowerCase() : "";
  const onSheet = attacksOf(sheet).find((a) => a.name.toLowerCase() === wanted);
  if (!onSheet || howOf(onSheet, r.how === "ranged" ? "ranged" : "melee") !== "melee") return null;
  // A companion strikes at its holder's word, which was given a moment ago (tellToStrike).
  if (!turn.holder && "problem" in attackCost(turn.left, true, sheet, onSheet, target.id)) return null;
  if (charmersNow(world, storyId, attacker.id).includes(target.id)) return null;
  // On a map they have walked up already, or the blow is refused for it.
  if (mapAim(world, storyId, attacker.id, target, onSheet, "melee")?.problem) return null;
  return { attacker, target, reach: reachFeet(onSheet.span) };
}

/** What the map says of an attack: how far, past what, and why not. Null when the fight is on none. */
export function mapAim(world: WorldDb, storyId: number, by: number, target: { id: number; name: string }, attack: Armed, how: "melee" | "ranged"): Aim | null {
  const board = boardNow(world, storyId);
  const from = board && standOf(board, by);
  const to = board && standOf(board, target.id);
  if (!board || !from || !to) return null;
  const events = bookEvents(world, storyId);
  const bodies = board.stands.filter((s) => standingNow(world, storyId, s.personId, events).state !== "dead");
  return aimAt(board.ground, swimmerAt(world, storyId, from), to, attack, how, bodies, { target: target.name }, gapOf(lastingNow(world, storyId), by, target.id));
}

function attackOnce(world: WorldDb, storyId: number, raw: unknown, opts: AttackOpts): DiceRoll {
  // Answered by a Reaction, the same attack is made again with the dice it drew before
  // (src/shared/rulebook-answers.ts): its line keeps every die it was made of, in order, and what was asked.
  const { out } = withDice(() => makeAttack(world, storyId, raw, opts), opts.again?.drawn);
  const by = opts.again?.inspired;
  const roll: DiceRoll = { ...out.roll, ...(opts.readied ? { fires: id((raw as { personId?: unknown }).personId) } : {}), again: { asked: askedOf(raw), drawn: out.drawn, ...(opts.again ? { answers: opts.again.answers, ...(opts.again.used ? { used: opts.again.used } : {}) } : {}) }, ...(opts.again ? { answered: opts.again.answers.map((a) => a.name).join(" and ") } : {}), ...(by ? { inspired: by } : {}) };
  // An answered attack stands as it is: the moment right after its dice fell has passed, so none of them is thrown
  // again (dice.ts). A die that was thrown again before the answer stays spent, and stays said.
  if (opts.again) noTape();
  const line = writeRoll(world, { storyId, sceneId: out.sceneId, text: by ? `${out.text} ${againWords(by)}` : out.text, data: roll });
  // An enemy it landed on answers it at once, with a Reaction of its own (answer.ts; docs/rulebook.md R230). One that
  // comes before the blow has it made again, and that is the blow then.
  const answer = theirAnswer(world, storyId, { id: line.id, roll: (line.data ? (JSON.parse(line.data) as DiceRoll) : null) ?? roll }, raw, opts);
  const turned = answer?.before ? answer.take() : null;
  if (turned) return turned;
  out.then?.();
  if (!answer?.before) answer?.take();
  // What the line holds: the attack, and what the writing put with it (how a roll of it was mended).
  return (line.data ? (JSON.parse(line.data) as DiceRoll) : null) ?? roll;
}

export interface AttackOpts {
  writing: boolean;
  /** For a spell that is made again with a Reaction's answer in it (answer.ts): it was let go of, and not cast (cast.ts). */
  releases?: { slot: number; why: string };
  /** An Opportunity Attack the app makes for someone, and why. */
  chance?: string;
  /** `chance` is no Opportunity Attack: what they had ready happens now, in hand or from a distance (ready.ts; docs/rulebook.md R215). */
  readied?: true;
  /**
   * A blow somebody confused strikes at whoever is near (mind.ts): their Attack action, which the turn no longer holds for them to
   * choose. Or one that a Reaction already taken holds: a Pirate Captain's Riposte (answer.ts). Why, in words.
   */
  lashes?: string;
  /** What an ally's order adds to the damage of that blow. */
  ordered?: { dice: { count: number; sides: number; plus: number }; source: string };
  /**
   * The attack is made again as it was, with a Reaction's answer in it: the dice it drew the first time, what the
   * answer does, and who had thrown one of those dice again with Heroic Inspiration.
   */
  again?: { drawn: Drawn; answers: HitAnswer[]; used?: string[]; inspired?: NonNullable<DiceRoll["inspired"]>; mended?: NonNullable<DiceRoll["mended"]> };
}

/**
 * Whom a familiar attacks for: a Warlock with Pact of the Chain, as they stand in this story. Nothing for anyone
 * else's familiar. `attacks`: how many their Attack action holds when the familiar's attack begins it, the most any
 * attack of theirs gives. `cannot`: why they can give no attack now.
 */
function chainOf(world: WorldDb, storyId: number, link: NonNullable<Sheet["familiar"]>): { holder: { id: number; name: string }; has: boolean; invested: boolean; attacks: number; cannot: string } | null {
  const holder = world.getPerson(link.of);
  if (!holder) return null;
  const theirs = sheetIn(world, storyId, holder.id);
  const state = classStateOf(theirs);
  if (!hasChain(state)) return null;
  const up = standingNow(world, storyId, holder.id).state === "up";
  const stuck = countedConditions(world, storyId, holder.id).find((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  const cannot = !up ? `${holder.name} is down, and gives no attack up for a familiar.` : stuck ? `${holder.name} cannot act, so they give no attack up for a familiar.` : "";
  return { holder: { id: holder.id, name: holder.name }, has: hasInvestment(state), invested: isInvested(state, link), attacks: Math.max(1, ...attacksOf(theirs).map((a) => attacksWith(theirs, a))), cannot };
}

/** The attack itself, up to its line: what the line holds, the dice it was made of, and what follows once it is written. */
function makeAttack(world: WorldDb, storyId: number, raw: unknown, opts: AttackOpts): { roll: DiceRoll; text: string; sceneId: number; drawn: Drawn; then?: () => void } {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const attacker = world.getPerson(id(r.personId));
  const target = world.getPerson(id(r.targetId));
  if (!scene || !attacker || !target) throw new UserError("Say who attacks, and whom.", 404);
  const here = sceneIds(world, storyId);
  if (!here.includes(attacker.id)) throw new UserError(`${attacker.name} is not in the scene.`);
  if (!here.includes(target.id)) throw new UserError(`${target.name} is not in the scene.`);
  if (attacker.id === target.id) throw new UserError("Nobody attacks themselves. Deal that damage from \"Hit Points\".");
  // rules-glossary/rules-definitions/charmed-condition: "You can't attack the charmer".
  if (charmersNow(world, storyId, attacker.id).includes(target.id)) throw new UserError(charmedWhy(attacker.name, target.name, "attack them"), 409);
  // monsters-a-z/clay-golem: "On each of its turns while berserk, the golem attacks the nearest creature it can see."
  const stray = strayWhy(world, storyId, attacker, target.id);
  if (stray) throw new UserError(stray, 409);

  const sheet = sheetIn(world, storyId, attacker.id);
  // spells/spell-descriptions/find-familiar: "A familiar can't attack, but it can take other actions as normal."
  // A Warlock's is the one that can (docs/rulebook.md R92): "when you take the Attack action, you can forgo one of your
  // own attacks to allow your familiar to make one attack of its own with its Reaction". So it is theirs to give, in
  // their turn, and never a blow made outside it.
  const chain = sheet.familiar ? chainOf(world, storyId, sheet.familiar) : null;
  if (sheet.familiar && (!chain || r.back === true || opts.chance)) throw new UserError(noAttack(attacker.name), 409);
  if (chain && !here.includes(chain.holder.id)) throw new UserError(`${attacker.name} attacks in place of one of ${chain.holder.name}'s attacks, and ${chain.holder.name} is not in the scene.`, 409);
  if (chain?.cannot) throw new UserError(chain.cannot, 409);
  const wanted = typeof r.attack === "string" ? r.attack.trim().toLowerCase() : "";
  const onSheet = attacksOf(sheet).find((a) => a.name.toLowerCase() === wanted);
  const barred = onSheet ? "" : barredWhy(selfIn(world, storyId, attacker.id), lastingNow(world, storyId), attacker, wanted);
  if (barred) throw new UserError(barred, 409);
  if (!onSheet) throw new UserError(`${attacker.name} has no attack by that name. Their attacks are on their sheet, which opens from their own page under Characters.`);

  const has = usesNow(world, storyId, attacker.id);
  const lastingHere = lastingNow(world, storyId);
  const grips = heldBy(lastingHere, attacker.id);
  const hands = handsWhy(sheet, lastingHere, attacker.id, onSheet, howOf(onSheet, r.how === "ranged" ? "ranged" : "melee"));
  if (hands) throw new UserError(hands, 409);
  // And what lies on the ground is in no hand (drops.ts; docs/rulebook.md R280).
  const grounded = fellFor(lastingHere, attacker.id, onSheet);
  // What clings to somebody is held to them, and a crocodile's Tail is for nobody in its jaws (docs/rulebook.md R222).
  const tied = tiedWhy(lastingHere, attacker, target, onSheet.name);
  if (tied) throw new UserError(tied, 409);
  const waits = strikeWaits(has?.cls, has?.state.on ?? [], onSheet.name);
  if (waits) throw new UserError(`${onSheet.name} is only there while ${waits} is on.`, 409);

  const events = bookEvents(world, storyId);
  // A raging Barbarian takes half of Bludgeoning, Piercing and Slashing damage.
  const targetVitals = vitalsNow(world, storyId, target.id);
  const max = targetVitals.hpMax;
  const before = standingNow(world, storyId, target.id, events);
  const own = standingNow(world, storyId, attacker.id, events);
  if (own.state === "dead") throw new UserError(`${attacker.name} is dead, and attacks nobody.`, 409);
  if (before.state === "dead") throw new UserError(`${target.name} is dead already.`, 409);
  // What is left of their turn before this attack, when a fight is on and they are in it.
  const turn = turnLeftNow(world, storyId, attacker.id);
  // What the player told the narrator in this fight: who is behind something, whose next blow is easier, who guards themselves.
  const stance = stanceNow(world, storyId);
  // A blow outside what the turn holds: an Opportunity Attack, or a Berserker's Retaliation.
  const runs = stance.ran.get(target.id)?.has(attacker.id) === true;
  const chance = opts.chance ?? (r.back !== true ? "" : runs ? `An Opportunity Attack, as ${target.name} turns to run.` : `${attacker.name} strikes back at once.`);
  const back = chance !== "";
  // What was readied is an attack like any other, made for the Reaction: a shot as well as a blow, and no opening somebody gave.
  const openly = opts.chance !== undefined && !opts.readied;
  const close = back && !opts.readied;
  // playing-the-game/combat/opportunity-attacks: "You can make an Opportunity Attack when a creature that you can see
  // leaves your reach". Whoever is Invisible as they run gives no opening.
  if (r.back === true && runs && !opts.chance && countedConditions(world, storyId, target.id).some((c) => bookCondition(c.name)?.key === "invisible")) {
    throw new UserError(`${target.name} is Invisible, and an Opportunity Attack is for someone ${attacker.name} can see leave.`, 409);
  }
  // Nor does whoever leaves through fog that hides them (docs/rulebook.md R116).
  const fogged = r.back === true && runs && !opts.chance ? unseenNow(world, storyId, attacker.id, target.id, { close: true }) : undefined;
  if (fogged) throw new UserError(`${noOpeningAsked(attacker.name, target.name, fogged)}`, 409);
  // A red-hot weapon they let go of lies on the ground (docs/rulebook.md R167): on their own turn the blow begins with
  // picking it up, and a blow outside their turn has no time for that.
  const lost = grounded ? lostNow(world, storyId, lastingHere, attacker.id, onSheet, !back && turn?.mine !== false) : "";
  if (lost) throw new UserError(lost, 409);
  const fallen = droppedFor(lastingHere, attacker.id, onSheet);
  if (fallen && (back || turn?.mine === false)) throw new UserError(droppedWhy(attacker.name, fallen.word ?? onSheet.name), 409);
  // What goes with a companion's attack is its holder's: they have it, pay for it, and have it once a turn.
  const keeper = (sheet.companion && world.getPerson(sheet.companion.of)) || attacker;
  const led = keeper !== attacker;
  const purse = purseNow(world, storyId, keeper.id);
  // What the weapon asks of whoever holds it (docs/rulebook.md R81): both hands or a free one, which a Shield takes;
  // a piece of ammunition for every shot; and strength enough for a Heavy one, or the roll has Disadvantage.
  const madeHow = howOf(onSheet, r.how === "ranged" && !close ? "ranged" : "melee");
  const wield = wieldingNow(world, attacker, sheet, onSheet, madeHow);
  if (wield.cannot) throw new UserError(wield.cannot, 409);
  const ticked_ = Array.isArray(r.extras) ? r.extras.filter((x): x is string => typeof x === "string") : [];
  // What a Warlock ticks beside their familiar's attack is theirs, and is read by itself (src/shared/rulebook-familiar.ts).
  const chainAsk = chain ? ticked_.filter(isChainTick) : [];
  const ticks = ticked_.filter((t) => !isChainTick(t));
  const scene_ = { how: howOf(onSheet, r.how === "ranged" && !close ? "ranged" : "melee"), bare: onSheet.name === UNARMED, props: propertiesOf(onSheet), mine: !back && (turn?.mine ?? true), used: hitsOf(world, storyId).used(keeper.id), ...(led ? { companion: true } : {}), held: heldNow(world, storyId).find((h) => h.by === keeper.id && h.on.includes(target.id))?.spell ?? "", opening: openingNow(world, storyId), name: onSheet.name, deals: onSheet.damage[0]?.kind ?? "", marks: lastingNow(world, storyId).filter((g) => g.by === keeper.id && g.personId === target.id).map((g) => g.what as string), flees: openly || (close && runs) };
  // A blow against somebody who just missed them, by something of a subclass of the world's own.
  const riposte = back && !opts.chance && !runs && purse ? ridersOf(purse.cls, purse.purse, scene_, ticks, ["riposte", "answer"]).riders[0] : undefined;
  if (back && !opts.chance && !runs && !riposte && !retaliates(classStateOf(sheet))) throw new UserError(`${attacker.name} has no Retaliation to strike back with.`, 409);
  // What goes with an Opportunity Attack by itself is not asked for.
  if (scene_.flees && purse) ticks.push(...ownFlees(purse.cls, purse.purse.on).filter((x) => !ticks.includes(x)));
  const far = riposte?.x.when === "answer" && riposte.x.reach !== "melee";
  if (close && onSheet.reach === "ranged" && !far) throw new UserError("That takes a melee attack.", 409);
  // An Open Hand Monk's Addle (classes/monk/monk-subclass-warrior-of-the-open-hand/level-3-open-hand-technique):
  // "The target can't make Opportunity Attacks until the start of its next turn."
  if ((openly || (close && runs)) && lastingNow(world, storyId).some((g) => g.what === "addled" && g.personId === attacker.id)) throw new UserError(`${attacker.name} can make no Opportunity Attack until their next turn begins.`, 409);
  // The spells that change a blow with a weapon (src/shared/rulebook-spell-weapons.ts). True Strike is a cantrip cast
  // with the attack: "you make one attack with the weapon used in the spell's casting".
  const knowsTrue = !back && weaponOf(onSheet) !== undefined && !!sheet.casting?.spells.some((s) => s.name.trim().toLowerCase() === "true strike");
  const trueStrike = knowsTrue && ticks.some((t) => t === "true-strike");
  if (trueStrike && isOn(world, storyId, attacker.id, "rage")) throw new UserError(`${attacker.name} is raging, and no spell is cast in a Rage. End the Rage under Features first.`, 409);
  // A blow that came of someone moving goes with that move, and is not made again by itself.
  if (opts.chance) noTape();
  else beginRoll("attack", raw);
  /** What True Strike takes of a turn: what a cantrip does, the Magic action, or one of the attacks for whoever can. */
  const asCantrip = ({ left, mine }: { left: Parameters<typeof spellCost>[0]; mine: boolean }) => {
    const had = scene_.used.includes("true-strike") || hitsOf(world, storyId).casts(attacker.id).some((c) => c.level === 0);
    const swap = !left.quick && mine ? cantripCost(left, sheet, "Action", had) : null;
    if (swap) return left.attacks > 0 && loadSpent(left, sheet, onSheet) ? { problem: loadingWhy(onSheet.name) } : swap;
    const costs = spellCost(left, "Action", false);
    const problem = missing(left, mine, costs);
    return problem ? { problem } : { costs, ...(left.quick ? { gives: { quick: false } } : {}) };
  };
  /** A familiar's attack is paid for in its Warlock's turn: one of their attacks and its own Reaction, or their Bonus Action. */
  const chainPays = (): { spends?: Spends; why: string } => {
    const theirs = turnLeftNow(world, storyId, chain!.holder.id);
    const quick = chainAsk.includes(QUICK_ATTACK);
    if (quick && chain!.has && !chain!.invested) throw new UserError(castAgain(chain!.holder.name, attacker.name), 409);
    if (!theirs) {
      if (quick) throw new UserError("A Quick Attack takes a Bonus Action, and there are turns only in a fight.", 409);
      return { why: chainFree(attacker.name, chain!.holder.name) };
    }
    const cost = chainCost(theirs, turnLeftNow(world, storyId, attacker.id)?.left ?? null, { personId: attacker.id, name: attacker.name, holder: chain!.holder.name, invested: chain!.invested, quick, attacks: chain!.attacks });
    if ("problem" in cost) throw new UserError(cost.problem, 409);
    return { spends: { personId: chain!.holder.id, ...cost }, why: (quick ? chainQuick : chainForgone)(attacker.name, chain!.holder.name) };
  };
  const chainPaid = chain ? chainPays() : null;
  const paid: { spends?: Spends } = opts.lashes ? { spends: { personId: attacker.id, costs: [] } } : chainPaid ? (chainPaid.spends ? { spends: chainPaid.spends } : {}) : charge(world, storyId, attacker, ({ left, mine, holder }) => {
    const way: keyof typeof STRIKES | undefined = opts.readied ? "readied" : opts.chance || (back && runs) ? "opening" : riposte ? (riposte.x.when === "answer" ? "blow" : "miss") : back ? "back" : holder ? "led" : undefined;
    if (way) return STRIKES[way]({ left, me: attacker.id, targetId: target.id, last: lastStriker(linesNow(world, storyId)), free: riposte?.x.follows !== undefined, ...(holder ? { holder: holder.name } : {}) });
    return trueStrike ? asCantrip({ left, mine }) : attackCost(left, mine, sheet, onSheet, target.id);
  });

  const how = howOf(onSheet, r.how === "ranged" && !close ? "ranged" : "melee");
  // What was used this turn already, and who attacks recklessly (docs/rulebook.md R60).
  const hits = hitsOf(world, storyId);
  const modifier = modifierWith(sheet, onSheet);
  // Shillelagh, while it lasts: "you can use your spellcasting ability instead of Strength for the attack and damage
  // rolls of melee attacks using that weapon, and the weapon's damage die becomes a d8".
  const favors = lastingNow(world, storyId).filter((g) => g.personId === attacker.id);
  const favored = weaponOf(onSheet) !== undefined && favors.some((g) => g.what === "favored");
  // What a spell of the world's own has their attacks deal more (docs/rulebook.md R200).
  const charges = lastingCharge(inAura(world, storyId, favors), attacker.id, { how, weapon: weaponOf(onSheet)?.name, unarmed: madeWith({ name: onSheet.name, how }) === "unarmed" });
  // The attack as the spell has it made: another ability's modifier, and for Shillelagh a bigger die.
  // Magic Weapon on the weapon it is made with: "a +1 bonus to attack rolls and damage rolls", or more by its slot.
  const spelled = spelledAttack(sheet, onSheet, how, { trueStrike, cudgel: favors.some((g) => g.what === "cudgel"), honed: honedOn(favors, attacker.id, onSheet), honedBy: favors.find((g) => g.what === "honed" && g.word === weaponOf(onSheet)?.name)?.source });
  const { swung, shillelagh } = spelled;
  const spellWhy = spelled.why;
  const strength = swung === null && withStrength(sheet, onSheet, how);
  // spells/spell-descriptions/ray-of-enfeeblement: "the target has Disadvantage on Strength-based D20 Tests for the
  // duration. During that time, it also subtracts 1d8 from all its damage rolls."
  const enfeebled = favors.find((g) => g.what === "enfeebled");
  // Bestow Curse on whoever they strike at, and Enlarge/Reduce on themselves (src/shared/rulebook-mind.ts).
  const wither = witherOf(lastingNow(world, storyId), attacker.id, target.id);
  const larger = favors.find((g) => g.what === "enlarged");
  const smaller = favors.find((g) => g.what === "reduced");
  const weak: string[] = enfeebled && strength ? [feebleRollWhy(enfeebled.source)] : [];
  const fleet = openly || (close && runs) ? ownPoint(classStateOf(sheetIn(world, storyId, target.id)), "fleet") : "";
  if (fleet) weak.push(`${fleet}: Disadvantage on Opportunity Attacks against ${target.name}.`);
  const wild: string[] = [];
  if (turn && hits.reckless.has(attacker.id) && strength) wild.push("Reckless Attack: Advantage on their attacks made with Strength until their next turn begins.");
  if (hits.fighting && hits.reckless.has(target.id)) wild.push(wildAgainst(target.name));
  // "While attached to a target, the darkmantle can attack only the target but has Advantage on its attack rolls."
  const clung = clingsTo(lastingHere, attacker.id);
  if (clung?.ties === "only" && clung.personId === target.id) wild.push(`${clung.source}: Advantage while it clings to ${target.name}.`);
  // A stat block's Pack Tactics (docs/rulebook.md R217).
  if (turn && hasFeature(sheet.features, "pack-tactics") && allyBeside(world, storyId, stance, attacker.id, target.id)) wild.push(packWhy(target.name));
  // What a stat block's own words ask about whoever is attacked, and about whoever attacks (docs/rulebook.md R218).
  const parts = readRider(riderOpen(onSheet.rider));
  const riding: RiderScene = parts.every((p) => !p.does)
    ? {}
    : {
        worn: bloodied(own, vitalsNow(world, storyId, attacker.id).hpMax),
        bloodied: bloodied(before, max),
        hurt: before.hp < max,
        ...(turn ? { held: holding(lastingHere, attacker.id).some((g) => g.personId === target.id), opening: fightNow(world, storyId)?.round === 1 } : {}),
      };
  // How far they came straight at whoever they strike, which a map alone can say. A blow outside their turn follows no run of theirs.
  const ran = turn && parts.length > 0 ? (boardNow(world, storyId) ? (back || !turn.mine ? 0 : ranAt(linesNow(world, storyId), attacker.id, target.id)) : undefined) : undefined;
  if (ran !== undefined) riding.ran = ran;
  for (const p of parts) if (p.does?.does === "better" && riderHolds(p.does.if, riding)) wild.push(`${riderWhy(p.does.if, attacker.name, target.name)}: Advantage.`);
  // On a map the squares say how far it is, what stands in the way and who is beside whom (docs/rulebook.md R131).
  // An Opportunity Attack is made at somebody who was within reach a moment ago.
  const aim = mapAim(world, storyId, attacker.id, target, onSheet, how);
  const behind = how === "ranged" ? stance.places.get(target.id)?.cover : undefined;
  const cover = aim ? (aim.problem ? "none" : aim.cover) : (COVERS.find((c) => c.id === r.cover)?.id ?? behind ?? "none");
  const lean = leanNow(world, storyId, attacker.id, target.id, target.name, stance, how);
  // What their class adds: Rage Damage, Sneak Attack and the like, each a tick of the panel.
  const theirs = usesNow(world, storyId, attacker.id);
  // Hex and Hunter's Mark: the creature their held spell is on takes more from every hit of theirs (src/shared/rulebook-held.ts).
  const heldAll = heldNow(world, storyId);
  const mark = markStrike(heldAll, attacker.id, target.id, theirs?.cls);
  const spellsNow = castingNow(world, storyId, attacker.id);
  // A Pact Magic slot that is left: what an Eldritch Smite is paid with (docs/rulebook.md R89).
  const pactSlot = sheet.casting ? slotsLeft(sheet.casting, spellsNow).find((x) => x.pact && x.left > 0)?.level : undefined;
  // Their Hit Point Dice that are left: what Lifedrinker's healing is paid with (docs/rulebook.md R93).
  const hitPointDice = vitalsOf(selfIn(world, storyId, attacker.id)).hitDice;
  const dicePool = hitPointDice && hitDiceLeftIn(world, storyId, attacker.id, hitPointDice);
  const hitDice = dicePool?.left ?? 0;
  const strikeScene = { how, kind: onSheet.damage[0]?.kind ?? "", targetHurt: before.hp < max, attack: onSheet.name, hitDice, ...(pactSlot !== undefined ? { pactSlot } : {}), holding: spellsNow.holding, markKnown: markOf(heldAll, attacker.id) !== undefined, trueStrike: knowsTrue, shillelagh, casterLevel: sheet.casting?.level, fighting: !!turn } as const;
  // Where nobody was asked what goes with it, a blow told in words or struck by the app, what is free goes by itself (docs/rulebook.md R216).
  const usedNow = turn ? hits.used(attacker.id) : [];
  const offers = strikeTicks(theirs?.cls ?? null, theirs?.state.on ?? [], how, strikeScene);
  const asked = Array.isArray(r.extras) ? ticks.filter((t) => !t.startsWith(OWN)) : freeTicks(offers.filter((t) => !usedNow.includes(t.id)));
  // What is once a turn stays once a turn, and a Reckless Attack is decided with the first attack of a turn.
  const allowed = heldTicks(asked, {
    fighting: !!turn,
    // A blow struck back, or at someone who turns to run, is no attack of their own turn, so nothing is decided with it.
    mine: back ? false : (turn?.mine ?? true),
    attacked: turn?.left.attacked ?? false,
    used: usedNow,
    reckless: !!turn && hits.reckless.has(attacker.id),
    strength,
    raging: levelIn(theirs?.cls, "barbarian") > 0 && (theirs?.state.on ?? []).includes("rage"),
    berserk: offers.some((t) => t.id === "frenzy"),
    known: strengthKnown(sheet, onSheet),
  });
  // A Monk's Empowered Strikes change the type of the attack's own damage; everything else only adds to it.
  // equipment/weapons/properties/light and mastery-properties/cleave: "don't add your ability modifier to that damage unless that modifier is negative".
  const barely = paid.spends ? barelyWhy(paid.spends, JSON.stringify(sheet.character ?? {}).includes('"two-weapon-fighting"') || (isCrossbow(onSheet) && ownBolts(classStateOf(sheet), "adds") !== "")) : "";
  // A blow that adds no ability modifier to its damage adds none of the spell's either.
  const dealtBy = barely ? spelled.damage.map((d, i) => (i === 0 ? { ...d, plus: d.plus - Math.max(0, Math.min(d.plus, swung ?? modifier)) } : d)) : spelled.damage;
  const withTicks = (ticks: readonly string[]) => {
    const strike = strikeOf(theirs?.cls ?? null, theirs?.state.on ?? [], ticks, strikeScene);
    const ownDamage = strike.kind ? dealtBy.map((d) => ({ ...d, kind: strike.kind! })) : dealtBy;
    // spells/spell-descriptions/divine-favor: "your attacks with weapons deal an extra 1d4 Radiant damage on a hit".
    return { strike, ownDamage, attack: { ...onSheet, bonus: spelled.bonus + strike.toHit, damage: [...ownDamage, ...strike.damage, ...(mark ? [mark.damage] : []), ...(favored ? [DIVINE_FAVOR] : []), ...charges.map((c) => ({ count: c.count, sides: c.sides, plus: 0, kind: c.kind as DamageType })), ...(wither ? [WITHERS] : []), ...(larger ? [{ count: 1, sides: SIZE_DIE, plus: 0, kind: strike.kind ?? onSheet.damage[0]?.kind ?? "" }] : [])] } };
  };
  let ticked = allowed.ticks;
  let { strike, ownDamage, attack } = withTicks(ticked);
  const aimed: AttackInput = {
    ...PLAIN_ATTACK,
    how,
    // A blow by hand is struck from beside them unless the player says it reached farther; a shot is not.
    close: aim ? aim.close : how === "ranged" && stance.near.get(attacker.id)?.has(target.id) ? true : typeof r.close === "boolean" ? r.close : how === "melee",
    longRange: aim ? aim.longRange : r.longRange === true,
    crowded: (!aim && r.crowded === true) || (how === "ranged" && pressedBy(world, storyId, stance, attacker.id)),
    closeFree: getSetting(world).shotsFree === true,
    cover,
    advantage: r.advantage === true || lean.better.length > 0 || wild.length > 0,
    disadvantage: r.disadvantage === true || lean.worse.length > 0 || weak.length > 0,
    fearOutOfSight: r.fearOutOfSight === true,
    // Whoever holds them is known when a line of the fight says so; a card alone does not say who it is.
    onGrappler: grips.length > 0 ? grips.every((g) => g.by === target.id) : r.onGrappler === true,
    knockOut: r.knockOut === true,
  };
  // What of a shot a feat of the world's own passes by (docs/rulebook.md R189).
  const { input, why: unheeded } = ownShot(classStateOf(sheet), aimed, { ranged: how === "ranged", weapon: isRangedWeapon(onSheet), crossbow: isCrossbow(onSheet) });
  const names = (personId: number): string[] => countedConditions(world, storyId, personId).map((c) => c.name);
  /** Laid down by Topple, until their own turn begins. */
  const down = (personId: number): string[] => (stance.prone.has(personId) && !names(personId).some((n) => /^prone$/i.test(n.trim())) ? ["Prone"] : []);
  const plainly = plainNow(world, storyId, target.id);
  // Who sees whom where a spell's area is Heavily Obscured (docs/rulebook.md R116). A blow by hand is struck from
  // within reach, which is as far as the shortest Blindsight sees.
  const within = how === "melee" || input.close;
  const blindTo = unseenNow(world, storyId, attacker.id, target.id, { close: within });
  const blindOf = unseenNow(world, storyId, target.id, attacker.id, { close: within });
  const planned = () => {
    const made = planAttack(attack, conditionsFor([...names(attacker.id), ...down(attacker.id)], own), conditionsFor([...names(target.id), ...down(target.id)], before), targetVitals.ac, input, {
      features: sheet.features,
      targetFeatures: sheetIn(world, storyId, target.id).features,
      untrained: hindersOf(sheet).untrained,
      ...(wield.heavy ? { heavy: wield.heavy } : {}),
      ...(aim?.drags ? { drags: aim.drags } : {}),
      ...(strike.advantage || mark?.advantage ? { advantage: strike.advantage ?? mark!.advantage! } : {}),
      ...(strike.forgo ? { forgo: true } : {}),
      ...(plainly ? { plain: plainly } : {}),
      ...(blindTo ? { unseenTarget: unseenTargetWhy(attacker.name, target.name, blindTo) } : {}),
      ...(blindOf ? { unseenAttacker: unseenAttackerWhy(attacker.name, target.name, blindOf) } : {}),
    });
    evenOut(world, storyId, attacker.id, made);
    made.because.push(...unheeded);
    // A Goblin Boss's Redirect Attack: the roll was made before this one was its target (docs/rulebook.md R232).
    for (const a of opts.again?.answers ?? []) {
      if (!a.meant) continue;
      made.mode = a.meant.mode;
      made.because.push(meantWhy(a));
    }
    return made;
  };
  let plan = planned();
  // A Sneak Attack needs Advantage, or an ally beside the target and no Disadvantage (src/shared/rulebook-sneak.ts; docs/rulebook.md R216).
  const noSneak = ticked.includes(SNEAK) ? sneakWhy(plan.mode, turn ? allyBeside(world, storyId, stance, attacker.id, target.id) : undefined, target.name) : "";
  if (noSneak) {
    ticked = ticked.filter((t) => t !== SNEAK && !t.startsWith("cunning-"));
    allowed.why.push(noSneak);
    ({ strike, ownDamage, attack } = withTicks(ticked));
    plan = planned();
  }
  if (plan.cannot) throw new UserError(plan.cannot, 409);
  // In somebody's body they strike with it, for as long as it can move (docs/rulebook.md R276).
  const limp = limpWhy(world, storyId, attacker.id);
  if (limp) throw new UserError(limp, 409);
  // On another plane, or behind a sphere nothing passes through (docs/rulebook.md R172).
  mustReach(world, storyId, attacker, target);
  if (aim?.problem && !close) throw new UserError(aim.problem, 409);
  // With no map, a blow by hand gets no higher or lower than its reach (docs/rulebook.md R159).
  if (!aim && !close && how === "melee") {
    const why = tooHigh(lastingNow(world, storyId), attacker.id, target, reachFeet(attack.span));
    if (why) throw new UserError(why, 409);
  }
  // equipment/weapons/mastery-properties/cleave: "against a second creature within 5 feet of the first".
  if (aim && paid.spends?.costs.includes("cleave")) {
    const board = boardNow(world, storyId)!;
    const [first, second] = [standOf(board, turn?.left.cleave?.targetId ?? 0), standOf(board, target.id)];
    if (first && second && feetApart(first, second) > 5) throw new UserError(`Cleave is for somebody within 5 feet of the one it hit, and ${target.name} is farther off.`, 409);
  }
  // rules-glossary/rules-definitions/restrained-condition: "Your Speed is 0 and can't increase." With a Speed of 0
  // nobody walks up to strike (docs/rulebook.md R106): in a fight a blow by hand is for whoever is within their reach
  // already, which the app knows from the blows struck and the moves told. A blow outside their turn answers
  // somebody who is there, and one said to strike from farther off is the player's word for where they stand. It
  // comes after what the attack itself refuses, so that someone who cannot act at all is told that first.
  if (!aim && turn && !back && madeHow === "melee" && r.close !== false && clung?.personId !== target.id && !stance.near.get(attacker.id)?.has(target.id) && vitalsNow(world, storyId, attacker.id).speed <= 0) {
    const near = [...(stance.near.get(attacker.id) ?? [])].filter((id) => here.includes(id)).map((id) => world.getPerson(id)?.name ?? "").filter(Boolean);
    throw new UserError(cannotWalkUp(attacker.name, target.name, near), 409);
  }
  // rules-glossary/rules-definitions/difficult-terrain: "every foot of movement in that space costs 1 extra foot." Whoever
  // stands in a spell's area that stays walks up to nobody from inside it for nothing (docs/rulebook.md R107): they
  // get out first, which the fight's screen has a button for, or strike who is within their reach already.
  // In an area around its caster they walk up to the caster, and to whoever else is in it, without leaving it
  // (docs/rulebook.md R113).
  const inside =
    !aim && turn && !back && madeHow === "melee" && r.close !== false && !stance.near.get(attacker.id)?.has(target.id) && !reachInside(world, storyId, attacker.id).has(target.id)
      ? standsIn(lastingNow(world, storyId), attacker.id).find((g) => g.out !== undefined)
      : undefined;
  if (inside) throw new UserError(walkFirst(attacker.name, target.name, inside.source, inside.out ?? 0), 409);
  // spells/spell-descriptions/sanctuary: "any creature who targets the warded creature with an attack roll or a
  // damaging spell must succeed on a Wisdom saving throw or either choose a new target or lose the attack or spell".
  // It is rolled before anything of the attack is: one that fails is the whole line, at what the attack costs, and
  // the same attack at somebody else next costs nothing more (docs/rulebook.md R102).
  const ward = wardOn(world, storyId, target.id);
  if (ward) {
    const saved = wardSave(world, storyId, attacker, ward);
    if (!saved.check.success) {
      const out = turnedAttack(saved, { personId: attacker.id, who: attacker.name, targetId: target.id, target: target.name, source: ward.source, by: ward.by, kind: "attack", name: onSheet.name }, paid);
      return { roll: out.roll, text: `${chance || opts.lashes ? `${chance || opts.lashes} ` : ""}${out.text}`, sceneId: scene.id, drawn: diceSoFar().map((d): [number, number] => [d.sides, d.n]) };
    }
    plan.because.push(passedWhy(ward.source, saved, target.name));
  }
  if (paid.spends && paid.spends.costs.length === 0 && turn && reaimed(turn.left, "attack", onSheet.name, [target.id])) plan.because.push(`It is the attack that was turned from somebody else, made at ${target.name} instead: nothing more of the turn.`);
  // Bless and Bane: a d4 on the attack roll, or off it (docs/rulebook.md R64).
  const d4 = d4sNow(world, storyId, attacker.id, (sides) => dieOf(attacker.id, sides), { kind: "attack", target: target.id });
  plan.bonus += d4.plus;
  plan.because.push(...d4.because);
  if (fallen) plan.because.push(pickedUpWhy(attacker.name, fallen.word ?? onSheet.name));
  if (grounded) plan.because.push(picksWhy(attacker.name, grounded.word!));
  // classes/barbarian/barbarian-class-features/level-13-improved-brutal-strike, Sundering Blow, left on whoever is
  // attacked: "the next attack roll made by another creature against the target gains a +5 bonus to the roll".
  const sundered = lastingPlus(lastingHere, attacker.id, target.id, target.name);
  if (sundered) {
    plan.bonus += sundered.amount;
    plan.because.push(sundered.why);
  }
  // A Bard's Cutting Words: "subtract the number rolled from the creature's roll".
  const answers = opts.again?.answers ?? [];
  for (const a of answers) {
    if (a.off) {
      plan.penalty += a.off;
      plan.because.push(`${a.name}: ${a.off} comes off the attack roll.`);
    }
    if (a.guard) {
      plan.ac += a.guard;
      plan.because.push(`${a.name}: ${a.guard} more Armor Class against this attack.`);
    }
    if (a.die) plan.because.push(`${a.name}: the die was thrown again, and is a ${a.die}.`);
  }

  const thrown = attackFor(world, storyId, attacker.id, plan);
  // What of a subclass of the world's own goes with it. Something for a miss is thrown only when it could still turn the miss into a hit.
  const riders: Rider[] = riposte ? [riposte] : [];
  const ownWhy: string[] = [];
  let helped = 0;
  if (purse && !thrown.hit) {
    const { riders: helps, why } = ridersOf(purse.cls, purse.purse, scene_, ticks, ["miss"]);
    ownWhy.push(...why);
    for (const h of helps) {
      if (h.x.sure && !thrown.hit) {
        thrown.hit = true;
        riders.push(h);
        ownWhy.push(`${h.name}: the miss is a hit.`);
        continue;
      }
      // A 1 on the die misses whatever is added to it.
      if (thrown.used === 1) continue;
      const most = h.dice ? h.dice.count * h.dice.sides + h.dice.plus : 0;
      if (thrown.hit) break;
      if (thrown.total + most < plan.ac) {
        ownWhy.push(`${h.name} was kept: ${most} more would not have been enough.`);
        continue;
      }
      const dice = Array.from({ length: h.dice!.count }, () => dieOf(attacker.id, h.dice!.sides));
      const more = dice.reduce((a, b) => a + b, 0) + h.dice!.plus;
      thrown.total += more;
      helped += more;
      thrown.hit = thrown.total >= plan.ac;
      riders.push(h);
      ownWhy.push(`${h.name}: ${diceShape(h.dice!)}, ${more} more on the roll, ${thrown.total} against ${plan.ac}.`);
    }
  }
  // spells/spell-descriptions/mirror-image: "Each time a creature hits you with an attack roll during the spell's
  // duration, roll a d6 for each of your remaining duplicates. If any of the d6s rolls a 3 or higher, one of the
  // duplicates is hit instead of you, and the duplicate is destroyed. The duplicates otherwise ignore all other
  // damage and effects." Thrown as soon as the roll is a hit, before anything a hit does and before a Reaction can
  // answer it. Struck, the line does nothing a hit does, and nothing a miss sets off either (docs/rulebook.md R103).
  const duplicates = thrown.hit ? imageOn(world, storyId, target.id) : undefined;
  let image: ImageThrown | undefined;
  if (duplicates) {
    const how = unfooled(world, storyId, attacker.id);
    if (how) ownWhy.push(unfooledWhy(duplicates.source, attacker.name, how));
    else {
      image = imageThrow(duplicates, target);
      ownWhy.push(image.why);
      if (image.struck) {
        thrown.hit = false;
        thrown.crit = false;
      }
    }
  }
  const mirrored = image?.struck === true;
  let baseKind = ownDamage[0]?.kind ?? "";
  const waiting = lastingNow(world, storyId).filter((g) => g.dice && ((g.what === "feinted" && g.by === attacker.id && g.personId === target.id) || (g.what === "more" && g.personId === attacker.id && how === "melee")));
  const ownDice: DamagePart[] = [];
  /** What a Critical Hit adds, of which no die is doubled. */
  const critDice: DamagePart[] = [];
  /** What a stat block's attack deals in place of its first damage. */
  let instead: DamagePart | undefined;
  /** Whether they ran at whoever is hit, and that one is not too large for what follows. */
  const charged = (c: { feet: number; size: CreatureSize }): boolean => riderHolds({ is: "charge", feet: c.feet }, riding) === true && sizesOver(sizedSheet(world, storyId, target.id), { size: c.size }) <= 0;
  if (thrown.hit) {
    if (purse) {
      const spare = riders.some((x) => x.spared);
      const left = { ...purse.purse.left };
      for (const x of riders) if (x.cost) left[x.cost.id] = (left[x.cost.id] ?? 0) - x.cost.by;
      const { riders: more, why } = ridersOf(purse.cls, { ...purse.purse, left, ...(spare ? { spared: true } : {}) }, { ...scene_, ticked, deals: baseKind, crit: thrown.crit }, ticks, ["hit"], riders.flatMap((x) => (x.x.group ? [x.x.group] : [])));
      // What goes with the attack is of its own type, or of the one a tick turned it into.
      baseKind = more.find((x) => x.x.as && x.kind)?.kind || baseKind;
      riders.push(...more);
      ownWhy.push(...why);
    }
    for (const x of riders) {
      if (x.x.when === "miss") continue;
      const die = ownDamage[0];
      const parts: DamagePart[] = x.x.die ? (die && die.count > 0 ? [{ count: 1, sides: die.sides, plus: 0, kind: baseKind }] : []) : riderDamage(x, baseKind);
      (x.x.crit ? critDice : ownDice).push(...parts);
      if (parts.length > 0) ownWhy.push(`${x.name}: ${diceShape(parts[0]!)} more damage.`);
    }
    riding.advantage = plan.mode === "advantage";
    for (const { does } of parts) {
      if (does?.does === "more" && riderHolds(does.if, riding)) {
        ownDice.push(does.dice);
        ownWhy.push(`${riderWhy(does.if, attacker.name, target.name)}: ${partWords(does.dice)} damage more.`);
      }
      if (does?.does === "instead" && riderHolds(does.if, riding)) {
        // What a spell adds to the attack's own damage is added to this as well.
        instead = { ...does.dice, plus: does.dice.plus + (ownDamage[0]?.plus ?? 0) - (onSheet.damage[0]?.plus ?? 0) };
        ownWhy.push(`${riderWhy(does.if, attacker.name, target.name)}: ${partWords(does.dice)} damage in place of ${onSheet.damage[0] ? partWords(onSheet.damage[0]) : "its own"}.`);
      }
      if (does?.does === "charge" && does.dice && charged(does)) {
        ownDice.push(does.dice);
        ownWhy.push(`${riderWhy({ is: "charge", feet: does.feet }, attacker.name, target.name)}: ${partWords(does.dice)} damage more.`);
      }
    }
    for (const g of waiting) {
      ownDice.push({ ...g.dice!, kind: baseKind });
      ownWhy.push(`${g.source}: ${diceShape(g.dice!)} more damage.`);
    }
    if (opts.ordered) {
      ownDice.push({ ...opts.ordered.dice, kind: baseKind });
      ownWhy.push(`${opts.ordered.source}: ${diceShape(opts.ordered.dice)} more damage.`);
    }
  }
  const turnsTo = thrown.hit ? riders.find((x) => x.x.as && x.kind)?.kind : undefined;
  // classes/warlock/eldritch-invocation-options/investment-of-the-chain-master: "Whenever the familiar deals
  // Bludgeoning, Piercing, or Slashing damage, you can make it deal Necrotic or Radiant damage instead."
  const chainTo = chain?.invested ? chainKind(chainAsk) : undefined;
  if (chain?.has && !chain.invested && chainKind(chainAsk)) throw new UserError(castAgain(chain.holder.name, attacker.name), 409);
  const chainDid = chainTo !== undefined && thrown.hit && attack.damage.some((d) => chainTurns(d.kind));
  if (chainPaid) ownWhy.push(chainPaid.why);
  if (chainDid) ownWhy.push(chainTurned(chainTo));
  if (instead) attack = { ...attack, damage: attack.damage.map((d, i) => (i === 0 ? { ...instead!, kind: strike.kind ?? instead!.kind } : d)) };
  const plain = chainDid ? attack.damage.map((d) => (chainTurns(d.kind) ? { ...d, kind: chainTo } : d)) : turnsTo ? attack.damage.map((d, i) => (i < ownDamage.length ? { ...d, kind: turnsTo } : d)) : attack.damage;
  const throwDie = (sides: number): number => dieOf(attacker.id, sides);
  // A feat of the world's own can have a 1 on an Unarmed Strike's own dice thrown again.
  const redo = onSheet.name === UNARMED ? ownRethrows(classStateOf(sheet), "unarmed") : "";
  let redone = 0;
  let rolled = thrown.hit ? [...rollDamage(plain, thrown.crit, redo ? rethrown(throwDie, () => (redone += 1)) : throwDie), ...rollDamage(ownDice, thrown.crit, throwDie), ...rollDamage(critDice, false, throwDie)] : [];
  if (redone > 0) ownWhy.push(rethrownWhy(redo, redone));
  // What a feat does to the weapon's own dice, the first on the sheet's attack: Savage Attacker rolls them twice, once a turn, and
  // Great Weapon Fighting counts a 1 or a 2 as 3. A die that a class feature or a spell adds is not the weapon's.
  const feats = featsOf(sheet);
  const featsDone: string[] = [];
  const featWhy: string[] = [];
  const first = onSheet.damage.length > 0 ? rolled[0] : undefined;
  if (first && first.dice.length > 0) {
    const great = feats.includes(GREAT) && twoHands(onSheet, how);
    const raise = (r: (typeof rolled)[number]) => (great ? greatWeapon(r) : { rolled: r, raised: 0 });
    let kept = raise(first);
    if (feats.includes(SAVAGE) && weaponOf(onSheet) && !(turn && hits.used(attacker.id).includes(SAVAGE))) {
      const again = raise(rollDamage([attack.damage[0]!], thrown.crit, (sides) => dieOf(attacker.id, sides))[0]!);
      const better = savage(kept.rolled, again.rolled);
      if (better.rolled === again.rolled) kept = again;
      featWhy.push(better.why);
      featsDone.push(SAVAGE);
    }
    if (kept.raised > 0) {
      featWhy.push(greatWhy(kept.raised));
      featsDone.push(GREAT);
    }
    rolled = [kept.rolled, ...rolled.slice(1)];
  }
  // A feat's: the die that fell the farthest short of its average is thrown again. With none short, nothing is used up.
  const redoAt = thrown.hit ? riders.findIndex((x) => x.x.redo) : -1;
  if (redoAt >= 0) {
    const short = rolled.flatMap((d, lot) => d.dice.map((n, at) => ({ lot, at, n, sides: d.sides, by: (d.sides + 1) / 2 - n }))).sort((a, b) => b.by - a.by)[0];
    if (short && short.by > 0) {
      const n = throwDie(short.sides);
      rolled = rolled.map((d, lot) => {
        if (lot !== short.lot) return d;
        const dice = d.dice.map((x, at) => (at === short.at ? n : x));
        return { ...d, dice, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + d.plus) };
      });
      ownWhy.push(`${riders[redoAt]!.name}: a ${short.n} on a d${short.sides} is thrown again, and shows ${n}.`);
    } else riders.splice(redoAt, 1);
  }
  // A boon's: a 20 on the die, and the raised score is extra damage of the attack's own type, no die of it (docs/rulebook.md R187).
  const fury = thrown.hit && thrown.used === 20 ? ownFury(classStateOf(sheet)) : undefined;
  if (fury) {
    rolled = [...rolled, { kind: rolled[0]?.kind ?? baseKind, dice: [], sides: 0, plus: fury.plus, total: fury.plus }];
    ownWhy.push(`${fury.feature}: a 20 on the die, ${fury.plus} more damage.`);
  }
  // The d8 is thrown once for the whole damage roll of the blow, and is theirs to throw. A Critical Hit doubles the
  // attack's damage dice, and this is none of them. "A fixed damage amount that doesn't use a roll"
  // (playing-the-game/damage-and-healing/damage-rolls) is no damage roll, and nothing comes off it.
  if (enfeebled && rolled.some((d) => d.dice.length > 0)) {
    const off = dieOf(attacker.id, feebleDie(enfeebled));
    rolled = lessDamage(rolled, off);
    ownWhy.push(feebleDamageWhy(enfeebled, off));
  }
  if (thrown.hit && wither) ownWhy.push(witherWhy(wither.source));
  if (thrown.hit && larger) ownWhy.push(largerWhy(larger.source));
  // spells/spell-descriptions/enlarge-reduce: "deal 1d4 less damage on a hit (this can't reduce the damage below 1)".
  if (smaller && rolled.length > 0) {
    const all = rolled.reduce((n, d) => n + d.total, 0);
    const off = dieOf(attacker.id, SIZE_DIE);
    rolled = lessDamage(rolled, Math.min(off, Math.max(0, all - 1)));
    ownWhy.push(smallerWhy(smaller.source, off));
  }
  // A Staggering Blow's Disadvantage is on the first saving throw the blow itself brings, once the blow has landed
  // on somebody who still stands: its Topple's, a subclass's, or the one to hold on to a spell (docs/rulebook.md R96).
  let staggerWaits = false;
  const withStagger = (lean: RollLean): RollLean => {
    if (!staggerWaits) return lean;
    staggerWaits = false;
    return { ...lean, worse: [...lean.worse, STAGGERED_WHY] };
  };
  // A saving throw that decides whether the whole blow is doubled comes before what it does is reckoned.
  const early = new Map<string, Saved>();
  for (const x of thrown.hit ? riders : []) {
    const saved = x.x.double ? savedAgainst(x, before) : null;
    if (!saved) continue;
    early.set(x.id, saved);
    if (saved.success) continue;
    rolled = rolled.map((d) => ({ ...d, total: d.total * 2 }));
    ownWhy.push(`${x.name}: the damage is doubled.`);
  }
  // "the rug can give it the Grappled condition (escape DC 13) instead of dealing damage": it does wherever it can
  // (docs/rulebook.md R222). Whoever is too large for it, or cannot be Grappled, takes the damage.
  const smothers = thrown.hit && turn ? parts.flatMap((p) => (p.does?.does === "smothers" ? [p.does] : []))[0] : undefined;
  const wraps = smothers && !runs && before.state === "up" && sizesOver(sizedSheet(world, storyId, target.id), { size: smothers.size }) <= 0 && !keptOff(world, storyId, target.id, "grappled", attacker.id) ? smothers : undefined;
  if (wraps) rolled = [];
  // The ticks that counted, kept with the line: what is once a turn is read back from them.
  const offered = offers.map((t) => t.id as string);
  const counted = [...new Set(ticked.map((t) => t.split(":")[0] ?? "").filter((t) => offered.includes(t)))]
    .filter((t) => thrown.hit || t === RECKLESS || t === "brutal-strike" || t === "true-strike")
    // Of a Brutal Strike's effects, the ones that go with it: one, or two from level 17.
    .filter((t) => !isBrutalTick(t) || (t === FOLLOW ? strike.brutal?.follow === true : strike.brutal?.effects.includes(t as BrutalId) === true));
  counted.push(...riders.map((x) => x.id));
  // A stat block's own words that the app sees to: "it has the Grappled condition (escape DC 13)", "it has the Prone condition".
  const asWords = parts.flatMap((p) => (p.does && riderPlayed(p.does, { fighting: turn !== null, map: ran !== undefined }) ? (p.does.does === "charge" && p.does.then && charged(p.does) ? [p.does.then] : []) : [p.words])).join(" ");
  const laid = thrown.hit && turn ? riderDone(asWords) : null;
  const made: AttackRoll = {
    personId: attacker.id,
    who: attacker.name,
    targetId: target.id,
    target: target.name,
    name: attack.name,
    how: plan.how,
    mode: plan.mode,
    dice: thrown.dice,
    bonus: plan.bonus + helped,
    penalty: plan.penalty,
    ac: plan.ac,
    hit: thrown.hit,
    crit: thrown.crit,
    because: [
      ...lean.better,
      ...wild,
      ...lean.worse,
      ...lean.notes,
      ...weak,
      ...plan.because.filter((b) => !(b === "Advantage, as asked." && r.advantage !== true) && !(b === "Disadvantage, as asked." && r.disadvantage !== true)),
      ...(barely ? [barely] : []),
      ...spellWhy,
      ...strike.hitWhy,
      ...thrown.notes,
      ...(thrown.hit ? strike.damageWhy : []),
      ...(thrown.hit && mark ? [mark.why] : []),
      ...(thrown.hit && favored ? ["Divine Favor: 1d4 Radiant damage more."] : []),
      ...(thrown.hit ? charges.map(chargeWhy) : []),
      ...featWhy,
      ...allowed.why,
      ...ownWhy,
      ...(wield.shot ? [shotWhy(wield.shot)] : []),
    ],
    ...(counted.length > 0 ? { extras: counted } : {}),
    ...(featsDone.length > 0 ? { feats: featsDone } : {}),
    damage: rolled,
    rider: thrown.hit ? (laid?.left ?? asWords) : "",
    ...(chance || opts.lashes ? { chance: chance || opts.lashes! } : {}),
    ...(wield.shot ? { shot: wield.shot.thing } : {}),
    ...(image?.image ? { image: image.image } : {}),
  };

  const step = critStep(paid.spends, thrown.crit, sheet.features);
  if (step) made.step = `Remarkable Athlete: ${attacker.name} can move half their Speed at once, and nobody gets an opening.`;

  let event: BookEvent | undefined;
  let stood: Stood | undefined;
  // The weapon's mastery property, for whoever has it.
  const swapped = canSwap(sheet) ? SWAPS.find((m) => m === r.mastery) : undefined;
  const theirMastery = masteryOf(sheet, onSheet);
  const mastery = theirMastery && (swapped ?? theirMastery);
  // equipment/weapons/mastery-properties/graze: on a miss, "damage to that creature equal to the ability modifier you used".
  const grazed = mastery === "Graze" && !thrown.hit && !mirrored && modifier > 0 && onSheet.damage[0] ? [{ sides: 0, kind: ownDamage[0]!.kind, plus: modifier, dice: [], total: modifier }] : [];
  const whole = thrown.hit ? rolled : grazed;
  // Uncanny Dodge halves a hit's damage and Deflect Attacks takes a number off it, before the target's defences.
  const less = thrown.hit && answers.some((a) => a.halve || a.less) ? lessenedBy(whole, answers) : undefined;
  const hurt = less ? less.parts : whole;
  if (less) made.because.push(...less.why);
  const lender = answers.find((a) => a.resist);
  if (lender && hurt.length > 0) made.because.push(`${lender.name}: ${target.name} has Resistance against this damage.`);
  /** What an amount of rolled damage does to them, as the line keeps it. */
  let easeDie: number | undefined;
  const worn = sheetIn(world, storyId, target.id);
  // What the hit's own words say of whoever it reduces to 0 Hit Points, and what it takes from a score of theirs: the
  // line of the damage says whether they die of it (docs/rulebook.md R219).
  const felled = thrown.hit && turn ? parts.flatMap((p) => (p.does?.does === "fells" ? [p.does] : []))[0] : undefined;
  const sapped = thrown.hit && turn ? parts.flatMap((p) => (p.does?.does === "weakens" ? [p.does] : []))[0] : undefined;
  const score = sapped ? worn.scores[sapped.ability] : 0;
  const lower = sapped ? Math.min(score, Array.from({ length: sapped.dice.count }, () => dieOf(attacker.id, sapped.dice.sides)).reduce((a, b) => a + b, 0)) : 0;
  const perishes = sapped !== undefined && lower >= score;
  /** What of it they took of one type, for a hit that goes by that (a Clay Golem's Acid). */
  let tookOf: (kind: string) => number = () => 0;
  const firm: Firm = {};
  const struck = (all: readonly DamageRolled[]): { event: BookEvent; stood: Stood } => {
    const soaked = ownSoaks(classStateOf(worn), hindersOf(worn).heavy !== "", all);
    const rolls = soaked.rolls;
    // A Warlock's Reaction for their familiar: "to grant it Resistance against that damage". A Resistance it has already is not had twice.
    // Damage with no type on the sheet is halved here, since no defence is read for it.
    const lent = lender !== undefined;
    const through_ = pierced(classStateOf(sheet), lent ? { ...targetVitals, resist: [...new Set([...targetVitals.resist, ...rolls.flatMap((d) => (d.kind === "" ? [] : [d.kind]))])] } : targetVitals, rolls.map((d) => d.kind));
    const through = damageTaken(lent ? rolls.map((d) => (d.kind === "" ? { ...d, total: Math.floor(d.total / 2) } : d)) : rolls, through_.v);
    // A Resistance held on them takes 1d4 off, once a turn (heldon.ts).
    const ease = easeNow(world, storyId, target, rolls, through.taken, easeDie);
    easeDie = ease.die ?? easeDie;
    tookOf = (kind) => damageTaken(rolls.filter((d) => d.kind === kind), through_.v).taken;
    const dealt = lent ? rolls.reduce((n, d) => n + d.total, 0) : through.dealt;
    const taken = ease.taken;
    const because = [...(soaked.why ? [soaked.why] : []), ...(through_.why ? [through_.why] : []), ...through.because, ...ease.because];
    const kinds = new Set(rolls.map((d) => d.kind));
    const made: BookEvent = {
      type: "damage",
      personId: target.id,
      who: target.name,
      amount: dealt,
      // Damage of more than one type has no one name; each type was taken through their defences by itself.
      kind: kinds.size === 1 ? rolls[0]!.kind : "",
      taken,
      crit: thrown.crit,
      knockOut: plan.knockOut,
      max,
      fate: fateOf(world, storyId, target.id),
      because,
      ...(felled ? { at0: felled.at0, ...("gone" in felled && felled.gone ? { gone: felled.gone } : {}) } : {}),
      ...(perishes ? { spent: true as const } : {}),
      ...endureOf(world, storyId, target.id),
      ...(ease.eased > 0 ? { eased: ease.eased } : {}),
    };
    // What their own Traits make of it (traits.ts).
    const event = bodily(world, storyId, target, before, made, rolls, firm);
    return { event, stood: { before, after: applyEvent(before, event), max } };
  };
  if (hurt.length > 0) ({ event, stood } = struck(hurt));
  // A Goliath's gift goes with a hit that did damage.
  let gift: GiftDone | undefined;
  const wants = ticked.includes(GIANT) ? giftReady(world, storyId, attacker.id) : null;
  if (wants && thrown.hit && stood && event?.type === "damage" && event.taken > 0) {
    const idle = giftIdle(world, wants, target, { up: stood.after.state === "up", prone: [...names(target.id), ...down(target.id)].some((n) => bookCondition(n)?.key === "prone") });
    if (idle) made.because.push(idle);
    else {
      gift = giftDone(wants, attacker, target);
      const more = giftDamage(wants, thrown.crit, (sides) => dieOf(attacker.id, sides));
      if (more.length > 0) {
        rolled.push(...more);
        ({ event, stood } = struck(less ? lessenedBy(rolled, answers).parts : rolled));
      }
    }
  }

  const dealtAny = event?.type === "damage" && event.taken > 0;
  const stands = (stood?.after ?? before).state === "up";
  // classes/barbarian/barbarian-class-features/level-9-brutal-strike: "and you can cause one Brutal Strike effect of
  // your choice". Nothing of it is done to somebody the blow took from their feet.
  const brutal = thrown.hit && stands ? strike.brutal : undefined;
  staggerWaits = brutal?.effects.includes(STAGGERING) === true;
  const did = mastery ? masteryDone(mastery, { hit: thrown.hit, how, dealt: dealtAny, stands, grazed: grazed.length > 0 }) : undefined;
  if (did) made.mastery = did;

  /** What the mastery came to, or nothing when it had nothing to do. Nobody who is down is pushed, sapped or toppled. */
  function masteryDone(name: Mastery, at: { hit: boolean; how: string; dealt: boolean; stands: boolean; grazed: boolean }): MasteryDone | undefined {
    if (name === "Graze") return at.grazed ? { name, says: `Graze: even the miss catches ${target!.name}.` } : undefined;
    if (name === "Cleave") return at.hit && at.how === "melee" && paid.spends && !paid.spends.costs.includes("cleave") ? { name, says: "" } : undefined;
    if (!at.hit || !at.stands || name === "Nick") return undefined;
    // equipment/weapons/mastery-properties/push: "if it is Large or smaller".
    if (name === "Push" && !largeOrSmaller(sheetIn(world, storyId, target!.id))) return undefined;
    // And where no hunting trap has them on its chain (docs/rulebook.md R238).
    if (name === "Push" && chained(lastingNow(world, storyId), target!.id)) return undefined;
    if (name === "Push") return { name, says: `Push: ${target!.name} is driven 10 feet back.` };
    if (name === "Sap") return { name, says: `Sap: ${target!.name} has Disadvantage on their next attack.` };
    if (name === "Topple") {
      // Whoever cannot be Prone makes no saving throw: there is nothing for it to decide (docs/rulebook.md R115).
      const off = keptOff(world, storyId, target!.id, "prone");
      if (off) return { name, says: `Topple: ${keptOffWhy(target!.name, "prone", off)}` };
      const dc = 8 + modifier + sheet.proficiency;
      const check = planCheck(sheetIn(world, storyId, target!.id), conditionsFor([...names(target!.id)], stood?.after ?? before), {
        kind: "save",
        raging: usesNow(world, storyId, target!.id)?.state.on.includes("rage") ?? false,
        ability: "con",
        skill: "",
        lean: withStagger(rollLean(world, storyId, target!.id, { kind: "save", ability: "con", against: ["prone"] })),
        advantage: false,
        disadvantage: false,
        needsSight: false,
        needsHearing: false,
        fearOutOfSight: false,
      });
      if (!check.fails) check.extra += d4sNow(world, storyId, target!.id, (sides) => dieOf(target!.id, sides)).plus;
      evenOut(world, storyId, target!.id, check);
      const fell = checkFor(world, storyId, target!.id, check, dc, { kind: "save", ability: "con" });
      const save = { dc, dice: fell.dice, bonus: check.modifier + check.proficiency + check.extra - check.penalty, success: fell.success };
      return { name, save, says: fell.success ? `Topple: ${target!.name} keeps their feet.` : `Topple: ${target!.name} is knocked to the ground.` };
    }
    if (!at.dealt) return undefined;
    if (name === "Slow") return { name, says: `Slow: ${target!.name} has 10 feet less Speed until ${attacker!.name}'s next turn.` };
    return { name, says: `Vex: ${attacker!.name} has Advantage on the next attack against ${target!.name}.` };
  }

  // What a subclass of the world's own does to whoever was hit: a saving throw, and what follows from it.
  const gives: Given[] = [];
  const lifts: Lift[] = [];
  if (fallen) gives.push({ ...fallen, amount: 1, passed: true });
  if (grounded) lifts.push(pickedUp(grounded));
  // A duplicate that was destroyed: the ones that are left, or the spell's end with the last.
  if (mirrored && duplicates) {
    const kept = imageKept(duplicates, image!.left);
    gives.push(...kept.gives);
    lifts.push(...kept.lifts);
  }
  // classes/warlock/eldritch-invocation-options/eldritch-smite: "and you can give the target the Prone condition if it is Huge or smaller".
  const smote = thrown.hit && strike.smite && counted.includes(SMITE) ? strike.smite : undefined;
  // classes/warlock/eldritch-invocation-options/lifedrinker: "and you can expend one of your Hit Point Dice to roll it and regain a
  // number of Hit Points equal to the roll plus your Constitution modifier (minimum of 1 Hit Point)". The die is spent on the
  // hit's own line, as a use of theirs beside the attack, so what it gave back is read from the story like any other healing.
  let drank: UseRoll | undefined;
  let drankSays = "";
  if (thrown.hit && strike.drink && hitPointDice && dicePool && counted.includes(LIFEDRINKER) && counted.includes(LIFEDRINKER_HEAL)) {
    const ownMax = vitalsNow(world, storyId, attacker.id).hpMax;
    const own = standingNow(world, storyId, attacker.id);
    if (own.hp >= ownMax) made.because.push(`Lifedrinker: ${attacker.name} is at their Hit Point maximum, and no Hit Point Die is spent.`);
    else {
      const con = abilityModifier(selfIn(world, storyId, attacker.id).scores.con);
      const die = dieOf(attacker.id, dicePool.die);
      const amount = hitDieHeals(die, con);
      const healed: BookEvent = mending(world, storyId, attacker, amount, ownMax);
      const healedStood: Stood = { before: own, after: applyEvent(own, healed), max: ownMax };
      const note = `Lifedrinker: a Hit Point Die is spent. 1d${dicePool.die}: ${die}${con === 0 ? "" : con > 0 ? ` + ${con}` : ` \u2212 ${Math.abs(con)}`}${amount !== die ? ` = ${amount}` : ""} Hit Points regained. ${hitDice - 1} of ${hitPointDice.count} Hit Point Dice left.`;
      made.because.push(note);
      drank = { personId: attacker.id, who: attacker.name, action: LIFEDRINKER, name: "Lifedrinker", spent: [], hitDice: 1, dice: [die], sides: dicePool.die, plus: con, total: amount, results: [{ book: healed, stood: healedStood }], notes: [note] };
      drankSays = `${attacker.name} draws strength out of the blow. ${eventLine(healed, healedStood)}`;
    }
  }
  // In a fight the fall is kept like any other the app lays on someone; outside one it is told, as a Topple is.
  const upright = turn ? undefined : keptOff(world, storyId, target.id, "prone");
  const fell = !smote?.prone ? "" : turn ? layOn({ what: "prone", size: "huge" }) : stands && sizesOver(sizedSheet(world, storyId, target.id), { size: "huge" }) <= 0 ? (upright ? keptOffWhy(target.name, "prone", upright) : `${target.name} is knocked to the ground.`) : "";
  const away: Apart[] = [];
  // Who will rise out of whom they killed is on the line, and not in its words (docs/rulebook.md R273).
  const rises: Rising[] = [];
  const riderSays = [laid ? layOn(laid.does) : "", ...(thrown.hit ? parts.map((p) => (p.does && (turn || p.does.does === "eats" || p.does.does === "curses") ? bears(p.does) : "")) : []), fell].filter((x) => x !== "").join(" ");
  // What the thing it struck does to the weapon, and to whoever came that near (a Gray Ooze, a Black Pudding).
  const skin = (id: "corrosive" | "stinging"): boolean => thrown.hit && hasFeature(worn.features, id);
  const metal = skin("corrosive") && dealtAny && !wield.shot ? eatable(onSheet, honedOn(lastingHere, attacker.id, onSheet) > 0) : undefined;
  const pits = metal ? eats(world, attacker, metal, lastingHere, target.id, CORROSIVE) : undefined;
  if (pits) gives.push(pits.given);
  if (skin("stinging") && how === "melee") gives.push(stings(attacker, target.id));
  // And what sticks to whoever lays a hand on it (docs/rulebook.md R274).
  const stuck = turn && thrown.hit && how === "melee" && !weaponOf(onSheet) ? stuckBy(world, storyId, attacker, target) : undefined;
  if (stuck) gives.push(stuck);
  const dissolved = skin("corrosive") && dealtAny && wield.shot !== undefined && !isMagic({ name: wield.shot.thing });
  if (dissolved) made.shotGone = true;
  const laysSays = [riderSays, pits?.says ?? "", dissolved ? shotGoneSays(target.name) : "", stuck ? sticksSays(attacker.name, target.name) : ""].filter((x) => x !== "").join(" ");
  if (laysSays) made.lays = laysSays;
  const done: OwnDone["done"] = [];
  for (const x of riders) {
    const says: string[] = [];
    let save: OwnDone["done"][number]["save"];
    const reaches = thrown.hit && stands && !(x.x.large && !largeOrSmaller(sheetIn(world, storyId, target.id))) && !(x.x.near && sizesOver(sizedSheet(world, storyId, target.id), sizedSheet(world, storyId, attacker.id)) > 1);
    if (thrown.hit && (x.x.large || x.x.near) && stands && !reaches) says.push(`${target.name} is too large for it.`);
    if (x.x.save && reaches && purse) {
      save = early.get(x.id) ?? savedAgainst(x, stood?.after ?? before)!;
      says.push(`${target.name} ${save.success ? x.x.save.pass : x.x.save.fail}.`);
    }
    if (reaches && !(x.x.save && save?.success !== false)) {
      if (x.x.line) says.push(x.x.line.replaceAll("{who}", attacker.name).replaceAll("{target}", target.name));
      if (x.x.away && x.x.away !== "self") away.push(...awayOf(x.x.away, attacker.id, target.id));
    }
    if (x.x.grabs && reaches) says.push(gripOn());
    if (thrown.hit && x.x.away === "self") away.push(...awayOf("self", attacker.id, target.id));
    for (const g of x.x.gives ?? []) {
      if (!purse || !(g.to === "self" ? thrown.hit : reaches) || (x.x.save && !g.always && save?.success !== false)) continue;
      const to = g.to === "self" ? { personId: attacker.id, name: attacker.name } : { personId: target.id, name: target.name };
      // What they have Immunity to does not take hold of them, and the line says so (docs/rulebook.md R115).
      const kept = keptOff(world, storyId, to.personId, g.what, attacker.id);
      if (kept) {
        says.push(keptOffWhy(to.name, g.what, kept));
        continue;
      }
      gives.push(givenBy(x.from ?? purse.cls, attacker.id, x.name, g, to, 0, x.dice, x.x.save));
    }
    done.push({ id: x.id, name: x.name, says: says.join(" "), ...(save ? { save } : {}) });
  }
  /**
   * feats/feat-descriptions/general-feats/grappler, Punch and Grab: "When you hit a creature with an Unarmed Strike as
   * part of the Attack action on your turn, you can use both the Damage and the Grapple option."
   */
  function gripOn(): string {
    if (!turn) return "Outside a fight a hold is told in the story.";
    if (!paid.spends?.costs.includes("attack")) return "Only an Unarmed Strike of the Attack action grabs as well.";
    const why = grabWhy("grapple", sizedSheet(world, storyId, attacker!.id), { sheet: sizedSheet(world, storyId, target!.id), name: target!.name, personId: target!.id, prone: false }, lastingHere, attacker!.id);
    if (why) return why;
    const off = keptOff(world, storyId, target!.id, "grappled", attacker!.id);
    if (off) return keptOffWhy(target!.name, "grappled", off);
    const dc = grabDc(sheet);
    const save = grabRoll(world, storyId, target!, "save", dc, "grappled", attacker!.id);
    if (!save.success) gives.push({ what: "grappled", personId: target!.id, who: target!.name, by: attacker!.id, source: GRAPPLE, until: "fight", bound: true, escape: dc });
    return `${useSaveLine(save, ABILITY_NAME[save.ability])} ${save.success ? `${target!.name} slips the grip.` : `${target!.name} is held, and cannot move away.`}`;
  }
  /** Does to whoever was hit what the attack's own words say, and answers with the sentence for it. */
  function layOn(does: RiderDone): string {
    if (!stands) return "";
    if (does.size && sizesOver(sizedSheet(world, storyId, target!.id), { size: does.size }) > 0) return "";
    const base = { personId: target!.id, who: target!.name, by: attacker!.id, source: onSheet!.name, until: "fight" as const };
    // What they have Immunity to does not take hold of them, and the line says so (docs/rulebook.md R115).
    const off = (key: string): string => {
      const p = keptOff(world, storyId, target!.id, key, attacker!.id);
      return p ? keptOffWhy(target!.name, key, p) : "";
    };
    if (does.what === "prone") {
      if ([...names(target!.id), ...down(target!.id)].some((n) => bookCondition(n)?.key === "prone")) return "";
      const not = off("prone");
      if (not) return not;
      gives.push({ ...base, what: "prone" });
      return `${target!.name} is knocked to the ground.`;
    }
    const mine = holding(lastingHere, attacker!.id).filter((g) => g.source === onSheet!.name);
    if (mine.some((g) => g.personId === target!.id)) return `${attacker!.name} still holds ${target!.name}.`;
    // Of a Roper's six tentacles the ones that were destroyed since its last turn hold nobody (docs/rulebook.md R273).
    if (does.most !== undefined && mine.length + (does.limb ? limbsCut(world, storyId, attacker!.id) : 0) >= does.most) return "";
    const slips = off("grappled");
    if (slips) return slips;
    gives.push({ ...base, what: "grappled", bound: true, escape: does.escape!, ...(does.limb ? { web: { ac: does.limb.ac, hp: does.limb.hp, vulnerable: [], immune: does.limb.immune, limb: does.limb.name } } : {}), ...(does.bars ? { bars: does.bars } : {}), ...(does.stays ? { stays: true as const } : {}) });
    // Held all the same where only the Restrained condition is kept off them.
    if (does.restrained && !off("restrained")) gives.push({ ...base, what: "restrained", bound: true, escape: does.escape! });
    const not = does.also && off(does.also);
    if (does.also && !not) gives.push({ ...base, what: does.also, upon: "grappled" });
    return `${attacker!.name} has hold of ${target!.name}, who cannot move away${does.also && !not ? ` and is ${does.also} for as long` : ""}.${not ? ` ${not}` : ""}`;
  }
  /** What is over somebody's face for as long as something clings to them or holds them so: what of it takes hold (docs/rulebook.md R222). */
  function covers(what: readonly GivenCondition[], chokes: boolean, upon: "attached" | "grappled"): { blinded: boolean; chokes: boolean } {
    const base = { personId: target!.id, who: target!.name, by: attacker!.id, source: onSheet!.name, until: "fight" as const, upon };
    const on = (key: string): boolean => lastingHere.some((g) => g.what === key && g.personId === target!.id && g.by === attacker!.id && g.source === onSheet!.name);
    const takes = what.filter((key) => !on(key) && !keptOff(world, storyId, target!.id, key, attacker!.id));
    // "it gains 1 Exhaustion level at the end of each of its turns": nothing to whoever has Immunity to Exhaustion.
    const air = chokes && !on("choking") && !keptOff(world, storyId, target!.id, "exhaustion", attacker!.id);
    gives.push(...takes.map((key) => ({ ...base, what: key })), ...(air ? [{ ...base, what: "choking" as const, amount: 0 }] : []));
    return { blinded: takes.includes("blinded"), chokes: air };
  }
  /** Something takes hold of whoever it hit and stays there (docs/rulebook.md R222). */
  function clings(does: Extract<RiderDoes, { does: "clings" }>, fits: (size: CreatureSize) => boolean): string {
    const [me, them] = [attacker!, target!];
    // Whoever runs is out of the fight, and whoever it killed is not clung to.
    if (runs || stood?.after.state === "dead") return "";
    if (does.size && !fits(does.size)) return `${them.name} is too large for ${me.name} to cling to.`;
    const there = clingsTo(lastingHere, me.id)?.personId === them.id;
    if (!there) {
      const { plus = 0, ...saps } = does.saps ?? { count: 0, sides: 0, kind: "" };
      gives.push({ what: "attached", personId: them.id, who: them.name, by: me.id, source: onSheet!.name, until: "fight", ties: does.ties, breaks: does.dc, ...(does.saps ? { saps: { ...saps, ...(plus ? { plus } : {}) } } : {}), ...(does.shares ? { shares: true as const } : {}) });
    }
    // "If the target is a Medium or smaller creature and the darkmantle had Advantage on the attack roll, it covers the target".
    const over = does.covers ? fits(does.covers) && plan.mode === "advantage" : true;
    const took = over ? covers(does.what ?? [], does.chokes === true, "attached") : { blinded: false, chokes: false };
    return there && !took.blinded && !took.chokes ? `${me.name} still clings to ${them.name}.` : clingSays(me.name, them.name, took);
  }
  /** Does what a stat block's words add to a hit besides damage, and answers with the sentence for it (docs/rulebook.md R218). */
  function bears(does: RiderDoes): string {
    const [me, them] = [attacker!, target!];
    if (does.does === "follows") {
      gives.push({ what: "helped", personId: me.id, who: me.name, by: me.id, source: onSheet!.name, until: "turn" });
      return `${me.name} has Advantage on their next attack of this turn.`;
    }
    const base = { personId: them.id, who: them.name, by: me.id, source: onSheet!.name };
    // What it takes from them it takes from whoever fell by it as well, unless they died (docs/rulebook.md R219).
    if (stood?.after.state !== "dead") {
      if (does.does === "drains") {
        const took = event?.type !== "damage" ? 0 : does.kind ? tookOf(does.kind) : event.taken;
        if (took <= 0) return "";
        gives.push({ ...base, what: "hp-max", until: "fight", amount: -took, rest: true });
        return `Part of ${them.name}'s life goes with the blow: until they finish a Long Rest they can be healed only so far.`;
      }
      if (does.does === "eats") {
        // Only armor the sheet says they wear, and none of it in a Beast's form (docs/rulebook.md R226).
        const armor = armorNamed(worn.worn?.armor ?? "");
        if (!armor) return "";
        const bit = eats(world, them, armor.name, lastingHere, me.id, onSheet!.name);
        gives.push(bit.given);
        return bit.says;
      }
      if (does.does === "curses") {
        const took = takesRoot(world, storyId, me, them, does, onSheet!.name);
        gives.push(...took.gives);
        return took.says;
      }
      if (does.does === "weakens" && lower > 0) {
        gives.push({ ...base, what: "drained", until: "fight", ability: does.ability, amount: -lower, rest: true });
        return `The strength goes out of ${them.name}: their ${ABILITY_NAME[does.ability]} is ${lower} lower until they finish a Long Rest.`;
      }
      if (does.does === "fells" && does.at0 === "stable" && stood && stood.before.hp > 0 && stood.after.state === "stable") {
        const off = keptOff(world, storyId, them.id, "poisoned", me.id);
        if (off) return keptOffWhy(them.name, "poisoned", off);
        gives.push({ ...base, what: "poisoned", until: "fight", minutes: does.minutes });
        if (!keptOff(world, storyId, them.id, does.what, me.id)) gives.push({ ...base, what: does.what, until: "fight", minutes: does.minutes, upon: "poisoned" });
        return `The poison works on in ${them.name} for an hour: until it passes ${stateSays([does.what], "they", me.name)}, whoever wakes them.`;
      }
    }
    if (does.does === "rises") {
      const will = willRise(world, storyId, me, them, does, event, stood);
      if (will) rises.push(will);
      return "";
    }
    // Nothing more is done to somebody the blow took from their feet.
    if (!stands) return "";
    if (does.does === "festers") {
      // "While Poisoned": for as long as the poisoning this same hit gave, and not at all where it gave none.
      const poison = gives.find((g) => g.what === "poisoned" && g.personId === them.id);
      if (!poison) return "";
      gives.push({ ...poison, what: "unhealed", upon: "poisoned" });
      return `Nothing heals ${them.name} while the poison lasts.`;
    }
    if (does.does === "wounds") {
      if (woundOn(lastingHere, them.id)) return woundedAlready(them.name);
      const save = grabRoll(world, storyId, them, "save", does.save.dc, "", me.id, [{ ability: does.save.ability, skill: "" }]);
      const says = useSaveLine(save, ABILITY_NAME[save.ability]);
      if (save.success) return says;
      gives.push({ ...base, what: "bleeding", until: "minute", starts: { ...does.starts, kind: "" }, stanch: does.stanch });
      return `${says} ${woundSays(them.name)}`;
    }
    if (does.does === "burns") {
      if (lastingHere.some((g) => g.what === "burning" && g.personId === them.id)) return `${them.name} is still on fire.`;
      gives.push({ ...base, what: "burning", until: "fight", single: true, starts: { ...BURNS } });
      return `${them.name} is on fire, and burns as each of their turns begins until it is put out.`;
    }
    if (does.does === "tight") {
      const grip = gives.find((g) => g.what === "grappled" && g.personId === them.id);
      if (!grip) return "";
      grip.tight = true;
      return "It is a grip that is hard to get out of.";
    }
    const fits = (size: CreatureSize): boolean => sizesOver(sizedSheet(world, storyId, them.id), { size }) <= 0;
    if (does.does === "clings") return clings(does, fits);
    if (does.does === "smothers") {
      if (!wraps) return "";
      const grip = { ...base, until: "fight" as const, bound: true as const, escape: does.escape };
      const { plus, ...starts } = does.starts;
      gives.push({ ...grip, what: "grappled", ties: "self", shares: true, starts: { ...starts, ...(plus ? { plus } : {}) } });
      const restrained = !keptOff(world, storyId, them.id, "restrained", me.id);
      if (restrained) gives.push({ ...grip, what: "restrained" });
      return smotherSays(me.name, them.name, { restrained, ...covers(["blinded"], true, "grappled") });
    }
    if (does.does === "charge") return charged(does) ? layOn({ what: "prone", size: does.size }) : "";
    if (does.does === "opens") {
      gives.push({ ...base, what: "marked", until: "start" });
      return `The next attack against ${them.name} has Advantage, until ${me.name}'s next turn begins.`;
    }
    if (does.does === "slows") {
      gives.push({ ...base, what: "speed", until: "their-end", amount: -does.feet });
      return `${them.name} has ${does.feet} feet less Speed until their next turn ends.`;
    }
    if (does.does === "numbs") {
      // An Ice Devil's spear, one cold at a time: another of them before it wears off makes it no worse.
      const held = { ...base, until: "their-end" as const };
      gives.push({ ...held, what: "numbed" }, { ...held, what: "no-reaction" }, { ...held, what: "speed", amount: -does.feet });
      return `The cold goes deep into ${them.name}. Until their next turn ends they can take no Reaction and no Bonus Action, have ${does.feet} feet less Speed, and move or take an action, not both.`;
    }
    if (does.does === "stills") {
      gives.push({ ...base, what: "no-reaction", until: "start" });
      return `${them.name} can take no Reaction until ${me.name}'s next turn begins.`;
    }
    if (does.does === "hinders") {
      gives.push({ ...base, what: "hindered", until: "their-end" });
      if (does.feet) away.push({ personId: them.id, feet: does.feet });
      return `${does.feet ? `${them.name} is driven ${does.feet} feet back. ` : ""}${them.name} has Disadvantage on their next attack, before their next turn ends.`;
    }
    if (does.does === "push" && fits(does.size)) {
      away.push({ personId: them.id, feet: does.feet });
      return `${them.name} is driven ${does.feet} feet back.`;
    }
    if (does.does === "pull" && fits(does.size)) {
      away.push({ personId: them.id, near: me.id, feet: does.feet });
      const falls = does.prone ? layOn({ what: "prone", size: does.size }) : "";
      return `${them.name} is pulled up to ${does.feet} feet toward ${me.name}.${falls ? ` ${falls}` : ""}`;
    }
    if (does.does !== "leaves") return "";
    const theirs_ = sheetIn(world, storyId, them.id);
    if ((does.spares?.includes("Undead") && kindOf(theirs_) === "Undead") || (does.spares?.includes("elf") && !theirs_.shape && bornOf(theirs_).kin === "elf")) return `${them.name} is ${does.spares.includes("elf") && kindOf(theirs_) !== "Undead" ? "an elf" : "Undead"}, and nothing more comes of it.`;
    const kept = does.what.map((key) => ({ key, off: keptOff(world, storyId, them.id, key, me.id) }));
    const takes = kept.filter((k) => !k.off).map((k) => k.key);
    const not = kept.flatMap((k) => (k.off ? [keptOffWhy(them.name, k.key, k.off)] : []));
    // Whoever it cannot take hold of makes no saving throw: there is nothing for it to decide (docs/rulebook.md R115).
    if (takes.length === 0) return not.join(" ");
    const save = does.save ? grabRoll(world, storyId, them, "save", does.save.dc, takes[0]!, me.id, [{ ability: does.save.ability, skill: "" }]) : undefined;
    const rolled_ = save ? `${useSaveLine(save, ABILITY_NAME[save.ability])} ` : "";
    if (save?.success) return `${rolled_}${them.name} shakes it off.`;
    // A Homunculus's Bite: "Failure by 5 or More: The target has the Poisoned condition for 1 minute. While Poisoned,
    // the target has the Unconscious condition, which ends early if the target takes any damage."
    if (does.deep && save && save.dice.length > 0 && save.dc - (save.total ?? saveTotal(save)) >= does.deep.by) {
      const { what } = does.deep;
      for (const key of takes) gives.push({ ...base, what: key, until: "minute" });
      const sinks = !keptOff(world, storyId, them.id, what, me.id);
      if (sinks) gives.push({ ...base, what, until: "minute", hurt: true, upon: takes[0]! });
      return `${rolled_}${leavesSays(takes, "minute", them.name, me.name)}${sinks ? ` ${stateSays([what], "They", me.name).replace("They is", "They are")} for as long, or until something hurts them.` : ""}`;
    }
    // A Cockatrice's Petrifying Bite: "The target repeats the save at the end of its next turn if it is still
    // Restrained", and a failed one leaves the worse condition "instead of the Restrained condition, for 24 hours".
    if (does.again && save) {
      const { what, minutes } = does.again;
      const worse: Given[] = keptOff(world, storyId, them.id, what, me.id) ? [] : [{ ...base, what, until: "fight", minutes }];
      for (const key of takes) gives.push({ ...base, what: key, until: does.until, save: { ability: save.ability, dc: save.dc }, ...(worse.length > 0 ? { then: worse } : {}) });
      return `${rolled_}${stateSays(takes, them.name, me.name)}. As their next turn ends they make the saving throw again${worse.length > 0 ? `, and a failed one is worse: ${stateSays([what], them.name, me.name)} for a day` : ""}.`;
    }
    // A Pit Fiend's Bite: "While Poisoned, the target can't regain Hit Points and takes 21 (6d6) Poison damage at the start
    // of each of its turns, and it repeats the save at the end of each of its turns".
    if (does.wastes && save) {
      const held = { ...base, until: "minute" as const, save: { ability: save.ability, dc: save.dc } };
      for (const [i, key] of takes.entries()) gives.push({ ...held, what: key, ...(i === 0 ? { starts: { ...does.wastes } } : {}) });
      gives.push({ ...held, what: "unhealed", upon: takes[0]! });
      return `${rolled_}${stateSays(takes, them.name, me.name)}. It eats at them as each of their turns begins, nothing heals them, and they make the saving throw again as each of their turns ends, for a minute at most.`;
    }
    for (const key of takes) gives.push({ ...base, what: key, until: does.until });
    return [`${rolled_}${leavesSays(takes, does.until, them.name, me.name)}`, ...not].join(" ");
  }
  /** The saving throw one of them asks of whoever was hit. */
  function savedAgainst(x: Rider, at: Standing): Saved | null {
    if (!x.x.save || !purse) return null;
    const against = (x.x.gives ?? []).map((g) => g.what);
    const dc = dcOf(purse.cls, x.x.save);
    const check = planCheck(sheetIn(world, storyId, target!.id), conditionsFor([...names(target!.id)], at), {
      kind: "save",
      raging: usesNow(world, storyId, target!.id)?.state.on.includes("rage") ?? false,
      against,
      ability: x.x.save.ability,
      skill: "",
      lean: withStagger(rollLean(world, storyId, target!.id, { kind: "save", ability: x.x.save.ability, against })),
      advantage: false,
      disadvantage: false,
      needsSight: false,
      needsHearing: false,
      fearOutOfSight: false,
    });
    evenOut(world, storyId, target!.id, check);
    const fell = checkFor(world, storyId, target!.id, check, dc, { kind: "save", ability: x.x.save.ability });
    return { ability: x.x.save.ability, dc, dice: fell.dice, bonus: check.modifier + check.proficiency + check.extra - check.penalty, success: fell.success };
  }

  // Attacks that come with one of them, in their own turn.
  const further = riders.reduce((n, x) => n + (thrown.hit ? (x.x.attacks ?? 0) : 0), 0);
  if (further > 0 && paid.spends) paid.spends = { ...paid.spends, gives: { ...paid.spends.gives, attacks: (paid.spends.gives?.attacks ?? 0) + further } };
  const spent = riders.flatMap((x) => (x.cost ? [x.cost] : []));
  const own_: OwnDone[] = riders.length > 0 ? [{ personId: keeper.id, who: keeper.name, spent, ...(riders.some((x) => x.spared) ? { spared: true as const } : {}), done }] : [];
  const ownSays = done.map((d) => d.says).filter((x) => x !== "").join(" ");

  // Hurt while concentrating on a spell: a saving throw to keep it, in the same line.
  const held = event && stood ? holdCheck(world, storyId, target, event.type === "damage" ? event.taken : 0, stood.after, undefined, staggerWaits ? [STAGGERED_WHY] : [], attacker.id) : undefined;
  if (held && held.dice.length > 0) staggerWaits = false;
  // What the Brutal Strike's effects come to: who was pushed and who followed, and what lasts on whoever was hit.
  const brutalDid = brutal
    ? brutalDone(brutal.effects, attacker, target, {
        fighting: turn !== null,
        melee: how === "melee",
        speed: Math.max(0, vitalsNow(world, storyId, attacker.id).speed - slowedBy(stance, attacker.id)),
        follow: brutal.follow,
        staggered: brutal.effects.includes(STAGGERING) && !staggerWaits,
      })
    : undefined;
  if (brutalDid) {
    gives.push(...brutalDid.gives);
    away.push(...brutalDid.away);
  }
  const brutalSays = brutalDid?.says.join(" ") ?? "";
  // Told with what the blow laid on whoever it hit, so every screen that shows the one shows the other.
  if (brutalSays) made.lays = made.lays ? `${made.lays} ${brutalSays}` : brutalSays;
  // What the blow ended, told the same way: a hiding the attack roll gave up, a charm its damage broke (docs/rulebook.md R101).
  const endsSays = [...showsSays(world, storyId, attacker), ...(dealtAny ? breaksSays(world, storyId, attacker.id, target) : [])].join(" ");
  if (endsSays) made.lays = made.lays ? `${made.lays} ${endsSays}` : endsSays;
  const text = `${chance || opts.lashes ? `${chance || opts.lashes} ` : ""}${attackLine(made)}${did?.name === "Graze" ? ` ${did.says}` : ""}${event && stood ? ` ${eventLine(event, stood)}` : thrown.hit ? " It does no damage of its own." : ""}${did?.says && did.name !== "Graze" ? ` ${did.says}` : ""}${gift ? ` ${gift.says}` : ""}${laysSays ? ` ${laysSays}` : ""}${ownSays ? ` ${ownSays}` : ""}${brutalSays ? ` ${brutalSays}` : ""}${drankSays ? ` ${drankSays}` : ""}${made.step ? ` ${made.step}` : ""}${endsSays ? ` ${endsSays}` : ""}${held ? ` ${heldLine(held)}` : ""}`;
  const roll: DiceRoll = {
    label: "",
    sides: 20,
    rolled: thrown.used,
    bonus: plan.bonus - plan.penalty,
    total: thrown.total,
    attack: made,
    ...paid,
    ...(step ? { spends: { ...paid.spends!, gives: { ...paid.spends!.gives, step: true } } } : {}),
    ...(event && stood ? { book: event, stood } : {}),
    ...(gift ? { gift } : {}),
    ...(own_.length > 0 ? { own: own_ } : {}),
    ...(drank ? { use: drank } : {}),
    ...(gives.length > 0 ? { gives } : {}),
    ...(lifts.length > 0 ? { lifts } : {}),
    ...(away.length > 0 ? { away } : {}),
    ...(rises.length > 0 ? { rises } : {}),
    ...(held ? { held } : {}),
  };
  // The same swing against somebody beside them, when the roll would have hit them too. It follows the attack's own line.
  const wide = thrown.hit ? riders.find((x) => x.x.second && x.dice) : undefined;
  const then = wide ? (): void => sweep(world, storyId, scene.id, attacker, wide, thrown.total, thrown.used === 20, baseKind, id(r.secondId), target.id) : undefined;
  return { roll, text, sceneId: scene.id, drawn: diceSoFar().map((d): [number, number] => [d.sides, d.n]), ...(then ? { then } : {}) };
}

type Saved = NonNullable<OwnDone["done"][number]["save"]>;

/** A line of its own for whoever else a swing catches: the dice, and no more, of the first blow's own damage type. */
function sweep(world: WorldDb, storyId: number, sceneId: number, by: { id: number; name: string }, x: Rider, total: number, sure: boolean, kind: DamageRolled["kind"], secondId: number, firstId: number): void {
  const second = world.getPerson(secondId);
  const start = (says: string, results: NonNullable<DiceRoll["use"]>["results"] = [], dice: number[] = [], sum = 0): void => {
    const use: NonNullable<DiceRoll["use"]> = { personId: by.id, who: by.name, action: x.id, name: x.name, spent: [], ...(dice.length > 0 ? { dice, sides: x.dice!.sides, plus: x.dice!.plus, total: sum } : {}), ...(results.length > 0 ? { results } : {}), notes: [] };
    noTape();
    writeRoll(world, { storyId, sceneId, text: `Class feature. ${says}`, data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use } });
  };
  if (!second || second.id === firstId || second.id === by.id || !sceneIds(world, storyId).includes(second.id)) return start(`${by.name}'s swing goes wide, and nobody else is caught by it.`);
  const v = vitalsNow(world, storyId, second.id);
  const before = standingNow(world, storyId, second.id);
  if (before.state === "dead" || !(sure || total >= v.ac)) return start(`${by.name}'s swing carries on toward ${second.name}, and does not touch them.`);
  const dice = Array.from({ length: x.dice!.count }, () => dieOf(by.id, x.dice!.sides));
  // It is a damage roll of its own: someone enfeebled takes their d8 off it as well.
  const feeble = lastingFeeble(lastingNow(world, storyId), by.id);
  const off = feeble ? dieOf(by.id, feebleDie(feeble)) : 0;
  const amount = Math.max(0, dice.reduce((a, b) => a + b, 0) + x.dice!.plus - off);
  const { taken, because } = damageAgainst(v, amount, kind);
  const made: BookEvent = { type: "damage", personId: second.id, who: second.name, amount, kind, taken, crit: false, knockOut: false, max: v.hpMax, fate: fateOf(world, storyId, second.id), because, ...endureOf(world, storyId, second.id) };
  const event = bodily(world, storyId, second, before, made, [{ kind, total: amount }]);
  const stood = { before, after: applyEvent(before, event), max: v.hpMax };
  const held = holdCheck(world, storyId, second, taken, stood.after, undefined, [], by.id);
  start(`${by.name}'s swing carries on into ${second.name}. ${feeble ? `${feebleDamageWhy(feeble, off)} ` : ""}${eventLine(event, stood)}${held ? ` ${heldLine(held)}` : ""}`, [{ book: event, stood, ...(held ? { held } : {}) }], dice, amount);
}

/**
 * The attack of theirs that does most damage on average: what someone strikes with on another's word. `can` leaves
 * out what they could not make now, such as a bow with nothing to fire (R81).
 */
export function strongestAttack(sheet: Sheet, can: (a: Attack) => boolean = () => true): Attack {
  const all = attacksOf(sheet);
  const able = all.filter(can);
  return (able.length > 0 ? able : all).reduce((best, a) => (a.damage.reduce((t, p) => t + averageOf(p), 0) > best.damage.reduce((t, p) => t + averageOf(p), 0) ? a : best));
}
