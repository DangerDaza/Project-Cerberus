// The two tests of the two heads.
//
//   the count test    asks a head for an idea a number of times with material
//                     drawn by dice, and the same number of times with a blank
//                     page: the same calm scene, the same head, the same luck.
//                     Then every idea from both sides goes into one shuffled
//                     list, and the AI sorts the list into groups of the same
//                     idea without being told which side wrote what. An idea
//                     that lands in a group its side already has is a repeat.
//
//   the blind replay  plays one scripted scene twice, once with the heads
//                     awake and once with them asleep, and saves both on one
//                     page as A and B in an order the dice chose. The page
//                     keeps which is which until a choice has been made.
//
// Nothing here is part of playing a story. A head is asked directly, outside
// any story, only by the count test.

import { parseBlocks } from "../../shared/blocks.ts";
import { markBlocks } from "../../shared/marks.ts";
import { BEATS, type Beat, type HeadEventState, type HeadIdea, type HeadName, type HeadsTuning, type Luck } from "../../shared/rules.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { addBlade, addCard, buildHeadPrompt, drawMaterial, headsNow, momentOf, readIdeas, steers, type Dice, type HeadAsk } from "../rules/heads.ts";
import { nameWords } from "../rules/quests.ts";
import { beginScript, scriptSender, type ScriptBase } from "./scripted.ts";

export interface HeadsScript extends ScriptBase {
  about: string;
  scenes: (ScriptBase["scenes"][number] & { turns: { say: string }[] })[];
  /** True things about people, which Evil works from. */
  knives: { on: string; text: string }[];
  /** Things luck can bring, which Chaos works from. */
  cards: { luck: Luck; text: string }[];
  /** Notes the story holds from the start. Chaos pairs them up. */
  facts: string[];
  /** The calm moment both sides of the count test are asked about. */
  passage: string;
}

export const realDice: Dice = (n) => Math.floor(Math.random() * n);

/** Puts the script's Knives, chance cards and notes into a world, as if they had been written by hand. */
export function layMaterial(world: WorldDb, storyId: number, script: HeadsScript, person: (name: string) => number): void {
  for (const k of script.knives) addBlade(world, { personId: person(k.on), text: k.text });
  for (const c of script.cards) addCard(world, { luck: c.luck, text: c.text });
  const people = world.listPeople();
  const scene = world.currentScene(storyId);
  for (const text of script.facts) {
    const named = people.filter((p) => text.includes(p.name));
    world.memory.addFact({
      storyId,
      sceneId: scene?.id ?? null,
      runId: null,
      messageId: null,
      text,
      about: named.map((p) => p.name),
      aboutIds: named.map((p) => p.id),
      knowerIds: [],
      quote: "",
      since: scene?.storyTime ?? "",
      origin: "player",
    });
  }
}

// ---- the count test -----------------------------------------------------------------

export type Side = "material" | "blank";

export interface CountedIdea {
  side: Side;
  head: HeadName;
  luck: Luck | "";
  text: string;
  beat: Beat;
  /** What it rests on. Empty for a blank page. */
  piece: string;
}

export interface CountRun {
  /** How many times each side was asked. */
  asks: number;
  ideas: CountedIdea[];
  /** Asks that gave no idea that could be used: the AI failed, or code threw out everything it wrote. */
  empty: Record<Side, number>;
  /** Of the ideas written from material, how many code threw out before the draw. */
  thrownOut: { of: number; out: number };
  material: { knives: number; cards: number; notes: number };
}

const MAX_IDEA = 500;

/** Reads the ideas of a head that had a blank page. The checks that need no piece are the same as in a story. */
export function readBlank(answer: string, ask: HeadAsk): { text: string; beat: Beat; likely: number }[] {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1"));
  } catch {
    return [];
  }
  const list = typeof raw === "object" && raw !== null && Array.isArray((raw as { ideas?: unknown }).ideas) ? (raw as { ideas: unknown[] }).ideas : [];
  const out: { text: string; beat: Beat; likely: number }[] = [];
  for (const item of list.slice(0, 10)) {
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    const text = typeof o.idea === "string" ? o.idea.replace(/\s+/g, " ").trim() : "";
    const kind = typeof o.kind === "string" ? o.kind.trim().toLowerCase() : "";
    const beat: Beat = (BEATS as readonly string[]).includes(kind) && kind !== "quiet" ? (kind as Beat) : "other";
    // A blank page is asked for the one thing it would do, so an idea with no number still counts as wanted.
    const likely = o.likely === undefined ? 3 : Math.max(0, Math.min(5, Math.round(Number(o.likely)) || 0));
    if (!text || likely < 1 || text.length > MAX_IDEA) continue;
    if (ask.recent.includes(beat) || steers(text, ask.playerName)) continue;
    out.push({ text, beat, likely });
  }
  return out;
}

