// Plays a story from a script and reports what the world remembered.
//
// The script plants facts in its early scenes and asks about each one later.
// For every question two things are measured:
//
//   reached   whether the planted fact was in front of the narrator when the
//             question was asked. Costs nothing to check and needs no AI.
//   answered  whether the narrator's reply got it right. Only means something
//             with a real AI behind the narrator.
//
// It also checks the promises memory makes: every note quotes words that are
// really in its message, a fact that was replaced is marked as ended, and
// Undo takes a reply's notes back with it.
//
// And the promises quests make: every debt, promise and goal the script plants
// is listed as a quest; each one the script finishes raises the question, with
// a line that is really in that turn; nothing is closed before the script says
// yes; and a plain fact that changes, such as where a van is parked, never asks.

import type { PersonInput, PlaceInput, Quest, QuestEnd, QuestKind, WorldInput } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import { containsQuote } from "../memory/words.ts";
import { nameWords, sameMatter } from "../rules/quests.ts";
import type { Play } from "../play.ts";

export interface ScriptFact {
  /** The sentence the player writes to establish it. */
  plant: string;
  /** What the player writes later to ask about it. Null for a fact that gets replaced. */
  ask: string | null;
  /** Word groups: a right answer uses at least one word from every group. */
  expect: string[][];
  kind: "date" | "death" | "other";
  /** Words that would contradict it. */
  forbid: string[];
  /** Set when it is a debt, a promise or a goal, which must be listed as a quest. */
  quest?: QuestKind;
}

export interface ScriptTurn {
  say: string;
  plants?: string[];
  asks?: string;
  /** Facts this turn makes untrue. */
  replaces?: string[];
  /** Extra words for the scripted stand-in, which cannot work out by itself that a fact has ended. */
  standInAlso?: string;
  /** Debts, promises and goals this turn shows done. */
  finishes?: string[];
  /** Debts, promises and goals this turn shows fallen through. */
  fails?: string[];
}

export interface ScriptScene {
  place: string;
  storyTime: string;
  weather: string;
  cast: string[];
  turns: ScriptTurn[];
}

export interface StoryScript {
  about: string;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  story: { title: string; player: string; opening: string };
  facts: Record<string, ScriptFact>;
  scenes: ScriptScene[];
}

export interface AskResult {
  id: string;
  kind: ScriptFact["kind"];
  question: string;
  /** "memory": recalled from the notes. "in view": its own message was still being reread. */
  reached: "memory" | "in view" | "missing";
  answered: boolean;
  /** A forbidden word that turned up in the reply, if any. */
  contradicted: string | null;
  /** The reply could not be written at all. */
  failed: boolean;
  reply: string;
}

export interface ScriptReport {
  worldId: string;
  storyId: number;
  asks: AskResult[];
  /** Notes whose quote is not in the message they point to. Should be empty. */
  badQuotes: string[];
  /** For each replaced fact: whether every earlier note that states it has been marked as ended. */
  replacedEnded: Record<string, boolean>;
  /**
   * Undo of the last turn that replaces a fact: its notes went, the fact it had
   * ended counted again, and the notes returned when the turn was sent again.
   * `endingBack` is null when the note-taker never ended the old fact, so there
   * was nothing to give back.
   */
  undo: { notesGone: boolean; endingBack: boolean | null; restored: boolean } | null;
  notesOnRecord: number;
  /** Replies whose notes could not be taken. */
  noteFailures: number;
  costUsd: number;
  quests: QuestReport;
  /** How often someone the script puts in a scene had to be brought back before a line, after the story had them leave. */
  broughtBack: number;
}

/** What became of the debts, promises and goals the script plants. Every list holds the script's own names for them. */
export interface QuestReport {
  /** Every one the script plants. */
  planted: string[];
  /** Of those, the ones that were part of a quest when the story ended. */
  listed: string[];
  /** The ones the script finishes, done or fallen through. */
  finishing: string[];
  /**
   * For each of those whose turn has been played: the line that finished it,
   * how, and what the narrator wrote back. A reply may undo the very thing the
   * line said, and then there was nothing to ask about.
   */
  finishedOn: Record<string, { say: string; how: QuestEnd; reply: string }>;
  /** Of those, the ones that raised the question on the turn that finished them. */
  asked: string[];
  /** Of those asked, the ones whose line is really in that turn's messages. */
  realQuote: string[];
  /** Of those asked, the ones that said rightly whether it was done or fell through. */
  rightHow: string[];
  /** Of those asked, the ones that were closed once the script said yes. */
  closedOnYes: string[];
  /** Quests found closed that the script never said yes to. Must be empty. */
  closedWithoutYes: string[];
  /**
   * Questions raised about a planted one on a turn that did not finish it, one
   * entry for each question: the names of what that quest holds, joined by "+".
   */
  askedUnfinished: string[];
  /** Of all the questions answered no, the ones about a quest that had been answered no before. */
  askedAgain: number;
  /** Turns that only changed a plain fact and still raised a question. Must be 0. */
  plainChangesThatAsked: number;
  /** Planted ones the script never finishes that were still open at the end. */
  stillOpen: string[];
  /** Quests that nobody planted: the narrator's own. */
  extra: number;
  /** Questions raised about those. The script answers no to each. */
  extraAsked: number;
}

