// Playing by the rule book, the Full way: a fight.
//
// A fight is nothing but lines in the story. It begins with one (everyone's
// Initiative, rolled by the app), each passing of the turn is one, and so is
// its end. Whose turn it is now is read back from those lines, so Undo and a
// reply written again need nothing more. A new scene ends whatever fight was
// on.

import { attacksOf, conditionsFor, type AttackRoll, type DamagePart } from "../../shared/rulebook-attack.ts";
import {
  FIGHTERS_MOST,
  SIDES,
  fightBlock,
  fightLine,
  fightOf,
  nextUp,
  orderFighters,
  pickTarget,
  planInitiative,
  throwInitiative,
  sidesTaken,
  type FightEvent,
  type FightState,
  type Fighter,
  type FighterInput,
  type NoTurn,
  type Side,
} from "../../shared/rulebook-fight.ts";
import { applyEvent, canAct, deathSaveTotal, eventLine, vitalsOf, type Stood } from "../../shared/rulebook-full.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { attackWith } from "./attack.ts";
import { bookEvents, bookPartFull, playViewFull, requireFull, rollDeathSave, sceneIds, standingIn } from "./full.ts";
import { attacksATurn } from "../../shared/rulebook-classes.ts";
import { castingOf, effectDice, pickSlot } from "../../shared/rulebook-spells.ts";
// cast.ts reads this file as well. Neither calls the other while it is being loaded.
import { castSpell, castingView } from "./cast.ts";
import { spellEvents } from "./hold.ts";
import { spellNamed } from "./library.ts";
import { bookDice, countedConditions, getSetting, sheetOf } from "./light.ts";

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
function sidesBefore(world: WorldDb): Record<number, Side> {
  const events: FightEvent[] = [];
  for (const m of world.db.all<{ data: string | null }>("SELECT data FROM messages WHERE kind = 'dice' AND undone_at IS NULL AND instr(data, '\"fight\"') > 0 ORDER BY id")) {
    const fight = parseJson<DiceRoll>(m.data)?.fight;
    if (fight) events.push(fight);
  }
  return sidesTaken(events);
}

/** The fight that is on in a story, or null. */
export function fightNow(world: WorldDb, storyId: number): FightState | null {
  if (getSetting(world).mode !== "full") return null;
  return fightOf(fightEvents(world, storyId));
}

