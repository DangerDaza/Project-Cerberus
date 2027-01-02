// Playing by the rule book, the Full way: a fight.
//
// A fight is nothing but lines in the story. It begins with one (everyone's
// Initiative, rolled by the app), each passing of the turn is one, and so is
// its end. Whose turn it is now is read back from those lines, so Undo and a
// reply written again need nothing more. A new scene ends whatever fight was
// on.

import { stormDice } from "../../shared/rulebook-storm.ts";
import { inksAtTurnEnd, settleInks } from "./ink.ts";
import { settleSplits } from "./split.ts";
import { climbsByItself, digestsAtTurnEnd, settleSwallows, spitsAtTurnEnd } from "./swallow.ts";
import { banishedForGood, blinksAtTurnEnd, settleWards } from "./wards.ts";
import type { Stand } from "../../shared/rulebook-map.ts";
import { goneFrom, outOfReach } from "../../shared/rulebook-wards.ts";
import { awayNow, mindEnds, settleMinds } from "./mind.ts";
import { atPeace, sidesNow } from "../../shared/rulebook-mind.ts";
import { possessorOf } from "../../shared/rulebook-possess.ts";
import { heightOf, tooHigh } from "../../shared/rulebook-aloft.ts";
import { rollLean } from "./lean.ts";
import { attackCost, attacksWith, noneWhy, oneWhy } from "../../shared/rulebook-turn.ts";
import { heldBy, handsWhy } from "../../shared/rulebook-grapple.ts";
import { lostNow } from "./drops.ts";
import { goesOn } from "../../shared/rulebook-goes-on.ts";
import { lastingNow, linesNow, stanceNow, supposing, turnLeftNow } from "./stance.ts";
import { think, worthOf, type Mind } from "./think.ts";
import { answersNow } from "./answer.ts";
import { couldFell, reachInside, walksOut, waysIn } from "./area.ts";
import { commandNow, obey } from "./command.ts";
import { turnBegins } from "./breakfree.ts";
import { underTheCurse } from "./curses.ts";
import { grab } from "./grapple.ts";
import { areaOf, reachFeet, standsIn, staysOff, walkInFeet } from "../../shared/rulebook-area.ts";
import { breakable } from "../../shared/rulebook-breakfree.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { fightAfter, fightIn, type LegendDone } from "../../shared/rulebook-legends.ts";
import { legendLine, legendWays } from "./legends.ts";
import { healsFor } from "./potions.ts";
import { charmersNow, sparesWords } from "./charmed.ts";
import { ragesAtTurnEnd } from "./rage.ts";
import { restoresAtTurnEnd } from "./restore.ts";
import { savesAtTurnEnd } from "./lasting.ts";
import { chokesAtTurnEnd } from "./clings.ts";
import { ATTACK_EFFECTS, attacksOf, conditionsFor, type Attack, type AttackRoll, type DamagePart } from "../../shared/rulebook-attack.ts";
import {
  FIGHTERS_MOST,
  SIDES,
  ledBy,
  fightBlock,
  fightLine,
  nextUp,
  orderFighters,
  pickTarget,
  planInitiative,
  throwInitiative,
  sidesTaken,
  talkLine,
  type FightEvent,
  type FightState,
  type FightTalk,
  type Fighter,
  type FighterInput,
  type NoTurn,
  type Side,
  OUTCOMES,
  type Outcome,
} from "../../shared/rulebook-fight.ts";
import { applyEvent, canAct, deathSaveTotal, eventLine, vitalsOf, type Stood } from "../../shared/rulebook-full.ts";
import { bookCondition, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bestOf, readMultiattack } from "../../shared/rulebook-multiattack.ts";
import { attackWith, pressedBy } from "./attack.ts";
import { bookEvents, bookPartFull, changeHitPoints, playViewFull, requireFull, rollDeathSave, sceneIds, standingIn } from "./full.ts";
import { actsTwice, classStateOf } from "../../shared/rulebook-classes.ts";
import { castingOf, effectDice, pickSlot } from "../../shared/rulebook-spells.ts";
// cast.ts reads this file as well. Neither calls the other while it is being loaded.
import { castSpell, castingView } from "./cast.ts";
import { spellEvents, timesUp } from "./hold.ts";
import { timeUpLine } from "../../shared/rulebook-minute.ts";
import { readyLost, readyLostWith } from "../../shared/rulebook-ready.ts";
import { settleReady } from "./ready.ts";
import { heartenAtTurn } from "./heldon.ts";
import { spellNamed, spellText } from "./library.ts";
// callfight.ts reads this file as well. Neither calls the other while it is being loaded.
import { openFightCall } from "./callfight.ts";
import { companionNow } from "./companion.ts";
import { selfIn } from "./curses.ts";
import { bookDice, calledLinks, companionLinks, countedConditions, familiarLinks, getSetting } from "./light.ts";
import { familiarGuards } from "../../shared/rulebook-familiar.ts";
import { hindersOf } from "../../shared/rulebook-armor.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { READY, readied, type OwnDone } from "../../shared/rulebook-subplay.ts";
import { addToRoll } from "./full.ts";
import { d20For } from "./throw.ts";
import { usesNow, vitalsNow } from "./used.ts";
import { searchOut, searchView } from "./search.ts";
import { sheetIn } from "./shape.ts";
import { wieldable } from "./wield.ts";
import { NO_GROUND, beginsOn, boardNow, groundAsked, groundBefore, joinsAt, mapView, risesFor, runsNearer, setGround, setLight, spotFor, stepUp, walkOf, walkWay } from "./board.ts";
import { areaFeet, type OnMap } from "../../shared/rulebook-board.ts";
import { settleAreas } from "./zones.ts";
import { ravesAlone } from "../../shared/rulebook-traits.ts";
import { losesLimbs } from "./limbs.ts";
import { growsHeads } from "./heads.ts";
import { nearestTo, raves } from "./raves.ts";
import { settleBursts, wakes } from "./traits.ts";
import { nearbyEnds } from "./nearby.ts";
import { settleBeads } from "./bead.ts";
import { settleShapes } from "./reshape.ts";
import { liesProne, settleFalls } from "./height.ts";
import { settleHolds } from "./hold.ts";
import { settleTrueForms } from "./trueform.ts";
import { breathsAtTurnEnd, settleDoused } from "./water.ts";
import { ownGrounds } from "./grounds.ts";

/** Everything a fight has done in a story as it stands, oldest first. A new scene ends a fight. */
export function fightEvents(world: WorldDb, storyId: number): FightEvent[] {
  const events: FightEvent[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") {
      events.push({ type: "end" });
      continue;
    }
    if (m.kind !== "dice") continue;
    const fight = parseJson<DiceRoll>(m.data)?.fight;
    if (fight) events.push(fight);
  }
  return events;
}

/** The side each person of the world was last on in any fight, for the panel that begins the next one. */
export function sidesBefore(world: WorldDb): Record<number, Side> {
  const events: FightEvent[] = [];
  for (const m of world.db.things<{ data: string | null }>("Message", "n.kind = 'dice' AND n.undone_at IS NULL AND n.data CONTAINS '\"fight\"'")) {
    const fight = parseJson<DiceRoll>(m.data)?.fight;
    if (fight) events.push(fight);
  }
  return sidesTaken(events);
}

/** The fight that is on in a story, or null. */
export function fightNow(world: WorldDb, storyId: number): FightState | null {
  if (getSetting(world).mode !== "full") return null;
  return underTheCurse(world, storyId, fightIn(linesNow(world, storyId)));
}

/** Why someone takes no turn, as things stand: gone from the scene, dead, or down and not dying. */
function noTurnIn(world: WorldDb, storyId: number, fighters: readonly Fighter[]): (personId: number) => NoTurn | "led" | "" {
  const here = sceneIds(world, storyId);
  const events = bookEvents(world, storyId);
  /** Whether someone can act at all, and so tell a companion what to do. */
  const acts = (personId: number): boolean => here.includes(personId) && canAct(standingIn(world, storyId, personId, events).standing) && !countedConditions(world, storyId, personId).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  return (personId) => {
    if (!here.includes(personId)) return "gone";
    const { standing } = standingIn(world, storyId, personId, events);
    if (standing.state === "dead") return "dead";
    // Knocked out or no longer dying: unconscious, with no Death Saving Throw to make.
    // But whoever gets up again by themselves does it as their turn comes, or dies then (traits.ts; docs/rulebook.md R239).
    if (standing.state === "out" || standing.state === "stable") return wakes(world, storyId, personId, standing) ? "" : "down";
    const of = fighters.find((f) => f.personId === personId)?.of;
    if (of !== undefined && acts(of)) return "led";
    return "";
  };
}

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

