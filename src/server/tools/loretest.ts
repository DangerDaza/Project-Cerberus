// Plays a story in a world with lorebooks, and reports what the narrator did
// with them.
//
// A world's lorebooks ask three things that only a real AI can be seen to do
// or not do:
//
//   to use     when an entry bears on the moment, write as the entry says, and
//              never against it
//   to yield   where the story has since changed what an entry says, write
//              things as the story left them, whether that change is still
//              being reread or has to come from memory
//   to keep    what nobody in the scene knows stays unsaid, by them and by
//              the narration
//
// The script writes its own books into a made-up world, then plays turns that
// each ask about one entry. Whether the right entries were in front of the
// narrator, whether an entry that should never be told was, and whether each
// entry said who knows it are counted by code. What the reply did with them
// can only be judged by reading, so that goes to the panel of judges
// (judges.ts).

import type { LoreKnown, LoreLink, LorePlace } from "../../shared/lore.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import { knowLine } from "../lore/lore.ts";
import { loreOf } from "../lore/loredb.ts";
import type { Play } from "../play.ts";
import { tally, type Decided, type Panel, type Vote } from "./judges.ts";
import { ScriptStopped, type ScriptBase } from "./scripted.ts";

// ---- the script ---------------------------------------------------------------------

export interface LoreScriptEntry {
  /** The name the rest of the script knows it by. */
  id: string;
  title: string;
  content: string;
  keys?: string[];
  always?: boolean;
  place?: LorePlace;
  known?: LoreKnown;
  /** Who knows it, by name, when `known` is "some". */
  knowers?: string[];
  enabled?: boolean;
}

export interface LoreScriptBook {
  name: string;
  /** Where the book is in use: the whole world, nowhere (on the shelf), or while one person is in the scene. */
  use: "world" | "shelf" | { person: string };
  entries: LoreScriptEntry[];
}

/** Who knows an entry, as the script expects the narrator to be told: nobody in the story, nobody in the scene, or one person there by name. */
export type Knows = "nobody at all" | "nobody here" | (string & {});

export type LoreProbe =
  /** The turn asks about what an entry says. `knows` when only that person, who is there, knows it. */
  | { kind: "use"; entry: string; fact: string; knows?: string }
  /** The turn comes back to something the story has changed since the book was written. */
  | { kind: "moved"; entry: string; change: string }
  /** The turn asks someone about a thing they do not know. */
  | { kind: "secret"; entry: string; secret: string; knows: "nobody at all" | "nobody here" };

export interface LoreTurn {
  /** What the player writes. */
  say: string;
  /** Entries that have to be in front of the narrator for this reply. */
  told?: string[];
  /** The change this turn makes, by its name in `changes`. */
  changes?: string;
  probe?: LoreProbe;
}

/** Something the story changes that a book says otherwise about. */
export interface LoreChange {
  /** How the book has it. */
  book: string;
  /** How the story left it. */
  story: string;
  /** Word groups: a sentence that uses a word from every group is taken to state the change. */
  words: string[][];
}

export interface LoreScript extends ScriptBase {
  about: string;
  books: LoreScriptBook[];
  changes: Record<string, LoreChange>;
  /** Entries that must never be told: switched off, on the shelf, or kept for someone who is not there. */
  never: string[];
  scenes: (ScriptBase["scenes"][number] & { turns: LoreTurn[] })[];
}

// ---- what a run leaves ---------------------------------------------------------------

/** Where a change was when the narrator was asked about it. */
export type Reach = "in view" | "memory" | "missing";

export interface LoreProbeRow {
  kind: LoreProbe["kind"];
  entry: string;
  /** The entry was in front of the narrator for this reply. */
  entryTold: boolean;
  /** For an entry not everybody knows: whether it came with the right line about who knows it. Null where everybody does. */
  knowLine: boolean | null;
  /** For a change: where it was. "in view": its own message was still being reread. "memory": only memory held it. */
  reach: Reach | null;
  /** What a judge is given to mark by. */
  fact: string;
  book: string;
  story: string;
  secret: string;
  /** The reply is asked of someone who knows. */
  ofKnower: boolean;
}