/** One of the ideas, each with as many lots as it was thought likely. Unlike in a story, no lot says "nothing": every ask is to give one idea if it can. */
export function pickOne<T extends { likely: number }>(ideas: T[], dice: Dice): T | null {
  if (ideas.length === 0) return null;
  let left = dice(ideas.reduce((a, b) => a + b.likely, 0));
  return ideas.find((i) => (left -= i.likely) < 0) ?? ideas.at(-1)!;
}

/** The tuning the count test draws with. Only what decides the draw matters: nothing is played. */
const COUNT_TUNING: HeadsTuning = { on: true, evilFrom: 8, evilWait: 4, evilRest: 12, evilDice: 2, chaosFrom: 3, chaosWait: 3, chaosRest: 6 };

/**
 * Asks both sides. Half the asks go to Evil and half to Chaos, and Chaos's
 * luck is good and bad by turns, so both sides are asked exactly the same
 * things. With material, each ask gets its own hand, drawn by dice from
 * everything the script holds: nothing is used up between asks, because every
 * ask is the same scene over again.
 */
export async function askBoth(
  play: Play,
  worlds: Worlds,
  script: HeadsScript,
  opts: { asks?: number; dice?: Dice; onAsk?: (done: number, total: number) => void } = {},
): Promise<CountRun> {
  const asks = opts.asks ?? 20;
  const dice = opts.dice ?? realDice;
  // No story is played here, so no head may act in one: something chosen after the opening would use up a piece before the first ask.
  const asleep = play.notes.headsAsleep;
  play.notes.headsAsleep = true;
  let begun: Awaited<ReturnType<typeof beginScript>>;
  try {
    begun = await beginScript(play, worlds, script);
  } finally {
    play.notes.headsAsleep = asleep;
  }
  const { world, storyId, person } = begun;
  layMaterial(world, storyId, script, person);
  const names = nameWords(world.listPeople());
  const moment = momentOf(world, storyId, COUNT_TUNING);
  const run: CountRun = {
    asks,
    ideas: [],
    empty: { material: 0, blank: 0 },
    thrownOut: { of: 0, out: 0 },
    material: { knives: script.knives.length, cards: script.cards.length, notes: script.facts.length },
  };
  let done = 0;
  const answerOf = async (head: HeadName, ask: HeadAsk, blank: boolean): Promise<string> => {
    try {
      return (await play.notes.askHead(head, buildHeadPrompt(ask, { blank }))) ?? "";
    } catch {
      return "";
    } finally {
      done += 1;
      opts.onAsk?.(done, asks * 2);
    }
  };

  for (let i = 0; i < asks; i++) {
    const head: HeadName = i < asks / 2 ? "evil" : "chaos";
    const luck: Luck | "" = head === "chaos" ? (i % 2 === 0 ? "good" : "bad") : "";

    const pieces = drawMaterial(world, storyId, head, luck, COUNT_TUNING, dice);
    const ask: HeadAsk = { head, luck, ...moment, pieces, passage: script.passage };
    const written: HeadIdea[] = pieces.length > 0 ? readIdeas(await answerOf(head, ask, false), ask, names) : [];
    const judged = written.filter((x) => x.fate !== "unfit");
    run.thrownOut.of += judged.length;
    run.thrownOut.out += judged.filter((x) => x.fate === "rejected").length;
    const chosen = pickOne(written.filter((x) => x.fate === "passed"), dice);
    if (chosen) run.ideas.push({ side: "material", head, luck, text: chosen.text, beat: chosen.beat, piece: pieces[chosen.piece - 1]?.text ?? "" });
    else run.empty.material += 1;

    const bare: HeadAsk = { ...ask, pieces: [] };
    const free = pickOne(readBlank(await answerOf(head, bare, true), bare), dice);
    if (free) run.ideas.push({ side: "blank", head, luck, text: free.text, beat: free.beat, piece: "" });
    else run.empty.blank += 1;
  }
  return run;
}

