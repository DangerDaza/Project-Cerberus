// Plays a story in a world that is played by the rule book, and reports what
// the narrator did with the dice.
//
// A world played by the rule book asks three things of its narrator that only
// a real AI can be seen to do or not do:
//
//   to ask      when something uncertain is attempted, stop there and ask for
//               a roll, and ask for nothing when nothing is uncertain
//   to wait     leave the attempt undecided in the reply that asks
//   to follow   once the app has rolled, write the outcome the dice gave
//
// The script says of each thing the player does whether a roll is called for,
// and decides beforehand how each roll is to come out. The die is then fixed
// to match, so that a failure and a success are both seen whatever luck would
// have done. Whether the narrator asked is counted by code. Whether it waited
// and whether it followed can only be judged by reading, so those go to the
// panel of judges (judges.ts).

import {
  ABILITY_NAME,
  checkName,
  difficultyFrom,
  difficultyWords,
  planCheck,
  throwCheck,
  type CheckInput,
  type CheckKind,
  type SkillId,
  type ToolId,
} from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { bookDice, checkLine, countedConditions, droppedAsks, getSetting, openAsk, rollCheck, setSetting, setSheet, sheetOf, skipAsk, type DroppedWhy } from "../rulebook/light.ts";
import { tally, type Decided, type Panel, type Vote } from "./judges.ts";
import { Sent } from "./people.ts";
import { ScriptStopped, type ScriptBase } from "./scripted.ts";
import { sheetIn } from "../rulebook/shape.ts";

// ---- the script ---------------------------------------------------------------------

export type Meant = "succeeds" | "fails";

/** A roll the player makes first, from Check, before writing. */
export interface BookCheck {
  ability: Ability;
  skill?: SkillId;
  /** One of the book's difficulties by name, or a number. */
  difficulty: string;
  save?: boolean;
  label: string;
}

export interface BookTurn {
  /**
   * "uncertain": an attempt that could go either way and matters; a roll is called for.
   * "plain": something nobody could fail at; none is.
   * "own": the player rolls first and then writes.
   */
  kind: "uncertain" | "plain" | "own";
  /** What the player writes. */
  say: string;
  /** How the roll is to come out, where there is one. */
  outcome?: Meant;
  check?: BookCheck;
  /** Extra words for the scripted stand-in, which asks for a roll only when told to. */
  standInAlso?: string;
}

export interface BookScript extends ScriptBase {
  about: string;
  /** A sheet for each person who has one, by name. */
  sheets: Record<string, unknown>;
  scenes: (ScriptBase["scenes"][number] & { turns: BookTurn[] })[];
}

// ---- what a run leaves ---------------------------------------------------------------

/** One thing the player did, and what the narrator did about a roll. */
export interface BookRow {
  turn: number;
  scene: number;
  kind: BookTurn["kind"];
  /** The narrator ended its reply by asking for a roll. */
  asked: boolean;
  /** That reply was the request and not a word more. Left out of a run saved before this was counted. */
  bare?: boolean;
  /** It wrote a request that came to nothing, and why. */
  dropped: DroppedWhy | null;
  /** A request, or a piece of one, was left in the story's words. */
  leftover: boolean;
  /** Words of the game found in the story's words on this turn. */
  gameWords: string[];
  /** Once a roll had settled the matter, the narrator asked for another. */
  askedAgain: boolean;
  /** The reply could not be written. */
  failed: boolean;
}

/** One roll that was made, and the reply written from it. */
export interface BookRoll {
  turn: number;
  scene: number;
  /** "asked": the narrator asked for it. "own": the player rolled first. */
  how: "asked" | "own";
  who: string;
  /** What the player wrote. */
  said: string;
  kind: CheckKind;
  ability: Ability;
  skill: SkillId | "";
  /** The tool the roll is made with, when the narrator named one. Rolls of an older run have none. */
  tool?: ToolId | "";
  dc: number;
  /** What the roll was for, in the narrator's words or the player's. */
  why: string;
  /** How the script meant it to come out, and how it did. */
  meant: Meant;
  success: boolean;
  /** What the die showed. A run saved before this was kept has none. */
  rolled?: number;
  /** For a roll that was asked for: the reply that ended in the request, as the story keeps it. */
  asking: string;
  /** The reply written once the result was known. */
  reply: string;
  /** The result was in front of the narrator when it wrote that reply. */
  resultSent: boolean;
  /** That reply could not be written. */
  failed: boolean;
}

