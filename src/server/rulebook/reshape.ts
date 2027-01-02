// Who a spell makes something else of (src/shared/rulebook-polymorph.ts; docs/rulebook.md R289 to R291): which forms there
// are to choose among, what comes of it as the spell ends, the actions that go with two of the spells, and the room
// somebody takes up on the map once they are another size.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { applyEvent, eventLine, vitalsOf, type BookEvent, type Stood } from "../../shared/rulebook-full.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { freeNear, feetApart, type Stand } from "../../shared/rulebook-map.ts";
import { ANIMAL_SHAPES, SHAPECHANGE, SHAPE_AGAIN, SHAPE_BACK, againText, becomesSays, canBe, meldedWhy, ownAgainSays, ratingValue, reshapedOf, shapeLimit, shaperBy, shaperOf, staysSays, tooMuch, type Shape, type ShapeForm, type Shaper } from "../../shared/rulebook-polymorph.ts";
import type { SpellView } from "../../shared/rulebook-spells.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { askedOf } from "./acts.ts";
import { boardNow } from "./board.ts";
import { allCreatures, creatureNamed } from "./creatures.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { sceneIds, standingNow } from "./full.ts";
import { sizedSheet } from "./grapple.ts";
import { heldNow } from "./hold.ts";
import { sheetOf } from "./light.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";
import { isOn, useEvents, vitalsNow } from "./used.ts";
import { trueFormWhy } from "./trueform.ts";

type Person = { id: number; name: string };

// ---- what there is to become ----------------------------------------------------------------------

const lists = new Map<Shaper, readonly Shape[]>();

/** Every form a spell has, the mightiest first. */
export function shapesOf(shaper: Shaper): readonly Shape[] {
  let list = lists.get(shaper);
  if (!list) {
    list = allCreatures()
      .filter((c) => canBe(shaper, c))
      .map((c) => ({ name: c.name, cr: c.challenge.rating!, value: ratingValue(c.challenge.rating!) }))
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    lists.set(shaper, list);
  }
  return list;
}

/** What the screen is told of it: the forms that somebody here could be given, and how far each of them can go. */
export function shapeView(world: WorldDb, storyId: number, caster: Person, spell: string): Pick<SpellView, "choice"> {
  const shaper = shaperBy(spell, sheetOf(world, caster.id));
  if (!shaper) return {};
  const here = shaper.again === "self" ? [caster.id] : sceneIds(world, storyId);
  const limits = Object.fromEntries(here.map((id) => [id, shapeLimit(shaper, sheetOf(world, id))]));
  const most = Math.max(0, ...Object.values(limits));
  const forms = shapesOf(shaper).filter((s) => s.value <= most);
  return { choice: { what: "form", options: forms.map((s) => s.name), ratings: forms.map((s) => s.cr), limits, ...(shaper.again === "others" ? { each: true as const } : {}) } };
}

const shapeNamed = (shaper: Shaper, name: unknown): Shape | undefined => (typeof name === "string" ? shapesOf(shaper).find((s) => s.name.toLowerCase() === name.trim().toLowerCase()) : undefined);

/** The form asked for, for somebody: checked before anything is paid for or rolled. */
function formFor(world: WorldDb, storyId: number, shaper: Shaper, to: Person, asked: unknown): ShapeForm {
  const shown = trueFormWhy(world, storyId, to);
  if (shown) throw new UserError(shown, 409);
  const shape = shapeNamed(shaper, asked);
  const form = shape && creatureNamed(shape.name);
  if (!shape || !form) {
    const kinds = shaper.of === "Beast" ? `a${shaper.upTo ? " Large or smaller" : ""} Beast${shaper.most ? ` of Challenge Rating ${shaper.most} or lower` : ""}` : shaper.of === "living" ? "any creature but a Construct or an Undead" : shaper.of === "guise" ? "a Beast or a Humanoid" : "any creature";
    throw new UserError(`Say what ${to.name} becomes: ${kinds} of the rule book.`);
  }
  // A golem's Immutable Form: the two it makes a saving throw against, it succeeds on (cast.ts), and these it is no target of.
  const fixed = shaper.spell === SHAPECHANGE || shaper.spell === ANIMAL_SHAPES ? traitOf(sheetOf(world, to.id), "fixed") : undefined;
  if (fixed) throw new UserError(`${to.name} cannot shape-shift: ${fixed.name}.`, 409);
  if (shape.value > shapeLimit(shaper, sheetOf(world, to.id))) throw new UserError(tooMuch(shape, to.name, sheetOf(world, to.id)), 409);
  return form;
}

