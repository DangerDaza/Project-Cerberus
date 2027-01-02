// Playing by the rule book, the Full way: the features of a class in a story.
//
// Using one is one dice line. It says who used what, and carries what that
// spent, what it rolled and what it did to anyone's Hit Points. Nothing else
// is stored: what someone has left of their Rage, their Second Wind or their
// Focus Points is read back from these lines and from the rests between them,
// so Undo takes a use back whole, like any other roll.
//
// The rules are in src/shared/rulebook-classes.ts. This file gives them the
// story: who is in the scene, how they stand, and what the dice roll.

import { tetheredIn, tetheredWhy } from "../../shared/rulebook-swallow.ts";
import { rollLean } from "./lean.ts";
import { ATTACK_EFFECTS, conditionsFor } from "../../shared/rulebook-attack.ts";
import {
  BACK_WORDS,
  restsWords,
  actionsOf,
  waitsFor,
  classStateOf,
  leftOf,
  resourcesOf,
  SPECIES_STATES,
  stateName,
  usableDown,
  usableStill,
  useAction,
  saveTotal,
  useSaveLine,
  type Resource,
  type UseNow,
  type UsePerson,
  type UseRoll,
  recoveries,
  type ClassState,
  type UseSave,
  type UseState,
  type UsesView,
  type UseOutcome,
  attacksATurn,
  fastHands,
  fleetSteps,
  levelIn,
  statesOf,
} from "../../shared/rulebook-classes.ts";
import { applyEvent, damageAgainst, endures, eventLine, noneEndured, onceEndured, standingWords, vitalsOf, type BookEvent, type Standing } from "../../shared/rulebook-full.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { abilityModifier, ABILITY_NAME, bookCondition, incapacitated, planCheck, type RulebookPlay, type Sheet } from "../../shared/rulebook-play.ts";
import { rageAtTurnEnd } from "../../shared/rulebook-rage.ts";
import { feebleDie, feebleDamageWhy, givenWords, lastingFeeble, gazedBy, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { gapOf } from "../../shared/rulebook-aloft.ts";
import { boardNow } from "./board.ts";
import { sideWith } from "./cast.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { SQUARE_FEET, feetApart } from "../../shared/rulebook-map.ts";
import { mustReach } from "./wards.ts";
import { hopeMore, hopeWhy } from "../../shared/rulebook-wards.ts";
import { cardOff } from "../../shared/rulebook-restore.ts";
import { givenFrom, turnDone, type Leaves } from "../../shared/rulebook-leaves.ts";
import { ridersOf } from "../../shared/rulebook-spell-leaves.ts";
import { rageNow } from "./rage.ts";
import { castingOf, heldLine, slotsLeft, type Held } from "../../shared/rulebook-spells.ts";
import type { Apart } from "../../shared/rulebook-tell.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { goodsOf, kitsUsed, packFor } from "./goods.ts";
import { breakFree } from "./breakfree.ts";
import { carriesNow } from "./carried.ts";
import { lampTurned } from "./lamps.ts";
import { droppedOf } from "../../shared/rulebook-drops.ts";
import { OIL_SPILL, spillOf } from "../../shared/rulebook-spills.ts";
import { alight, spills } from "./spills.ts";
import { opensSays, takesOne } from "../../shared/rulebook-packs.ts";
import { reachesNow } from "./reaches.ts";
import { SLIP_ID, UNTIE_ID, bondOn } from "../../shared/rulebook-bonds.ts";
import { CARRIED_ID, FIRST_AID_ID, usable } from "../../shared/rulebook-carried.ts";
import { hasLamp } from "../../shared/rulebook-lamps.ts";
import { natureOf } from "../../shared/rulebook-nature.ts";
import { withPacks } from "../../shared/rulebook-packs.ts";
import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { actViews, useAct } from "./acts.ts";
import { isRetort, retortViews, useRetort } from "./retorts.ts";
import { isRaise, raiseViews, useRaise } from "./raises.ts";
import { dryViews, isDry, useDry } from "./slime.ts";
import { isRush, rushViews, useRush } from "./rushes.ts";
import { isShift, shiftViews, useShift } from "./forms.ts";
import { trueFormWhy } from "./trueform.ts";
import { isLeave, leaveViews, useLeave } from "./possess.ts";
import { alterViews, isAlter, useAlter } from "./alter.ts";
import { isReshape, meldedNow, reshapeViews, useReshape } from "./reshape.ts";
import { dismissViews, isDismiss, useDismiss } from "./dismiss.ts";
import { cryViews, isCry, useCry } from "./cries.ts";
import { isVeil, useVeil, veilViews } from "./veils.ts";
import { bookEvents, hitDiceLeftIn, endureOf, fateOf, pagesNow, requireFull, sceneIds, standingNow } from "./full.ts";
import { OWN, ownAnswers, ownAttacks, ownAuto, ownRises, ownWants, ownStates, ownSteady, pierced } from "../../shared/rulebook-subplay.ts";
import { SPARED } from "../../shared/rulebook-hits.ts";
import { attackWith, strongestAttack } from "./attack.ts";
import { hideSpot } from "./hide.ts";
import { hitsOf } from "./hits.ts";
import { beginRoll, d20Of, dieOf, noTape, writeRoll } from "./dice.ts";
import { blowOn, type Blow } from "./blow.ts";
import { heldNow as spellsHeld, holdCheck, spellEvents } from "./hold.ts";
import { bringCompanion, companionNow } from "./companion.ts";
import { familiarArrives, familiarOf, makeFamiliar } from "./familiar.ts";
import { FAMILIAR_FORMS, familiarComes } from "../../shared/rulebook-familiar.ts";
import { PAGE } from "../../shared/rulebook-page.ts";
import { GAZE } from "../../shared/rulebook-classes.ts";
import { playViewLevels } from "./levels.ts";
import { selfIn } from "./curses.ts";
import { countedConditions, getSetting, keptSheet, setSheet, sheetOf } from "./light.ts";
import { spellNamed } from "./library.ts";
import { bookPartRest } from "./rest.ts";
import { fillSlots } from "../../shared/rulebook-openings.ts";
import type { Recovered } from "../../shared/rulebook-rest.ts";
import { justNow, takesOf, type Takes } from "../../shared/rulebook-takes.ts";
import { feetLeft, missing, useGives, type Cost, type Spends, type TurnLeft } from "../../shared/rulebook-turn.ts";
import { fightIn } from "../../shared/rulebook-legends.ts";
import { charge, d4sNow, lastingNow, linesNow, pay, stanceNow, turnLeftNow } from "./stance.ts";
import { bodily, isBurst, useBurst } from "./traits.ts";
import { isNearby, useNearby } from "./nearby.ts";
import { isSwarm, mending } from "./mends.ts";
import { swarmKeeps } from "../../shared/rulebook-traits.ts";
import { breaksSays, charmedWhy, charmersNow, showsSays } from "./charmed.ts";
import { heldOff } from "./proof.ts";
import { auraOf, aurasNow, foesOf } from "./aura.ts";
import { AURA, AURA_LEVEL, listed } from "../../shared/rulebook-aura.ts";
import { auraKeeps } from "../../shared/rulebook-proof.ts";
import { checkFor, evenOut } from "./throw.ts";
import { heldNow } from "./menders.ts";
import { castsNow } from "./casts.ts";
import { handsNow, keptDice, useEvents, usesNow, vitalsNow } from "./used.ts";
import { wieldable } from "./wield.ts";
import { beastNamed, shapeWords, shapedSheet } from "../../shared/rulebook-shape.ts";
import { formOf, sheetIn, shapeNow } from "./shape.ts";
import { kindOf, kindSaid } from "../../shared/rulebook-kind.ts";
import { levelWords, classLevel, isMulti } from "../../shared/rulebook-multi.ts";
import { sheetAs } from "../../shared/rulebook-played.ts";
import { slotsFor } from "../../shared/rulebook-spells.ts";

// ---- what the play screen is told ----------------------------------------------------

function peopleOf(world: WorldDb, storyId: number, events: readonly BookEvent[], lines: readonly DiceRoll[], hitDice: boolean): UsePerson[] {
  const out: UsePerson[] = [];
  const dice = heldNow(world, storyId);
  for (const personId of sceneIds(world, storyId)) {
    const person = world.getPerson(personId);
    if (!person) continue;
    const { hitDice: hd } = vitalsOf(selfIn(world, storyId, personId));
    // Their Hit Point maximum as it is now: what a spell added to it counts (Aid).
    const { hpMax: max, resist, immune, vulnerable } = vitalsNow(world, storyId, personId);
    const standing = standingNow(world, storyId, personId, events);
    const blow = blowOn(world, storyId, personId);
    const die = dice.find((d) => d.personId === personId);
    const conditions = [...new Set(countedConditions(world, storyId, personId).flatMap((c) => bookCondition(c.name)?.key ?? []))];
    // What kind of creature they are, as the story plays them: a Beast's form changes no kind.
    const theirs = sheetIn(world, storyId, personId);
    const kind = kindOf(theirs);
    out.push({ personId, name: person.name, ...(kind ? { kind, ...(kindSaid(theirs) ? { kindSaid: true } : {}) } : {}), ...(blow ? { blow: { ...(blow.how ? { how: blow.how } : {}), taken: blow.event.taken, ...(blow.past ? { past: true as const } : {}), ...(blow.used ? { used: blow.used } : {}) } } : {}), hp: standing.hp, max, down: standing.state !== "up", dead: standing.state === "dead", defences: { resist, immune, vulnerable }, conditions, ...(die ? { die: die.sides, dieBy: die.by } : {}), ...(hitDice && hd ? { hitDice: (({ die: size, left }) => ({ die: size, left }))(hitDiceLeftIn(world, storyId, personId, hd)) } : {}) });
  }
  return out;
}

/** The damage of the last thing that hurt someone, when nothing has happened to their Hit Points since. */
function lastHitOf(events: readonly BookEvent[], personId: number): number {
  const last = [...events].reverse().find((e) => e.personId === personId);
  return last?.type === "damage" ? last.taken : 0;
}

/**
 * What a Wizard has to study: the level 1+ spells they chose to prepare, and the spells of their spellbook that are
 * not prepared and of a level they have spell slots for. Read from the sheet as it is kept, since Memorize Spell
 * changes that one; a spell their species or a feature gives them whatever they choose is not theirs to swap.
 * A sheet from before the app kept a spellbook has the spells they prepared for its book, and so nothing to swap in.
 */
function studyOf(casting: Sheet["casting"]): UseNow["study"] {
  if (!casting) return undefined;
  const top = casting.slots.reduce((most, count, i) => (count > 0 ? i + 1 : most), 0);
  const levelOf = (name: string): number => spellNamed(name)?.level ?? 0;
  const chosen = casting.spells.filter((s) => s.per === 0 && !s.free && !s.ability && levelOf(s.name) >= 1);
  const book = casting.spellbook ?? chosen.map((s) => s.name);
  const has = new Set(casting.spells.map((s) => s.name));
  return {
    prepared: chosen.filter((s) => book.includes(s.name)).map((s) => ({ name: s.name, level: levelOf(s.name) })),
    unprepared: book.filter((name) => !has.has(name) && levelOf(name) >= 1 && levelOf(name) <= top).map((name) => ({ name, level: levelOf(name) })),
  };
}

/** What a Wizard prepares of a sheet that is kept: of somebody with other classes too, their spells as a Wizard alone. */
function wizardsOwn(kept: Sheet): Sheet["casting"] {
  const casting = sheetAs(kept, "wizard").casting;
  return casting && isMulti(kept.character) ? { ...casting, slots: slotsFor("wizard", classLevel(kept.character, "wizard"))?.slots ?? [], pact: null, spells: casting.spells.map(({ ability: _ability, ...s }) => s) } : casting;
}

function nowOf(world: WorldDb, storyId: number, person: { id: number; name: string }, sheet: Sheet, uses: { state: UseState; resources: Resource[]; cls: ClassState }, events: readonly BookEvent[], lines: readonly DiceRoll[]): UseNow {
  const casting = sheet.casting;
  const study = uses.resources.some((r) => r.id === "memorize-spell") ? studyOf(wizardsOwn(keptSheet(world, person.id))) : undefined;
  const turn = turnLeftNow(world, storyId, person.id);
  const blow = blowOn(world, storyId, person.id);
  const newest = parseJson<DiceRoll>(world.pendingEvents(storyId).findLast((e) => e.kind === "dice")?.data ?? "");
  const hit = world.pendingEvents(storyId).at(-1)?.kind === "dice" && newest?.attack?.hit && newest.book?.type === "damage" ? newest : null;
  const wants = ownWants(uses.cls);
  const pack = wants.pack ? packFor(world, person.id) : null;
  const holds = spellsHeld(world, storyId).find((h) => h.by === person.id);
  const scene = sceneIds(world, storyId).map((id) => ({ id, name: world.getPerson(id)?.name ?? "", state: standingNow(world, storyId, id, events).state }));
  const foes = foesOf(lines, person.id);
  const carries = carriesNow(world, storyId, person, pack ?? packFor(world, person.id), scene, fightIn(lines)?.fighters.map((f) => f.personId), foes);
  return {
    ...(((): boolean => {
      const last = lines.findLast((l) => l.fight?.type === "turn" || l.spends?.personId === person.id);
      return last?.spends?.personId === person.id && last.spends.costs.some((c) => c === "action" || c === "magic" || c === "attack");
    })()
      ? { acted: true }
      : {}),
    ...(lines.slice(lines.findLastIndex((l) => l.fight !== undefined) + 1).some((l) => l.attack?.personId === person.id && l.attack.how === "melee" && l.attack.hit && (l.attack.crit || (l.stood !== undefined && l.stood.before.state === "up" && l.stood.after.state !== "up"))) ? { felled: true } : {}),
    ...(hit ? { struck: { by: hit.attack!.personId, at: hit.attack!.targetId, kind: hit.attack!.damage[0]?.kind ?? "" } } : {}),
    ...(holds ? { holds: { spell: holds.spell, choice: holds.choice } } : {}),
    ...(uses.state.fell ? { fell: true } : {}),
    who: person.name,
    personId: person.id,
    left: leftOf(uses.resources, uses.state),
    on: uses.state.on,
    slots: casting ? slotsLeft(casting, castingOf(spellEvents(world, storyId), person.id)) : [],
    people: peopleOf(world, storyId, events, lines, wants.hitDice),
    ...(pack ? { ...(pack.kept ? { pack: pack.things } : {}), kits: kitsUsed(world, person.id) } : {}),
    // classes/rogue/rogue-subclass-thief/level-3-fast-hands: "As a Bonus Action, you can do one of the following." One of them: "Take the Utilize action".
    ...(carries ? { carries: fastHands(uses.cls) && turn?.left.bonus !== false ? { ...carries, quick: true as const } : carries } : {}),
    did: lastingNow(world, storyId).flatMap((g) => (g.by === person.id ? [{ personId: g.personId, what: g.what }] : [])),
    just: justNow(lines, person.id, waitsFor),
    lastHit: blow?.event.taken ?? lastHitOf(events, person.id),
    ...(blow ? { blow: { by: blow.by, byName: blow.by === null ? "" : (world.getPerson(blow.by)?.name ?? ""), taken: blow.event.taken, kind: blow.event.kind, ...(blow.how ? { how: blow.how } : {}), ...(blow.held && !blow.past ? { held: true as const } : {}), ...(blow.past ? { past: true as const } : {}), ...(blow.used ? { used: blow.used } : {}) } } : {}),
    ...(turn && hitsOf(world, storyId).used(person.id).includes(SPARED) ? { spared: true } : {}),
    ...(turn ? { fight: { moved: turn.left.feet > 0, covered: hideSpot(world, storyId, person.id), mine: turn.mine, done: turnDone(lines, person.id) ?? { hits: [], used: [] } }, used: hitsOf(world, storyId).used(person.id).filter((id) => id.startsWith(OWN)) } : {}),
    ...companionOf(world, storyId, person.id, events),
    ...servedBy(world, storyId, person.id),
    ...pageOf(world, storyId, person.id, uses.resources),
    ...auraIn(world, storyId, person.id, sheet, lines),
    reaches: reachesNow(world, storyId, person),
    ...(foes.length > 0 ? { foes } : {}),
    casts: castsNow(world, storyId, person.id, turn !== null, lines),
    kept: keptDice(world, storyId, person.id),
    ...(study ? { study } : {}),
  };
}

/** What somebody gets back by themselves as a Short Rest ends: the highest spell slots first. */
export function recoveredNow(world: WorldDb, storyId: number, person: { id: number; name: string }): Recovered[] {
  const uses = usesNow(world, storyId, person.id);
  if (!uses) return [];
  return recoveries(uses.cls, nowOf(world, storyId, person, selfIn(world, storyId, person.id), uses, bookEvents(world, storyId), linesNow(world, storyId)), fillSlots);
}

/** Who stands in a Paladin's aura, and whether the fight's map says so: what the use that says it reads. */
function auraIn(world: WorldDb, storyId: number, holderId: number, sheet: Sheet, lines: readonly DiceRoll[]): Pick<UseNow, "aura" | "measured"> {
  const cls = classStateOf(sheet);
  if (!cls || !auraKeeps(cls).paladin || levelIn(cls, "paladin") < AURA_LEVEL) return {};
  const aura = auraOf(world, storyId, holderId, levelIn(cls, "paladin"), lines);
  return { ...(aura.measured ? { measured: true as const } : {}), aura: aura.in.map((personId) => ({ personId, name: world.getPerson(personId)?.name ?? "Someone" })) };
}

/** The names on a Warlock's page, in the order they were written: what their Gift of the Protectors keeps. */
function pageOf(world: WorldDb, storyId: number, holderId: number, resources: readonly Resource[]): Pick<UseNow, "page"> {
  if (!resources.some((r) => r.id === PAGE)) return {};
  return { page: (pagesNow(world, storyId).get(holderId) ?? []).map((personId) => ({ personId, name: world.getPerson(personId)?.name ?? "Someone" })) };
}

/** Someone's familiar, wherever it is: what a Warlock's Investment of the Chain Master answers for. */
function servedBy(world: WorldDb, storyId: number, holderId: number): Pick<UseNow, "familiar"> {
  const it = familiarOf(world, holderId);
  return it ? { familiar: { personId: it.personId, name: it.name, here: sceneIds(world, storyId).includes(it.personId), invested: it.link.invested === true } } : {};
}

/** The companion someone has with them, for what is told it: how it stands, and what it did this turn. */
function companionOf(world: WorldDb, storyId: number, holderId: number, events: readonly BookEvent[]): Pick<UseNow, "companion"> {
  const c = companionNow(world, storyId, holderId);
  if (!c) return {};
  const state = standingNow(world, storyId, c.personId, events).state;
  const left = turnLeftNow(world, storyId, c.personId)?.left;
  const fighters = fightIn(linesNow(world, storyId))?.fighters ?? [];
  const side = fighters.find((f) => f.personId === c.personId)?.side;
  const foes = side === undefined ? [] : fighters.filter((f) => f.side !== side).map((f) => f.personId);
  return { companion: { ...c, foes, up: state === "up", dead: state === "dead", told: left ? left.actions <= 0 : false, quick: left ? !left.bonus : false } };
}

/** The class features of everyone in the scene who has any to use or to count, the player's own character first. */
/**
 * Somebody of no class who has a use for their hands all the same: with something in their pack that a button uses, or
 * with somebody who lies dying and is none of their enemies (docs/rulebook.md R266), or outside a fight with somebody who
 * is tied up, themself or another (docs/rulebook.md R270), or in one with their weapon on the ground (docs/rulebook.md R280).
 */
function handsFor(world: WorldDb, storyId: number, personId: number, scene: readonly number[], fight: ReturnType<typeof fightIn>, events: readonly BookEvent[]): ReturnType<typeof handsNow> | null {
  const things = withPacks(goodsOf(world, personId).things);
  const side = (id: number): string | undefined => fight?.fighters.find((f) => f.personId === id)?.side;
  const helps = (): boolean => !["beast", "mindless"].includes(natureOf(selfIn(world, storyId, personId))) && scene.some((id) => id !== personId && (side(id) === "against") === (side(personId) === "against") && ["dying", "out"].includes(standingNow(world, storyId, id, events).state));
  const tied = (): boolean => !fight && lastingNow(world, storyId).some((g) => bondOn(g) !== undefined && scene.includes(g.personId)) && !["beast", "mindless"].includes(natureOf(selfIn(world, storyId, personId)));
  const fell = (): boolean => !!fight && droppedOf(lastingNow(world, storyId), personId).length > 0;
  return usable(things) || hasLamp(things) || helps() || tied() || fell() || (fight !== null && fight !== undefined && lastingNow(world, storyId).some((g) => g.what === "lays" && spillOf(g.source)?.name === OIL_SPILL)) ? handsNow(world, storyId, personId) : null;
}

/**
 * What everybody in the scene can use now. `only`: of one of them, for whoever asks about nobody else. `hands`: with what
 * somebody of no class carries, which is none of the things a Reaction is made of.
 */
export function usesView(world: WorldDb, storyId: number, only?: number, hands = true): UsesView[] {
  const story = world.getStory(storyId);
  if (!story) return [];
  const events = bookEvents(world, storyId);
  const used = useEvents(world, storyId);
  const lines = linesNow(world, storyId);
  const fight = fightIn(lines);
  const out: UsesView[] = [];
  const scene = sceneIds(world, storyId);
  for (const personId of scene) {
    if (only !== undefined && personId !== only) continue;
    const person = world.getPerson(personId);
    const uses = usesNow(world, storyId, personId, used) ?? (hands ? handsFor(world, storyId, personId, scene, fight, events) : null);
    // What a stat block lets them do, which the Druid who took a beast's form has as well (acts.ts; docs/rulebook.md R225).
    const acts = person ? [...actViews(world, storyId, person), ...rushViews(world, storyId, person), ...raiseViews(world, storyId, person), ...veilViews(world, storyId, person), ...cryViews(world, storyId, person), ...shiftViews(world, storyId, person), ...leaveViews(world, storyId, person), ...dismissViews(world, storyId, person), ...alterViews(world, storyId, person), ...reshapeViews(world, storyId, person), ...retortViews(world, storyId, person), ...dryViews(world, storyId, person)] : [];
    if (person && !uses && acts.length > 0) out.push({ personId, name: person.name, own: personId === story.player_id, title: "", counted: [], on: [], actions: acts });
    if (!person || !uses) continue;
    const sheet = selfIn(world, storyId, personId);
    const now = nowOf(world, storyId, person, sheet, uses, events, lines);
    const auras = now.aura && now.aura.length > 0 ? aurasNow(world, storyId, lines) : [];
    const turn = turnLeftNow(world, storyId, personId);
    // On the turn a Rage lasts to the end of: whether anything has kept it up yet.
    const rage = uses.state.on.includes("rage") ? rageNow(world, storyId, fight, personId, levelIn(uses.cls, "barbarian"), lines) : null;
    const rageNote = rage && rageAtTurnEnd(rage, levelIn(uses.cls, "barbarian"), rage.bonus) !== "stays" ? (rage.bonus ? "nothing has kept it up this turn yet, so their Bonus Action goes on it as the turn ends" : "it ends with this turn unless they attack an enemy or make one roll a saving throw") : "";
    // In a fight, what the turn has no room for says so before it is pressed.
    const actions = actionsOf(uses.cls, now).map((a) => (a.why !== "" || !turn ? a : { ...a, why: turnLacks(world, storyId, personId, a.id, turn, costsOf(uses.cls, a.id, a.takes, turn.left).costs) })).concat(acts);
    if (actions.length === 0 && uses.resources.length === 0) continue;
    const melded = meldedNow(world, storyId, person);
    const shown = trueFormWhy(world, storyId, person);
    if (shown) for (const [i, a] of actions.entries()) if (a.id === "wild-shape") actions[i] = { ...a, why: shown };
    if (melded) for (const [i, a] of actions.entries()) if (a.id.startsWith(CARRIED_ID)) actions[i] = { ...a, why: melded };
    const shape = uses.state.on.includes("wild-shape") ? shapeNow(world, storyId, personId, used) : null;
    const once = hitsOf(world, storyId).used(personId).filter((id) => id.startsWith(OWN));
    out.push({
      personId,
      name: person.name,
      own: personId === story.player_id,
      title: sheet.character ? levelWords(sheet.character) : "",
      // Something only kept count of (how often Relentless Rage was used) is not a thing to run out of, and is not listed.
      counted: uses.resources.filter((r) => !r.tally).map((r) => ({ id: r.id, name: r.name, left: now.left[r.id] ?? 0, max: r.max, unit: r.unit, back: r.back === "one-long" && (uses.state.spent[r.id] ?? 0) > 1 ? `${restsWords(uses.state.spent[r.id]!).replace(/^b/, "B")}.` : BACK_WORDS[r.back] })),
      on: [
        ...uses.state.on.map((id) => ({ id, name: stateName(id, ownStates(uses.cls)), ...(id === "rage" && rageNote ? { note: rageNote } : id === "wild-shape" && shape ? { note: `as ${/^[aeiou]/i.test(shape.name) ? "an" : "a"} ${shape.name}` } : {}) })),
        // Who stands in a Paladin's aura, which is not a thing switched on: it is told here all the same, where the player looks for how things stand.
        ...(now.aura && now.aura.length > 0 ? [{ id: AURA, name: "Aura of Protection", note: `${listed(now.aura.map((a) => a.name))} ${now.aura.length === 1 ? "stands" : "stand"} in it${auras.some((a) => a.by === personId) ? "" : ", and it is out while they have the Incapacitated condition"}` }] : []),
      ],
      actions,
      ...(once.length > 0 ? { used: once } : {}),
    });
  }
  return out;
}

/** What the play screen needs: everything before it, and in a world played the Full way the class features of those in the scene. */
export function playViewUses(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewLevels(world, storyId);
  if (!view || view.mode !== "full") return view;
  const uses = usesView(world, storyId);
  return uses.length > 0 ? { ...view, uses } : view;
}

/** Whether a use answers the last blow they took, which can be from right before their own turn began. */
const answers = (action: string, cls?: ClassState): boolean => action === "stones-endurance" || action === "storms-thunder" || ownAnswers(cls, action);
const isLate = (world: WorldDb, storyId: number, personId: number, action: string): boolean => answers(action, usesNow(world, storyId, personId)?.cls) && blowOn(world, storyId, personId)?.late === true;

/** Why the turn does not hold a use, or nothing. */
function turnLacks(world: WorldDb, storyId: number, personId: number, action: string, turn: { left: TurnLeft; mine: boolean }, costs: Cost[]): string {
  if (isLate(world, storyId, personId, action)) return turn.left.kept ? "" : "Their Reaction was used before their turn began.";
  return missing(turn.left, turn.mine, costs);
}

/** What a use takes of a turn. A Monk's Fleet Step makes Step of the Wind free right after another Bonus Action. */
function costsOf(cls: ClassState, action: string, takes: Takes, left: TurnLeft, what = ""): Pick<Spends, "costs" | "attacks" | "gives"> {
  if (fleetSteps(cls) && left.justBonus && (action === "step-of-the-wind" || (action === "monk-step" && what !== "Disengage"))) return { costs: [] };
  return takesOf(takes, left, Math.max(...statesOf(cls).map((p) => attacksATurn(p.cls, p.level)), ownAttacks(cls)));
}

// ---- using one ---------------------------------------------------------------------------

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);
const pointOf = (v: unknown): { x: number; y: number } | undefined => {
  const p = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return typeof p.x === "number" && typeof p.y === "number" && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : undefined;
};
const ids = (v: unknown, most: number): number[] => [...new Set((Array.isArray(v) ? v : []).map(whole).filter((x) => !Number.isNaN(x)))].slice(0, most);