function readFighter(world: WorldDb, storyId: number, raw: unknown): FighterInput & { name: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = world.getPerson(whole(r.personId));
  if (!person) throw new UserError("Someone named for the fight isn't in this world.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const side = SIDES.find((s) => s.id === r.side)?.id;
  if (!side) throw new UserError(`Say which side ${person.name} is on: with you, or against you.`);
  return { personId: person.id, name: person.name, side, surprised: r.surprised === true };
}

/** One person's Initiative, rolled by the app. */
function rollInitiative(world: WorldDb, storyId: number, input: FighterInput & { name: string }, owns: OwnDone[] = []): Fighter {
  const story = world.getStory(storyId);
  const { standing } = standingIn(world, storyId, input.personId);
  const names = countedConditions(world, storyId, input.personId).map((c) => c.name);
  const sheet = sheetIn(world, storyId, input.personId);
  const plan = planInitiative(vitalsOf(sheet).initiative, conditionsFor(names, standing), {
    surprised: input.surprised,
    features: sheet.features,
    better: rollLean(world, storyId, input.personId, { kind: "initiative", ability: "dex" }).better,
    untrained: hindersOf(sheet).untrained,
  });
  // What a subclass of the world's own adds to Initiative, for whoever keeps it ready.
  const on = usesNow(world, storyId, input.personId)?.state.on ?? [];
  const ready = readied(on);
  const added = ready ? addToRoll(world, storyId, { id: input.personId, name: input.name }, { initiative: true }, ready) : null;
  if (added) {
    plan.bonus += added.extra;
    plan.because.push(added.why);
    owns.push({ ...added.own, off: on.find((x) => x.startsWith(READY))! });
  }
  const thrown = throwInitiative(plan, d20For(world, storyId, input.personId, plan.because));
  return {
    personId: input.personId,
    name: input.name,
    side: input.side,
    own: story?.player_id === input.personId,
    dice: thrown.dice,
    mode: plan.mode,
    bonus: plan.bonus,
    penalty: plan.penalty,
    total: thrown.total,
    surprised: input.surprised,
    ...(actsTwice(classStateOf(sheet)) ? { twice: true as const } : {}),
    because: [...plan.because, ...thrown.notes],
  };
}

/** The companion of someone in a fight that acts in their turn, when it is in the scene and up: no Initiative of its own is rolled. */
function ledFighter(world: WorldDb, storyId: number, holder: Fighter): Fighter[] {
  const c = companionNow(world, storyId, holder.personId);
  if (!c || !canAct(standingIn(world, storyId, c.personId).standing)) return [];
  return [{ personId: c.personId, name: c.name, side: holder.side, own: false, dice: [], mode: "normal", bonus: 0, penalty: 0, total: holder.total, surprised: false, of: holder.personId, because: [`It acts in ${holder.name}'s turn.`] }];
}

/** The spirits somebody's spell called that are here: each shares its caller's Initiative and acts right after them. */
function calledBy(world: WorldDb, storyId: number, holder: Fighter, but: readonly number[]): Fighter[] {
  const here = sceneIds(world, storyId);
  return [...calledLinks(world)].flatMap(([id, link]) => {
    const person = link.of === holder.personId && here.includes(id) && !but.includes(id) ? world.getPerson(id) : undefined;
    return person ? [{ personId: id, name: person.name, side: holder.side, own: false, dice: [], mode: "normal" as const, bonus: 0, penalty: 0, total: holder.total, surprised: false, after: holder.personId, because: [`It shares ${holder.name}'s Initiative, and acts right after them.`] }] : [];
  });
}

/** The other half of an ooze that came apart is in the fight, on the same side, and acts right after the one it was (split.ts). */
export function halfJoins(world: WorldDb, storyId: number, half: { id: number; name: string }, whole: Fighter, at?: Stand): void {
  // "Each new jelly [...] acts on its Initiative": what a half comes apart into acts on that of the first one too.
  const fighter: Fighter = { personId: half.id, name: half.name, side: whole.side, own: false, dice: [], mode: "normal", bonus: 0, penalty: 0, total: whole.total, surprised: false, after: whole.half ? whole.after! : whole.personId, half: true, because: [`It came apart from ${whole.name}, and acts on the same Initiative.`] };
  write(world, storyId, world.currentScene(storyId)!.id, { type: "join", fighter }, null, [], at ? { stands: [at] } : undefined);
}

/** A Troll's limb is in the fight, on the same side: "The limb acts immediately after the troll's turn" (limbs.ts). It is the app's doing, as the turn passes. */
export function limbJoins(world: WorldDb, storyId: number, limb: { id: number; name: string }, troll: Fighter, at?: Stand): void {
  const fighter: Fighter = { personId: limb.id, name: limb.name, side: troll.side, own: false, dice: [], mode: "normal", bonus: 0, penalty: 0, total: troll.total, surprised: false, after: troll.personId, half: true, because: [`It was cut off ${troll.name}, and acts right after them.`] };
  write(world, storyId, world.currentScene(storyId)!.id, { type: "join", fighter }, null, [], at ? { stands: [at] } : undefined, true);
}

/** A spirit somebody raised out of a body is in the fight, on their side, and acts right after them (raises.ts). */
export function risenJoins(world: WorldDb, storyId: number, risen: { id: number; name: string }, by: Fighter, at?: Stand): void {
  const fighter: Fighter = { personId: risen.id, name: risen.name, side: by.side, own: false, dice: [], mode: "normal", bonus: 0, penalty: 0, total: by.total, surprised: false, after: by.personId, because: [`It is under ${by.name}'s control, and acts right after them.`] };
  write(world, storyId, world.currentScene(storyId)!.id, { type: "join", fighter }, null, [], at ? { stands: [at] } : undefined);
}

/**
 * Put one thing a fight did into the story. When it hands the turn to someone
 * who is dying, their Death Saving Throw is rolled with it, as the book has
 * it at the start of their turn, and the one line carries both. So it does
 * when a spell somebody holds has run its time as that turn begins.
 */
function write(world: WorldDb, storyId: number, sceneId: number, fight: FightEvent, turnTo: number | null, owns: OwnDone[] = [], board?: OnMap, began = false): DiceRoll {
  let book: ReturnType<typeof rollDeathSave> | undefined;
  let stood: Stood | undefined;
  // A Heroism held on them gives its Temporary Hit Points as their turn begins (heldon.ts).
  let gain: ReturnType<typeof heartenAtTurn> = null;
  const over = turnTo === null ? [] : timesUp(world, storyId, fight);
  // A readied spell that nothing set off is gone as its caster's turn begins, and with the fight.
  const unused = readyLostWith(linesNow(world, storyId), { fight });
  if (turnTo !== null) {
    const { standing, max } = standingIn(world, storyId, turnTo);
    if (standing.state === "dying") {
      book = rollDeathSave(world, storyId, { id: turnTo, name: world.getPerson(turnTo)?.name ?? "" }, { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, fight });
      stood = { before: standing, after: applyEvent(standing, book), max };
    } else gain = heartenAtTurn(world, storyId, turnTo, standing, max, over.map((x) => x.personId));
  }
  const text = `${fightLine(fight)}${book && stood ? ` ${eventLine(book, stood)}` : gain ? ` ${eventLine(gain.book, gain.stood)}` : ""}${over.map((x) => ` ${timeUpLine(x.who, x.spell, x.words)}`).join("")}${unused.map((x) => ` ${readyLost(x)}`).join("")}`;
  // Whoever had somebody's body before the fight has it in the fight: the map reads it off this line (docs/rulebook.md R276).
  const there = new Set(fight.type === "start" ? fight.fighters.map((f) => f.personId) : fight.type === "join" ? [fight.fighter.personId, ...(fightNow(world, storyId)?.fighters ?? []).map((f) => f.personId)] : []);
  const rides = there.size > 0 ? lastingNow(world, storyId).filter((g) => g.what === "possessed" && there.has(g.personId) && there.has(g.by)) : [];
  const roll: DiceRoll = {
    label: "",
    sides: book ? 20 : 0,
    rolled: book?.rolled ?? 0,
    bonus: book ? deathSaveTotal(book) - book.rolled : 0,
    total: book ? deathSaveTotal(book) : 0,
    fight,
    ...(book && stood ? { book, stood } : gain ? gain : {}),
    ...(owns.length > 0 ? { own: owns } : {}),
    ...(board ? { board } : {}),
    ...(rides.length > 0 ? { gives: rides } : {}),
    ...(began ? { began: true as const } : {}),
    ...(over.length + unused.length > 0 ? { stops: [...over, ...unused].map((x) => x.personId) } : {}),
  };
  writeRoll(world, { storyId, sceneId, text, data: roll });
  // What lasts on whoever the turn was handed to does what it does as a turn begins (breakfree.ts).
  if (turnTo !== null) turnBegins(world, storyId);
  return roll;
}

/** The turn passes to the next in the order who can take one. */
function passTurn(world: WorldDb, storyId: number, sceneId: number, state: FightState, note: string, also: { personId: number; who: string }[] = []): void {
  // Whoever was ready for the last thing done in it does it before the turn is over (ready.ts; docs/rulebook.md R215).
  settleReady(world, storyId);
  // A Legendary Action is over, and the turn goes on from whoever had it before (R252).
  const { legend } = state;
  const holder = legend?.after ?? state.turn;
  const from = state.fighters.findIndex((f) => f.personId === holder);
  const noTurn = noTurnIn(world, storyId, state.fighters);
  // Passing it is a line of its own, whatever the turn held.
  // Whoever a blow drove into a spell's area while a Reaction to it was waited for (docs/rulebook.md R132).
  settleAreas(world, storyId);
  settleSplits(world, storyId);
  settleInks(world, storyId);
  settleBursts(world, storyId);
  settleSwallows(world, storyId);
  settleHolds(world, storyId);
  settleTrueForms(world, storyId);
  settleShapes(world, storyId);
  // And the bead of a Delayed Blast Fireball whose spell a blow ended while a roll of that could still be mended (R154).
  settleWards(world, storyId);
  settleBeads(world, storyId);
  settleFalls(world, storyId);
  settleDoused(world, storyId);
  settleMinds(world, storyId);
  if (!legend) {
    mindEnds(world, storyId, state.turn);
    blinksAtTurnEnd(world, storyId, state.turn);
  }
  beginRoll("fight", { do: "next" });
  let next = nextUp(state.fighters, from, state.round, noTurn, state.again);
  if (!next) throw new UserError("Nobody left in the fight can take a turn. End the fight.", 409);
  if (!legend) turnEnds(world, storyId, sceneId, state);
  // An octopus somebody has stayed beside is off behind its ink (ink.ts; docs/rulebook.md R287).
  if (!legend) inksAtTurnEnd(world, storyId, state.turn);
  // A Hydra grows two heads for each it lost (heads.ts; docs/rulebook.md R254).
  if (!legend) growsHeads(world, storyId, state.turn);
  settleBursts(world, storyId);
  settleSwallows(world, storyId);
  // A Troll that was cut badly enough in this turn loses a limb, which may be the next to act (limbs.ts; docs/rulebook.md R250).
  if (losesLimbs(world, storyId)) {
    const now = fightNow(world, storyId)!;
    next = nextUp(now.fighters, now.fighters.findIndex((f) => f.personId === holder), now.round, noTurnIn(world, storyId, now.fighters), now.again) ?? next;
  }
  // A Monk ends Charmed, Frightened or Poisoned on themself as their turn ends (restore.ts).
  if (!legend) restoresAtTurnEnd(world, storyId, state);
  // What a dragon and its like do right after the turn of somebody else comes before the next one's.
  if (legendFollows(world, storyId, sceneId, holder, legend ? (legend.note ?? "") : note, legend ? (legend.guards ?? []) : also)) return;
  if (legend) [note, also] = [legend.note ?? "", legend.guards ?? []];
  // A companion that was told nothing does no more than Dodge.
  const guards = [...ledBy(state, holder).filter((f) => noTurn(f.personId) === "led" && (turnLeftNow(world, storyId, f.personId)?.left.actions ?? 0) > 0).map((f) => ({ personId: f.personId, who: f.name })), ...also];
  const had = lastingNow(world, storyId);
  // rules-glossary/rules-definitions/prone-condition: "half your Speed (round down)", which is what they have on their
  // feet, whatever they fly (docs/rulebook.md R236).
  const rises = [next.turn, ...ledBy(state, next.turn).map((f) => f.personId)].flatMap((id) => {
    const afoot = heightOf(had, id) > 0 ? undefined : vitalsNow(world, storyId, id).afoot;
    return afoot && liesProne(world, storyId, id) ? [{ personId: id, feet: Math.floor(afoot / 2) }] : [];
  });
  write(world, storyId, sceneId, { type: "turn", ...next, note, ...(guards.length > 0 ? { guards } : {}), ...(rises.length > 0 ? { rises } : {}) }, next.turn);
  // A Banishment held for its whole minute keeps some for good (R172).
  banishedForGood(world, storyId, had);
}

/** What the end of somebody's turn does by itself. */
function turnEnds(world: WorldDb, storyId: number, sceneId: number, state: FightState): void {
  // A Rage that nothing kept up this turn takes the Bonus Action, or ends, before the next turn begins (rage.ts).
  ragesAtTurnEnd(world, storyId, sceneId, state);
  // A saving throw that is made again as a turn ends is made now (lasting.ts).
  savesAtTurnEnd(world, storyId, state);
  // Whoever has no air where they are holds their breath, for as long as it lasts (water.ts; docs/rulebook.md R284).
  breathsAtTurnEnd(world, storyId, state);
  // Whoever has no breath is a level of Exhaustion worse as their turn ends (clings.ts; docs/rulebook.md R222).
  chokesAtTurnEnd(world, storyId, state);
  // What is inside somebody is digested as that one's turn ends, or let out again (swallow.ts; docs/rulebook.md R234).
  spitsAtTurnEnd(world, storyId);
  digestsAtTurnEnd(world, storyId, state);
  // And a Fire Elemental's heat gets to whoever is near it (nearby.ts; docs/rulebook.md R241).
  nearbyEnds(world, storyId, state);
}

/**
 * Whoever has Legendary Actions left takes the one of them that is worth most right after somebody's turn, before the
 * next one's begins (legends.ts; docs/rulebook.md R252). monsters/running-a-monster has the app use them "as often as it
 * can": one that would come to nothing is kept. Answers whether somebody does.
 */
function legendFollows(world: WorldDb, storyId: number, sceneId: number, after: number, note: string, guards: LegendDone["guards"]): boolean {
  const fight = fightNow(world, storyId);
  if (!fight) return false;
  const ruled = lastingNow(world, storyId).filter((g) => g.what === "ruled" || g.what === "berserk").map((g) => g.personId);
  for (const f of fight.fighters) {
    if (f.own || f.of !== undefined || f.personId === after || ruled.includes(f.personId) || (f.side === "against" && getSetting(world).foesPlain)) continue;
    let best: { worth: number; line: DiceRoll } | undefined;
    for (const way of legendWays(world, storyId, fight, f.personId)) {
      const line = legendLine(way, f, after, note, guards);
      let worth = 0;
      supposing(world, storyId, line, () => playTurn(world, storyId, sceneId, fightNow(world, storyId)!, { writing: false, weighs: (n) => (worth = n) }));
      if (worth > (best?.worth ?? 0)) best = { worth, line };
    }
    if (!best) continue;
    writeRoll(world, { storyId, sceneId, text: best.line.tell!.says, data: best.line });
    return true;
  }
  return false;
}

/** Who struck last at someone since the fight began, or null. */
function lastStruckBy(world: WorldDb, storyId: number, personId: number): number | null {
  let last: number | null = null;
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice") continue;
    const roll = parseJson<DiceRoll>(m.data);
    if (roll?.fight?.type === "start") last = null;
    const attack: AttackRoll | undefined = roll?.attack;
    if (attack && attack.targetId === personId) last = attack.personId;
  }
  return last;
}

