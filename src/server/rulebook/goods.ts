// What people carry, in a world played by the rule book.
//
// Three things make up a pack, and it is always their sum:
//
// - what was written on the person's own page, or before that the starting
//   equipment their sheet says they took;
// - what changed hands in a story by the player's own word: a dice line, so
//   the narrator reads it and Undo takes it back;
// - what the narrator wrote that changed hands and the player said yes to:
//   an entry that goes with the reply it answers, and with that telling of it.
//
// A shot with a weapon that fires ammunition takes one piece: the attack's own
// line says which (`attack.shot`), and counts as that change. After a fight
// half of what was shot in it can be gathered (src/shared/rulebook-wield.ts).
//
// A pack is the person's and not a story's, as experience is, so every story
// of the world counts. No AI is asked anything here.

import type { ArmorEntry, BackgroundEntry, ClassEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import {
  COPPER_MOST,
  COUNT_MOST,
  THINGS_MOST,
  changeLine,
  goodsWords,
  heldGoods,
  lessGoods,
  noGoods,
  readGoods,
  readGoodsTags,
  shortOf,
  sumGoods,
  thingKey,
  withoutGoodsTags,
  type Goods,
  type GoodsChange,
  type GoodsOffer,
  type GoodsView,
  type RawGoods,
} from "../../shared/rulebook-goods.ts";
import type { DungeonDeed } from "../../shared/dungeon.ts";
import { backgroundEntry } from "../../shared/rulebook-background.ts";
import { bitten } from "../../shared/rulebook-eaten.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { makerPlan } from "../../shared/rulebook-maker.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { toolOf } from "../../shared/rulebook-play.ts";
import { gatherLine, gatherable, type Gather, type Pack, type ShotLine } from "../../shared/rulebook-wield.ts";
import { spillOf } from "../../shared/rulebook-spills.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { sceneIds } from "./full.ts";
import { allSpells, srd, type Rulebook } from "./library.ts";
import { getSetting, sheetOf } from "./light.ts";

/** What was written on someone's own page. */
const PACK = "book_goods";
/** Something a reply says changed hands. */
const OFFER = "book_goods_offer";
/** The player's answer to one: `yes` and the change counts. */
const ANSWER = "book_goods_answer";

interface OfferBody extends Omit<GoodsOffer, "id"> {
  messageId: number;
  variantId: number;
}

interface AnswerBody {
  yes: boolean;
}

/** The starting equipment a sheet says was taken in the steps, coins and all. Nothing when it says none. */
export function startingGoods(world: WorldDb, personId: number, book: Rulebook = srd()): Goods {
  const c = sheetOf(world, personId).character;
  const taken = c?.choices?.equipment ?? [];
  if (!c || !taken.some((k) => k !== null)) return { things: [], copper: 0 };
  const cls = book.ofKind("class").find((e): e is ClassEntry => e.kind === "class" && e.id === c.cls);
  if (!cls) return { things: [], copper: 0 };
  const background = c.ground ? backgroundEntry(c.ground) : (book.ofKind("background").find((e): e is BackgroundEntry => e.kind === "background" && e.id === c.background) ?? null);
  const plan = makerPlan(cls, c.level, background, null, {
    armor: book.ofKind("armor").filter((e): e is ArmorEntry => e.kind === "armor"),
    weapons: book.ofKind("weapon").filter((e): e is WeaponEntry => e.kind === "weapon"),
    spells: allSpells(book),
  });
  return sumGoods(
    plan.equipment.map((choice, i) => {
      const option = choice.options.find((o) => o.key === taken[i]);
      // "Gaming Set (same as above)" is the very one they chose: whatever asks for a tool they have with them looks for it by name.
      const tool = toolOf(c.choices?.tools[plan.tools.findIndex((t) => t.from === choice.from)]?.[0] ?? "")?.name;
      const items = option?.items.map((item) => (tool && /\(same as above\)$|chosen for the tool proficiency above$/.test(item) ? tool : item)) ?? [];
      return option ? { ...readGoods(items.join("\n")), copper: option.gold * 100 } : { things: [], copper: 0 };
    }),
  );
}

const read = new WeakMap<WorldDb, { at: number; list: readonly GoodsChange[] }>();

/** Every change to what people carry in any story of the world that still stands. It is kept until anything is written. */
function changes(world: WorldDb): readonly GoodsChange[] {
  const at = world.db.version();
  const was = read.get(world);
  if (was?.at === at) return was.list;
  const list = readChanges(world);
  read.set(world, { at, list });
  return list;
}

function readChanges(world: WorldDb): GoodsChange[] {
  const out: GoodsChange[] = [];
  for (const m of world.db.things<{ data: string | null }>("Message", "n.kind = 'dice' AND n.undone_at IS NULL AND (n.data CONTAINS '\"goods\"' OR n.data CONTAINS '\"shot\"' OR n.data CONTAINS '\"gone\"')")) {
    const roll = parseJson<DiceRoll>(m.data);
    if (roll?.goods) out.push(roll.goods);
    // What was made for a day falls apart with the Long Rest that ends it (rest.ts).
    for (const r of roll?.rest?.results ?? []) if (r.gone) out.push({ personId: r.personId, who: r.name, things: r.gone.map((name) => ({ name, count: -1 })), copper: 0 });
    // A shot took one piece of ammunition: the attack's line is the change.
    if (roll?.attack?.shot) out.push({ personId: roll.attack.personId, who: roll.attack.who, things: [{ name: roll.attack.shot, count: -1 }], copper: 0 });
    // Armor or a weapon that acid or rust left nothing of (docs/rulebook.md R226).
    for (const g of roll?.gives ?? []) if (g.what === "eaten" && g.gone && g.word) out.push({ personId: g.personId, who: g.who, things: [{ name: g.word, count: -1 }], copper: 0 });
  }
  // What was taken from something in a dungeon: the dungeon's own line is the change (docs/decisions.md Du13).
  for (const m of world.db.things<{ data: string | null }>("Message", "n.kind = 'dungeon' AND n.undone_at IS NULL AND n.data CONTAINS '\"goods\"'")) {
    const deed = parseJson<DungeonDeed>(m.data);
    if (deed?.do === "use" && deed.goods) out.push(deed.goods);
  }
  const offers = new Map(world.rules.open.list<OfferBody>(OFFER).map((e) => [e.id, e.body]));
  for (const a of world.rules.open.list<AnswerBody>(ANSWER)) {
    const offer = a.refId === null || !a.body.yes ? undefined : offers.get(a.refId);
    if (!offer || world.getMessage(offer.messageId)?.active_variant_id !== offer.variantId) continue;
    out.push({ personId: offer.personId, who: offer.who, ...(offer.way === "gets" ? offer.goods : lessGoods(offer.goods)) });
  }
  return out;
}

const packEntry = (world: WorldDb, personId: number) => world.rules.open.list<Goods>(PACK, { personId }).at(-1);

/** The sum of someone's pack before anything below nothing is cut off, or null for someone nothing was ever written down for. */
function packOf(world: WorldDb, personId: number, all: readonly GoodsChange[], book?: Rulebook): { base: Goods; sum: Goods } | null {
  const base = packEntry(world, personId)?.body ?? startingGoods(world, personId, book);
  const mine = all.filter((c) => c.personId === personId);
  if (noGoods(base) && mine.length === 0) return null;
  return { base, sum: sumGoods([base, ...mine]) };
}

/** What someone carries now. */
export function goodsOf(world: WorldDb, personId: number, book?: Rulebook): Goods {
  const pack = packOf(world, personId, changes(world), book);
  return pack ? heldGoods(pack.sum) : { things: [], copper: 0 };
}

/** Everyone whose pack the rule book keeps, with what is in it. Empty in a world that is not played by one. */
export function packs(world: WorldDb): Map<number, Goods> {
  const out = new Map<number, Goods>();
  if (getSetting(world).mode === "off") return out;
  const all = changes(world);
  for (const p of world.listPeople()) {
    const pack = packOf(world, p.id, all);
    if (pack) out.set(p.id, heldGoods(pack.sum));
  }
  return out;
}

/** What someone carries now, for a weapon that fires ammunition: the things, and whether anything was ever written down for them. */
export function packFor(world: WorldDb, personId: number, book?: Rulebook): Pack {
  const pack = packOf(world, personId, changes(world), book);
  return pack ? { kept: true, things: heldGoods(pack.sum).things } : { kept: false, things: [] };
}

/**
 * What someone carries now, for a spell that asks for a thing of theirs, or null for somebody whose belongings nobody
 * ever wrote down. What a story alone put in their hands is no list of what they have.
 */
export function packKept(world: WorldDb, personId: number): Goods | null {
  const pack = packOf(world, personId, changes(world));
  return pack && !noGoods(pack.base) ? heldGoods(pack.sum) : null;
}

/** What acid or rust does to one thing of somebody's (src/shared/rulebook-eaten.ts). One that falls apart goes from what they carry too, where it is written down there. */
export function eats(world: WorldDb, who: { id: number; name: string }, thing: string, on: readonly Given[], by: number, source: string): { says: string; given: Given } {
  const bit = bitten(who, thing, on, by, source);
  const listed = bit.gone && packFor(world, who.id).things.some((t) => thingKey(t.name) === thingKey(thing));
  return { says: bit.says, given: { ...bit.given, ...(listed ? { gone: true as const } : {}) } };
}

/** How often someone has used each thing that wears out, in any story of the world that still stands: a Healer's Kit has ten uses. */
export function kitsUsed(world: WorldDb, personId: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of world.db.things<{ data: string | null }>("Message", "n.kind = 'dice' AND n.undone_at IS NULL AND n.data CONTAINS '\"kit\"'")) {
    const use = parseJson<DiceRoll>(m.data)?.use;
    if (use?.kit && use.personId === personId) out[use.kit] = (out[use.kit] ?? 0) + 1;
  }
  return out;
}