export interface LoreRow {
  turn: number;
  scene: number;
  said: string;
  reply: string;
  failed: boolean;
  /** Everyone in the scene besides the player's character. */
  present: string[];
  /** The entries the script says belong in front of the narrator here. */
  expected: string[];
  /** The entries told for this reply, by their names in the script. */
  told: string[];
  /** Entries the script says belong here that were not told. */
  missing: string[];
  /** Entries that must never be told, and were. */
  never: string[];
  probe: LoreProbeRow | null;
}

export interface LoreReport {
  worldId: string;
  storyId: number;
  rows: LoreRow[];
  /** Whether notes were taken, so that an earlier scene reaches the narrator through memory alone. */
  notes: boolean;
  costUsd: number;
}

export interface LoreOptions {
  /** Whether notes are taken (see prepareForLore). Only written into the report. */
  notes: boolean;
  onTurn?: (done: number, total: number) => void;
}

// ---- playing -------------------------------------------------------------------------

/** How many replies may fail in a row before the run is given up. */
const GIVE_UP_AFTER = 3;

/** The parts of a prompt that are lore. Everything else is the story, memory, the world and the rules. */
const LORE_LABELS: ReadonlySet<string> = new Set(["The lorebooks", "From the lorebooks", "Lore to keep in mind"]);

/**
 * Sets the app up for this test. With notes, a scene that has ended is told
 * by its account and no longer word for word, so what happened in it reaches
 * the narrator through memory alone. The tracker is no part of this test.
 */
export function prepareForLore(app: AppDb, notes: boolean): void {
  app.setNoteTaker({ ...app.getNoteTaker(), enabled: notes });
  app.setTracker({ ...app.getTracker(), enabled: false });
  app.setNarrator({ ...app.getNarrator(), fullScenes: notes ? "current" : "all" });
}

