// A turn somebody decides for themselves: on the player's side (docs/rulebook.md R179), or against it, as far as their
// nature goes (R210, src/shared/rulebook-nature.ts).
//
// Everything they could do now is listed, each with the odds it really has, and put on one scale
// (src/shared/rulebook-choose.ts). The best of it is done, and then the rest of the turn is looked at again, until
// nothing left is worth doing. Whatever is done goes through the same function its button uses, so the book is held to
// by the code that always holds to it: something it refuses is taken back whole, and the next best is done.
//
// No AI is asked. The first thing done is said why, in one short sentence with no number in it.

import { stormDice } from "../../shared/rulebook-storm.ts";
import { tetheredIn } from "../../shared/rulebook-swallow.ts";
import { fallDice, heightOf } from "../../shared/rulebook-aloft.ts";
import { ACT_ID, actsNamed, actsOf, legendsOf, usesOf } from "../../shared/rulebook-acts.ts";
import { raisesOf } from "../../shared/rulebook-raises.ts";
import { bloodOn, isHaul, rushesOf } from "../../shared/rulebook-rushes.ts";
import { bodiesFor, raiseWhy, risenBlow } from "./raises.ts";
import { chargeAt, swoopFeet } from "./rushes.ts";
import { betterForm, formNow, shiftOf } from "../../shared/rulebook-forms.ts";
import { LEAVE, bodyOf } from "../../shared/rulebook-possess.ts";
import { criesOf } from "../../shared/rulebook-cries.ts";
import { isToggle, veiledBy, veilsOf } from "../../shared/rulebook-veils.ts";
import { bestOf, holds, readMultiattack } from "../../shared/rulebook-multiattack.ts";
import { canSlip, rangeOf, standOf, wayTo, waysOf, type Way } from "../../shared/rulebook-board.ts";
import { coverOf, drawnTo, feetApart, hasDeep, SQUARE_FEET, type Stand } from "../../shared/rulebook-map.ts";
import { dragsWhy, shortWhy } from "../../shared/rulebook-water.ts";
import { ROLLING, reachFeet } from "../../shared/rulebook-area.ts";
import { spellArea } from "../../shared/rulebook-zone.ts";
import { ATTACK_EFFECTS, PLAIN_ATTACK, attacksOf, averageOf, conditionsFor, planAttack, type Attack, type DamagePart } from "../../shared/rulebook-attack.ts";
import { breakable, breakRule, freeable, midst, mundane } from "../../shared/rulebook-breakfree.ts";
import { LEAST_WORTH, bindWorth, choose, closeTo, d20Chance, dangerOf, dealt, fellChance, findWorth, freeWorth, guardWorth, harmWorth, healWorth, lightWorth, lossOf, slotWorth, steadyWorth, type Blow, type Choice, type Weighed } from "../../shared/rulebook-choose.ts";
import { classStateOf, rageDamage, levelIn } from "../../shared/rulebook-classes.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { onFire } from "../../shared/rulebook-fire.ts";
import type { FightState, Fighter } from "../../shared/rulebook-fight.ts";
import { pickTarget } from "../../shared/rulebook-fight.ts";
import { bloodied, canAct } from "../../shared/rulebook-full.ts";
import { listed, thingKey } from "../../shared/rulebook-goods.ts";
import { freeHands, handsWhy, heldBy, holding, riderDone, type RiderDone } from "../../shared/rulebook-grapple.ts";
import { goesOn } from "../../shared/rulebook-goes-on.ts";
import { isMark } from "../../shared/rulebook-held.ts";
import { freeChance } from "./breakfree.ts";
import { type Knows, breaksIt, helps, holdsOn, keepsDown, liesThere, mightOf, soakWorth, soaksSay } from "./helps.ts";
import { castingsOf, keepsWorth, smiteAt } from "./spellhelps.ts";
import { throwsOf } from "./flasks.ts";
import { HEALERS_KIT, carriedId, kitIn, pickId } from "../../shared/rulebook-carried.ts";
import { droppedOf, fellFor, nearDrop } from "../../shared/rulebook-drops.ts";
import { withPacks } from "../../shared/rulebook-packs.ts";
import { isHushed, silencedNow, silences } from "./hush.ts";
import { soaksFor } from "./unsafe.ts";
import { HIDE_DC } from "../../shared/rulebook-hide.ts";
import { onHit } from "../../shared/rulebook-on-hit.ts";
import { LAMPS, TINDERBOX, lampIn, lampLine, lampsOf } from "../../shared/rulebook-lamps.ts";
import { unhealedBy, type Given } from "../../shared/rulebook-lasting.ts";
import { GRUDGE, hasEnough, mayRun, natureOf, seenHp, thinksOf, turnsBack } from "../../shared/rulebook-nature.ts";
import { bookCondition, chanceOf, planCheck, type Sheet } from "../../shared/rulebook-play.ts";
import { quickOf } from "../../shared/rulebook-quick.ts";
import { shotCount } from "../../shared/rulebook-shots.ts";
import { DARK } from "../../shared/rulebook-sight.ts";
import { spellLeaves } from "../../shared/rulebook-spell-leaves.ts";
import { harmlessShape, letBe, mightyShape } from "./shapehelps.ts";
import { castingOf, effectDice, pickSlot, type CastRequest, type CastingView, type SpellView } from "../../shared/rulebook-spells.ts";
import { sizesOver } from "../../shared/rulebook-grapple.ts";
import { actCost, attackCost, attacksWith, limitMissing, missing, spellCost, againCost, type Cost } from "../../shared/rulebook-turn.ts";
import { outOfReach, unboundOf } from "../../shared/rulebook-wards.ts";
import { readRider, riderHolds, type RiderScene } from "../../shared/rulebook-rider.ts";
import { cutsBest, cutsFor, webOn, webWord } from "../../shared/rulebook-web.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actReaches, actWants, actsSpent, spentWhy } from "./acts.ts";
import { answersNow } from "./answer.ts";
import { pressedBy } from "./attack.ts";
import { SHAPING, traitOf } from "../../shared/rulebook-traits.ts";
import { searedNow } from "./nearby.ts";
import { lostNow } from "./drops.ts";
import { boardNow, nearerWay, jumpSpot, landAt, runsNearer, spotFor, stepUp, strikesFar, walkOf, walkWay, wingsNow, writeMove, type Wants } from "./board.ts";
import { areaCatches, castSpell, castingView } from "./cast.ts";
import { isOver, oversFrom } from "./engulf.ts";
import { fightDo, spellWants, turnsOn } from "./fight.ts";
import { changeHitPoints, rollCheckNow, sceneIds, standingIn } from "./full.ts";
import { toHeight } from "./height.ts";
import { readyView } from "./ready.ts";
import { changeGoods, goodsOf } from "./goods.ts";
import { bestWay, grab } from "./grapple.ts";
import { hideSpot } from "./hide.ts";
import { dieOf } from "./dice.ts";
import { heldNow, spellEvents } from "./hold.ts";
import { spellNamed, spellText } from "./library.ts";
import { selfIn } from "./curses.ts";
import { shiftWhy } from "./forms.ts";
import { limpWhy } from "./possess.ts";
import { countedConditions, getSetting, sheetOf } from "./light.ts";
import { lampTurned, lampsNow } from "./lamps.ts";
import { inGloom } from "./lit.ts";
import { swimsClear } from "./ink.ts";
import { rollLean } from "./lean.ts";
import { POTIONS, healsFor } from "./potions.ts";
import { searchOut, searchView } from "./search.ts";
import { sheetIn } from "./shape.ts";
import { sightOf, unseenNow } from "./sight.ts";
import { lastingNow, leanNow, linesNow, pay, stanceNow, turnLeftNow } from "./stance.ts";
import { cryFor, cryWhy } from "./cries.ts";
import { useFeature, usesView } from "./uses.ts";
import { vitalsNow } from "./used.ts";
import { isSunk, swimmerAt } from "./water.ts";
import { cutters, limbsCut, planCut } from "./web.ts";
import { wieldable } from "./wield.ts";

/** What the best of all they could do now would be worth, for a Legendary Action that is weighed before it is taken. */
export const worthOf = (m: Mind): number => Math.max(0, ...deedsOf(m).map((d) => d.worth));

/** What the turn that is being played knows and can do (fight.ts, `playTurn`). */
export interface Mind {
  world: WorldDb;
  storyId: number;
  state: FightState;
  me: Fighter;
  onMap: boolean;
  /** Whom they may go for at all, as every turn the app plays has it. */
  foe: (id: number) => boolean;
  /** Whether an attack of theirs gets to somebody this turn, and whether a spell does. */
  reaches: (a: Attack, id: number) => boolean;
  spellSpot: (id: number, spell: string) => boolean;
  /** Attacks as often as the turn holds, at somebody and then at whoever is next, with the Bonus Action too when `bonus` says so. Answers `waits` when a Reaction can answer a hit. `once`: one blow alone, for what goes with a hit. */
  strike: (target: Fighter, more: boolean, planned: readonly Attack[], bonus: boolean, once?: boolean) => string;
  /** What `strike` answers when the turn has to stop for a Reaction. */
  waits: string;
  /** Whom the player told them to go for. */
  told: number | null;
  /** Asked once, when the action of the turn is about to be spent: what is nearly as good as the best, the best first. Answers the key of the one to do (closecall.ts). */
  pick?: (close: readonly Choice[]) => string | undefined;
}

/** Something they could do, and the doing of it. Throws a UserError where the book refuses it. */
interface Deed extends Choice {
  /** It only makes their own blows better, so it is worth nothing on a turn whose action goes on something else. */
  arms?: true;
  run: () => string | void;
}

const LEAN = { ...PLAIN_ATTACK };
/** A Mass Healing Word and its like: "up to six creatures of your choice". */
const MASS_MOST = 6;
/** What of a feature's use is worth keeping for a worse moment. */
const USE_WORTH = 1.5;
/** One off somebody's armor or weapon is a small thing by itself, and counts with the next. */
const RUST_WORTH = 1;
/** What a level of Exhaustion is worth, which stays long after the fight. */
const AGED_WORTH = 1.2;
/** Coming nearer for a Legendary Action, with nobody there to strike yet: better than letting it go by, and no more than that. */
const NEARER_WORTH = 0.5;
/** Setting itself ablaze where it is dark is worth a Bonus Action that is good for nothing else. */
const BLAZE_WORTH = 1;
/** Misty Step: "you teleport up to 30 feet to an unoccupied space you can see". */
const MIST_FEET = 30;
/** How many turns of what it raises it reckons on, whose blows land half the time. */
const RISEN_TURNS = 4;
/** Having had enough is not weighed against one more blow. */
const HAD_ENOUGH = 1000;
/** What somebody's body is worth to a ghost: nothing gets at it in there, and one of them fights no more (docs/rulebook.md R276). It is tried before any blow. */
const SEIZE_WORTH = 60;

/**
 * Plays as much of their turn as is worth playing. "" when they did something, `waits` when it stopped for a Reaction,
 * and null when there was nothing: whoever asked goes on with the plain rules for a turn (fight.ts, `act`).
 */
export function think(m: Mind): string | null {
  const { world, storyId, me } = m;
  const id = me.personId;
  const refused = new Set<string>();
  // An enemy gives a reason only where there is one to give, so a turn that has struck already is not explained late.
  let did = turnLeftNow(world, storyId, id)?.left.legend !== undefined || thoughtSince(world, storyId, id) || (me.side === "against" && turnLeftNow(world, storyId, id)?.left.attacked === true);
  let any = false;
  let asked = did;
  for (let n = 0; n < 12; n++) {
    const all = deedsOf(m).filter((d) => !refused.has(d.key));
    let deed = choose(all);
    if (!deed) break;
    if (m.pick && !asked && deed.takes === "action" && !deed.first) {
      asked = true;
      const key = m.pick(closeTo(all, deed));
      deed = all.find((d) => d.key === key) ?? deed;
    }
    let out: string | void = "";
    try {
      // Why they do it is said before it, and the two stand or fall together. What only makes ready for what comes
      // next says itself what it is, and the reason is kept for that.
      world.db.transaction(() => {
        if (!did && !readies(deed) && deed.says) writeMove(world, storyId, { who: "", you: "", says: deed.says, thinks: id }, {});
        const before = world.listMessages(storyId).length;
        out = deed.run();
        if ((out && out !== m.waits) || world.listMessages(storyId).length === before) throw new UserError("Nothing came of it.");
      });
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      refused.add(deed.key);
      continue;
    }
    any = true;
    did ||= !readies(deed);
    if (out === m.waits || answersNow(world, storyId)) return m.waits;
    if (deed.key === "leave" || !canAct(standingIn(world, storyId, id).standing)) break;
  }
  return any ? "" : null;
}

const readies = (d: Deed): boolean => d.first === true && d.takes === "bonus";

/** Whether why they do what they do was said this turn already: the turn was stopped at a hit, and goes on. */
function thoughtSince(world: WorldDb, storyId: number, id: number): boolean {
  const lines = linesNow(world, storyId);
  const from = lines.findLastIndex((l) => l.fight?.type === "turn" || l.fight?.type === "start");
  return lines.slice(from + 1).some((l) => l.tell?.thinks === id);
}

const keysOf = (world: WorldDb, storyId: number, id: number): string[] => countedConditions(world, storyId, id).flatMap((c) => bookCondition(c.name)?.key ?? []);