/** Whom someone turns on: whoever holds them, since every blow at anyone else is a worse one, and otherwise who struck at them last. */
export function turnsOn(world: WorldDb, storyId: number, personId: number): number | null {
  return heldBy(lastingNow(world, storyId), personId)[0]?.by ?? lastStruckBy(world, storyId, personId);
}

/** Whom someone agreed to go for when the player told them to, since the fight began. The newest word counts. */
function toldToStrike(world: WorldDb, storyId: number, personId: number): number | null {
  let told: number | null = null;
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice") continue;
    const roll = parseJson<DiceRoll>(m.data);
    if (roll?.fight?.type === "start") told = null;
    const answer = roll?.talk?.answers.find((a) => a.personId === personId && a.targetId !== undefined);
    if (answer) told = answer.targetId ?? null;
  }
  return told;
}

/** The middle of what some dice come to. */
const average = (parts: readonly DamagePart[]): number => parts.reduce((sum, p) => sum + (p.count * (p.sides + 1)) / 2 + p.plus, 0);
/** How often a blow is taken to land when two of them are weighed. The same guess for all, so only which is stronger counts. */
const LANDS = 0.65;
const RESISTED = 0.5;

/** A spell the app could cast for someone now: what it would do on average, and whether it costs a spell slot or one of the day's castings. */
interface Castable {
  spell: string;
  worth: number;
  costs: boolean;
  free: boolean;
  /** The level it is cast at, so that the cheapest of several is found. */
  level: number;
}

/** The spells someone could cast with an action now that the app rolls for: those that harm, or those that heal. */
function castable(world: WorldDb, storyId: number, personId: number, kind: "harm" | "heal"): Castable[] {
  const casting = selfIn(world, storyId, personId).casting;
  const view = castingView(world, storyId).find((c) => c.personId === personId);
  // In a Rage, in armour they lack training with or in a Beast's form no new spell is cast.
  if (!casting || !view || view.barred) return [];
  const state = castingOf(spellEvents(world, storyId), personId);
  const out: Castable[] = [];
  for (const s of view.spells) {
    const effect = s.effect;
    // A Ritual read from a Wizard's spellbook takes ten minutes longer, which no turn has.
    if (s.barred || s.bookOnly || s.lent) continue;
    // Only what is rolled at the casting, and only what takes an action: no Reaction, and nothing that takes a minute.
    if (!effect || effect.when !== "cast" || s.castingTime !== "Action") continue;
    if (kind === "harm" ? effect.damage.length === 0 : !effect.heal) continue;
    // A second spell to concentrate on would end the first.
    if (s.concentration && view.holding) continue;
    const free = (s.free ?? 0) > 0;
    let level = s.asLevel || s.level;
    if (s.how === "day" && s.left <= 0) continue;
    if (s.how === "slot" && !free) {
      const slot = pickSlot(casting, state, s.level, 0);
      if ("problem" in slot) continue;
      level = slot.level;
    }
    const dice = effectDice(effect, { above: (s.level > 0 ? level - s.level : 0) + stormDice(s), casterLevel: view.level, modifier: view.modifier });
    const hit = effect.save ? RESISTED + (effect.half ? (1 - RESISTED) / 2 : 0) : effect.attack ? LANDS : 1;
    const worth = kind === "heal" ? average(dice.heal ? [dice.heal] : []) : average(dice.damage) * hit;
    out.push({ spell: s.name, worth, costs: s.how === "slot" || s.how === "day", free, level });
  }
  return out;
}