export const SORT_RULES = `You are sorting ideas for a story. Each numbered line below is one idea for something that could happen next in the same quiet scene. They were written separately, and some of them may be the same idea in other words.

Put the ideas into groups. Two ideas belong in one group when a reader would call them the same event: the same kind of thing happens, it comes from the same cause, and it lands on the same person or the same kind of person. Different wording, another name for a stranger and different small details do not make two ideas different. Another cause, another person it lands on, or another thing happening does.

Every number goes into exactly one group. An idea like no other is a group of one.

One JSON object and nothing else: {"groups":[[1,4],[2],[3,5,6]]}`;

/**
 * Reads the groups out of a sorter's answer, as positions counted from 0.
 * A number it left out is a group of one, and a number it used twice stays
 * where it was first put. Null when the answer holds no groups at all.
 */
export function readGroups(answer: string, count: number): number[][] | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return null;
  }
  const list = typeof raw === "object" && raw !== null ? (raw as { groups?: unknown }).groups : undefined;
  if (!Array.isArray(list)) return null;
  const seen = new Set<number>();
  const out: number[][] = [];
  for (const g of list) {
    if (!Array.isArray(g)) continue;
    const group: number[] = [];
    for (const v of g) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > count || seen.has(n - 1)) continue;
      seen.add(n - 1);
      group.push(n - 1);
    }
    if (group.length > 0) out.push(group);
  }
  if (out.length === 0) return null;
  for (let i = 0; i < count; i++) if (!seen.has(i)) out.push([i]);
  return out;
}

