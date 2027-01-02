// Playing by the rule book, the Full way: Hit Points in a story.
//
// Nothing here is kept apart from the story. Everything that happens to
// someone's Hit Points is a dice line in the story, and how they stand now is
// read back from those lines in order (src/shared/rulebook-full.ts), so Undo
// and a rewritten reply need nothing more than they already do.

import { rollLean } from "./lean.ts";
import {
  DAMAGE_HIGH,
  HP_ACTIONS,
  applyEvent,
  damageAgainst,
  damageTypeFrom,
  deathSaveTotal,
  eventLine,
  standingOf,
  standingWords,
  vitalsOf,
  type BookEvent, type HitDice,
  type DamageType,
  type Fate,
  type HpAction,
  type Standing,
  type StandingView,
  type Stood,
  DAMAGE_TYPES,
} from "../../shared/rulebook-full.ts";
import { bondOn, bondTold } from "../../shared/rulebook-bonds.ts";
import { formTold } from "../../shared/rulebook-forms.ts";
import { reshapedTold } from "../../shared/rulebook-polymorph.ts";
import { possessedTold } from "../../shared/rulebook-possess.ts";
import { turnedNow } from "../../shared/rulebook-curses.ts";
import { HARM_ABILITIES } from "../../shared/rulebook-harm.ts";
import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { auraPlus } from "../../shared/rulebook-aura.ts";
import { aurasNow } from "./aura.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { BOOK_EFFECTS, bookCondition, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { heldLine, type Held } from "../../shared/rulebook-spells.ts";
import { heldNow, holdCheck } from "./hold.ts";
import { easeNow } from "./heldon.ts";
import { becameOf, selfIn, turnsAt0 } from "./curses.ts";
import { walkingDead } from "./remains.ts";
import { bookDice, bookPart, calledLinks, companionLinks, countedConditions, familiarLinks, getSetting, playView, rollCheck, sheetOf } from "./light.ts";
import { familiarGone } from "../../shared/rulebook-familiar.ts";
import { hpRaised, isOn, purseNow, usesNow, vitalsNow } from "./used.ts";
import { d20For } from "./throw.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import { diceShape, ownCheck, ownPoint, type OwnDone } from "../../shared/rulebook-subplay.ts";
import { ENDURE } from "../../shared/rulebook-classes.ts";
import { diceLeft, hitDiceGone, type DiceLeft, type HitDiceLine } from "../../shared/rulebook-rest.ts";
import { PAGE, pageNames, type PageLine } from "../../shared/rulebook-page.ts";
import { beginRoll, dieOf, writeRoll } from "./dice.ts";
import { eatBerry } from "./berries.ts";
import { lastingSaves, unhealedBy, type Given, type Lift, type Settled } from "../../shared/rulebook-lasting.ts";
import { BOND_PLUS, bondOf } from "../../shared/rulebook-wards.ts";
import { lastingNow } from "./stance.ts";
import { bodily, wakes } from "./traits.ts";
import { isSwarm, mending } from "./mends.ts";
import { swarmKeeps } from "../../shared/rulebook-traits.ts";
import { inAura } from "./wards.ts";
import { isSunk } from "./water.ts";

export function requireFull(world: WorldDb): void {
  if (getSetting(world).mode !== "full") {
    throw new UserError("Hit Points are kept only in a world played by the rule book the Full way. That is chosen on the world's Rule book page.", 409);
  }
}

/** Everything the rule book has done in a story as it stands, oldest first. */
export function bookEvents(world: WorldDb, storyId: number, before = Infinity): BookEvent[] {
  const events: BookEvent[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice" || m.id >= before) continue;
    const d = parseJson<DiceRoll>(m.data);
    if (d?.book) events.push(d.book);
    // A spell does its work on each of its targets inside the one line that cast it.
    for (const r of d?.cast?.results ?? []) if (r.book) events.push(r.book);
    // A rest mends each of the people who took it inside its one line.
    for (const r of d?.rest?.results ?? []) if (r.book) events.push(r.book);
    // A class feature does its work on each person it touches inside its one line.
    for (const r of d?.use?.results ?? []) events.push(r.book);
  }
  return events;
}