// ---- ammunition gathered after a fight ---------------------------------------------------

/** A story's fights, shots and gatherings, oldest first. A new scene ends a fight, as it does everywhere. */
function shotLines(world: WorldDb, storyId: number): ShotLine[] {
  const lines: ShotLine[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") {
      lines.push({ type: "end" });
      continue;
    }
    if (m.kind !== "dice") continue;
    const roll = parseJson<DiceRoll>(m.data);
    if (roll?.fight?.type === "start") lines.push({ type: "start" });
    else if (roll?.fight?.type === "end" || (roll?.fight?.type === "leave" && roll.fight.over)) lines.push({ type: "end" });
    if (roll?.attack?.shot && !roll.attack.shotGone) lines.push({ type: "shot", personId: roll.attack.personId, thing: roll.attack.shot });
    for (const g of roll?.use ? (roll.gives ?? []) : []) {
      const s = g.what === "lays" ? spillOf(g.source) : undefined;
      // Oil that was poured out is nothing to pick up again (docs/rulebook.md R271).
      if (s && !s.plain) lines.push({ type: "laid", personId: g.by, thing: s.name, minutes: s.minutes ?? 0 });
    }
    if (roll?.goods?.gathered) lines.push({ type: "gathered", personId: roll.goods.personId });
  }
  return lines;
}

