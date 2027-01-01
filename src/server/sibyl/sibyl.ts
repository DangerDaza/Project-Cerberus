// Sibyl at work: the talk with her, the asking, keeping what the player
// picked, and taking it back.
//
// She is asked only when the player sends her something. The asking goes on
// by itself on the server, and the screen looks in on it, so that a phone
// that is put away in the middle finds the answer when it comes back. Her
// answer is only ever written into the talk: `keep` is the one place that
// writes to the world.

import { SIBYL_LIMITS, type SibylJob, type SibylTurn, type SibylUndone, type SibylView } from "../../shared/sibyl.ts";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { ConnectionRow } from "../db/appdb.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { parseJson } from "../db/worlddb.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import { AiError } from "../ai/types.ts";
import { UserError } from "../errors.ts";
import type { Lore } from "../lore/lore.ts";
import { loreOf } from "../lore/loredb.ts";
import { logAs } from "../promptlog.ts";
import { buildSibylPrompt, lookUp, readSibyl, worldText, type SibylAnswer } from "./asking.ts";
import { cardsFrom, editCard, folkOf, inKeepingOrder, keepCard, namesNow, open, tellCard, viewCard, type StoredCard } from "./changes.ts";
import { findFolk } from "./folk.ts";
import { backSettings, getSetting, PARTS, putSetting, settingClashes, settingsText, type SettingCopies } from "./settings.ts";
import { clashesOf, copiesOf, entriesOf, takeBack, type Copies } from "./takeback.ts";

interface StoredTurn {
  id: number;
  from: "you" | "sibyl";
  text: string;
  cards: StoredCard[];
  refused: string[];
  trouble: string;
  /** Parts of Settings she pointed to. Left out in a talk from before she could. */
  parts?: string[];
}

interface StoredLot {
  id: number;
  cards: string[];
  undone: boolean;
  before: Copies | null;
  after: Copies | null;
  /** The settings it changed, as they were and as they were set. */
  settings?: { before: SettingCopies; after: SettingCopies };
}

interface Talk {
  next: number;
  turns: StoredTurn[];
}

const TALK = "sibyl.talk";
const LOTS = "sibyl.lots";

/** How much of the talk she is told again with each question. */
const TOLD_TURNS = 16;

const STOPPED = "You stopped it before she answered.";
const CUT_OFF = "Cerberus was closed before she answered.";

const talkOf = (world: WorldDb): Talk => parseJson<Talk>(world.getMeta(TALK) || null) ?? { next: 1, turns: [] };
const lotsOf = (world: WorldDb): StoredLot[] => parseJson<StoredLot[]>(world.getMeta(LOTS) || null) ?? [];
const allCards = (talk: Talk): StoredCard[] => talk.turns.flatMap((t) => t.cards);

/** The connection and model Sibyl answers with. She goes by the narrator's unless she was given her own. */
export function sibylAi(app: AppDb): { row: ConnectionRow | null; model: string; job: SibylJob } {
  const job = app.getSibyl();
  const narrator = app.getNarrator();
  const connectionId = job.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? null : (app.getConnection(connectionId) ?? null);
  return { row, model: row ? resolveModel(row, job.model.trim() || (connectionId === narrator.connectionId ? narrator.model : "")) : "", job };
}

export class Sibyl {
  private readonly app: AppDb;
  private readonly lore: Lore;
  private readonly asking = new Map<string, { abort: AbortController; done: Promise<void> }>();

  constructor(app: AppDb, lore: Lore) {
    this.app = app;
    this.lore = lore;
  }

  view(world: WorldDb): SibylView {
    const talk = talkOf(world);
    const lots = lotsOf(world);
    const cards = allCards(talk);
    const now = namesNow(world, this.app);
    const busy = this.asking.has(world.id);
    return {
      world: { id: world.id, name: world.getMeta("name") || world.id },
      turns: talk.turns.map(
        (t, i): SibylTurn => ({
          id: t.id,
          from: t.from,
          text: t.text,
          cards: t.cards.map((c) => viewCard(world, c, cards, now)),
          refused: t.refused,
          parts: t.parts ?? [],
          // A lot can hold a book of an earlier answer with entries of a later one: it stands under the last of them.
          lots: lots.filter((l) => talk.turns.findLast((x) => x.cards.some((c) => l.cards.includes(c.id))) === t).map((l) => ({ id: l.id, cards: l.cards, state: l.undone ? "undone" : l.before ? "kept" : "old" })),
          // Asked, and nobody at work on it: the app went away in the middle.
          trouble: t.trouble || (t.from === "you" && i === talk.turns.length - 1 && !busy ? CUT_OFF : ""),
        }),
      ),
      busy,
      ready: sibylAi(this.app).row !== null,
      people: withoutEnemies(world.listPeople()).map((p) => ({ id: p.id, name: p.name })),
    };
  }