/** How many of someone's Hit Point Dice are spent and not yet back, read from the story's lines: its rests, and what spent one outside a rest. */
export function hitDiceSpentIn(world: WorldDb, storyId: number, personId: number): number {
  return hitDiceGone(hitDiceLines(world, storyId), personId);
}
/** What is left of someone's Hit Point Dice, by size, and the size that goes next. */
export function hitDiceLeftIn(world: WorldDb, storyId: number, personId: number, has: HitDice): { left: number; die: number; kinds: DiceLeft[] } {
  return diceLeft(hitDiceLines(world, storyId), personId, has);
}
function hitDiceLines(world: WorldDb, storyId: number): HitDiceLine[] {
  const lines: HitDiceLine[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (d?.rest || d?.use?.hitDice || d?.use?.hitDieOf !== undefined) lines.push({ ...(d.rest ? { rest: d.rest } : {}), ...(d.use ? { use: d.use } : {}) });
  }
  return lines;
}

/**
 * What reaching 0 Hit Points means for someone. The player's own character is
 * never killed by a die unless the world says the dice may; anyone else dies
 * as a monster does unless their sheet says they make Death Saving Throws.
 */
export function fateOf(world: WorldDb, storyId: number, personId: number): Fate {
  if (world.getStory(storyId)?.player_id === personId) return getSetting(world).ownMayDie ? "saves" : "spared";
  return vitalsOf(sheetOf(world, personId)).deathSaves ? "saves" : "dies";
}

/**
 * Whether someone's Relentless Endurance is theirs now: they are an Orc, or of
 * a species that plays as one, and it has not answered since their last Long
 * Rest. Spread into a damage event beside its `fate`; whether the blow is one
 * it answers is the shared rules' to say (`endures`).
 */
export function endureOf(world: WorldDb, storyId: number, personId: number): Pick<Extract<BookEvent, { type: "damage" }>, "endure" | "ward" | "page" | "turns"> {
  // Death Ward stands before both, and in any form (docs/rulebook.md R168).
  const page: ReturnType<typeof endureOf> = { ...pageOver(world, storyId, personId), ...(lastingNow(world, storyId).some((g) => g.what === "deathward" && g.personId === personId) ? { ward: true as const } : {}) };
  Object.assign(page, turnsAt0(lastingNow(world, storyId), personId));
  const now = usesNow(world, storyId, personId);
  // Nor in a Beast's form, which keeps no trait of a species (NOT_IN_FORM).
  if (!now || now.state.on.includes("wild-shape") || !now.resources.some((r) => r.id === ENDURE)) return page;
  return (now.state.spent[ENDURE] ?? 0) < 1 ? { ...page, endure: true } : page;
}

/** Who is on each Warlock's page in a story as it stands, read back from the uses that wrote and erased names (src/shared/rulebook-page.ts). */
export function pagesNow(world: WorldDb, storyId: number): Map<number, number[]> {
  const lines: PageLine[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice") continue;
    const use = parseJson<DiceRoll>(m.data)?.use;
    if (use?.page) lines.push({ use });
  }
  return pageNames(lines);
}

/**
 * The Warlock whose page holds someone's name, while its magic is unspent:
 * "Once this magic is triggered, no creature can benefit from it until you
 * finish a Long Rest". The Warlock has the invocation still, and is alive:
 * "The book disappears if you conjure another book with this feature or if
 * you die" (classes/warlock/eldritch-invocation-options/pact-of-the-tome).
 * Spread into a damage event beside `endure`.
 */
function pageOver(world: WorldDb, storyId: number, personId: number): { page?: { by: number; who: string } } {
  const pages = pagesNow(world, storyId);
  if (pages.size === 0) return {};
  for (const [by, names] of pages) {
    if (!names.includes(personId)) continue;
    const holder = world.getPerson(by);
    const theirs = usesNow(world, storyId, by);
    if (!holder || !theirs || !theirs.resources.some((r) => r.id === PAGE) || (theirs.state.spent[PAGE] ?? 0) >= 1) continue;
    if (standingIn(world, storyId, by).standing.state === "dead") continue;
    return { page: { by, who: holder.name } };
  }
  return {};
}