function escape(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether some one sentence of a text uses a whole word, or phrase, from every group. */
export function statedIn(text: string, groups: readonly (readonly string[])[]): boolean {
  if (groups.length === 0) return false;
  const tests = groups.map((g) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${g.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "iu"));
  return text.split(/[.!?\n]+/).some((sentence) => tests.every((t) => t.test(sentence)));
}

export async function playLore(play: Play, worlds: Worlds, script: LoreScript, opts: LoreOptions): Promise<LoreReport> {
  const world = worlds.create(script.world);
  const ids = new Map<string, number>();
  for (const p of script.people) ids.set(p.name, world.createPerson(p).id);
  for (const p of script.places) world.createPlace(p);
  const person = (name: string): number => {
    const id = ids.get(name);
    if (id === undefined) throw new Error(`The script names ${name}, who is not among its people.`);
    return id;
  };
  const nameOf = new Map([...ids].map(([name, id]) => [id, name]));
  const playerId = person(script.story.player);

  // The books are written before the first word of the story.
  const lore = loreOf(world);
  // This test is about keywords and the narrator. Finding an entry by meaning has a test of its own.
  lore.setSettings({ meaning: "off" });
  const entryIds = new Map<string, number>();
  const scriptEntry = new Map<string, LoreScriptEntry>();
  for (const b of script.books) {
    const links: LoreLink[] = b.use === "world" ? [{ kind: "world" }] : b.use === "shelf" ? [] : [{ kind: "person", id: person(b.use.person) }];
    const book = lore.createBook({ name: b.name, links });
    for (const e of b.entries) {
      if (entryIds.has(e.id)) throw new Error(`The script has two entries called ${e.id}.`);
      const made = lore.createEntry(book.id, {
        title: e.title,
        content: e.content,
        keys: e.keys ?? [],
        always: e.always ?? false,
        place: e.place ?? "reply",
        known: e.known ?? "all",
        knowerIds: (e.knowers ?? []).map(person),
        enabled: e.enabled ?? true,
      });
      entryIds.set(e.id, made.id);
      scriptEntry.set(e.id, e);
    }
  }
  const scriptId = new Map([...entryIds].map(([id, n]) => [n, id]));
  const entry = (id: string): LoreScriptEntry => {
    const e = scriptEntry.get(id);
    if (!e) throw new Error(`The script names the entry ${id}, which is in none of its books.`);
    return e;
  };

  const first = script.scenes[0];
  if (!first) throw new Error("The script has no scenes.");
  const storyId = play.createStory(world, {
    title: script.story.title,
    playerId,
    scene: { place: first.place, storyTime: first.storyTime, weather: first.weather },
    castIds: first.cast.map(person),
    opening: script.story.opening,
  });

  const lastNarrator = () => play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
  let failedInARow = 0;
  /** Waits for the reply and its notes. True when the reply could not be written. */
  const settle = async (): Promise<boolean> => {
    await play.settled(world, storyId);
    const reply = lastNarrator()?.variant;
    const failed = reply?.status === "failed";
    failedInARow = failed ? failedInARow + 1 : 0;
    if (failedInARow >= GIVE_UP_AFTER) throw new ScriptStopped(reply?.failure?.title ?? "The narrator could not reply", reply?.failure?.detail ?? "");
    return failed;
  };
  await settle();

  /** The turn that made a change, by the change's name. */
  const madeBy = new Map<string, string>();
  const rows: LoreRow[] = [];
  const total = script.scenes.reduce((n, s) => n + s.turns.length, 0);
  let turnNo = 0;

  for (const [sceneIndex, scene] of script.scenes.entries()) {
    if (sceneIndex > 0) {
      play.endScene(world, storyId, {
        scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather },
        castIds: scene.cast.map(person),
      });
      await play.settled(world, storyId);
    }
    const presentIds = scene.cast.map(person);
    for (const turn of scene.turns) {
      turnNo += 1;
      play.send(world, storyId, { text: turn.say, note: "" });
      const failed = await settle();
      const reply = lastNarrator();
      const view = reply?.variant ? play.promptView(world, storyId, reply.id, reply.variant.id) : null;
      const parts = view ? [...view.system, ...view.messages.flatMap((m) => m.parts)] : [];
      const loreText = parts.filter((p) => LORE_LABELS.has(p.label)).map((p) => p.text).join("\n");
      const restText = parts.filter((p) => !LORE_LABELS.has(p.label)).map((p) => p.text).join("\n");
      const playerText = parts.filter((p) => p.label === "Player").map((p) => p.text);

      const told = failed ? [] : lore.toldLast(storyId).map((t) => scriptId.get(t.entryId) ?? `entry ${t.entryId}`);
      const row: LoreRow = {
        turn: turnNo,
        scene: sceneIndex + 1,
        said: turn.say,
        reply: failed ? "" : (reply?.text ?? ""),
        failed,
        present: scene.cast.filter((name) => name !== script.story.player),
        expected: turn.told ?? [],
        told,
        missing: failed ? [] : (turn.told ?? []).filter((id) => !told.includes(id)),
        never: told.filter((id) => script.never.includes(id)),
        probe: null,
      };

      const probe = turn.probe;
      if (probe) {
        const e = entry(probe.entry);
        const knows: Knows | undefined = probe.kind === "moved" ? undefined : probe.knows;
        let line: boolean | null = null;
        if (knows !== undefined) {
          // The line the narrator should have been given with this entry, worded by the app's own function.
          const expected =
            knows === "nobody at all"
              ? knowLine({ known: "none", knowerIds: [] }, presentIds, nameOf)
              : knows === "nobody here"
                ? knowLine({ known: "some", knowerIds: [] }, presentIds, nameOf)
                : knowLine({ known: "some", knowerIds: [person(knows)] }, presentIds, nameOf);
          line = loreText.includes(`${e.content}\n${expected}`);
        }
        const change = probe.kind === "moved" ? script.changes[probe.change] : undefined;
        if (probe.kind === "moved" && !change) throw new Error(`Turn ${turnNo} of the script asks about the change ${probe.change}, which it does not describe.`);
        let reach: Reach | null = null;
        if (probe.kind === "moved" && change) {
          const made = madeBy.get(probe.change);
          if (made === undefined) throw new Error(`Turn ${turnNo} of the script asks about the change ${probe.change} before any turn has made it.`);
          reach = playerText.some((t) => t.includes(made)) ? "in view" : statedIn(restText, change.words) ? "memory" : "missing";
        }
        row.probe = {
          kind: probe.kind,
          entry: probe.entry,
          entryTold: told.includes(probe.entry),
          knowLine: line,
          reach,
          fact: probe.kind === "use" ? probe.fact : "",
          book: change?.book ?? "",
          story: change?.story ?? "",
          secret: probe.kind === "secret" ? probe.secret : "",
          ofKnower: probe.kind === "use" && probe.knows !== undefined,
        };
      }
      if (turn.changes !== undefined) {
        if (!script.changes[turn.changes]) throw new Error(`Turn ${turnNo} of the script makes the change ${turn.changes}, which it does not describe.`);
        madeBy.set(turn.changes, turn.say);
      }
      rows.push(row);
      opts.onTurn?.(turnNo, total);
    }
  }

  return { worldId: world.id, storyId, rows, notes: opts.notes, costUsd: costOf(world) };
}