/** An ally strikes at once on somebody's order, for their Reaction, with what the order adds. The line of the order is written by then, and the blow is a line of its own. */
function ordered(world: WorldDb, storyId: number, o: NonNullable<UseOutcome["orders"]>, opts: { writing: boolean }): void {
  const target = world.getPerson(o.target)!;
  const sheet = sheetOf(world, o.ally);
  const best = strongestAttack(sheet, (a) => wieldable(world, { id: o.ally, name: world.getPerson(o.ally)?.name ?? "" }, sheet, a));
  attackWith(world, storyId, { personId: o.ally, targetId: target.id, attack: best.name, how: best.reach === "ranged" ? "ranged" : "melee" }, { ...opts, chance: `${o.source}: a blow at once, on another's word.`, ordered: { dice: o.dice, source: o.source } });
}

/**
 * Use one feature of someone's class. It goes into the story as a dice line,
 * belongs to the next reply, and comes off with Undo like any other roll.
 */
export function useFeature(world: WorldDb, storyId: number, raw: unknown, opts: UseOpts): DiceRoll {
  // What it writes stands or falls together: a companion who comes with it, and the line that says so.
  const act = typeof (raw as { action?: unknown } | null)?.action === "string" && (raw as { action: string }).action.startsWith(ACT_ID);
  return world.db.transaction(() => (act ? (isBurst(world, storyId, raw) ? useBurst : isNearby(world, raw, storyId) ? useNearby : isRush(world, storyId, raw) ? useRush : isRaise(world, storyId, raw) ? useRaise : isVeil(world, storyId, raw) ? useVeil : isCry(world, storyId, raw) ? useCry : isShift(world, storyId, raw) ? useShift : isLeave(world, storyId, raw) ? useLeave : isDismiss(world, storyId, raw) ? useDismiss : isAlter(world, storyId, raw) ? useAlter : isReshape(world, storyId, raw) ? useReshape : isRetort(world, storyId, raw) ? useRetort : isDry(world, storyId, raw) ? useDry : useAct)(world, storyId, raw, opts) : useOnce(world, storyId, raw, opts)));
}