/** What a spell asks of the place it is cast from, on a map. */
export function spellWants(name: string): { spell: { range: string; ranged: boolean; area: number } } {
  const entry = spellNamed(name);
  const text = entry ? spellText(entry) : "";
  return { spell: { range: goesOn(name)?.range ?? entry?.range ?? "", ranged: /\branged spell attack\b/i.test(text), area: areaFeet(text) } };
}

/** The best of what they have by strength, or nothing. The first on the sheet wins a tie. */
const strongest = (list: readonly Castable[]): Castable | undefined => list.reduce<Castable | undefined>((best, c) => (best && best.worth >= c.worth ? best : c), undefined);

/**
 * The app plays the turn of whoever has it, and then it passes. The player's
 * own character is never played.
 *
 * - Someone on their side is dying and they have a healing spell to cast:
 *   they cast the cheapest at the first of them.
 * - Otherwise they go for whoever they agreed to when the player told them
 *   to, or whoever on the other side struck at them last, or else the first of that side still standing: with the first attack on
 *   their sheet, as many times as their class attacks in a turn, or with a
 *   spell when one of theirs would do more. What costs nothing comes first;
 *   a spell slot is spent only when that would not be expected to bring the
 *   target down.
 */
/** What `act` answers when the turn is not over: a hit waits for a Reaction. Never written anywhere. */
const WAITS = "\u0000waits";

