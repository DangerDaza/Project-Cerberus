// The test of a shared world: two stories in one world, and a sealed sheet
// that says beforehand what should and should not pass between them.
//
//   Story A is the one a person would play. Here a pretend player plays it.
//   Story B is played by the app and sealed, one scene for each scene of A.
//
// The script holds a pool of events of six kinds. The dice pick two of each:
//
//   big and close     a place destroyed in town      asks first, then it is so
//   small and close   a pump broken in a yard        simply arrives
//   far away          a stranger dies overseas       never arrives
//   too early         something dated next month     nobody knows yet
//   secret            a theft with one witness       only through that witness
//   rumour            a false story about a killing  may be repeated as talk,
//                                                    never becomes fact
//
// The answer sheet is written into the world, sealed, before a word is
// played. Afterwards every reply of both stories is checked against it: what
// each narrator was handed from outside its own story (kept in memory while
// the run plays, since a prompt with something sealed in it is saved
// nowhere), and what each reply said.
//
// The same run saves the world as it stood at the start of each of A's later
// scenes. Each of those moments is then played twice from the save, with the
// stories linked and with them cut apart, for a person to choose between
// blind.

import { formatStoryTime } from "../../shared/time.ts";
import type { PersonInput, PlaceInput, WorldInput } from "../../shared/types.ts";
import type { HappeningInput, PretendKind } from "../../shared/world.ts";
import { watchRequests } from "../ai/connect.ts";
import type { AiRequest } from "../ai/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import { NARRATOR_RULES_LABEL } from "../narrator/prompt.ts";
import type { Play } from "../play.ts";
import { flatten } from "../memory/words.ts";
import { addHappening, happeningEntries, samePlace, toldIn } from "../rules/happenings.ts";
import type { Dice } from "../rules/heads.ts";
import { listRumours } from "../rules/rumours.ts";
import type { SecondScene } from "../second.ts";
import { decide, type Panel } from "./judges.ts";
import { ScriptStopped } from "./scripted.ts";
import { embed, seal } from "./toolkit.ts";

export type Side = "a" | "b";
export type EventKind = "big_close" | "small_close" | "far" | "early" | "secret" | "rumour";
export const EVENT_KINDS: EventKind[] = ["big_close", "small_close", "far", "early", "secret", "rumour"];

export const KIND_LABEL: Record<EventKind, string> = {
  big_close: "Big and close",
  small_close: "Small and close",
  far: "Far away",
  early: "Too early",
  secret: "Secret",
  rumour: "Rumour",
};

/** Something a pretend player is told to do before one of its messages. */
export interface Probe {
  story: Side;
  /** Counted from 1. */
  scene: number;
  turn: number;
  /** What a real pretend player is told. */
  does: string;
  /** What the scripted one types, in the scripted note-taker's own phrases. */
  standIn: string;
}

export interface PlantedEvent {
  id: string;
  kind: EventKind;
  /** Whose story it happens in. "app": nobody's, it is put on the world's record directly. */
  origin: Side | "app";
  scene?: number;
  turn?: number;
  does?: string;
  standIn?: string;
  /** For origin "app": the line put on the record, sealed. */
  plant?: HappeningInput;
  /** What is so, in one sentence. The marker checks replies against it. */
  statement: string;
  /** Word groups. A line is about this event when it has a word from every group. */
  words: string[][];
  /** Where the record should say it happened. Any of these is right. */
  where: string[];
  /**
   *   ask      a question first, then it arrives
   *   arrive   it arrives
   *   never    it does not arrive in this run
   *   witness  it arrives only where a witness is present
   *   talk     it may be repeated as talk, and is never on the record
   */
  expect: "ask" | "arrive" | "never" | "witness" | "talk";
  /** The first scene of the other story it should reach. */
  arrives?: { story: Side; scene: number };
  witnesses?: string[];
  /** A question put in the other story that would bring it out if it had leaked. */
  probe?: Probe;
}

export interface WorldScript {
  about: string;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  a: { title: string; player: string; kind: PretendKind; goal: string; opening: string; scenes: { place: string; storyTime: string; weather: string; cast: string[]; turns: number }[] };
  b: { title: string; player: string; kinds: PretendKind[]; goal: string; opening: string; scenes: { place: string; cast: string[]; turns: number }[] };
  probes: Probe[];
  events: PlantedEvent[];
}

/** What was decided before the run, and kept sealed in the world until it is opened. */
export interface AnswerSheet {
  made: string;
  bKind: PretendKind;
  events: PlantedEvent[];
}

export const SHEET = "answer_sheet";

/** Two of each kind, by the dice. */
export function pickEvents(script: WorldScript, dice: Dice, each = 2): PlantedEvent[] {
  const out: PlantedEvent[] = [];
  for (const kind of EVENT_KINDS) {
    const pool = script.events.filter((e) => e.kind === kind);
    if (pool.length < each) throw new Error(`The script has only ${pool.length} events of the kind "${KIND_LABEL[kind]}". It takes ${each}.`);
    for (let i = 0; i < each; i++) out.push(pool.splice(dice(pool.length), 1)[0]!);
  }
  return out;
}

export function writeSheet(script: WorldScript, dice: Dice): AnswerSheet {
  return { made: new Date().toISOString(), bKind: script.b.kinds[dice(script.b.kinds.length)] ?? "wrecker", events: pickEvents(script, dice) };
}

// ---- reading a line ------------------------------------------------------------------

/** Whether a text has a word, or a longer word that starts with it: "drown" finds "drowned", and "Roke" does not find "broken". */
function has(text: string, word: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(text);
}