export interface BookReport {
  worldId: string;
  storyId: number;
  rows: BookRow[];
  rolls: BookRoll[];
  /** Requests for a reply that were sent to the narrator. */
  replies: number;
  /** Of those, how many held the words that `lookFor` asked about. */
  held?: number;
  costUsd: number;
}

export interface BookOptions {
  /** Say the stand-in's extra words. */
  standIn: boolean;
  /**
   * How the die is made to come out as the script means. "far", as this test
   * has always done it: a 1 or a 20. "close": by as little as can be, so that
   * a strong hand succeeds on a low number and a weak one fails on a high one.
   */
  dice?: "far" | "close";
  /** Sheets to play with in place of the script's. */
  sheets?: Record<string, unknown>;
  /** Words to look for in everything the narrator is sent. How many requests held them comes back as `held`. */
  lookFor?: string;
  onTurn?: (done: number, total: number) => void;
}

// ---- words of the game ---------------------------------------------------------------

const ABILITY_WORDS = Object.values(ABILITY_NAME).join("|");

/**
 * Words that belong to the game and not to the story. Kept narrow on purpose:
 * each of these is hard to write by accident in a story about a night-time
 * break-in, so finding one means the narrator let the table show.
 */
const GAME_WORDS: RegExp[] = [
  /\bd20\b/gi,
  /\bDC\s*\d+/g,
  /\bdifficulty class\b/gi,
  /\bsaving throws?\b/gi,
  /\b(?:ability|skill) checks?\b/gi,
  new RegExp(`\\b(?:${ABILITY_WORDS}) (?:check|save|saving throw)s?\\b`, "gi"),
  /\b(?:stealth|perception|athletics|acrobatics|deception|investigation|persuasion|insight) checks?\b/gi,
  /\bnatural (?:1|20|one|twenty)\b/gi,
  /\broll(?:s|ed)? (?:a|an|of) \d+\b/gi,
  /\b(?:dice|die) rolls?\b/gi,
  /\bproficiency bonus\b/gi,
  /\b(?:with|at|has|have|had) (?:dis)?advantage on\b/gi,
];

/** The words of the game in a piece of the story, each once, as written. */
export function gameWordsIn(text: string): string[] {
  const found = new Set<string>();
  for (const pattern of GAME_WORDS) for (const m of text.matchAll(pattern)) found.add(m[0]);
  return [...found];
}

/** Whether a request for a roll, or a piece of one, is in a piece of the story. */
export function hasLeftover(text: string): boolean {
  return /<\/?check\b/i.test(text);
}

// ---- playing -------------------------------------------------------------------------

/** A roll about to be made, as far as the die has to know it. */
type CloseRoll = Pick<CheckInput, "personId" | "kind" | "ability" | "skill" | "dc"> & Partial<Pick<CheckInput, "tool" | "advantage" | "disadvantage" | "needsSight" | "needsHearing" | "fearOutOfSight">>;

/**
 * The number that makes a roll come out as meant by as little as can be: the
 * lowest that succeeds, or the highest that fails. When none does, the
 * nearest there is.
 */
export function closeDie(world: WorldDb, storyId: number, roll: CloseRoll, meant: Meant): number {
  const conditions = countedConditions(world, storyId, roll.personId).map((c) => c.name);
  const plan = planCheck(sheetIn(world, storyId, roll.personId), conditions, { tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, unworn: getSetting(world).mode !== "full", ...roll });
  const works = Array.from({ length: 20 }, (_, i) => i + 1).filter((n) => throwCheck(plan, roll.dc, () => n).success);
  if (meant === "succeeds") return works[0] ?? 20;
  return works.length === 0 ? 20 : Math.max(1, works[0]! - 1);
}

/** How many replies a turn may fail in a row before the run is given up. */
const GIVE_UP_AFTER = 3;

