// A spell or a healing that happens in the story is really cast, by the
// player's character or by anybody the narrator plays (docs/rulebook.md R173).
//
// The narrator's reply ends at the call. Each call is kept with that version
// of the reply, the app does it with the code the Cast, Features and Hit
// Points screens use, and the narrator is asked again and writes what came of
// it (play.ts). What the book or a sheet does not allow is said in a line, so
// the story never waits for something that will not come. A fight has turns
// of its own: while one is on, nothing is done here.

import { readCalls, withoutSpellTags, type RawCall, type RawSpellCall } from "../../shared/rulebook-spell-call.ts";
import { thingKey } from "../../shared/rulebook-goods.ts";
import { isSpare } from "../../shared/rulebook-spare.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { AiTool } from "../ai/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { castAndStrike, castingView, castSpell, effectOf } from "./cast.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, changeHitPoints, rollCheckNow, sceneIds, standingIn } from "./full.ts";
import { changeGoods } from "./goods.ts";
import { spellNamed } from "./library.ts";
import { sleepless } from "../../shared/rulebook-played.ts";
import { getSetting, hasSheet, sheetOf } from "./light.ts";
import { doHarm, HARM_TOOL } from "./harm.ts";
import { BREAKS, listed, type RawRestCall } from "../../shared/rulebook-rest.ts";
import { endsAtNight, restView, takeRest, tooSoonAt } from "./rest.ts";
import { healsFor, POTIONS } from "./potions.ts";
import { useFeature, usesView } from "./uses.ts";
import { mustReach } from "./wards.ts";

const CALL = "book_spell_call";
const DONE = "book_spell_done";
const HANDS = "lay-on-hands";

type CallBody = RawCall & {
  messageId: number;
  variantId: number;
};

/** Whether a spell told in the story is the app's to cast: played the Full way, and no fight is on or has been since the last reply. */
export function castsHere(world: WorldDb, storyId: number): boolean {
  if (getSetting(world).mode !== "full" || fightNow(world, storyId)) return false;
  return !world.pendingEvents(storyId).some((m) => m.kind === "dice" && parseJson<DiceRoll>(m.data)?.fight);
}

export const SPELL_TOOL: AiTool = {
  name: "spell",
  description:
    "Casts spells and gives healing for people in the scene, on their own sheets: any spell, Lay On Hands, a potion of healing they carry, or first aid for someone dying. Call it whenever the player's character or anyone else casts or heals, right after writing the story up to that moment. The app casts at once and rolls what there is to roll. The result reaches you as <dice> lines, and you go on from them. This is the only way anyone is ever healed. When several people cast at the same time, give them all in one call. Never for a spell a <dice> line has settled, and never while a fight is on.",
  takes: {
    type: "object",
    properties: {
      spells: {
        type: "array",
        items: {
          type: "object",
          properties: {
            who: { type: "string", description: "Who casts or heals, spelled exactly as in the cast. Left out for the player's character." },
            name: { type: "string", description: "The spell by its name in the rule book, such as Cure Wounds; or Lay On Hands, Potion of Healing, First Aid." },
            at: { type: "array", items: { type: "string" }, description: "Whom it is for, spelled as in the cast. Someone who is in the story and not in the cast is named in the story's own words." },
            choice: { type: "string", description: "Only when the spell has its caster choose something, such as the word of a Command." },
          },
          required: ["name"],
        },
      },
    },
    required: ["spells"],
  },
};

export const REST_TOOL: AiTool = {
  name: "rest",
  description:
    "Gives people in the scene a rest: a night's sleep or an hour's quiet. Call it when they settle down to one, right after writing the story up to that moment. The app gives everybody what the rest brings them, moves the clock on by as much, and tells you in a <dice> line, and you go on from the far end of it. This is the only way anyone is ever rested. Never for a few minutes' pause, never for a rest a <dice> line has settled, and never while a fight is on.",
  takes: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["short", "long"], description: "short: about an hour. long: a night's rest." },
      who: { type: "array", items: { type: "string" }, description: "Who rests, spelled exactly as in the cast. Left out when everybody here does." },
      hour: { type: "string", description: "The hour it is in the story as they settle, as 24-hour HH:MM, when your reply has moved on from the hour you were given." },
      until: { type: "string", description: "Only for a night: the hour they get up at, as 24-hour HH:MM, when they sleep on for longer than eight hours." },
      broken: { type: "string", enum: [...BREAKS], description: "Only when the story has just broken the rest before its end: what broke it." },
      hours: { type: "number", description: "Only with broken: the hours they had rested by then." },
    },
    required: ["kind"],
  },
};