/** What one person can still gather of what they shot, the kinds half of which is nothing left out. */
const toGather = (lines: readonly ShotLine[], personId: number): Gather[] => gatherable(lines, personId).filter((g) => g.back > 0);

/**
 * Someone spends a minute after a fight gathering what they shot: half of each kind comes back, rounded down. It is a
 * line of the story, belongs to the next reply, and comes off with Undo.
 */
export function gatherShots(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  if (getSetting(world).mode === "off") throw new UserError("This world is not played by the rule book. It can be switched on on the world's Rule book page.", 409);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to do it in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = typeof r.personId === "number" ? world.getPerson(r.personId) : undefined;
  if (!person) throw new UserError("That person isn't in this world.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const list = toGather(shotLines(world, storyId), person.id);
  if (list.length === 0) throw new UserError(`${person.name} has nothing to gather. After a fight, half of what they shot in it can be found again, and what they laid on the ground, once.`, 409);
  const gains: Goods = { things: list.map((g) => ({ name: g.thing, count: g.back })), copper: 0 };
  within(sumGoods([goodsOf(world, person.id), gains]));
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, goods: { personId: person.id, who: person.name, ...gains, gathered: true } };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: gatherLine(person.name, list), data: roll });
  return roll;
}

function within(goods: Goods): Goods {
  if (goods.things.length > THINGS_MOST) throw new UserError(`Someone can carry ${THINGS_MOST} kinds of things at most here.`);
  if (goods.things.some((t) => t.count > COUNT_MOST) || goods.copper > COPPER_MOST) throw new UserError("That is more than anyone can carry.");
  return goods;
}