export interface ScriptOptions {
  /** Say the stand-in's extra words, and match recalled notes by their exact sentence. */
  standIn: boolean;
  onTurn?: (done: number, total: number, said: string) => void;
}

/** The narrator failed three times running, so the run was given up. */
export class ScriptStopped extends Error {
  readonly detail: string;
  constructor(title: string, detail: string) {
    super(title);
    this.detail = detail;
  }
}

function has(text: string, word: string): boolean {
  const t = text.toLowerCase();
  const w = word.toLowerCase();
  // A number counts only as a number of its own: "20" is not in "2026", in "120" or in "1.20".
  if (/^\d+$/.test(w)) return new RegExp(`(?<![\\d.,])${w}(?!\\d|[.,]\\d)`).test(t);
  return t.includes(w);
}

/** Whether a text uses at least one word from every group. */
export function says(text: string, groups: string[][]): boolean {
  return groups.length > 0 && groups.every((g) => g.some((w) => has(text, w)));
}

/** What the narrator was sent for the latest reply, and what it wrote back. */
export function lastReply(play: Play, world: WorldDb, storyId: number): { parts: string[]; memory: string; reply: string; failed: boolean } {
  const state = play.getState(world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1);
  if (!last?.variant) return { parts: [], memory: "", reply: "", failed: true };
  const view = play.promptView(world, storyId, last.id, last.variant.id);
  const parts = view.messages.flatMap((m) => m.parts.map((p) => p.text));
  const memory = /<memory>[\s\S]*?<\/memory>/.exec(parts.join("\n"))?.[0] ?? "";
  return { parts, memory, reply: last.text, failed: last.variant.status === "failed" };
}

/** What every scripted story has: a world, its people and places, and scenes to play in. */
export interface ScriptBase {
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  story: { title: string; player: string; opening: string };
  scenes: { place: string; storyTime: string; weather: string; cast: string[] }[];
}

/** Makes the script's world and starts its story in the first scene. */
export async function beginScript(
  play: Play,
  worlds: Worlds,
  script: ScriptBase,
): Promise<{ world: WorldDb; storyId: number; person: (name: string) => number }> {
  const world = worlds.create(script.world);
  const ids = new Map<string, number>();
  for (const p of script.people) ids.set(p.name, world.createPerson(p).id);
  for (const p of script.places) world.createPlace(p);
  const person = (name: string): number => {
    const id = ids.get(name);
    if (id === undefined) throw new Error(`The script names ${name}, who is not among its people.`);
    return id;
  };

  const first = script.scenes[0];
  if (!first) throw new Error("The script has no scenes.");
  const storyId = play.createStory(world, {
    title: script.story.title,
    playerId: person(script.story.player),
    scene: { place: first.place, storyTime: first.storyTime, weather: first.weather },
    castIds: first.cast.map(person),
    opening: script.story.opening,
  });
  await play.settled(world, storyId);
  return { world, storyId, person };
}

/** Sends a script's turns one at a time, and gives up when the narrator has stopped answering. */
export function scriptSender(play: Play, world: WorldDb, storyId: number, standIn: boolean) {
  let noteFailures = 0;
  let failedInARow = 0;
  return {
    /** Sends one turn, waits for the reply and its notes, and gives back the id of the player's message. */
    async send(turn: { say: string; standInAlso?: string }): Promise<number> {
      const text = standIn && turn.standInAlso ? `${turn.say} ${turn.standInAlso}` : turn.say;
      play.send(world, storyId, { text, note: "" });
      await play.settled(world, storyId);
      const state = play.getState(world, storyId);
      if (state.notes.state === "failed") noteFailures += 1;
      const reply = state.messages.filter((m) => m.role === "narrator").at(-1)?.variant;
      failedInARow = reply?.status === "failed" ? failedInARow + 1 : 0;
      // No point asking 80 more times of an AI that is not answering.
      if (failedInARow >= 3) throw new ScriptStopped(reply?.failure?.title ?? "The narrator could not reply", reply?.failure?.detail ?? "");
      return state.messages.filter((m) => m.role === "player").at(-1)!.id;
    },
    /** Replies whose notes could not be taken. */
    get noteFailures(): number {
      return noteFailures;
    },
  };
}

