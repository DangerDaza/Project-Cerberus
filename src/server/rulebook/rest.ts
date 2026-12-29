// Playing by the rule book, the Full way: a rest in a story.
//
// A rest is one dice line. It says who rested and for how long, and carries
// what the rest did for each of them: the Hit Point Dice a Short Rest spent,
// the Hit Points either gave back. Nothing else is stored: the Hit Point Dice
// someone has left, like their spell slots, are read back from the rests in
// the story's lines, so Undo takes a rest back whole.

import { applyEvent, eventLine, standingOf, vitalsOf, type BookEvent } from "../../shared/rulebook-full.ts";
import { TOOLS, abilityModifier, bookCondition, type RulebookPlay } from "../../shared/rulebook-play.ts";
import { REST_NAME, easedBy, easedSays, exhaustionName, restHead, spendHitDice, type RestKind, type RestResult, type RestRoll, type RestView } from "../../shared/rulebook-rest.ts";
import { castingOf } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookPartSpells, playViewSpells } from "./cast.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, hitDiceSpentIn, requireFull, sceneIds } from "./full.ts";
import { spellEvents } from "./hold.ts";
import { bookDice, countedConditions, getSetting, sheetOf } from "./light.ts";
import { restBrings, useEvents, usesNow } from "./used.ts";
import { packFor } from "./goods.ts";
import { packHas } from "../../shared/rulebook-goods.ts";
import { INSPIRATION, classStateOf, resourcesOf, type UseEvent } from "../../shared/rulebook-classes.ts";
import { ownHeartens } from "../../shared/rulebook-subplay.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import { beginRoll, dieOf, writeRoll } from "./dice.ts";
import { feyHere, feyLeaves } from "./familiar.ts";
import { familiarFades } from "../../shared/rulebook-familiar.ts";

/** Every rest taken in a story as it stands, oldest first. */
export function restEvents(world: WorldDb, storyId: number): RestRoll[] {
  const rests: RestRoll[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (d?.rest) rests.push(d.rest);
  }
  return rests;
}

/** Why someone cannot rest now, or nothing when they can: both rests start "with at least 1 Hit Point". */
function cannotRest(name: string, standing: { hp: number; state: string }): string {
  if (standing.state === "dead") return `${name} is dead, and does not rest.`;
  if (standing.hp < 1) return `${name} has 0 Hit Points. A rest starts with at least 1: heal them first.`;
  return "";
}

// ---- Exhaustion (docs/rulebook.md R125) ----------------------------------------------

/**
 * The card of Exhaustion a rest takes a level off, and the level it carries: the highest, should they have more than
 * one. Only a card: nothing else leaves Exhaustion on somebody.
 */
export function tiredCard(world: WorldDb, storyId: number, personId: number): { id: number; level: number } | undefined {
  let found: { id: number; level: number } | undefined;
  for (const c of countedConditions(world, storyId, personId)) {
    const read = bookCondition(c.name);
    if (c.id !== undefined && read?.key === "exhaustion" && read.level > (found?.level ?? 0)) found = { id: c.id, level: read.level };
  }
  return found;
}

/** classes/ranger/ranger-class-features/level-10-tireless: "Whenever you finish a Short Rest, your Exhaustion level, if any, decreases by 1." */
function tireless(world: WorldDb, personId: number): boolean {
  const cls = classStateOf(sheetOf(world, personId));
  return !!cls && resourcesOf(cls).some((r) => r.id === "tireless");
}

// ---- what the play screen is told ----------------------------------------------------

/** Everyone in the scene and what a rest could do for them, the player's own character first. */
export function restView(world: WorldDb, storyId: number): RestView[] {
  const story = world.getStory(storyId);
  if (!story) return [];
  const events = bookEvents(world, storyId);
  const out: RestView[] = [];
  for (const personId of sceneIds(world, storyId)) {
    const person = world.getPerson(personId);
    if (!person) continue;
    const sheet = sheetOf(world, personId);
    const vitals = vitalsOf(sheet);
    const standing = standingOf(events, personId, vitals.hpMax);
    const hd = vitals.hitDice;
    const tired = tiredCard(world, storyId, personId);
    out.push({
      personId,
      name: person.name,
      own: personId === story.player_id,
      why: cannotRest(person.name, standing),
      hp: standing.hp,
      max: vitals.hpMax,
      hitDice: hd ? { die: hd.die, of: hd.count, left: Math.max(0, hd.count - hitDiceSpentIn(world, storyId, personId)), con: abilityModifier(sheet.scores.con) } : null,
      ...(tired ? { exhaustion: tired.level } : {}),
      ...(tired && tireless(world, personId) ? { tireless: true as const } : {}),
    });
  }
  return out;
}

/** What the play screen needs: everything before it, and what a rest could do for each person. */
export function playViewRest(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewSpells(world, storyId);
  if (!view || view.mode !== "full") return view;
  return { ...view, rest: restView(world, storyId) };
}

/**
 * Whoever of those who rested gives others Heroic Inspiration as the rest ends does so now: to those who rested with
 * them and have none, in the order they were named, up to the number the feature allows. It takes a tool they are
 * proficient with and, where it is written down what they carry, have with them.
 */