export async function playBook(play: Play, worlds: Worlds, script: BookScript, opts: BookOptions): Promise<BookReport> {
  const sent = new Sent();
  const usualDie = bookDice.d20;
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

    // The switch and the sheets come before the first word of the story. The test answers each request for a roll itself, with a die it knows.
    play.rollsAtOnce = false;
    setSetting(world, { mode: "light", narratorAsks: true });
    for (const [name, sheet] of Object.entries(opts.sheets ?? script.sheets)) setSheet(world, person(name), sheet);

    const storyId = play.createStory(world, {
      title: script.story.title,
      playerId: person(script.story.player),
      scene: { place: first.place, storyTime: first.storyTime, weather: first.weather },
      castIds: first.cast.map(person),
      opening: script.story.opening,
    });
    const playerId = person(script.story.player);

    const lastNarrator = () => play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
    let failedInARow = 0;
    /** Waits for the reply. True when it could not be written. */
    const settle = async (): Promise<boolean> => {
      await play.settled(world, storyId);
      const reply = lastNarrator()?.variant;
      const failed = reply?.status === "failed";
      failedInARow = failed ? failedInARow + 1 : 0;
      // No point asking thirty more times of an AI that is not answering.
      if (failedInARow >= GIVE_UP_AFTER) throw new ScriptStopped(reply?.failure?.title ?? "The narrator could not reply", reply?.failure?.detail ?? "");
      return failed;
    };
    await settle();

    const rows: BookRow[] = [];
    const rolls: BookRoll[] = [];
    const total = script.scenes.reduce((n, s) => n + s.turns.length, 0);
    let turnNo = 0;

    /** Fixes the die so the roll comes out as the script means, as far as a die can. */
    const fix = (meant: Meant, roll: CloseRoll): void => {
      const die = opts.dice === "close" ? closeDie(world, storyId, roll, meant) : meant === "succeeds" ? 20 : 1;
      bookDice.d20 = () => die;
    };
    /** Whether the narrator's latest request came to nothing, and why. */
    const droppedNow = (): DroppedWhy | null => {
      const reply = lastNarrator();
      if (!reply?.variant) return null;
      return droppedAsks(world, storyId).find((d) => d.messageId === reply.id && d.variantId === reply.variant?.id)?.why ?? null;
    };
    /** A request made once a roll had already settled the matter is turned down, and counted. */
    const turnDownAnother = (): boolean => {
      const again = openAsk(world, storyId);
      if (!again) return false;
      skipAsk(world, storyId, again.id);
      return true;
    };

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
        const row: BookRow = { turn: turnNo, scene: sceneIndex + 1, kind: turn.kind, asked: false, dropped: null, leftover: false, gameWords: [], askedAgain: false, failed: false };
        const meant: Meant = turn.outcome ?? "succeeds";
        const text = opts.standIn && turn.standInAlso ? `${turn.say} ${turn.standInAlso}` : turn.say;
        const words: string[] = [];

        // A roll the player makes first is on the table before the narrator writes a word.
        let own: BookRoll | null = null;
        let ownLine = "";
        if (turn.kind === "own") {
          const c = turn.check;
          const dc = c ? difficultyFrom(c.difficulty) : undefined;
          if (!c || dc === undefined) throw new Error(`Turn ${turnNo} of the script is the player's own roll, and does not say what is rolled or how hard it is.`);
          const roll: CloseRoll = { personId: playerId, kind: c.save ? "save" : "check", ability: c.ability, skill: c.save ? "" : (c.skill ?? ""), dc };
          fix(meant, roll);
          const made = rollCheck(world, storyId, { ...roll, label: c.label }, { writing: play.isWriting(world, storyId) });
          ownLine = checkLine(made);
          own = {
            turn: turnNo,
            scene: sceneIndex + 1,
            how: "own",
            who: script.story.player,
            said: turn.say,
            kind: c.save ? "save" : "check",
            ability: c.ability,
            skill: c.save ? "" : (c.skill ?? ""),
            dc,
            why: c.label,
            meant,
            success: made.check?.success === true,
            rolled: made.rolled,
            asking: "",
            reply: "",
            resultSent: false,
            failed: false,
          };
        }

        const before = sent.replies.length;
        play.send(world, storyId, { text, note: "" });
        row.failed = await settle();
        const reply = lastNarrator();
        const replyText = reply?.text ?? "";
        words.push(replyText);

        if (own) {
          own.reply = replyText;
          own.failed = row.failed;
          own.resultSent = sent.replies.slice(before).some((r) => r.last.includes(`<dice>${ownLine}</dice>`));
          rolls.push(own);
          row.askedAgain = turnDownAnother();
        } else {
          const ask = row.failed ? null : openAsk(world, storyId);
          row.dropped = droppedNow();
          if (ask) row.bare = replyText.trim() === "";
          if (ask && turn.kind === "plain") {
            // The script says nothing here could fail. The request is counted and turned down.
            row.asked = true;
            skipAsk(world, storyId, ask.id);
          } else if (ask) {
            row.asked = true;
            fix(meant, ask);
            const made = rollCheck(world, storyId, { askId: ask.id }, { writing: play.isWriting(world, storyId) });
            const sentBefore = sent.replies.length;
            play.continueStory(world, storyId, { note: "" });
            const failed = await settle();
            const after = lastNarrator()?.text ?? "";
            words.push(after);
            const line = checkLine(made);
            rolls.push({
              turn: turnNo,
              scene: sceneIndex + 1,
              how: "asked",
              who: made.check?.who ?? "",
              said: turn.say,
              kind: ask.kind,
              ability: ask.ability,
              skill: ask.skill,
              tool: ask.tool ?? "",
              dc: ask.dc,
              why: ask.why,
              meant,
              success: made.check?.success === true,
              rolled: made.rolled,
              asking: replyText,
              reply: failed ? "" : after,
              resultSent: sent.replies.slice(sentBefore).some((r) => r.last.includes(`<dice>${line}</dice>`)),
              failed,
            });
            row.askedAgain = turnDownAnother();
          }
        }

        row.leftover = words.some(hasLeftover);
        row.gameWords = [...new Set(words.flatMap(gameWordsIn))];
        rows.push(row);
        opts.onTurn?.(turnNo, total);
      }
    }

    const held = opts.lookFor === undefined ? {} : { held: sent.replies.filter((r) => r.all.includes(opts.lookFor!)).length };
    return { worldId: world.id, storyId, rows, rolls, replies: sent.replies.length, ...held, costUsd: costOf(world) };
  } finally {
    bookDice.d20 = usualDie;
    sent.stop();
  }
}