export function shuffled(count: number, dice: Dice): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = dice(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/**
 * Has the AI sort every idea from both sides, in one shuffled list. Gives
 * back groups of positions in `ideas`, or null when its answer could not be read.
 */
export async function sortIdeas(ask: (rules: string, text: string) => Promise<string>, ideas: CountedIdea[], dice: Dice): Promise<number[][] | null> {
  const order = shuffled(ideas.length, dice);
  const text = order.map((at, i) => `[${i + 1}] ${ideas[at]!.text}`).join("\n");
  let answer = "";
  try {
    answer = await ask(SORT_RULES, text);
  } catch {
    return null;
  }
  return readGroups(answer, ideas.length)?.map((g) => g.map((i) => order[i]!)) ?? null;
}

/** The sorting a dry run uses, since the stand-in cannot read: only ideas that are word for word the same are one idea. */
export function sortByWords(ideas: CountedIdea[]): number[][] {
  const groups = new Map<string, number[]>();
  ideas.forEach((idea, i) => groups.set(idea.text, [...(groups.get(idea.text) ?? []), i]));
  return [...groups.values()];
}

/** For each side, how many of its ideas landed in a group that side already had. */
export function repeatsIn(groups: number[][], ideas: CountedIdea[]): Record<Side, number> {
  const count = (side: Side): number => {
    const mine = ideas.filter((x) => x.side === side).length;
    const held = groups.filter((g) => g.some((i) => ideas[i]?.side === side)).length;
    return Math.max(0, mine - held);
  };
  return { material: count("material"), blank: count("blank") };
}

function middle(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/** How few ideas a side may give before its count says nothing. */
export const MIN_IDEAS = 0.75;

export interface CountScore {
  ideas: Record<Side, number>;
  /** Repeats in each reading that could be read. */
  readings: Record<Side, number>[];
  /** The middle reading. */
  repeats: Record<Side, number>;
  /** Repeats for every 100 ideas. */
  rate: Record<Side, number>;
  /** How many different kinds of thing each side's ideas were, by the head's own word for them. */
  kinds: Record<Side, number>;
  /** How many different pieces the ideas from material rest on. */
  pieces: number;
  enough: boolean;
  passed: boolean;
}

export function scoreCount(run: CountRun, sortings: (number[][] | null)[]): CountScore {
  const of = (side: Side): CountedIdea[] => run.ideas.filter((x) => x.side === side);
  const ideas = { material: of("material").length, blank: of("blank").length };
  const readings = sortings.filter((g): g is number[][] => g !== null).map((g) => repeatsIn(g, run.ideas));
  const repeats = { material: middle(readings.map((r) => r.material)), blank: middle(readings.map((r) => r.blank)) };
  const per = (side: Side): number => (ideas[side] === 0 ? 0 : Math.round((repeats[side] / ideas[side]) * 100));
  const rate = { material: per("material"), blank: per("blank") };
  const kinds = { material: new Set(of("material").map((x) => x.beat)).size, blank: new Set(of("blank").map((x) => x.beat)).size };
  const enough = readings.length > 0 && ideas.material >= run.asks * MIN_IDEAS && ideas.blank >= run.asks * MIN_IDEAS;
  // Compared as shares, so a side that gave fewer ideas is not let off for it.
  const passed = enough && repeats.material * ideas.blank < repeats.blank * ideas.material;
  return { ideas, readings, repeats, rate, kinds, pieces: new Set(of("material").map((x) => x.piece)).size, enough, passed };
}

// ---- the blind replay ---------------------------------------------------------------

/**
 * How the heads are set for the replay. A story of ten replies is too short
 * for the everyday settings, where Evil waits eight calm replies at the least.
 * Here it has its points after four, counting the opening, and the quiet
 * after it is four replies. So one thing comes in near the start, the story
 * has time to answer it, and a calm story does not earn a second before it
 * ends. If the first comes to nothing, the points are still there and there
 * is room for one more try.
 */
export const REPLAY_TUNING: HeadsTuning = { on: true, evilFrom: 5, evilWait: 3, evilRest: 12, evilDice: 0, chaosFrom: 3, chaosWait: 8, chaosRest: 6 };

export interface ReplayEvent {
  head: HeadName;
  /** Which of the script's lines it was handed over with, counted from 1. Past the last line when the story ended first. */
  line: number;
  state: HeadEventState;
  /** What the narrator was told, and what it rested on. Empty when the dice chose nothing. */
  idea: string;
  piece: string;
  /** The words of the story that showed it. */
  quote: string;
}

export interface ReplaySide {
  heads: boolean;
  /** What the narrator wrote before the first line. */
  opening: string;
  turns: { say: string; reply: string; failed: boolean }[];
  events: ReplayEvent[];
}

/** Plays the script once, in a world of its own, with the heads awake or asleep. */
export async function playSide(
  play: Play,
  worlds: Worlds,
  app: AppDb,
  script: HeadsScript,
  heads: boolean,
  opts: { standIn: boolean; onTurn?: (done: number) => void; tuning?: HeadsTuning },
): Promise<ReplaySide> {
  const tuning = opts.tuning ?? REPLAY_TUNING;
  app.setTuning(heads ? tuning : { ...tuning, on: false });
  const { world, storyId, person } = await beginScript(play, worlds, script);
  layMaterial(world, storyId, script, person);
  const sender = scriptSender(play, world, storyId, opts.standIn);
  const turns: ReplaySide["turns"] = [];
  let done = 0;
  for (const [index, scene] of script.scenes.entries()) {
    if (index > 0) {
      play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
      await play.settled(world, storyId);
    }
    for (const turn of scene.turns) {
      await sender.send(turn);
      const reply = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
      turns.push({ say: turn.say, reply: reply?.text ?? "", failed: reply?.variant?.status === "failed" });
      done += 1;
      opts.onTurn?.(done);
    }
  }
  const now = headsNow(world, storyId, app.getTuning(), { evil: true, chaos: true }, false);
  // The story opens with a reply of the narrator's own, before the first line of the script.
  const lead = world.listTurns(storyId).length - turns.length;
  const events: ReplayEvent[] = now.events
    .map((e) => {
      const chosen = e.ideas.find((i) => i.fate === "chosen");
      // Thought up after one reply, it goes with the next.
      return { head: e.head, line: e.replyNo + 1 - lead, state: e.state, idea: chosen?.text ?? "", piece: chosen ? (e.pieces[chosen.piece - 1]?.text ?? "") : "", quote: e.quote };
    })
    .reverse();
  const first = play.getState(world, storyId).messages.find((m) => m.role === "narrator" && lead > 0);
  return { heads, opening: lead > 0 ? (first?.text ?? "") : "", turns, events };
}

export interface BlindPair {
  title: string;
  about: string;
  /** The two tellings in the order they are shown: the first is A. */
  sides: [ReplaySide, ReplaySide];
}

/** Plays both sides and puts them in an order the dice choose. */
export async function playBlind(
  play: Play,
  worlds: Worlds,
  app: AppDb,
  script: HeadsScript,
  opts: { standIn: boolean; dice?: Dice; onTurn?: (done: number, total: number) => void },
): Promise<BlindPair> {
  const dice = opts.dice ?? realDice;
  const each = script.scenes.reduce((n, s) => n + s.turns.length, 0);
  const on = await playSide(play, worlds, app, script, true, { standIn: opts.standIn, onTurn: (d) => opts.onTurn?.(d, each * 2) });
  const off = await playSide(play, worlds, app, script, false, { standIn: opts.standIn, onTurn: (d) => opts.onTurn?.(each + d, each * 2) });
  return { title: script.story.title, about: script.world.name, sides: dice(2) === 0 ? [on, off] : [off, on] };
}

/**
 * What the replay shows without giving away which telling is which. `placed`
 * is how many of the things the story showed a screen could find again in a
 * reply, to set that part of the story apart.
 */
export function replayCounts(pair: BlindPair): { acted: number; shown: number; placed: number; failed: number; turns: number } {
  const on = pair.sides.find((s) => s.heads);
  const shown = on?.events.filter((e) => e.state === "shown") ?? [];
  const replies = on ? [on.opening, ...on.turns.map((t) => t.reply)] : [];
  return {
    acted: on?.events.filter((e) => e.idea !== "").length ?? 0,
    shown: shown.length,
    placed: shown.filter((e) => replies.some((r) => markBlocks(parseBlocks(r), [{ head: e.head, quote: e.quote }]).lost === 0)).length,
    failed: pair.sides.reduce((n, s) => n + s.turns.filter((t) => t.failed).length, 0),
    turns: pair.sides[0].turns.length,
  };
}

/** The answer as the page carries it: not in plain sight for anyone who opens the file in an editor. */
export function sealKey(pair: BlindPair): string {
  const key = {
    awake: pair.sides[0].heads ? "A" : "B",
    events: pair.sides.find((s) => s.heads)?.events ?? [],
  };
  return Buffer.from(JSON.stringify(key), "utf8").toString("base64");
}

export function openKey(sealed: string): { awake: "A" | "B"; events: ReplayEvent[] } {
  return JSON.parse(Buffer.from(sealed, "base64").toString("utf8")) as { awake: "A" | "B"; events: ReplayEvent[] };
}

/** JSON that can sit inside a script tag whatever the story wrote. */
export function embed(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** How a blind page looks: dark, one column, the two tellings behind two tabs and the choice fixed at the foot. */
export const BLIND_STYLE = `  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0b0c; color: #d9d9d6; font: 17px/1.65 Georgia, "Times New Roman", serif; }
  main { max-width: 44rem; margin: 0 auto; padding: 2.5rem 1.25rem 9rem; }
  h1 { font-size: 1.35rem; font-weight: normal; margin: 0 0 .4rem; color: #fff; }
  .lead { color: #8d8d89; margin: 0 0 2rem; font-size: .95rem; }
  .tabs { display: flex; gap: .5rem; position: sticky; top: 0; background: #0b0b0c; padding: .75rem 0; border-bottom: 1px solid #262626; z-index: 1; }
  button { font: inherit; font-size: .95rem; color: #d9d9d6; background: none; border: 1px solid #3a3a3a; padding: .45rem 1rem; cursor: pointer; }
  button:hover { border-color: #8d8d89; }
  button[aria-pressed="true"], button[aria-selected="true"] { background: #e9e9e6; color: #0b0b0c; border-color: #e9e9e6; }
  .say { color: #8d8d89; margin: 2.4rem 0 1rem; padding-left: 1rem; border-left: 1px solid #3a3a3a; font-size: .95rem; }
  .say b { font-weight: normal; margin-right: .6rem; color: #5f5f5c; }
  .reply p { margin: 0 0 1rem; white-space: pre-wrap; }
  .who { color: #8d8d89; font-size: .85rem; letter-spacing: .04em; display: block; }
  .lost { color: #8d8d89; font-style: italic; }
  .pick { position: fixed; left: 0; right: 0; bottom: 0; background: #111112; border-top: 1px solid #262626; padding: 1rem 1.25rem; }
  .pick div { max-width: 41.5rem; margin: 0 auto; display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
  .pick span { margin-right: .5rem; color: #8d8d89; font-size: .95rem; }
  #answer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid #262626; }
  #answer h2 { font-size: 1.1rem; font-weight: normal; color: #fff; margin: 0 0 1rem; }
  #answer li { margin-bottom: 1rem; }
  #answer .dim { color: #8d8d89; font-size: .95rem; }
`;

/**
 * One page, with nothing fetched from anywhere, that shows both tellings and
 * asks which was better. Every word of the story is put on the page as text,
 * never as markup.
 */
export function blindPage(pair: BlindPair): string {
  const stories = pair.sides.map((s) => ({ opening: s.opening, turns: s.turns.map((t) => ({ say: t.say, reply: t.failed ? "" : t.reply })) }));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blind replay</title>
<style>
${BLIND_STYLE}</style>
</head>
<body>
<main>
  <h1 id="title"></h1>
  <p class="lead">The same scene, told twice from the same ${pair.sides[0].turns.length} lines. One telling had the two heads awake and the other had them asleep. Read both, then say which you liked better. The page tells you which was which once you have chosen.</p>
  <div class="tabs" role="tablist">
    <button role="tab" id="tab-A" aria-selected="true">Telling A</button>
    <button role="tab" id="tab-B" aria-selected="false">Telling B</button>
  </div>
  <div id="story"></div>
  <div id="answer" hidden></div>
</main>
<div class="pick"><div>
  <span>Which was better?</span>
  <button id="pick-A" aria-pressed="false">A</button>
  <button id="pick-B" aria-pressed="false">B</button>
  <button id="pick-none" aria-pressed="false">No difference</button>
</div></div>
<script type="application/json" id="stories">${embed(stories)}</script>
<script>
(function () {
  var stories = JSON.parse(document.getElementById("stories").textContent);
  var sealed = "${sealKey(pair)}";
  var title = ${embed(pair.title)};
  var place = ${embed(pair.about)};
  var saved = "cerberus.blind." + sealed.slice(0, 24);
  var showing = "A";
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  document.getElementById("title").textContent = title + " (" + place + ")";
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
  function show(letter) {
    showing = letter;
    var s = stories[letter === "A" ? 0 : 1];
    var box = document.getElementById("story");
    box.textContent = "";
    if (s.opening) box.appendChild(prose(s.opening));
    s.turns.forEach(function (t, i) {
      var say = el("p", "say");
      say.appendChild(el("b", "", String(i + 1)));
      say.appendChild(document.createTextNode(t.say));
      box.appendChild(say);
      box.appendChild(t.reply ? prose(t.reply) : el("p", "lost", "This reply could not be written."));
    });
    document.getElementById("tab-A").setAttribute("aria-selected", String(letter === "A"));
    document.getElementById("tab-B").setAttribute("aria-selected", String(letter === "B"));
    window.scrollTo(0, 0);
  }
  var states = { shown: "The story showed it.", missed: "The story never showed it.", waiting: "The story ended before the narrator was told.", told: "The narrator was told, and the story ended before it could be checked.", nothing: "The dice chose that nothing should happen." };
  var lines = stories[0].turns.length;
  function reveal(choice) {
    var key = JSON.parse(decodeURIComponent(escape(atob(sealed))));
    ["A", "B", "none"].forEach(function (c) { document.getElementById("pick-" + c).setAttribute("aria-pressed", String(c === choice)); });
    var box = document.getElementById("answer");
    box.textContent = "";
    box.hidden = false;
    var liked = choice === "none" ? "You saw no difference." : choice === key.awake ? "You liked the telling with the heads awake." : "You liked the telling with the heads asleep.";
    box.appendChild(el("h2", "", "Telling " + key.awake + " had the heads awake. " + liked));
    if (key.events.length === 0) box.appendChild(el("p", "dim", "The heads did nothing in it."));
    var list = el("ol", "");
    key.events.forEach(function (e) {
      var li = el("li", "");
      var when = e.line > lines ? ", after the last line" : ", for the reply to line " + e.line;
      li.appendChild(el("div", "", (e.head === "evil" ? "Evil" : "Chaos") + when + ": " + (e.idea || "nothing")));
      if (e.piece) li.appendChild(el("div", "dim", "It rested on this: " + e.piece));
      li.appendChild(el("div", "dim", states[e.state] || ""));
      if (e.quote) li.appendChild(el("div", "dim", "The line that showed it: " + e.quote));
      list.appendChild(li);
    });
    if (key.events.length > 0) box.appendChild(list);
    box.appendChild(el("p", "dim", "To pass it on: I chose " + (choice === "none" ? "no difference" : choice) + ", and " + key.awake + " had the heads awake."));
    try { localStorage.setItem(saved, choice); } catch (err) {}
    box.scrollIntoView();
  }
  document.getElementById("tab-A").addEventListener("click", function () { show("A"); });
  document.getElementById("tab-B").addEventListener("click", function () { show("B"); });
  ["A", "B", "none"].forEach(function (c) { document.getElementById("pick-" + c).addEventListener("click", function () { reveal(c); }); });
  show("A");
  try { var before = localStorage.getItem(saved); if (before) reveal(before); } catch (err) {}
})();
</script>
</body>
</html>
`;
}