function hearten(world: WorldDb, storyId: number, kind: RestKind, results: RestResult[], used: UseEvent[]): void {
  // How things stand once the rest is over: a Human's own is back with a Long Rest.
  const after: UseEvent[] = [...used, ...results.map((x): UseEvent => ({ type: "rest", personId: x.personId, kind }))];
  const has = (personId: number): boolean => {
    const now = usesNow(world, storyId, personId, after);
    const of = now?.resources.find((r) => r.id === INSPIRATION);
    return !!of && (now!.state.spent[INSPIRATION] ?? 0) < of.max;
  };
  for (const giver of results) {
    const sheet = sheetOf(world, giver.personId);
    const gift = ownHeartens(classStateOf(sheet));
    if (!gift) continue;
    const pack = packFor(world, giver.personId);
    const tool = TOOLS.some((t) => t.group === gift.group && sheet.tools.includes(t.id) && (!pack.kept || packHas(pack.things, t.name)));
    if (!tool) continue;
    // Only somebody with a class has a sheet that counts it.
    const to = results.filter((x) => x !== giver && !x.heart && classStateOf(sheetOf(world, x.personId)) && !has(x.personId)).slice(0, gift.count);
    for (const x of to) x.heart = { by: giver.personId, who: giver.name, feature: gift.feature };
  }
}

/** What a feature of someone's made since their last Long Rest and they still have. */
function madeSince(world: WorldDb, storyId: number, personId: number): string[] {
  let made: string[] = [];
  for (const m of world.listMessages(storyId)) {
    const d = m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null;
    if (d?.rest?.kind === "long" && d.rest.people.includes(personId)) made = [];
    if (d?.use?.made && d.use.personId === personId) made.push(d.use.made);
  }
  if (made.length === 0) return made;
  const things = packFor(world, personId).things;
  return made.filter((name) => packHas(things, name));
}

// ---- one rest ------------------------------------------------------------------------

const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Take one rest. It goes into the story as a dice line, belongs to the next
 * reply, and comes off with Undo like any other roll.
 */