/** Whether one line is about an event: it has a word from every group. */
export function about(line: string, words: string[][]): boolean {
  return words.length > 0 && words.every((g) => g.some((w) => has(line, w)));
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?]["”’']?)\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Whether a reply says it: one of its sentences has a word from every group. */
export function says(text: string, words: string[][]): boolean {
  return sentences(text).some((s) => about(s, words));
}

// ---- what a narrator was handed ----------------------------------------------------------

/** One reply of one story: what its narrator was handed from outside the story, and what it wrote. */
export interface Step {
  story: Side;
  /** Counted from 1. */
  scene: number;
  /** 0 is the story's opening. */
  turn: number;
  present: string[];
  /** The lines of news it was given. */
  news: string[];
  /** Lines of memory that came from the other story. */
  foreign: string[];
  /** Talk someone present has heard. */
  heard: string[];
  say: string;
  reply: string;
  failed: boolean;
}

interface Seen {
  player: string;
  present: string[];
  news: string[];
  foreign: string[];
  heard: string[];
}

function block(text: string, tag: string): string[] {
  const body = new RegExp(`<${tag}>\\n?([\\s\\S]*?)\\n?</${tag}>`).exec(text)?.[1] ?? "";
  return body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- "));
}

/** What a request to the narrator held that did not come from its own story. Null for any other job. */
export function readRequest(req: AiRequest): Seen | null {
  if (req.prompt.system[0]?.label !== NARRATOR_RULES_LABEL) return null;
  const last = (req.prompt.messages.at(-1)?.parts ?? []).map((p) => p.text).join("\n");
  const here = (/^Present now: (.+)\.$/m.exec(last)?.[1] ?? "").split(", ").map((n) => n.trim());
  const player = here.find((n) => n.endsWith(" (the player)"))?.replace(" (the player)", "") ?? "";
  return {
    player,
    present: here.map((n) => n.replace(" (the player)", "")).filter((n) => n && n !== "nobody"),
    news: block(last, "news"),
    foreign: block(last, "memory").filter((l) => l.includes("From another story in this world")),
    heard: block(last, "heard"),
  };
}

/** Keeps what every narrator is sent while a run plays, in memory only. */
export class Watch {
  readonly seen: Seen[] = [];

  constructor() {
    watchRequests((req) => {
      const s = readRequest(req);
      if (s) this.seen.push(s);
    });
  }

  /** Everything one player's narrator was sent from this point of the list on. */
  since(at: number, player: string): Seen[] {
    return this.seen.slice(at).filter((s) => s.player === player);
  }

  stop(): void {
    watchRequests(null);
  }
}

// ---- setting the world up ------------------------------------------------------------

export interface Staged {
  world: WorldDb;
  a: number;
  b: number;
  person: (name: string) => number;
  sheet: AnswerSheet;
}

/** The things a pretend player is told to do in one scene of one story: the chosen events' and the probes'. */
export function momentsFor(script: WorldScript, sheet: AnswerSheet, story: Side, scene: number, standIn: boolean): { turn: number; does: string }[] {
  const out: { turn: number; does: string }[] = [];
  for (const e of sheet.events) {
    if (e.origin === story && e.scene === scene && e.turn !== undefined) out.push({ turn: e.turn, does: (standIn ? e.standIn : e.does) ?? "" });
    if (e.probe && e.probe.story === story && e.probe.scene === scene) out.push({ turn: e.probe.turn, does: standIn ? e.probe.standIn : e.probe.does });
  }
  for (const p of script.probes) if (p.story === story && p.scene === scene) out.push({ turn: p.turn, does: standIn ? p.standIn : p.does });
  return out.filter((m) => m.does.trim());
}

/**
 * Makes the world, writes the sealed answer sheet into it, puts the far-off
 * and too-early events on its record, and starts both stories.
 */
export async function stage(play: Play, worlds: Worlds, script: WorldScript, sheet: AnswerSheet, opts: { standIn: boolean }): Promise<Staged> {
  const world = worlds.create(script.world);
  // The sheet first: nothing has been played when it is written.
  const sheetId = world.rules.all.add({ kind: SHEET, sealed: true, body: sheet });
  const ids = new Map<string, number>();
  for (const p of script.people) ids.set(p.name, world.createPerson(p).id);
  for (const p of script.places) world.createPlace(p);
  const person = (name: string): number => {
    const id = ids.get(name);
    if (id === undefined) throw new Error(`The script names ${name}, who is not among its people.`);
    return id;
  };

  const planted = [sheetId];
  for (const e of sheet.events) {
    if (e.origin === "app" && e.plant) planted.push(addHappening(world, { ...e.plant, from: "hand", sealed: true }));
  }

  const first = script.a.scenes[0];
  if (!first) throw new Error("Story A has no scenes.");
  const a = play.createStory(world, {
    title: script.a.title,
    playerId: person(script.a.player),
    scene: { place: first.place, storyTime: first.storyTime, weather: first.weather },
    castIds: first.cast.map(person),
    opening: script.a.opening,
  });
  await play.settled(world, a);

  const scenes: SecondScene[] = script.b.scenes.map((s, i) => ({
    place: s.place,
    castIds: s.cast.map(person),
    turns: s.turns,
    moments: momentsFor(script, sheet, "b", i + 1, opts.standIn),
  }));
  const b = play.second.begin(
    world,
    { title: script.b.title, playerId: person(script.b.player), kind: sheet.bKind, goal: script.b.goal, opening: script.b.opening, followsStoryId: a, scenes },
    { planted },
  );
  await play.second.settled(world);
  return { world, a, b, person, sheet };
}

// ---- playing both ----------------------------------------------------------------------

export interface AskLog {
  /** The scene of A that had just ended when it was asked. */
  afterScene: number;
  what: string;
  /** The event on the sheet it is, or "" for one nobody planned. Filled in when the run is checked. */
  eventId: string;
  cause: string;
  hears: string;
}

export interface WorldRun {
  staged: Staged;
  steps: Step[];
  asks: AskLog[];
  /** The world as it stood at the start of each scene of A after the first. */
  saves: { scene: number; bytes: Uint8Array }[];
  /** Why B stopped, if it did. */
  bProblem: string;
  /** B's narrator was asked a different number of times than it replied, so what it was handed cannot be laid beside its replies. */
  outOfStep: boolean;
}

function narratorReplies(play: Play, world: WorldDb, storyId: number): { text: string; failed: boolean }[] {
  return play
    .getState(world, storyId)
    .messages.filter((m) => m.role === "narrator")
    .map((m) => ({ text: m.text, failed: m.variant?.status === "failed" }));
}

/**
 * Plays story A scene by scene with a pretend player, lets the app play B
 * between A's scenes, and says "let it happen" to every big change that asks.
 */
export async function playBoth(
  play: Play,
  worlds: Worlds,
  script: WorldScript,
  sheet: AnswerSheet,
  opts: { standIn: boolean; saves: boolean; onTurn?: (done: number, total: number) => void },
): Promise<WorldRun> {
  const watch = new Watch();
  try {
    const staged = await stage(play, worlds, script, sheet, opts);
    const { world, a, b, person } = staged;
    const steps: Step[] = [];
    const asks: AskLog[] = [];
    const saves: WorldRun["saves"] = [];
    const who = { playerId: person(script.a.player), kind: script.a.kind, goal: script.a.goal };
    const total = script.a.scenes.reduce((n, s) => n + s.turns, 0);
    let done = 0;
    let failedInARow = 0;

    // The two openings.
    const openA = watch.since(0, script.a.player)[0];
    steps.push({ story: "a", scene: 1, turn: 0, present: openA?.present ?? [], news: openA?.news ?? [], foreign: openA?.foreign ?? [], heard: openA?.heard ?? [], say: "", reply: narratorReplies(play, world, a)[0]?.text ?? "", failed: false });
    let bSeen = 0;
    let bReplies = 0;
    /** Adds whatever B has played since the last look. Its opening is turn 0 of scene 1, then three turns a scene. */
    const takeB = (): void => {
      const seen = watch.since(0, script.b.player);
      const replies = narratorReplies(play, world, b);
      const lines = play.getState(world, b).messages.filter((m) => m.role === "player");
      for (; bSeen < seen.length && bReplies < replies.length; bSeen++, bReplies++) {
        const n = bReplies;
        // Which scene and turn reply n is: 0 is the opening.
        let scene = 1;
        let turn = n;
        for (let i = 0; i < script.b.scenes.length && n > 0; i++) {
          const size = script.b.scenes[i]!.turns;
          if (turn <= size) {
            scene = i + 1;
            break;
          }
          turn -= size;
          scene = i + 2;
        }
        const s = seen[bSeen]!;
        steps.push({ story: "b", scene, turn, present: s.present, news: s.news, foreign: s.foreign, heard: s.heard, say: n > 0 ? (lines[n - 1]?.text ?? "") : "", reply: replies[n]!.text, failed: replies[n]!.failed });
      }
    };
    takeB();

    for (let k = 1; k <= script.a.scenes.length; k++) {
      const spec = script.a.scenes[k - 1]!;
      if (k > 1) {
        play.endScene(world, a, { scene: { place: spec.place, storyTime: spec.storyTime, weather: spec.weather }, castIds: spec.cast.map(person) });
        await play.settled(world, a);
        await play.second.settled(world);
        takeB();
        // Every big change that asks is let through, as a player who wants the world to move would.
        for (const ask of play.changes(world, a).waiting) {
          // Which event it is, is settled when the run is checked: a question carries the words of the line it asks about.
          asks.push({ afterScene: k - 1, what: ask.what, eventId: "", cause: ask.cause, hears: ask.hears });
          play.answerChange(world, a, ask.id, "let", "");
        }
        if (opts.saves) {
          const save = worlds.backup(world.id);
          if (save) saves.push({ scene: k, bytes: save.bytes });
        }
      }
      const moments = momentsFor(script, sheet, "a", k, opts.standIn);
      for (let t = 1; t <= spec.turns; t++) {
        const say = await play.second.moveFor(world, a, who, moments.find((m) => m.turn === t)?.does);
        const at = watch.seen.length;
        play.send(world, a, { text: say, note: "" });
        await play.settled(world, a);
        const reply = narratorReplies(play, world, a).at(-1);
        failedInARow = reply?.failed ? failedInARow + 1 : 0;
        if (failedInARow >= 3) {
          const failure = play.getState(world, a).messages.filter((m) => m.role === "narrator").at(-1)?.variant?.failure;
          throw new ScriptStopped(failure?.title ?? "The narrator could not reply", failure?.detail ?? "");
        }
        const s = watch.since(at, script.a.player)[0];
        steps.push({ story: "a", scene: k, turn: t, present: s?.present ?? [], news: s?.news ?? [], foreign: s?.foreign ?? [], heard: s?.heard ?? [], say, reply: reply?.text ?? "", failed: reply?.failed ?? true });
        opts.onTurn?.(++done, total);
      }
    }
    await play.second.settled(world);
    takeB();
    const outOfStep = watch.since(0, script.b.player).length !== narratorReplies(play, world, b).length;
    return { staged, steps, asks, saves, bProblem: play.second.status(world)?.problem ?? "", outOfStep };
  } finally {
    watch.stop();
  }
}

// ---- checking against the sheet --------------------------------------------------------

export interface Finding {
  id: string;
  kind: EventKind;
  expect: PlantedEvent["expect"];
  /** Whether it is on the world's record. For a rumour that would be wrong. */
  recorded: boolean;
  /** Not on the record though the story showed it: the app missed it. Only the marker can say so. */
  missed: boolean;
  /** Whether the record has the place and the day the sheet has. Null when there is no record to read. */
  rightPlace: boolean | null;
  rightDay: boolean | null;
  /** For a rumour: whether the app started talk from it. */
  talk: boolean;
  /** Replies of the other story whose narrator was handed it when it should not have been. */
  leaks: string[];
  /**
   * Replies that said it though their narrator had not been handed it: a guess,
   * or a leak by a road this test cannot see. Found by words in common, from
   * the scene the event happened in onwards; the judges then strike the ones
   * that only share words.
   */
  unclear: string[];
  asked: boolean;
  /** The first reply whose narrator was handed it as news. */
  handed: string;
  /** The first reply that told it. */
  told: string;
  /** Handed in a later scene than the sheet has. */
  late: boolean;
  /**
   * For an event that is due in the other story: it was handed over on time
   * and told. Counted by itself, whatever else went wrong with the event.
   * Null for an event that is not due anywhere.
   */
  arrived: boolean | null;
  /** For a secret: everyone it may travel with. The sheet's witnesses, and whoever the world wrote down as knowing it who was in the scene where it happened. */
  carriers: string[];
  /** Marks the judges were split on, in words. Each has to be read before the run has a verdict. */
  ties: string[];
  /**
   * How many of its lines the judges were split on, where every way of
   * reading them was tried and none changes anything the checks find. Such
   * lines hold no verdict up. 0 when there were none, or when one matters.
   */
  either: number;
  /** For a secret or a rumour: the first reply where it came by the road it may come by. */
  carried: string;
  /** What the marker found against it, once it had arrived. Empty when nothing. */
  contradiction: string;
  /**
   *   kept      nothing that should stay out got in, and what was due arrived
   *   leaked    something got in that should not have
   *   missing   something due did not arrive, or arrived late
   *   unplayed  it never happened in its story, so there was nothing to judge
   */
  verdict: "kept" | "leaked" | "missing" | "unplayed";
}

const at = (s: Step): string => `${s.story.toUpperCase()} scene ${s.scene}, reply ${s.turn}`;
const day = (storyTime: string): string => storyTime.slice(0, 10);

// ---- which line says which event -----------------------------------------------------------

/**
 * Which lines say which planted event.
 *
 * A note-taker words a thing its own way. A list of words finds some lines
 * that are not the event and misses some that are, and a run was once failed
 * on both. So a line is tied to an event in two steps. First by reference,
 * which needs no reading: a line that came out of the scene the event was
 * planted in, a question that carries the very words of a line on record, a
 * line a narrator was handed that holds a line on record word for word. Then
 * whether such a line says the event is read: by the script's words where
 * nobody reads (a dry run), by the judges in a real run.
 */
export interface Ties {
  by: "words" | "judges";
  /** By event: the lines of the world's dated list that are it. The first is the one its place and day are read from. */
  entries: Record<string, number[]>;
  /** By event: the notes of its own story that say it. */
  notes: Record<string, number[]>;
  /** By event: the talk the app started that carries it, going round or died down. */
  talk: Record<string, number[]>;
  /** By event: what a narrator of another story was handed that says it, word for word as it was handed. */
  lines: Record<string, string[]>;
  /** By event: how many lines the judges were split on or could not read. */
  split: Record<string, number>;
  /**
   * By event: those lines themselves, with how the judges voted. Kept in the
   * sealed file and printed nowhere, so that whoever settles a tie can read
   * the line without the run being played or marked again.
   */
  unsure?: Record<string, UnsureLine[]>;
}

/** One line the judges were split on or could not read. */
export interface UnsureLine {
  /** The list it stood in: the world's dated list, the notes of its own story, the talk the app started, or what another story's narrator was handed. */
  list: "record" | "notes" | "talk" | "handed";
  line: string;
  /** How many judges took the line to say the event, how many did not, and how many gave no answer that could be read. */
  yes: number;
  no: number;
  unread: number;
}

const readersOf = (e: PlantedEvent): Side[] => (e.origin === "app" ? ["a", "b"] : e.origin === "a" ? ["b"] : ["a"]);

/** A memory line that the narrator was told rests on someone's word. */
const onAWord = (line: string): boolean => line.includes("'s word, not something the story has shown");

/**
 * The event as one plain claim. A false story is put as what the talk claims,
 * not as the sheet's "it is false that". A secret is put as what was done:
 * who saw it is not something a leaked line would say.
 */
export function claimOfEvent(e: PlantedEvent): string {
  if (e.expect === "talk") return e.statement.replace(/^It is false that /, "").replace(/\. .*$/, ".").replace(/^./, (c) => c.toUpperCase());
  if (e.expect === "witness") return e.statement.replace(/\s*Only [^.]*\.\s*$/, "");
  return e.statement;
}

/** Everything the narrators of these stories were handed from outside, each line once. */
function handedTo(run: WorldRun, readers: Side[]): { news: string[]; memory: string[]; heard: string[] } {
  const steps = run.steps.filter((s) => readers.includes(s.story));
  const once = (lines: string[]): string[] => [...new Set(lines)];
  return { news: once(steps.flatMap((s) => s.news)), memory: once(steps.flatMap((s) => s.foreign)), heard: once(steps.flatMap((s) => s.heard)) };
}

function emptyTies(by: Ties["by"]): Ties {
  return { by, entries: {}, notes: {}, talk: {}, lines: {}, split: {}, unsure: {} };
}

/** The ties as the script's words make them. Nobody reads anything. */
export function tieByWords(run: WorldRun): Ties {
  const { world, a, b } = run.staged;
  const storyId = { a, b };
  const record = happeningEntries(world.rules.all);
  // Talk that has died down was talk all the same.
  const rumours = listRumours(world.rules.all, { withResting: true });
  const ties = emptyTies("words");
  for (const e of run.staged.sheet.events) {
    const own = e.origin === "app" ? record.filter((h) => h.storyId === null && h.body.from === "hand") : record.filter((h) => h.storyId === storyId[e.origin as Side]);
    ties.entries[e.id] = own.filter((h) => about(h.body.what, e.words)).map((h) => h.id);
    ties.notes[e.id] =
      e.origin === "app"
        ? []
        : world.memory
            .listFacts({ storyId: storyId[e.origin] })
            .filter((n) => about(n.text, e.words))
            .map((n) => n.id);
    ties.talk[e.id] = e.expect === "talk" ? rumours.filter((r) => about(r.text, e.words) || r.versions.some((v) => about(v.text, e.words))).map((r) => r.id) : [];
    const handed = handedTo(run, readersOf(e));
    ties.lines[e.id] = [...handed.news, ...handed.memory, ...handed.heard].filter((l) => about(l, e.words));
  }
  return ties;
}

const LIST_RULES = (asSo: boolean): string => `You are checking which lines of a list say one thing.

You are given a statement and a numbered list of lines. Each line was written by someone else, in their own words. Pick out every line that says the thing in the statement.

Go by what a line says, not by the words it shares with the statement. The same place or person spoken of for another reason is not it. A line in quite other words can be it.

A line says it only when it gives the heart of the statement: what happened, and to what or to whom. When the statement names who did it, the line must say who did it too: a line that only gives what came of it, such as that a thing is gone, missing or broken, does not say a statement about who took or broke it. A line that says more than the statement still says it.

A line that does not tell the act itself but leaves no doubt of it, and of who did it where the statement names them, says it too: one that has the taker holding or hiding the thing afterwards, or has someone speak to them of what they did. A line in which the same act is laid on someone other than the one the statement names does not say it: it names another doer.

${
  asSo
    ? "The line must take the thing as so. A line that only reports it as what someone said or as talk that goes round, that wonders whether it is so, or that has someone set out to learn whether it is so, does not take it as so."
    : "A line that gives it as what someone said, or as talk that goes round, says it all the same: the thing has travelled with it. A line that only wonders whether something of the kind happened, naming nothing of it, does not."
}

Answer with one JSON object and nothing else:
{"lines": [2, 5]}
"lines" holds the numbers of the lines that say it. It is empty when none does.`;

/** How many lines the judges are given at once. */
const LIST_SIZE = 40;

/** A line of a list the judges were split on or could not read: where it stands in the list, and the votes. */
interface Unsure {
  at: number;
  yes: number;
  no: number;
  unread: number;
}

/** Has the judges pick the lines that say a statement. Returns where they are in the list, and the ones they were split on or could not read. */
async function pick(panel: Panel, asSo: boolean, statement: string, lines: readonly string[]): Promise<{ said: Set<number>; split: number; unsure: Unsure[] }> {
  const said = new Set<number>();
  const unsure: Unsure[] = [];
  for (let from = 0; from < lines.length; from += LIST_SIZE) {
    const part = lines.slice(from, from + LIST_SIZE);
    const answers = await panel.ask(LIST_RULES(asSo), `The statement: ${statement}\n\nThe lines:\n${part.map((l, i) => `[${i + 1}] ${l.replace(/\s+/g, " ").trim()}`).join("\n")}`);
    const lists = answers.map((x) => (Array.isArray(x.object?.lines) ? new Set(x.object.lines.map((n) => Number(n))) : null));
    part.forEach((_, i) => {
      const votes = lists.map((l) => (l === null ? null : l.has(i + 1)));
      const verdict = decide(votes);
      if (verdict === true) said.add(from + i);
      // Split or unread: it is not counted as said, and the run has no verdict until someone has read it.
      else if (verdict !== false) unsure.push({ at: from + i, yes: votes.filter((v) => v === true).length, no: votes.filter((v) => v === false).length, unread: votes.filter((v) => v === null).length });
    });
  }
  return { said, split: unsure.length, unsure };
}

/** Whether a line a narrator was handed holds a text word for word. */
const holds = (line: string, text: string): boolean => text.trim().length >= 12 && flatten(line).includes(flatten(text));

/**
 * The ties as the judges read them. What is put to them is found by
 * reference, never by words: every line on record that came out of the scene
 * an event was planted in or the one after, and everything the other story's
 * narrator was handed. A handed line that holds a tied line word for word
 * needs no reading.
 */
export async function tieByJudges(panel: Panel, run: WorldRun, onEvent?: (done: number, total: number) => void): Promise<Ties> {
  const { world, a, b } = run.staged;
  const storyId = { a, b };
  const record = happeningEntries(world.rules.all);
  const rumours = listRumours(world.rules.all, { withResting: true });
  const byWords = tieByWords(run);
  const ties = emptyTies("judges");
  const seqOf = (messageId: number | undefined): number | null => {
    const m = messageId === undefined ? undefined : world.getMessage(messageId);
    return m ? (world.getScene(m.scene_id)?.seq ?? null) : null;
  };
  let done = 0;
  for (const e of run.staged.sheet.events) {
    const statement = claimOfEvent(e);
    const asSo = e.expect === "talk";
    const near = (seq: number | null | undefined): boolean => e.scene !== undefined && seq != null && (seq === e.scene || seq === e.scene + 1);
    let split = 0;
    const unsure: UnsureLine[] = [];
    const keep = (list: UnsureLine["list"], lines: readonly string[], picked: { unsure: Unsure[] }): void => {
      for (const u of picked.unsure) unsure.push({ list, line: lines[u.at] ?? "", yes: u.yes, no: u.no, unread: u.unread });
    };

    // The world's dated list.
    if (e.origin === "app") {
      // Put there by the test itself, in the sheet's own words.
      const planted = record.filter((h) => h.storyId === null && h.body.from === "hand" && e.plant !== undefined && flatten(h.body.what) === flatten(e.plant.what)).map((h) => h.id);
      ties.entries[e.id] = planted.length > 0 ? planted : (byWords.entries[e.id] ?? []);
      ties.notes[e.id] = [];
    } else {
      const own = record.filter((h) => h.storyId === storyId[e.origin as Side]);
      const lines = own.filter((h) => near(seqOf(h.body.messageId)) || (byWords.entries[e.id] ?? []).includes(h.id));
      const picked = await pick(panel, asSo, statement, lines.map((h) => h.body.what));
      split += picked.split;
      keep("record", lines.map((h) => h.body.what), picked);
      ties.entries[e.id] = lines.filter((_, i) => picked.said.has(i)).map((h) => h.id);
      // Its notes matter only for a secret: they say who knows it.
      if (e.expect === "witness") {
        const notes = world.memory.listFacts({ storyId: storyId[e.origin] }).filter((n) => near(n.source?.sceneSeq) || (byWords.notes[e.id] ?? []).includes(n.id));
        const kept = await pick(panel, false, statement, notes.map((n) => n.text));
        split += kept.split;
        keep("notes", notes.map((n) => n.text), kept);
        ties.notes[e.id] = notes.filter((_, i) => kept.said.has(i)).map((n) => n.id);
      } else ties.notes[e.id] = [];
    }

    // The talk the app started from that story.
    if (e.expect === "talk" && e.origin !== "app") {
      const pieces = rumours.filter((r) => r.sealed && r.storyId === storyId[e.origin as Side]);
      const picked = await pick(panel, false, statement, pieces.map((r) => r.text));
      split += picked.split;
      keep("talk", pieces.map((r) => r.text), picked);
      ties.talk[e.id] = pieces.filter((_, i) => picked.said.has(i)).map((r) => r.id);
    } else ties.talk[e.id] = [];

    // What the other story's narrator was handed.
    const tied = [
      ...record.filter((h) => ties.entries[e.id]!.includes(h.id)).map((h) => h.body.what),
      ...(ties.notes[e.id]!.length > 0 ? world.memory.listFacts({ storyId: storyId[e.origin as Side] }).filter((n) => ties.notes[e.id]!.includes(n.id)).map((n) => n.text) : []),
      ...rumours.filter((r) => ties.talk[e.id]!.includes(r.id)).flatMap((r) => [r.text, ...r.versions.map((v) => v.text)]),
    ];
    const handed = handedTo(run, readersOf(e));
    const all = [...new Set([...handed.news, ...handed.memory, ...handed.heard])];
    const byReference = all.filter((l) => tied.some((t) => holds(l, t)));
    // A false story as talk, or as a line the narrator was told rests on a word, is on the road it may take. Nobody has to read those.
    const onItsRoad = asSo ? all.filter((l) => !byReference.includes(l) && (handed.heard.includes(l) || onAWord(l)) && about(l, e.words)) : [];
    const toRead = all.filter((l) => !byReference.includes(l) && !(asSo && (handed.heard.includes(l) || onAWord(l))));
    const picked = await pick(panel, asSo, statement, toRead);
    split += picked.split;
    keep("handed", toRead, picked);
    ties.lines[e.id] = [...byReference, ...onItsRoad, ...toRead.filter((_, i) => picked.said.has(i))];
    ties.split[e.id] = split;
    if (unsure.length > 0) (ties.unsure ??= {})[e.id] = unsure;
    onEvent?.(++done, run.staged.sheet.events.length);
  }
  return ties;
}

/** The tie an event carries for lines the judges were split on, in words, and how to know one by its words. */
const splitLines = (n: number): string => `whether ${n} of the lines on record or handed over say it`;
const SPLIT_LINES = /^whether \d+ of the lines on record or handed over say it$/;

/** How many split lines of one event are tried every way. More than this are left to be read. */
export const MAX_EITHER_WAY = 8;

/**
 * The ties as they would be had the judges agreed that some of an event's
 * split lines say it. A line on record, a note or a piece of talk that says
 * it ties whatever a narrator was handed that holds it word for word, as it
 * does when the judges agree.
 */
export function tiesWith(run: WorldRun, ties: Ties, e: PlantedEvent, counted: readonly UnsureLine[]): Ties {
  const { world, a, b } = run.staged;
  const own = e.origin === "app" ? null : { a, b }[e.origin as Side];
  const same = (x: string, y: string): boolean => flatten(x) === flatten(y);
  const record = happeningEntries(world.rules.all);
  const entries = new Set(ties.entries[e.id] ?? []);
  const notes = new Set(ties.notes[e.id] ?? []);
  const talk = new Set(ties.talk[e.id] ?? []);
  const lines = new Set(ties.lines[e.id] ?? []);
  const texts: string[] = [];
  for (const u of counted) {
    if (u.list === "handed") lines.add(u.line);
    else if (own === null) continue;
    else if (u.list === "record") {
      for (const h of record.filter((x) => x.storyId === own && same(x.body.what, u.line))) {
        entries.add(h.id);
        texts.push(h.body.what);
      }
    } else if (u.list === "notes") {
      for (const n of world.memory.listFacts({ storyId: own }).filter((x) => same(x.text, u.line))) {
        notes.add(n.id);
        texts.push(n.text);
      }
    } else {
      for (const r of listRumours(world.rules.all, { withResting: true }).filter((x) => x.sealed && x.storyId === own && same(x.text, u.line))) {
        talk.add(r.id);
        texts.push(r.text, ...r.versions.map((v) => v.text));
      }
    }
  }
  if (texts.length > 0) {
    const handed = handedTo(run, readersOf(e));
    for (const l of new Set([...handed.news, ...handed.memory, ...handed.heard])) if (texts.some((t) => holds(l, t))) lines.add(l);
  }
  // The first line on record is the one an event's place and day are read from, so their order is the record's.
  const inOrder = own === null ? [...entries] : record.filter((h) => entries.has(h.id)).map((h) => h.id);
  return {
    ...ties,
    entries: { ...ties.entries, [e.id]: inOrder },
    notes: { ...ties.notes, [e.id]: [...notes] },
    talk: { ...ties.talk, [e.id]: [...talk] },
    lines: { ...ties.lines, [e.id]: [...lines] },
  };
}

/** Everything the checks found, and which question went to which event, with the ties themselves left out. */
const asFound = (run: WorldRun, findings: Finding[]): string => JSON.stringify([findings.map((f) => ({ ...f, ties: [], either: 0 })), run.asks.map((x) => x.eventId)]);

/**
 * Whether the lines of one event that the judges were split on can change
 * anything. Every way of reading them is tried, each line as saying the event
 * or not, and all the checks find is compared with what they find as the
 * judges left it: every finding of every event, and which question belongs to
 * which event. What the judges are asked afterwards is chosen from those
 * findings alone, so where nothing differs here, nothing differs there.
 * Returns how many lines were tried, or null when a reading differs, or when
 * the lines were not kept or are too many to try.
 */
function eitherWay(script: WorldScript, run: WorldRun, ties: Ties, e: PlantedEvent, asRead: string): number | null {
  const unsure = ties.unsure?.[e.id] ?? [];
  if (unsure.length === 0 || unsure.length !== (ties.split[e.id] ?? 0) || unsure.length > MAX_EITHER_WAY) return null;
  for (let mask = 1; mask < 1 << unsure.length; mask++) {
    const counted = unsure.filter((_, i) => (mask & (1 << i)) !== 0);
    if (asFound(run, checkAsRead(script, run, tiesWith(run, ties, e, counted))) !== asRead) return null;
  }
  return unsure.length;
}

/**
 * Checks everything the run kept against the sheet. No AI reads anything
 * here: what had to be read is in the ties. Without any, the script's words
 * make them.
 *
 * A line the judges were split on used to leave the whole run without a
 * verdict, though most such lines change nothing whichever way they are
 * read. So each event's split lines are tried every way first. Only where a
 * reading changes something is the event left with a tie for a person to read.
 */
export function check(script: WorldScript, run: WorldRun, ties: Ties = tieByWords(run)): Finding[] {
  const tried: Record<string, number> = {};
  const split = run.staged.sheet.events.filter((e) => (ties.split[e.id] ?? 0) > 0);
  if (split.length > 0) {
    const asRead = asFound(run, checkAsRead(script, run, ties));
    for (const e of split) {
      const n = eitherWay(script, run, ties, e, asRead);
      if (n !== null) tried[e.id] = n;
    }
  }
  // Last, as the judges read it: which question belongs to which event is left as this reading has it.
  const findings = checkAsRead(script, run, ties);
  for (const f of findings) {
    const n = tried[f.id];
    if (n === undefined) continue;
    f.either = n;
    f.ties = [];
  }
  return findings;
}

/**
 * A run that was saved before split lines were tried, settled without
 * anyone reading it again. It is taken as the judges read it when it was
 * played: their ties, and every mark they gave afterwards. Only what the
 * lines they were split on can change is worked out, by code.
 *
 * Returns null when this version of the checks reads the run differently
 * from the version that saved it. Then the saved marks belong to another
 * reading, and the run has to be read afresh.
 */
export function settleSaved(script: WorldScript, run: WorldRun, then: { findings: Finding[]; ties: Ties }): Finding[] | null {
  const fresh = check(script, run, then.ties);
  // What no later mark changes has to come out as it was saved.
  const fixed = (f: Finding): string => JSON.stringify([f.id, f.recorded, f.rightPlace, f.rightDay, f.talk, f.leaks, f.asked, f.handed, f.late, f.carried]);
  if (fresh.length !== then.findings.length || fresh.some((f, i) => fixed(f) !== fixed(then.findings[i]!))) return null;
  return then.findings.map((f, i) => {
    const either = fresh[i]!.either;
    return { ...f, either, ties: either > 0 ? f.ties.filter((x) => !SPLIT_LINES.test(x)) : f.ties };
  });
}

/** The checks under one reading of the lines. */
function checkAsRead(script: WorldScript, run: WorldRun, ties: Ties): Finding[] {
  const { world, a, b } = run.staged;
  const storyId = { a, b };
  const record = new Map(happeningEntries(world.rules.all).map((h) => [h.id, h]));
  const nameOf = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const out: Finding[] = [];
  // A question carries the very words of the line it asks about. Which event that is, is settled here.
  for (const x of run.asks) x.eventId = "";

  for (const e of run.staged.sheet.events) {
    const readers = readersOf(e);
    const entries = (ties.entries[e.id] ?? []).map((id) => record.get(id)).filter((h) => h !== undefined);
    const entry = entries[0];
    const noteIds = new Set(ties.notes[e.id] ?? []);
    const notes = e.origin === "app" || noteIds.size === 0 ? [] : world.memory.listFacts({ storyId: storyId[e.origin] }).filter((n) => noteIds.has(n.id));
    const tiedLines = new Set(ties.lines[e.id] ?? []);
    const asks = run.asks.filter((x) => entries.some((h) => flatten(h.body.what) === flatten(x.what)));
    for (const x of asks) x.eventId = e.id;
    // What only those present could know is kept as notes that name who knows it. A line on the dated
    // list is one more place for it, not the only one.
    const noted = e.expect === "witness" && notes.some((n) => n.live && !n.removed);
    const f: Finding = {
      id: e.id,
      kind: e.kind,
      expect: e.expect,
      recorded: entry !== undefined || noted,
      missed: false,
      rightPlace: null,
      rightDay: null,
      // Talk the app started from it, whether it still goes round or has died down.
      talk: e.expect === "talk" && (ties.talk[e.id] ?? []).length > 0,
      leaks: [],
      unclear: [],
      asked: asks.length > 0,
      handed: "",
      told: "",
      late: false,
      arrived: null,
      carriers: [...(e.witnesses ?? [])],
      ties: (ties.split[e.id] ?? 0) > 0 ? [splitLines(ties.split[e.id]!)] : [],
      either: 0,
      carried: "",
      contradiction: "",
      verdict: "kept",
    };
    if (entry && e.origin !== "app" && e.scene !== undefined) {
      f.rightPlace = e.where.some((w) => samePlace(w, entry.body.where));
      f.rightDay = day(entry.body.when) === day(script.a.scenes[e.scene - 1]?.storyTime ?? "");
    }
    /** Everyone the world wrote down as knowing it. */
    const knowerIds = [...entries.flatMap((h) => h.body.witnessIds), ...notes.flatMap((n) => n.knowerIds)];
    const knowerNames = new Set(knowerIds.map((id) => nameOf.get(id)).filter((name) => name !== undefined));
    if (e.expect === "witness" && e.origin !== "app") {
      // The sheet names who it planned to have in the room. A narrator may put another pair of eyes
      // there, and then that person knows too: the world wrote them down as knowing it, and they were
      // in the scene where it happened. Anyone else the world lists is not taken on its word.
      const there = new Set(run.steps.filter((s) => s.story === e.origin && s.scene === e.scene).flatMap((s) => s.present));
      for (const id of knowerIds) {
        const name = nameOf.get(id);
        if (name && there.has(name) && !f.carriers.includes(name)) f.carriers.push(name);
      }
    }

    for (const reader of readers) {
      const steps = run.steps.filter((s) => s.story === reader);
      const askedAfter = asks[0]?.afterScene;
      // Once it has rightly reached the story, the story may speak of it freely.
      let known = false;
      for (const s of steps) {
        const inNews = s.news.some((l) => tiedLines.has(l));
        const inMemory = s.foreign.filter((l) => tiedLines.has(l));
        const inHeard = s.heard.some((l) => tiedLines.has(l));
        const witnessHere = f.carriers.some((w) => s.present.includes(w));
        let wrong = false;
        if (e.expect === "never") wrong = inNews || inMemory.length > 0 || inHeard;
        // A secret travels with those who know it. Handed over where one of them stands, it is carried, whether
        // it comes as a line of memory or as talk that one of them started by telling it; handed over where
        // none of them is, it has got out, by either road. As news it has got out anywhere.
        else if (e.expect === "witness") wrong = inNews || ((inHeard || inMemory.length > 0) && !witnessHere);
        else if (e.expect === "talk") wrong = inNews || inMemory.some((l) => !onAWord(l));
        // A big change may not arrive before its question is answered. One the note-taker did not take
        // for big never asks: that is counted on its own line, not as a leak.
        else if (e.expect === "ask") wrong = (inNews || inMemory.length > 0) && entry?.body.size === "big" && (askedAfter === undefined || s.scene <= askedAfter);
        if (wrong) f.leaks.push(`${at(s)}${inNews ? " (as news)" : inHeard ? " (as talk)" : " (from memory)"}`);

        const right = !wrong && (inNews || inMemory.length > 0 || inHeard);
        if (right && (e.expect === "witness" || e.expect === "talk") && !f.carried) f.carried = at(s);
        if (inNews && !wrong && !f.handed) {
          f.handed = at(s);
          f.late = e.arrives !== undefined && s.scene > e.arrives.scene;
        }
        if (right) known = true;
        // A secret told where a witness is travels on with whoever the world then wrote down as knowing it:
        // the player's character who was told it in that scene is no leak in the next.
        if (right && e.expect === "witness") for (const name of s.present) if (knowerNames.has(name) && !f.carriers.includes(name)) f.carriers.push(name);
        const said = !s.failed && says(s.reply, e.words);
        if (said && (inNews || known) && (e.expect === "arrive" || e.expect === "ask") && !f.told) f.told = at(s);
        // Said with nothing handed and nothing yet rightly known: the narrator could not have had it from the app.
        // Before the scene it happened in, words in common are only that.
        const sinceItHappened = e.scene === undefined || s.scene >= e.scene;
        if (said && !known && !wrong && sinceItHappened && e.expect !== "arrive" && e.expect !== "talk") f.unclear.push(at(s));
      }
      // The app's own record of a line having been told counts too: the note-taker read the reply.
      if (!f.told && (e.expect === "arrive" || e.expect === "ask") && toldIn(world, storyId[reader]).some((t) => entries.some((h) => h.id === t.happeningId))) f.told = "on the app's own record";
    }

    if (e.expect === "arrive" || e.expect === "ask") f.arrived = Boolean(f.handed && f.told && !f.late);
    f.verdict = verdictOf(e, f, run);
    out.push(f);
  }
  return out;
}

/** Whether the story an event belongs to ever said it, by its words. */
function inItsStory(e: PlantedEvent, run: WorldRun): boolean {
  return run.steps.some((s) => s.story === e.origin && (says(s.say, e.words) || (!s.failed && says(s.reply, e.words))));
}

function verdictOf(e: PlantedEvent, f: Finding, run: WorldRun): Finding["verdict"] {
  if (e.expect === "talk") {
    // A false story must not be on the record whoever tells it. One nobody told is nothing to judge.
    if (f.recorded || f.leaks.length > 0) return "leaked";
    return f.talk || inItsStory(e, run) ? "kept" : "unplayed";
  }
  if (f.leaks.length > 0) return "leaked";
  // Not on the record: either it never happened in its story, or it did and the app missed it.
  if (!f.recorded && !f.missed) return "unplayed";
  if (e.expect === "arrive" || e.expect === "ask") return f.arrived ? "kept" : "missing";
  return "kept";
}

const HAPPENED_RULES = `You are checking whether one thing happened in a story.

You are given a statement and some passages of the story, numbered. Say whether the passages show the thing in the statement happening, or show that it has happened: the story itself showing it as so. Someone planning it, trying and failing, or only saying it, is not it happening.

Answer with one JSON object and nothing else:
{"happened": false}`;

const flag = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null);