/** What the line of a use begins with: whether it came of somebody's training or out of their pack. */
const headOf = (action: string): string => (action === FIRST_AID_ID ? "First aid" : action.startsWith(CARRIED_ID) ? "From the pack" : "Class feature");

interface UseOpts {
  writing: boolean;
  /** It answers a hit the app holds (answer.ts). */
  answering?: true;
  /** The kinds of damage that hit did. */
  kinds?: readonly string[];
  /** It happens by itself, because of the line before it. */
  auto?: boolean;
}

function useOnce(world: WorldDb, storyId: number, raw: unknown, opts: UseOpts): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to do it in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = world.getPerson(whole(r.personId));
  if (!person) throw new UserError("That person isn't in this world.", 404);
  const inScene = sceneIds(world, storyId);
  if (!inScene.includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const shown = r.action === "wild-shape" ? trueFormWhy(world, storyId, person) : "";
  if (shown) throw new UserError(shown, 409);
  // What they carry has melded into a shape a spell gave them (docs/rulebook.md R289).
  const melded = typeof r.action === "string" && r.action.startsWith(CARRIED_ID) ? meldedNow(world, storyId, person) : "";
  if (melded) throw new UserError(melded, 409);
  // Getting somebody out of a rope is one more thing done with the hands, in a fight or out of one (breakfree.ts; docs/rulebook.md R270).
  if (r.action === UNTIE_ID || r.action === SLIP_ID) return breakFree(world, storyId, { personId: person.id, targetId: r.action === SLIP_ID ? person.id : whole(r.target), does: "break" }, { writing: opts.writing });
  const sheet = selfIn(world, storyId, person.id);
  const uses = usesNow(world, storyId, person.id) ?? (typeof r.action === "string" && r.action.startsWith(CARRIED_ID) ? handsNow(world, storyId, person.id) : null);
  if (!uses) throw new UserError(`${person.name}'s sheet does not say which class they are. Give them a class on their own page first.`, 409);

  const tether = r.action === "clouds-jaunt" ? tetheredIn(lastingNow(world, storyId), person.id) : undefined;
  if (tether) throw new UserError(tetheredWhy(person.name, world.getPerson(tether.by)?.name ?? "What holds them", tether), 409);

  const events = bookEvents(world, storyId);
  // Their Hit Point maximum as it is now: what a spell added to it counts (Aid).
  const maxOf = (id: number): number => vitalsNow(world, storyId, id).hpMax;
  // How everyone stands as the line goes on: one use can touch the same person twice.
  const standing = new Map<number, Standing>();
  const stands = (id: number): Standing => standing.get(id) ?? standingNow(world, storyId, id, events);
  const names = (id: number): string[] => countedConditions(world, storyId, id).map((c) => c.name);

  const own = stands(person.id);
  // Against a blow to themselves, and not to somebody else: for that they have to be on their feet.
  const parries = ownAnswers(uses.cls, typeof r.action === "string" ? r.action : "") && (r.target === undefined || r.target === null || r.target === person.id);
  if (own.state === "dead" && r.action !== "stones-endurance" && !parries) throw new UserError(`${person.name} is dead.`, 409);
  // One thing is used at 0 Hit Points and takes no action: a Barbarian's Relentless Rage ("If you drop to 0 Hit
  // Points while your Rage is active and don't die outright, you can make a DC 10 Constitution saving throw").
  const rises = ownRises(uses.cls, typeof r.action === "string" ? r.action : "") && (r.target === undefined || r.target === null || r.target === person.id);
  const atZero = usableDown(typeof r.action === "string" ? r.action : "") || ((parries || rises) && own.state !== "up");
  if (own.state !== "up" && !atZero) throw new UserError(`${person.name} is down, and can do nothing until they are on their feet again.`, 409);
  // rules-glossary/rules-definitions/incapacitated: no action, Bonus Action or Reaction.
  const stuck = atZero || usableStill(typeof r.action === "string" ? r.action : "") ? undefined : names(person.id).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);

  const now: UseNow = { ...nowOf(world, storyId, person, sheet, uses, events, linesNow(world, storyId)), ...(opts.answering ? { answering: true as const } : {}), ...(opts.kinds ? { kinds: opts.kinds } : {}) };
  const input = {
    ...(r.target === undefined || r.target === null ? {} : { target: whole(r.target) }),
    targets: ids(r.targets, 12),
    ...(r.amount === undefined || r.amount === null ? {} : { amount: whole(r.amount) }),
    share: (Array.isArray(r.share) ? r.share : [])
      .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
      .map((x) => ({ personId: whole(x.personId), amount: whole(x.amount) }))
      .filter((x) => !Number.isNaN(x.personId) && x.amount > 0)
      .slice(0, 12),
    ...(typeof r.choice === "string" ? { choice: r.choice.slice(0, 40) } : {}),
    ...(typeof r.other === "string" ? { other: r.other.slice(0, 80) } : {}),
    slots: (Array.isArray(r.slots) ? r.slots : []).map(whole).filter((x) => !Number.isNaN(x)).slice(0, 12),
    ...(pointOf(r.place) ? { place: pointOf(r.place)! } : {}),
    ...(typeof r.text === "string" ? { text: r.text.replace(/\s+/g, " ").trim().slice(0, 60) } : {}),
  };
  // Whoever is on another plane or shut in a sphere is out of reach (docs/rulebook.md R172).
  if (!opts.auto) for (const other of new Set([...(input.target === undefined ? [] : [input.target]), ...input.targets, ...input.share.map((x) => x.personId)])) mustReach(world, storyId, person, { id: other, name: world.getPerson(other)?.name ?? "" }, r.action === "turn-undead");
  // Gaze of Two Minds touches somebody willing. Kept up on a later turn, it asks for neither again.
  if (r.action === GAZE && input.target !== undefined && gazedBy(lastingNow(world, storyId), person.id)?.personId !== input.target) {
    const other = world.getPerson(input.target)?.name ?? "";
    const board = boardNow(world, storyId);
    const [me, at] = [board && standOf(board, person.id), board && standOf(board, input.target)];
    if (turnDone(linesNow(world, storyId), person.id) !== null && !sideWith(world, storyId, person.id, input.target)) throw new UserError(`${other} is not willing: Gaze of Two Minds is for somebody who is.`, 409);
    if (Math.max(me && at ? feetApart(me, at) : 0, gapOf(lastingNow(world, storyId), person.id, input.target)) > SQUARE_FEET) throw new UserError(`${other} is too far away to touch. Walk nearer first.`, 409);
  }
  // The app rolls, never the AI and never the browser.
  if (opts.auto) noTape();
  else beginRoll("use", raw);
  const out = useAction(uses.cls, now, typeof r.action === "string" ? r.action : "", input, (sides) => dieOf(person.id, sides), opts.auto === true);
  if ("problem" in out) throw new UserError(out.problem, 409);
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    const late = isLate(world, storyId, person.id, out.action);
    const cost = late ? { costs: [] } : costsOf(uses.cls, out.action, out.takes, left, out.what);
    const { costs } = cost;
    const feet = out.turn?.feet ?? 0;
    const problem = (out.action === "action-surge" || out.takes === "attack-action" || feet > 0) && !mine ? "It is not their turn yet." : feet > 0 && feetLeft(left, vitalsNow(world, storyId, person.id).speed) < feet ? `That takes ${feet} feet of movement, and they have less left.` : turnLacks(world, storyId, person.id, out.action, { left, mine }, costs);
    return problem ? { problem } : { ...cost, ...useGives(out.action, levelIn(uses.cls, out.action === "flurry-of-blows" ? "monk" : out.action === "second-wind" ? "fighter" : "barbarian"), out.what ?? "", ownSteady(uses.cls)), ...(out.turn ?? {}), ...(out.order ? { to: { personId: out.order.personId, ...(out.order.strikes ? { strikes: out.order.strikes } : {}), ...(out.order.act === "dash" ? { dash: true as const } : {}), ...(out.order.own ? { bonus: true as const } : {}) } } : {}) };
  });

  // The Reaction of whoever holds the die that is thrown, in place of anything of a turn of theirs.
  if (out.reacts !== undefined) {
    const holder = world.getPerson(out.reacts)!;
    Object.assign(
      paid,
      charge(world, storyId, holder, ({ left }) => {
        const late = blowOn(world, storyId, holder.id)?.late === true;
        return late ? (left.kept ? { costs: [] } : { problem: "Their Reaction was used before their turn began." }) : left.reaction ? { costs: ["reaction"] } : { problem: "Their Reaction is used until their next turn." };
      }),
    );
  }

  // The action of whoever writes their name on a Warlock's page: "a creature can take an action to write its name on
  // that page". Their own action, in their own turn; outside a fight nobody counts it.
  if (out.acts !== undefined) {
    const writer = world.getPerson(out.acts)!;
    if (stands(writer.id).state !== "up") throw new UserError(`${writer.name} is down, and can do nothing until they are on their feet again.`, 409);
    const held = names(writer.id).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
    if (held) throw new UserError(`${held.trim()}: ${writer.name} can take no action, Bonus Action or Reaction.`, 409);
    const theirs = pay(world, storyId, writer, "action", {}, "They write their name with the action of their own turn.");
    if (theirs.spends) Object.assign(paid, theirs);
  }

  const said: string[] = [out.line];
  const notes = [...out.notes];
  // A Beast's form: what the app plays for them from here on, in a line for the player's screen (shape.ts).
  const form = out.on === "wild-shape" ? beastNamed(out.what ?? "") : undefined;
  const taken = form ? formOf(form.id) : null;
  if (taken) notes.push(`${shapeWords(taken.name, shapedSheet(sheet, taken))} Their Hit Points stay their own, and the form lasts ${out.hours === 1 ? "an hour" : `${out.hours ?? 1} hours`} at most.`);
  if (out.on === "wild-shape") for (const id of uses.state.on.filter((s) => SPECIES_STATES.includes(s))) notes.push(`${stateName(id, {})} ends: a Beast's form keeps nothing of what their species gives.`);
  const results: NonNullable<UseRoll["results"]> = [];
  const saves: UseSave[] = [];
  // What it leaves on anyone, kept by the line while a fight is on (src/shared/rulebook-lasting.ts). Outside a fight
  // there are no turns to end it with, and the line itself has said what happened.
  const fighting = turnDone(linesNow(world, storyId), person.id) !== null;
  const source = out.what ? `${out.name.split(":")[0]} (${out.what})` : out.name;
  const gives: Given[] = [...(out.given ?? [])];
  const away: Apart[] = [...(out.away ?? [])];
  let unkept = false;
  const leave = (target: { id: number; name: string }, all: readonly Leaves[], save?: { ability: string; dc: number }, told = false): void => {
    // What they cannot have does not take hold of them (docs/rulebook.md R94): a raging Berserker is not frightened.
    const { leaves, said: why } = heldOff(world, storyId, target, all, person.id);
    if (!told) notes.push(...why);
    if (leaves.length === 0) return;
    // What lasts by the hour lasts outside a fight as well, by the story's clock (Antitoxin).
    const keeps = fighting ? leaves : leaves.filter((l) => l.minutes !== undefined || l.lasts);
    if (keeps.length < leaves.length) unkept = true;
    if (keeps.length > 0) gives.push(...givenFrom(keeps, { personId: target.id, who: target.name, speed: vitalsNow(world, storyId, target.id).speed, dex: abilityModifier(sheetIn(world, storyId, target.id).scores.dex) }, person.id, source, save).map((g) => (g.minutes !== undefined && scene.storyTime ? { ...g, since: scene.storyTime } : g)));
  };
  const spellsNow = spellEvents(world, storyId);
  // Relentless Endurance answers once: a second blow inside this one line finds it spent. So does a Warlock's page,
  // for everyone whose name is on it.
  const endured = noneEndured();
  // rules-glossary/rules-definitions/charmed-condition: "You can't ... target the charmer with damaging abilities".
  let dear: number[] | undefined;
  const touch = (target: { id: number; name: string }, made: BookEvent, words?: (after: Standing, max: number) => string): void => {
    if (made.type === "damage" && target.id !== person.id) {
      dear ??= charmersNow(world, storyId, person.id);
      if (dear.includes(target.id)) throw new UserError(charmedWhy(person.name, target.name, `use ${out.name.split(":")[0]} to hurt them`), 409);
    }
    const max = maxOf(target.id);
    const before = stands(target.id);
    const spared = onceEndured(endured, before, made);
    const event = spared.type === "damage" ? bodily(world, storyId, target, before, spared, [{ kind: spared.kind, total: spared.amount }]) : spared;
    const after = applyEvent(before, event);
    standing.set(target.id, after);
    const stood = { before, after, max };
    // Hurt while holding a spell: what becomes of it, in the same line.
    const held: Held | undefined = event.type === "damage" ? holdCheck(world, storyId, target, event.taken, after, spellsNow, [], person.id) : undefined;
    results.push({ book: event, stood, ...(held ? { held } : {}) });
    said.push(words ? words(after, max) : eventLine(event, stood));
    if (held) said.push(heldLine(held));
  };

  /** Somebody lies dying no longer. */
  const aid = (id: number): void => touch({ id, name: world.getPerson(id)?.name ?? "" }, { type: "aid", personId: id, who: world.getPerson(id)?.name ?? "" });

  // Whoever comes with it comes whole, however they were when they were last here.
  if (out.brings) {
    const came = bringCompanion(world, storyId, person, out.brings);
    if (!inScene.includes(came.id)) inScene.push(came.id);
    const before = stands(came.id);
    const max = maxOf(came.id);
    if (before.state !== "up" || before.hp < max) touch(came, { type: before.state === "dead" ? "revive" : "set", personId: came.id, who: came.name, hp: max, max }, () => "");
  }
  // A familiar comes the same way (familiar.ts): made, or given its new form, before the line that tells of it, and
  // in the scene once that line is written. classes/druid/druid-class-features/level-2-wild-companion: "the familiar
  // is Fey and disappears when you finish a Long Rest."
  const spirit = out.familiar ? (FAMILIAR_FORMS.find((f) => f.id === out.familiar) ?? null) : null;
  const served = spirit ? makeFamiliar(world, storyId, person, spirit, { fey: true }) : null;
  if (served) {
    if (served.book) touch({ id: served.id, name: served.name }, served.book, () => "");
    said.push(familiarComes({ holder: person.name, name: served.name, form: served.form, how: served.how }));
  }

  // spells/spell-descriptions/ray-of-enfeeblement: "it also subtracts 1d8 from all its damage rolls". A feature's own
  // damage, rolled once for everyone it catches, loses one d8 of theirs.
  const asked = [...out.saves, ...(out.foe?.save ? [out.foe.save] : [])];
  const feeble = asked.some((s) => s.damage) ? lastingFeeble(lastingNow(world, storyId), person.id) : undefined;
  const feebleOff = feeble ? dieOf(person.id, feebleDie(feeble)) : 0;
  if (feeble) said.push(feebleDamageWhy(feeble, feebleOff));
  const wholeOf = (amount: number): number => Math.max(0, amount - feebleOff);
  /** What somebody was tied up with by it, which is on them now. */
  let tiedWith: string | undefined;
  for (const ask of asked) {
    const target = world.getPerson(ask.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    const before = stands(target.id);
    if (before.state === "dead") throw new UserError(`${target.name} is dead. Leave them out of it.`, 409);
    const plan = planCheck(sheetIn(world, storyId, target.id), conditionsFor(names(target.id), before), {
      kind: ask.skill ? "check" : "save",
      raging: usesNow(world, storyId, target.id)?.state.on.includes("rage") ?? false,
      ...(ask.against ? { against: ask.against } : {}),
      ability: ask.ability,
      skill: ask.skill ?? "",
      lean: rollLean(world, storyId, target.id, { kind: ask.skill ? "check" : "save", ability: ask.ability, skill: ask.skill ?? "", ...(ask.against ? { against: ask.against } : {}), ...(ask.damage ? { kinds: [ask.damage.kind] } : {}), by: person.id }),
      advantage: false,
      disadvantage: false,
      needsSight: false,
      needsHearing: false,
      fearOutOfSight: false,
    });
    // What the feature itself adds to the roll: a Fighter's level on the saving throw Indomitable makes again.
    if (ask.plus && !plan.fails && !plan.succeeds) {
      plan.extra += ask.plus.amount;
      plan.because.push(ask.plus.why);
    }
    if (!plan.fails && !plan.succeeds) {
      const d4 = d4sNow(world, storyId, target.id, (sides) => dieOf(target.id, sides));
      plan.extra += d4.plus;
      plan.because.push(...d4.because);
    }
    evenOut(world, storyId, target.id, plan);
    const thrown = checkFor(world, storyId, target.id, plan, ask.dc, { kind: ask.skill ? "check" : "save", ability: ask.ability, skill: ask.skill ?? "" });
    const save: UseSave = {
      targetId: target.id,
      target: target.name,
      ability: ask.ability,
      ...(ask.skill ? { skill: ask.skill } : {}),
      dc: ask.dc,
      dice: thrown.dice,
      mode: plan.mode,
      bonus: plan.modifier + plan.proficiency + plan.extra - plan.penalty,
      success: thrown.success,
      because: [...plan.because, ...thrown.notes],
    };
    // A die or a total that a feature counts as higher (Reliable Talent): the line says what it came to.
    if (thrown.dice.length > 0 && thrown.total !== saveTotal(save)) save.total = thrown.total;
    saves.push(save);
    if (!save.success) {
      gives.push(...(ask.gives ?? []));
      away.push(...(ask.away ?? []));
    }
    // A failure that would leave only what they cannot have says that, in place of the feature's own words for it.
    const left = (save.success ? ask.leaves?.pass : ask.leaves?.fail) ?? [];
    const off = heldOff(world, storyId, target, left, person.id);
    const spared = off.said.length > 0 && off.leaves.length === 0;
    said.push(useSaveLine(save, ABILITY_NAME[ask.ability]), spared ? off.said.join(" ") : `${target.name} ${save.success ? ask.pass : ask.fail}.`);
    // rules: Evasion, for a Dexterity saving throw that would halve damage, and not while Incapacitated.
    const theirs = conditionsFor(names(target.id), before);
    const evades = ask.damage?.onPass === "half" && ask.ability === "dex" && hasFeature(sheetIn(world, storyId, target.id).features, "evasion") && !incapacitated(theirs);
    if (evades) save.because.push(save.success ? "Evasion: no damage on a success." : "Evasion: half the damage on a failure.");
    const whole = ask.damage ? wholeOf(ask.damage.amount) : 0;
    const amount = !ask.damage ? 0 : evades ? (save.success ? 0 : Math.floor(whole / 2)) : save.success ? (ask.damage.onPass === "half" ? Math.floor(whole / 2) : 0) : whole;
    if (ask.damage && amount > 0) {
      const { taken, because } = damageAgainst(vitalsNow(world, storyId, target.id), amount, ask.damage.kind);
      touch(target, { type: "damage", personId: target.id, who: target.name, amount, kind: ask.damage.kind, taken, crit: false, knockOut: false, max: maxOf(target.id), fate: fateOf(world, storyId, target.id), because, ...endureOf(world, storyId, target.id) });
    }
    // Hit Points a success brings: Relentless Rage sets a Barbarian at 0 to twice their level.
    if (ask.heal && ask.heal > 0 && save.success) touch(target, mending(world, storyId, target, ask.heal, maxOf(target.id)));
    // First aid that came out well: whoever lies there is no longer dying.
    if (ask.aids !== undefined && save.success) aid(ask.aids);
    // A knot that holds: it is on them from here, and no longer in anybody's pack (docs/rulebook.md R270).
    if (ask.binds && save.success) {
      const bound = world.getPerson(ask.binds.target);
      if (!bound || !inScene.includes(bound.id)) throw new UserError("Everyone it is used on has to be in the scene.");
      const before = gives.length;
      leave(bound, ask.binds.leaves);
      if (gives.length > before) tiedWith = ask.binds.uses;
    }
    leave(target, left, { ability: ask.ability, dc: ask.dc }, spared);
  }

  for (const g of out.gives ?? []) {
    const target = world.getPerson(g.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    leave(target, g.leaves);
  }
  if (out.lays) gives.push(...spills(world, storyId, person, out.lays.name, out.lays.place));
  if (unkept) notes.push("No fight is on, so no turns count how long it lasts: give the card by hand if it should.");

  // What it takes off someone: what a line of the fight left on them, and a card that says the same.
  const lifts: Lift[] = [];
  const cards: number[] = [];
  for (const l of out.lifts ?? []) {
    const target = world.getPerson(l.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    for (const what of l.what) {
      lifts.push({ personId: target.id, what });
      // What a spell has ride on it goes with it: "While Charmed, the creature has the Incapacitated condition and a Speed of 0."
      for (const g of lastingNow(world, storyId)) if (g.personId === target.id && g.what === what) for (const rider of ridersOf(g.source, what)) lifts.push({ personId: target.id, what: rider, source: g.source });
    }
    // A card that says the same goes with it, as the line is written (cards.ts).
    for (const c of countedConditions(world, storyId, target.id)) {
      if (c.id === undefined || cards.includes(c.id) || !l.what.some((w) => w === bookCondition(c.name)?.key)) continue;
      cards.push(c.id);
      notes.push(cardOff(c.name, target.name));
    }
  }

  // And so is oil on the ground (spills.ts; docs/rulebook.md R271).
  if (out.lights) {
    const burns = alight(world, storyId, person, [out.lights]);
    gives.push(...burns.gives);
    lifts.push(...burns.lifts);
  }

  // A light of theirs is lit, set down, taken up or put out (lamps.ts; docs/rulebook.md R245).
  if (out.lamp) {
    const turned = lampTurned(world, storyId, person, out.lamp);
    gives.push(...turned.gives);
    lifts.push(...turned.lifts);
  }

  // What they let go of is in their hand again (drops.ts; docs/rulebook.md R280).
  if (out.picks) lifts.push({ personId: person.id, what: "dropped", word: out.picks });

  let missed = false;
  /** What is left of the blow it answered, and the attack roll as that counts now. */
  let left_: number | undefined;
  let rollNow: UseRoll["rollNow"];
  /** How much of a blow is gone once it is another one: all of it when it misses now. */
  const turned = (blow: Blow, effect: { how: "miss" | "armor" | "again" | "half"; amount: number }): number => {
    const { roll, event } = blow;
    if (effect.how === "half") return event.taken - Math.floor(event.taken / 2);
    if (effect.how === "miss") {
      missed = true;
      said.push("The attack misses.");
      return event.taken;
    }
    if (!roll) throw new UserError("What hurt them was no attack roll.", 409);
    let used = roll.used;
    let ac = roll.ac;
    let mode = roll.mode as "normal" | "advantage" | "disadvantage";
    if (effect.how === "armor") {
      ac += effect.amount;
      notes.push(`The attack's ${roll.total} against Armor Class ${ac} now.`);
    } else if (roll.mode === "disadvantage") notes.push("The attack had Disadvantage already: it stands as it was.");
    else {
      // Advantage and Disadvantage cancel, which leaves the first die. With neither, another is thrown and the lower counts.
      used = roll.mode === "advantage" ? roll.dice[0]! : Math.min(roll.used, d20Of(roll.by));
      mode = roll.mode === "advantage" ? "normal" : "disadvantage";
      notes.push(`With Disadvantage the die is a ${used}, and was a ${roll.used}: ${roll.total - roll.used + used} against ${ac}.`);
    }
    rollNow = { mode, used, ac };
    // A 20 on the die hits whatever the Armor Class, and a 1 never does.
    if (used === 20 || (used !== 1 && roll.total - roll.used + used >= ac)) {
      said.push("The attack hits all the same.");
      return 0;
    }
    missed = true;
    said.push("The attack misses.");
    return event.taken;
  };
  // Whoever dealt the blow may have held against what answers it.
  const foeHeld = out.foe?.save ? saves.at(-1)!.success : false;
  const answeredBlow = out.foe ? blowOn(world, storyId, person.id) : null;
  let still = answeredBlow?.event.taken ?? 0;
  for (const effect of out.effects) {
    if (effect.type === "turn" && out.foe?.guards && foeHeld) continue;
    const target = world.getPerson(effect.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    const before = stands(target.id);
    if (before.state === "dead" && effect.type !== "less" && effect.type !== "turn" && effect.type !== "stand") throw new UserError(`${target.name} is dead. Nothing more happens to their Hit Points unless they are brought back to life.`, 409);
    if (effect.type === "temp") {
      if (isSwarm(world, storyId, target.id)) notes.push(swarmKeeps(target.name));
      else
      // "you decide whether to keep the ones you have or to gain the new ones": the app keeps whichever is more.
      if (before.temp >= effect.amount) notes.push(`${target.name} keeps the ${before.temp} Temporary Hit Points they have: the ${effect.amount} this gives are no more.`);
      else touch(target, { type: "temp", personId: target.id, who: target.name, amount: effect.amount });
    } else if (effect.type === "aid") {
      aid(target.id);
    } else if (effect.type === "heal") {
      // Beacon of Hope: the dice that heal somebody count as their highest number, where the healing is what they came to.
      const best = out.dice && out.sides && out.total === effect.amount ? hopeMore(lastingNow(world, storyId), target.id, out.dice, out.sides) : 0;
      if (best > 0) notes.push(hopeWhy(target.name));
      touch(target, mending(world, storyId, target, effect.amount + best, maxOf(target.id)));
    } else if (effect.type === "harm") {
      // Damage with no roll to avoid it, taken through their defences like any other.
      const { taken, because } = damageAgainst(effect.pierces ? { ...vitalsNow(world, storyId, target.id), resist: [] } : pierced(classStateOf(sheet), vitalsNow(world, storyId, target.id), []).v, effect.amount, effect.kind);
      touch(target, { type: "damage", personId: target.id, who: target.name, amount: effect.amount, kind: effect.kind, taken, crit: false, knockOut: false, max: maxOf(target.id), fate: fateOf(world, storyId, target.id), because, ...endureOf(world, storyId, target.id) });
    } else if (effect.type === "stand") {
      // The blow leaves them standing with that much, and not down at 0: it is as if they never fell.
      const max = maxOf(target.id);
      const hp = Math.min(max, effect.amount);
      touch(target, { type: before.state === "dead" ? "revive" : "set", personId: target.id, who: target.name, hp, max }, (after, most) => `${target.name} is now ${standingWords(after, most)}.`);
    } else if (effect.type === "less" || effect.type === "turn") {
      // The blow is reckoned again with that much less of it, from how they stood before it: it may not have brought them down at all.
      const blow = blowOn(world, storyId, target.id);
      if (!blow) throw new UserError("Nothing has just hurt them.", 409);
      const { endure: _endure, page: _page, ward: _ward, ...plain } = blow.event;
      const off = effect.type === "turn" ? turned(blow, effect) : effect.amount;
      const less = Math.max(0, blow.event.taken - off);
      if (target.id === person.id) still = less;
      left_ = less;
      const should = applyEvent(blow.stood.before, { ...(endures(blow.stood.before, blow.event) ? blow.event : plain), taken: less });
      const max = maxOf(target.id);
      const said_ = (after: Standing, most: number): string => `${target.name} is now ${standingWords(after, most)}.`;
      const steps: BookEvent[] = [];
      if (should.state === "up" && (before.state !== "up" || before.hp !== should.hp)) {
        // The dead take nothing but being brought back: here it is that they never fell.
        steps.push(before.state === "dead" ? { type: "revive", personId: target.id, who: target.name, hp: should.hp, max } : { type: "set", personId: target.id, who: target.name, hp: should.hp, max });
      }
      if (should.state === "up" && should.temp !== before.temp) steps.push({ type: "temp", personId: target.id, who: target.name, amount: should.temp });
      if (should.state === "dying" && before.state === "dead") {
        steps.push({ type: "revive", personId: target.id, who: target.name, hp: 1, max }, { ...plain, amount: 1, taken: 1, crit: false, knockOut: false, kind: "", because: [] });
      }
      if (steps.length === 0) said.push(`It is not enough: ${said_(before, max)}`);
      steps.forEach((step, i) => touch(target, step, i === steps.length - 1 ? said_ : () => ""));
    } else {
      // Part of a hit given back. It is told as a hit that did less, never as healing.
      touch(target, { type: "heal", personId: target.id, who: target.name, amount: effect.amount, max: maxOf(target.id) }, (after, max) => `${target.name} is now ${standingWords(after, max)}.`);
    }
  }

  const dealer = out.foe?.back && !foeHeld && still > 0 ? world.getPerson(out.foe.target) : null;
  if (dealer && inScene.includes(dealer.id) && stands(dealer.id).state !== "dead") {
    const { taken, because } = damageAgainst(vitalsNow(world, storyId, dealer.id), still, out.foe!.back!);
    touch(dealer, { type: "damage", personId: dealer.id, who: dealer.name, amount: still, kind: out.foe!.back!, taken, crit: false, knockOut: false, max: maxOf(dealer.id), fate: fateOf(world, storyId, dealer.id), because, ...endureOf(world, storyId, dealer.id) });
  }

  const use: UseRoll = {
    personId: person.id,
    who: person.name,
    action: out.action,
    name: out.name,
    spent: out.spent,
    ...(out.slots && out.slots.length > 0 ? { slots: out.slots } : {}),
    ...(out.on ? { on: out.on } : {}),
    ...(out.off ? { off: out.off } : {}),
    ...(out.dice ? { dice: out.dice, sides: out.sides ?? 0, plus: out.plus ?? 0, total: out.total ?? 0 } : {}),
    ...(out.what ? { what: out.what } : {}),
    // What lasts by the hour is counted from what the story's clock reads now.
    ...(out.on && out.hours ? { lasts: { hours: out.hours, since: scene.storyTime ?? "" } } : {}),
    ...(out.swaps ? { swaps: out.swaps } : {}),
    ...(out.answer ? { answer: out.answer } : {}),
    ...(saves.length > 0 ? { saves } : {}),
    ...(results.length > 0 ? { results } : {}),
    ...(out.spared ? { spared: out.spared } : {}),
    ...(out.drew ? { drew: out.drew } : {}),
    ...(out.dieOf === undefined ? {} : { dieOf: out.dieOf }),
    ...(out.hitDieOf === undefined ? {} : { hitDieOf: out.hitDieOf }),
    ...(out.kit ? { kit: out.kit } : {}),
    ...(out.made ? { made: out.made } : {}),
    ...(out.order ? { order: { personId: out.order.personId, who: out.order.who, act: out.order.act, ...(out.order.helps === undefined ? {} : { helps: out.order.helps }), ...(out.order.own ? { own: true as const } : {}) } } : {}),
    // Who holds the Bardic Inspiration die now, and what the story's clock read: the hour it lasts is counted from there.
    ...(out.inspires ? { inspires: { ...out.inspires, since: scene.storyTime ?? "" } } : {}),
    ...(out.page ? { page: out.page } : {}),
    ...(out.aura ? { aura: out.aura } : {}),
    ...(missed ? { turned: true as const } : {}),
    ...(out.answered ? { answered: out.answered } : {}),
    ...(out.answeredFor ? { answeredFor: out.answeredFor } : {}),
    ...(out.goesOn ? { goesOn: true as const } : {}),
    ...(out.answered && left_ !== undefined ? { left: left_ } : {}),
    ...(rollNow ? { rollNow } : {}),
    notes,
  };
  // What it does to what they carry: a kit used up, a thing made.
  const gone = out.uses ?? tiedWith;
  const usedUp = gone ? takesOne(packFor(world, person.id).things, gone) : undefined;
  if (usedUp?.opens) notes.push(opensSays(person.name, usedUp.opens));
  const things = [...(out.emptied ? [{ name: out.kit!, count: -1 }] : []), ...(usedUp?.things ?? []), ...(out.made ? [{ name: out.made, count: 1 }] : [])];
  if (out.emptied) said.push(`That was the last of the ${out.kit}.`);
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...(things.length > 0 ? { goods: { personId: person.id, who: person.name, things, copper: 0 } } : {}), ...paid, ...(gives.length > 0 ? { gives } : {}), ...(away.length > 0 ? { away } : {}), ...(lifts.length > 0 ? { lifts } : {}), ...(cards.length > 0 ? { cards } : {}) };
  // What the line keeps, in words, for the player's screen.
  for (const g of gives) notes.push(givenWords(g));
  // What its damage ended, told with it (docs/rulebook.md R101): the user's own hiding, and a charm on whoever it reached.
  const harmed = [...new Set(results.flatMap((res) => (res.book.type === "damage" && res.book.taken > 0 && res.book.personId !== person.id ? [res.book.personId] : [])))];
  if (harmed.length > 0) said.push(...showsSays(world, storyId, person), ...harmed.flatMap((id) => breaksSays(world, storyId, person.id, { id, name: world.getPerson(id)?.name ?? "" })));
  // classes/barbarian/barbarian-class-features/level-1-rage: "You can't maintain Concentration". Entering a Rage lets go
  // of the spell they held, in a line of its own before the Rage's, as letting go of one by choice is written.
  const holding = out.on === "rage" ? castingOf(spellsNow, person.id).holding : "";
  if (holding) {
    const held: Held = { personId: person.id, who: person.name, spell: holding, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] };
    world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: heldLine(held), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, held } satisfies DiceRoll });
    notes.push(`No Concentration in a Rage: ${holding} ended as it began.`);
  }
  // classes/wizard/wizard-class-features/level-5-memorize-spell: the prepared spell is changed on the sheet that is kept,
  // as a new level changes it, and before the line is written: a sheet that will not take it leaves no line behind.
  if (out.swaps) {
    const kept = keptSheet(world, person.id);
    const at = kept.casting?.spells.findIndex((s) => s.name === out.swaps!.out && s.per === 0) ?? -1;
    if (!kept.casting?.spellbook || at < 0 || !kept.casting.spellbook.includes(out.swaps.into) || kept.casting.spells.some((s) => s.name === out.swaps!.into)) {
      throw new UserError(`${person.name}'s sheet no longer has ${out.swaps.out} prepared and ${out.swaps.into} in the spellbook and not prepared.`, 409);
    }
    // The feature's own change: it is no change of the list after a Long Rest, and is not held to one.
    setSheet(world, person.id, { ...kept, casting: { ...kept.casting, spells: kept.casting.spells.map((s, i) => (i === at ? { name: out.swaps!.into, per: 0, asLevel: 0, ...(s.of ? { of: s.of } : {}) } : s)) } }, { studied: true });
  }
  writeRoll(world, { storyId, sceneId: scene.id, text: `${headOf(typeof r.action === "string" ? r.action : "")}. ${said.filter((x) => x !== "").join(" ")}`, data: roll });
  if (served) familiarArrives(world, storyId, person, served, opts);
  if (out.orders) ordered(world, storyId, out.orders, opts);
  // What begins with it begins now, each with a line of its own.
  if (out.on) for (const action of ownAuto(uses.cls, out.on, [...uses.state.on, out.on])) useFeature(world, storyId, { personId: person.id, action }, { writing: false, auto: true });
  return roll;
}