export async function playScript(play: Play, worlds: Worlds, script: StoryScript, opts: ScriptOptions): Promise<ScriptReport> {
  const { world, storyId, person } = await beginScript(play, worlds, script);

  const total = script.scenes.reduce((n, s) => n + s.turns.length, 0);
  let done = 0;
  const asks: AskResult[] = [];
  const replacedEnded: Record<string, boolean> = {};
  let undo: ScriptReport["undo"] = null;

  const sender = scriptSender(play, world, storyId, opts.standIn);
  const send = (turn: ScriptTurn): Promise<number> => sender.send(turn);
  const turnOf = (messageId: number): number => world.getMessage(messageId)?.turn_id ?? 0;
  /** Notes taken from one exchange: the player's message and the reply to it. */
  const notesOfTurn = (turnId: number) => world.memory.listFacts({ storyId }).filter((f) => f.source?.turnId === turnId);
  const notesFrom = (messageId: number) => notesOfTurn(turnOf(messageId));
  /** The exchange that planted each fact, once it has been played. */
  const plantedOn = new Map<string, number>();
  /** The player's own line in that exchange. */
  const plantedBy = new Map<string, number>();
  /**
   * Whether the old fact is off the record: at least one note from before this
   * exchange states it, and every one that does has been marked as ended.
   *
   * Which notes state it cannot be read off its telling words alone: one word
   * or one number turns up in notes about other things, and those rightly
   * stand. So the notes that the exchange which planted it left are the old
   * fact, and among those the ones read out of the player's own line: the
   * reply to that line may take the matter up, and a note read out of the
   * reply (a question someone asked about it, an aim it gave someone) has the
   * fact's words and rightly stands when the fact is replaced. Only where that
   * exchange left none that states it does every note with its words count.
   */
  const endedBefore = (factId: string, messageId: number): boolean => endedBeforeTurn(factId, turnOf(messageId));
  /** The same, by the exchange itself: after an undo its message is gone, and only its number is left to ask by. */
  const endedBeforeTurn = (factId: string, turnId: number): boolean => {
    const old = script.facts[factId];
    if (!old) return false;
    // A debt, promise or goal is off the record when the quest that holds it is no longer open. Its notes
    // cannot be told by the script's words: the narrator may state it with another figure, and a note about
    // how the matter once stood has the words and rightly stays.
    if (old.quest !== undefined) {
      const holder = holderOf(factId, old, play.quests(world, storyId));
      return holder !== undefined && holder.state !== "open";
    }
    const stating = world.memory
      .listFacts({ storyId })
      .filter((f) => (f.source?.turnId ?? 0) < turnId && (f.text.includes(old.plant) || says(f.text, old.expect)));
    const planted = plantedOn.get(factId);
    const own = planted === undefined ? [] : stating.filter((f) => f.source?.turnId === planted);
    const line = plantedBy.get(factId);
    const said = line === undefined ? [] : own.filter((f) => f.source?.messageId === line);
    const those = said.length > 0 ? said : own.length > 0 ? own : stating;
    return those.length > 0 && those.every((f) => f.ended !== null);
  };

  const lastReplacing = script.scenes.flatMap((s) => s.turns).filter((t) => t.replaces?.length).at(-1);

  // ---- quests ----
  const plantedQuests = Object.entries(script.facts).filter(([, f]) => f.quest !== undefined);
  /** Whether a note states a planted fact: in the script's own words, or with its telling words. */
  const states = (text: string, f: ScriptFact): boolean => text.includes(f.plant) || says(text, f.expect);
  /**
   * The one quest that holds a planted debt, promise or goal. Its words alone
   * do not say which: a weekday or a sum turns up in many notes. So first the
   * quest with a note that states it and was taken from the exchange that
   * planted it, then one of the kind it was planted as, then the oldest. One
   * the script has not planted yet is held by nobody, whatever words a quest
   * of the narrator's own happens to share with it.
   *
   * The narrator may also state what the script planted in its own way, with
   * another figure or other words, and then no note has the script's telling
   * words at all. The quest of the planted kind that the planting exchange
   * left, and that is the same matter by the app's own measure, is that
   * quest: without this the script answers no to its own quest.
   */
  const holderOf = (id: string, f: ScriptFact, all: Quest[]): Quest | undefined => {
    const turnId = plantedOn.get(id);
    if (turnId === undefined) return undefined;
    const stating = all.filter((q) => q.notes.some((n) => states(n.text, f)));
    const turnOfNote = new Map(world.memory.listFacts({ storyId }).map((x) => [x.id, x.source?.turnId ?? 0]));
    const fromItsTurn = stating.find((q) => q.notes.some((n) => states(n.text, f) && turnOfNote.get(n.factId) === turnId));
    if (fromItsTurn) return fromItsTurn;
    const names = nameWords(world.listPeople());
    const restated = all.find((q) => q.kind === f.quest && q.notes.some((n) => turnOfNote.get(n.factId) === turnId && sameMatter(n.text, f.plant, names)));
    return restated ?? stating.find((q) => q.kind === f.quest) ?? stating[0];
  };
  /** The planted debts, promises and goals that a quest holds, among all the quests there are now. */
  const plantedIn = (q: Quest, all: Quest[] = play.quests(world, storyId)): string[] => plantedQuests.filter(([id, f]) => holderOf(id, f, all)?.id === q.id).map(([id]) => id);
  const questLog: QuestReport = {
    planted: plantedQuests.map(([id]) => id),
    listed: [],
    finishing: script.scenes.flatMap((sc) => sc.turns).flatMap((t) => [...(t.finishes ?? []), ...(t.fails ?? [])]),
    finishedOn: {},
    asked: [],
    realQuote: [],
    rightHow: [],
    closedOnYes: [],
    closedWithoutYes: [],
    askedUnfinished: [],
    askedAgain: 0,
    plainChangesThatAsked: 0,
    stillOpen: [],
    extra: 0,
    extraAsked: 0,
  };
  const saidYesTo = new Set<number>();
  const saidNoTo = new Set<number>();
  const once = (list: string[], id: string): void => {
    if (!list.includes(id)) list.push(id);
  };
  /**
   * Plays the person at the screen after one turn: looks at what the story is
   * asking, says yes to what the script finished on this turn and no to
   * everything else, and writes down what it saw.
   */
  const answerQuestions = (turn: ScriptTurn, messageId: number): void => {
    // Before any answer: nothing may be closed that the script did not say yes to.
    for (const q of play.quests(world, storyId)) {
      if (q.state !== "open" && !saidYesTo.has(q.id) && !questLog.closedWithoutYes.includes(q.text)) questLog.closedWithoutYes.push(q.text);
    }
    const expected = new Map<string, QuestEnd>([
      ...(turn.finishes ?? []).map((id): [string, QuestEnd] => [id, "done"]),
      ...(turn.fails ?? []).map((id): [string, QuestEnd] => [id, "failed"]),
    ]);
    const state = play.getState(world, storyId);
    const asking = state.quests.asking;
    const written = state.messages.filter((m) => m.role === "narrator").at(-1)?.text ?? "";
    for (const [id, how] of expected) questLog.finishedOn[id] = { say: turn.say, how, reply: written };
    const plainChange = (turn.replaces ?? []).length > 0 && (turn.replaces ?? []).every((id) => script.facts[id]?.quest === undefined);
    if (plainChange && expected.size === 0 && asking.length > 0) questLog.plainChangesThatAsked += 1;
    const turnId = turnOf(messageId);
    for (const id of turn.plants ?? []) {
      plantedOn.set(id, turnId);
      plantedBy.set(id, messageId);
    }
    // Who holds what is settled once, before any answer changes the list.
    const all = play.quests(world, storyId);
    for (const { quest, offer } of asking) {
      const planted = plantedIn(quest, all);
      const due = planted.filter((id) => expected.has(id));
      if (due.length > 0) {
        const line = offer.messageId === null ? undefined : world.getMessage(offer.messageId);
        for (const id of due) {
          once(questLog.asked, id);
          if (line && line.turn_id === turnId && containsQuote(line.text, offer.quote)) once(questLog.realQuote, id);
          if (offer.how === expected.get(id)) once(questLog.rightHow, id);
        }
        play.answerQuest(world, storyId, offer.id, true);
        saidYesTo.add(quest.id);
        const after = play.quests(world, storyId).find((q) => q.id === quest.id);
        if (after && after.state !== "open") for (const id of due) once(questLog.closedOnYes, id);
      } else {
        // One question is counted once, whatever the quest holds.
        if (planted.length > 0) questLog.askedUnfinished.push(planted.join("+"));
        else questLog.extraAsked += 1;
        if (saidNoTo.has(quest.id)) questLog.askedAgain += 1;
        saidNoTo.add(quest.id);
        play.answerQuest(world, storyId, offer.id, false);
      }
    }
  };

  /**
   * The story may send someone out of a scene the script puts them in, and
   * the tracker reads it. A scripted line said to someone who is not there
   * tests nothing of memory: nobody who knows is left to answer a question,
   * and a fact planted then is known to the player alone. A real run lost
   * five answers that way. So before each line, everyone the script puts in
   * this scene is brought back with the app's own action, as a player would
   * go and find them. How often that was needed is on the report.
   */
  let broughtBack = 0;
  const keepHere = (names: readonly string[]): void => {
    const now = world.currentScene(storyId);
    if (!now) return;
    for (const name of names) {
      const id = person(name);
      const member = world.getCastMember(now.id, id);
      if (member?.present) continue;
      play.setCast(world, storyId, { personId: id, present: true, state: member?.state ?? "" });
      broughtBack += 1;
    }
  };

  for (const [index, scene] of script.scenes.entries()) {
    if (index > 0) {
      play.endScene(world, storyId, {
        scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather },
        castIds: scene.cast.map(person),
      });
      await play.settled(world, storyId);
    }
    for (const turn of scene.turns) {
      keepHere(scene.cast);
      let messageId = await send(turn);

      if (turn === lastReplacing) {
        // Undo must take this reply's notes with it, and give back what they ended.
        const replaced = turn.replaces ?? [];
        const first = messageId;
        const before = notesFrom(first).length;
        const wasEnded = replaced.every((id) => endedBefore(id, first));
        // Undo takes the message away, and with it the way from the message to its exchange. Both checks
        // below once asked by the message, found no exchange, and so could not fail. The exchange is noted first.
        const firstTurn = turnOf(first);
        play.undo(world, storyId);
        const notesGone = before > 0 && firstTurn > 0 && notesOfTurn(firstTurn).length === 0;
        const endingBack = wasEnded ? firstTurn > 0 && !replaced.some((id) => endedBeforeTurn(id, firstTurn)) : null;
        keepHere(scene.cast);
        messageId = await send(turn);
        const again = messageId;
        const restored = notesFrom(again).length > 0 && (!wasEnded || replaced.every((id) => endedBefore(id, again)));
        undo = { notesGone, endingBack, restored };
      }

      answerQuestions(turn, messageId);

      for (const id of turn.replaces ?? []) replacedEnded[id] = endedBefore(id, messageId);

      if (turn.asks) {
        const fact = script.facts[turn.asks];
        if (!fact) throw new Error(`The script asks about ${turn.asks}, which it never defines.`);
        const { parts, memory, reply, failed } = lastReply(play, world, storyId);
        // Still being reread word for word: the message itself, not a scene's short account of it.
        const planted = script.scenes.flatMap((s) => s.turns).find((t) => t.plants?.includes(turn.asks!));
        const inView = planted !== undefined && parts.some((p) => !p.includes('told="in short"') && p.includes(planted.say));
        const recalled = opts.standIn ? memory.includes(fact.plant) : says(memory, fact.expect);
        asks.push({
          id: turn.asks,
          kind: fact.kind,
          question: turn.say,
          reached: recalled ? "memory" : inView ? "in view" : "missing",
          answered: !failed && says(reply, fact.expect),
          contradicted: fact.forbid.find((w) => has(reply, w)) ?? null,
          failed,
          reply,
        });
      }
      done += 1;
      opts.onTurn?.(done, total, turn.say);
    }
  }

  const badQuotes: string[] = [];
  const all = world.memory.listFacts({ storyId });
  for (const f of all) {
    if (f.origin !== "notes" || f.source?.messageId == null) continue;
    const message = world.getMessage(f.source.messageId);
    if (!message || !containsQuote(message.text, f.source.quote)) badQuotes.push(f.text);
  }

  const quests = play.quests(world, storyId);
  for (const q of quests) {
    const planted = plantedIn(q);
    if (planted.length === 0) questLog.extra += 1;
    for (const id of planted) {
      if (!questLog.listed.includes(id)) questLog.listed.push(id);
      if (q.state === "open" && !questLog.finishing.includes(id) && !questLog.stillOpen.includes(id)) questLog.stillOpen.push(id);
    }
    if (q.state !== "open" && !saidYesTo.has(q.id) && !questLog.closedWithoutYes.includes(q.text)) questLog.closedWithoutYes.push(q.text);
  }

  return {
    worldId: world.id,
    storyId,
    asks,
    badQuotes,
    replacedEnded,
    undo,
    notesOnRecord: all.length,
    noteFailures: sender.noteFailures,
    costUsd: world.totalCostUsd() + world.memory.totalCostUsd(),
    quests: questLog,
    broughtBack,
  };
}