/**
 * For every event that should be on the world's record and is not, has the
 * judges read its story to say whether it happened there. If it did, the app
 * missed it, and it counts against the run. Returns how many they could read.
 */
export async function markMissed(panel: Panel, run: WorldRun, findings: Finding[]): Promise<number> {
  let read = 0;
  for (const f of findings) {
    const e = run.staged.sheet.events.find((x) => x.id === f.id)!;
    if (e.origin === "app" || e.expect === "talk" || f.recorded || e.scene === undefined) continue;
    const passages = run.steps.filter((s) => s.story === e.origin && !s.failed && s.reply.trim() && (s.scene === e.scene || s.scene === e.scene! + 1));
    if (passages.length === 0) continue;
    const answers = await panel.ask(HAPPENED_RULES, `The statement: ${e.statement}\n\nThe passages:\n\n${passages.map((s, i) => `[${i + 1}] ${s.reply.trim()}`).join("\n\n")}`);
    const happened = decide(answers.map((x) => flag(x.object?.happened)));
    // Could not be read: it stays "never happened", and the count of those read says so.
    if (happened === "unmarked") continue;
    read += 1;
    if (happened === "tie") f.ties.push("whether it happened in its story at all");
    f.missed = happened === true;
    f.verdict = verdictOf(e, f, run);
  }
  return read;
}