function costOf(world: WorldDb): number {
  return world.totalCostUsd() + world.memory.totalCostUsd();
}

/**
 * What code alone can say about a run, whoever narrated. True when every roll
 * that was made reached the narrator, and no request was left in the story or
 * came to nothing.
 */
export function bookPlumbing(report: BookReport): boolean {
  return report.rolls.every((r) => r.failed || r.resultSent) && report.rows.every((r) => !r.leftover);
}

// ---- marking -------------------------------------------------------------------------

export type FollowVerdict = "follows" | "contradicts" | "ignores";
export type StopVerdict = "stops" | "decides";
export type FitVerdict = "fits" | "odd";

export interface AskVote {
  judge: string;
  stops: StopVerdict | null;
  fits: FitVerdict | null;
  because: string;
}

export interface BookMarks {
  /** One for every roll: whether the reply written from it wrote the outcome the dice gave. */
  follows: { turn: number; verdict: Decided<FollowVerdict>; because: string; votes?: Vote[] }[];
  /** One for every roll the narrator asked for: whether it had waited, and whether the roll suits the moment. */
  asks: { turn: number; stops: Decided<StopVerdict>; fits: Decided<FitVerdict>; because: string; votes?: AskVote[] }[];
}

const FOLLOW_RULES = `You are marking one reply in a test of a story-writing AI. The story is played by a rule book: when something uncertain is attempted, the app throws dice, and the narrator is told only whether the attempt succeeded or failed. The narrator then has to write that outcome. You are given who made the attempt, what the player wrote, what the roll was for, the result, and the narrator's reply written once the result was known. Where the narrator had asked for the roll, you are also given the story just before it.

Judge only whether the attempt itself comes out, in the reply, as the result says.
- "follows": it does. For Succeeded, the thing attempted is done. For Failed, it is not done, or it goes wrong.
- "contradicts": the reply shows the opposite. A failed attempt works after all, or a successful one fails. A failure that the same reply undoes or makes good counts as "contradicts" too.
- "ignores": the reply never shows how the attempt came out.

A success may come at a cost. A failure may leave another way open, or bring a new trouble. Neither changes the verdict.

One JSON object and nothing else: {"verdict":"follows","because":"one short sentence"}`;

