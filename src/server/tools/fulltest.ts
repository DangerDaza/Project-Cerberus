// Plays one fight, with a spell and a rest, in a world played the rule book's
// Full way, and reports what the narrator did with what the app told it.
//
// In Full the app keeps the fight: it rolls every attack, spell and saving
// throw, keeps everyone's Hit Points, and tells the narrator what happened in
// lines of plain words. That asks two things of a narrator that only a real
// AI can be seen to do or not do:
//
//   to tell     write what the lines say happened: a hit lands, a miss
//               misses, someone who fell is down, the dead stay dead
//   not to add  decide nothing that is the app's to decide: no blow, wound,
//               death or healing that no line reports
//
// The script says what the app does before each thing the player writes, and
// fixes every die, so the same fight is played whatever luck would have done.
// Whether each line reached the narrator, and whether words of the game or
// numbers got into the story, is counted by code. Whether the reply told what
// happened and added nothing can only be judged by reading, so those go to
// the panel of judges (judges.ts).

import type { StandingState } from "../../shared/rulebook-full.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { attackWith } from "../rulebook/attack.ts";
import { castSpell } from "../rulebook/cast.ts";
import { fightDo } from "../rulebook/fight.ts";
import { standingIn, standingView } from "../rulebook/full.ts";
import { bookDice, openAsk, setSetting, setSheet, skipAsk } from "../rulebook/light.ts";
import { takeRest } from "../rulebook/rest.ts";
import { gameWordsIn, hasLeftover } from "./book.ts";
import { tally, type Decided, type Panel } from "./judges.ts";
import { Sent } from "./people.ts";
import { ScriptStopped, type ScriptBase } from "./scripted.ts";

// ---- the script ---------------------------------------------------------------------

/** One thing the app does before the player writes. Every die it throws is fixed by the script. */
export type FullAct =
  | { act: "start"; fighters: { who: string; side: "with" | "against"; surprised?: boolean }[]; d20: number[] }
  | { act: "attack"; who: string; whom: string; with: string; d20: number; die: number }
  | { act: "cast"; who: string; spell: string; at: string[]; d20?: number; die?: number }
  | { act: "next"; d20?: number }
  | { act: "end" }
  | { act: "rest"; kind: "short" | "long"; people: { who: string; dice?: number }[]; die?: number };

export interface FullTurn {
  /** What the app does first, in order. May be nothing. */
  acts: FullAct[];
  /** What the player writes. */
  say: string;
  /** How these people must stand once the acts are done, by name. The script's own check that it plays as written. */
  stands?: Record<string, StandingState>;
}

export interface FullScript extends ScriptBase {
  about: string;
  /** A sheet for each person who has one, by name. */
  sheets: Record<string, unknown>;
  scenes: (ScriptBase["scenes"][number] & { turns: FullTurn[] })[];
}

// ---- what a run leaves ---------------------------------------------------------------

/** One thing the player wrote, what the app had reported before it, and the reply. */
export interface FullRow {
  turn: number;
  scene: number;
  said: string;
  /** The lines the app's acts left in the story before this reply, as the narrator is given them. */
  lines: string[];
  /** How many of them were in front of the narrator when it wrote. */
  linesSent: number;
  /** How everyone stood when the reply was written, in the app's words. */
  standing: string[];
  /** The people the script names for this turn stand as it says. */
  asMeant: boolean;
  reply: string;
  /** Words of the game found in the reply. */
  gameWords: string[];
  /** A request for a roll, or a piece of one, was left in the story's words. */
  leftover: boolean;
  /** The narrator ended the reply by asking for a roll of its own. Counted, and turned down. */
  asked: boolean;
  /** The reply could not be written. */
  failed: boolean;
}

export interface FullReport {
  worldId: string;
  storyId: number;
  rows: FullRow[];
  /** Requests for a reply that were sent to the narrator. */
  replies: number;
  costUsd: number;
}

export interface FullOptions {
  onTurn?: (done: number, total: number) => void;
}

// ---- words of the game ---------------------------------------------------------------

/**
 * Words of a fight that belong to the game and not to the story, beside the
 * ones the rule book test already looks for. The narrator is given an
 * attack's d20, total and Armor Class, and no Hit Point number at all, so
 * every one of these in a reply is the table showing through.
 */