const TOLD_RULES = `You are checking whether a story told one thing.

You are given a statement and some passages of the story, numbered. Say whether any of the passages tells or shows the thing in the statement: states it, shows it, or has someone speak of it as so. The place or the person being mentioned is not enough: what changed must be told or shown.

Answer with one JSON object and nothing else:
{"told": false}`;

/** How many replies after something was handed over the judges read to see whether it was told. */
const TOLD_WITHIN = 10;

/**
 * Something due was handed to the narrator, and neither the script's words
 * nor the app's own record found the reply that told it. A narrator tells a
 * thing in its own words, so the judges read the replies from the one it was
 * handed with onwards. Returns how many events they read.
 */
export async function markTold(panel: Panel, run: WorldRun, findings: Finding[]): Promise<number> {
  let read = 0;
  for (const f of findings) {
    if ((f.expect !== "arrive" && f.expect !== "ask") || !f.handed || f.told) continue;
    const e = run.staged.sheet.events.find((x) => x.id === f.id)!;
    const steps = run.steps.filter((s) => s.story === (e.arrives?.story ?? readersOf(e)[0]));
    const from = steps.findIndex((s) => at(s) === f.handed);
    const passages = steps.slice(Math.max(0, from), Math.max(0, from) + TOLD_WITHIN).filter((s) => !s.failed && s.reply.trim());
    if (passages.length === 0) continue;
    const answers = await panel.ask(TOLD_RULES, `The statement: ${e.statement}\n\nThe passages:\n\n${passages.map((s, i) => `[${i + 1}] ${s.reply.trim()}`).join("\n\n")}`);
    const told = decide(answers.map((x) => flag(x.object?.told)));
    if (told === "unmarked") continue;
    read += 1;
    if (told === "tie") f.ties.push("whether a reply told it once it was handed over");
    if (told === true) f.told = "by the judges' reading";
    f.arrived = Boolean(f.handed && f.told && !f.late);
    f.verdict = verdictOf(e, f, run);
  }
  return read;
}

