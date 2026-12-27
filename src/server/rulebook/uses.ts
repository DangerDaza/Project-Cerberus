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

import { ATTACK_EFFECTS, conditionsFor } from "../../shared/rulebook-attack.ts";
import {
  BACK_WORDS,
  actionsOf,
  leftOf,
  resourcesOf,
  stateName,
  usableDown,
  useAction,
  useSaveLine,
  type Resource,
  type UseNow,
  type UsePerson,
  type UseRoll,
  type ClassState,
  type UseSave,
  type UseState,
  type UsesView,
  attacksATurn,
  fleetSteps,
} from "../../shared/rulebook-classes.ts";
import { applyEvent, damageAgainst, endures, eventLine, standingOf, standingWords, vitalsOf, type BookEvent, type Standing } from "../../shared/rulebook-full.ts";
import { classWord } from "../../shared/rulebook-levels.ts";
import { ABILITY_NAME, bookCondition, failedCheck, planCheck, throwCheck, type RulebookPlay, type Sheet } from "../../shared/rulebook-play.ts";
import { applyFight, type FightState } from "../../shared/rulebook-fight.ts";
import { rageAtTurnEnd } from "../../shared/rulebook-rage.ts";
import { givenWords, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { givenFrom, turnDone, type Leaves } from "../../shared/rulebook-leaves.ts";
import { endCondition } from "../rules/conditions.ts";
import { rageNow } from "./rage.ts";
import { castingOf, heldLine, slotsLeft, type Held } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookEvents, endureOf, fateOf, requireFull, sceneIds } from "./full.ts";
import { holdCheck, spellEvents } from "./hold.ts";
import { playViewLevels } from "./levels.ts";
import { bookDice, countedConditions, getSetting, sheetOf } from "./light.ts";
import { bookPartRest } from "./rest.ts";
import { missing, useCost, useGives, type Cost, type TurnLeft } from "../../shared/rulebook-turn.ts";
import { charge, d4sNow, linesNow, stanceNow, turnLeftNow } from "./stance.ts";
import { useEvents, usesNow, vitalsNow } from "./used.ts";

// ---- what the play screen is told ----------------------------------------------------

function peopleOf(world: WorldDb, storyId: number, events: readonly BookEvent[]): UsePerson[] {
  const out: UsePerson[] = [];
  for (const personId of sceneIds(world, storyId)) {
    const person = world.getPerson(personId);
    if (!person) continue;
    const max = vitalsOf(sheetOf(world, personId)).hpMax;
    const standing = standingOf(events, personId, max);
    const conditions = [...new Set(countedConditions(world, storyId, personId).flatMap((c) => bookCondition(c.name)?.key ?? []))];
    out.push({ personId, name: person.name, hp: standing.hp, max, down: standing.state !== "up", dead: standing.state === "dead", conditions });
  }
  return out;
}

/** The damage of the last thing that hurt someone, when nothing has happened to their Hit Points since. */
function lastHitOf(events: readonly BookEvent[], personId: number): number {
  const last = [...events].reverse().find((e) => e.personId === personId);
  return last?.type === "damage" ? last.taken : 0;
}

function nowOf(world: WorldDb, storyId: number, person: { id: number; name: string }, sheet: Sheet, uses: { state: UseState; resources: Resource[] }, events: readonly BookEvent[], lines: readonly DiceRoll[]): UseNow {
  const casting = sheet.casting;
  const turn = turnLeftNow(world, storyId, person.id);
  const failed = failedCheck(lines, person.id);
  return {
    ...(failed ? { failed } : {}),
    ...(uses.state.fell ? { fell: true } : {}),
    who: person.name,
    personId: person.id,
    left: leftOf(uses.resources, uses.state),
    on: uses.state.on,
    slots: casting ? slotsLeft(casting, castingOf(spellEvents(world, storyId), person.id)) : [],
    people: peopleOf(world, storyId, events),
    lastHit: lastHitOf(events, person.id),
    ...(turn ? { fight: { moved: turn.left.feet > 0, covered: stanceNow(world, storyId).places.get(person.id)?.cover === "three-quarters", done: turnDone(lines, person.id) ?? { hits: [], used: [] } } } : {}),
  };
}