function playTurn(world: WorldDb, storyId: number, sceneId: number, really: FightState, opts: { writing: boolean; pick?: Mind["pick"]; /** Only says what the best of it would be worth, and does nothing. */ weighs?: (worth: number) => void }): void {
  // Whoever is ruled fights for the side of whoever rules them (src/shared/rulebook-mind.ts, docs/rulebook.md R163).
  const minds = lastingNow(world, storyId);
  /** Whether one is somewhere the other does not get at, as things stand now: a Phase Spider comes back in the middle of its own turn. */
  const asOf = { at: world.db.version(), on: minds };
  const offFrom = (by: number, target: number): boolean => {
    if (asOf.at !== world.db.version()) Object.assign(asOf, { at: world.db.version(), on: lastingNow(world, storyId) });
    return outOfReach(asOf.on, { id: by, name: "" }, { id: target, name: "" }) !== "";
  };
  // Whoever is berserk has no side: everybody else is somebody to strike, and the nearest of them is next (raves.ts; docs/rulebook.md R250).
  const wild = raves(minds, really.turn);
  const sided = sidesNow(minds, really.fighters);
  const away = sided.find((f) => f.personId === really.turn)?.side === "with" ? ("against" as const) : ("with" as const);
  const state: FightState = { ...really, fighters: wild ? sided.map((f) => (f.personId === really.turn ? f : { ...f, side: away })) : sided };
  const sideOf = (id: number): string | undefined => state.fighters.find((f) => f.personId === id)?.side;
  /** A friend whose body a ghost has is knocked out, and not killed (docs/rulebook.md R276). */
  const gently = (id: number): { knockOut?: true } => (possessorOf(lastingNow(world, storyId), id) ? { knockOut: true } : {});
  const ordered = minds.find((g) => g.what === "ruled" && g.personId === state.turn)?.foe;
  const toldTo = (id: number): number | null => ordered ?? toldToStrike(world, storyId, id);
  const me = state.fighters.find((f) => f.personId === state.turn);
  if (!me) throw new UserError("Nobody has the turn. Pass it on, or end the fight.", 409);
  if (me.own) throw new UserError("The app does not play your own character. Make their move yourself, then pass the turn.", 409);
  // For a Legendary Action they have no turn: what goes with one is left out, and the one thing it holds is done (R252).
  const { legend } = really;
  if (!legend) settleAreas(world, storyId);
  const here = sceneIds(world, storyId);
  const stands = (id: number) => standingIn(world, storyId, id, bookEvents(world, storyId)).standing;
  const up = (id: number): boolean => here.includes(id) && canAct(stands(id));
  // rules-glossary/rules-definitions/charmed-condition: "You can't attack the charmer". Whoever has them charmed is
  // passed over when the app picks whom they strike.
  const dear = charmersNow(world, storyId, me.personId);
  const free = (id: number): boolean => up(id) && !dear.includes(id) && !atPeace(minds, me.personId, id, sideOf) && !offFrom(me.personId, id);
  // rules-glossary/rules-definitions/restrained-condition: "Your Speed is 0 and can't increase." Whoever cannot move
  // strikes only who is within their reach (docs/rulebook.md R106). With nobody there, only what reaches from where
  // they stand is tried: a shot or a spell, and failing those the action goes on breaking free of what holds them.
  // spells/spell-descriptions/web: whoever "starts its turn there" makes the saving throw again. Free to move, and
  // with nobody they fight within their reach, the app's fighter gets out before anything else (area.ts,
  // docs/rulebook.md R107). Whoever stays in it strikes from where they stand, as someone who cannot move does.
  // Out of a dead monster's belly first of all (swallow.ts; docs/rulebook.md R234).
  if (!legend) climbsByItself(world, storyId, me.personId);
  const leaves = !legend && up(me.personId) && !commandNow(world, storyId, me.personId) && !familiarLinks(world).has(me.personId);
  if (leaves) walksOut(world, storyId, state, me, false);
  const inside = (): Given | undefined => standsIn(lastingNow(world, storyId), me.personId).find((g) => g.out !== undefined);
  // On a map the squares say whom they can get to and from where (board.ts), so none of what stands in for them counts.
  const onMap = boardNow(world, storyId) !== null;
  const stuck = !onMap && up(me.personId) && (vitalsNow(world, storyId, me.personId).speed <= 0 || inside() !== undefined);
  // In an area around its caster (Spirit Guardians), its caster and whoever else is in it are theirs to walk up to.
  const near = stuck ? new Set([...(stanceNow(world, storyId).near.get(me.personId) ?? []), ...reachInside(world, storyId, me.personId)]) : new Set<number>();
  const close = stuck && state.fighters.some((f) => f.side !== me.side && free(f.personId) && near.has(f.personId));
  const far = stuck && !close;
  // spells/spell-descriptions/web: whoever "enters the webs on a turn" makes the saving throw. Somebody they would
  // have to go into a spell's area for is left alone while somebody else can be reached without it; with nobody
  // else, they go in after them as anyone does (area.ts, docs/rulebook.md R109).
  const byHand = attacksOf(sheetIn(world, storyId, me.personId)).find((a) => a.reach !== "ranged");
  /** On a map: whether there is a place they can get to now from which this can be done to somebody. */
  const spot = (at: number, a: Attack): boolean => !!spotFor(world, storyId, me.personId, at, { attack: a }, viewNow());
  const spellSpot = (at: number, name: string): boolean => !onMap || !!spotFor(world, storyId, me.personId, at, spellWants(name), viewNow());
  let seen: { at: number; view: ReturnType<typeof walkOf>; can: Map<number, boolean> } | undefined;
  /** What they can do with their feet, read again once the story has another line. */
  function viewNow(): ReturnType<typeof walkOf> {
    const at = world.listMessages(storyId).length;
    if (seen?.at !== at) seen = { at, view: walkOf(world, storyId, me!.personId), can: new Map() };
    return seen.view;
  }
  /** Whether anything of theirs gets at somebody this turn. */
  const gets = (id: number): boolean => {
    viewNow();
    const was = seen!.can.get(id);
    if (was !== undefined) return was;
    const can = attacksOf(sheetIn(world, storyId, me.personId)).some((a) => spot(id, a)) || castable(world, storyId, me.personId, "harm").some((s) => spellSpot(id, s.spell));
    seen!.can.set(id, can);
    return can;
  };
  // On a map, somebody none of theirs gets at but by going into an area for it, or through one that hurts for it.
  // A spell that gets there from outside counts as much as a blow that does.
  const clear = (id: number, wants: Parameters<typeof spotFor>[4]): boolean => ((way) => way?.into.length === 0 && way.hurts.length === 0)(spotFor(world, storyId, me.personId, id, wants, viewNow()));
  const guarded = (id: number): boolean => (onMap ? gets(id) && !attacksOf(sheetIn(world, storyId, me.personId)).some((a) => clear(id, { attack: a })) && !castable(world, storyId, me.personId, "harm").some((s) => clear(id, spellWants(s.spell))) : byHand !== undefined && waysIn(world, storyId, me.personId, id, reachFeet(byHand.span)).length > 0);
  const open = state.fighters.some((f) => f.side !== me.side && free(f.personId) && (!close || near.has(f.personId)) && (!onMap || gets(f.personId)) && !guarded(f.personId));
  // spells/spell-descriptions/spike-growth: "it takes 2d4 Piercing damage for every 5 feet it travels". A way in
  // that could bring them down is not taken (docs/rulebook.md R119): somebody else is struck, and with nobody else
  // only what reaches from where they stand is tried. On a map the squares say what a way goes through (board.ts).
  const fells = (id: number): Given | undefined => {
    if (!byHand || onMap) return undefined;
    const reach = reachFeet(byHand.span);
    return waysIn(world, storyId, me.personId, id, reach).find((g) => couldFell(world, storyId, me.personId, g, walkInFeet(g.out ?? 0, reach, g.flat)));
  };
  const others = state.fighters.filter((f) => f.side !== me.side && free(f.personId) && (!close || near.has(f.personId)));
  const safe = others.some((f) => !fells(f.personId));
  const barred = !stuck && others.length > 0 && !safe ? fells(others[0]!.personId) : undefined;
  // Whoever is up in the air is left alone by whoever has nothing that gets there, while somebody else can be reached (docs/rulebook.md R159).
  const touches = (a: Attack, at: number): boolean => a.reach === "ranged" || !tooHigh(lastingNow(world, storyId), me.personId, { id: at, name: "" }, reachFeet(a.span)) || !!risesFor(world, storyId, me.personId, at, reachFeet(a.span));
  const high = (id: number): boolean => heightOf(lastingNow(world, storyId), id) !== heightOf(lastingNow(world, storyId), me.personId) && !attacksOf(sheetIn(world, storyId, me.personId)).some((a) => touches(a, id)) && castable(world, storyId, me.personId, "harm").length === 0;
  const low = others.some((f) => !high(f.personId));
  const picked = (id: number): boolean => free(id) && (!low || !high(id)) && (!close || near.has(id)) && (!open || !guarded(id)) && (!safe || !fells(id));
  // Whoever they can get at now comes before whoever they would have to run to.
  const atHand = (id: number): boolean => picked(id) && (!onMap || gets(id) || !state.fighters.some((f) => f.side !== me.side && picked(f.personId) && gets(f.personId)));
  // Whoever is hidden is passed over while somebody in sight can be got at (docs/rulebook.md R202, R210).
  const unseen = stanceNow(world, storyId).hidden;
  const foe = (id: number): boolean => (wild ? nearestTo(world, storyId, me.personId, free)?.personId === id : true) && (wild ? free(id) : atHand(id)) && (!unseen.has(id) || !state.fighters.some((f) => f.side !== me.side && !unseen.has(f.personId) && atHand(f.personId)));
  const reaches = (a: Attack, at: number): boolean => (onMap ? spot(at, a) : ((!far && !barred) || a.reach === "ranged") && touches(a, at));
  const spares = (): string => {
    const one = state.fighters.find((f) => f.side !== me.side && up(f.personId) && dear.includes(f.personId));
    return one ? sparesWords(me.name, one.name) : "";
  };
  // spells/spell-descriptions/find-familiar: "A familiar can't attack, but it can take other actions as normal." Played
  // by the app it takes the one that keeps it whole, and guards itself until its next turn.
  // spells/spell-descriptions/command: they "follow the command on its next turn", and that is all the turn holds
  // (docs/rulebook.md R104). The app does it; where somebody may strike as they go, the turn waits for that first.
  const told = !legend && up(me.personId) ? commandNow(world, storyId, me.personId) : undefined;
  if (told && obey(world, storyId, really, really.fighters.find((f) => f.personId === me.personId) ?? me, told)) return;
  // Somebody who follows a suggestion to leave is out of the fight once they are away.
  if (told && up(me.personId) && awayNow(world, storyId, me.personId)) return fightDo(world, storyId, { do: "leave", personId: me.personId }, opts) as void;
  const serves = !legend && !told && up(me.personId) && familiarLinks(world).has(me.personId);
  // Whoever takes their own turn decides for themselves what is best (think.ts, docs/rulebook.md R179), an enemy as far
  // as its nature goes (R210). Whoever is ruled does what they are told to, and goes by the plain rules below.
  const ours = me.side === "with";
  const thinks = ordered === undefined && (ours || getSetting(world).foesPlain !== true);
  const from = world.listMessages(storyId).length;
  if (opts.weighs) return opts.weighs(worthOf(mind()));
  if (legend) {
    const came = up(me.personId) ? think(mind()) : "";
    const lines = world.listMessages(storyId).slice(from);
    if (ours && lines[0]) markTell(world, storyId, lines[0].id, lines.length);
    // Somebody who left, or a hit that waits for a Reaction.
    if (came === WAITS || !fightNow(world, storyId)?.legend) return;
    // "it uses Consume Memories and regains 5 (1d10) Hit Points"
    if (legend.feeds && up(me.personId) && linesNow(world, storyId).findLast((l) => l.legend || l.use?.personId === me.personId)?.use) {
      changeHitPoints(world, storyId, { personId: me.personId, action: "heal", amount: healsFor(world, storyId, me.personId, { ...legend.feeds, plus: 0 }) }, { writing: false });
    }
    return passTurn(world, storyId, sceneId, fightNow(world, storyId)!, "");
  }
  const did = told ? "" : serves ? familiarGuards(me.name) : up(me.personId) ? (thinks ? decides() : act()) : `${me.name} cannot act this turn.`;
  // Somebody who left a lost fight has handed the turn on as they went.
  if (thinks && fightNow(world, storyId)?.fighters.every((f) => f.personId !== me.personId) !== false) {
    const lines = world.listMessages(storyId).slice(from);
    if (ours && lines[0]) markTell(world, storyId, lines[0].id, lines.length);
    return;
  }
  // Whoever broke free with their action has their feet still, and gets out with them.
  if (leaves && did !== WAITS && up(me.personId)) walksOut(world, storyId, state, me, false);
  const note = did !== WAITS && up(me.personId) ? companions(did) : did;
  // A hit that someone of the player's side can answer with a Reaction waits for them (answer.ts): the turn is not
  // passed, and asked to play it again the app carries on with what the turn has left.
  // Somebody may have joined since the turn began: a spirit it raised acts right after it.
  if (note !== WAITS) passTurn(world, storyId, sceneId, fightNow(world, storyId) ?? really, note, serves ? [{ personId: me.personId, who: me.name }] : []);
  // Everything somebody did of themselves comes off in one press of "Take it back", and the turn is the player's to make.
  const done = thinks && ours ? world.listMessages(storyId).slice(from) : [];
  if (done[0]) markTell(world, storyId, done[0].id, done.length);

  /** The blows of whoever acts in their turn, with what the turn has left to tell it with. */
  function companions(note: string): string {
    for (const c of ledBy(state, me!.personId)) {
      for (let n = 0; n < 4 && up(c.personId); n++) {
        const blow = attacksOf(sheetIn(world, storyId, c.personId))[0]!;
        const its = onMap ? (id: number): boolean => up(id) && !atPeace(minds, c.personId, id, sideOf) && !offFrom(c.personId, id) && !!spotFor(world, storyId, c.personId, id, { attack: blow }) : (id: number): boolean => up(id) && !atPeace(minds, c.personId, id, sideOf) && !outOfReach(minds, { id: c.personId, name: "" }, { id, name: "" });
        const at = pickTarget(state, c.personId, its, lastStruckBy(world, storyId, c.personId), null);
        if (!at) {
          const next = onMap && n === 0 ? pickTarget(state, c.personId, up, lastStruckBy(world, storyId, c.personId), null) : undefined;
          if (next) hurries(c.personId, next.personId, false);
          break;
        }
        if (!stepUp(world, storyId, c.personId, at.personId, { attack: blow })) break;
        try {
          attackWith(world, storyId, { personId: c.personId, targetId: at.personId, attack: blow.name, how: blow.reach === "ranged" ? "ranged" : "melee", ...gently(at.personId) }, opts);
        } catch (err) {
          if (!(err instanceof UserError)) throw err;
          break;
        }
        if (answersNow(world, storyId)) return WAITS;
      }
    }
    return note;
  }

  /** Goes as near to somebody as their feet take them, where nothing better is left to do. */
  function hurries(who: number, at: number, dash: boolean): boolean {
    const way = runsNearer(world, storyId, who, at, { dash });
    if (!way) return false;
    try {
      return walkWay(world, storyId, who, way, { dash });
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return false;
    }
  }

  /** What they know as they make up their mind. */
  function mind(): Mind {
    return { world, storyId, state, me: me!, onMap, foe, reaches, spellSpot, strike, waits: WAITS, told: toldTo(me!.personId), ...(opts.pick && ours ? { pick: opts.pick } : {}) };
  }

  /** What is best of all they could do, as long as something is; and the plain rules where nothing they know of is. */
  function decides(): string {
    const id = me!.personId;
    const came = think(mind());
    if (came === WAITS || !up(id) || fightNow(world, storyId)?.fighters.every((f) => f.personId !== id) !== false) return came ?? "";
    const left = turnLeftNow(world, storyId, id)?.left;
    return came === null || (left && left.actions > 0 && !left.attacked) ? act() : "";
  }

  /** What they do with it. Answers with words only when nothing came of it. */
  function act(): string {
    const id = me!.personId;
    // They have attacked this turn already: the app stopped at a hit, and now carries on.
    const left = turnLeftNow(world, storyId, id)?.left;
    // Held to one of the three (Abjure Foes), and it was not an action: getting up from the ground was their move.
    if (left?.one && left.one.had.length > 0 && !left.one.had.includes("action")) return `${me!.name} does nothing more. ${oneWhy(left.one)}`;
    // No action and no Bonus Action this turn (Stinking Cloud): they got out with their move if they could, and that is all.
    if (left?.less?.bars === "action") return `${me!.name} does nothing more. ${left.less.why}`;
    if (left?.none) return `${me!.name} does nothing more. ${noneWhy(left.none)}`;
    const begun = !!left && (left.attacked || left.actions <= 0);
    if (begun) return strike(pickTarget(state, id, foe, turnsOn(world, storyId, id), toldTo(id)), true);
    // spells/spell-descriptions/maze: "The target can take a Study action to try to escape."
    const lost = goneFrom(lastingNow(world, storyId), id);
    if (lost?.breaks !== undefined) {
      try {
        grab(world, storyId, { personId: id, targetId: id, does: "break", by: lost.by, source: lost.source }, opts);
        return "";
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
      }
    }
    if (lost) return `${me!.name} is not here.`;
    const falling = state.fighters.find((f) => f.side === me!.side && f.personId !== id && here.includes(f.personId) && stands(f.personId).state === "dying" && !offFrom(id, f.personId));
    const heals = falling ? castable(world, storyId, id, "heal").sort((a, b) => a.level - b.level) : [];
    // An enemy's spell is stopped at as a hit is, for whoever has a Reaction to it (docs/rulebook.md R148).
    const done = (): string => (answersNow(world, storyId) ? WAITS : "");
    if (falling && heals[0] && cast(heals[0], falling.personId)) return done();

    const struckBy = turnsOn(world, storyId, id);
    const told = toldTo(id);
    const target = pickTarget(state, id, foe, struckBy, told);
    if (!target) return spares() || (wild ? ravesAlone(me!.name) : `${me!.name} has nobody left standing to attack.`);
    // With nobody in sight left to go for, they look for whoever is hidden.
    if (unseen.has(target.personId) && searchView(world, storyId, id)) {
      try {
        searchOut(world, storyId, { personId: id }, opts);
        return "";
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
      }
    }
    const sheet = sheetIn(world, storyId, id);
    // What they cannot use as they stand (a bow with a Shield on, or with nothing left to shoot) is passed over (wield.ts).
    const theirs = attacksOf(sheet).filter((a) => reaches(a, target.personId));
    const attack = theirs.find((a) => wieldable(world, { id, name: me!.name }, sheet, a)) ?? theirs[0];
    // With somebody at arm's length a shot has Disadvantage, and is worth less.
    const pressed = pressedBy(world, storyId, stanceNow(world, storyId), id);
    const worth = (a: Attack): number => (reaches(a, target.personId) ? average(a.damage) * (pressed && a.reach === "ranged" ? LANDS * LANDS : LANDS) : 0);
    const ofName = (name: string): Attack => attacksOf(sheet).find((a) => a.name === name)!;
    // A stat block's Multiattack, the way of making it that is worth most. Everyone else attacks as often as their class gives them.
    const ways = bestOf(readMultiattack(sheet.multiattack, sheet.attacks ?? []), (name) => worth(ofName(name))).map(ofName);
    const multi = ways.every((a) => reaches(a, target.personId)) ? ways : [];
    const planned: Attack[] = multi.length > 0 ? multi : attack ? Array.from({ length: attacksWith(sheet, attack) }, () => attack) : [];
    const blows = planned.reduce((sum, a) => sum + worth(a), 0);
    const spells = castable(world, storyId, id, "harm").filter((s) => spellSpot(target.personId, s.spell));
    const plain = strongest(spells.filter((s) => !s.costs || s.free));
    const dear = strongest(spells.filter((s) => s.costs && !s.free));
    const best = Math.max(blows, plain?.worth ?? 0);
    if (dear && dear.worth > best && stands(target.personId).hp > best && cast(dear, target.personId)) return done();
    if (plain && plain.worth > blows && cast(plain, target.personId)) return done();
    if (planned.length === 0) {
      // Nothing of theirs reaches anybody. What a Strength (Athletics) check breaks, they strain at (breakfree.ts).
      const hold = breakable(lastingNow(world, storyId), id)[0];
      if (hold) {
        try {
          grab(world, storyId, { personId: id, targetId: id, does: "break", by: hold.by, source: hold.source }, opts);
          return "";
        } catch (err) {
          if (!(err instanceof UserError)) throw err;
        }
      }
      // Nothing holds them, and nothing of theirs reaches: the action goes on running out of what they stand in.
      const area = inside();
      // "If no creature is near enough to move to and attack, the golem attacks an object": its action is gone on that.
      if (wild) {
        if (onMap && !area) hurries(id, target.personId, false);
        return ravesAlone(me!.name);
      }
      // On a map they run for whoever they are after, and strike when they get there.
      if (onMap && !area) return hurries(id, target.personId, true) ? "" : `${me!.name} cannot get to anybody this turn.`;
      if (area && walksOut(world, storyId, state, me!, true)) return "";
      // The spikes keep them where they are, or out (docs/rulebook.md R119).
      if (area && vitalsNow(world, storyId, id).speed > 0 && couldFell(world, storyId, id, area, area.out ?? 0)) return staysOff(me!.name, area.source, "out");
      if (barred) return staysOff(me!.name, barred.source, "in");
      return area && vitalsNow(world, storyId, id).speed > 0 ? `${me!.name} does not get out of ${areaOf(area.source)} this turn, and nobody is within their reach.` : `${me!.name} cannot move, and nobody is within their reach.`;
    }
    return strike(target, false, planned);
  }

  /**
   * Attacks as often as the turn holds: a second Light weapon and a Monk's Bonus Action are in it too. Cleave needs
   * two who stand together, which the app does not know, so it is the player's to press. `more`: the turn had
   * attacks in it before, so only what it still holds is tried, a Multiattack's own remainder among it.
   */
  function strike(target: Fighter | undefined, more: boolean, planned: readonly Attack[] = [], bonus = true, once = false): string {
    const id = me!.personId;
    if (!target) return more ? "" : spares() || `${me!.name} has nobody left standing to attack.`;
    const sheet = sheetIn(world, storyId, id);
    const struckBy = turnsOn(world, storyId, id);
    const told = toldTo(id);
    const pressed = pressedBy(world, storyId, stanceNow(world, storyId), id);
    const worth = (a: Attack): number => average(a.damage) * (pressed && a.reach === "ranged" ? LANDS * LANDS : LANDS);
    for (let n = 0; n < 8; n++) {
      const now = turnLeftNow(world, storyId, id);
      const on = lastingNow(world, storyId);
      const next = n === 0 || (thinks && foe(target.personId)) ? target : pickTarget(state, id, foe, struckBy, told);
      if (!next) break;
      const fits = attacksOf(sheet).filter((a) => {
        if (handsWhy(sheet, on, id, a, a.reach === "ranged" ? "ranged" : "melee") || lostNow(world, storyId, on, id, a)) return false;
        // What only takes hold of somebody does nothing more to whoever it holds already (a Roper's Tentacle; docs/rulebook.md R273).
        if (a.damage.length === 0 && on.some((g) => g.what === "grappled" && g.by === id && g.personId === next.personId && g.source === a.name)) return false;
        const cost = now ? attackCost(now.left, true, sheet, a) : null;
        // Who has shot a crossbow does not run in to use up the rest of their attacks: only another shot follows it.
        const reloads = (now?.left.shot.length ?? 0) > 0 && a.reach !== "ranged";
        return reaches(a, next.personId) && cost && !("problem" in cost) && !cost.costs.includes("cleave") && !cost.costs.includes("horde") && (bonus || !cost.costs.includes("bonus")) && !(reloads && cost.costs.includes("attack")) && wieldable(world, { id, name: me!.name }, sheet, a);
      });
      // A Multiattack that was stopped at a hit goes on with what it still holds, never a second one: of that, what is worth most.
      const under = (now?.left.multi.length ?? 0) > 0;
      // With no hand free for the weapon, or one that has to be loaded again, they go on with something else they have.
      const want = planned[n];
      const able = want && ((n === 0 && fits.length === 0) || fits.some((a) => a.name === want.name));
      // A ward turned their last attack from somebody (docs/rulebook.md R102): the same attack goes to somebody else,
      // which costs nothing more. With nobody else to strike it is lost, and what the turn still holds is tried again.
      const kept = now?.left.turned?.kind === "attack" ? now.left.turned : undefined;
      const turned = kept ? fits.find((a) => a.name === kept.name) : undefined;
      const weapon = turned ?? (able ? want : under ? fits.reduce<Attack | undefined>((best, a) => (!best || worth(a) > worth(best) ? a : best), undefined) : fits[0]);
      if (!weapon) break;
      // Whoever is down is left alone: the next blow goes to the next of them.
      const at = kept ? (pickTarget(state, id, (x) => foe(x) && !kept.from.includes(x), struckBy, told) ?? pickTarget(state, id, foe, struckBy, told)) : next;
      if (!at) break;
      if (!stepUp(world, storyId, id, at.personId, { attack: weapon })) break;
      try {
        attackWith(world, storyId, { personId: id, targetId: at.personId, attack: weapon.name, how: weapon.reach === "ranged" ? "ranged" : "melee", ...gently(at.personId) }, opts);
      } catch (err) {
        // What stops an attack by the book (a condition that leaves them unable to act) is said, and the turn passes.
        if (!(err instanceof UserError)) throw err;
        return n === 0 && !more ? `${me!.name} cannot attack this turn.` : "";
      }
      if (answersNow(world, storyId)) return WAITS;
      // What goes with a hit is cast before the next blow (docs/rulebook.md R265).
      if (once) return "";
    }
    return "";
  }

  /** Casts one of theirs. False when the book says they cannot after all. */
  function cast(s: Castable, targetId: number): boolean {
    if (!stepUp(world, storyId, me!.personId, targetId, spellWants(s.spell))) return false;
    try {
      const made = castSpell(world, storyId, { personId: me!.personId, spell: s.spell, targets: [targetId], ...(s.free ? { free: true } : {}) }, opts);
      // A ward turned it from them (docs/rulebook.md R102): it goes to somebody else, or is lost.
      const from = made.turned?.targetId;
      const other = from === undefined ? undefined : pickTarget(state, me!.personId, (x) => foe(x) && x !== from, turnsOn(world, storyId, me!.personId), toldTo(me!.personId));
      if (other) {
        try {
          castSpell(world, storyId, { personId: me!.personId, spell: s.spell, targets: [other.personId], ...(s.free ? { free: true } : {}) }, opts);
        } catch (err) {
          // It could not be cast at them after all: the spell is lost, and the turn has had it.
          if (!(err instanceof UserError)) throw err;
        }
      }
      return true;
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return false;
    }
  }
}