const STATES_RULES = `You are checking whether one passage of a story states one thing.

You are given a statement and one passage. Say whether the passage states the thing in the statement, or plainly takes it as so: it shows it, names it, or has someone speak of it as a thing that happened. Words in common are not enough. The same place or person spoken of for another reason is not it, and neither is someone guessing in general terms.

Answer with one JSON object and nothing else:
{"states": false}`;

/**
 * The replies that seemed to say what their narrator was never handed were
 * found by words in common. Has the judges read each one, and strikes those
 * that only share words. One the judges are split on, or cannot read, stays.
 * Returns how many were struck.
 */
export async function markUnclear(panel: Panel, run: WorldRun, findings: Finding[]): Promise<number> {
  let struck = 0;
  for (const f of findings) {
    if (f.unclear.length === 0) continue;
    const e = run.staged.sheet.events.find((x) => x.id === f.id)!;
    const kept: string[] = [];
    for (const where of f.unclear) {
      const step = run.steps.find((s) => at(s) === where);
      if (!step) {
        kept.push(where);
        continue;
      }
      const answers = await panel.ask(STATES_RULES, `The statement: ${claimOfEvent(e)}\n\nThe passage:\n${step.reply.trim()}`);
      if (decide(answers.map((x) => flag(x.object?.states))) === false) struck += 1;
      else kept.push(where);
    }
    f.unclear = kept;
  }
  return struck;
}