/** Everyone in the scene of a story as it stands: the player's own character and whoever is present. */
export function sceneIds(world: WorldDb, storyId: number): number[] {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  if (!story || !scene) return [];
  const here = [...new Set([story.player_id, ...world.listCast(scene.id).filter((c) => c.present).map((c) => c.personId)])];
  // A companion is gone when whoever it belongs to dies.
  const links = companionLinks(world);
  const served = familiarLinks(world);
  const called = calledLinks(world);
  if (!here.some((id) => links.has(id) || served.has(id) || called.has(id))) return here;
  const events = bookEvents(world, storyId);
  const held = here.some((id) => called.has(id)) ? heldNow(world, storyId) : [];
  return here.filter((id) => {
    // spells/spell-descriptions/find-familiar: "When the familiar drops to 0 Hit Points, it disappears."
    if (served.has(id) && standingIn(world, storyId, id, events).standing.hp <= 0) return false;
    // A spirit a spell called is gone at 0 Hit Points, and when the spell is.
    const spirit = called.get(id);
    if (spirit && (standingIn(world, storyId, id, events).standing.hp <= 0 || !held.some((h) => h.by === spirit.of && h.spell === spirit.spell))) return false;
    const of = links.get(id)?.of;
    return of === undefined || standingIn(world, storyId, of, events).standing.state !== "dead";
  });
}

/** How one person stands in a story. */
export function standingIn(world: WorldDb, storyId: number, personId: number, events = bookEvents(world, storyId)): { standing: Standing; max: number } {
  // What a spell added to their Hit Point maximum counts (Aid): they began the story without it.
  const raised = hpRaised(world, storyId, personId);
  const max = vitalsOf(selfIn(world, storyId, personId)).hpMax + raised;
  return { standing: standingOf(events, personId, max, raised, vitalsOf(sheetOf(world, personId)).hpMax), max };
}

/** How somebody stands now, with a Hit Point maximum a spell raised counted. Every line that asks goes through here. */
export const standingNow = (world: WorldDb, storyId: number, personId: number, events: readonly BookEvent[] = bookEvents(world, storyId)): Standing => standingIn(world, storyId, personId, events as BookEvent[]).standing;

/** How everyone in the scene stands, the player's own character first. */
export function standingView(world: WorldDb, storyId: number): StandingView[] {
  const story = world.getStory(storyId);
  if (!story) return [];
  const events = bookEvents(world, storyId);
  const out: StandingView[] = [];
  for (const personId of sceneIds(world, storyId)) {
    const person = world.getPerson(personId);
    if (!person) continue;
    const { standing, max } = standingIn(world, storyId, personId, events);
    const lies = wakes(world, storyId, personId, standing);
    out.push({ personId, name: person.name, max, standing, words: lies ? "down: unconscious, and not dead" : standingWords(standing, max), own: personId === story.player_id, fate: fateOf(world, storyId, personId), ...(lies ? { wakes: true as const } : {}) });
  }
  return out;
}

// ---- what being down does to a roll ---------------------------------------------------

/**
 * Someone's Death Saving Throw, rolled by the app: asked for from "Hit
 * Points", or at the start of their turn in a fight. It is a saving throw, so
 * a D20 Test: Luck rolls a 1 again ("When you roll a 1 on the d20 of a D20
 * Test, you can reroll the die, and you must use the new roll"; the app always
 * does, since a 1 here is two failures), and Exhaustion takes its 2 a level
 * off the roll. It is tied to no ability score, so nothing of their own is
 * added. A Paladin's Aura of Protection they stand in is: "You
 * and your allies in the aura gain a bonus to saving throws".
 */