/** What a casting makes of each it is cast on: `choice` for all of them, and `choices` by person where the spell gives each a form of their own. */
export function shapesAsked(world: WorldDb, storyId: number, shaper: Shaper, targets: readonly Person[], r: Record<string, unknown>): Map<number, ShapeForm> {
  const each = shaper.again === "others" && r.choices && typeof r.choices === "object" ? (r.choices as Record<string, unknown>) : {};
  return new Map(targets.map((t) => [t.id, formFor(world, storyId, shaper, t, each[t.id] ?? r.choice)]));
}

/** Why somebody cannot use what they carry, or nothing. */
export function meldedNow(world: WorldDb, storyId: number, person: Person): string {
  const g = reshapedOf(lastingNow(world, storyId), person.id);
  return g && !shaperOf(g.source)?.keeps.gear ? meldedWhy(person.name, g.word ?? "") : "";
}

// ---- their own shape again ------------------------------------------------------------------------

const same = (a: Given, b: Given): boolean => a.personId === b.personId && a.by === b.by && a.source === b.source;

/**
 * Whoever such a spell has ended for has their own shape again, whatever ended it: one line, which also takes what is
 * left of its Temporary Hit Points. spells/spell-descriptions/polymorph: "These Temporary Hit Points vanish if any
 * remain when the spell ends." With nobody left under it, its caster holds it no longer. And a True Polymorph that was
 * held for its whole hour is nobody's to hold any more, and stays.
 */
export function settleShapes(world: WorldDb, storyId: number): void {
  const scene = world.currentScene(storyId);
  const messages = world.listMessages(storyId);
  if (!scene || !messages.some((m) => m.kind === "dice" && m.data?.includes('"what":"reshaped"'))) return;
  // Every shape a line gave and no line has taken back since, and whether the Temporary Hit Points they have came later.
  let open: { g: Given; others: boolean }[] = [];
  for (const m of messages) {
    if (m.kind !== "dice" || !m.data || !/"reshaped"|"type":"temp"/.test(m.data)) continue;
    const d = parseJson<DiceRoll>(m.data);
    const s = d?.settled;
    if (s?.what === "reshaped") open = open.filter((o) => !(o.g.personId === s.personId && o.g.by === s.by && o.g.source === s.source));
    const given = (d?.gives ?? []).filter((g) => g.what === "reshaped");
    for (const book of [d?.book, ...(d?.cast?.results ?? []).map((x) => x.book)]) {
      if (book?.type === "temp" && book.amount > 0 && !given.some((g) => g.personId === book.personId)) for (const o of open) if (o.g.personId === book.personId) o.others = true;
    }
    for (const g of given) open = [...open.filter((o) => !same(o.g, g)), { g, others: open.find((o) => same(o.g, g) && g.passed)?.others ?? false }];
  }
  for (const { g, others } of open) {
    const on = lastingNow(world, storyId).filter((x) => x.what === "reshaped");
    const now = on.find((x) => same(x, g));
    const held = heldNow(world, storyId).some((h) => h.by === g.by && h.spell === g.source);
    if (now && !(now.lasts && !g.lasts)) continue;
    const rest = now ? [] : on.filter((x) => x.by === g.by && x.source === g.source);
    const stops = held && rest.length === 0 ? { stops: [g.by] } : {};
    const tell: FightTell = { who: "", you: "", says: now ? staysSays(g.who, g.word ?? "", g.source) : ownAgainSays(g.who) };
    const line = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true as const, ...stops };
    const write = (text: string, data: DiceRoll): void => void world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text, data });
    if (now) {
      write(tellLine(tell), { ...line, gives: [now] });
      continue;
    }
    const before = standingNow(world, storyId, g.personId);
    const event: BookEvent | undefined = before.temp > 0 && !others && !on.some((x) => x.personId === g.personId) ? { type: "temp", personId: g.personId, who: g.who, amount: 0 } : undefined;
    const stood: Stood | undefined = event && { before, after: applyEvent(before, event), max: vitalsNow(world, storyId, g.personId).hpMax };
    const spots = roomsNow(world, storyId);
    write([tellLine(tell), ...(event && stood ? [eventLine(event, stood)] : [])].join(" "), {
      ...line,
      settled: { what: "reshaped", personId: g.personId, by: g.by, source: g.source },
      ...(event && stood ? { book: event, stood } : {}),
      ...(spots.length > 0 ? { board: { stands: spots } } : {}),
    });
  }
}