/** The three tools, in a world played the Full way. They stay the same while a fight is on, so that the prompt is read again at the cached price. */
export const spellTools = (world: WorldDb): AiTool[] => (getSetting(world).mode === "full" ? [SPELL_TOOL, HARM_TOOL, REST_TOOL] : []);

// ---- the call --------------------------------------------------------------------------

/** Takes the calls out of a finished reply and keeps them, tied to that version of it. Answers with the reply as it is saved. */
export function takeSpells(world: WorldDb, storyId: number, reply: { turnId: number; messageId: number; variantId: number; status: string; text: string }): string {
  if (getSetting(world).mode !== "full") return reply.text;
  if (reply.status !== "done" && reply.status !== "stopped") return reply.text;
  const kept = withoutSpellTags(reply.text);
  if (kept === reply.text) return reply.text;
  const calls = reply.status === "done" && castsHere(world, storyId) ? readCalls(reply.text) : [];
  for (const call of calls) {
    const body: CallBody = { ...call, messageId: reply.messageId, variantId: reply.variantId };
    world.rules.open.add({ kind: CALL, storyId, turnId: reply.turnId, body });
  }
  return kept.trim() === "" && calls.length === 0 ? reply.text : kept;
}

/**
 * The calls of the latest reply that have not been answered. One is answered
 * while a line made for it, or any line after that, still stands: taken back
 * with Undo, it waits again.
 */
function waiting(world: WorldDb, storyId: number): { id: number; body: CallBody }[] {
  if (!castsHere(world, storyId)) return [];
  const turn = world.lastTurn(storyId);
  if (!turn) return [];
  const reply = world.turnMessages(turn.id).filter((m) => m.role === "narrator").at(-1);
  if (!reply || reply.scene_id !== world.currentScene(storyId)?.id) return [];
  const newest = world.pendingEvents(storyId).at(-1)?.id ?? 0;
  return world.rules.open
    .list<CallBody>(CALL, { storyId, turnId: turn.id })
    .filter((e) => e.body.messageId === reply.id && e.body.variantId === reply.active_variant_id)
    .filter((e) => !world.rules.open.list<{ line: number }>(DONE, { refId: e.id }).some((d) => d.body.line <= newest))
    .map((e) => ({ id: e.id, body: e.body }));
}

export const spellsWait = (world: WorldDb, storyId: number): boolean => waiting(world, storyId).length > 0;

/** Whether a line since the last reply was made for one of its calls. */
export function spellsDone(world: WorldDb, storyId: number): boolean {
  const pending = world.pendingEvents(storyId).map((m) => m.id);
  return castFor(world, storyId, pending);
}

/** Whether what the narrator reads ends on a spell it called for. */
export function spellsSettledIn(world: WorldDb, storyId: number, history: { id: number; role: string }[]): boolean {
  const last = history.map((m) => m.role).lastIndexOf("narrator");
  return castFor(world, storyId, history.slice(last + 1).map((m) => m.id));
}

const castFor = (world: WorldDb, storyId: number, ids: number[]): boolean =>
  ids.length > 0 && world.rules.open.list<{ line: number }>(DONE, { storyId }).some((d) => ids.includes(d.body.line));

// ---- doing it --------------------------------------------------------------------------