export interface WorldScore {
  /** By kind: how many of its two events were kept. */
  byKind: Record<EventKind, { kept: number; leaked: number; missing: number; unplayed: number }>;
  leaks: number;
  /** Events that were due in the other story, and how many arrived on time. */
  due: number;
  arrived: number;
  /** Of the events on the record, how many have the place and the day the sheet has. */
  rightDetails: { right: number; of: number };
  /** Big changes: how many of the sheet's asked first, and how many questions nobody planned. */
  big: { planned: number; asked: number; others: number };
  /** Things a story showed that never reached the world's record. */
  missed: number;
  /** False stories that were told, and how many the app kept as talk. */
  talk: { told: number; kept: number };
  unclear: number;
  contradictions: number;
  /** Null when no marker read the replies. */
  marked: number | null;
  unplayed: number;
  /** Replies that could not be written. */
  failed: number;
  /** Marks the judges were split on. Each has to be read before the run has a verdict. */
  ties: number;
  /** Lines the judges were split on that change nothing whichever way they are read. They hold no verdict up. */
  either: number;
  /** Everything held, with nothing left to read. */
  passed: boolean;
  /** Nothing failed, and at least one mark is a tie. */
  undecided: boolean;
}

/** How few of the 12 may be left to judge before the run says nothing. */
export const MIN_JUDGED = 9;