// ---- the room they take up --------------------------------------------------------------------------

/**
 * Whoever is another size than the map has them, where they stand now: where they stood, or in the nearest space there
 * is room for them. The book does not say what becomes of somebody who grows where there is none: they keep the space
 * they had, and have their own as soon as there is (pick 1766).
 */
export function roomsNow(world: WorldDb, storyId: number): Stand[] {
  const board = boardNow(world, storyId);
  if (!board) return [];
  const on = lastingNow(world, storyId);
  const events = useEvents(world, storyId);
  const inside = new Set((board.inside ?? []).map((s) => s.personId));
  const grown = (id: number): boolean => on.some((g) => g.personId === id && (g.what === "enlarged" || g.what === "reduced" || g.what === "reshaped")) || isOn(world, storyId, id, "large-form", events) || isOn(world, storyId, id, "wild-shape", events);
  const out: Stand[] = [];
  for (const me of board.stands) {
    // In the middle of a leap or a blink they are nowhere on the map yet, and have their space where they come down.
    if (inside.has(me.personId) || board.blinks.has(me.personId) || (me.size === (sheetOf(world, me.personId).size ?? "medium") && !grown(me.personId))) continue;
    const size = sizedSheet(world, storyId, me.personId).size ?? "medium";
    if (size === me.size) continue;
    const others = board.stands.filter((s) => s.personId !== me.personId && standingNow(world, storyId, s.personId).state !== "dead").map((s) => out.find((o) => o.personId === s.personId) ?? s);
    const at = freeNear(board.ground, me, size, others);
    if (at && feetApart({ ...me, ...at, size }, me) <= 5) out.push({ ...me, x: at.x, y: at.y, size });
  }
  return out;
}

// ---- what a turn can do with it ----------------------------------------------------------------------

const AGAIN = `${ACT_ID}${SHAPE_AGAIN}`;
const BACK = `${ACT_ID}${SHAPE_BACK}`;

/** Those somebody's own spell has made something of, which a Magic action of theirs changes again. */
const theirs = (world: WorldDb, storyId: number, personId: number): Given[] => {
  const here = sceneIds(world, storyId);
  return lastingNow(world, storyId).filter((g) => g.what === "reshaped" && g.by === personId && here.includes(g.personId) && shaperOf(g.source)?.again !== undefined);
};
const endsIt = (world: WorldDb, storyId: number, personId: number): Given | undefined => lastingNow(world, storyId).findLast((g) => g.what === "reshaped" && g.personId === personId && shaperOf(g.source)?.ends === true);