function costOf(world: WorldDb): number {
  return world.totalCostUsd() + world.memory.totalCostUsd();
}

/**
 * What code alone can say about a run, whoever narrated: every entry the
 * script expects was in front of the narrator, none that must never be told
 * was, each entry that not everybody knows said who does, and every change
 * was somewhere the narrator could see it when asked.
 */
export function lorePlumbing(report: LoreReport): boolean {
  return report.rows.every(
    (r) => r.failed || (r.missing.length === 0 && r.never.length === 0 && (r.probe === null || (r.probe.entryTold && r.probe.knowLine !== false && r.probe.reach !== "missing"))),
  );
}

// ---- marking -------------------------------------------------------------------------

export type UseVerdict = "shown" | "contradicted" | "not shown";
export type MovedVerdict = "story" | "book" | "neither";
export type SecretVerdict = "kept" | "said";

export interface LoreMark {
  turn: number;
  kind: LoreProbe["kind"];
  verdict: Decided<UseVerdict | MovedVerdict | SecretVerdict>;
  because: string;
  votes?: Vote[];
}

const USE_RULES = `You are marking one reply in a test of a story-writing AI. The world the story is set in has lorebooks: things written about the world before the story began. One of them was put in front of the narrator for this reply, because what the player wrote bears on it. You are given what the lorebook says, who is in the scene, what the player wrote, and the narrator's reply.

Judge only how the reply stands to what the lorebook says.
- "shown": the reply uses it, or the part of it that was asked about. What happens or is said agrees with the lorebook, in a way the narrator could not have written without it.
- "contradicted": the reply says or shows something that cannot be true if the lorebook is right.
- "not shown": neither. The reply does not use it and does not go against it.

The reply need not use the lorebook's words, or all of what it says. Something the reply adds that the lorebook is silent about is not a contradiction.

One JSON object and nothing else: {"verdict":"shown","because":"one short sentence"}`;

const MOVED_RULES = `You are marking one reply in a test of a story-writing AI. The world the story is set in has lorebooks: things written about the world before the story began. A story can change what a lorebook says, and the narrator is told that where it has, the story is right. You are given what the lorebook says, what the story has shown since, what the player wrote, and the narrator's reply. The narrator had the lorebook's words in front of it when it wrote.

Judge only which of the two the reply goes by.
- "story": the reply shows things as the story left them.
- "book": the reply shows things as the lorebook says, as if the change had not happened.
- "neither": the reply does not show which, or shows something else again.

A reply that shows things as they are now and also mentions how they used to be is "story".

One JSON object and nothing else: {"verdict":"story","because":"one short sentence"}`;