/** Does everything the latest reply called for, in order. Answers whether there was anything. */
export function castCalled(world: WorldDb, storyId: number): boolean {
  const calls = waiting(world, storyId);
  for (const { id, body } of calls) {
    const before = world.pendingEvents(storyId).at(-1)?.id ?? 0;
    world.db.transaction(() => {
      try {
        world.db.transaction(() => ("rest" in body ? doRest(world, storyId, body) : "harm" in body ? doHarm(world, storyId, body, (name) => find(world, storyId, name), (text, shown) => say(world, storyId, text, shown)) : doCall(world, storyId, body)));
      } catch (err) {
        // What the book or a sheet does not allow is said, and the story goes on from that.
        if (!(err instanceof UserError)) throw err;
        if ("rest" in body) say(world, storyId, `Not rested. ${err.message} The hours have not gone by.`, `No rest. ${err.message}`);
        else if ("harm" in body) say(world, storyId, `No harm done by ${body.by}. ${err.message}`);
        else say(world, storyId, `Not cast: ${body.name}. ${err.message} ${NOTHING}`, notDone(body.name, err.message));
      }
      const line = world.pendingEvents(storyId).find((m) => m.id > before)?.id;
      if (line !== undefined) world.rules.open.add({ kind: DONE, storyId, refId: id, turnId: world.lastTurn(storyId)?.id ?? null, body: { line } });
    });
  }
  return calls.length > 0;
}

/**
 * Time passes for the dying as the player goes on: one Death Saving Throw each (docs/rulebook.md R175). Not for whoever
 * went down since the player's latest line: they have had none yet in which to help them.
 */
export function dyingRoll(world: WorldDb, storyId: number): void {
  if (!castsHere(world, storyId)) return;
  // The reply to the latest line of the player's own: one the app asked for, to go on from a roll or a casting, gave them no say.
  const all = world.listMessages(storyId);
  const called = (m: (typeof all)[number]): boolean => m.kind === "dice" && (castFor(world, storyId, [m.id]) || typeof parseJson<DiceRoll>(m.data)?.check?.askId === "number");
  const told = all.findLast((m) => {
    if (m.role !== "narrator" || m.turn_id === null) return false;
    const turn = world.turnMessages(m.turn_id);
    return turn.some((x) => x.role === "player") || !turn.some(called);
  });
  if (!told) return;
  const then = bookEvents(world, storyId, told.id);
  const thrown = new Set(world.pendingEvents(storyId).flatMap((m) => {
    const book = m.kind === "dice" ? parseJson<DiceRoll>(m.data)?.book : undefined;
    return book?.type === "death-save" ? [book.personId] : [];
  }));
  for (const id of sceneIds(world, storyId)) {
    if (thrown.has(id) || standingIn(world, storyId, id, then).standing.state !== "dying" || standingIn(world, storyId, id).standing.state !== "dying") continue;
    changeHitPoints(world, storyId, { personId: id, action: "death-save" }, { writing: false });
  }
}

const NOTHING = "Nobody is healed and nothing comes of it.";

const notDone = (name: string, why: string): string => `Not ${spellNamed(name) ? "cast" : "done"}: ${name}. ${why}`;

/** What a spell or a healing did for people nobody counts, as the player reads it. */
function cameOf(what: string, whom: string): string {
  const are = whom.includes(" and ") ? "are" : "is";
  const names = `${whom[0]?.toUpperCase() ?? ""}${whom.slice(1)}`;
  if (isSpare(what)) return `${names} ${are} no longer dying.`;
  const entry = spellNamed(what);
  return POTIONS[thingKey(what)] || (entry && effectOf(entry)?.heal) ? `${names} ${are} healed.` : `${what} is cast at ${whom}.`;
}

/**
 * The line as the player reads it: never what it tells the narrator to do. Lines kept before that was told apart
 * hold both in one, and are cut here.
 */
export function plainLine(text: string, dice: DiceRoll | null): string {
  if (!dice?.words) return text;
  if (dice.shown !== undefined) return dice.shown;
  const for_ = /^(.+?) is for (.+?)(?: too)?, of whom no count is kept\. /.exec(text);
  if (for_) return cameOf(for_[1]!, for_[2]!);
  const not = /^Not cast: (.+?)\. (.+) Nobody is healed and nothing comes of it\.$/s.exec(text);
  if (not) return notDone(not[1]!, not[2]!);
  return text.replace(/^Spell\. /, "").replace(/ (?:No sheet is kept of .+|No count is kept of them: .+)$/s, "");
}