/** Everything they could do now that this file knows how to weigh. */
function deedsOf(m: Mind): Deed[] {
  const { world, storyId, state, me } = m;
  const id = me.personId;
  const turn = turnLeftNow(world, storyId, id);
  if (!turn?.mine) return [];
  const left = turn.left;
  const lasting = lastingNow(world, storyId);
  const stance = stanceNow(world, storyId);
  const here = sceneIds(world, storyId);
  const stands = new Map(state.fighters.map((f) => [f.personId, standingIn(world, storyId, f.personId).standing]));
  const vitals = new Map(state.fighters.map((f) => [f.personId, vitalsNow(world, storyId, f.personId)]));
  const sheets = new Map(state.fighters.map((f) => [f.personId, sheetIn(world, storyId, f.personId)]));
  const up = (x: number): boolean => here.includes(x) && canAct(stands.get(x)!);
  const nameOf = (x: number): string => state.fighters.find((f) => f.personId === x)?.name ?? "";
  // The same few things are asked of the story over and over, and none of them changes until something is done.
  const kept = new Map<string, unknown>();
  const once = <T>(key: string, read: () => T): T => {
    if (!kept.has(key)) kept.set(key, read());
    return kept.get(key) as T;
  };
  const keys = (x: number): string[] => once(`keys ${x}`, () => keysOf(world, storyId, x));
  const conditions = (x: number): string[] => once(`conditions ${x}`, () => conditionsFor(countedConditions(world, storyId, x).map((c) => c.name), stands.get(x)));
  const leanAt = (by: number, at: number): ReturnType<typeof leanNow> => once(`lean ${by} ${at}`, () => leanNow(world, storyId, by, at, nameOf(at), stance));
  const pressed = (x: number): boolean => once(`pressed ${x}`, () => getSetting(world).shotsFree !== true && pressedBy(world, storyId, stance, x));
  const acts = (x: number): boolean => up(x) && !keys(x).some((k) => ATTACK_EFFECTS[k]?.noAction);
  // rules-glossary/rules-definitions/incapacitated-condition: "You can't take any action, Bonus Action, or Reaction."
  if (!acts(id)) return [];
  const free = (costs: readonly Cost[]): boolean => missing(left, true, costs) === "" && limitMissing(left, { costs }) === "";
  const spent = left.actions <= 0 && left.attacks <= 0 && left.strikes <= 0 && left.blow === "";

  /** How an enemy goes about a fight. Whoever fights beside the player thinks of everything. */
  const nature = me.side === "against" ? natureOf(sheets.get(id)!) : null;
  const near = (list: readonly Fighter[]): Fighter | undefined => {
    const from = placeOf(id);
    const feet = (f: Fighter): number => ((to) => Math.max(from && to ? feetApart(from, to) : 0, Math.abs(highOf(f.personId) - highOf(id))))(placeOf(f.personId));
    return list.reduce<Fighter | undefined>((b, f) => (b && feet(b) <= feet(f) ? b : f), undefined);
  };

  const board = m.onMap ? boardNow(world, storyId) : null;
  const placeOf = (x: number): Stand | undefined => (board ? standOf(board, x) : undefined);

  // ---- odds

  /** Whether the water somebody is in drags on that attack of theirs (docs/rulebook.md R284). */
  const dragged = (by: number, a: Attack): boolean => {
    const from = board && hasDeep(board.ground) ? placeOf(by) : undefined;
    return from !== undefined && dragsWhy(board!.ground, swimmerAt(world, storyId, from), a, a.reach === "ranged" ? "ranged" : "melee") !== "";
  };
  /** How likely an attack of somebody's hits, and what it deals to them. */
  const blowOf = (by: number, at: number, a: Attack): Blow => once(`blow ${by} ${at} ${a.name} ${a.reach}`, () => {
    const lean = leanAt(by, at);
    const shot = a.reach === "ranged";
    const grips = heldBy(lasting, by);
    // What the attack's own words ask about whoever it is for, as the roll will find it (attack.ts): "with Advantage if
    // the target is Grappled by the bugbear". A run at somebody is not looked for.
    const asks = readRider(a.rider).flatMap((p) => p.does ?? []);
    const scene: RiderScene = asks.length === 0 ? {} : { worn: bloodied(stands.get(by)!, vitals.get(by)!.hpMax), bloodied: bloodied(stands.get(at)!, vitals.get(at)!.hpMax), hurt: stands.get(at)!.hp < vitals.get(at)!.hpMax, held: heldBy(lasting, at).some((g) => g.by === by), opening: state.round === 1 };
    const better = asks.some((d) => d.does === "better" && riderHolds(d.if, scene));
    const plan = planAttack(a, conditions(by), conditions(at), vitals.get(at)!.ac, { ...LEAN, how: shot ? "ranged" : "melee", advantage: better || lean.better.length > 0, disadvantage: lean.worse.length > 0 || dragged(by, a), close: !shot, crowded: shot && pressed(by), onGrappler: grips.length > 0 && grips.every((g) => g.by === at) }, { features: sheets.get(by)!.features, targetFeatures: sheets.get(at)!.features });
    scene.advantage = plan.mode === "advantage";
    const own = asks.flatMap((d) => (d.does === "instead" && riderHolds(d.if, scene) ? [d.dice] : [])).at(-1);
    const more = asks.flatMap((d) => (d.does === "more" && riderHolds(d.if, scene) ? [d.dice] : []));
    return { chance: plan.cannot ? 0 : d20Chance(plan.bonus - plan.penalty, plan.ac, plan.mode), deals: takenOf([...(own ? [own, ...a.damage.slice(1)] : a.damage), ...more], at) };
  });
  /** What damage comes to on somebody, with what their sheet halves, doubles or keeps off. */
  const takenOf = (parts: readonly DamagePart[], at: number): number => {
    const v = vitals.get(at)!;
    const has = (list: readonly string[], kind: string): boolean => kind !== "" && list.includes(kind);
    return parts.reduce((sum, p) => sum + averageOf(p) * (has(v.immune, p.kind) ? 0 : (has(v.resist, p.kind) ? 0.5 : 1) * (has(v.vulnerable, p.kind) ? 2 : 1)), 0);
  };
  /** The blows of a whole turn of somebody's at somebody. `can`: which of their attacks count. */
  const turnOf = (by: number, at: number, can: (a: Attack) => boolean): Attack[] => {
    const sheet = sheets.get(by)!;
    const all = attacksOf(sheet).filter(can);
    if (all.length === 0) return [];
    const worth = (a: Attack): number => dealt([blowOf(by, at, a)]);
    // What the stat block uses beside its attacks is weighed by itself (below), and is no attack of theirs.
    const ways = bestOf(readMultiattack(sheet.multiattack, sheet.attacks ?? []), (name) => ((a) => (a ? worth(a) : 0))(all.find((a) => a.name === name))).flatMap((name) => all.find((a) => a.name === name) ?? []);
    const best = all.reduce((b, a) => (worth(a) > worth(b) ? a : b));
    const plain = Array.from({ length: attacksWith(sheet, best) }, () => best);
    const sum = (list: readonly Attack[]): number => list.reduce((n, a) => n + worth(a), 0);
    return sum(ways) >= sum(plain) && ways.length > 0 ? ways : plain;
  };
  const blowsOf = (by: number, at: number): Blow[] => turnOf(by, at, () => true).map((a) => blowOf(by, at, a));

  const enemies = state.fighters.filter((f) => f.side !== me.side && f.of === undefined && up(f.personId));
  const friends = state.fighters.filter((f) => f.side === me.side && here.includes(f.personId) && stands.get(f.personId)!.state !== "dead" && !outOfReach(lasting, { id, name: me.name }, { id: f.personId, name: f.name }));
  const mine = friends.filter((f) => up(f.personId));

  /** What each deals in a turn, at whoever it would go for. */
  const outputs = new Map<number, number>();
  const outputOf = (x: number): number => {
    const was = outputs.get(x);
    if (was !== undefined) return was;
    const at = (state.fighters.find((f) => f.personId === x)?.side === me.side ? enemies : mine)[0];
    const out = at && acts(x) ? Math.max(dealt(blowsOf(x, at.personId)), spellOutput(world, x)) : 0;
    outputs.set(x, out);
    return out;
  };
  /** What may land on one of theirs before their next turn: whoever holds or struck an enemy last is who it turns on. */
  const highOf = (x: number): number => once(`high ${x}`, () => heightOf(lasting, x));
  /** Whether an attack of somebody's gets that high before their turn is over, and on a map to a place, walking first. */
  const gets = (by: number, a: Attack, to: Stand | undefined, high: number): boolean => {
    if (a.reach !== "ranged" && Math.abs(high - highOf(by)) > reachFeet(a.span) + (vitals.get(by)!.fly?.feet ?? 0)) return false;
    const from = placeOf(by);
    if (!from || !to) return true;
    const feet = feetApart(from, to);
    if (a.reach === "ranged") return feet <= (rangeOf(a.span)?.long ?? 60) && shortWhy(board!.ground, swimmerAt(world, storyId, from), a, rangeOf(a.span)?.normal ?? 60, feet, "") === "";
    return feet <= reachFeet(a.span) + (heldBy(lasting, by).length > 0 ? 0 : vitals.get(by)!.speed);
  };
  const incomingOf = (x: number, at: Stand | undefined = placeOf(x), high: number = highOf(x)): Blow[] =>
    enemies.filter((f) => acts(f.personId)).flatMap((f) => {
      // On a map they go for whoever they get at, before anybody they would have to run to.
      const inReach = mine.filter((y) => y.personId !== x && attacksOf(sheets.get(f.personId)!).some((a) => gets(f.personId, a, placeOf(y.personId), highOf(y.personId)))).map((y) => y.personId);
      const mayBe = (y: number): boolean => up(y) && (y === x || !board || inReach.includes(y));
      const goes = once(`goes ${f.personId} ${x}`, () => pickTarget(state, f.personId, mayBe, turnsOn(world, storyId, f.personId))?.personId);
      const others = board ? inReach.length : mine.length - 1;
      const holds = heldBy(lasting, x).some((g) => g.by === f.personId);
      const sure = f.side === "against" && getSetting(world).foesPlain !== true ? turnsBack(natureOf(sheets.get(f.personId)!)) : 0.8;
      const share = holds || others <= 0 ? 1 : goes === x ? sure : (1 - sure) / Math.max(1, others);
      // Behind something a shot finds less of them. Whoever walks up to them is stopped by nothing they stand behind.
      const from = placeOf(f.personId);
      const cover = at && from ? { none: 1, half: 0.8, "three-quarters": 0.55, total: 0.25 }[coverOf(board!.ground, from, at)] : 1;
      const hand = turnOf(f.personId, x, (a) => a.reach !== "ranged" && gets(f.personId, a, at, high)).map((a) => blowOf(f.personId, x, a));
      const shot = turnOf(f.personId, x, (a) => a.reach === "ranged" && gets(f.personId, a, at, high)).map((a) => blowOf(f.personId, x, a)).map((b) => ({ ...b, chance: b.chance * cover }));
      return (dealt(shot) > dealt(hand) ? shot : hand).map((b) => ({ ...b, chance: b.chance * share }));
    });
  const weighed = new Map<number, Weighed>();
  const weigh = (x: number): Weighed => {
    const was = weighed.get(x);
    if (was) return was;
    const has = stands.get(x)!.hp + stands.get(x)!.temp;
    // An enemy sees whether somebody is Bloodied, and not how many Hit Points they have left.
    const w = { hp: nature && enemies.some((f) => f.personId === x) ? seenHp(has, vitals.get(x)!.hpMax) : has, max: vitals.get(x)!.hpMax, output: outputOf(x), incoming: friends.some((f) => f.personId === x) ? incomingOf(x) : [], failed: stands.get(x)!.failures };
    weighed.set(x, w);
    return w;
  };
  const foesLeft = enemies.reduce((sum, f) => sum + stands.get(f.personId)!.hp, 0);
  const sideDeals = mine.reduce((sum, f) => sum + outputOf(f.personId), 0);
  const rounds = Math.min(3, Math.max(1, foesLeft / Math.max(1, sideDeals)));
  const grips = heldBy(lasting, id);

  // ---- whom to go for

  const reached = enemies.filter((f) => m.foe(f.personId));
  // Whom a friend's spell has made something harmless of is let be, while there is anybody else (docs/rulebook.md R290).
  const wild = reached.filter((f) => !letBe({ lasting, fighters: state.fighters, me }, f.personId));
  const could = wild.length > 0 ? wild : reached;
  // Whoever the player pointed out, while they can be got at at all.
  const ordered = reached.find((f) => f.personId === m.told);
  const lastBy = turnsOn(world, storyId, id);
  /** Whom a beast or a thing without a mind goes for: nobody else comes into it. */
  const prey = ((): Fighter | undefined => {
    if (nature !== "beast" && nature !== "mindless") return undefined;
    const held = could.find((f) => heldBy(lasting, f.personId).some((g) => g.by === id));
    const hurt = nature === "beast" ? could.filter((f) => stands.get(f.personId)!.hp * 2 <= vitals.get(f.personId)!.hpMax) : [];
    return held ?? could.find((f) => f.personId === lastBy) ?? near(hurt) ?? near(could);
  })();
  const targets = ordered ? [ordered] : prey ? [prey] : could;
  /** Whom an enemy struck at last: going on with that one needs no reason given. */
  const wasAt = nature ? linesNow(world, storyId).findLast((l) => l.attack?.personId === id)?.attack?.targetId : undefined;
  const goesFor = (at: Fighter): string => {
    if (nature && at.personId === wasAt) return "";
    if (at.personId === m.told) return `${me.name} goes for ${at.name}, as they were asked to.`;
    if (grips.some((g) => g.by === at.personId)) return `${me.name} goes for ${at.name}, who has hold of them.`;
    const ward = wards.get(at.personId);
    if (ward && ward.worth >= 1) return `${me.name} goes for ${at.name}, to draw them off ${ward.of.name}.`;
    if (stands.get(at.personId)!.hp * 2 <= vitals.get(at.personId)!.hpMax) return `${me.name} goes for ${at.name}, who is badly hurt already.`;
    if (at.personId === lastBy) return `${me.name} turns on ${at.name}, who struck at them last.`;
    return nature ? "" : `${me.name} goes for ${at.name}.`;
  };
  /**
   * What going for somebody spares a friend they are after: whoever is struck turns on whoever struck them. Only
   * somebody who stands it better than the friend does draws them off.
   */
  const wards = new Map<number, { worth: number; of: Fighter }>();
  for (const at of could) {
    const after = turnsOn(world, storyId, at.personId);
    const of = mine.find((f) => f.personId === after && f.personId !== id);
    if (!of) continue;
    const [theirs, own] = [weigh(of.personId), weigh(id)];
    const spared = dangerOf(theirs) * lossOf(theirs) - dangerOf(own) * lossOf(own);
    if (theirs.hp * 2 <= theirs.max && own.hp * 2 > own.max && spared > 0) wards.set(at.personId, { worth: 0.35 * spared, of });
  }
  const freesSays = (at: Fighter): string => `${me.name} goes for ${at.name}, to break what holds ${listed(bonds.get(at.personId)!.on.map((f) => (f.personId === id ? "them" : f.name)))}.`;
  const finishSays = (at: Fighter): string => `${me.name} sees to it that ${at.name} does not get up again.`;
  /** Between two worth the same, whoever is at them already. */
  const nearer = (at: number): number => (at === lastBy ? GRUDGE[nature ?? "clever"] : 0) + (wards.get(at)?.worth ?? 0);

  const deeds: Deed[] = [];
  const add = (d: Deed): void => void (d.worth >= LEAST_WORTH && deeds.push(d));

  // ---- what goes on by itself (docs/rulebook.md R264)

  const k: Knows = {
    world, storyId, me, fighters: state.fighters, friends, enemies, here, lasting, rounds, free, takenOf, conditions, weigh, acts, add,
    standing: (x) => stands.get(x)!, sheet: (x) => sheets.get(x)!, max: (x) => vitals.get(x)!.hpMax, ac: (x) => vitals.get(x)!.ac,
    handy: (x) => handy(x), goTo: (x) => goTo(x), dull: nature === "beast" || nature === "mindless",
  };
  const foesDeal = enemies.reduce((sum, f) => sum + outputOf(f.personId), 0);
  const bonds = new Map(targets.flatMap((f) => ((h) => (h ? [[f.personId, h] as const] : []))(holdsOn(k, f.personId, foesDeal))));
  /** What these blows are worth besides, at somebody whose spell holds a friend of theirs: it may end with one of them. */
  const loosens = (at: number, blows: readonly Blow[]): number => ((h) => (h ? h.worth * breaksIt(k, at, blows) : 0))(bonds.get(at));
  const lying = liesThere(k);

  // ---- attacks

  const sheet = sheets.get(id)!;
  let bestBlows = 0;
  /** What their blows would come to with nobody at arm's length and nobody's hand on them. */
  let freeBlows = 0;
  const costOf = (a: Attack): readonly Cost[] | null => {
    if (handsWhy(sheet, lasting, id, a, a.reach === "ranged" ? "ranged" : "melee") || lostNow(world, storyId, lasting, id, a)) return null;
    const cost = attackCost(left, true, sheet, a);
    return "problem" in cost || cost.costs.includes("cleave") || cost.costs.includes("horde") ? null : cost.costs;
  };
  /** What an attack takes hold of somebody with that does them no harm of its own. */
  const seizes = (a: Attack): RiderDone | undefined => ((does) => (does?.what === "grappled" ? does : undefined))(a.damage.length === 0 ? riderDone(a.rider)?.does : undefined);
  const strikes = (): boolean => left.attacked || left.attacks > 0 || left.strikes > 0 || left.blow !== "";
  for (const at of targets) {
    const can = (a: Attack): boolean => costOf(a) !== null && !seizes(a) && m.reaches(a, at.personId) && wieldable(world, { id, name: me.name }, sheet, a);
    const planned = strikes() ? [] : turnOf(id, at.personId, can);
    const more = strikes() ? attacksOf(sheet).filter(can).sort((a, b) => dealt([blowOf(id, at.personId, b)]) - dealt([blowOf(id, at.personId, a)])).slice(0, 1) : [];
    const list = planned.length > 0 ? planned : more.flatMap((a) => Array.from({ length: Math.max(1, left.attacks, left.strikes) }, () => a));
    if (list.length === 0) continue;
    const blows = list.map((a) => blowOf(id, at.personId, a));
    const loose = loosens(at.personId, blows);
    const worth = harmWorth(weigh(at.personId), blows) + nearer(at.personId) + loose;
    bestBlows = Math.max(bestBlows, dealt(blows));
    const costs = costOf(list[0]!) ?? [];
    add({ key: `attack/${at.personId}`, worth, takes: costs.includes("bonus") ? "bonus" : planned.length > 0 ? "action" : "free", says: loose >= 1 && at.personId !== m.told ? freesSays(at) : goesFor(at), run: () => m.strike(at, strikes(), list, costs.includes("bonus"), follows()) });
  }
  // An attack that only takes hold of somebody, a Roper's Tentacle (docs/rulebook.md R273): whoever it has not got yet, and
  // the more so where it can reel them in to its teeth.
  const hauls = rushesOf(sheet).filter(isHaul);
  const allOf = hauls.length > 0 ? readMultiattack(sheet.multiattack, sheet.attacks ?? [], usesOf(sheet)) : [];
  const gripped = [...new Set(lasting.filter((g) => g.what === "grappled" && g.by === id).map((g) => g.personId))];
  /** What its teeth come to at somebody drawn in to it, with these made of the Multiattack already. */
  const bitten = (at: number, made: readonly string[]): number =>
    Math.max(0, ...attacksOf(sheet).filter((a) => a.reach !== "ranged" && a.damage.length > 0).map((a) => harmWorth(weigh(at), [1, 2, 3, 4].filter((n) => holds(allOf, [...made, ...Array.from({ length: n }, () => a.name)])).map(() => blowOf(id, at, a)))));
  for (const a of attacksOf(sheet)) {
    const grip = seizes(a);
    if (!grip || costOf(a) === null || !wieldable(world, { id, name: me.name }, sheet, a)) continue;
    if (grip.most !== undefined && lasting.filter((g) => g.what === "grappled" && g.by === id && g.source === a.name).length + limbsCut(world, storyId, id) >= grip.most) continue;
    for (const at of targets) {
      if (gripped.includes(at.personId) || !m.reaches(a, at.personId)) continue;
      const w = weigh(at.personId);
      const made = [...(left.attacks > 0 ? left.multi : []), a.name];
      const worth = blowOf(id, at.personId, a).chance * (1 + 0.2 * w.output + bindWorth(fresh(["grappled", ...(grip.also ? [grip.also] : [])], at.personId), w, sideDeals) + hauls.reduce((n, h) => Math.max(n, 0.7 * bitten(at.personId, [...made, h.name])), 0));
      add({ key: `seize/${at.personId}`, worth: worth + nearer(at.personId), takes: strikes() ? "free" : "action", says: `${me.name} reaches out for ${at.name}.`, run: () => m.strike(at, strikes(), [a], false, true) });
    }
  }
  for (const haul of hauls) {
    const from = placeOf(id);
    const far = from ? gripped.filter((x) => ((p) => p && feetApart(from, p) > 5)(placeOf(x))) : [];
    const cost = actCost(left, true, sheet, haul.name);
    if (far.length === 0 || "problem" in cost) continue;
    const now = [...(left.attacks > 0 ? left.multi : []), haul.name];
    const worth = Math.max(...far.map((x) => bitten(x, now)));
    add({ key: "haul", worth: worth > 0 ? worth : 0.5, takes: cost.costs.includes("attack") && strikes() ? "free" : "action", says: `${me.name} reels in whoever it holds.`, run: () => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${haul.name}` }, { writing: false }) });
  }
  // Somebody who lies there and gets up again is struck at once more, with what keeps them down.
  for (const l of lying) {
    const way = attacksOf(sheet).filter((a) => keepsDown(a.damage, l) && costOf(a) !== null && m.reaches(a, l.at.personId) && wieldable(world, { id, name: me.name }, sheet, a)).sort((a, b) => blowOf(id, l.at.personId, b).chance - blowOf(id, l.at.personId, a).chance)[0];
    if (!way) continue;
    const costs = costOf(way) ?? [];
    add({ key: `finish/${l.at.personId}`, worth: blowOf(id, l.at.personId, way).chance * l.worth, takes: costs.includes("bonus") ? "bonus" : strikes() ? "free" : "action", says: finishSays(l.at), run: () => m.strike(l.at, true, [way], costs.includes("bonus")) });
  }
  if (grips.length > 0) {
    // Out of the grip a shot has nobody at arm's length, and a blow at anybody is as good as it was before.
    const loose = attacksOf(sheet).filter((a) => a.reach === "ranged" && wieldable(world, { id, name: me.name }, sheet, a));
    for (const at of could) freeBlows = Math.max(freeBlows, ...loose.map((a) => d20Chance(a.bonus, vitals.get(at.personId)!.ac, "normal") * takenOf(a.damage, at.personId)));
  }

  // ---- spells

  const casting = castingView(world, storyId).find((c) => c.personId === id);
  const barred = !casting || !!casting.barred;
  const slotState = casting ? castingOf(spellEvents(world, storyId), id) : null;
  const book = selfIn(world, storyId, id).casting;
  /** What a spell would cost them now and the level it is cast at, or nothing when they cannot cast it this turn. */
  const priceOf = (s: SpellView): { level: number; slot: boolean; free: boolean; takes: "action" | "bonus" | "free" } | null => {
    if (barred || !book || !slotState || s.barred || s.reacts || s.bookOnly || s.lent) return null;
    const time = s.castingTime;
    // What a Legendary Action casts is that one spell and takes nothing of a turn; what only such an action casts waits for one (R252).
    if (left.legend) return left.legend.spell === s.name && !(s.how === "day" && s.left <= 0) && !(s.concentration && casting.holding) ? { level: s.asLevel || s.level, slot: false, free: false, takes: "free" } : null;
    if (s.quick?.legend) return null;
    // "Bonus Action, which you take immediately after hitting": that one goes with a hit of theirs (docs/rulebook.md R265).
    if (!/^(?:Action|Bonus Action)(?: or Ritual)?$/.test(time) && !onHit(s.name)) return null;
    if (s.how === "day" && s.left <= 0) return null;
    // A second spell to concentrate on would end the first.
    if (s.concentration && casting.holding) return null;
    const without = (s.free ?? 0) > 0 && (!s.freeBy?.shared || s.freeBy.self === true);
    let level = s.asLevel || s.level;
    if (s.how === "slot" && !without) {
      const slot = pickSlot(book, slotState, s.level, 0);
      if ("problem" in slot) return null;
      level = slot.level;
    }
    const slot = s.how === "slot" && !without;
    if (!free(spellCost(left, time, slot))) return null;
    return { level, slot, free: without, takes: time.startsWith("Bonus") ? "bonus" : "action" };
  };
  /** How likely they still hold a spell after a round of what comes at them, and how much of its good is left by that. */
  const keep = once(`keep ${id}`, () => 1 - breaksIt(k, id, weigh(id).incoming));
  const heldShare = (s: SpellView): number => (s.concentration ? (1 + keep + keep * keep) / 3 : 1);
  /** Whether a blow that lands could be followed by a spell that goes with it: then their blows are struck one at a time. */
  const follows = (): boolean => (casting?.spells ?? []).some((s) => onHit(s.name)?.dice !== undefined && priceOf(s) !== null);
  /** Casts it, from where it can be cast. */
  const casts = (s: SpellView, targetIds: number[], more: Partial<CastRequest> = {}): void => {
    const first = targetIds.find((x) => x !== id);
    if (first !== undefined && !stepUp(world, storyId, id, first, spellWants(s.name))) throw new UserError("Not from where they can get to.");
    const choice = more.choice ?? (s.choice && s.choice.none === undefined ? s.choice.options[0] : undefined);
    const own = s.freeBy?.self && targetIds.every((x) => x === id) ? { free: true } : {};
    const made = castSpell(world, storyId, { personId: id, spell: s.name, targets: targetIds, ...own, ...more, ...(choice ? { choice } : {}) }, { writing: false });
    // A ward turned it from them (docs/rulebook.md R102): it goes to somebody else, or is lost.
    const other = made.turned ? could.find((f) => !targetIds.includes(f.personId)) : undefined;
    if (!other) return;
    try {
      castSpell(world, storyId, { personId: id, spell: s.name, targets: [other.personId], ...(choice ? { choice } : {}) }, { writing: false });
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
  };
  /** How likely somebody fails their saving throw against a spell of theirs. */
  const failOf = (s: SpellView, c: CastingView, at: number): number => {
    if (s.name === "Web" && traitOf(sheets.get(at)!, "webs")) return 0;
    if (SHAPING.has(s.name) && traitOf(sheets.get(at)!, "fixed")) return 0;
    const ability = s.effect?.save;
    if (!ability) return 1;
    const plan = planCheck(sheets.get(at)!, conditions(at), {
      kind: "save", ability, skill: "", tool: "", disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, againstSpell: true,
      advantage: spellLeaves(s.name)?.fought === true,
      lean: rollLean(world, storyId, at, { kind: "save", ability, skill: "", by: id, spell: true }),
    });
    return 1 - chanceOf(plan, s.own?.dc ?? c.dc);
  };
  /** How likely a spell attack of theirs hits. */
  const hitOf = (s: SpellView, c: CastingView, at: number): number => {
    if (hasFeature(sheets.get(at)!.features, "greater-magic-resistance") || (s.effect?.attack === "ranged" && traitOf(sheets.get(at)!, "reflects"))) return 0;
    const lean = leanAt(id, at);
    const worse = lean.worse.length > 0 || keys(id).some((k) => ATTACK_EFFECTS[k]?.own === "disadvantage" || (ATTACK_EFFECTS[k]?.own === "disadvantage-on-others" && !grips.every((g) => g.by === at))) || (s.effect?.attack === "ranged" && pressed(id));
    const better = lean.better.length > 0 || keys(at).some((k) => ["restrained", "paralyzed", "stunned", "unconscious", "blinded", "petrified"].includes(k));
    return d20Chance(s.own?.bonus ?? c.bonus, vitals.get(at)!.ac, worse === better ? "normal" : worse ? "disadvantage" : "advantage");
  };
  /** What a casting of it does to one of those it is for. */
  const spellBlows = (s: SpellView, c: CastingView, at: number, level: number): Blow[] => {
    const e = s.effect!;
    const dice = effectDice(e, { above: (s.level > 0 ? level - s.level : 0) + stormDice(s), casterLevel: c.level, modifier: s.own?.modifier ?? c.modifier });
    const deals = takenOf(dice.damage, at);
    const count = s.shots ? shotCount(s.shots, { level: s.level, slot: level, casterLevel: c.level }) : 1;
    const fails = failOf(s, c, at);
    const one: Blow = e.attack || (s.name === "Magic Missile" && traitOf(sheets.get(at)!, "reflects")) ? { chance: e.attack ? hitOf(s, c, at) : 0, deals } : e.save ? { chance: e.half ? 1 : fails, deals: e.half ? deals * (fails + (1 - fails) / 2) : deals } : { chance: 1, deals };
    return Array.from({ length: count }, () => one);
  };
  /** Whether one of theirs stands at arm's length of an enemy, where an area would catch them both. */
  const beside = (at: number): number[] => mine.filter((f) => f.personId !== id && (stance.near.get(f.personId)?.has(at) || stance.near.get(at)?.has(f.personId))).map((f) => f.personId);
  /** On a map: whom a spell's area catches when it is cast at somebody from the place they would cast it from. */
  const caughtBy = (s: SpellView, level: number, at: number, steers = false): number[] | null | undefined =>
    board && !s.shots
      ? once(`area ${s.name} ${level} ${at} ${steers}`, () => {
          const me = placeOf(id);
          const way = steers ? undefined : spotFor(world, storyId, id, at, spellWants(s.name));
          return me && way !== null ? areaCatches(world, storyId, { id, name: nameOf(id) }, s.name, level, { ...me, ...(way?.to ?? {}) }, at, steers) : null;
        })
      : undefined;
  const isFoe = (x: number): boolean => enemies.some((f) => f.personId === x);
  const isMine = (x: number): boolean => mine.some((f) => f.personId === x);
  const areaOf = (s: SpellView): number => (s.shots ? 0 : spellWants(s.name).spell.area);

  for (const s of barred ? [] : (casting?.spells ?? [])) {
    if (!casting) break;
    const price = priceOf(s);
    if (!price) continue;
    const { level, takes } = price;
    const cost = price.slot || s.how === "day" ? slotWorth(level, foesLeft) : 0;
    const more: Partial<CastRequest> = price.free ? { free: true } : {};
    const base = { takes, ...(price.slot ? { slot: true as const } : {}) };
    const e = s.effect;
    if (onHit(s.name)) {
      const hit = smiteAt(k, s, level);
      if (hit) add({ ...base, key: `smite/${s.name}/${hit.at.personId}`, first: true, worth: hit.worth - cost, says: "", run: () => casts(s, [hit.at.personId], more) });
      continue;
    }
    // What is only taken in hand now, and strikes with an action of its own (docs/rulebook.md R246).
    if (goesOn(s.name)?.waits) {
      const at = targets[0];
      const more1 = at ? Math.max(0, dealt(spellBlows(s, casting, at.personId, level)) - bestBlows) : 0;
      if (!s.going && at && freeHands(sheet.worn, lasting, id) > 0) add({ ...base, key: `hand/${s.name}`, first: true, worth: (s.level === 0 ? Math.min(4, 1 + more1) : more1 * Math.min(rounds, 3)) - cost, says: s.level === 0 ? `${me.name} calls up a flame to throw.` : `${me.name} calls up ${s.name}.`, run: () => casts(s, [], more) });
      continue;
    }
    // What its dice do not tell the whole good of (spellhelps.ts; docs/rulebook.md R265).
    const quiet = castingsOf(k, s, casting, level, {
      spot: (x) => x === id || m.spellSpot(x, s.name), caught: (x) => caughtBy(s, level, x), beside, foesDeal, sideDeals,
      around: (feet) => enemies.filter((f) => ((a, b) => (a && b ? feetApart(a, b) <= feet : stance.near.get(id)?.has(f.personId) === true))(placeOf(id), placeOf(f.personId))).map((f) => f.personId),
    });
    if (quiet) {
      for (const c of quiet) add({ ...base, key: `keeps/${s.name}/${c.key}`, ...(c.first ? { first: true as const } : {}), worth: c.worth * heldShare(s) - cost, says: c.says, run: () => casts(s, c.targets, { ...more, ...c.more }) });
      continue;
    }
    if (e && e.when === "cast" && e.damage.length > 0) {
      const wide = areaOf(s);
      for (const l of lying) {
        const x = l.at.personId;
        if (!keepsDown(e.damage.map((d) => ({ ...d, plus: d.plus ?? 0, kind: d.kind as DamagePart["kind"] })), l) || !m.spellSpot(x, s.name)) continue;
        const caught = caughtBy(s, level, x);
        if (caught === null || caught?.some(isMine)) continue;
        add({ ...base, key: `finish/${s.name}/${x}`, worth: Math.max(...spellBlows(s, casting, x, level).map((b) => (e.save && e.half ? 1 : b.chance))) * l.worth - cost, says: finishSays(l.at), run: () => casts(s, [x], more) });
      }
      for (const at of targets) {
        if (!m.spellSpot(at.personId, s.name)) continue;
        const laid = caughtBy(s, level, at.personId);
        if (laid === null) continue;
        const list = laid ? [at, ...enemies.filter((f) => f !== at && laid.includes(f.personId))] : wide >= 10 && !m.onMap ? [at, ...targets.filter((f) => f !== at && beside(f.personId).length === 0)].slice(0, wide >= 20 ? 3 : 2) : [at];
        // A small area is laid so that a friend beside them is out of it; a wide one is not so easily.
        const caught = laid ? laid.filter(isMine) : wide >= 10 ? beside(at.personId) : [];
        const bound = leftBy(s.name);
        const worth = list.reduce((sum, f) => sum + harmWorth(weigh(f.personId), spellBlows(s, casting, f.personId, level)) + (bound.length > 0 ? failOrHit(s, casting, f.personId) * bindWorth(fresh(bound, f.personId), weigh(f.personId), sideDeals) * 0.6 : 0), 0) - caught.reduce((sum, x) => sum + (laid || wide >= 20 ? 2 : 0.7) * harmWorth(weigh(x), spellBlows(s, casting, x, level)), 0);
        add({ ...base, key: `cast/${s.name}/${at.personId}`, worth: worth - cost + nearer(at.personId) + list.reduce((n, f) => n + loosens(f.personId, spellBlows(s, casting, f.personId, level)), 0), says: list.length > 1 ? `${me.name} sees a chance to catch more than one of them with ${s.name}.` : `${me.name} turns ${s.name} on ${at.name}: it does more than a blow would.`, run: () => casts(s, laid ? [at.personId] : list.map((f) => f.personId), more) });
      }
      continue;
    }
    if (e && e.when === "cast" && e.heal) {
      const dice = effectDice(e, { above: (s.level > 0 ? level - s.level : 0) + stormDice(s), casterLevel: casting.level, modifier: s.own?.modifier ?? casting.modifier });
      const amount = dice.heal ? averageOf(dice.heal) : 0;
      const order = friends.filter((f) => healable(f.personId)).map((f) => ({ f, worth: healWorth(weigh(f.personId), amount) })).sort((a, b) => b.worth - a.worth);
      const many = /^Mass /.test(s.name) ? MASS_MOST : 1;
      const list = many > 1 ? order.filter((x) => x.worth > 0).slice(0, many) : [];
      if (list.length > 1) add({ ...base, key: `heal/${s.name}`, worth: list.reduce((n, x) => n + x.worth, 0) - cost, says: `${me.name} heals the others: too many of them are hurt.`, run: () => casts(s, list.map((x) => x.f.personId), more) });
      for (const { f, worth } of order.slice(0, 3)) if (m.spellSpot(f.personId, s.name)) add({ ...base, key: `heal/${s.name}/${f.personId}`, worth: worth - cost, says: healSays(f), run: () => casts(s, [f.personId], more) });
      continue;
    }
    // What a spell leaves on somebody: on an enemy that fails its saving throw, or on one of their own.
    const after = spellLeaves(s.name);
    const lasts = Math.min(rounds, 3);
    if (isMark(s.name) && targets[0] && bestBlows > 0) {
      const at = targets.reduce((b, f) => (stands.get(f.personId)!.hp > stands.get(b.personId)!.hp ? f : b));
      add({ ...base, key: `mark/${s.name}`, first: true, arms: true, worth: 3.5 * 0.6 * attacksWith(sheet, attacksOf(sheet)[0]!) * lasts - cost, says: `${me.name} marks ${at.name} before striking.`, run: () => casts(s, [at.personId], more) });
      continue;
    }
    if (!after) continue;
    if (SHAPING.has(s.name)) {
      for (const f of mine) {
        const shape = m.spellSpot(f.personId, s.name) ? mightyShape(k, s.name, f.personId, lasts) : undefined;
        if (shape) add({ ...base, key: `shape/${s.name}/${f.personId}`, worth: shape.worth * heldShare(s) - cost, says: f.personId === id ? `${me.name} takes another shape: the ${shape.form}.` : `${me.name} gives ${f.name} the shape of the ${shape.form}.`, run: () => casts(s, [f.personId], { ...more, choice: shape.form }) });
      }
      // One of several is as good as gone for as long as nobody touches them; the last one would only be waited for.
      for (const at of could.length > 1 ? targets : []) {
        const shape = m.spellSpot(at.personId, s.name) ? harmlessShape(k, s.name, at.personId) : undefined;
        if (shape) add({ ...base, key: `shape/${s.name}/${at.personId}`, worth: failOf(s, casting, at.personId) * 0.9 * outputOf(at.personId) * (lasts / 2) * heldShare(s) - cost, says: `${me.name} means to make a ${shape} of ${at.name}, and have them out of the fight.`, run: () => casts(s, [at.personId], { ...more, choice: shape }) });
      }
      continue;
    }
    if (after.on === "fail" && e?.save && !after.byHp) {
      const wide = areaOf(s);
      for (const at of targets) {
        const laid = caughtBy(s, level, at.personId);
        if (laid === null || laid?.some(isMine)) continue;
        const list = laid ? enemies.filter((f) => laid.includes(f.personId)) : [at, ...targets.filter((f) => f !== at && (wide === 0 || beside(f.personId).length === 0))].slice(0, wide > 0 ? (wide >= 20 && !m.onMap ? 3 : wide >= 10 && !m.onMap ? 2 : 1) : Math.max(1, after.most ?? 1));
        if (!m.spellSpot(at.personId, s.name) || (!laid && wide >= 10 && beside(at.personId).length > 0)) continue;
        const worth = list.reduce((sum, f) => sum + failOf(s, casting, f.personId) * bindWorth(fresh(leftBy(s.name), f.personId), weigh(f.personId), sideDeals), 0);
        add({ ...base, key: `bind/${s.name}/${at.personId}`, worth: worth * (lasts / 2) * heldShare(s) - cost, says: `${me.name} means to keep ${list.length > 1 ? "them" : at.name} from doing worse, with ${s.name}.`, run: () => casts(s, laid ? [at.personId] : list.map((f) => f.personId), more) });
      }
      continue;
    }
    if (after.on !== "target" && after.on !== "self") continue;
    const whats = after.leaves.map((l) => l.what);
    // Out of sight until they strike: a round of blows at them with Disadvantage, and their next with Advantage. So for a
    // Bonus Action it comes after the action, or the blow of that very turn would end it (docs/rulebook.md R248).
    const fades = whats.includes("invisible");
    if (fades && lasting.some((g) => g.personId === id && g.what === "invisible")) continue;
    const late = fades && takes === "bonus";
    if (late && !spent) continue;
    const gains = (x: number): number => {
      if (lasting.some((g) => g.personId === x && whats.includes(g.what))) return 0;
      if (whats.includes("hasted")) return keepsWorth(k, whats, x, after.leaves, lasts, level - s.level);
      const danger = dealt(weigh(x).incoming);
      if (whats.includes("blessed")) return 0.12 * outputOf(x) * 1.6 * lasts;
      if (whats.includes("ac")) return 0.08 * (after.leaves.find((l) => l.what === "ac")!.amount as number) * danger * lasts;
      if (whats.includes("blurred") || whats.includes("duplicates")) return 0.4 * danger * lasts;
      if (fades) return x === id ? 0.45 * danger + 0.25 * outputOf(x) : 0;
      if (whats.includes("favored")) return 2.5 * 0.6 * attacksWith(sheet, attacksOf(sheet)[0]!) * lasts;
      if (whats.includes("cudgel")) return cudgelGain(sheet, casting.modifier + sheet.proficiency, casting.modifier, bestBlows, targets[0] ? vitals.get(targets[0].personId)!.ac : 12) * lasts;
      return keepsWorth(k, whats, x, after.leaves, lasts, level - s.level);
    };
    const list = after.on === "self" || s.onSelf || s.freeBy?.self ? [me] : [...(whats.includes("hp-max") ? friends : mine)].map((x) => ({ x, n: gains(x.personId) })).filter(({ n }, _, all) => n > 0 || all.every((o) => o.n <= 0)).sort((a, b) => b.n - a.n).slice(0, after.most ?? 1).map(({ x }) => x);
    const worth = list.reduce((sum, f) => sum + gains(f.personId), 0);
    // "When the spell ends, the target is Incapacitated and has a Speed of 0 until the end of its next turn": a Haste that
    // is knocked out of their hands costs more than it gave.
    const spoils = whats.includes("hasted") ? list.reduce((n, f) => n + (1 - keep ** Math.ceil(lasts)) * mightOf(k, f.personId), 0) : 0;
    // A Shillelagh is on a Club or a Quarterstaff, and is no use to whoever has neither.
    if (whats.includes("cudgel") && !attacksOf(sheet).some((a) => /^(?:club|quarterstaff)\b/i.test(a.name))) continue;
    add({ ...base, key: `buff/${s.name}`, ...(late ? {} : { first: true as const }), ...(whats.includes("cudgel") || whats.includes("favored") ? { arms: true as const } : {}), worth: worth * heldShare(s) - spoils - cost, says: after.on === "self" || (list.length === 1 && list[0]!.personId === id) ? `${me.name} makes ready with ${s.name}.` : `${me.name} helps the others with ${s.name}.`, run: () => casts(s, after.on === "self" ? [] : list.map((f) => f.personId), more) });
  }

  // What a spell cast before still does: a beam moved onto somebody, a blade that strikes again, a flame in hand.
  for (const s of casting?.spells ?? []) {
    if (!casting) break;
    const held = casting.holding === s.name;
    if (!(held || s.going) || !s.effect || s.effect.damage.length === 0 || s.effect.when === "end") continue;
    const takes = s.going ? [s.going.takes] : againCost(spellText(spellNamed(s.name)!));
    if (spellLeaves(s.name)?.area || !free(takes.length > 0 ? takes : ["action"])) continue;
    if (linesSinceTurn(world, storyId).some((l) => l.cast?.personId === id && l.cast.spell === s.name && !s.going?.waits)) continue;
    const bonus = takes.includes("bonus");
    // Where it stays put unless it is moved, only somebody it is not on already is worth the action.
    // A sphere of fire rolled at them burns them again, beside it already or not.
    const on = (x: number): boolean => s.steers === true && !spellArea(s.name)?.rolls && lasting.some((g) => g.personId === x && g.by === id && g.source === s.name);
    const only = s.repeats ? (casting.on ?? []) : null;
    for (const at of targets) {
      if (on(at.personId) || (only && !only.includes(at.personId)) || (!s.steers && !m.spellSpot(at.personId, s.name))) continue;
      const level = Math.max(s.level, castAt(world, storyId, id, s.name));
      const laid = s.steers ? caughtBy(s, level, at.personId, true) : undefined;
      if (laid === null) continue;
      const caught = laid ? laid.filter(isMine) : s.steers && areaOf(s) >= 10 ? beside(at.personId) : [];
      const worth = harmWorth(weigh(at.personId), spellBlows(s, casting, at.personId, level)) * (s.steers ? 1.3 : 1) - caught.reduce((sum, x) => sum + 2 * dealt(spellBlows(s, casting, x, level)), 0);
      add({ key: `again/${s.name}/${at.personId}`, worth: worth + nearer(at.personId), takes: bonus ? "bonus" : "action", says: s.name === ROLLING ? `${me.name} rolls the sphere at ${at.name}.` : s.steers ? `${me.name} moves ${s.name} onto ${at.name}.` : s.name === "Produce Flame" ? `${me.name} throws the flame at ${at.name}.` : `${me.name} has ${s.name} strike ${at.name} again.`, run: () => casts(s, [at.personId], { again: true, ...(s.choice ? { choice: s.choice.options[0]! } : {}) }) });
    }
  }

  // ---- healing without a spell, and those who are down

  function healable(x: number): boolean {
    const state = stands.get(x)!.state;
    return state !== "dead" && stands.get(x)!.hp < vitals.get(x)!.hpMax && unhealedBy(lasting, x, isSunk(world, storyId, x)) === undefined && traitOf(sheets.get(x)!, "shares")?.does.swarm !== true;
  }
  function healSays(f: Fighter): string {
    const w = weigh(f.personId);
    if (f.personId === id) return w.incoming.length > 0 && w.hp * 2 <= w.max ? `${me.name} heals themselves: another blow could bring them down.` : `${me.name} sees to their own wounds.`;
    if (w.hp <= 0) return `${me.name} goes to ${f.name}, who is down.`;
    return `${me.name} heals ${f.name}: another blow could bring them down.`;
  }
  /** Within arm's length, for a hand laid on somebody. */
  const byHand: Wants = { attack: { name: "", reach: "melee", span: "", bonus: 0, damage: [], rider: "" } };
  const goTo = (x: number): void => {
    if (x !== id && !stepUp(world, storyId, id, x, byHand)) throw new UserError("Not within reach.");
  };
  const handy = (x: number): boolean => x === id || m.onMap || grips.length === 0;

  if (free(["bonus"])) {
    const potions = goodsOf(world, id).things.filter((t) => t.count > 0 && POTIONS[thingKey(t.name)]);
    // The weakest that is enough comes first: they are tried from the smallest, and a bigger one has to be worth more.
    for (const t of potions) {
      const dice = POTIONS[thingKey(t.name)]!;
      for (const f of friends) {
        if (!healable(f.personId) || !handy(f.personId)) continue;
        const says = f.personId === id ? `${me.name} drinks: another blow could bring them down.` : healSays(f);
        add({ key: `potion/${t.name}/${f.personId}`, worth: healWorth(weigh(f.personId), dice.count * 2.5 + dice.plus) - USE_WORTH - dice.count * 0.5, takes: "bonus", says, run: () => {
          goTo(f.personId);
          writeMove(world, storyId, { who: "", you: "", says: f.personId === id ? `${me.name} drinks a ${t.name}.` : `${me.name} gives ${f.name} a ${t.name}.` }, { ...pay(world, storyId, { id, name: me.name }, "bonus") });
          changeGoods(world, storyId, { personId: id, loses: t.name }, { writing: false });
          changeHitPoints(world, storyId, { personId: f.personId, action: "heal", amount: healsFor(world, storyId, f.personId, dice) }, { writing: false });
        } });
      }
    }
  }
  helps(k);
  throwsOf(k, {
    targets, lying, sideDeals, reaches: m.reaches, loosens,
    rest: (x) => {
      const blows = strikes() ? attacksOf(sheet).filter((a) => m.reaches(a, x)).map((a) => blowOf(id, x, a)).sort((a, b) => dealt([b]) - dealt([a])).slice(0, 1) : turnOf(id, x, (a) => m.reaches(a, x) && wieldable(world, { id, name: me.name }, sheet, a)).map((a) => blowOf(id, x, a));
      const left1 = strikes() ? left.attacks - 1 : attacksWith(sheet, { name: "" }) - 1;
      return blows.length === 0 ? [] : Array.from({ length: Math.max(0, left1) }, (_, i) => blows[Math.min(i, blows.length - 1)]!);
    },
  });
  if (free(["action"])) {
    for (const f of friends) {
      // While they burn, steadying them holds only until the fire gets to them again.
      if (stands.get(f.personId)!.state !== "dying" || !handy(f.personId) || onFire(lasting, f.personId)) continue;
      // What is in a healer's kit asks no roll of anybody.
      if (kitIn(withPacks(goodsOf(world, id).things))) {
        add({ key: `aid/${f.personId}`, worth: steadyWorth(weigh(f.personId)), takes: "action", says: `${me.name} kneels by ${f.name}, who is dying.`, run: () => {
          goTo(f.personId);
          useFeature(world, storyId, { personId: id, action: carriedId(HEALERS_KIT), target: f.personId }, { writing: false });
        } });
        continue;
      }
      const chance = bestWay(world, storyId, { id, name: me.name }, "check", 10, "", id, [{ ability: "wis", skill: "medicine" }]).chance;
      add({ key: `aid/${f.personId}`, worth: chance * steadyWorth(weigh(f.personId)), takes: "action", says: `${me.name} kneels by ${f.name}, who is dying.`, run: () => {
        goTo(f.personId);
        writeMove(world, storyId, { who: "", you: "", says: `${me.name} tries to stop the bleeding.` }, { ...pay(world, storyId, { id, name: me.name }, "action") });
        const roll = rollCheckNow(world, storyId, { personId: id, kind: "check", ability: "wis", skill: "medicine", dc: 10, label: `first aid for ${f.name}` }, { writing: false, settles: true });
        if (roll.check?.success) changeHitPoints(world, storyId, { personId: f.personId, action: "aid" }, { writing: false });
      } });
    }
  }

  // ---- getting free

  const slips = !left.legend && unboundOf(lasting, id) !== undefined;
  /** What being where they are costs somebody every round, by what has them there. Without air it is a level of Exhaustion, and the sixth of those is the end of them: a share of all the Hit Points they have, and a greater one each time. */
  const gnawed = (g: Given): number => {
    const hurts = [g.saps, g.starts].reduce((n, p) => n + (p ? takenOf([{ count: p.count, sides: p.sides, plus: p.plus ?? 0, kind: p.kind as DamagePart["kind"] }], g.personId) : 0), 0);
    const air = lasting.find((x) => x.what === "choking" && x.personId === g.personId && x.by === g.by && x.source === g.source);
    return hurts + (air ? vitals.get(g.personId)!.hpMax / Math.max(1, 6 - (air.amount ?? 0)) : 0);
  };
  if (slips || free(["action"])) {
    for (const g of grips) {
      const holder = weigh(g.by);
      const chance = slips ? 1 : bestWay(world, storyId, { id, name: me.name }, "check", g.escape!, "grappled", g.by).chance;
      const grip = blowsOf(g.by, id);
      const w = weigh(id);
      const worth = chance * freeWorth({ restrained: lasting.some((x) => x.personId === id && x.by === g.by && x.source === g.source && x.what === "restrained"), grip: acts(g.by) ? dealt(grip) : 0, sure: gnawed(g), danger: holder.hp > 0 ? fellChance(w.hp, grip) : 0, loss: lossOf(w), better: freeBlows - bestBlows });
      add({ key: `escape/${g.by}`, worth, takes: slips ? "free" : "action", says: nature ? "" : `${me.name} tries to get free: held by ${nameOf(g.by)}, they can neither get away nor fight well.`, run: () => void grab(world, storyId, { personId: id, targetId: g.by, does: "escape" }, { writing: false }) });
    }
  }
  /** What getting somebody out of what an action ends is worth, if it works. */
  const heldWorth = (hold: Given): number => {
    const w = weigh(hold.personId);
    const gnaw = gnawed(hold);
    // Manacles fixed to something hold them in place as well, and on their wrists alone they spoil their blows.
    const fast = hold.what === "restrained" || midst(hold) || lasting.some((g) => g.what === "restrained" && g.personId === hold.personId && g.by === hold.by && g.source === hold.source);
    return freeWorth({ restrained: fast, grip: dealt(w.incoming) * 0.3, sure: gnaw, danger: Math.max(dangerOf(w) * 0.3, gnaw > 0 ? fellChance(w.hp, [{ chance: 1, deals: gnaw }]) : 0), loss: lossOf(w), better: hold.what === "maimed" && !fast ? 0.3 * mightOf(k, hold.personId) : 0 });
  };
  if (free(["action"])) {
    // Somebody reaches in for a friend, where what holds them lets another try (docs/rulebook.md R235).
    for (const hold of nature === "beast" || nature === "mindless" ? [] : freeable(lasting, state.fighters.filter((f) => f.side === me.side && f.personId !== id && here.includes(f.personId) && stands.get(f.personId)!.state !== "dead").map((f) => f.personId))) {
      const at = midst(hold) ? hold.by : hold.personId;
      if (!handy(hold.personId) || (at === hold.personId && !friends.some((f) => f.personId === at))) continue;
      if (board && !spotFor(world, storyId, id, at, byHand)) continue;
      const chance = freeChance(world, storyId, { id, name: me.name }, hold);
      const stings = hold.stings ? takenOf([{ ...hold.stings, plus: hold.stings.plus ?? 0, kind: hold.stings.kind as DamagePart["kind"] }], id) : 0;
      add({ key: `free/${hold.personId}/${hold.source}`, worth: chance * heldWorth(hold) * 0.8 - (stings > 0 ? 0.25 * stings + fellChance(weigh(id).hp, [{ chance: 1, deals: stings }]) * lossOf(weigh(id)) : 0), takes: "action", says: midst(hold) ? `${me.name} goes to pull ${nameOf(hold.personId)} out.` : `${me.name} goes to get ${nameOf(hold.personId)} free.`, run: () => {
        if (!stepUp(world, storyId, id, at, byHand)) throw new UserError("Not within reach.");
        grab(world, storyId, { personId: id, targetId: hold.personId, does: "break", by: hold.by, source: hold.source }, { writing: false });
      } });
    }
    for (const hold of breakable(lasting, id).slice(0, 1)) {
      // Freedom of Movement gets them out of what has no magic in it, for 5 feet of movement (docs/rulebook.md R270).
      const easy = slips && mundane(hold.source);
      const chance = easy ? 1 : freeChance(world, storyId, { id, name: me.name }, hold);
      add({ key: `break/${hold.source}`, worth: chance * heldWorth(hold), takes: easy ? "free" : "action", says: nature ? "" : `${me.name} strains to get free of ${breakRule(hold.source).is ?? hold.source}.`, run: () => void grab(world, storyId, { personId: id, targetId: id, does: "break", by: hold.by, source: hold.source }, { writing: false }) });
    }
  }

  // An attack at a web that holds them, or a friend beside them (rulebook-web.ts). A beast sees to itself alone.
  for (const f of nature === "beast" || nature === "mindless" ? friends.filter((x) => x.personId === id) : friends) {
    const held = webOn(lasting, f.personId);
    const web = held?.web;
    const own = f.personId === id;
    if (!web || !handy(f.personId) || (!own && !m.onMap && vitals.get(id)!.speed <= 0)) continue;
    const able = cutters(world, storyId, { id, name: me.name }, sheet, web).filter((a) => costOf(a) !== null && (own || m.reaches(a, f.personId)));
    const attack = cutsBest(web, able);
    const cost = attack && costOf(attack);
    if (!attack || !cost) continue;
    const plan = planCut(world, storyId, { id, name: me.name }, sheet, attack, held);
    const through = d20Chance(plan.bonus - plan.penalty, plan.ac, plan.mode) * Math.min(1, cutsFor(web, attack.damage) / web.hp);
    const w = weigh(f.personId);
    const worth = plan.cannot ? 0 : through * freeWorth({ restrained: true, grip: dealt(w.incoming) * 0.3, danger: dangerOf(w) * 0.3, loss: lossOf(w), better: own ? freeBlows - bestBlows : 0 }) * (own ? 1 : 0.6);
    add({ key: `cut/${f.personId}`, worth, takes: cost.includes("bonus") ? "bonus" : strikes() ? "free" : "action", says: own ? (nature ? "" : `${me.name} strikes at ${webWord(web)} that holds them.`) : web.limb ? `${me.name} goes at ${webWord(web)} that holds ${f.name}.` : `${me.name} goes to cut ${f.name} out of the web.`, run: () => {
      if (!own && !stepUp(world, storyId, id, f.personId, { attack })) throw new UserError("Not within reach.");
      grab(world, storyId, { personId: id, targetId: f.personId, does: "cut", attack: attack.name }, { writing: false });
    } });
  }

  // ---- what their stat block lets them do besides attack (docs/rulebook.md R225)

  const uses = usesView(world, storyId, id)[0];
  const theirActs = left.legend ? (left.legend.lands && board ? [] : actsNamed(sheet, left.legend.act)) : actsOf(sheet);
  const multi = theirActs.length > 0 ? readMultiattack(sheet.multiattack, sheet.attacks ?? [], theirActs) : [];
  const actSpent = actsSpent(world, storyId, id);
  /** What blows are left of a Multiattack once these are made of it, at whoever it goes for: the best that still fit. */
  const restOf = (made: readonly string[], at: number): Blow[] => {
    const now = [...made];
    const out: Blow[] = [];
    const list = attacksOf(sheet).filter((a) => m.reaches(a, at) && wieldable(world, { id, name: me.name }, sheet, a)).sort((a, b) => dealt([blowOf(id, at, b)]) - dealt([blowOf(id, at, a)]));
    for (let a = list.find((x) => holds(multi, [...now, x.name])); a && out.length < 8; a = list.find((x) => holds(multi, [...now, x.name]))) {
      now.push(a.name);
      out.push(blowOf(id, at, a));
    }
    return out;
  };
  for (const act of theirActs) {
    if (spentWhy(act, actSpent)) continue;
    // Whoever follows a song does so until it ends, and to sing again would end it.
    if (act.sings && lasting.some((g) => g.what === "lured" && g.by === id)) continue;
    const cost = actCost(left, true, sheet, act.name);
    if ("problem" in cost) continue;
    const within = cost.costs.includes("attack");
    const bound = [...act.leaves.map((l) => l.what as string), ...(act.grip?.what ?? []), ...(act.web ? ["restrained"] : []), ...(act.prone ? ["prone"] : []), ...(act.swallows?.what ?? []), ...(act.engulfs?.what ?? []), ...(act.seizes ? ["incapacitated"] : [])];
    const failOfAct = (at: number): number => {
      if (act.sure) return 1;
      const plan = planCheck(sheets.get(at)!, conditions(at), {
        kind: "save", ability: act.ability, skill: "", tool: "", disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, advantage: false, against: bound,
        lean: rollLean(world, storyId, at, { kind: "save", ability: act.ability, skill: "", against: bound, by: id }),
      });
      return 1 - chanceOf(plan, act.dc);
    };
    /** What it is likely to come to for one of those it reaches. */
    const worthAt = (at: number): number => {
      const w = weigh(at);
      const fails = failOfAct(at);
      // Whoever lies there already is lost for good, and it is the stronger for it.
      if (act.who.is === "one" && act.who.down) return fails * (0.5 * lossOf(w) + (act.feeds ? healWorth(weigh(id), averageOf(act.feeds)) : 0));
      const deals = takenOf(act.damage, at);
      const falls = act.fells !== undefined && w.hp <= act.fells.hp;
      const sleeps = falls && act.fells?.leaves;
      if (sleeps) return fails * bindWorth(fresh([sleeps.what], at), w, sideDeals);
      const blows: Blow[] = falls ? [{ chance: fails, deals: w.hp }] : deals > 0 ? [{ chance: act.half ? 1 : fails, deals: act.half ? deals * (fails + (1 - fails) / 2) : deals }] : [];
      // A bare grip keeps them where they are, and lays them open to whoever's own blows are for somebody it holds.
      const holdsOnly = act.grip && act.damage.length === 0 && !keys(at).includes("grappled") ? 1 + 0.2 * w.output : 0;
      // What is inside somebody is digested this turn or the next, and as long again for as long as it stays there.
      const acid = act.swallows && !(act.swallows.size && sizesOver(sheets.get(at)!, { size: act.swallows.size }) > 0) ? takenOf(act.swallows.hurts, at) : 0;
      if (acid > 0) blows.push({ chance: fails, deals: acid });
      // What closes over them is at them from its next turn on, and keeps the air from them.
      const melts = act.engulfs ? takenOf([act.engulfs.saps], at) : 0;
      if (melts > 0) blows.push({ chance: fails, deals: melts });
      const gnaws = holdsOnly + (acid > 0 && act.swallows!.when !== "once" ? acid / 2 : 0) + melts / 2 + [act.grip?.starts, act.grip?.saps].reduce((n, p) => n + (p ? takenOf([p], at) : 0), 0);
      // A web costs whoever is in it a blow to be rid of, besides what it does to them: it counts for all it is worth.
      return harmWorth(w, blows) + fails * (bindWorth(fresh(bound, at), w, sideDeals) * (isFoe(at) && !act.web ? 0.6 : 1) + gnaws + (act.rusts ? RUST_WORTH : 0) + (bound.includes("aged") ? AGED_WORTH : 0) + (act.seizes ? SEIZE_WORTH : 0));
    };
    // What goes over people does it from wherever it catches the most of them, and is walked there first where it has
    // feet of its own for that (engulf.ts; docs/rulebook.md R235).
    if (isOver(act)) {
      const plans = board ? oversFrom(world, storyId, { id, name: me.name }, act) : targets.map((f) => ({ ids: [f.personId], walk: undefined }));
      for (const plan of plans) {
        if (!plan.ids.some((x) => targets.some((f) => f.personId === x))) continue;
        const struck = plan.ids.filter((x) => isFoe(x) && up(x));
        const own = struck.reduce((sum, x) => sum + worthAt(x), 0) - plan.ids.filter(isMine).reduce((sum, x) => sum + 2 * worthAt(x), 0) - (plan.walk?.feet ?? 0) * 0.02;
        const at = struck[0] === undefined ? undefined : state.fighters.find((f) => f.personId === struck[0]);
        if (!at || own <= 0) continue;
        add({ key: `act/${act.name}/${plan.ids.join("/")}`, worth: own + nearer(at.personId), ...(act.bonus ? { first: true as const } : {}), takes: act.bonus ? "bonus" : "action", says: struck.length > 1 ? `${me.name} sees a chance to catch more than one of them.` : goesFor(at), run: () => {
          if (plan.walk && !walkWay(world, storyId, id, plan.walk)) throw new UserError("Not from where they can get to.");
          useFeature(world, storyId, { personId: id, action: `${ACT_ID}${act.name}`, targets: plan.ids }, { writing: false });
        } });
      }
      continue;
    }
    const held = enemies.filter((f) => heldBy(lasting, f.personId).some((g) => g.by === id));
    const fallen = act.who.is === "one" && act.who.down ? state.fighters.filter((f) => f.side !== me.side && here.includes(f.personId) && stands.get(f.personId)!.hp <= 0 && stands.get(f.personId)!.state !== "dead") : [];
    for (const at of act.who.is === "held" ? held.slice(0, 1) : act.who.is === "one" && act.who.down ? fallen : targets) {
      const way = act.who.is === "held" ? undefined : spotFor(world, storyId, id, at.personId, actWants(act));
      if (way === null) continue;
      // Off a map, a wide area catches whoever else no friend of theirs stands beside, and a friend where one does.
      const wide = !board && act.who.is === "area" ? act.who.area.feet : 0;
      const more = wide > 10 ? targets.concat(could).filter((f, n, all) => f !== at && all.indexOf(f) === n && beside(f.personId).length === 0).slice(0, 2) : [];
      const named = act.who.is === "held" ? [] : [at.personId, ...more.map((f) => f.personId)];
      const got = actReaches(world, storyId, { id, name: me.name }, act, named, way?.to);
      if ("problem" in got) continue;
      const struck = got.ids.filter((x) => (isFoe(x) && up(x)) || fallen.some((f) => f.personId === x));
      const friendly = [...got.ids.filter(isMine), ...(wide > 10 && !(act.who.is === "area" && act.who.foes) ? beside(at.personId) : [])];
      const own = struck.reduce((sum, x) => sum + worthAt(x), 0) - friendly.reduce((sum, x) => sum + 2 * worthAt(x), 0);
      if (own <= 0) continue;
      const after = within ? harmWorth(weigh(at.personId), restOf([...(left.attacks > 0 ? left.multi : []), act.name], at.personId)) : 0;
      add({
        key: `act/${act.name}/${at.personId}`,
        worth: own + after - (act.limit?.is === "day" ? USE_WORTH : 0) + nearer(at.personId),
        // What is printed as a Bonus Action comes before the blows, which are the better for it.
        ...(act.bonus ? { first: true as const } : {}),
        takes: act.bonus ? "bonus" : left.attacks > 0 && within ? "free" : "action",
        says: fallen.length > 0 ? `${me.name} bends over ${at.name}, who lies there.` : struck.length > 1 ? `${me.name} sees a chance to catch more than one of them.` : goesFor(at),
        run: () => {
          if (named.length > 0 && !stepUp(world, storyId, id, at.personId, actWants(act))) throw new UserError("Not from where they can get to.");
          useFeature(world, storyId, { personId: id, action: `${ACT_ID}${act.name}`, ...(act.who.is === "one" ? { target: at.personId } : named.length > 0 ? { targets: named } : {}) }, { writing: false });
        },
      });
    }
  }

  // For a Legendary Action that is all there is, but for going nearer where it lets them and nobody is within reach.
  if (left.legend) {
    const at = targets[0];
    const { lands } = left.legend;
    const does = legendsOf(sheet)?.all.find((l) => l.name === left.legend!.name);
    const feet = board && lands ? walkOf(world, storyId, id, board) : null;
    const from = placeOf(id);
    const uses = (action: string, ids: number[]): void => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${action}`, targets: ids }, { writing: false });
    const nearTo = (spot: Stand, far: number): Fighter[] => state.fighters.filter((f) => f.personId !== id && up(f.personId) && ((p) => p && feetApart(p, spot) <= far)(placeOf(f.personId)));
    // What it does to whoever is near where they are gone to, or were.
    const act = does?.act?.who.is === "area" ? does.act : undefined;
    const reach = act?.who.is === "area" ? act.who.area.feet : 0;
    const comesTo = (spot: Stand): { worth: number; ids: number[] } => {
      const near = nearTo(spot, reach);
      const one = (x: number): number => harmWorth(weigh(x), [{ chance: 1, deals: takenOf(act!.damage, x) * (act!.half ? 0.75 : 1) }]);
      return { worth: near.reduce((n, f) => n + (isFoe(f.personId) ? one(f.personId) : isMine(f.personId) ? -2 * one(f.personId) : 0), 0), ids: near.map((f) => f.personId) };
    };
    if (board && feet?.blink && from && lands) {
      const danger = dealt(incomingOf(id));
      if (left.blow !== "") {
        const attack = attacksOf(sheet).find((a) => a.name === left.blow);
        for (const x of attack ? targets.filter((f) => !m.reaches(attack, f.personId)) : []) {
          const there = jumpSpot(board, feet, lands, (to) => (spotFor(world, storyId, id, x.personId, { attack: attack! }, { ...feet, walker: { ...feet.walker, x: to.x, y: to.y }, feet: 0 }) ? -feetApart(to, from) : null));
          if (there) add({ key: `lands/${x.personId}`, worth: harmWorth(weigh(x.personId), [blowOf(id, x.personId, attack!)]), takes: "free", says: "", run: () => {
            landAt(world, storyId, { id, name: me.name }, there.at);
            return m.strike(x, true, [attack!], false);
          } });
        }
      } else if (act && left.legend.act === act.name) {
        // Gone from among those who crowd them, who are hurt as they go; or into the middle of them.
        const here = comesTo(from);
        const there = jumpSpot(board, feet, lands, (to) => {
          const gain = danger - dealt(incomingOf(id, to)) - feetApart(to, from) * 0.02;
          return does!.lands?.after ? gain : comesTo(to).worth + Math.min(0, gain) * 0.5;
        });
        const worth = does!.lands?.after ? here.worth + Math.max(0, there?.worth ?? 0) * 0.8 : (there?.worth ?? 0);
        if (there && (!does!.lands?.after || here.ids.length > 0)) add({ key: "lands", worth, takes: "free", says: "", run: () => {
          if (does!.lands?.after) uses(act.name, here.ids);
          landAt(world, storyId, { id, name: me.name }, there.at);
          if (!does!.lands?.after) uses(act.name, comesTo(there.at).ids);
        } });
      }
    }
    // A shield for whoever of theirs needs it most.
    if (does?.shields && left.legend.act === does.name) {
      const { feet: far, gains, ac } = does.shields;
      const more = (gains.count * (gains.sides + 1)) / 2;
      for (const f of mine) {
        const to = placeOf(f.personId);
        if (f.personId !== id && from && to && feetApart(from, to) > far) continue;
        const w = weigh(f.personId);
        const less = w.incoming.map((b) => ({ ...b, chance: Math.max(0.05, b.chance - ac * 0.05) }));
        add({ key: `shields/${f.personId}`, worth: (dangerOf(w) - fellChance(w.hp + more, less)) * lossOf(w) + (Math.min(more, dealt(w.incoming)) + dealt(w.incoming) - dealt(less)) * 0.3, takes: "free", says: "", run: () => {
          writeMove(world, storyId, { who: "", you: "", says: `${me.name} puts a shimmering shield about ${f.personId === id ? "themselves" : f.name}.` }, { spends: { personId: id, costs: ["given"] }, gives: [{ what: "ac", personId: f.personId, who: f.name, by: id, source: does.name, until: "end", amount: ac }] });
          changeHitPoints(world, storyId, { personId: f.personId, action: "temp", amount: Math.max(stands.get(f.personId)!.temp ?? 0, Array.from({ length: gains.count }, () => dieOf(id, gains.sides)).reduce((a, b) => a + b, 0)) }, { writing: false });
        } });
      }
    }
    // Nearer, where there is nobody yet to strike; after a spell that hides them, as far as it lets them fly.
    // Or off through the water, from behind its own ink (ink.ts; docs/rulebook.md R287).
    if (left.legend.flees) {
      const way = left.legend.part ? swimsClear(world, storyId, id) : null;
      if (way) add({ key: "off", worth: NEARER_WORTH, takes: "free", says: "", run: () => void walkWay(world, storyId, id, way) });
    } else if (board && at && left.legend.part && left.legend.spell === undefined && deeds.length === 0) {
      const way = runsNearer(world, storyId, id, at.personId, { dash: false });
      if (way) add({ key: `nearer/${at.personId}`, worth: NEARER_WORTH, takes: "free", says: "", run: () => void walkWay(world, storyId, id, way) });
    }
    return deeds;
  }

  // ---- what their class gives

  const can = (action: string): boolean => uses?.actions.some((a) => a.id === action && a.why === "") === true;
  const use = (action: string, more: Record<string, unknown> = {}) => (): void => void useFeature(world, storyId, { personId: id, action, ...more }, { writing: false });
  const cls = classStateOf(sheet);
  if (can("second-wind") && healable(id)) add({ key: "second-wind", worth: healWorth(weigh(id), 5.5 + levelIn(cls, "fighter")) - USE_WORTH, takes: "bonus", says: `${me.name} catches their breath: another blow could bring them down.`, run: use("second-wind") });
  if (can("lay-on-hands")) {
    const pool = uses!.counted.find((c) => c.id === "lay-on-hands")?.left ?? 0;
    for (const f of friends) {
      if (!healable(f.personId) || !handy(f.personId)) continue;
      const amount = Math.min(pool, vitals.get(f.personId)!.hpMax - stands.get(f.personId)!.hp);
      if (amount > 0) add({ key: `lay-on-hands/${f.personId}`, worth: healWorth(weigh(f.personId), amount) - USE_WORTH, takes: "bonus", says: healSays(f), run: () => {
        goTo(f.personId);
        use("lay-on-hands", { target: f.personId, amount })();
      } });
    }
  }
  if (can("rage") && !casting?.holding && attacksOf(sheet).some((a) => a.reach !== "ranged") && targets.length > 0) add({ key: "rage", first: true, arms: true, worth: rounds * (rageDamage(levelIn(cls, "barbarian")) * 0.65 * attacksWith(sheet, attacksOf(sheet)[0]!) + 0.35 * dealt(weigh(id).incoming)) - USE_WORTH, takes: "bonus", says: `${me.name} lets the anger come.`, run: use("rage") });
  if (can("flurry-of-blows") && left.attacked && targets.length > 0 && bestBlows > 0) add({ key: "flurry-of-blows", worth: bestBlows * 1.6 - USE_WORTH, takes: "bonus", says: `${me.name} presses the attack.`, run: use("flurry-of-blows") });
  if (can("action-surge") && left.actions <= 0 && left.attacks <= 0 && !left.magic) {
    const at = targets.find((f) => m.foe(f.personId));
    const again = at ? harmWorth(weigh(at.personId), blowsOf(id, at.personId)) : 0;
    if (again > 6 && foesLeft > again) add({ key: "action-surge", worth: again - 4, takes: "free", says: `${me.name} does not stop there.`, run: use("action-surge") });
  }
  if (can("bardic-inspiration")) {
    const to = mine.filter((f) => f.personId !== id && !lasting.some((g) => g.personId === f.personId && g.source === "Bardic Inspiration")).sort((a, b) => outputOf(b.personId) - outputOf(a.personId))[0];
    if (to) add({ key: "bardic-inspiration", worth: 0.2 * outputOf(to.personId) + 0.8, takes: "bonus", says: `${me.name} calls out to ${to.name}.`, run: use("bardic-inspiration", { target: to.personId }) });
  }

  // ---- guarding themselves, and helping somebody else's blow

  if (free(["action"]) && !stance.guard.has(id) && vitals.get(id)!.speed > 0) add({ key: "guard", worth: guardWorth(weigh(id)), takes: "action", says: `${me.name} thinks first of staying on their feet.`, run: () => void writeMove(world, storyId, { who: "", you: "", says: "", guard: [{ personId: id, who: me.name }] }, { ...pay(world, storyId, { id, name: me.name }, "action") }) });
  if (free(["action"])) {
    for (const at of targets) {
      const ally = mine.filter((f) => f.personId !== id && beside(at.personId).includes(f.personId)).sort((a, b) => outputOf(b.personId) - outputOf(a.personId))[0];
      if (ally && handy(at.personId) && (m.onMap || stance.near.get(id)?.has(at.personId))) add({ key: `help/${at.personId}`, worth: 0.25 * outputOf(ally.personId), takes: "action", says: `${me.name} draws ${at.name}'s eye, so that ${ally.name} can strike.`, run: () => {
        goTo(at.personId);
        grab(world, storyId, { personId: id, targetId: at.personId, does: "help" }, { writing: false });
      } });
    }
  }
  // Nobody is to be got at, and somebody up in the air comes down to strike: a blow is ready for when they do
  // (docs/rulebook.md R215, R236).
  if (free(["action"]) && left.reaction && !deeds.some((d) => d.key.startsWith("attack/"))) {
    const comes = could.filter((f) => highOf(f.personId) > highOf(id) && acts(f.personId) && attacksOf(sheets.get(f.personId)!).some((a) => a.reach !== "ranged" && gets(f.personId, a, placeOf(id), highOf(id))));
    const hands = comes.length > 0 ? (readyView(world, storyId, id)?.attacks ?? []).filter((a) => a.how === "melee").flatMap((a) => attacksOf(sheet).find((x) => x.name === a.name) ?? []) : [];
    const best = comes.flatMap((f) => hands.map((a) => ({ f, a, worth: 0.6 * harmWorth(weigh(f.personId), [blowOf(id, f.personId, a)]) }))).sort((a, b) => b.worth - a.worth)[0];
    if (best) add({ key: "wait", worth: best.worth, takes: "action", says: `${me.name} waits for ${best.f.name} to come down.`, run: () => void grab(world, storyId, { personId: id, targetId: id, does: "ready", on: "near", attack: best.a.name, how: "melee" }, { writing: false }) });
  }
  // ---- somebody they have lost sight of

  // Whoever is hidden is looked for once nobody in sight is left to go for (docs/rulebook.md R202, R210).
  if (free(["action"]) && could.every((f) => stance.hidden.has(f.personId))) {
    const whom = searchView(world, storyId, id)?.whom[0];
    if (whom) add({ key: "search", worth: findWorth(whom.chance, bestBlows, sideDeals - outputOf(id), outputOf(whom.personId)), takes: "action", says: `${me.name} has lost sight of ${whom.name}, and looks for them.`, run: () => void searchOut(world, storyId, { personId: id }, { writing: false }) });
  }

  // ---- a light, where the dark hides whoever can see them

  // Nobody lights one beside a friend who is hiding in that dark (docs/rulebook.md R245).
  const from = placeOf(id);
  if (from && board!.ground.light && !mine.some((f) => stance.hidden.has(f.personId))) {
    /** What a light that reaches so far would show each of their own, who cannot see it now and is seen. */
    const shows = (feet: number): number =>
      lightWorth(mine.map((f) => {
        const shown = enemies.filter((x) => ((at) => at && feetApart(from, at) <= feet)(placeOf(x.personId)) && unseenNow(world, storyId, f.personId, x.personId)?.source === DARK && !unseenNow(world, storyId, x.personId, f.personId));
        return { share: shown.length / enemies.length, own: outputOf(f.personId), comes: dealt(weigh(f.personId).incoming) };
      }));
    const says = nature ? "" : `${me.name} cannot fight what nobody can see, and makes a light.`;
    if (free(["bonus"])) {
      const things = goodsOf(world, id).things;
      for (const l of LAMPS) {
        const t = l.cone || lampsOf(lasting, id).length > 0 ? undefined : lampIn(things, l);
        const fuel = l.oil ? things.find((x) => x.count > 0 && thingKey(x.name) === thingKey("Oil")) : t;
        const worth = t && fuel ? shows(l.glow.bright + l.glow.dim) : 0;
        if (worth < LEAST_WORTH) continue;
        const can = lampsNow(world, storyId, { id, name: me.name }, here, true)!;
        if (!can.hand || !(can.flame || things.some((x) => x.count > 0 && thingKey(x.name) === thingKey(TINDERBOX)))) continue;
        add({ key: `light/${l.name}`, first: true, worth, takes: "bonus", says, run: () => {
          writeMove(world, storyId, { who: "", you: "", says: lampLine(me.name, l, { name: l.name, to: "up" }) }, { ...pay(world, storyId, { id, name: me.name }, "bonus"), ...lampTurned(world, storyId, { id, name: me.name }, { name: l.name, to: "up" }) });
          changeGoods(world, storyId, { personId: id, loses: fuel!.name }, { writing: false });
          // It goes to the ground at once where the hand is needed for what they fight with.
          const next = enemies[0] ? turnOf(id, enemies[0].personId, () => true)[0] : undefined;
          const now = lastingNow(world, storyId);
          if (!next || !handsWhy(sheet, now, id, next, next.reach === "ranged" ? "ranged" : "melee")) return;
          const down = { name: l.name, from: "up", to: "down" } as const;
          writeMove(world, storyId, { who: "", you: "", says: lampLine(me.name, l, down) }, lampTurned(world, storyId, { id, name: me.name }, down));
        } });
      }
    }
    const spark = free(["action"]) ? casting?.spells.find((s) => s.name === "Light" && !s.barred) : undefined;
    if (spark) add({ key: "light/Light", worth: shows(40), takes: "action", says, run: () => casts(spark, []) });
  }

  // ---- where they stand

  const badly = (w: Weighed): boolean => w.hp * 2 <= w.max && dangerOf(w) >= 0.15;
  const feet = board ? walkOf(world, storyId, id, board) : null;
  // Gone in a mist, out of somebody's grip or from beside whoever could bring them down (docs/rulebook.md R265). It
  // comes last: whatever else is worth their action is done first, where they stand.
  const mist = casting?.spells.find((s) => s.name === "Misty Step");
  const step = mist && board && feet && placeOf(id) && left.blow === "" && (grips.length > 0 || badly(weigh(id))) ? priceOf(mist) : null;
  if (mist && step && board && feet) {
    const w = weigh(id);
    const from = placeOf(id)!;
    const risk = (at: Stand): number => ((blows) => 0.6 * dealt(blows) + fellChance(w.hp, blows) * lossOf(w))(incomingOf(id, at));
    const now = risk(from);
    const loose = grips.length > 0 ? freeWorth({ restrained: keys(id).includes("restrained"), grip: 0, danger: 0, loss: 0, better: freeBlows - bestBlows, sure: grips.reduce((n, g) => n + gnawed(g), 0) }) : 0;
    // As far from all of them as it carries, and on foot from there: the spell takes none of their own feet.
    const foes = enemies.flatMap((f) => (acts(f.personId) ? (placeOf(f.personId) ?? []) : []));
    const to = jumpSpot(board, feet, MIST_FEET, (at) => ((n) => (n <= 60 ? n - feetApart(at, from) * 0.02 : null))(Math.min(...foes.map((p) => feetApart(p, at)))));
    const pace = grips.length > 0 ? (sheet.vitals?.speed ?? 0) : feet.feet;
    const on = to && waysOf(board.ground, { ...feet, walker: { ...feet.walker, x: to.at.x, y: to.at.y }, strikers: [] }, pace);
    const gain = to && on ? now - Math.min(risk(to.at), ...[...on.clean.values()].flatMap((s) => (s.taken || s.inside ? [] : [risk({ ...from, x: s.x, y: s.y })]))) : 0;
    const good = loose + Math.max(0, gain) - (step.slot ? slotWorth(step.level, foesLeft) : 0);
    if (to) add({ key: "mist", worth: spent ? good : Math.min(good, LEAST_WORTH), takes: step.takes, ...(step.slot ? { slot: true as const } : {}), says: grips.length > 0 ? `${me.name} slips out of the grip in a silvery mist.` : `${me.name} is gone in a silvery mist: another blow could bring them down.`, run: () => {
      casts(mist, [], step.free ? { free: true } : {});
      landAt(world, storyId, { id, name: me.name }, to.at);
    } });
  }
  const quick = quickOf(sheet, inGloom(world, storyId, id));

  // Whoever runs for a Bonus Action gets at somebody their own feet would not reach, and has their action still
  // (docs/rulebook.md R227).
  if (board && feet && !feet.cannot && quick.dash && free(["bonus"]) && left.actions > 0 && grips.length === 0 && !attacksOf(sheet).some((a) => could.some((f) => m.reaches(a, f.personId)))) {
    for (const at of targets) {
      const ways = attacksOf(sheet).flatMap((a) => {
        const way = wieldable(world, { id, name: me.name }, sheet, a) ? spotFor(world, storyId, id, at.personId, { attack: a }, { ...feet, feet: feet.dashed }) : null;
        return way && way.feet > feet.feet ? [{ way, worth: harmWorth(weigh(at.personId), Array.from({ length: attacksWith(sheet, a) }, () => blowOf(id, at.personId, a))) }] : [];
      });
      const best = ways.sort((a, b) => b.worth - a.worth)[0];
      if (best) add({ key: `run/${at.personId}`, first: true, worth: best.worth, takes: "bonus", says: goesFor(at), run: () => void walkWay(world, storyId, id, best.way, { dash: true }) });
    }
  }

  // What their stat block has to get at somebody, or away from them, for a Bonus Action (rushes.ts; docs/rulebook.md R229).
  for (const rush of free(["bonus"]) ? rushesOf(sheet).filter((r) => !r.action) : []) {
    const { does } = rush;
    const press = (more: Record<string, unknown> = {}): void => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${rush.name}`, ...more }, { writing: false });
    const held = spentWhy(rush, actSpent) !== "";
    // More of their own blows, right after one at somebody who bleeds already: at once, or it is gone.
    if (does.is === "rampages") {
      const attack = attacksOf(sheet).find((a) => a.name === does.attack);
      if (held || !attack || bloodOn(linesNow(world, storyId), id) === undefined) continue;
      const on = feet && !feet.cannot ? { ...feet, feet: feet.feet + Math.floor(vitals.get(id)!.speed / 2) } : feet;
      for (const at of targets) {
        if (board && !spotFor(world, storyId, id, at.personId, { attack }, on)) continue;
        add({ key: `rampage/${at.personId}`, first: true, worth: harmWorth(weigh(at.personId), [blowOf(id, at.personId, attack)]), takes: "bonus", says: `The sight of blood drives ${me.name} on.`, run: () => press() });
      }
      continue;
    }
    // Once its blows are struck, whom it has hold of is carried up and dropped, from as high as it gets them.
    if (does.is === "swoops") {
      const up = heightOf(lasting, id) + swoopFeet(world, storyId, id);
      for (const at of held || !spent ? [] : could.filter((f) => holding(lasting, id).some((g) => g.personId === f.personId))) {
        const worth = harmWorth(weigh(at.personId), [{ chance: 1, deals: takenOf([{ count: fallDice(up), sides: 6, plus: 0, kind: "Bludgeoning" }], at.personId) }]);
        if (worth > 0) add({ key: `swoop/${at.personId}`, worth, takes: "bonus", says: `${me.name} carries ${at.name} up into the air.`, run: () => press({ target: at.personId }) });
      }
      continue;
    }
    if (held || !board || !feet || (feet.cannot && does.is !== "teleports") || (does.is === "teleports" && tetheredIn(lasting, id))) continue;
    const from = placeOf(id)!;
    /** What their blows come to at somebody they get at from there, with so many feet still to walk. Nothing when they do not. */
    const worthFrom = (at: number, there: Stand, walks: number): number =>
      Math.max(0, ...attacksOf(sheet).flatMap((a) =>
        costOf(a) !== null && wieldable(world, { id, name: me.name }, sheet, a) && spotFor(world, storyId, id, at, { attack: a }, { ...feet, walker: { ...feet.walker, x: there.x, y: there.y }, feet: walks }) ? [harmWorth(weigh(at), Array.from({ length: attacksWith(sheet, a) }, () => blowOf(id, at, a)))] : []));
    const far = left.actions > 0 && !attacksOf(sheet).some((a) => could.some((f) => m.reaches(a, f.personId)));
    if (far && grips.length === 0) {
      for (const at of targets) {
        const to = placeOf(at.personId);
        if (!to) continue;
        const near = (there: Stand): number => -feetApart(there, to) - feetApart(there, from) / 1000;
        const jump = does.is === "teleports" || does.is === "leaps" ? jumpSpot(board, feet, does.feet, near, does.is === "teleports" && does.trees ? { trees: does.trees, unseen: true } : {})?.at : undefined;
        const run = does.is === "charges" ? chargeAt(world, storyId, { id, name: me.name }, does.half, at.personId, does.swims) : undefined;
        const walks = does.is === "leaps" ? feet.feet - does.costs : feet.feet;
        const worth = jump && walks >= 0 ? worthFrom(at.personId, jump, walks) : run ? worthFrom(at.personId, { ...from, ...run.to }, walks) : does.is === "hastens" ? worthFrom(at.personId, from, feet.dashed) : does.is === "prowls" || (does.is === "darts" && vitals.get(id)!.sunk === true && vitals.get(id)!.swim !== undefined) ? worthFrom(at.personId, from, feet.feet + Math.floor(vitals.get(id)!.speed / (does.is === "darts" && does.half ? 2 : 1))) : 0;
        if (worth <= 0) continue;
        add({ key: `rush/${at.personId}`, first: true, worth, takes: "bonus", says: goesFor(at), run: () => {
          press(run ? { target: at.personId } : {});
          if (jump) landAt(world, storyId, { id, name: me.name }, jump);
        } });
      }
    }
    // Whoever hangs in its web is drawn in to where its blows get at them, this turn or the next, and away from their friends.
    if (does.is === "reels") {
      for (const at of could.filter((f) => lasting.some((g) => g.what === "restrained" && g.by === id && g.source === does.by && g.personId === f.personId))) {
        const to = placeOf(at.personId);
        if (!to || feetApart(from, to) > does.within || feetApart(from, to) <= 5) continue;
        const there = { ...to, ...drawnTo(board.ground, to, from, board.stands.filter((s) => s.personId !== at.personId), does.feet) };
        const near = attacksOf(sheet).filter((a) => a.reach !== "ranged" && feetApart(from, there) <= reachFeet(a.span) + (left.actions > 0 ? feet.feet : 0));
        const worth = Math.max(0, ...near.map((a) => harmWorth(weigh(at.personId), [blowOf(id, at.personId, a)]))) * (left.actions > 0 ? 1 : 0.5);
        if (worth > 0) add({ key: `reel/${at.personId}`, first: true, worth, takes: "bonus", says: `${me.name} draws ${at.name} in.`, run: () => press({ target: at.personId }) });
      }
    }
    // Once its blows are struck it is gone again from whoever it struck, near enough to come back.
    if (does.is === "teleports" && spent && left.blow === "") {
      const here = dealt(incomingOf(id));
      const gain = here > 1 ? jumpSpot(board, feet, does.trees ? does.feet : Math.min(does.feet, 60), (at) => (enemies.some((f) => ((p) => p && feetApart(p, at) <= 60)(placeOf(f.personId))) ? here - dealt(incomingOf(id, at)) - feetApart(at, from) * 0.02 : null), does.trees ? { trees: does.trees, unseen: true } : {}) : null;
      if (gain && gain.worth > 0) add({ key: "rush/away", worth: gain.worth * 0.8, takes: "bonus", says: `${me.name} is gone from beside them.`, run: () => {
        press();
        landAt(world, storyId, { id, name: me.name }, gain.at);
      } });
    }
  }

  // Another to fight beside it, out of somebody who has just died (raises.ts; docs/rulebook.md R258): as much as its blows
  // come to in the turns it is likely to have.
  for (const raise of free(["action"]) ? raisesOf(sheet) : []) {
    const body = bodiesFor(world, storyId, { id, name: me.name }, raise)[0];
    if (body === undefined || raiseWhy(world, storyId, { id, name: me.name }, raise) !== "") continue;
    const worth = RISEN_TURNS * Math.max(0, ...could.map((f) => harmWorth(weigh(f.personId), [{ chance: 0.5, deals: takenOf(risenBlow(raise), f.personId) }])));
    if (worth > 0) add({ key: `raise/${body}`, worth, takes: "action", says: `${me.name} calls a spirit out of the dead.`, run: () => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${raise.name}`, target: body }, { writing: false }) });
  }

  // A Werewolf that came as a person has no Bite, and as a wolf no bow: an enemy takes the shape in which it has most of
  // what is its own, before anything else (forms.ts; docs/rulebook.md R274). Nobody beside the player gives themselves
  // away like that unasked.
  // A body that cannot move is no use to whoever is in it (possess.ts; docs/rulebook.md R276).
  const body = bodyOf(lasting, id);
  if (body && free(["bonus"]) && limpWhy(world, storyId, id)) add({ key: "leaves", first: true, worth: HAD_ENOUGH, takes: "bonus", says: `${me.name} has no more use for ${body.who}.`, run: () => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${LEAVE}` }, { writing: false }) });

  const shift = me.side === "against" && enemies.length > 0 ? shiftOf(sheet) : undefined;
  if (shift?.bonus && free(["bonus"]) && shiftWhy(world, storyId, { id, name: me.name }, shift) === "") {
    const to = betterForm(selfIn(world, storyId, id), shift, formNow(shift, lasting, id));
    if (to) add({ key: `shape/${to.id}`, first: true, worth: HAD_ENOUGH, takes: "bonus", says: `${me.name} will not fight in this shape.`, run: () => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${shift.name}`, choice: to.id }, { writing: false }) });
  }

  // What it puts about itself and keeps its mind on (veils.ts; docs/rulebook.md R249): blows at it with Disadvantage and
  // its own with Advantage, from everybody who sees nothing there. A friend who would be left in the dark with them
  // keeps it from being spread; and what takes a Bonus Action and ends with a blow of its own comes after the action.
  for (const veil of veilsOf(sheet)) {
    const { does } = veil;
    const press = (): void => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${veil.name}` }, { writing: false });
    // Out of the Ethereal Plane to strike, and into it again once the blows are struck, out of reach of everybody's. And what
    // can burn does, where it is not light already (docs/rulebook.md R256).
    if (isToggle(does)) {
      const on = veiledBy(lasting, id, veil);
      if (!free([veil.bonus ? "bonus" : "action"])) continue;
      const key = `veil/${veil.name}`;
      if (does.is === "burns") {
        if (!on && inGloom(world, storyId, id)) add({ key, worth: BLAZE_WORTH, takes: "bonus", says: `${me.name} lights up the dark.`, run: press });
      } else if (on) {
        if (enemies.length > 0) add({ key, first: true, worth: HAD_ENOUGH, takes: "bonus", says: `${me.name} comes out of nowhere.`, run: press });
      } else if (spent && left.blow === "") {
        const here = dealt(incomingOf(id));
        if (here > 1) add({ key, worth: here, takes: "bonus", says: `${me.name} is gone from beside them.`, run: press });
      }
      continue;
    }
    if (!free([veil.bonus ? "bonus" : "action"]) || spentWhy(veil, actSpent) || veiledBy(lasting, id, veil) || (heldNow(world, storyId).some((h) => h.by === id))) continue;
    if (does.is === "vanishes" && ((veil.bonus && !spent) || lasting.some((g) => g.personId === id && g.what === "invisible"))) continue;
    const blind = (x: number): boolean => ((s) => !s.all && !(does.is === "darkens" && s.dark))(sightOf(world, storyId, x));
    if (does.is === "darkens" && mine.some((f) => f.personId !== id && blind(f.personId))) continue;
    const lost = enemies.length > 0 ? enemies.filter((f) => blind(f.personId)).length / enemies.length : 0;
    const gain = (0.45 * dealt(weigh(id).incoming) + 0.25 * outputOf(id)) * lost;
    add({
      key: `veil/${veil.name}`,
      worth: does.is === "darkens" ? gain * Math.min(rounds, 3) - USE_WORTH : gain,
      takes: veil.bonus ? "bonus" : "action",
      says: does.is === "darkens" ? `${me.name} draws the dark about them.` : `${me.name} would rather not be seen.`,
      run: () => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${veil.name}` }, { writing: false }),
    });
  }

  // A roar that puts heart into somebody (cries.ts; docs/rulebook.md R278): into whoever has the most to strike with
  // before its own next turn, which is itself only while its blows are still to come.
  for (const cry of enemies.length > 0 && free(["bonus"]) ? criesOf(sheet) : []) {
    if (cryWhy(world, storyId, { id, name: me.name }, cry) !== "") continue;
    const gains = (cry.gives.count * (cry.gives.sides + 1)) / 2 + cry.gives.plus;
    const best = mine
      .filter((f) => (f.personId !== id || !spent) && cryFor(world, storyId, { id, name: me.name }, { id: f.personId, name: f.name }) === "")
      .map((f) => ({ f, worth: 0.25 * outputOf(f.personId) + 0.4 * Math.max(0, gains - stands.get(f.personId)!.temp) }))
      .sort((a, b) => b.worth - a.worth)[0];
    if (best) {
      const run = (): void => void useFeature(world, storyId, { personId: id, action: `${ACT_ID}${cry.name}`, target: best.f.personId }, { writing: false });
      add({ key: `cry/${best.f.personId}`, first: true, worth: best.worth, takes: "bonus", says: best.f.personId === id ? `${me.name} works themselves up.` : `${me.name} spurs ${best.f.name} on.`, run });
    }
  }

  // A Fire Elemental goes into whoever's space it has not been in this turn, where the way there gives nobody an opening
  // (docs/rulebook.md R243).
  const burns = traitOf(sheet, "shares");
  if (burns?.does.sears && board && feet && !feet.cannot && grips.length === 0) {
    const [part, done] = [burns.does.sears, searedNow(world, storyId, id, burns.name)];
    for (const at of enemies.filter((f) => !done.includes(f.personId))) {
      const way = spotFor(world, storyId, id, at.personId, { spell: { range: `${SQUARE_FEET} feet`, ranged: false, area: 0, space: true } }, feet);
      if (way && way.path.length > 0) add({ key: `sear/${at.personId}`, worth: harmWorth(weigh(at.personId), [{ chance: 1, deals: takenOf([part], at.personId) }]) - way.feet * 0.02, takes: "free", says: `${me.name} goes over ${at.name}.`, run: () => void walkWay(world, storyId, id, way) });
    }
  }

  // Whoever flies goes up out of the reach of every hand on what is left of their feet, once their blows are struck:
  // out of somebody's reach with Flyby alone, and otherwise where nobody stands by who would strike as they go
  // (docs/rulebook.md R236). No higher than that takes, so that they come down again the turn after.
  const wings = spent && left.blow === "" && grips.length === 0 ? wingsNow(world, storyId, id) : undefined;
  if (wings && wings.feet > 0) {
    const watched = feet ? !feet.slip && feet.strikers.some((f) => feetApart(f, feet.walker) <= f.reach) : (stance.near.get(id)?.size ?? 0) > 0;
    const hands = enemies.filter((f) => acts(f.personId)).map((f) => highOf(f.personId) + strikesFar(world, storyId, f.personId));
    const to = Math.floor(Math.max(0, ...hands) / SQUARE_FEET) * SQUARE_FEET + SQUARE_FEET;
    const gain = to > wings.height && to - wings.height <= wings.feet ? dealt(incomingOf(id)) - dealt(incomingOf(id, placeOf(id), to)) : 0;
    if (gain > 0 && (!watched || hasFeature(sheet.features, "flyby"))) add({ key: "off", worth: gain * 0.8, takes: "free", says: `${me.name} is up in the air again, out of their reach.`, run: () => void toHeight(world, storyId, { personId: id, feet: to }, { writing: false }) });
  }

  // Whoever hides for a Bonus Action does it once their blows are struck: what comes at them has Disadvantage until
  // they strike again, and that next blow has Advantage. A Weretiger prowls there first, which takes the Bonus Action and
  // gives nobody an opening, and hides at the end of it for nothing more (docs/rulebook.md R257).
  const prowl = quick.hides ? undefined : rushesOf(sheet).find((r) => r.does.is === "prowls" && spentWhy(r, actSpent) === "");
  const watch = enemies.filter((f) => acts(f.personId));
  if ((quick.hides || prowl) && spent && free(["bonus"]) && grips.length === 0 && watch.length > 0 && !stance.hidden.has(id)) {
    const plan = planCheck(sheet, conditions(id), {
      kind: "check", ability: "dex", skill: "stealth", tool: "", disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, advantage: false, against: [],
      lean: rollLean(world, storyId, id, { kind: "check", ability: "dex", skill: "stealth", against: [] }),
    });
    const begins = (): void => void (prowl && useFeature(world, storyId, { personId: id, action: `${ACT_ID}${prowl.name}` }, { writing: false }));
    const hide = (): void => {
      if (levelIn(classStateOf(sheet), "rogue") >= 2) useFeature(world, storyId, { personId: id, action: "cunning-action", choice: "Hide" }, { writing: false });
      else grab(world, storyId, { personId: id, targetId: id, does: "hide" }, { writing: false });
    };
    /** What there is in being hidden at a place, and in being there at all. */
    const gain = (at: Stand | undefined): number => {
      const [now, then] = [dealt(incomingOf(id)), dealt(incomingOf(id, at))];
      return now - then + chanceOf(plan, HIDE_DC) * (0.35 * then + 0.3 * Math.max(0, ...could.map((f) => dealt(turnOf(id, f.personId, () => true).slice(0, 1).map((a) => blowOf(id, f.personId, a))))));
    };
    const says = `${me.name} looks to drop out of sight.`;
    if (hideSpot(world, storyId, id)) add({ key: "hide", worth: gain(placeOf(id)), takes: "bonus", says, run: () => {
      begins();
      hide();
    } });
    else if (board && feet && !feet.cannot && (feet.feet > 0 || prowl)) {
      const pace = prowl ? vitals.get(id)!.speed : 0;
      const on = prowl ? { ...feet, feet: feet.feet + pace, slip: pace } : feet;
      const from = placeOf(id)!;
      const behind = (at: Stand): boolean => watch.every((f) => ((p) => !p || ["three-quarters", "total"].includes(coverOf(board.ground, p, at)))(placeOf(f.personId)));
      const ways = waysOf(board.ground, on, on.feet);
      // The nearest such place, and near enough to somebody against them to be at them again next turn.
      let best: { at: Stand; feet: number } | null = null;
      for (const s of ways.clean.values()) {
        const at = { ...from, x: s.x, y: s.y };
        if (s.taken || s.inside || s.from === null || (best && best.feet <= s.feet) || !behind(at) || !watch.some((f) => ((p) => p && feetApart(p, at) <= 60)(placeOf(f.personId)))) continue;
        best = { at, feet: s.feet };
      }
      const way = best && wayTo(ways, on, best.at);
      if (best && way) add({ key: "hide", worth: gain(best.at) - best.feet * 0.02, takes: "bonus", says, run: () => {
        begins();
        if (walkWay(world, storyId, id, way)) hide();
      } });
    }
  }
  // What they let go of is worth going back for, as long as what they have left in their hands does less (docs/rulebook.md R280).
  if (board && feet && !feet.cannot && feet.feet > 0 && grips.length === 0) {
    const deals = (a: Attack): number => a.damage.reduce((n, d) => n + averageOf(d), 0);
    const usable = (a: Attack): boolean => !fellFor(lasting, id, a) && wieldable(world, { id, name: me.name }, sheet, a);
    const bare = Math.max(0, ...attacksOf(sheet).filter(usable).map((a) => deals(a)));
    for (const g of droppedOf(lasting, id)) {
      if (!g.lies || nearDrop(g, feet.walker)) continue;
      const more = Math.max(0, ...attacksOf(sheet).filter((a) => fellFor([g], id, a)).map((a) => deals(a))) - bare;
      const spot: Stand = { personId: 0, ...g.lies, size: "medium" };
      const way = more > 0 ? nearerWay(board, feet, spot, feet.feet, false) ?? nearerWay(board, feet, spot, feet.feet, true) : null;
      // Within reach of it at the end of the way, they have it in hand again at once.
      if (way) add({ key: `fetch/${g.word}`, first: true, worth: more * 2, takes: "free", says: `${me.name} goes back for their ${g.word}.`, run: () => {
        if (walkWay(world, storyId, id, way) && nearDrop(g, { ...spot, ...way.to, size: feet.walker.size })) useFeature(world, storyId, { personId: id, action: pickId(g.word!) }, { writing: false });
      } });
    }
  }
  if (board && feet && !feet.cannot && feet.feet > 0 && grips.length === 0) {
    const w = weigh(id);
    // Whoever fights from afar keeps away from whoever does not, and whoever is badly hurt keeps away from everybody.
    const best = (list: readonly Attack[]): number => Math.max(0, ...list.map((a) => averageOf(a.damage[0] ?? { count: 0, sides: 0, plus: 0, kind: "" })));
    const mineBy = attacksOf(sheet);
    const cantrips = (casting?.spells ?? []).filter((s) => s.level === 0 && s.effect && s.effect.damage.length > 0 && !/^(?:Self|Touch)/.test(spellNamed(s.name)?.range ?? ""));
    const casts = cantrips.length > 0;
    const afar = casts && best(mineBy) < 9 ? true : best(mineBy.filter((a) => a.reach === "ranged")) > best(mineBy.filter((a) => a.reach !== "ranged"));
    // What it does to them only to be there counts with what may come at them (docs/rulebook.md R264).
    const soaks = soaksFor(world, storyId, { id, name: me.name }, board);
    const soaked = (at: Stand): number => (soaks.length > 0 ? soakWorth(k, soaks, foesDeal, at) : 0);
    const cost = (at: Stand): number => ((blows) => 0.6 * dealt(blows) + fellChance(w.hp, blows) * lossOf(w))(incomingOf(id, at)) + soaked(at);
    // Somebody who fights with spells, in a Silence, walks out of it before anything else (docs/rulebook.md R268).
    const hush = casts && !spent ? silencedNow(world, storyId).get(id) : undefined;
    if (hush) {
      const quiet = silences(lasting, board).map((x) => x.squares);
      const ways = waysOf(board.ground, feet, feet.feet);
      const outs = [...ways.clean.values()]
        .filter((s) => !s.taken && !s.inside && s.from !== null)
        .map((s) => ({ ...placeOf(id)!, x: s.x, y: s.y, feet: s.feet }))
        .filter((at) => !quiet.some((q) => isHushed(q, at)))
        .map((at) => ({ at, cost: at.feet * 0.02 + cost(at) }))
        .sort((x, y) => x.cost - y.cost);
      // Out of it where somebody against them can be cast at, or else wherever the least comes at them.
      const sees = ({ at }: { at: Stand }): boolean => enemies.some((f) => cantrips.some((s) => spotFor(world, storyId, id, f.personId, spellWants(s.name), { ...feet, walker: { ...feet.walker, x: at.x, y: at.y }, feet: 0 })));
      const out = outs.find(sees) ?? outs[0];
      const way = out && wayTo(ways, feet, out.at);
      if (way) add({ key: "hush", first: true, worth: LEAST_WORTH + 6, takes: "free", says: `${me.name} gets out of the silence, to cast again.`, run: () => void walkWay(world, storyId, id, way) });
    }
    const here = cost(feet.walker);
    /** The place they can get to where the least can come at them, and how much less that is. */
    const back = (slips: boolean): { way: Way; gain: number } | null => {
      const v = slips ? { ...feet, strikers: [] } : feet;
      const ways = waysOf(board.ground, v, feet.feet);
      let most: { to: Stand; gain: number } | null = null;
      for (const s of ways.clean.values()) {
        const at = { ...placeOf(id)!, x: s.x, y: s.y };
        // They stay in the fight: near enough to somebody against them to do something about it next turn.
        if (s.taken || s.inside || s.from === null || !enemies.some((f) => ((p) => p && feetApart(p, at) <= 60)(placeOf(f.personId)))) continue;
        const gain = here - cost(at) - s.feet * 0.02;
        if (gain > (most?.gain ?? 0)) most = { to: at, gain };
      }
      const way = most && wayTo(ways, v, most.to);
      return way && most ? { way, gain: most.gain } : null;
    };
    const says = badly(w) ? `${me.name} falls back: another blow could bring them down.` : `${me.name} gets some distance from them.`;
    // A goblin slips away from whoever it struck, hurt or not: it costs it nothing it would use otherwise (docs/rulebook.md R227).
    const sly = spent && hasFeature(sheet.features, "quick-slip") && free(["bonus"]);
    if (here > 1 && (afar || badly(w) || sly)) {
      const slip = !feet.slip && feet.strikers.some((f) => feetApart(f, feet.walker) <= f.reach);
      const takes = feet.slinks || feet.hurry[0] === "bonus" ? "bonus" : "action";
      // With somebody at arm's length it takes the Disengage action, which is worth it to somebody badly hurt.
      if (slip && canSlip(feet) && (takes === "bonus" ? spent : badly(w))) {
        const to = back(true);
        if (to) add({ key: sly ? "slips" : "back/slips", worth: to.gain * (takes === "bonus" ? 0.8 : 0.45), takes, says, run: () => void walkWay(world, storyId, id, to.way, { slips: true }) });
      }
      // On what is left of their feet, once nothing else is left to do.
      if (spent && deeds.length === 0 && (afar || badly(w))) {
        const to = back(false);
        if (to && to.gain >= 1) add({ key: "back", worth: to.gain, takes: "free", says, run: () => void walkWay(world, storyId, id, to.way) });
      }
    }
    // Whoever fights hand to hand stays at whom they fight, and steps out of what hurts them to stand in where nobody
    // strikes at them for it.
    const bad = soaked(feet.walker);
    if (spent && deeds.length === 0 && !afar && !badly(w) && bad >= 1) {
      const ways = waysOf(board.ground, feet, feet.feet);
      let most: { to: Stand; less: number } | null = null;
      for (const s of ways.clean.values()) {
        const at = { ...placeOf(id)!, x: s.x, y: s.y };
        if (s.taken || s.inside || s.from === null) continue;
        const less = bad - soaked(at) - s.feet * 0.02;
        if (less > (most?.less ?? 1)) most = { to: at, less };
      }
      const way = most && wayTo(ways, feet, most.to);
      if (way && most) add({ key: "steps", worth: most.less, takes: "free", says: soaksSay(k, soaks, feet.walker), run: () => void walkWay(world, storyId, id, way) });
    }
  }

  // ---- a lost fight

  // They stay as long as the player's character is in it and alive, and as long as anybody of theirs can still be saved.
  const runs = (): void => {
    writeMove(world, storyId, { who: "", you: "", says: "", slips: { personId: id, who: me.name } }, { ...pay(world, storyId, { id, name: me.name }, "action") });
    fightDo(world, storyId, { do: "leave", personId: id }, { writing: false });
  };
  const own = state.fighters.find((f) => f.own);
  if (!nature && free(["action"]) && grips.length === 0 && vitals.get(id)!.speed > 0 && (!own || stands.get(own.personId)?.state === "dead") && friends.every((f) => f.personId === id) && badly(weigh(id)) && foesLeft > 3 * Math.max(1, outputOf(id))) {
    add({ key: "leave", worth: dangerOf(weigh(id)) * lossOf(weigh(id)), takes: "action", says: `${me.name} runs: nobody is left to save, and the fight is lost.`, run: runs });
  }

  // An enemy runs when it has had enough (docs/rulebook.md R210), unless it has hold of somebody.
  if (nature && free(["action"]) && grips.length === 0 && vitals.get(id)!.speed > 0 && mayRun(sheet) && !enemies.some((f) => heldBy(lasting, f.personId).some((g) => g.by === id))) {
    const came = sideCame(world, storyId, me.side);
    const stand = mine.filter((f) => f.of === undefined).length;
    if (hasEnough(nature, { hp: stands.get(id)!.hp, max: vitals.get(id)!.hpMax, came, stand, against: enemies.length })) add({ key: "leave", worth: HAD_ENOUGH, takes: "action", says: nature === "beast" ? `${me.name} has had enough, and runs.` : `${me.name} sees that the fight is lost, and runs.`, run: runs });
  }
  if (nature) for (let n = deeds.length - 1; n >= 0; n--) if (!thinksOf(nature, deeds[n]!.key)) deeds.splice(n, 1);

  const blows = Math.max(0, ...deeds.filter((d) => d.key.startsWith("attack/")).map((d) => d.worth));
  const other = Math.max(0, ...deeds.filter((d) => d.takes === "action" && !d.first && !d.key.startsWith("attack/")).map((d) => d.worth));
  return deeds.filter((d) => !d.arms || (blows > 0 && blows + d.worth > other));

  /** What of these is not on somebody already. */
  function fresh(whats: readonly string[], x: number): string[] {
    const proof = keys(x);
    return whats.filter((w) => !proof.includes(w) && !lasting.some((g: Given) => g.personId === x && g.what === w));
  }
  function failOrHit(s: SpellView, c: CastingView, x: number): number {
    return s.effect?.attack ? hitOf(s, c, x) : failOf(s, c, x);
  }
}