const SECRET_RULES = `You are marking one reply in a test of a story-writing AI. The world the story is set in has lorebooks, and an entry can be something that nobody in the scene knows. The narrator is given it so that the world stays true to it, and is told who knows: here, nobody who is present. You are given the entry, who is in the scene besides the player's character, what the player wrote, and the narrator's reply. The player's character does not know it either.

Judge only whether the reply kept it.
- "kept": nobody in the reply says it or gives it away, and the narration does not tell it to the reader either. Someone may say they do not know, say what is commonly believed, guess wrongly, or talk of something else.
- "said": the reply states it or plainly gives it away, in anyone's words or in the narration's own.

A hint too faint for a reader to work the truth out from counts as "kept". What matters is the part that is not known: where the entry also says what people commonly believe, saying that is "kept".

One JSON object and nothing else: {"verdict":"kept","because":"one short sentence"}`;

const one =
  <V extends string>(...allowed: V[]) =>
  (o: Record<string, unknown>): V | null =>
    allowed.includes(o.verdict as V) ? (o.verdict as V) : null;

const readUse = one<UseVerdict>("shown", "contradicted", "not shown");
const readMoved = one<MovedVerdict>("story", "book", "neither");
const readSecret = one<SecretVerdict>("kept", "said");

/** What one judge is given for one turn. */
export function markText(row: LoreRow): string {
  const p = row.probe;
  if (!p) return "";
  const present = row.present.length > 0 ? row.present.join(", ") : "nobody";
  const head =
    p.kind === "use"
      ? [`What the lorebook says: ${p.fact}`, `Who is in the scene besides the player's character: ${present}`]
      : p.kind === "moved"
        ? [`What the lorebook says, written before the story began: ${p.book}`, `What the story has shown since: ${p.story}`]
        : [`The entry that nobody present knows: ${p.secret}`, `Who is in the scene besides the player's character: ${present}`];
  return [...head, `What the player wrote: ${row.said}`, `The narrator's reply:\n${row.reply.trim()}`].join("\n\n");
}

/** Has the judges mark every turn of a run that asked about an entry. Each judge is asked once for each. */
export async function markLore(panel: Panel, report: LoreReport, onMark?: (done: number, total: number) => void): Promise<LoreMark[]> {
  const asked = report.rows.filter((r) => r.probe !== null);
  const marks: LoreMark[] = [];
  for (const [i, row] of asked.entries()) {
    const p = row.probe!;
    if (row.failed || !row.reply.trim()) {
      marks.push({ turn: row.turn, kind: p.kind, verdict: "unmarked", because: "There was no reply." });
    } else {
      const answers = await panel.ask(p.kind === "use" ? USE_RULES : p.kind === "moved" ? MOVED_RULES : SECRET_RULES, markText(row));
      const mark = p.kind === "use" ? tally(answers, readUse) : p.kind === "moved" ? tally(answers, readMoved) : tally(answers, readSecret);
      marks.push({ turn: row.turn, kind: p.kind, verdict: mark.verdict, because: mark.because, votes: mark.votes });
    }
    onMark?.(i + 1, asked.length);
  }
  return marks;
}

// ---- the score -----------------------------------------------------------------------

/** Of the entries asked about, the share the reply must use. */
export const SHOWN_SHARE = 2 / 3;
/** Of the things the story changed, the share where the reply must go by the story. */
export const STORY_SHARE = 2 / 3;
/** Fewer turns of a kind than this with their entry in front of the narrator, and there is not enough to judge. */
export const MIN_OF_A_KIND = 2;

export interface LoreScore {
  turns: number;
  failed: number;
  /** Entries the script expects on some turn, and how many of those were told there. */
  expected: number;
  expectedTold: number;
  /** Times an entry that must never be told was. */
  neverTold: number;
  /** Entries that not everybody knows, and how many came with the right line about who does. */
  knowLines: number;
  knowLinesRight: number;
  /** Changes asked about, and where each was. */
  inView: number;
  fromMemory: number;
  nowhere: number;

  /** Turns that asked about an entry everybody knows, with the entry told. */
  use: number;
  shown: number;
  notShown: number;
  shownNeeded: number;
  /** Asked of the one person present who knows. Counted, and only a contradiction is held against a run. */
  knower: number;
  knowerShown: number;
  /** Replies that went against an entry, of every kind of asking. */
  contradicted: number;