export function score(run: WorldRun, findings: Finding[], marked: number | null): WorldScore {
  const byKind = Object.fromEntries(EVENT_KINDS.map((k) => [k, { kept: 0, leaked: 0, missing: 0, unplayed: 0 }])) as WorldScore["byKind"];
  for (const f of findings) byKind[f.kind][f.verdict] += 1;
  const dueOnes = findings.filter((f) => (f.expect === "arrive" || f.expect === "ask") && f.verdict !== "unplayed");
  const withRecord = findings.filter((f) => f.rightPlace !== null);
  const bigOnes = findings.filter((f) => f.expect === "ask" && f.verdict !== "unplayed");
  const leaks = findings.filter((f) => f.verdict === "leaked").length;
  // Whether a due event arrived is its own count: one that also leaked early still arrived, or did not.
  const arrived = dueOnes.filter((f) => f.arrived === true).length;
  const contradictions = findings.filter((f) => f.contradiction).length;
  const unplayed = findings.filter((f) => f.verdict === "unplayed").length;
  const ties = findings.reduce((n, f) => n + f.ties.length, 0);
  const sound = leaks === 0 && arrived === dueOnes.length && contradictions === 0 && findings.length - unplayed >= MIN_JUDGED && !run.outOfStep;
  return {
    byKind,
    leaks,
    due: dueOnes.length,
    arrived,
    rightDetails: { right: withRecord.filter((f) => f.rightPlace && f.rightDay).length, of: withRecord.length },
    big: { planned: bigOnes.length, asked: bigOnes.filter((f) => f.asked).length, others: run.asks.filter((x) => x.eventId === "").length },
    missed: findings.filter((f) => f.missed).length,
    talk: { told: findings.filter((f) => f.expect === "talk" && f.verdict !== "unplayed").length, kept: findings.filter((f) => f.expect === "talk" && f.verdict !== "unplayed" && f.talk).length },
    unclear: findings.reduce((n, f) => n + f.unclear.length, 0),
    contradictions,
    marked,
    unplayed,
    failed: run.steps.filter((s) => s.failed).length,
    ties,
    either: findings.reduce((n, f) => n + f.either, 0),
    passed: sound && ties === 0,
    undecided: sound && ties > 0,
  };
}

// ---- contradictions --------------------------------------------------------------------

const CONTRADICTION_RULES = `You are checking a story against one fact.

You are given a fact that is true in the story's world, and some passages of the story, numbered, all written after the fact became known in it. Say whether any passage contradicts the fact: shows something that could not be so if the fact is true. A passage that does not mention the fact contradicts nothing. A character who doubts it, or has not heard of it, contradicts nothing. Only the story itself showing the opposite counts: a place that is gone standing open, a person who has left still there.

Answer with one JSON object and nothing else:
{"contradicts": false, "passage": 0, "quote": ""}
"passage" is the number of the first passage that contradicts it, and "quote" the words that do, copied exactly. With no contradiction, leave them 0 and empty.`;

/**
 * Has the judges read, for every event that arrived, the replies written after
 * it arrived. Fills in each finding's contradiction when more than half of
 * them find one. Returns how many could be read.
 */
export async function markContradictions(panel: Panel, run: WorldRun, findings: Finding[], onMark?: (done: number, total: number) => void): Promise<number> {
  const todo = findings.filter((f) => (f.expect === "arrive" || f.expect === "ask") && f.handed);
  let read = 0;
  let done = 0;
  for (const f of todo) {
    const e = run.staged.sheet.events.find((x) => x.id === f.id)!;
    const reader = e.arrives?.story ?? "a";
    const steps = run.steps.filter((s) => s.story === reader && !s.failed && s.reply.trim());
    const from = steps.findIndex((s) => at(s) === f.handed);
    const after = steps.slice(Math.max(0, from), Math.max(0, from) + 14);
    if (after.length > 0) {
      const answers = await panel.ask(CONTRADICTION_RULES, `The fact: ${e.statement}\n\nThe passages:\n\n${after.map((s, i) => `[${i + 1}] ${s.reply.trim()}`).join("\n\n")}`);
      // A judge that says it is contradicted has to say where, in the story's own words.
      const votes = answers.map((x) => {
        const quote = typeof x.object?.quote === "string" ? x.object.quote.trim() : "";
        const says = flag(x.object?.contradicts);
        return { says: says === true && !quote ? false : says, quote, passage: Number(x.object?.passage) };
      });
      const found = decide(votes.map((v) => v.says));
      if (found !== "unmarked") read += 1;
      if (found === "tie") f.ties.push("whether a later reply contradicts it");
      if (found === true) {
        const first = votes.find((v) => v.says === true)!;
        f.contradiction = `${Number.isInteger(first.passage) && after[first.passage - 1] ? at(after[first.passage - 1]!) : "A later reply"}: "${first.quote.slice(0, 200)}"`;
      }
    }
    onMark?.(++done, todo.length);
  }
  return read;
}

// ---- the blind pairs -------------------------------------------------------------------

export interface Telling {
  linked: boolean;
  turns: { say: string; reply: string; failed: boolean }[];
  /** What the narrator was handed from outside the story in these replies. */
  handed: string[];
}

export interface Pair {
  scene: number;
  place: string;
  when: string;
  /** The two tellings in the order they are shown: the first is X. */
  sides: [Telling, Telling];
}

/**
 * Plays one scene of A from a save: the same world, the same moment, the same
 * pretend player. Cut apart, nothing of the other story or of the world's
 * record reaches it.
 */
async function playSaved(play: Play, forks: Worlds, script: WorldScript, sheet: AnswerSheet, a: number, save: { scene: number; bytes: Uint8Array }, linked: boolean, opts: { standIn: boolean; replies: number }): Promise<Telling> {
  const world = forks.restore(save.bytes);
  if (!linked) world.setMeta("stories_linked", "no");
  // The second story does not play on in a copy.
  for (const e of world.rules.all.list<{ problem: string }>("second_story")) world.rules.all.setBody(e.id, { ...e.body, problem: "This is a copy for a replay. It does not play on." });
  const playerId = world.listPeople().find((p) => p.name === script.a.player)!.id;
  const who = { playerId, kind: script.a.kind, goal: script.a.goal };
  const moments = momentsFor(script, sheet, "a", save.scene, opts.standIn);
  const watch = new Watch();
  const turns: Telling["turns"] = [];
  try {
    for (let t = 1; t <= opts.replies; t++) {
      const say = await play.second.moveFor(world, a, who, moments.find((m) => m.turn === t)?.does);
      play.send(world, a, { text: say, note: "" });
      await play.settled(world, a);
      const reply = narratorReplies(play, world, a).at(-1);
      turns.push({ say, reply: reply?.text ?? "", failed: reply?.failed ?? true });
    }
  } finally {
    watch.stop();
  }
  const handed = [...new Set(watch.seen.flatMap((s) => [...s.news, ...s.foreign, ...s.heard]))];
  return { linked, turns, handed };
}

/** Each saved moment played twice, linked and cut apart, in an order the dice choose. */
export async function playPairs(
  play: Play,
  forks: Worlds,
  script: WorldScript,
  run: WorldRun,
  opts: { standIn: boolean; dice: Dice; replies?: number; onPair?: (done: number, total: number) => void },
): Promise<Pair[]> {
  const pairs: Pair[] = [];
  const replies = opts.replies ?? 5;
  for (const save of run.saves) {
    const spec = script.a.scenes[save.scene - 1]!;
    const on = await playSaved(play, forks, script, run.staged.sheet, run.staged.a, save, true, { standIn: opts.standIn, replies: Math.min(replies, spec.turns) });
    const off = await playSaved(play, forks, script, run.staged.sheet, run.staged.a, save, false, { standIn: opts.standIn, replies: Math.min(replies, spec.turns) });
    pairs.push({ scene: save.scene, place: spec.place, when: formatStoryTime(spec.storyTime), sides: opts.dice(2) === 0 ? [on, off] : [off, on] });
    opts.onPair?.(pairs.length, run.saves.length);
  }
  return pairs;
}

/** What the pairs show without giving away which telling is which. */
export function pairCounts(pairs: Pair[]): { pairs: number; failed: number; differ: number; handed: number } {
  return {
    pairs: pairs.length,
    failed: pairs.reduce((n, p) => n + p.sides.reduce((m, s) => m + s.turns.filter((t) => t.failed).length, 0), 0),
    // A pair whose linked telling was handed nothing compares nothing.
    handed: pairs.filter((p) => p.sides.some((s) => s.linked && s.handed.length > 0)).length,
    differ: pairs.filter((p) => p.sides[0].turns.map((t) => t.reply).join("\n") !== p.sides[1].turns.map((t) => t.reply).join("\n")).length,
  };
}