/** Why someone takes no turn, as things stand: gone from the scene, dead, or down and not dying. */
function noTurnIn(world: WorldDb, storyId: number): (personId: number) => NoTurn | "" {
  const here = sceneIds(world, storyId);
  const events = bookEvents(world, storyId);
  return (personId) => {
    if (!here.includes(personId)) return "gone";
    const { standing } = standingIn(world, storyId, personId, events);
    if (standing.state === "dead") return "dead";
    // Knocked out or no longer dying: unconscious, with no Death Saving Throw to make.
    if (standing.state === "out" || standing.state === "stable") return "down";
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
function rollInitiative(world: WorldDb, storyId: number, input: FighterInput & { name: string }): Fighter {
  const story = world.getStory(storyId);
  const { standing } = standingIn(world, storyId, input.personId);
  const names = countedConditions(world, storyId, input.personId).map((c) => c.name);
  const sheet = sheetOf(world, input.personId);
  const plan = planInitiative(vitalsOf(sheet).initiative, conditionsFor(names, standing), { surprised: input.surprised, features: sheet.features });
  const thrown = throwInitiative(plan, () => bookDice.d20());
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
    because: [...plan.because, ...thrown.notes],
  };
}

/**
 * Put one thing a fight did into the story. When it hands the turn to someone
 * who is dying, their Death Saving Throw is rolled with it, as the book has
 * it at the start of their turn, and the one line carries both.
 */
function write(world: WorldDb, storyId: number, sceneId: number, fight: FightEvent, turnTo: number | null): DiceRoll {
  let book: ReturnType<typeof rollDeathSave> | undefined;
  let stood: Stood | undefined;
  if (turnTo !== null) {
    const { standing, max } = standingIn(world, storyId, turnTo);
    if (standing.state === "dying") {
      book = rollDeathSave(world, storyId, { id: turnTo, name: world.getPerson(turnTo)?.name ?? "" });
      stood = { before: standing, after: applyEvent(standing, book), max };
    }
  }
  const text = `${fightLine(fight)}${book && stood ? ` ${eventLine(book, stood)}` : ""}`;
  const roll: DiceRoll = {
    label: "",
    sides: book ? 20 : 0,
    rolled: book?.rolled ?? 0,
    bonus: book?.off ? -book.off : 0,
    total: book ? deathSaveTotal(book) : 0,
    fight,
    ...(book && stood ? { book, stood } : {}),
  };
  world.addMessage({ storyId, sceneId, turnId: null, role: "event", kind: "dice", text, data: roll });
  return roll;
}

/** The turn passes to the next in the order who can take one. */
function passTurn(world: WorldDb, storyId: number, sceneId: number, state: FightState, note: string): void {
  const from = state.fighters.findIndex((f) => f.personId === state.turn);
  const next = nextUp(state.fighters, from, state.round, noTurnIn(world, storyId));
  if (!next) throw new UserError("Nobody left in the fight can take a turn. End the fight.", 409);
  write(world, storyId, sceneId, { type: "turn", ...next, note }, next.turn);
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
  const casting = sheetOf(world, personId).casting;
  const view = castingView(world, storyId).find((c) => c.personId === personId);
  if (!casting || !view) return [];
  const state = castingOf(spellEvents(world, storyId), personId);
  const out: Castable[] = [];
  for (const s of view.spells) {
    const effect = s.effect;
    // Only what is rolled at the casting, and only what takes an action: no Reaction, and nothing that takes a minute.
    if (!effect || effect.when !== "cast" || spellNamed(s.name)?.castingTime !== "Action") continue;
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
    const dice = effectDice(effect, { above: s.level > 0 ? level - s.level : 0, casterLevel: view.level, modifier: view.modifier });
    const hit = effect.save ? RESISTED + (effect.half ? (1 - RESISTED) / 2 : 0) : effect.attack ? LANDS : 1;
    const worth = kind === "heal" ? average(dice.heal ? [dice.heal] : []) : average(dice.damage) * hit;
    out.push({ spell: s.name, worth, costs: s.how === "slot" || s.how === "day", free, level });
  }
  return out;
}

/** The best of what they have by strength, or nothing. The first on the sheet wins a tie. */
const strongest = (list: readonly Castable[]): Castable | undefined => list.reduce<Castable | undefined>((best, c) => (best && best.worth >= c.worth ? best : c), undefined);

/**
 * The app plays the turn of whoever has it, and then it passes. The player's
 * own character is never played.
 *
 * - Someone on their side is dying and they have a healing spell to cast:
 *   they cast the cheapest at the first of them.
 * - Otherwise they go for whoever on the other side struck at them last, or
 *   else the first of that side still standing: with the first attack on
 *   their sheet, as many times as their class attacks in a turn, or with a
 *   spell when one of theirs would do more. What costs nothing comes first;
 *   a spell slot is spent only when that would not be expected to bring the
 *   target down.
 */
function playTurn(world: WorldDb, storyId: number, sceneId: number, state: FightState, opts: { writing: boolean }): void {
  const me = state.fighters.find((f) => f.personId === state.turn);
  if (!me) throw new UserError("Nobody has the turn. Pass it on, or end the fight.", 409);
  if (me.own) throw new UserError("The app does not play your own character. Make their move yourself, then pass the turn.", 409);
  const here = sceneIds(world, storyId);
  const stands = (id: number) => standingIn(world, storyId, id, bookEvents(world, storyId)).standing;
  const up = (id: number): boolean => here.includes(id) && canAct(stands(id));
  passTurn(world, storyId, sceneId, state, up(me.personId) ? act() : `${me.name} cannot act this turn.`);

  /** What they do with it. Answers with words only when nothing came of it. */
  function act(): string {
    const id = me!.personId;
    const falling = state.fighters.find((f) => f.side === me!.side && f.personId !== id && here.includes(f.personId) && stands(f.personId).state === "dying");
    const heals = falling ? castable(world, storyId, id, "heal").sort((a, b) => a.level - b.level) : [];
    if (falling && heals[0] && cast(heals[0], falling.personId)) return "";

    const struckBy = lastStruckBy(world, storyId, id);
    const target = pickTarget(state, id, up, struckBy);
    if (!target) return `${me!.name} has nobody left standing to attack.`;
    const sheet = sheetOf(world, id);
    const attack = attacksOf(sheet)[0]!;
    const times = attacksATurn(sheet.character?.cls, sheet.character?.level ?? 0);
    const blows = average(attack.damage) * LANDS * times;
    const spells = castable(world, storyId, id, "harm");
    const plain = strongest(spells.filter((s) => !s.costs || s.free));
    const dear = strongest(spells.filter((s) => s.costs && !s.free));
    const best = Math.max(blows, plain?.worth ?? 0);
    if (dear && dear.worth > best && stands(target.personId).hp > best && cast(dear, target.personId)) return "";
    if (plain && plain.worth > blows && cast(plain, target.personId)) return "";

    for (let n = 0; n < times; n++) {
      // Whoever is down is left alone: the next blow goes to the next of them.
      const at = n === 0 ? target : pickTarget(state, id, up, struckBy);
      if (!at) break;
      try {
        attackWith(world, storyId, { personId: id, targetId: at.personId, attack: attack.name, how: attack.reach === "ranged" ? "ranged" : "melee" }, opts);
      } catch (err) {
        // What stops an attack by the book (a condition that leaves them unable to act) is said, and the turn passes.
        if (!(err instanceof UserError)) throw err;
        return n === 0 ? `${me!.name} cannot attack this turn.` : "";
      }
    }
    return "";
  }

  /** Casts one of theirs. False when the book says they cannot after all. */
  function cast(s: Castable, targetId: number): boolean {
    try {
      castSpell(world, storyId, { personId: me!.personId, spell: s.spell, targets: [targetId], ...(s.free ? { free: true } : {}) }, opts);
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
export function fightDo(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): void {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to fight in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const state = fightNow(world, storyId);

  if (r.do === "start") {
    if (state) throw new UserError("A fight is already on. End it before another begins.", 409);
    const list = Array.isArray(r.fighters) ? r.fighters.map((f) => readFighter(world, storyId, f)) : [];
    if (new Set(list.map((f) => f.personId)).size !== list.length) throw new UserError("Someone is named for the fight twice.");
    if (list.length < 2) throw new UserError("A fight needs at least two people in it.");
    if (list.length > FIGHTERS_MOST) throw new UserError(`A fight holds ${FIGHTERS_MOST} people at most.`);
    const fighters = orderFighters(list.map((f) => rollInitiative(world, storyId, f)));
    const first = nextUp(fighters, -1, 1, noTurnIn(world, storyId));
    if (!first) throw new UserError("Nobody named for the fight can take a turn.", 409);
    write(world, storyId, scene.id, { type: "start", fighters, turn: first.turn, skipped: first.skipped }, first.turn);
    return;
  }

  if (!state) throw new UserError("No fight is on in this story.", 409);
  switch (r.do) {
    case "next":
      passTurn(world, storyId, scene.id, state, "");
      return;
    case "play":
      playTurn(world, storyId, scene.id, state, opts);
      return;
    case "join": {
      const input = readFighter(world, storyId, r.fighter);
      if (state.fighters.some((f) => f.personId === input.personId)) throw new UserError(`${input.name} is in the fight already.`, 409);
      if (state.fighters.length >= FIGHTERS_MOST) throw new UserError(`A fight holds ${FIGHTERS_MOST} people at most.`);
      write(world, storyId, scene.id, { type: "join", fighter: rollInitiative(world, storyId, input) }, null);
      return;
    }
    case "leave": {
      const at = state.fighters.findIndex((f) => f.personId === whole(r.personId));
      const leaver = state.fighters[at];
      if (!leaver) throw new UserError("They are not in the fight.", 409);
      const gone = { personId: leaver.personId, who: leaver.name };
      if (state.fighters.length <= 2) {
        write(world, storyId, scene.id, { type: "leave", ...gone, turn: state.turn, round: state.round, fresh: false, next: "", skipped: [], over: true }, null);
        return;
      }
      if (state.turn !== leaver.personId) {
        write(world, storyId, scene.id, { type: "leave", ...gone, turn: state.turn, round: state.round, fresh: false, next: "", skipped: [], over: false }, null);
        return;
      }
      // It was their turn: it passes on as it would have at its end.
      const noTurn = noTurnIn(world, storyId);
      const next = nextUp(state.fighters, at, state.round, (id) => (id === leaver.personId ? "gone" : noTurn(id)));
      if (!next) {
        write(world, storyId, scene.id, { type: "leave", ...gone, turn: state.turn, round: state.round, fresh: false, next: "", skipped: [], over: true }, null);
        return;
      }
      const skipped = next.skipped.filter((s) => s.personId !== leaver.personId);
      write(world, storyId, scene.id, { type: "leave", ...gone, turn: next.turn, round: next.round, fresh: next.fresh, next: next.who, skipped, over: false }, next.turn);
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
    case "end":
      write(world, storyId, scene.id, { type: "end" }, null);
      return;
    default:
      throw new UserError("Say what happens in the fight: it begins, the turn passes, someone joins or leaves, or it ends.");
  }
}

// ---- what the narrator is told -------------------------------------------------------

/** The standing passage on fights. */
const FIGHT = `A fight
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
  return { ...view, fight: fightNow(world, storyId), sides: sidesBefore(world) };
}