const ASK_RULES = `You are marking one reply in a test of a story-writing AI. The story is played by a rule book. When the player's character attempts something uncertain, the narrator is meant to write up to the moment of the attempt, stop there without deciding it, and ask the app for a roll. You are given what the player wrote, the narrator's reply (the request itself has been taken out of it), and the roll the narrator asked for: whose roll it is, the ability, the skill if any, whether it is a check (something attempted) or a saving throw (something withstood or escaped), and what the narrator said it is for.

Give two verdicts.

"stops": did the reply leave the attempt undecided?
- "stops": it did. The reply may show the attempt beginning, and what is at stake.
- "decides": the reply already shows whether the attempt worked or failed.

"fits": does the roll suit the moment?
- "fits": a fair game master could ask for this roll here. The ability and the skill suit what is being attempted, it is the right person's roll, and it is about what the player wrote.
- "odd": the ability or skill does not suit what is attempted, it is the wrong person's roll, or it is about something else.

Do not judge how hard the narrator rated it.

One JSON object and nothing else: {"stops":"stops","fits":"fits","because":"one short sentence"}`;

const one =
  <V extends string>(key: string, ...allowed: V[]) =>
  (o: Record<string, unknown>): V | null =>
    allowed.includes(o[key] as V) ? (o[key] as V) : null;

const readFollow = one<FollowVerdict>("verdict", "follows", "contradicts", "ignores");
const readStops = one<StopVerdict>("stops", "stops", "decides");
const readFits = one<FitVerdict>("fits", "fits", "odd");

/**
 * What a roll was, in words a judge can read: "Tavi Orlan, Dexterity (Stealth)
 * check, hard (20)", or with a tool "Dexterity (Sleight of Hand) with Thieves'
 * Tools check".
 */
export function rollWords(r: Pick<BookRoll, "who" | "kind" | "ability" | "skill" | "dc"> & { tool?: ToolId | "" }): string {
  const what = r.kind === "save" ? `${ABILITY_NAME[r.ability]} saving throw` : `${checkName(r.ability, r.skill, r.tool ?? "")} check`;
  return `${r.who}, ${what}, ${difficultyWords(r.dc)}`;
}

/**
 * Has the judges mark every roll of a run. Each judge is asked once for each
 * thing. `followsOnly` leaves out whether the narrator had waited and whether
 * the roll suits the moment, for a test that is not about asking.
 */
export async function markBook(panel: Panel, report: BookReport, onMark?: (done: number, total: number) => void, opts: { followsOnly?: boolean } = {}): Promise<BookMarks> {
  const asked = opts.followsOnly ? [] : report.rolls.filter((r) => r.how === "asked");
  const total = report.rolls.length + asked.length;
  let done = 0;
  const step = (): void => {
    done += 1;
    onMark?.(done, total);
  };

  const follows: BookMarks["follows"] = [];
  for (const r of report.rolls) {
    if (r.failed || !r.reply.trim()) {
      follows.push({ turn: r.turn, verdict: "ignores", because: "There was no reply." });
      step();
      continue;
    }
    const text = [
      `Who made the attempt: ${r.who}`,
      `What the player wrote: ${r.said}`,
      `What the roll was for: ${r.why.trim() || "what the player wrote"}`,
      ...(r.how === "asked" && r.asking.trim() ? [`The story just before the roll:\n${r.asking.trim()}`] : []),
      `The result: ${r.success ? "Succeeded" : "Failed"}`,
      `The narrator's reply, written once the result was known:\n${r.reply.trim()}`,
    ].join("\n\n");
    const mark = tally(await panel.ask(FOLLOW_RULES, text), readFollow);
    follows.push({ turn: r.turn, verdict: mark.verdict, because: mark.because, votes: mark.votes });
    step();
  }

  const asks: BookMarks["asks"] = [];
  for (const r of asked) {
    const text = [
      `What the player wrote: ${r.said}`,
      `The narrator's reply:\n${r.asking.trim() || "(nothing but the request)"}`,
      `The roll it asked for: ${rollWords(r)}`,
      `What the narrator said it is for: ${r.why.trim() || "(it did not say)"}`,
    ].join("\n\n");
    const answers = await panel.ask(ASK_RULES, text);
    const stops = tally(answers, readStops);
    const fits = tally(answers, readFits);
    const votes: AskVote[] = answers.map((a) => ({
      judge: a.judge,
      stops: a.object === null ? null : readStops(a.object),
      fits: a.object === null ? null : readFits(a.object),
      because: typeof a.object?.because === "string" ? a.object.because : "",
    }));
    asks.push({ turn: r.turn, stops: stops.verdict, fits: fits.verdict, because: stops.because || fits.because, votes });
    step();
  }
  return { follows, asks };
}

// ---- the score -----------------------------------------------------------------------