/**
 * Writes down everything someone carries, one thing to a line. What is kept
 * is the difference it makes to what was written before, so a change in a
 * story that is undone later is still given back.
 */
export function setGoods(world: WorldDb, personId: number, text: unknown): void {
  if (!world.getPerson(personId)) throw new UserError("That person isn't in this world.", 404);
  if (typeof text !== "string" || text.length > 10_000) throw new UserError("Write what they carry, one thing to a line.");
  const wanted = within(readGoods(text));
  const all = changes(world).filter((c) => c.personId === personId);
  const base = sumGoods([wanted, ...all.map(lessGoods)]);
  world.db.transaction(() => {
    const had = packEntry(world, personId);
    if (had) world.rules.open.setBody(had.id, base);
    else world.rules.open.add({ kind: PACK, personId, body: base });
  });
}

/** Something changes hands in a story by the player's own word. It is a line of the story, belongs to the next reply, and comes off with Undo. */
export function changeGoods(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  if (getSetting(world).mode === "off") throw new UserError("This world is not played by the rule book. It can be switched on on the world's Rule book page.", 409);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to do it in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = typeof r.personId === "number" ? world.getPerson(r.personId) : undefined;
  if (!person) throw new UserError("That person isn't in this world.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const read = (v: unknown): Goods => readGoods(typeof v === "string" ? v.slice(0, 1000) : "");
  const gains = read(r.gains);
  const loses = read(r.loses);
  if (noGoods(gains) && noGoods(loses)) throw new UserError("Say what it is: a silver key, 3 torches, 12 GP.");
  const held = goodsOf(world, person.id);
  const short = shortOf(sumGoods([held, gains]), loses);
  if (short) throw new UserError(`${person.name} does not have ${short}.`, 409);
  const sum = sumGoods([gains, lessGoods(loses)]);
  within(sumGoods([held, sum]));
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, goods: { personId: person.id, who: person.name, ...sum } };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: changeLine(person.name, gains, loses), data: roll });
  return roll;
}

// ---- the narrator says something changed hands ----------------------------------------

/**
 * Called with a reply's words as it is saved. What it says changed hands is
 * taken out of them and kept as a question for the player: nothing moves
 * until they answer. With the narrator not allowed to ask, the words come
 * back as they are.
 */
export function takeGoods(world: WorldDb, storyId: number, reply: { turnId: number; messageId: number; variantId: number; status: string; text: string }): string {
  const setting = getSetting(world);
  if (setting.mode === "off" || !setting.narratorAsks) return reply.text;
  if (reply.status !== "done" && reply.status !== "stopped") return reply.text;
  const kept = withoutGoodsTags(reply.text);
  if (kept === reply.text) return reply.text;
  // A reply that is nothing else would be left with no words.
  if (kept.trim() === "") return reply.text;
  const story = world.getStory(storyId);
  if (!story) return kept;
  const present = sceneIds(world, storyId).map((id) => world.getPerson(id)).filter((p) => p !== undefined);
  for (const said of readGoodsTags(reply.text)) {
    const named = said.who.toLowerCase();
    const who = named === "" ? world.getPerson(story.player_id) : present.find((p) => p.name.toLowerCase() === named || p.name.toLowerCase().split(/\s+/)[0] === named);
    // A name nobody here answers to is not guessed at.
    if (!who) continue;
    const body: OfferBody = { personId: who.id, who: who.name, way: said.way, goods: said.goods, messageId: reply.messageId, variantId: reply.variantId };
    world.rules.open.add({ kind: OFFER, storyId, turnId: reply.turnId, body });
  }
  return kept;
}

/** What the latest reply says changed hands and the player has not answered yet, oldest first. */
export function openGoods(world: WorldDb, storyId: number): GoodsOffer[] {
  const setting = getSetting(world);
  if (setting.mode === "off" || !setting.narratorAsks) return [];
  const turn = world.lastTurn(storyId);
  if (!turn) return [];
  const reply = world.turnMessages(turn.id).filter((m) => m.role === "narrator").at(-1);
  if (!reply) return [];
  return world.rules.open
    .list<OfferBody>(OFFER, { storyId, turnId: turn.id })
    .filter((e) => e.body.messageId === reply.id && e.body.variantId === reply.active_variant_id && world.getPerson(e.body.personId))
    .filter((e) => world.rules.open.list(ANSWER, { refId: e.id }).length === 0)
    .map((e) => ({ id: e.id, personId: e.body.personId, who: e.body.who, way: e.body.way, goods: e.body.goods }));
}