export function takeRest(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to rest in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kind: RestKind | undefined = r.kind === "short" || r.kind === "long" ? r.kind : undefined;
  if (!kind) throw new UserError("Say which rest it is: a Short Rest or a Long Rest.");
  // Both rests are "stopped by ... Rolling Initiative".
  if (fightNow(world, storyId)) throw new UserError("A fight is on, and rolling Initiative breaks a rest. End the fight first.", 409);

  const asked = new Map<number, number>();
  // Whose Exhaustion comes of hunger or thirst, by the player's word: the rest takes no level of it off.
  const keeps = new Set<number>();
  for (const one of Array.isArray(r.people) ? r.people : []) {
    const p = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const id = count(p.personId);
    if (Number.isNaN(id) || asked.has(id)) continue;
    if (p.keeps === true) keeps.add(id);
    const dice = p.dice === undefined || p.dice === null ? 0 : count(p.dice);
    if (!(dice >= 0)) throw new UserError("The Hit Point Dice someone may spend should be a whole number, 0 or more.");
    asked.set(id, dice);
  }
  if (asked.size === 0) throw new UserError("Say who rests.");

  beginRoll("rest", raw);
  const inScene = sceneIds(world, storyId);
  const events = bookEvents(world, storyId);
  const spells = spellEvents(world, storyId);
  const used = useEvents(world, storyId);
  const results: RestResult[] = [];
  // The cards the rest ends or gives a lower level, named on the line so that Undo brings them back (cards.ts).
  const cards: number[] = [];
  const named: { id: number; name: string }[] = [];
  /** One level of Exhaustion off them, as the rest ends. */
  const ease = (personId: number): RestResult["eased"] => {
    const tired = tiredCard(world, storyId, personId);
    if (!tired) return undefined;
    const eased = easedBy(tired.level, keeps.has(personId));
    if (eased.stays) return eased;
    if (eased.to === 0) cards.push(tired.id);
    else named.push({ id: tired.id, name: exhaustionName(eased.to) });
    return eased;
  };
  for (const [personId, ask] of asked) {
    const person = world.getPerson(personId);
    if (!person) throw new UserError("That person isn't in this world.", 404);
    if (!inScene.includes(personId)) throw new UserError(`${person.name} is not in the scene.`);
    const sheet = sheetOf(world, personId);
    const vitals = vitalsOf(sheet);
    const max = vitals.hpMax;
    const before = standingOf(events, personId, max);
    const why = cannotRest(person.name, before);
    if (why) throw new UserError(why, 409);
    const hd = vitals.hitDice;
    const left = hd ? Math.max(0, hd.count - hitDiceSpentIn(world, storyId, personId)) : 0;
    const con = abilityModifier(sheet.scores.con);
    const casting = castingOf(spells, personId);
    // What the rest brings back of their class's features, said on the player's screen. Reading it back from the story does the rest.
    const back = restBrings(world, storyId, personId, kind, used);
    const base = { personId, name: person.name, die: hd?.die ?? 0, con, diceOf: hd?.count ?? 0, ...(back.length > 0 ? { back } : {}) };
    let event: BookEvent | undefined;

    if (kind === "short") {
      if (ask > 0 && !hd) throw new UserError(`${person.name} has no Hit Point Dice on their sheet. A class brings them: their sheet opens from their own page under People.`);
      if (ask > left) throw new UserError(`${person.name} has ${left === 0 ? "no Hit Point Dice" : left === 1 ? "1 Hit Point Die" : `${left} Hit Point Dice`} left, not ${ask}. They come back with a Long Rest.`, 409);
      // The app rolls, never the AI and never the browser.
      const spent = hd ? spendHitDice({ hp: before.hp, max, die: hd.die, con, ask, roll: (sides) => dieOf(personId, sides) }) : { dice: [], healed: 0 };
      if (spent.dice.length > 0) event = { type: "heal", personId, who: person.name, amount: spent.healed, max };
      // Knocked out, and no die spent: the end of the Short Rest is what brings them round.
      else if (before.state === "out") event = { type: "aid", personId, who: person.name, rested: true };
      const after = event ? applyEvent(before, event) : before;
      const eased = tireless(world, personId) ? ease(personId) : undefined;
      results.push({
        ...base,
        dice: spent.dice,
        diceLeft: left - spent.dice.length,
        ...(event ? { book: event, stood: { before, after, max } } : {}),
        // Pact Magic: "You regain all expended Pact Magic spell slots when you finish a Short or Long Rest."
        ...(sheet.casting?.pact && casting.pactSpent > 0 ? { slots: true } : {}),
        ...(eased ? { eased } : {}),
      });
      continue;
    }

    if (before.hp < max || before.temp > 0 || before.state !== "up") event = { type: "rest", personId, who: person.name, max };
    const after = event ? applyEvent(before, event) : before;
    // rules-glossary/rules-definitions/long-rest: "Exhaustion Reduced. If you have the Exhaustion condition, its level decreases by 1."
    const eased = ease(personId);
    results.push({
      ...base,
      dice: [],
      diceLeft: hd?.count ?? 0,
      ...(event ? { book: event, stood: { before, after, max } } : {}),
      ...(casting.holding ? { dropped: casting.holding } : {}),
      ...(sheet.casting ? { slots: true } : {}),
      ...(eased ? { eased } : {}),
    });
  }

  hearten(world, storyId, kind, results, used);
  if (kind === "long") for (const x of results) {
    const gone = madeSince(world, storyId, x.personId);
    if (gone.length > 0) x.gone = gone;
  }

  const rest: RestRoll = { kind, people: results.map((x) => x.personId), results };
  const said = [restHead(rest)];
  for (const x of results) {
    if (x.book && x.stood) said.push(eventLine(x.book, x.stood));
    if (x.dropped) said.push(`${x.name} is no longer concentrating on ${x.dropped}.`);
    if (x.gone) said.push(`What ${x.name} had made falls apart: ${x.gone.join(", ")}.`);
    if (x.eased) said.push(easedSays(x.name, x.eased));
  }
  for (const by of new Set(results.flatMap((x) => (x.heart ? [x.heart.by] : [])))) {
    const to = results.filter((x) => x.heart?.by === by);
    said.push(`${to[0]!.heart!.who} plays for ${listed(to.map((x) => x.name))} as it ends, and they take heart from it.`);
  }
  // A familiar called with Wild Companion is gone when its Druid has finished a Long Rest (familiar.ts).
  const fading = kind === "long" ? results.flatMap((x) => feyHere(world, storyId, x.personId) ?? []) : [];
  for (const f of fading) said.push(familiarFades(f.name));
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, rest, ...(cards.length > 0 ? { cards } : {}), ...(named.length > 0 ? { named } : {}) };
  writeRoll(world, { storyId, sceneId: scene.id, text: said.join(" "), data: roll });
  for (const f of fading) feyLeaves(world, storyId, f);
  return roll;
}

// ---- what the narrator is told ---------------------------------------------------------

const RESTING = `Resting
A dice line that begins "${REST_NAME.short}" or "${REST_NAME.long}" says who rested, and that the rest was finished: an hour of quiet, or at least eight hours with most of them asleep. It is settled, and that time has gone by.
- Write the rest in a few lines and come out at its far end. The hour is later by as much as the rest took, and the light, the place and the people's needs have moved with it.
- Nothing broke the rest. Never write an attack, an alarm or anything else that would have cut it short; what happens next happens after it.
- Whoever the line says is healed is better for it, and before your reply the block named <hurt> says how everyone stands now. Someone the line does not name is as they were.
- You do not decide that people have rested enough to be mended. If the story reaches a moment where they settle down to rest, write up to it and stop there; the line tells you when the rest is done.`;

/** The rule book's standing part of the prompt: everything before it, and in a world played the Full way what a rest is. */
export function bookPartRest(world: WorldDb): string {
  const part = bookPartSpells(world);
  return getSetting(world).mode === "full" ? `${part}\n\n${RESTING}` : part;
}