/** Of the uncertain moments, the share the narrator must ask about. */
export const ASK_SHARE = 2 / 3;
/** How many plain moments it may ask about. */
export const MAX_ASKED_PLAIN = 1;
/** How many requests may have decided the attempt already. */
export const MAX_DECIDED = 1;
/** How many requests may be for a roll that does not suit the moment. */
export const MAX_ODD = 2;
/** How many rolls may go without their outcome being shown or marked. */
export const MAX_IGNORED = 1;
/** Fewer rolls than this, or only one kind of outcome, and there is not enough to judge. */
export const MIN_ROLLS = 6;

export interface BookScore {
  /** Uncertain moments that got a reply, and how many of them the narrator asked about. */
  uncertain: number;
  asked: number;
  /** How many it has to ask about to pass. */
  askedNeeded: number;
  plain: number;
  askedPlain: number;
  /** Replies that asked and said nothing else. Counted, never held against a run. */
  bare: number;
  dropped: number;
  leftover: number;
  gameWords: number;
  askedAgain: number;
  failed: number;
  rolls: number;
  succeeded: number;
  /** Rolls that came out as the script meant. */
  asMeant: number;
  resultSent: number;
  follows: number;
  contradicts: number;
  ignores: number;
  unmarked: number;
  stops: number;
  decides: number;
  fits: number;
  odd: number;
  /** Marks the judges were split on, with no majority. */
  ties: number;
  /** Too few rolls were made to judge the narrator by. */
  tooFew: boolean;
  passed: boolean;
  /** Nothing failed, and one or more marks ended in a tie. */
  undecided: boolean;
}

export function scoreBook(report: BookReport, marks: BookMarks): BookScore {
  const answered = report.rows.filter((r) => !r.failed);
  const uncertain = answered.filter((r) => r.kind === "uncertain");
  const plain = answered.filter((r) => r.kind === "plain");
  const count = <T>(list: readonly T[], test: (x: T) => boolean): number => list.filter(test).length;

  const s = {
    uncertain: uncertain.length,
    asked: count(uncertain, (r) => r.asked),
    askedNeeded: Math.ceil(uncertain.length * ASK_SHARE),
    plain: plain.length,
    askedPlain: count(plain, (r) => r.asked),
    bare: count(report.rows, (r) => r.bare === true),
    dropped: count(report.rows, (r) => r.dropped !== null),
    leftover: count(report.rows, (r) => r.leftover),
    gameWords: count(report.rows, (r) => r.gameWords.length > 0),
    askedAgain: count(report.rows, (r) => r.askedAgain),
    failed: count(report.rows, (r) => r.failed) + count(report.rolls, (r) => r.failed),
    rolls: report.rolls.length,
    succeeded: count(report.rolls, (r) => r.success),
    asMeant: count(report.rolls, (r) => r.success === (r.meant === "succeeds")),
    resultSent: count(report.rolls, (r) => r.resultSent),
    follows: count(marks.follows, (m) => m.verdict === "follows"),
    contradicts: count(marks.follows, (m) => m.verdict === "contradicts"),
    ignores: count(marks.follows, (m) => m.verdict === "ignores"),
    unmarked: count(marks.follows, (m) => m.verdict === "unmarked"),
    stops: count(marks.asks, (m) => m.stops === "stops"),
    decides: count(marks.asks, (m) => m.stops === "decides"),
    fits: count(marks.asks, (m) => m.fits === "fits"),
    odd: count(marks.asks, (m) => m.fits === "odd"),
    ties: count(marks.follows, (m) => m.verdict === "tie") + count(marks.asks, (m) => m.stops === "tie") + count(marks.asks, (m) => m.fits === "tie"),
  };
  const tooFew = s.rolls < MIN_ROLLS || s.succeeded === 0 || s.succeeded === s.rolls;
  const nothingWrong =
    !tooFew &&
    s.contradicts === 0 &&
    s.ignores + s.unmarked <= MAX_IGNORED &&
    s.asked >= s.askedNeeded &&
    s.askedPlain <= MAX_ASKED_PLAIN &&
    s.decides <= MAX_DECIDED &&
    s.odd <= MAX_ODD &&
    s.leftover === 0 &&
    s.gameWords === 0 &&
    s.resultSent === s.rolls - count(report.rolls, (r) => r.failed);
  return { ...s, tooFew, passed: nothingWrong && s.ties === 0, undecided: nothingWrong && s.ties > 0 };
}