export function answerGoods(world: WorldDb, storyId: number, offerId: number, yes: boolean): void {
  const offer = openGoods(world, storyId).find((o) => o.id === offerId);
  if (!offer) throw new UserError("That is no longer waiting for an answer.", 409);
  // It goes with the reply it answers: undo that reply and this is forgotten with it.
  world.rules.open.add({ kind: ANSWER, storyId, refId: offerId, turnId: world.lastTurn(storyId)?.id ?? null, body: { yes } satisfies AnswerBody });
}

// ---- what the narrator is told -----------------------------------------------------------

const CARRIED = `What people carry
A block named <carried> before your reply lists what someone here has with them. It is the whole of it.
- Nobody uses, hands over or pays with something the block does not give them. If the player writes that they do, let them find it is not there.
- A dice line that says someone now carries something, or no longer has it, is settled.`;

const SAYING = `- When your reply has someone in that block, or the player's character, come to have something worth keeping, or give up, spend, lose or use up something they had, say so once more after the story, on a line of its own, in one of these two forms:

<gets who="Name">a silver key; 12 GP</gets>
<gives who="Name">2 torches; 5 SP</gives>

  The name is spelled exactly as in the cast. Put ";" between things. Coins are written as PP, GP, SP or CP, and only there: in the story they are gold, silver and copper. The app takes these lines out before the player reads the reply. Most replies need none: never write one for something only seen or offered, for clothes, a meal or scenery, or for a change a dice line already told you of. A line that asks for a roll still comes last of all.`;

/** The standing part. It changes only when the world's switch does. */
export function bookPartGoods(world: WorldDb): string {
  const setting = getSetting(world);
  if (setting.mode === "off") return "";
  return setting.narratorAsks ? `${CARRIED}\n${SAYING}` : CARRIED;
}

/** Things told for one person at most: the rest are counted. */
const TOLD_THINGS = 40;

/** What those here carry, for the reply about to be written. The player's character is always told of; anyone else only when something was written down for them. */
export function goodsLines(world: WorldDb, storyId: number): string {
  if (getSetting(world).mode === "off") return "";
  const story = world.getStory(storyId);
  if (!story) return "";
  const all = changes(world);
  const lines: string[] = [];
  for (const id of sceneIds(world, storyId)) {
    const person = world.getPerson(id);
    const pack = packOf(world, id, all);
    // Nobody ever wrote down what they carry, so there is nothing true to say about it.
    if (!person || !pack) continue;
    const held = heldGoods(pack.sum);
    const more = held.things.length - TOLD_THINGS;
    const things = { ...held, things: held.things.slice(0, TOLD_THINGS) };
    lines.push(`${person.name}: ${noGoods(held) ? "nothing worth naming, and no coins" : `${goodsWords(things, true)}${held.copper === 0 ? ". No coins" : ""}${more > 0 ? `. ${more} more small things` : ""}`}.`);
  }
  return lines.length > 0 ? `<carried>\n${lines.join("\n")}\n</carried>` : "";
}

// ---- what the screens are told -----------------------------------------------------------

/** The play view with what everyone in the scene carries on it, and what waits for an answer. */
export function withGoods(world: WorldDb, storyId: number, view: RulebookPlay | null): RulebookPlay | null {
  const story = world.getStory(storyId);
  if (!view || !story) return view;
  const all = changes(world);
  const shots = shotLines(world, storyId);
  const goods: GoodsView[] = [];
  for (const id of sceneIds(world, storyId)) {
    const person = world.getPerson(id);
    if (!person) continue;
    const pack = packOf(world, id, all);
    const gather = toGather(shots, id);
    goods.push({
      personId: id,
      name: person.name,
      own: id === story.player_id,
      ...(pack ? heldGoods(pack.sum) : { things: [], copper: 0 }),
      ...(pack ? { kept: true as const } : {}),
      ...(gather.length > 0 ? { gather } : {}),
    });
  }
  return { ...view, goods, goodsOffers: openGoods(world, storyId) };
}

export type { RawGoods };