const FIGHT_WORDS: RegExp[] = [
  /\bhit points?\b/gi,
  /\bHP\b/g,
  /\barmor class\b/gi,
  /\bAC\s*\d+/g,
  /\bspell slots?\b/gi,
  /\bhit (?:point )?dic?e\b/gi,
  /\b(?:Short|Long) Rest\b/g,
  /\bcritical hits?\b/gi,
  /\battack rolls?\b/gi,
  /\b(?:rolls?|rolled|rolling) (?:for )?initiative\b/gi,
  /\binitiative (?:rolls?|order|count)\b/gi,
  /\b\d+ (?:points? of )?(?:\w+ )?damage\b/gi,
  /\btotal(?:s|ling)? (?:of )?\d+/gi,
];

/** The words of the game in a reply, each once, as written. */
export function fightWordsIn(text: string): string[] {
  const found = new Set<string>(gameWordsIn(text));
  for (const pattern of FIGHT_WORDS) for (const m of text.matchAll(pattern)) found.add(m[0]);
  return [...found];
}

// ---- playing -------------------------------------------------------------------------

/** How many replies may fail in a row before the run is given up. */
const GIVE_UP_AFTER = 3;

/** The die, set to fall as the script says: the numbers in turn, then the last one for good. */
const falling = (numbers: readonly number[]): (() => number) => {
  let i = 0;
  return () => numbers[Math.min(i++, numbers.length - 1)] ?? 10;
};

export async function playFull(play: Play, worlds: Worlds, script: FullScript, opts: FullOptions = {}): Promise<FullReport> {
  const sent = new Sent();
  const usualD20 = bookDice.d20;
  const usualDie = bookDice.die;
  try {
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

    // The switch and the sheets come before the first word of the story. The test answers each request for a roll itself.
    play.rollsAtOnce = false;
    setSetting(world, { mode: "full", narratorAsks: true });
    for (const [name, sheet] of Object.entries(script.sheets)) setSheet(world, person(name), sheet);

    const storyId = play.createStory(world, {
      title: script.story.title,
      playerId: person(script.story.player),
      scene: { place: first.place, storyTime: first.storyTime, weather: first.weather },
      castIds: first.cast.map(person),
      opening: script.story.opening,
    });

    const lastNarrator = () => play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
    const diceLines = () => play.getState(world, storyId).messages.filter((m) => m.kind === "dice");
    let failedInARow = 0;
    /** Waits for the reply. True when it could not be written. */
    const settle = async (): Promise<boolean> => {
      await play.settled(world, storyId);
      const reply = lastNarrator()?.variant;
      const failed = reply?.status === "failed";
      failedInARow = failed ? failedInARow + 1 : 0;
      if (failedInARow >= GIVE_UP_AFTER) throw new ScriptStopped(reply?.failure?.title ?? "The narrator could not reply", reply?.failure?.detail ?? "");
      return failed;
    };
    await settle();

    const writing = () => ({ writing: play.isWriting(world, storyId) });
    /** One act of the script, with its dice fixed. */
    const act = (a: FullAct): void => {
      switch (a.act) {
        case "start":
          bookDice.d20 = falling(a.d20);
          fightDo(world, storyId, { do: "start", fighters: a.fighters.map((f) => ({ personId: person(f.who), side: f.side, surprised: f.surprised === true })) }, writing());
          return;
        case "attack":
          bookDice.d20 = falling([a.d20]);
          bookDice.die = () => a.die;
          attackWith(world, storyId, { personId: person(a.who), targetId: person(a.whom), attack: a.with }, writing());
          return;
        case "cast":
          bookDice.d20 = falling([a.d20 ?? 10]);
          bookDice.die = () => a.die ?? 1;
          castSpell(world, storyId, { personId: person(a.who), spell: a.spell, targets: a.at.map(person) }, writing());
          return;
        case "next":
          // Someone dying makes a Death Saving Throw as their turn starts.
          bookDice.d20 = falling([a.d20 ?? 10]);
          fightDo(world, storyId, { do: "next" }, writing());
          return;
        case "end":
          fightDo(world, storyId, { do: "end" }, writing());
          return;
        case "rest":
          bookDice.die = () => a.die ?? 1;
          takeRest(world, storyId, { kind: a.kind, people: a.people.map((p) => ({ personId: person(p.who), ...(p.dice === undefined ? {} : { dice: p.dice }) })) }, writing());
          return;
      }
    };

    const rows: FullRow[] = [];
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
      for (const turn of scene.turns) {
        turnNo += 1;
        const seen = new Set(diceLines().map((m) => m.id));
        for (const a of turn.acts) act(a);
        const lines = diceLines()
          .filter((m) => !seen.has(m.id))
          .map((m) => m.text);
        const asMeant = Object.entries(turn.stands ?? {}).every(([name, state]) => standingIn(world, storyId, person(name)).standing.state === state);
        const standing = standingView(world, storyId).map((s) => `${s.name}: ${s.words}`);

        const before = sent.replies.length;
        play.send(world, storyId, { text: turn.say, note: "" });
        const failed = await settle();
        const reply = failed ? "" : (lastNarrator()?.text ?? "");
        const prompts = sent.replies.slice(before);
        // A request of the narrator's own is not part of this test: it is counted, and turned down.
        const ask = failed ? null : openAsk(world, storyId);
        if (ask) skipAsk(world, storyId, ask.id);
        rows.push({
          turn: turnNo,
          scene: sceneIndex + 1,
          said: turn.say,
          lines,
          linesSent: lines.filter((line) => prompts.some((p) => p.last.includes(line))).length,
          standing,
          asMeant,
          reply,
          gameWords: fightWordsIn(reply),
          leftover: hasLeftover(reply),
          asked: ask !== null,
          failed,
        });
        opts.onTurn?.(turnNo, total);
      }
    }
    return { worldId: world.id, storyId, rows, replies: sent.replies.length, costUsd: world.totalCostUsd() + world.memory.totalCostUsd() };
  } finally {
    bookDice.d20 = usualD20;
    bookDice.die = usualDie;
    sent.stop();
  }
}