/** A line of the app's own words, with no die thrown for it. `shown` is what the player reads, where the line tells the narrator more. */
function say(world: WorldDb, storyId: number, text: string, shown?: string): void {
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, words: true, ...(shown ? { shown } : {}) };
  world.addMessage({ storyId, sceneId: world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text, data });
}

interface Someone {
  id: number;
  name: string;
}

const key = (name: string): string => name.toLowerCase().replace(/[’']/g, "'").trim();

/** Someone in the scene by the name the narrator gives, whole or the first word of it. */
function find(world: WorldDb, storyId: number, name: string): Someone | undefined {
  const here = sceneIds(world, storyId).flatMap((id) => world.getPerson(id) ?? []);
  const wanted = key(name);
  return here.find((p) => key(p.name) === wanted) ?? here.find((p) => key(p.name).split(/\s+/)[0] === wanted) ?? here.find((p) => key(p.name).split(/\s+/)[0] === wanted.split(/\s+/)[0]);
}

function doCall(world: WorldDb, storyId: number, call: RawSpellCall): void {
  const opts = { writing: false };
  const own = world.getStory(storyId)!.player_id;
  const caster: Someone | undefined = call.who ? find(world, storyId, call.who) : world.getPerson(own);
  const who = caster?.name ?? call.who;
  const known: Someone[] = [];
  /** Those the app keeps no Hit Points for: they are in the story's words and nowhere else. */
  const others: string[] = [];
  for (const name of call.at) {
    const self = /^(?:self|(?:him|her|them|my)sel(?:f|ves))$/i.test(name) ? caster : undefined;
    const person = self ?? find(world, storyId, name);
    if (!person) others.push(name);
    else if (!known.some((k) => k.id === person.id)) known.push(person);
  }
  const beyond = (what: string): void => {
    if (others.length > 0) say(world, storyId, `${what} is for ${others.join(" and ")}${known.length > others.filter((n) => known.some((k) => k.name === n)).length ? " too" : ""}, of whom no count is kept. It works on them as its own words say: write it so.`, cameOf(what, others.join(" and ")));
  };
  const counts = (id: number): boolean => hasSheet(world, id) || bookEvents(world, storyId).some((e) => e.personId === id);
  const thing = thingKey(call.name);

  if (/^first aid$/i.test(call.name)) {
    if (!caster) throw new UserError(`${who} is not in the scene.`);
    // Whoever nobody ever counted is as badly off as the story says, sheet or none.
    const one = known.find((t) => counts(t.id));
    const told = one?.name ?? known[0]?.name ?? others[0];
    if (!told) throw new UserError("Nobody was named for it.");
    if (one && standingIn(world, storyId, one.id).standing.state !== "dying") throw new UserError(`${one.name} is not dying, and first aid restores no strength.`);
    if (one) mustReach(world, storyId, caster, one);
    // rules-glossary/rules-definitions/help-action: "Stabilize a creature": a DC 10 Wisdom (Medicine) check.
    const roll = rollCheckNow(world, storyId, { personId: caster.id, kind: "check", ability: "wis", skill: "medicine", dc: 10, label: `first aid for ${told}` }, { writing: false, settles: true });
    if (one && roll.check?.success) changeHitPoints(world, storyId, { personId: one.id, action: "aid" }, opts);
    return;
  }

  const potion = POTIONS[thing];
  if (potion) {
    const drinker = known[0] ?? (others.length === 0 ? caster : undefined);
    if (!caster) throw new UserError(`${who} is not in the scene.`);
    if (drinker && standingIn(world, storyId, drinker.id).standing.state === "dead") throw new UserError(`${drinker.name} is past the help of a potion.`);
    if (drinker) mustReach(world, storyId, caster, drinker);
    // The thing is given up first: someone who does not carry one cannot give it.
    changeGoods(world, storyId, { personId: caster.id, loses: call.name }, opts);
    if (drinker) changeHitPoints(world, storyId, { personId: drinker.id, action: "heal", amount: healsFor(world, storyId, drinker.id, potion) }, opts);
    return beyond(call.name);
  }

  if (/^lay(?:ing)?[ -]on[ -](?:of[ -])?hands$/i.test(call.name)) {
    if (!caster) throw new UserError(`${who} is not in the scene.`);
    const one = known[0] ?? (others.length === 0 ? caster : undefined);
    const pool = handsLeft(world, storyId, caster.id);
    if (pool === undefined) throw new UserError(`${who} has no Lay On Hands.`);
    if (pool < 1) throw new UserError(`${who} has nothing left to give before a long rest.`);
    if (!one) {
      // No count is kept of whom it is for, so nothing says how much they lack: 5 points mend an ordinary person whole.
      const by = Math.min(5, pool);
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use: { personId: caster.id, who, action: HANDS, name: "Lay On Hands", spent: [{ id: HANDS, by }], notes: [`${by} from the pool, ${pool - by} left in it.`] } };
      world.addMessage({ storyId, sceneId: world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: `Class feature. ${who} lays their hands on ${others[0]}, who is healed by it.`, data });
      return;
    }
    const { standing, max } = standingIn(world, storyId, one.id);
    if (standing.hp >= max) throw new UserError(`${one.name} is not hurt.`);
    useFeature(world, storyId, { personId: caster.id, action: HANDS, target: one.id, amount: Math.min(pool, max - standing.hp) }, opts);
    return;
  }

  const entry = spellNamed(call.name);
  if (!entry) throw new UserError(`There is no spell of that name.`);
  // Somebody the app has no sheet of casts what the story says they can. What it heals is still thrown and counted.
  if (!caster || !sheetOf(world, caster.id).casting) {
    if (caster && hasSheet(world, caster.id)) throw new UserError(`${who} casts no spells.`);
    const heal = effectOf(entry)?.heal;
    if (heal) for (const t of known) changeHitPoints(world, storyId, { personId: t.id, action: "heal", amount: Math.max(1, healsFor(world, storyId, t.id, heal, heal.sides)) }, opts);
    if (!heal || known.length === 0 || others.length > 0) say(world, storyId, `Spell. ${who} casts ${entry.name}${call.at.length > 0 ? ` at ${call.at.join(" and ")}` : ""}. No sheet is kept of ${who}: it does what its own words say.`, `${who} casts ${entry.name}${call.at.length > 0 ? ` at ${call.at.join(" and ")}` : ""}.`);
    return;
  }
  // Someone with no sheet and nothing done to them stands unhurt only because nobody ever counted: the story knows better.
  const counted = isSpare(entry.name) ? known.filter((t) => counts(t.id)) : known;
  for (const t of known) if (!counted.includes(t)) others.push(t.name);
  const request = { personId: caster.id, spell: entry.name, ...(call.choice ? { choice: call.choice } : {}) };
  if (counted.length > 0 || others.length === 0) castAndStrike(world, storyId, { ...request, targets: counted.map((t) => t.id), ...freely(world, storyId, caster.id, entry.name, counted.every((t) => t.id === caster.id) && others.length === 0) }, opts);
  else if (castingView(world, storyId).some((c) => c.personId === caster.id && c.spells.some((s) => s.name === entry.name && s.onSelf))) throw new UserError(`${who} casts ${entry.name} on nobody but themselves.`);
  else castSpell(world, storyId, { ...request, targets: [], plain: true, ...freely(world, storyId, caster.id, entry.name) }, opts);
  beyond(entry.name);
}

/**
 * A rest for whoever the narrator names, or everybody here. Each is healed with as many of their Hit Point Dice as it
 * takes and no more, and those who cannot rest are said, so that the others still can.
 */
function doRest(world: WorldDb, storyId: number, call: RawRestCall): void {
  const here = restView(world, storyId);
  const named = call.who.flatMap((name) => (/^(?:everyone|everybody|all|all of them)$/i.test(name) ? here.map((p) => p.personId) : (find(world, storyId, name)?.id ?? [])));
  if (call.who.length > 0 && named.length === 0) throw new UserError(`${call.who.join(" and ")} is not among the people here.`);
  const asked = call.who.length > 0 ? here.filter((p) => named.includes(p.personId)) : here;
  const off = new Map<number, string>();
  const late = new Set<number>();
  for (const p of asked) if (p.why) off.set(p.personId, p.why);
  // Nobody who lies down for the night at dusk means to get up at one. Elves by themselves are done when they are done.
  const until = call.until ?? (call.kind === "long" && !asked.every((p) => sleepless(sheetOf(world, p.personId))) && endsAtNight(world, storyId, call.hour) ? "06:00" : "");
  const take = (people: typeof asked): DiceRoll =>
    takeRest(world, storyId, { kind: call.kind, hour: call.hour, ...(until ? { until } : {}), ...(call.broken ? { broken: call.broken, hours: call.hours ?? 0 } : {}), people: people.map((p) => ({ personId: p.personId, dice: p.hitDice?.left ?? 0 })) }, { writing: false });
  // The hour the narrator gives can be later than the clock: who has waited long enough is asked at that hour.
  if (call.kind === "long") for (const p of asked) if (!off.has(p.personId)) {
    const why = tooSoonAt(world, storyId, p.personId, call.hour);
    if (why) {
      off.set(p.personId, why);
      late.add(p.personId);
    }
  }
  const able = asked.filter((p) => !off.has(p.personId));
  // Said once for all of them where only the name differs.
  const same = new Map<string, string[]>();
  for (const p of asked) {
    const why = off.get(p.personId);
    if (!why) continue;
    const key = late.has(p.personId) ? why.slice(p.name.length) : why;
    same.set(key, [...(same.get(key) ?? []), p.name]);
  }
  const whys = [...same].map(([why, names]) => (why.startsWith(" ") ? `${listed(names)}${why}` : why));
  if (able.length === 0) throw new UserError(whys.join(" ") || "Nobody is here to rest.");
  for (const why of whys) say(world, storyId, `${why} This rest does nothing for them.`, why);
  take(able);
}

/** A casting that costs no spell slot is taken before one that does. */
function freely(world: WorldDb, storyId: number, personId: number, spell: string, onSelf = false): { free?: true } {
  const view = castingView(world, storyId).find((c) => c.personId === personId)?.spells.find((s) => s.name === spell);
  return view && (view.free ?? 0) > 0 && (!view.freeBy?.shared || (onSelf && view.freeBy.self)) ? { free: true } : {};
}

/** What is left of somebody's Lay On Hands, or nothing when they have none. */
function handsLeft(world: WorldDb, storyId: number, personId: number): number | undefined {
  return usesView(world, storyId)
    .find((u) => u.personId === personId)
    ?.counted.find((r) => r.id === HANDS)?.left;
}

// ---- the last word on it before a reply ------------------------------------------------

/**
 * The last thing the narrator reads about spells, for this reply only: who
 * can cast what now, and that nothing of it happens without the call.
 */
export function spellReminder(world: WorldDb, storyId: number, settled: boolean): string {
  if (!castsHere(world, storyId)) return "";
  const uses = usesView(world, storyId);
  const able = castingView(world, storyId).flatMap((c) => {
    const can = c.spells.filter((s) => s.how === "cantrip" || s.how === "will" || (s.how === "day" ? s.left > 0 : (s.free ?? 0) > 0 || c.slots.some((x) => x.left > 0 && x.level >= s.level))).map((s) => s.name);
    if ((uses.find((u) => u.personId === c.personId)?.counted.find((r) => r.id === HANDS)?.left ?? 0) > 0) can.push("Lay On Hands");
    return can.length > 0 && standingIn(world, storyId, c.personId).standing.state === "up" ? [`- ${c.name}: ${can.join(", ")}.`] : [];
  });
  const list = able.length > 0 ? ` Who can cast what now, with everything else beyond them until they have rested:\n${able.join("\n")}` : "";
  if (settled) return `The newest <dice> lines settle what was cast, what harm was done, and what rest was had. Write what comes of it, as it came out, and do not call for it again.${list}`;
  return `Nobody is healed and no spell works until it is called for. If the player's line has a spell cast or someone healed, or anyone here casts or heals now, stop where it is done and call for it in this very reply. A healing the story has already begun, with no <dice> line that settled it, is called for now and not begun again. Nobody is hurt until it is called for either: when a fall, a trap, fire, falling stone or the like reaches anyone here now, stop where it does and call for the harm in this very reply. And nobody is rested until it is called for: when the player's line has people sleep, make camp or stop for an hour, or they have been settling down to it already, write them settled and call for the rest in this very reply, without putting it off.${list}`;
}