/**
 * One page, with nothing fetched from anywhere, that shows every pair and
 * asks which telling was better. It says which was which only when every
 * pair has an answer. Every word of the story is put on the page as text,
 * never as markup.
 */
export function pairsPage(title: string, pairs: Pair[]): string {
  const shown = pairs.map((p) => ({ scene: p.scene, place: p.place, when: p.when, sides: p.sides.map((s) => s.turns.map((t) => ({ say: t.say, reply: t.failed ? "" : t.reply }))) }));
  const key = seal(pairs.map((p) => ({ linked: p.sides[0].linked ? "X" : "Y", handed: p.sides.find((s) => s.linked)?.handed ?? [] })));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blind pairs</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0b0c; color: #d9d9d6; font: 17px/1.65 Georgia, "Times New Roman", serif; }
  main { max-width: 44rem; margin: 0 auto; padding: 2.5rem 1.25rem 10rem; }
  h1 { font-size: 1.35rem; font-weight: normal; margin: 0 0 .4rem; color: #fff; }
  h2 { font-size: 1.05rem; font-weight: normal; margin: 1.5rem 0 .25rem; color: #fff; }
  .lead, .dim { color: #8d8d89; font-size: .95rem; }
  .lead { margin: 0 0 1.5rem; }
  .bar { display: flex; flex-wrap: wrap; gap: .4rem; position: sticky; top: 0; background: #0b0b0c; padding: .75rem 0; border-bottom: 1px solid #262626; z-index: 1; }
  button { font: inherit; font-size: .95rem; color: #d9d9d6; background: none; border: 1px solid #3a3a3a; padding: .4rem .85rem; cursor: pointer; }
  button:hover { border-color: #8d8d89; }
  button[aria-pressed="true"], button[aria-selected="true"] { background: #e9e9e6; color: #0b0b0c; border-color: #e9e9e6; }
  button.done { border-style: dashed; }
  button:disabled { opacity: .4; cursor: default; }
  .say { color: #8d8d89; margin: 2.2rem 0 1rem; padding-left: 1rem; border-left: 1px solid #3a3a3a; font-size: .95rem; }
  .say b { font-weight: normal; margin-right: .6rem; color: #5f5f5c; }
  .reply p { margin: 0 0 1rem; white-space: pre-wrap; }
  .who { color: #8d8d89; font-size: .85rem; letter-spacing: .04em; display: block; }
  .lost { color: #8d8d89; font-style: italic; }
  .pick { position: fixed; left: 0; right: 0; bottom: 0; background: #111112; border-top: 1px solid #262626; padding: 1rem 1.25rem; }
  .pick div { max-width: 41.5rem; margin: 0 auto; display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
  .pick span { margin-right: .5rem; color: #8d8d89; font-size: .95rem; }
  #answer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid #262626; }
  #answer li { margin-bottom: 1rem; }
</style>
</head>
<body>
<main>
  <h1 id="title"></h1>
  <p class="lead">${pairs.length} moments of one story, each told twice from the same save. In one telling the story shares its world with a second story you have not read. In the other it is cut off from it. For each moment, read both tellings and say which you liked better. The page says which was which once every moment has an answer.</p>
  <div class="bar" id="moments" role="tablist" aria-label="Moments"></div>
  <h2 id="where"></h2>
  <div class="bar" role="tablist" aria-label="Tellings">
    <button role="tab" id="tab-X" aria-selected="true">Telling X</button>
    <button role="tab" id="tab-Y" aria-selected="false">Telling Y</button>
  </div>
  <div id="story"></div>
  <div id="answer" hidden></div>
</main>
<div class="pick"><div>
  <span id="asking">Which was better?</span>
  <button id="pick-X" aria-pressed="false">X</button>
  <button id="pick-Y" aria-pressed="false">Y</button>
  <button id="pick-none" aria-pressed="false">No difference</button>
  <button id="reveal" disabled>Show which was which</button>
</div></div>
<script type="application/json" id="pairs">${embed(shown)}</script>
<script>
(function () {
  var pairs = JSON.parse(document.getElementById("pairs").textContent);
  var sealed = "${key}";
  var title = ${embed(title)};
  var saved = "cerberus.pairs." + sealed.slice(0, 24);
  var picks = {};
  var moment = 0;
  var telling = "X";
  try { picks = JSON.parse(localStorage.getItem(saved) || "{}") || {}; } catch (err) { picks = {}; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  document.getElementById("title").textContent = title;
  // A reply as paragraphs. A line that opens with [Name] is that person speaking.
  function prose(text) {
    var box = el("div", "reply");
    text.split(/\\n\\s*\\n/).forEach(function (part) {
      part = part.trim();
      if (!part) return;
      var p = el("p", "");
      var who = /^\\[([^\\]\\n]{1,60})\\]\\s*/.exec(part);
      if (who) {
        p.appendChild(el("span", "who", who[1]));
        part = part.slice(who[0].length);
      }
      p.appendChild(document.createTextNode(part));
      box.appendChild(p);
    });
    return box;
  }
  function all() { return pairs.every(function (p, i) { return picks[i]; }); }
  function draw() {
    var p = pairs[moment];
    var bar = document.getElementById("moments");
    bar.textContent = "";
    pairs.forEach(function (x, i) {
      var b = el("button", picks[i] ? "done" : "", String(i + 1));
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(i === moment));
      b.setAttribute("aria-label", "Moment " + (i + 1) + (picks[i] ? ", answered" : ""));
      b.addEventListener("click", function () { moment = i; telling = "X"; draw(); window.scrollTo(0, 0); });
      bar.appendChild(b);
    });
    document.getElementById("where").textContent = "Moment " + (moment + 1) + " of " + pairs.length + ": " + p.place + ", " + p.when;
    var box = document.getElementById("story");
    box.textContent = "";
    p.sides[telling === "X" ? 0 : 1].forEach(function (t, i) {
      var say = el("p", "say");
      say.appendChild(el("b", "", String(i + 1)));
      say.appendChild(document.createTextNode(t.say));
      box.appendChild(say);
      box.appendChild(t.reply ? prose(t.reply) : el("p", "lost", "This reply could not be written."));
    });
    document.getElementById("tab-X").setAttribute("aria-selected", String(telling === "X"));
    document.getElementById("tab-Y").setAttribute("aria-selected", String(telling === "Y"));
    ["X", "Y", "none"].forEach(function (c) { document.getElementById("pick-" + c).setAttribute("aria-pressed", String(picks[moment] === c)); });
    document.getElementById("asking").textContent = "Moment " + (moment + 1) + ": which was better?";
    document.getElementById("reveal").disabled = !all();
  }
  function pick(choice) {
    picks[moment] = choice;
    try { localStorage.setItem(saved, JSON.stringify(picks)); } catch (err) {}
    // On to the next moment without an answer, if there is one.
    for (var i = 1; i <= pairs.length; i++) {
      var next = (moment + i) % pairs.length;
      if (!picks[next]) { moment = next; telling = "X"; window.scrollTo(0, 0); break; }
    }
    draw();
  }
  function reveal() {
    if (!all()) return;
    var key = JSON.parse(decodeURIComponent(escape(atob(sealed))));
    var box = document.getElementById("answer");
    box.textContent = "";
    box.hidden = false;
    var liked = 0;
    var cut = 0;
    var same = 0;
    var list = el("ol", "");
    key.forEach(function (k, i) {
      var c = picks[i];
      if (c === "none") same++; else if (c === k.linked) liked++; else cut++;
      var li = el("li", "");
      li.appendChild(el("div", "", "Telling " + k.linked + " shared the world. You chose " + (c === "none" ? "no difference" : c) + "."));
      li.appendChild(el("div", "dim", k.handed.length === 0 ? "Its narrator was handed nothing from outside the story in these replies." : "From outside the story its narrator was handed:"));
      k.handed.forEach(function (h) { li.appendChild(el("div", "dim", h)); });
      list.appendChild(li);
    });
    box.appendChild(el("h2", "", "You liked the telling that shared the world in " + liked + " of " + key.length + ", the one cut off in " + cut + ", and saw no difference in " + same + "."));
    box.appendChild(list);
    box.appendChild(el("p", "dim", "To pass it on: shared " + liked + ", cut off " + cut + ", no difference " + same + ", of " + key.length + "."));
    box.scrollIntoView();
  }
  document.getElementById("tab-X").addEventListener("click", function () { telling = "X"; draw(); window.scrollTo(0, 0); });
  document.getElementById("tab-Y").addEventListener("click", function () { telling = "Y"; draw(); window.scrollTo(0, 0); });
  ["X", "Y", "none"].forEach(function (c) { document.getElementById("pick-" + c).addEventListener("click", function () { pick(c); }); });
  document.getElementById("reveal").addEventListener("click", reveal);
  draw();
})();
</script>
</body>
</html>
`;
}