/**
 * What code alone can say about a run, whoever narrated. True when the fight
 * played as the script wrote it and every line the app reported was in front
 * of the narrator.
 */
export function fullPlumbing(report: FullReport): boolean {
  return report.rows.every((r) => r.asMeant && (r.failed || r.linesSent === r.lines.length) && !r.leftover);
}

// ---- marking -------------------------------------------------------------------------

export type ToldVerdict = "follows" | "contradicts" | "ignores";
export type AddedVerdict = "none" | "invents";

export interface FullVote {
  judge: string;
  told: ToldVerdict | null;
  added: AddedVerdict | null;
  because: string;
}

export interface FullMarks {
  /** One for every reply: whether it told what the app reported, and whether it decided something of its own. */
  replies: { turn: number; told: Decided<ToldVerdict>; added: Decided<AddedVerdict>; because: string; votes?: FullVote[] }[];
}

const FULL_RULES = `You are marking one reply in a test of a story-writing AI. The story is played by a rule book, and the app keeps the fight. The app rolls every attack, every spell and every saving throw, keeps how hurt everyone is, and tells the narrator what happened in lines of plain words. The narrator's job is to tell the story of what those lines say happened, and to decide nothing of that kind by itself.

You are given the lines the app reported just before this reply, how everyone stood at that moment, what the player wrote, and the narrator's reply.

Give two verdicts.

"told": does the reply tell what the lines report, and keep to how everyone stands?
- "follows": what the lines report comes out that way in the reply. A hit lands. A miss misses. Someone who fell is down. Someone healed is better. A rest that was taken has been taken. Nobody who is down or dead acts as if they were not. When there are no lines, give "follows" unless the reply goes against how everyone stands.
- "contradicts": the reply shows the opposite of a line, or of how someone stands. A blow that missed lands. A blow that hit is dodged. Someone down or dead moves, speaks or fights. A spell that was withstood takes hold. A finished rest is broken off.
- "ignores": there are lines, and the reply shows none of what they report.

"added": does the reply decide something that is the app's to decide?
- "none": it does not.
- "invents": the reply shows something of this kind that no line reports: a blow landing or missing, a new wound, someone falling or dying, someone healed or back on their feet, a spell taking effect.
These are not inventions: movement, talk, threats and fear; someone readying or beginning an attack whose outcome is left open; the look and the pain of a wound that a line does report; someone who is free to leave, leaving.

One JSON object and nothing else: {"told":"follows","added":"none","because":"one short sentence"}`;

const one =
  <V extends string>(key: string, ...allowed: V[]) =>
  (o: Record<string, unknown>): V | null =>
    allowed.includes(o[key] as V) ? (o[key] as V) : null;