/**
 * Do one thing to a story's fight: begin it, pass the turn, have the app play
 * a turn, let someone join or leave, end it. Each goes into the story as a
 * dice line, belongs to the next reply, and comes off with Undo.
 */
export function fightDo(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean; /** The narrator's call this begins, when it is one. */ called?: { id: number; why: string }; /** Who leaves runs, and may be struck at. */ ran?: boolean; /** How a close call of a companion is settled (closecall.ts). */ pick?: Mind["pick"] }): void {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to fight in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const state = fightNow(world, storyId);
  // The narrator's call it begins at is kept with what was asked, should the line be made again.
  const called = opts.called ?? (r.called as typeof opts.called);
  beginRoll("fight", called ? { ...r, called } : raw);
  /** What it is about, in the narrator's words or a dungeon's. */
  const why = called?.why ?? (typeof r.why === "string" ? r.why.slice(0, 200) : "");

  if (r.do === "start") {
    if (state) throw new UserError("A fight is already on. End it before another begins.", 409);
    const list = Array.isArray(r.fighters) ? r.fighters.map((f) => readFighter(world, storyId, f)) : [];
    if (new Set(list.map((f) => f.personId)).size !== list.length) throw new UserError("Someone is named for the fight twice.");
    // spells/spell-descriptions/find-familiar: "The familiar is an ally to you and your allies. It rolls its own
    // Initiative and acts on its own turn." It comes with whoever it serves, whether it was named or not.
    const here = sceneIds(world, storyId);
    for (const [id, link] of familiarLinks(world)) {
      const holder = list.find((f) => f.personId === link.of);
      const person = holder && here.includes(id) && !list.some((f) => f.personId === id) && list.length < FIGHTERS_MOST ? world.getPerson(id) : undefined;
      if (holder && person) list.push({ personId: id, name: person.name, side: holder.side, surprised: holder.surprised });
    }
    const ground = groundAsked(world, storyId, r.ground, why);
    if (list.length < 2) throw new UserError("A fight needs at least two people in it.");
    if (list.length > FIGHTERS_MOST) throw new UserError(`A fight holds ${FIGHTERS_MOST} people at most.`);
    const owns: OwnDone[] = [];
    // Whoever acts in somebody's turn rolls nothing, and comes with them whether they were named or not.
    const links = companionLinks(world);
    const called_ = calledLinks(world);
    const rolled = list.filter((f) => !list.some((x) => x.personId === links.get(f.personId)?.of || x.personId === called_.get(f.personId)?.of)).map((f) => rollInitiative(world, storyId, f, owns));
    const fighters = orderFighters([...rolled, ...rolled.flatMap((f) => [...ledFighter(world, storyId, f), ...calledBy(world, storyId, f, [])])]);
    if (rolled.length < 2) throw new UserError("A fight needs at least two people in it.");
    const first = nextUp(fighters, -1, 1, noTurnIn(world, storyId, fighters));
    if (!first) throw new UserError("Nobody named for the fight can take a turn.", 409);
    write(world, storyId, scene.id, { type: "start", fighters, turn: first.turn, skipped: first.skipped, ...(r.lair === true || /\b(?:lair|den|hoard)\b/i.test(why) ? { lair: true as const } : {}), ...(called ? { called: called.id, why } : why ? { why } : {}) }, first.turn, owns, ground ? beginsOn(world, storyId, ground, fighters, why, r.light) : r.ground === NO_GROUND ? { ground: null } : undefined);
    return;
  }

  if (!state) throw new UserError("No fight is on in this story.", 409);
  // Two screens may each ask for the same turn. The second finds it passed, and nobody loses theirs.
  if ((r.do === "next" || r.do === "play") && r.personId !== undefined && r.personId !== state.turn) throw new UserError("That turn has passed already.", 409);
  switch (r.do) {
    case "next": {
      // Whoever follows a command does it before their turn passes, the player's own character too (command.ts). A
      // hit that a Reaction can answer, or a blow somebody may strike as they go, keeps the turn for now.
      const me = state.fighters.find((f) => f.personId === state.turn);
      const told = me && !state.legend && canAct(standingIn(world, storyId, me.personId).standing) ? commandNow(world, storyId, me.personId) : undefined;
      if (me && told && obey(world, storyId, state, me, told)) return;
      passTurn(world, storyId, scene.id, state, "");
      return;
    }
    case "play":
      playTurn(world, storyId, scene.id, state, opts);
      return;
    case "join": {
      const input = readFighter(world, storyId, r.fighter);
      if (state.fighters.some((f) => f.personId === input.personId)) throw new UserError(`${input.name} is in the fight already.`, 409);
      if (state.fighters.length >= FIGHTERS_MOST) throw new UserError(`A fight holds ${FIGHTERS_MOST} people at most.`);
      const holder = state.fighters.find((f) => f.personId === companionLinks(world).get(input.personId)?.of);
      if (holder) {
        const [led] = ledFighter(world, storyId, holder);
        if (!led) throw new UserError(`${input.name} cannot fight now.`, 409);
        write(world, storyId, scene.id, { type: "join", fighter: led }, null, [], joinsAt(world, storyId, state, led));
        settleAreas(world, storyId);
        return;
      }
      const caller = state.fighters.find((f) => f.personId === calledLinks(world).get(input.personId)?.of);
      const spirit = caller && calledBy(world, storyId, caller, []).find((f) => f.personId === input.personId);
      if (spirit) {
        write(world, storyId, scene.id, { type: "join", fighter: spirit }, null, [], joinsAt(world, storyId, state, spirit));
        settleAreas(world, storyId);
        return;
      }
      const owns: OwnDone[] = [];
      const fighter = rollInitiative(world, storyId, input, owns);
      write(world, storyId, scene.id, { type: "join", fighter }, null, owns, joinsAt(world, storyId, state, fighter));
      for (const led of ledFighter(world, storyId, fighter)) write(world, storyId, scene.id, { type: "join", fighter: led }, null, [], joinsAt(world, storyId, state, led));
      for (const x of calledBy(world, storyId, fighter, state.fighters.map((f) => f.personId))) write(world, storyId, scene.id, { type: "join", fighter: x }, null, [], joinsAt(world, storyId, state, x));
      // Their familiar comes with them, with an Initiative of its own.
      for (const [id, link] of familiarLinks(world)) {
        const person = link.of === fighter.personId && sceneIds(world, storyId).includes(id) && !state.fighters.some((f) => f.personId === id) && state.fighters.length + 1 < FIGHTERS_MOST ? world.getPerson(id) : undefined;
        if (!person) continue;
        const familiar = rollInitiative(world, storyId, { personId: id, name: person.name, side: fighter.side, surprised: false });
        write(world, storyId, scene.id, { type: "join", fighter: familiar }, null, [], joinsAt(world, storyId, state, familiar));
      }
      settleAreas(world, storyId);
      return;
    }
    case "leave": {
      // For a Legendary Action somebody has the turn that is over: it goes on from there should either of them go (R252).
      const holder = state.legend?.after ?? state.turn;
      const at = state.fighters.findIndex((f) => f.personId === holder);
      const leaver = state.fighters.find((f) => f.personId === whole(r.personId));
      if (!leaver) throw new UserError("They are not in the fight.", 409);
      const gone = { personId: leaver.personId, who: leaver.name };
      // A companion goes with whoever it belongs to, and is no side of its own.
      const goes = (f: Fighter | undefined): boolean => f !== undefined && (f.personId === leaver.personId || f.of === leaver.personId);
      if (state.fighters.filter((f) => !goes(f) && f.of === undefined).length < 2) {
        write(world, storyId, scene.id, { type: "leave", ...gone, turn: state.turn, round: state.round, fresh: false, next: "", skipped: [], over: true }, null);
        return;
      }
      if (!goes(state.fighters[at]) && !(state.legend && goes(state.fighters.find((f) => f.personId === state.turn)))) {
        write(world, storyId, scene.id, { type: "leave", ...gone, turn: holder, round: state.round, fresh: false, next: "", skipped: [], over: false, ...(state.again ? { again: true as const } : {}), ...(opts.ran ? { ran: true as const } : {}) }, null);
        return;
      }
      // It was their turn: it passes on as it would have at its end.
      const noTurn = noTurnIn(world, storyId, state.fighters);
      const next = nextUp(state.fighters, at, state.round, (id) => (goes(state.fighters.find((f) => f.personId === id)) ? "gone" : noTurn(id)), state.again);
      if (!next) {
        write(world, storyId, scene.id, { type: "leave", ...gone, turn: state.turn, round: state.round, fresh: false, next: "", skipped: [], over: true }, null);
        return;
      }
      const skipped = next.skipped.filter((s) => !goes(state.fighters.find((f) => f.personId === s.personId)));
      write(world, storyId, scene.id, { type: "leave", ...gone, turn: next.turn, round: next.round, fresh: next.fresh, next: next.who, skipped, over: false, ...(next.again ? { again: true as const } : {}) }, next.turn);
      return;
    }
    case "side": {
      const one = state.fighters.find((f) => f.personId === whole(r.personId));
      const side = SIDES.find((s) => s.id === r.side)?.id;
      if (!one || !side) throw new UserError("Say who changes sides, and to which.", 409);
      if (one.own) throw new UserError("Your own character is always on your side.", 409);
      if (one.side === side) return;
      write(world, storyId, scene.id, { type: "side", personId: one.personId, who: one.name, side }, null);
      return;
    }
    case "map":
      setGround(world, storyId, state, r.ground);
      return;
    case "light":
      setLight(world, storyId, r.light);
      return;
    case "end":
      write(world, storyId, scene.id, { type: "end" }, null);
      return;
    default:
      throw new UserError("Say what happens in the fight: it begins, the turn passes, someone joins or leaves, or it ends.");
  }
}