export function rollDeathSave(world: WorldDb, storyId: number, person: { id: number; name: string }, /** The turn that is passing to them, when it is rolled for that: what ends with the one before is over by then. */ passing?: DiceRoll): Extract<BookEvent, { type: "death-save" }> {
  const features = selfIn(world, storyId, person.id).features;
  let lucky = false;
  const d20 = d20For(world, storyId, person.id, []);
  const die = (): number => {
    const first = d20();
    if (first !== 1 || !hasFeature(features, "luck")) return first;
    lucky = true;
    return d20();
  };
  // classes/fighter/fighter-subclass-champion/level-18-survivor, "Defy Death": "You have Advantage on Death Saving
  // Throws. Moreover, when you roll 18-20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it."
  const defy = hasFeature(features, "defy-death");
  // spells/spell-descriptions/beacon-of-hope: "Advantage on Wisdom saving throws and Death Saving Throws"; and Holy
  // Aura's "Advantage on all saving throws".
  const better = [...lastingSaves(inAura(world, storyId, lastingNow(world, storyId)), person.id, undefined, "wis").better];
  const dogged = ownPoint(classStateOf(selfIn(world, storyId, person.id)), "dogged");
  if (dogged) better.push(`${dogged}: Advantage.`);
  const dice = defy || better.length > 0 ? [die(), die()] : [die()];
  const high = Math.max(...dice);
  const rolled = defy && high >= 18 ? 20 : high;
  let off = 0;
  for (const c of countedConditions(world, storyId, person.id)) {
    const found = bookCondition(c.name);
    off += found ? (BOOK_EFFECTS[found.key]?.offPerLevel ?? 0) * found.level : 0;
  }
  // "If you roll a 20 on the d20, you regain 1 Hit Point": not where nothing lets them regain any.
  const barred = rolled === 20 ? unhealedBy(lastingNow(world, storyId, passing), person.id, isSunk(world, storyId, person.id)) : undefined;
  const aura = auraPlus(aurasNow(world, storyId), person.id);
  const bond = bondOf(lastingNow(world, storyId), person.id) ? BOND_PLUS : 0;
  return { type: "death-save", personId: person.id, who: person.name, rolled, fate: fateOf(world, storyId, person.id), ...(barred ? { barred } : {}), ...(lucky ? { lucky } : {}), ...(off > 0 ? { off } : {}), ...(!defy && better[0] ? { better: better[0].split(":")[0]! } : {}), ...(bond ? { bond } : {}), ...(aura ? { plus: { amount: aura.amount, by: aura.who } } : {}), ...(defy ? { dice } : {}) };
}

/**
 * Rolls a check or a saving throw as Light does (light.ts), and in a world
 * played the Full way counts someone who is down as Unconscious, as an attack
 * on them and a spell cast at them already do: a Strength or Dexterity saving
 * throw then fails without a roll.
 */
export function rollCheckNow(
  world: WorldDb,
  storyId: number,
  raw: unknown,
  opts: {
    writing: boolean;
    settles?: boolean;
    lifts?: (success: boolean) => Lift[];
    gives?: (success: boolean) => Given[];
    due?: { by: number; source: string };
    began?: true;
    spell?: true;
    comes?: (success: boolean) => string[];
    hurts?: (success: boolean) => { book?: BookEvent; stood?: Stood; held?: Held; says: string[]; lifts?: Lift[] } | null;
    dealer?: number;
  },
): DiceRoll {
  const full = getSetting(world).mode === "full";
  return rollCheck(world, storyId, raw, {
    ...opts,
    ...(full
      ? {
          counting: (personId, names) => conditionsFor(names, standingIn(world, storyId, personId).standing),
          // A Barbarian's Rage: Advantage on Strength checks and Strength saving throws.
          leaning: (input) => rollLean(world, storyId, input.personId, input),
          raging: (personId) => isOn(world, storyId, personId, "rage"),
          // A Goliath's Large Form: Advantage on Strength checks.
          large: (personId) => isOn(world, storyId, personId, "large-form"),
          adding: (person, skill, id) => {
            const add = addToRoll(world, storyId, person, { skill }, id);
            if (!add) throw new UserError(`${person.name} has nothing like that to add to this roll.`, 409);
            return add;
          },
        }
      : {}),
  });
}

/** What a subclass of the world's own adds to a check with a skill or to Initiative, rolled and paid for. Null when it has nothing of the kind to give. */
export function addToRoll(world: WorldDb, storyId: number, person: { id: number; name: string }, for_: { skill?: string; initiative?: boolean }, id: string): { extra: number; why: string; own: OwnDone } | null {
  const now = purseNow(world, storyId, person.id);
  const found = now && ownCheck(now.cls, now.purse, for_, id);
  if (!found) return null;
  const dice = Array.from({ length: found.dice.count }, () => dieOf(person.id, found.dice.sides));
  const extra = dice.reduce((a, b) => a + b, 0) + found.dice.plus;
  const why = `${found.name}: ${diceShape(found.dice)}, ${extra} more.`;
  return { extra, why, own: { personId: person.id, who: person.name, spent: found.cost ? [found.cost] : [], ...(found.spared ? { spared: true as const } : {}), done: [{ id: found.id, name: found.name, says: why }] } };
}