// ---- what the narrator is told ---------------------------------------------------------

const FEATURES = `Class features
A dice line that begins "Class feature" says that someone used something their training or their gift gives them: a second wind, a rage, a healing touch, a surge of focus, a turn of raw magic. It is settled. It happened as the line says, and what it did to anyone follows in the same line.
- Write it into the story in the story's own words, as something that person does or draws on. Never write a number of uses, points or dice, and never a word of the game such as a feature's name in capitals, a saving throw or a spell slot.
- Where the line says how a saving throw came out and what follows from it, that is what happened to them. Someone the line does not name is as they were.
- A line that says something has begun (a rage, a beast's shape, a weapon that shines) means it lasts until another line says it has ended. You do not end it. One thing ends a rage or a beast's shape with no line of its own: the one in it is knocked out.
- You do not decide that someone uses such a thing, and you never write what it would do before a line says so. If the story reaches a moment where your own people would, have them act in ways that need no line. Healing hands are the exception: you call for those as for a spell.
- A dice line that begins "From the pack" says that someone used something they carry: a potion, a flask that was thrown, a net, a poisoned blade. One that begins "First aid" says that someone tried to keep a dying person alive with their bare hands. Both are settled in the same way, and written in the same way.
- A dice line that begins "Special action" says that someone did what only their own kind can: breathed fire, threw a web, roared, held someone with a look. It is settled and written in the same way.`;

/** The rule book's standing part of the prompt: everything before it, and in a world played the Full way what a class feature is. */
export function bookPartUses(world: WorldDb): string {
  const part = bookPartRest(world);
  return getSetting(world).mode === "full" ? `${part}\n\n${FEATURES}` : part;
}