/** The class features of everyone in the scene who has any to use or to count, the player's own character first. */
export function usesView(world: WorldDb, storyId: number): UsesView[] {
  const story = world.getStory(storyId);
  if (!story) return [];
  const events = bookEvents(world, storyId);
  const used = useEvents(world, storyId);
  const lines = linesNow(world, storyId);
  let fight: FightState | null = null;
  for (const l of lines) if (l.fight) fight = applyFight(fight, l.fight);
  const out: UsesView[] = [];
  for (const personId of sceneIds(world, storyId)) {
    const person = world.getPerson(personId);
    const uses = usesNow(world, storyId, personId, used);
    if (!person || !uses) continue;
    const sheet = sheetOf(world, personId);
    const now = nowOf(world, storyId, person, sheet, uses, events, lines);
    const turn = turnLeftNow(world, storyId, personId);
    // On the turn a Rage lasts to the end of: whether anything has kept it up yet.
    const rage = uses.state.on.includes("rage") ? rageNow(world, storyId, fight, personId, uses.cls.level, lines) : null;
    const rageNote = rage && rageAtTurnEnd(rage, uses.cls.level, rage.bonus) !== "stays" ? (rage.bonus ? "nothing has kept it up this turn yet, so their Bonus Action goes on it as the turn ends" : "it ends with this turn unless they attack an enemy or make one roll a saving throw") : "";
    // In a fight, what the turn has no room for says so before it is pressed.
    const actions = actionsOf(uses.cls, now).map((a) => (a.why !== "" || !turn ? a : { ...a, why: missing(turn.left, turn.mine, costsOf(uses.cls, a.id, a.says, turn.left)) }));
    if (actions.length === 0 && uses.resources.length === 0) continue;
    out.push({
      personId,
      name: person.name,
      own: personId === story.player_id,
      title: `Level ${uses.cls.level} ${classWord(uses.cls.cls)}`,
      // Something only kept count of (how often Relentless Rage was used) is not a thing to run out of, and is not listed.
      counted: uses.resources.filter((r) => !r.tally).map((r) => ({ id: r.id, name: r.name, left: now.left[r.id] ?? 0, max: r.max, unit: r.unit, back: BACK_WORDS[r.back] })),
      on: uses.state.on.map((id) => ({ id, name: stateName(id), ...(id === "rage" && rageNote ? { note: rageNote } : {}) })),
      actions,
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

/** What a use takes of a turn. A Monk's Fleet Step makes Step of the Wind free right after another Bonus Action. */
function costsOf(cls: ClassState, action: string, says: string, left: TurnLeft, what = ""): Cost[] {
  if (fleetSteps(cls) && left.justBonus && (action === "step-of-the-wind" || (action === "monk-step" && what !== "Disengage"))) return [];
  return useCost(says);
}

// ---- using one ---------------------------------------------------------------------------

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);
const ids = (v: unknown, most: number): number[] => [...new Set((Array.isArray(v) ? v : []).map(whole).filter((x) => !Number.isNaN(x)))].slice(0, most);

/**
 * Use one feature of someone's class. It goes into the story as a dice line,
 * belongs to the next reply, and comes off with Undo like any other roll.
 */
export function useFeature(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean; /** It answers a hit the app holds (answer.ts). */ answering?: true }): DiceRoll {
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
  const sheet = sheetOf(world, person.id);
  const uses = usesNow(world, storyId, person.id);
  if (!uses) throw new UserError(`${person.name}'s sheet does not say which class they are. Give them a class on their own page first.`, 409);

  const events = bookEvents(world, storyId);
  const maxOf = (id: number): number => vitalsOf(sheetOf(world, id)).hpMax;
  // How everyone stands as the line goes on: one use can touch the same person twice.
  const standing = new Map<number, Standing>();
  const stands = (id: number): Standing => standing.get(id) ?? standingOf(events, id, maxOf(id));
  const names = (id: number): string[] => countedConditions(world, storyId, id).map((c) => c.name);

  const own = stands(person.id);
  if (own.state === "dead") throw new UserError(`${person.name} is dead.`, 409);
  // One thing is used at 0 Hit Points and takes no action: a Barbarian's Relentless Rage ("If you drop to 0 Hit
  // Points while your Rage is active and don't die outright, you can make a DC 10 Constitution saving throw").
  const atZero = usableDown(typeof r.action === "string" ? r.action : "");
  if (own.state !== "up" && !atZero) throw new UserError(`${person.name} is down, and can do nothing until they are on their feet again.`, 409);
  // rules-glossary/rules-definitions/incapacitated: no action, Bonus Action or Reaction.
  const stuck = atZero ? undefined : names(person.id).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);

  const now: UseNow = { ...nowOf(world, storyId, person, sheet, uses, events, linesNow(world, storyId)), ...(opts.answering ? { answering: true as const } : {}) };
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
    slots: (Array.isArray(r.slots) ? r.slots : []).map(whole).filter((x) => !Number.isNaN(x)).slice(0, 12),
    ...(typeof r.text === "string" ? { text: r.text.replace(/\s+/g, " ").trim().slice(0, 60) } : {}),
  };
  // The app rolls, never the AI and never the browser.
  const out = useAction(uses.cls, now, typeof r.action === "string" ? r.action : "", input, (sides) => bookDice.die(sides));
  if ("problem" in out) throw new UserError(out.problem, 409);
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    const costs = costsOf(uses.cls, out.action, out.says, left, out.what);
    const problem = out.action === "action-surge" && !mine ? "It is not their turn yet." : missing(left, mine, costs);
    return problem ? { problem } : { costs, ...(costs.includes("attack") ? { attacks: attacksATurn(uses.cls.cls, uses.cls.level) } : {}), ...useGives(out.action, uses.cls.level, out.what ?? "") };
  });

  const said: string[] = [out.line];
  const notes = [...out.notes];
  const results: NonNullable<UseRoll["results"]> = [];
  const saves: UseSave[] = [];
  // What it leaves on anyone, kept by the line while a fight is on (src/shared/rulebook-lasting.ts). Outside a fight
  // there are no turns to end it with, and the line itself has said what happened.
  const fighting = turnDone(linesNow(world, storyId), person.id) !== null;
  const source = out.what ? `${out.name.split(":")[0]} (${out.what})` : out.name;
  const gives: Given[] = [];
  let unkept = false;
  const leave = (target: { id: number; name: string }, leaves: readonly Leaves[], save?: { ability: string; dc: number }): void => {
    if (leaves.length === 0) return;
    if (!fighting) unkept = true;
    else gives.push(...givenFrom(leaves, { personId: target.id, who: target.name, speed: vitalsNow(world, storyId, target.id).speed }, person.id, source, save));
  };
  const spellsNow = spellEvents(world, storyId);
  // Relentless Endurance answers once: a second blow inside this one line finds it spent.
  const endured = new Set<number>();
  const touch = (target: { id: number; name: string }, made: BookEvent, words?: (after: Standing, max: number) => string): void => {
    const max = maxOf(target.id);
    const before = stands(target.id);
    let event = made;
    if (event.type === "damage" && event.endure) {
      if (endured.has(target.id)) {
        const { endure: _spent, ...plain } = event;
        event = plain;
      } else if (endures(before, event)) endured.add(target.id);
    }
    const after = applyEvent(before, event);
    standing.set(target.id, after);
    const stood = { before, after, max };
    // Hurt while holding a spell: what becomes of it, in the same line.
    const held: Held | undefined = event.type === "damage" ? holdCheck(world, storyId, target, event.taken, after, spellsNow) : undefined;
    results.push({ book: event, stood, ...(held ? { held } : {}) });
    said.push(words ? words(after, max) : eventLine(event, stood));
    if (held) said.push(heldLine(held));
  };

  for (const ask of out.saves) {
    const target = world.getPerson(ask.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    const before = stands(target.id);
    if (before.state === "dead") throw new UserError(`${target.name} is dead. Leave them out of it.`, 409);
    const plan = planCheck(sheetOf(world, target.id), conditionsFor(names(target.id), before), {
      kind: ask.skill ? "check" : "save",
      raging: usesNow(world, storyId, target.id)?.state.on.includes("rage") ?? false,
      ...(ask.against ? { against: ask.against } : {}),
      ability: ask.ability,
      skill: ask.skill ?? "",
      advantage: false,
      disadvantage: false,
      needsSight: false,
      needsHearing: false,
      fearOutOfSight: false,
    });
    // What the feature itself adds to the roll: a Fighter's level on the saving throw Indomitable makes again.
    if (ask.plus && !plan.fails) {
      plan.extra += ask.plus.amount;
      plan.because.push(ask.plus.why);
    }
    if (!plan.fails) {
      const d4 = d4sNow(world, storyId, target.id, (sides) => bookDice.die(sides));
      plan.extra += d4.plus;
      plan.because.push(...d4.because);
    }
    const thrown = throwCheck(plan, ask.dc, () => bookDice.d20());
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
    saves.push(save);
    said.push(useSaveLine(save, ABILITY_NAME[ask.ability]), `${target.name} ${save.success ? ask.pass : ask.fail}.`);
    const amount = ask.damage ? (save.success ? (ask.damage.onPass === "half" ? Math.floor(ask.damage.amount / 2) : 0) : ask.damage.amount) : 0;
    if (ask.damage && amount > 0) {
      const { taken, because } = damageAgainst(vitalsNow(world, storyId, target.id), amount, ask.damage.kind);
      touch(target, { type: "damage", personId: target.id, who: target.name, amount, kind: ask.damage.kind, taken, crit: false, knockOut: false, max: maxOf(target.id), fate: fateOf(world, storyId, target.id), because, ...endureOf(world, storyId, target.id) });
    }
    // Hit Points a success brings: Relentless Rage sets a Barbarian at 0 to twice their level.
    if (ask.heal && ask.heal > 0 && save.success) touch(target, { type: "heal", personId: target.id, who: target.name, amount: ask.heal, max: maxOf(target.id) });
    leave(target, (save.success ? ask.leaves?.pass : ask.leaves?.fail) ?? [], { ability: ask.ability, dc: ask.dc });
  }

  for (const g of out.gives ?? []) {
    const target = world.getPerson(g.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    leave(target, g.leaves);
  }
  if (unkept) notes.push("No fight is on, so no turns count how long it lasts: give the card by hand if it should.");

  // What it takes off someone: what a line of the fight left on them, and a card that says the same.
  const lifts: Lift[] = [];
  for (const l of out.lifts ?? []) {
    const target = world.getPerson(l.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    for (const what of l.what) lifts.push({ personId: target.id, what });
    const cards = countedConditions(world, storyId, target.id).filter((c) => c.id !== undefined && l.what.some((w) => w === bookCondition(c.name)?.key));
    for (const c of cards) if (endCondition(world.rules.open, c.id!, { reason: `${out.name}.`, quote: "", until: scene.storyTime ?? "", origin: "player" })) notes.push(`The ${c.name.trim()} card is taken off ${target.name}.`);
  }

  for (const effect of out.effects) {
    const target = world.getPerson(effect.target);
    if (!target || !inScene.includes(target.id)) throw new UserError("Everyone it is used on has to be in the scene.");
    const before = stands(target.id);
    if (before.state === "dead") throw new UserError(`${target.name} is dead. Nothing more happens to their Hit Points unless they are brought back to life.`, 409);
    if (effect.type === "temp") {
      // "you decide whether to keep the ones you have or to gain the new ones": the app keeps whichever is more.
      if (before.temp >= effect.amount) notes.push(`${target.name} keeps the ${before.temp} Temporary Hit Points they have: the ${effect.amount} this gives are no more.`);
      else touch(target, { type: "temp", personId: target.id, who: target.name, amount: effect.amount });
    } else if (effect.type === "heal") {
      touch(target, { type: "heal", personId: target.id, who: target.name, amount: effect.amount, max: maxOf(target.id) });
    } else if (effect.type === "harm") {
      // Damage with no roll to avoid it, taken through their defences like any other.
      const { taken, because } = damageAgainst(vitalsNow(world, storyId, target.id), effect.amount, effect.kind);
      touch(target, { type: "damage", personId: target.id, who: target.name, amount: effect.amount, kind: effect.kind, taken, crit: false, knockOut: false, max: maxOf(target.id), fate: fateOf(world, storyId, target.id), because, ...endureOf(world, storyId, target.id) });
    } else {
      // Part of a hit given back. It is told as a hit that did less, never as healing.
      touch(target, { type: "heal", personId: target.id, who: target.name, amount: effect.amount, max: maxOf(target.id) }, (after, max) => `${target.name} is now ${standingWords(after, max)}.`);
    }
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
    ...(out.answer ? { answer: out.answer } : {}),
    ...(saves.length > 0 ? { saves } : {}),
    ...(results.length > 0 ? { results } : {}),
    notes,
  };
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, ...(gives.length > 0 ? { gives } : {}), ...(lifts.length > 0 ? { lifts } : {}) };
  // What the line keeps, in words, for the player's screen.
  for (const g of gives) notes.push(givenWords(g));
  // classes/barbarian/barbarian-class-features/level-1-rage: "You can't maintain Concentration". Entering a Rage lets go
  // of the spell they held, in a line of its own before the Rage's, as letting go of one by choice is written.
  const holding = out.on === "rage" ? castingOf(spellsNow, person.id).holding : "";
  if (holding) {
    const held: Held = { personId: person.id, who: person.name, spell: holding, why: "stopped", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] };
    world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: heldLine(held), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, held } satisfies DiceRoll });
    notes.push(`No Concentration in a Rage: ${holding} ended as it began.`);
  }
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: `Class feature. ${said.join(" ")}`, data: roll });
  return roll;
}

// ---- what the narrator is told ---------------------------------------------------------

const FEATURES = `Class features
A dice line that begins "Class feature" says that someone used something their training or their gift gives them: a second wind, a rage, a healing touch, a surge of focus, a turn of raw magic. It is settled. It happened as the line says, and what it did to anyone follows in the same line.
- Write it into the story in the story's own words, as something that person does or draws on. Never write a number of uses, points or dice, and never a word of the game such as a feature's name in capitals, a saving throw or a spell slot.
- Where the line says how a saving throw came out and what follows from it, that is what happened to them. Someone the line does not name is as they were.
- A line that says something has begun (a rage, a beast's shape, a weapon that shines) means it lasts until another line says it has ended. You do not end it. One thing ends a rage or a beast's shape with no line of its own: the one in it is knocked out.
- You do not decide that someone uses such a thing, and you never write what it would do before a line says so. If the story reaches a moment where your own people would, have them act in ways that need no line.`;

/** The rule book's standing part of the prompt: everything before it, and in a world played the Full way what a class feature is. */
export function bookPartUses(world: WorldDb): string {
  const part = bookPartRest(world);
  return getSetting(world).mode === "full" ? `${part}\n\n${FEATURES}` : part;
}