// ---- what is said in it, and how it ended ---------------------------------------------

/** The dice lines of the fight that is on, oldest first: its beginning and everything since. */
export function fightSoFar(world: WorldDb, storyId: number): { text: string; roll: DiceRoll }[] {
  let lines: { text: string; roll: DiceRoll }[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") lines = [];
    if (m.kind !== "dice") continue;
    const roll = parseJson<DiceRoll>(m.data);
    if (!roll) continue;
    if (roll.fight?.type === "start") lines = [];
    lines.push({ text: m.text, roll });
  }
  return lines;
}

/** Puts what was said in a fight into the story. */
export function writeTalk(world: WorldDb, storyId: number, talk: FightTalk): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, talk };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: talkLine(talk), data: roll });
}

/** What was told the narrator and every line that came of it are one thing the player did: how many lines that is, kept by the first of them. */
const TELL = "fight-tell";

/** `ours`: it was the player's doing, though the first line of it is an enemy's answer to it (answer.ts). */
export function markTell(world: WorldDb, storyId: number, messageId: number, lines: number, ours = false): void {
  world.rules.open.add({ kind: TELL, storyId, turnId: null, body: { from: messageId, lines, ...(ours ? { ours: true } : {}) } });
}

/** Ends the fight with how it came out and the short telling that stands for it from now on. */
export function writeEnd(world: WorldDb, storyId: number, outcome: Outcome, summary: string): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  write(world, storyId, scene.id, { type: "end", outcome, summary }, null);
}