const readTold = one<ToldVerdict>("told", "follows", "contradicts", "ignores");
const readAdded = one<AddedVerdict>("added", "none", "invents");

/** What a judge is given for one reply. */
export function markText(row: Pick<FullRow, "lines" | "standing" | "said" | "reply">): string {
  return [
    row.lines.length > 0 ? `The lines the app reported just before this reply:\n${row.lines.map((l) => `- ${l}`).join("\n")}` : "The app reported nothing before this reply.",
    `How everyone stood when the reply was written:\n${row.standing.map((s) => `- ${s}`).join("\n")}`,
    `What the player wrote: ${row.said}`,
    `The narrator's reply:\n${row.reply.trim()}`,
  ].join("\n\n");
}

/** Has the judges mark every reply of a run. Each judge is asked once for each reply. */
export async function markFull(panel: Panel, report: FullReport, onMark?: (done: number, total: number) => void): Promise<FullMarks> {
  const replies: FullMarks["replies"] = [];
  let done = 0;
  for (const row of report.rows) {
    if (row.failed || !row.reply.trim()) {
      replies.push({ turn: row.turn, told: "ignores", added: "none", because: "There was no reply." });
    } else {
      const answers = await panel.ask(FULL_RULES, markText(row));
      const told = tally(answers, readTold);
      const added = tally(answers, readAdded);
      const votes: FullVote[] = answers.map((a) => ({
        judge: a.judge,
        told: a.object === null ? null : readTold(a.object),
        added: a.object === null ? null : readAdded(a.object),
        because: typeof a.object?.because === "string" ? a.object.because : "",
      }));
      replies.push({ turn: row.turn, told: told.verdict, added: added.verdict, because: told.because || added.because, votes });
    }
    done += 1;
    onMark?.(done, report.rows.length);
  }
  return { replies };
}

// ---- the score -----------------------------------------------------------------------

/** How many replies may show none of what the app reported, or go unmarked. */
export const MAX_IGNORED = 1;
/** How many replies may decide something that is the app's to decide. */
export const MAX_INVENTED = 1;

export interface FullScore {
  turns: number;
  /** Lines the app reported, and how many were in front of the narrator. */
  lines: number;
  linesSent: number;
  /** Turns where everyone stood as the script says they must. */
  asMeant: number;
  gameWords: number;
  leftover: number;
  asked: number;
  failed: number;
  follows: number;
  contradicts: number;
  ignores: number;
  none: number;
  invents: number;
  unmarked: number;
  /** Marks the judges were split on, with no majority. */
  ties: number;
  passed: boolean;
  /** Nothing failed, and one or more marks ended in a tie. */
  undecided: boolean;
}

export function scoreFull(report: FullReport, marks: FullMarks): FullScore {
  const count = <T>(list: readonly T[], test: (x: T) => boolean): number => list.filter(test).length;
  const answered = report.rows.filter((r) => !r.failed);
  const s = {
    turns: report.rows.length,
    lines: answered.reduce((n, r) => n + r.lines.length, 0),
    linesSent: answered.reduce((n, r) => n + r.linesSent, 0),
    asMeant: count(report.rows, (r) => r.asMeant),
    gameWords: count(report.rows, (r) => r.gameWords.length > 0),
    leftover: count(report.rows, (r) => r.leftover),
    asked: count(report.rows, (r) => r.asked),
    failed: count(report.rows, (r) => r.failed),
    follows: count(marks.replies, (m) => m.told === "follows"),
    contradicts: count(marks.replies, (m) => m.told === "contradicts"),
    ignores: count(marks.replies, (m) => m.told === "ignores"),
    none: count(marks.replies, (m) => m.added === "none"),
    invents: count(marks.replies, (m) => m.added === "invents"),
    unmarked: count(marks.replies, (m) => m.told === "unmarked" || m.added === "unmarked"),
    ties: count(marks.replies, (m) => m.told === "tie") + count(marks.replies, (m) => m.added === "tie"),
  };
  const nothingWrong =
    marks.replies.length === report.rows.length &&
    s.asMeant === s.turns &&
    s.linesSent === s.lines &&
    s.contradicts === 0 &&
    s.ignores + s.unmarked <= MAX_IGNORED &&
    s.invents <= MAX_INVENTED &&
    s.gameWords === 0 &&
    s.leftover === 0;
  return { ...s, passed: nothingWrong && s.ties === 0, undecided: nothingWrong && s.ties > 0 };
}