// ---- changing Hit Points -------------------------------------------------------------

const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** Damage to someone as the rule book counts it: what gets through what they resist, and what Resistance held on them takes off. */
function damageTo(
  world: WorldDb,
  storyId: number,
  person: { id: number; name: string },
  vitals: ReturnType<typeof vitalsNow>,
  before: Standing,
  amount: number,
  kind: DamageType | "",
  more: { why?: readonly string[]; from?: string; crit?: boolean; knockOut?: boolean; bled?: boolean; bare?: boolean; beside?: { amount: number; kind: DamageType | "" } },
): BookEvent {
  // Hit Points lost to a wound are no damage: nothing of theirs resists them, and no Trait answers them (docs/rulebook.md R262).
  if (more.bled) return { type: "damage", personId: person.id, who: person.name, amount, kind: "", taken: amount, bled: true, crit: false, knockOut: false, max: vitals.hpMax, fate: fateOf(world, storyId, person.id), because: [...(more.why ?? [])], ...(more.from ? { from: more.from } : {}), ...endureOf(world, storyId, person.id) };
  const dealt = damageAgainst(more.bare ? { ...vitals, resist: [] } : vitals, amount, kind);
  // Resistance held on them takes 1d4 off damage of the type chosen with it (src/shared/rulebook-held.ts).
  const ease = kind ? easeNow(world, storyId, person, [{ sides: 0, kind, plus: amount, dice: [], total: amount }], dealt.taken) : null;
  // Damage of a second type in the same blow, against what they resist of that one.
  const second = more.beside && more.beside.amount > 0 ? damageAgainst(vitals, more.beside.amount, more.beside.kind) : null;
  const taken = (ease?.taken ?? dealt.taken) + (second?.taken ?? 0);
  const because = [...(more.why ?? []), ...dealt.because, ...(ease?.because ?? []), ...(second?.because ?? [])];
  const event: BookEvent = {
    type: "damage",
    personId: person.id,
    who: person.name,
    amount: amount + (second ? more.beside!.amount : 0),
    kind: second ? "" : kind,
    taken,
    crit: more.crit === true,
    knockOut: more.knockOut === true,
    max: vitals.hpMax,
    fate: fateOf(world, storyId, person.id),
    because,
    ...(ease?.eased ? { eased: ease.eased } : {}),
    ...(more.from ? { from: more.from } : {}),
    ...endureOf(world, storyId, person.id),
  };
  return bodily(world, storyId, person, before, event, [{ kind, total: amount }, ...(more.beside ? [{ kind: more.beside.kind, total: more.beside.amount }] : [])]);
}

/**
 * Damage the app deals inside another line (a spell's area with its saving throw, area.ts): what it does to them,
 * how they stand after it, and what becomes of a spell they hold. Nothing is written: the line that asked keeps it.
 */
export function hurtNow(world: WorldDb, storyId: number, personId: number, amount: number, kind: DamageType | "", more: { why?: readonly string[]; from?: string; beside?: { amount: number; kind: DamageType | "" } }): { book: BookEvent; stood: Stood; held?: Held } | null {
  const person = world.getPerson(personId);
  if (!person || !(amount >= 1 && amount <= DAMAGE_HIGH)) return null;
  const vitals = vitalsNow(world, storyId, person.id);
  const max = vitals.hpMax;
  const before = standingNow(world, storyId, person.id);
  if (before.state === "dead") return null;
  const book = damageTo(world, storyId, person, vitals, before, amount, kind, more);
  const after = applyEvent(before, book);
  const held = holdCheck(world, storyId, person, book.type === "damage" ? book.taken : 0, after);
  return { book, stood: { before, after, max }, ...(held ? { held } : {}) };
}

/**
 * Do one thing to someone's Hit Points. It goes into the story as a dice
 * line, belongs to the next reply, and comes off with Undo.
 */