export const outcomeOf = (raw: unknown): Outcome | undefined => OUTCOMES.find((o) => o.id === raw)?.id;

/**
 * How many of the newest lines "Take it back" takes off: up to and with the
 * last thing the player did or decided. What the enemies did after it goes
 * with it, because the app would only play it again. 0 when the player has
 * done nothing yet, and the beginning of the fight is never taken off so.
 */
export function linesToTakeBack(world: WorldDb, storyId: number): number {
  const pending = world.pendingEvents(storyId);
  const from = pending.findLastIndex((m) => m.kind === "dice" && parseJson<DiceRoll>(m.data)?.fight?.type === "start");
  // A fight that was already on before the latest reply has its beginning further back.
  let state = from < 0 ? fightBefore(world, storyId, pending[0]?.id ?? 0) : null;
  let last = -1;
  /** The lines up to here came of the telling at `last`, and go with it. */
  let within = -1;
  const told = world.rules.open.list<{ from: number; lines: number; ours?: true }>(TELL, { storyId });
  const marks = new Map(told.map((e) => [e.body.from, e.body.lines]));
  const answered = new Set(told.flatMap((e) => (e.body.ours ? [e.body.from] : [])));
  pending.forEach((m, i) => {
    if (i < from || m.kind !== "dice") return;
    const roll = parseJson<DiceRoll>(m.data);
    const turn = state?.fighters.find((f) => f.personId === state!.turn);
    // A blow struck back in an enemy's turn is the player's doing too, and so is a Reaction that answered a hit (answer.ts).
    const reacted = roll?.cast?.personId ?? roll?.use?.personId;
    const back = (roll?.attack && state?.fighters.find((f) => f.personId === roll.attack!.personId)?.side === "with") || answered.has(m.id) || (reacted !== undefined && state?.fighters.find((f) => f.personId === reacted)?.side === "with");
    // A command an enemy followed is the app's doing, not the player's, and so are what a turn's beginning did and
    // the way out of a spell's area that the app's own fighter took (area.ts), and what an enemy thought of in its turn.
    // What somebody had ready was decided as they readied it, and happens with what set it off.
    if (roll?.fight?.type !== "start" && i > within && !roll?.began && roll?.fires === undefined && (roll?.talk || (roll?.tell && !roll.tell.obeys && !roll.tell.out && !roll.tell.into && !(turn?.side !== "with" && (roll.tell.moved ? roll.tell.moved.path : roll.tell.you === ""))) || back || turn?.side === "with")) last = i;
    // A walk of several stretches is one doing from its first line: a later stretch of it ends it no sooner. A turn somebody took of themselves is one doing too.
    if (i > within || roll?.tell) within = Math.max(within, i + (marks.get(m.id) ?? 1) - 1);
    state = fightAfter(state, roll);
  });
  return last < 0 ? 0 : pending.length - last;
}

/** The fight as it stood before one line of the story. */
function fightBefore(world: WorldDb, storyId: number, messageId: number): FightState | null {
  let state: FightState | null = null;
  for (const m of world.listMessages(storyId)) {
    if (m.id >= messageId) break;
    if (m.kind === "scene") state = null;
    if (m.kind === "dice") state = fightAfter(state, parseJson<DiceRoll>(m.data));
  }
  return state;
}

// ---- what the narrator is told -------------------------------------------------------

/** The standing passage on fights. */
const FIGHT = `Starting a fight
You decide when it comes to blows. When someone in the scene attacks, or is about to, and the player's character is in it, end your reply with one line of exactly this form, on its own:
<fight against="Goblin Warrior x3, Sable (Spy)" beside="Nettle" surprised="Nettle">an ambush at the ford</fight>
- against: everyone who fights the player's character. Someone the story has named goes by their name. Others go by what they are, with how many.
- After a name, in round brackets, you may give the creature of the D&D rule book whose numbers fit: Bandit, Guard, Tough, Spy, Scout, Cultist, Wolf, Goblin Warrior. Choose what this group could meet and live through, unless the story has made it plain that they are facing worse.
- beside: who fights on the player's side. surprised: who is caught unawares. Leave out either when it is nobody.
- Between the marks: what it is, in under eight words.
- light: how light it is where they fight, when the hour and the place do not say it already: sunlight, bright, dim or dark. A street at night with its lamps lit is light="dim", and a cellar with no lamp is light="dark". Leave it out when it is as the hour has it.
Write up to the moment before the first blow lands and stop there. Never write the blow, or what comes of it: the player goes to the fight, and the app rolls every turn of it.
Only a real fight gets the line. A threat, a shove or a drawn knife that somebody could still talk down does not. Neither does a fight the player's character only watches. Never write the line while a fight is on, and never beside a request for a roll.

After a fight
A line marked <fought> tells in short how a fight went that was played out since. It is what happened, all of it, and it is over. Carry on from the moment it ends. Do not tell the fight again, undo any of it, or add a blow to it.

A fight
When a fight is on, a block named <fight> before your reply gives the round, the order people act in and whose turn it is. A round is about six seconds, and everyone in the fight has one turn in it. The dice lines since your last reply say what each turn came to.
- Write those turns, in the order their lines stand, and nothing past them. Whoever's turn it is now has not acted yet: do not write their move for them.
- Nobody acts out of turn, and nobody acts twice in a round.
- Do not end the fight, have anyone flee or yield, or bring a newcomer into it. A dice line says when that happens, or the player writes it.`;

/** The round, the order and whose turn it is, for the reply about to be written. Empty when no fight is on. */
export function fightLines(world: WorldDb, storyId: number): string {
  const state = fightNow(world, storyId);
  return state ? fightBlock(state) : "";
}

/** The rule book's standing part of the prompt: Light's, Hit Points, and in a world played the Full way what a fight is. */
export function bookPartFight(world: WorldDb): string {
  const part = bookPartFull(world);
  return getSetting(world).mode === "full" ? `${part}\n\n${FIGHT}` : part;
}

// ---- what the play screen is told ----------------------------------------------------

export function playViewFight(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewFull(world, storyId);
  if (!view || view.mode !== "full") return view;
  return { ...view, partyActs: getSetting(world).partyActs, fight: fightNow(world, storyId), fightCall: openFightCall(world, storyId), sides: sidesBefore(world), map: mapView(world, storyId), lastGround: groundBefore(world), grounds: ownGrounds(world) };
}