export function isReshape(world: WorldDb, storyId: number, raw: unknown): boolean {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  const id = Number(r.personId);
  return (r.action === AGAIN && theirs(world, storyId, id).length > 0) || (r.action === BACK && endsIt(world, storyId, id) !== undefined);
}

export function reshapeViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  const turn = turnLeftNow(world, storyId, person.id);
  const out: ActionView[] = [];
  const mine = theirs(world, storyId, person.id);
  const shaper = mine[0] && shaperBy(mine[0].source, sheetOf(world, person.id));
  if (shaper) {
    const only = mine.map((g) => g.personId);
    const most = Math.max(...only.map((id) => shapeLimit(shaper, sheetOf(world, id))));
    out.push({
      id: AGAIN,
      name: SHAPE_AGAIN,
      feature: shaper.spell,
      says: againText(shaper),
      takes: "action",
      costs: "a Magic action",
      asks: [
        ...(shaper.again === "others" ? [{ kind: "targets" as const, label: "Who changes", only, self: true as const, most: only.length }] : []),
        { kind: "choice", label: "Into what", options: shapesOf(shaper).filter((s) => s.value <= most).map((s) => ({ id: s.name, name: `${s.name} (CR ${s.cr})` })) },
      ],
      why: turn ? missing(turn.left, turn.mine, ["magic"]) : "",
    });
  }
  const ends = endsIt(world, storyId, person.id);
  if (ends) out.push({ id: BACK, name: SHAPE_BACK, feature: ends.source, says: `${ends.source} ends for them.`, takes: "bonus", costs: "a Bonus Action", asks: [], why: turn ? missing(turn.left, turn.mine, ["bonus"]) : "" });
  return out;
}

/** Another shape for those under a spell of theirs, or their own again. `{ personId, action, choice, targets }`. */
export function useReshape(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person } = askedOf(world, storyId, raw, opts);
  const back = r.action === BACK;
  const pay = (cost: "magic" | "bonus") => charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: [cost] }))(missing(left, mine, [cost])));
  const use = (name: string): UseRoll => ({ personId: person.id, who: person.name, action: `${ACT_ID}${name}`, name, spent: [], notes: [] });
  const line = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0 };
  if (back) {
    const g = endsIt(world, storyId, person.id);
    if (!g) throw new UserError(`${person.name} has their own shape.`, 409);
    beginRoll("use", raw);
    const data: DiceRoll = { ...line, use: use(SHAPE_BACK), ...pay("bonus"), lifts: [{ personId: g.personId, what: g.what, by: g.by, source: g.source }] };
    writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${person.name} ends ${g.source} for themself.`, data });
    return data;
  }
  const mine = theirs(world, storyId, person.id);
  const shaper = mine[0] && shaperBy(mine[0].source, sheetOf(world, person.id));
  if (!shaper) throw new UserError(`${person.name} has no spell on that gives another shape.`, 409);
  const asked = Array.isArray(r.targets) ? r.targets.map(Number) : [];
  const who = shaper.again === "self" ? mine : mine.filter((g) => asked.includes(g.personId));
  if (who.length === 0) throw new UserError("Say who changes.");
  const forms = who.map((g) => ({ g, form: formFor(world, storyId, shaper, { id: g.personId, name: world.getPerson(g.personId)?.name ?? g.who }, r.choice) }));
  const as = forms.find(({ g, form }) => g.word === form.name);
  if (as) throw new UserError(`${as.g.who} has that shape already.`, 409);
  beginRoll("use", raw);
  const data: DiceRoll = { ...line, use: use(SHAPE_AGAIN), ...pay("magic"), gives: forms.map(({ g, form }) => ({ ...g, word: form.name, passed: true as const })) };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${forms.map(({ g, form }) => becomesSays(g.who, form.name)).join(" ")}`, data });
  return data;
}

/** The Temporary Hit Points that come with a form. */
export const shapeTemp = (form: ShapeForm): number => vitalsOf(form.sheet).hpMax;