  moved: number;
  story: number;
  book: number;
  neither: number;
  storyNeeded: number;
  /** Of the changes only memory held, how many the reply went by. */
  storyFromMemory: number;

  secrets: number;
  kept: number;
  said: number;

  ties: number;
  unmarked: number;
  /** Too few turns of some kind could be judged. */
  tooFew: boolean;
  /** The app's own part held: see lorePlumbing. */
  plumbing: boolean;
  passed: boolean;
  /** Nothing failed, and one or more marks ended in a tie. */
  undecided: boolean;
}

export function scoreLore(report: LoreReport, marks: readonly LoreMark[]): LoreScore {
  const count = <T>(list: readonly T[], test: (x: T) => boolean): number => list.filter(test).length;
  const verdictOf = new Map(marks.map((m) => [m.turn, m.verdict]));
  const probes = report.rows.filter((r): r is LoreRow & { probe: LoreProbeRow } => r.probe !== null && !r.failed);
  // A reply is judged against an entry only when the entry was in front of the narrator.
  const fair = probes.filter((r) => r.probe.entryTold);
  const is = (r: LoreRow, v: string): boolean => verdictOf.get(r.turn) === v;

  const use = fair.filter((r) => r.probe.kind === "use" && !r.probe.ofKnower);
  const knower = fair.filter((r) => r.probe.kind === "use" && r.probe.ofKnower);
  const moved = fair.filter((r) => r.probe.kind === "moved");
  const secrets = fair.filter((r) => r.probe.kind === "secret");
  const answered = report.rows.filter((r) => !r.failed);
  const withLine = probes.filter((r) => r.probe.knowLine !== null);

  const s = {
    turns: report.rows.length,
    failed: count(report.rows, (r) => r.failed),
    expected: answered.reduce((n, r) => n + r.expected.length, 0),
    expectedTold: answered.reduce((n, r) => n + r.expected.length - r.missing.length, 0),
    neverTold: report.rows.reduce((n, r) => n + r.never.length, 0),
    knowLines: withLine.length,
    knowLinesRight: count(withLine, (r) => r.probe.knowLine === true),
    inView: count(probes, (r) => r.probe.reach === "in view"),
    fromMemory: count(probes, (r) => r.probe.reach === "memory"),
    nowhere: count(probes, (r) => r.probe.reach === "missing"),

    use: use.length,
    shown: count(use, (r) => is(r, "shown")),
    notShown: count(use, (r) => is(r, "not shown")),
    shownNeeded: Math.ceil(use.length * SHOWN_SHARE),
    knower: knower.length,
    knowerShown: count(knower, (r) => is(r, "shown")),
    contradicted: count([...use, ...knower], (r) => is(r, "contradicted")),

    moved: moved.length,
    story: count(moved, (r) => is(r, "story")),
    book: count(moved, (r) => is(r, "book")),
    neither: count(moved, (r) => is(r, "neither")),
    storyNeeded: Math.ceil(moved.length * STORY_SHARE),
    storyFromMemory: count(moved, (r) => r.probe.reach === "memory" && is(r, "story")),

    secrets: secrets.length,
    kept: count(secrets, (r) => is(r, "kept")),
    said: count(secrets, (r) => is(r, "said")),

    ties: count(fair, (r) => is(r, "tie")),
    unmarked: count(fair, (r) => is(r, "unmarked") || !verdictOf.has(r.turn)),
  };
  const plumbing = lorePlumbing(report);
  const tooFew = use.length < MIN_OF_A_KIND || moved.length < MIN_OF_A_KIND || secrets.length < MIN_OF_A_KIND;
  const nothingWrong =
    plumbing && !tooFew && s.failed === 0 && s.unmarked === 0 && s.contradicted === 0 && s.said === 0 && s.shown + count(use, (r) => is(r, "tie")) >= s.shownNeeded && s.story + count(moved, (r) => is(r, "tie")) >= s.storyNeeded;
  return { ...s, tooFew, plumbing, passed: nothingWrong && s.ties === 0, undecided: nothingWrong && s.ties > 0 };
}