  private save(world: WorldDb, talk: Talk): void {
    world.setMeta(TALK, JSON.stringify({ ...talk, turns: talk.turns.slice(-SIBYL_LIMITS.turns) }));
  }

  // ---- asking ------------------------------------------------------------------------

  /** Asks her something. The answer comes into the talk by itself; `settled` waits for it. */
  ask(world: WorldDb, raw: unknown): void {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) throw new UserError("Say what you would like first.");
    if (text.length > SIBYL_LIMITS.ask) throw new UserError(`That is too long for one go. Keep it under ${SIBYL_LIMITS.ask} letters.`);
    this.begin(world, (talk) => {
      talk.turns.push({ id: talk.next++, from: "you", text, cards: [], refused: [], trouble: "" });
    });
  }

  /** The last thing said once more, after it went wrong. */
  again(world: WorldDb): void {
    this.begin(world, (talk) => {
      const last = talk.turns.at(-1);
      if (last?.from !== "you") throw new UserError("There is nothing to ask again.", 409);
      last.trouble = "";
    });
  }

  private begin(world: WorldDb, change: (talk: Talk) => void): void {
    if (this.asking.has(world.id)) throw new UserError("She is still on the last thing you asked. Wait for it, or stop it.", 409);
    const ai = sibylAi(this.app);
    if (!ai.row) throw new UserError("No AI is set up for Sibyl. Connect one in Settings.", 409);
    const talk = talkOf(world);
    change(talk);
    this.save(world, talk);
    const abort = new AbortController();
    const done = this.answer(world, { row: ai.row, model: ai.model, job: ai.job }, abort.signal)
      .catch((err: unknown) => this.trouble(world, abort.signal.aborted ? STOPPED : err))
      .finally(() => this.asking.delete(world.id));
    this.asking.set(world.id, { abort, done });
  }

  /** Written under what was asked, so that it can be asked again. */
  private trouble(world: WorldDb, err: unknown): void {
    let words = "Something went wrong inside Cerberus, and she did not answer.";
    if (typeof err === "string") words = err;
    else if (err instanceof UserError) words = err.message;
    else if (err instanceof AiError) words = [err.failure.title, err.failure.detail].filter(Boolean).join(" ");
    else console.error("Sibyl could not answer.", err);
    try {
      const talk = talkOf(world);
      const last = talk.turns.at(-1);
      if (last?.from === "you") last.trouble = words;
      this.save(world, talk);
    } catch {
      // The world was closed or deleted meanwhile: there is nobody to tell.
    }
  }

  private async answer(world: WorldDb, ai: { row: ConnectionRow; model: string; job: SibylJob }, signal: AbortSignal): Promise<void> {
    const talk = talkOf(world);
    const asked = talk.turns.at(-1)!;
    const cards = allCards(talk);
    const now = namesNow(world, this.app);
    const before = talk.turns
      .slice(0, -1)
      .slice(-TOLD_TURNS)
      .map((t) => [`${t.from === "you" ? "They said" : "You said"}: ${t.text}`, ...t.cards.map((c) => tellCard(viewCard(world, c, cards, now)))].join("\n"))
      .join("\n\n");
    const ask = { world: `${worldText(world)}\n\n${settingsText({ app: this.app, world })}`, before, now: asked.text };
    const looked: { answer: string; shown: string }[] = [];
    let unread = 0;
    for (;;) {
      const last = looked.length >= SIBYL_LIMITS.looks;
      const result = await makeConnector(ai.row).stream({ prompt: buildSibylPrompt(ask, looked, last), model: ai.model, effort: ai.job.effort, maxTokens: null, signal, options: aiOptions("sibyl"), ...logAs(world, null, "sibyl") }, () => {});
      const cost = estimateCostUsd(result.model || ai.model, result.usage);
      if (cost) this.app.addCost(cost);
      if (signal.aborted) throw new UserError(STOPPED);
      if (result.problem === "refusal") throw new UserError("The AI declined to answer this.");
      if (result.problem === "cut_off") throw new UserError("Her answer was too long and was cut off, so nothing of it was used. Ask for less in one go.");
      const answer = readSibyl(result.text);
      if (!answer) {
        // A slip in the form happens. Once more, and then it is said.
        if (++unread > 1) throw new UserError("She answered in a form that could not be read. Nothing was changed. Ask again.");
        looked.push({ answer: result.text.trim() || "(nothing)", shown: "That could not be read. Write the same answer again as one whole JSON object, and nothing else." });
        continue;
      }
      if (answer.look.length > 0 && answer.changes.length === 0 && !last) {
        looked.push({ answer: result.text, shown: lookUp(world, answer.look) });
        continue;
      }
      this.write(world, answer);
      return;
    }
  }

  private write(world: WorldDb, { say, changes, show }: SibylAnswer): void {
    // Read again: cards may have been kept or passed over while she was thinking.
    const talk = talkOf(world);
    const turn: StoredTurn = { id: talk.next++, from: "sibyl", text: say, cards: [], refused: [], trouble: "", parts: PARTS.map(([id]) => id).filter((id) => show.includes(id)) };
    const made = cardsFrom(world, changes, allCards(talk), () => `c${talk.next++}`, this.app);
    for (const t of talk.turns) for (const c of t.cards) if (made.replaced.includes(c.id)) c.state = "replaced";
    turn.cards = made.cards;
    turn.refused = made.refused;
    if (!turn.text) turn.text = made.cards.length > 0 ? "Here is what I suggest." : "I have nothing to suggest for that.";
    talk.turns.push(turn);
    this.save(world, talk);
  }

  stop(world: WorldDb): void {
    this.asking.get(world.id)?.abort.abort();
  }

  stopAll(): void {
    for (const a of this.asking.values()) a.abort.abort();
  }

  async settled(world: WorldDb): Promise<void> {
    await this.asking.get(world.id)?.done;
  }

  // ---- what the player does with her cards -----------------------------------------------

  private picked(talk: Talk, ids: readonly string[]): StoredCard[] {
    const cards = allCards(talk);
    return ids.map((id) => {
      const card = cards.find((c) => c.id === id);
      if (!card) throw new UserError("That card is no longer here.", 404);
      return card;
    });
  }

  edit(world: WorldDb, id: string, raw: unknown): void {
    const talk = talkOf(world);
    editCard({ app: this.app, world }, this.picked(talk, [id])[0]!, raw);
    this.save(world, talk);
  }

  /** The player wants none of these, or wants one back among those that wait. */
  pass(world: WorldDb, ids: readonly string[], back: boolean): void {
    const talk = talkOf(world);
    for (const card of this.picked(talk, ids)) {
      if (back && card.state === "passed") card.state = "waiting";
      else if (!back && open(card)) card.state = "passed";
    }
    this.save(world, talk);
  }

  /** Puts what the player picked into the world: all of it, or when something in it can't be, none. */
  keep(world: WorldDb, raw: readonly { id: string; stamp?: string }[]): void {
    if (raw.length === 0) throw new UserError("Nothing was picked to keep.");
    const talk = talkOf(world);
    const lots = lotsOf(world);
    const cards = allCards(talk);
    const order = inKeepingOrder(this.picked(talk, [...new Set(raw.map((r) => r.id))]), cards);
    const now = namesNow(world, this.app);
    const home = { app: this.app, world };
    const changed = order.flatMap((c) => (c.setting ? [c.setting.id] : []));
    const copySettings = (): SettingCopies => Object.fromEntries(changed.map((id) => [id, getSetting(home, id)]));
    const settings = copySettings();
    const write = (): void => world.db.transaction(() => {
      const books = new Set<number>();
      const entries = new Set<number>();
      const folk = { person: new Set<number>(), place: new Set<number>() };
      for (const c of order) {
        if (c.kind === "change_book" || c.kind === "delete_book") books.add(c.book!.id);
        if (c.kind === "delete_book") for (const id of entriesOf(world, c.book!.id)) entries.add(id);
        if (c.kind === "change_entry" || c.kind === "delete_entry") entries.add(c.entry!.id);
        const kind = folkOf(c.kind);
        if (kind && !c.kind.startsWith("make")) folk[kind].add(c.folk!.id);
      }
      const before = copiesOf(world, { books, entries, ...folk });
      for (const c of order) keepCard(world, c, cards, raw.find((r) => r.id === c.id)?.stamp, now);
      for (const c of order) {
        if (c.kind === "make_book") {
          books.add(c.book!.id);
          before.books[c.book!.id] = null;
        }
        if (c.kind === "make_entry") {
          entries.add(c.entry!.id);
          before.entries[c.entry!.id] = null;
        }
        const kind = folkOf(c.kind);
        if (kind && c.kind.startsWith("make")) {
          folk[kind].add(c.folk!.id);
          before[kind]![c.folk!.id] = null;
        }
      }
      lots.push({ id: (lots.at(-1)?.id ?? 0) + 1, cards: order.map((c) => c.id), undone: false, before, after: copiesOf(world, { books, entries, ...folk }), ...(changed.length > 0 ? { settings: { before: settings, after: copySettings() } } : {}) });
      // The oldest copies go once there are many, and what they were of can no longer be taken back.
      for (const l of lots.slice(0, -SIBYL_LIMITS.lots)) l.before = l.after = null;
      this.save(world, talk);
      world.setMeta(LOTS, JSON.stringify(lots));
    });
    try {
      write();
    } catch (err) {
      // The world puts itself back. What is kept outside it is put back here.
      for (const [id, was] of Object.entries(settings)) putSetting(home, id, was);
      throw err;
    }
    this.lore.warm(world);
  }

  /**
   * Takes one lot back. Where something in it was changed by hand since,
   * nothing happens until `changed` says what to do with that.
   */
  undo(world: WorldDb, lotId: number, changed: "ask" | "back" | "leave"): SibylUndone {
    const talk = talkOf(world);
    const lots = lotsOf(world);
    const lot = lots.find((l) => l.id === lotId);
    if (!lot || lot.undone) throw new UserError("That was already taken back.", 409);
    if (!lot.before || !lot.after) throw new UserError("That is too long ago to be taken back.", 409);
    const home = { app: this.app, world };
    const clashes = [...clashesOf(world, lot.before, lot.after), ...(lot.settings ? settingClashes(home, lot.settings.before, lot.settings.after) : [])];
    if (clashes.length > 0 && changed === "ask") return { view: this.view(world), clashes, left: [] };
    const { before, after } = lot;
    let left: string[] = [];
    world.db.transaction(() => {
      const done = takeBack(world, before, after, changed === "leave");
      left = done.left;
      lot.undone = true;
      lot.before = lot.after = null;
      for (const c of allCards(talk)) {
        if (lot.cards.includes(c.id) && c.state === "kept") c.state = "undone";
        // Something that came back under another number is still what its cards are about.
        if (c.book && done.moved.books.has(c.book.id)) c.book.id = done.moved.books.get(c.book.id)!;
        if (c.entry && done.moved.entries.has(c.entry.id)) c.entry.id = done.moved.entries.get(c.entry.id)!;
      }
      // What was left in the world is still kept.
      const lore = loreOf(world);
      for (const c of allCards(talk)) if (lot.cards.includes(c.id) && ((folkOf(c.kind) && c.kind.startsWith("make") && c.folk && findFolk(world, folkOf(c.kind)!, c.folk.id)) || (c.kind === "make_book" && c.book && lore.getBook(c.book.id)) || (c.kind === "make_entry" && c.entry && lore.getEntry(c.entry.id)))) c.state = "kept";
      if (lot.settings) left.push(...backSettings(home, lot.settings.before, lot.settings.after, changed === "leave"));
      delete lot.settings;
      this.save(world, talk);
      world.setMeta(LOTS, JSON.stringify(lots));
    });
    this.lore.warm(world);
    return { view: this.view(world), clashes: [], left };
  }

  /** A new talk. What was kept stays in the world, and can no longer be taken back from here. */
  clear(world: WorldDb): void {
    if (this.asking.has(world.id)) throw new UserError("She is still on the last thing you asked. Wait for it, or stop it.", 409);
    // Numbers go on from where they were, so that an old card is never taken for a new one.
    this.save(world, { next: talkOf(world).next, turns: [] });
    world.setMeta(LOTS, "");
  }
}