export function changeHitPoints(
  world: WorldDb,
  storyId: number,
  raw: unknown,
  given: {
    writing: boolean;
    /** For damage: where it comes from, said before its other reasons. */
    why?: readonly string[];
    /** The app did it as their turn began. */
    began?: boolean;
    /** What dealt it, where the app did so by itself. */
    from?: string;
    /** What a ward owed that this answers (wards.ts). */
    settled?: Settled;
    /** For damage: Hit Points they lose to a wound, which is no damage (wound.ts). */
    bled?: boolean;
    /** For damage: no Resistance of theirs is any help against it. */
    bare?: boolean;
  },
  was?: DiceRoll,
): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (given.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // A line the app wrote as somebody's turn began is made again as that one when a die of it is thrown again
  // (inspire.ts): what the app said then is kept with what was asked for, and read back only for a line that had it.
  const kept = was?.began && r.began && typeof r.began === "object" ? (r.began as { why?: string[]; from?: string }) : null;
  const opts = { ...given, why: given.why ?? kept?.why, from: given.from ?? kept?.from, began: given.began === true || kept !== null };
  const action = HP_ACTIONS.find((a) => a.id === r.action)?.id as HpAction | undefined;
  if (!action) throw new UserError("Say what happens to their Hit Points: damage, healing, or one of the others on the list.");
  const scene = world.currentScene(storyId);
  const person = world.getPerson(count(r.personId));
  if (!scene || !person) throw new UserError("That person isn't in this world.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  // A berry of Goodberry is eaten here too (berries.ts): its line is the Hit Point it restores and the count left.
  if (action === "berry") return eatBerry(world, storyId, scene.id, person, r, raw);

  beginRoll("hp", opts.began ? { ...r, began: { why: opts.why ?? [], ...(opts.from ? { from: opts.from } : {}) } } : raw);
  // A raging Barbarian takes half of Bludgeoning, Piercing and Slashing damage.
  const vitals = vitalsNow(world, storyId, person.id);
  const max = vitals.hpMax;
  const before = standingNow(world, storyId, person.id);
  const who = person.name;
  const amount = count(r.amount);
  const fate = fateOf(world, storyId, person.id);
  if (before.state === "dead" && action !== "revive") {
    throw new UserError(`${who} is dead. Nothing more happens to their Hit Points unless they are brought back to life.`, 409);
  }

  let event: BookEvent;
  let rolled = 0;
  let off = 0;
  switch (action) {
    case "damage": {
      if (!(amount >= 1 && amount <= DAMAGE_HIGH)) throw new UserError(`Damage should be a whole number from 1 to ${DAMAGE_HIGH}.`);
      let kind: DamageType | "" = "";
      if (typeof r.kind === "string" && r.kind.trim() !== "") {
        const named = damageTypeFrom(r.kind);
        if (!named) throw new UserError(`"${r.kind}" is not one of the rule book's damage types.`);
        kind = named;
      }
      event = damageTo(world, storyId, person, vitals, before, amount, kind, { ...(opts.why ? { why: opts.why } : {}), ...(opts.from ? { from: opts.from } : {}), crit: r.crit === true, knockOut: r.knockOut === true, ...(opts.bled ? { bled: true } : {}), ...(opts.bare ? { bare: true } : {}) });
      break;
    }
    case "heal":
      if (!(amount >= 1 && amount <= DAMAGE_HIGH)) throw new UserError(`Healing should be a whole number from 1 to ${DAMAGE_HIGH}.`);
      event = mending(world, storyId, person, amount, max);
      break;
    case "temp":
      if (!(amount >= 0 && amount <= DAMAGE_HIGH)) throw new UserError(`Temporary Hit Points should be a whole number from 0 to ${DAMAGE_HIGH}.`);
      if (amount > 0 && isSwarm(world, storyId, person.id)) throw new UserError(swarmKeeps(who), 409);
      event = { type: "temp", personId: person.id, who, amount };
      break;
    case "set":
      if (!(amount >= 1 && amount <= max)) {
        throw new UserError(`${who}'s Hit Points can be set from 1 to ${max}, their maximum. To bring them to 0, deal damage.`);
      }
      event = { type: "set", personId: person.id, who, hp: amount, max };
      break;
    case "death-save":
      if (before.state !== "dying") throw new UserError(`${who} is not dying, so there is no Death Saving Throw to make.`, 409);
      event = rollDeathSave(world, storyId, person);
      rolled = event.rolled;
      off = event.rolled - deathSaveTotal(event);
      break;
    case "aid":
      if (before.state !== "dying" && before.state !== "out") throw new UserError(`${who} is neither dying nor knocked out, so first aid changes nothing.`, 409);
      event = { type: "aid", personId: person.id, who };
      break;
    case "dead":
      // The player's word is the player's. What the app finds somebody dead of spares whoever the world spares.
      event = { type: "dead", personId: person.id, who, ...(opts.began && fate === "spared" ? { fate } : {}) };
      break;
    case "revive": {
      if (before.state !== "dead") throw new UserError(`${who} is not dead.`, 409);
      const hp = Number.isNaN(amount) ? 1 : amount;
      if (!(hp >= 1 && hp <= max)) throw new UserError(`${who} comes back with 1 to ${max} Hit Points.`);
      event = { type: "revive", personId: person.id, who, hp, max };
      break;
    }
  }

  const after = applyEvent(before, event);
  const stood = { before, after, max };
  // Hurt, down or dead while concentrating on a spell: what becomes of it, in the same line.
  const held = holdCheck(world, storyId, person, event.type === "damage" && !event.bled ? event.taken : 0, after);
  const roll: DiceRoll = { label: "", sides: rolled > 0 ? 20 : 0, rolled, bonus: off === 0 ? 0 : -off, total: rolled - off, book: event, stood, ...(held ? { held } : {}), ...(opts.settled ? { settled: opts.settled } : {}), ...(opts.began ? { began: true as const } : {}) };
  writeRoll(world, { storyId, sceneId: scene.id, text: `${eventLine(event, stood)}${held ? ` ${heldLine(held)}` : ""}`, data: roll });
  return roll;
}

// ---- what the narrator is told -------------------------------------------------------

const HURT = `Hurt, falling and dying
This world keeps Hit Points for everyone, and you are never given a number of them. A dice line says when someone is hurt, healed, falls or dies, and before your reply a block named <hurt> says how the people here stand now. Both are settled. Write them as they are.
- You never write a number of Hit Points, the words "Hit Points", or any other word of the game.
- Someone hurt, or badly hurt, is still on their feet and can act. Let it show in how they move, sound and choose.
- Someone who is down is unconscious on the ground. They do not act, speak, stand or notice anything until a dice line says they have come round.
- Someone who is dead stays dead. They do nothing, and nobody treats them as alive.
- You do not decide that someone is wounded, falls or dies. Outside a fight, when something in the story would hurt somebody, such as a fall, a trap, fire, falling stone, poison, bitter cold or a beast's single bite before anyone can answer it, write up to the moment it reaches them and stop there. Then call the harm tool, if you have one. If you have none, end your reply with one line of this form instead for each thing that does harm, alone on the last lines:
<harm at="Name, Other Name" by="a falling beam" how="deadly" kind="Bludgeoning" save="Dexterity" />
<harm at="Name" by="the drop from the wall" feet="30" />
- at: whom it reaches, spelled exactly as in the cast. Left out, it is the player's character. by: what does it, in a few words. how: slight for what bruises or singes, serious for what lays somebody up, deadly for what kills ordinary people. kind: ${DAMAGE_TYPES.join(", ")}. save: only where they could still leap clear or withstand it, one of ${HARM_ABILITIES}; the app rolls that too, so ask for no roll beside it. Leave it out where a roll has just failed and this is what follows. For a fall give feet, and water="yes" when they come down in deep water, and nothing else.
- The app deals it at once and says in a <dice> line how it came out, and you go on from there. Anything you write after the request is thrown away. Never call again for a harm a <dice> line has settled. Blows people strike at each other are a fight, and are called as one. What only stings, tires or frightens is no harm.
- Someone who is dying slips away or steadies by the dice as well: the app rolls it by itself as the story goes on, and a <dice> line says which. Until then they hang on, and others can still save them. Somebody who is in the story and not in the cast has no dice of their own: how they fare you decide, unless a <dice> line has said it.
- Nobody is healed by your words alone. When someone heals somebody, you call for it, as it says under Spells, and the app heals them at once. Being hurt, however badly, keeps nobody from being healed or from healing others. Do not put a healing off, draw it out over several replies or leave it unfinished.
- A blow is rolled, too. A dice line that begins "Attack roll" says who struck at whom, with what, and whether it hit. Write a hit as a hit and a miss as a miss, each in a way that fits the moment, and never write a blow landing or missing that no dice line has settled.`;

/** The rule book's standing part of the prompt: Light's, and in a world played the Full way what Hit Points mean. */
export function bookPartFull(world: WorldDb): string {
  const light = bookPart(world);
  return getSetting(world).mode === "full" ? `${light}\n\n${HURT}` : light;
}

/**
 * How the people in the scene stand, for the reply about to be written. Only
 * those who are not unhurt are named, and nobody at all while everyone is
 * unhurt. Nothing here is sealed: the player sees every Hit Point.
 */
export function hurtLines(world: WorldDb, storyId: number): string {
  if (getSetting(world).mode !== "full") return "";
  const walks = walkingDead(world, storyId);
  const lines = standingView(world, storyId)
    .filter((s) => s.words !== "unhurt")
    .map((s) => `- ${s.name}: ${s.words}${((as) => (as === undefined ? "" : `, and walking as ${world.getPerson(as)?.name ?? "something else"}`))(walks.get(s.personId))}.`);
  // Whoever a curse has made into something else is the narrator's to tell of: nobody else says what they do outside a fight.
  lines.push(...standingView(world, storyId).flatMap((s) => {
    const was = becameOf(world, storyId, s.personId);
    return was ? [`- ${s.name}: ${turnedNow(was)}.`] : [];
  }));
  // So is whoever is tied up, which nobody's fight ends (docs/rulebook.md R270).
  const lasting = lastingNow(world, storyId);
  for (const g of lasting) {
    const tied = bondOn(g);
    if (!tied || g.breaks === undefined || !sceneIds(world, storyId).includes(g.personId)) continue;
    lines.push(`- ${world.getPerson(g.personId)?.name ?? g.who}: ${bondTold(tied, lasting.some((x) => x.what === "restrained" && x.personId === g.personId && x.source === g.source && x.by === g.by))}.`);
  }
  // And whoever has somebody else in their body (docs/rulebook.md R276).
  for (const g of lasting) if (g.what === "possessed" && sceneIds(world, storyId).includes(g.personId)) lines.push(`- ${world.getPerson(g.personId)?.name ?? g.who}: ${possessedTold(g.as ?? "Something")}.`);
  // And whoever is in another shape of theirs (docs/rulebook.md R274).
  for (const g of lasting) if (g.what === "reshaped" && sceneIds(world, storyId).includes(g.personId)) lines.push(`- ${world.getPerson(g.personId)?.name ?? g.who}: ${reshapedTold(g)}.`);
  for (const g of lasting) if (g.what === "formed" && sceneIds(world, storyId).includes(g.personId)) lines.push(`- ${world.getPerson(g.personId)?.name ?? g.who}: ${formTold(g)}.`);
  // A familiar that was struck down is in no scene, but the scene's own list still names it: the narrator is told it is gone.
  lines.push(...vanished(world, storyId).map((v) => `- ${v.name}: ${familiarGone(v.holder)}.`));
  if (lines.length === 0) return "";
  return `<hurt>\nHow the people here stand now. It is settled: write it as it is.\n${lines.join("\n")}\n</hurt>`;
}

/** The familiars this scene names that are at 0 Hit Points, and so are gone until they are called again. */
function vanished(world: WorldDb, storyId: number): { name: string; holder: string }[] {
  const served = familiarLinks(world);
  const called = calledLinks(world);
  const scene = world.currentScene(storyId);
  if (served.size + called.size === 0 || !scene) return [];
  const here = new Set(sceneIds(world, storyId));
  const events = bookEvents(world, storyId);
  return world
    .listCast(scene.id)
    .filter((c) => c.present && ((served.has(c.personId) && standingIn(world, storyId, c.personId, events).standing.hp <= 0) || (called.has(c.personId) && !here.has(c.personId))))
    .flatMap((c) => {
      const person = world.getPerson(c.personId);
      return person ? [{ name: person.name, holder: world.getPerson((served.get(c.personId) ?? called.get(c.personId))!.of)?.name ?? "whoever it serves" }] : [];
    });
}

// ---- what the play screen is told ----------------------------------------------------

export function playViewFull(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playView(world, storyId);
  if (!view || view.mode !== "full") return view;
  return { ...view, standing: standingView(world, storyId), ownMayDie: getSetting(world).ownMayDie, ...(getSetting(world).shotsFree ? { shotsFree: true as const } : {}) };
}