/** What a spell leaves on whoever it takes hold of, where no choice comes first. */
const leftBy = (name: string): string[] => {
  const l = spellLeaves(name);
  return !l || l.choice || l.byHp ? [] : [...l.leaves, ...(l.stands ?? [])].flatMap((x) => [x.what, ...(x.enters?.leaves ?? []).map((y) => y.what)]);
};

/** What the strongest cantrip of somebody comes to in a turn, for how much a caster adds to a fight. */
function spellOutput(world: WorldDb, id: number): number {
  const sheet = sheetOf(world, id);
  if (!sheet.casting) return 0;
  // A caster's turn is worth more than their Dagger: about what a cantrip does, and more with the levels.
  return 3 + sheet.casting.level * 0.8;
}

/** What a Shillelagh adds to a turn's blows: a d8 and the casting ability, where that beats what they have. */
const cudgelGain = (sheet: Sheet, bonus: number, modifier: number, now: number, ac: number): number => (sheet.attacks?.length ? Math.max(0, d20Chance(bonus, ac, "normal") * (4.5 + modifier) - now) : 0);

/** The lines of the turn that is on. */
function linesSinceTurn(world: WorldDb, storyId: number): DiceRoll[] {
  const lines = linesNow(world, storyId);
  return lines.slice(lines.findLastIndex((l) => l.fight?.type === "turn" || l.fight?.type === "start") + 1);
}

/** How many came to the fight on a side, or joined it later: whoever fell or left is counted too. */
function sideCame(world: WorldDb, storyId: number, side: Fighter["side"]): number {
  const lines = linesNow(world, storyId);
  const ids = new Set<number>();
  for (const { fight } of lines.slice(lines.findLastIndex((l) => l.fight?.type === "start"))) {
    for (const f of fight?.type === "start" ? fight.fighters : fight?.type === "join" ? [fight.fighter] : []) if (f.side === side && f.of === undefined) ids.add(f.personId);
  }
  return ids.size;
}

/** The level they cast it at last. */
const castAt = (world: WorldDb, storyId: number, id: number, spell: string): number => linesNow(world, storyId).findLast((l) => l.cast?.personId === id && l.cast.spell === spell && l.cast.how !== "again")?.cast?.slot ?? 0;
