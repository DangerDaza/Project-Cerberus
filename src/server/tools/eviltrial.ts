// A trial of one question: is another AI good enough to think for Evil?
//
// Evil's part in a story is small and exact. It is handed a few true things
// about the people present and asked how each could be turned against them
// now. Code throws out whatever does not hold, dice pick one, and the
// narrator, who is a different AI, writes it into the story. So the AI behind
// Evil never writes a word the player reads, and a small AI on the player's
// own PC might do the job. This trial finds out for one such AI, in two parts.
//
// First, by code: the same hands of Knives are put to both AIs in the same
// calm moment, and it is counted how often each one answers, how often the
// answer holds an idea code lets through, and how long it takes.
//
// Then, by reading: one calm story is played twice from the same lines, with
// Evil thinking the first time with one AI and the second time with the
// other. The narrator, the notes, the Knives and the dice are the same, and
// Chaos is asleep in both. The two tellings go on one page as A and B, in an
// order the dice choose, and the page says which was which only once the
// reader has chosen.

import type { HeadIdea, HeadPiece, HeadsTuning } from "../../shared/rules.ts";
import type { AppDb } from "../db/appdb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { buildHeadPrompt, drawMaterial, momentOf, readIdeas, type Dice, type HeadAsk } from "../rules/heads.ts";
import { nameWords } from "../rules/quests.ts";
import { BLIND_STYLE, embed, layMaterial, playSide, realDice, type HeadsScript, type ReplayEvent, type ReplaySide } from "./headtest.ts";
import { beginScript } from "./scripted.ts";

/**
 * The numbers the trial's story runs on. Evil has its points after about
 * three calm replies and leaves three alone after it has looked, so in
 * fourteen lines it gets two or three turns. Chaos never rolls.
 */
export const TRIAL_TUNING: HeadsTuning = { on: true, evilFrom: 5, evilWait: 2, evilRest: 3, evilDice: 0, chaosFrom: 1, chaosWait: 20, chaosRest: 40 };

/** One AI that may think for Evil. */
export interface Thinker {
  /** What the page calls it once the reader has chosen. */
  label: string;
  /** The connection it is reached through. Null: the narrator's own. */
  connectionId: number | null;
  /** The model asked for there. Empty: the connection's own, or the narrator's. */
  model: string;
}

/** Dice that give the same run of numbers for the same seed, so both AIs can be dealt the same hands. */
export function seededDice(seed: number): Dice {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

/** Puts one AI behind Evil and sends Chaos to sleep. */
export function setThinker(app: AppDb, thinker: Thinker): void {
  app.setHead("evil", { ...app.getHead("evil"), enabled: true, connectionId: thinker.connectionId, model: thinker.model });
  app.setHead("chaos", { ...app.getHead("chaos"), enabled: false });
}

// ---- the first part: can it do the job -------------------------------------------------

/** What one AI made of one hand. */
export interface HandAnswer {
  /** Whether anything came back. */
  answered: boolean;
  seconds: number;
  /** Every idea code could read in the answer, with what became of it. */
  ideas: HeadIdea[];
}

export interface Fitness {
  label: string;
  /** One for each hand, in the order the hands were dealt. */
  hands: HandAnswer[];
}

export interface Asked {
  /** The hands, the same for every AI. */
  hands: HeadPiece[][];
  /** One for each AI, in the order they were given. */
  fitness: Fitness[];
}

/** The hands of Knives the first part deals, and the moment they are asked about. */
export async function dealHands(play: Play, worlds: Worlds, script: HeadsScript, count: number, dice: Dice): Promise<{ hands: HeadPiece[][]; asks: HeadAsk[]; names: ReadonlySet<string> }> {
  // No story is played here, so no head may act in one: something chosen after the opening would use up a piece before the first hand.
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
  const moment = momentOf(world, storyId, TRIAL_TUNING);
  // Nothing is used up between hands, because every hand is the same moment over again.
  const hands = Array.from({ length: count }, () => drawMaterial(world, storyId, "evil", "", TRIAL_TUNING, dice));
  return { hands, asks: hands.map((pieces) => ({ head: "evil" as const, luck: "" as const, ...moment, pieces, passage: script.passage })), names: nameWords(world.listPeople()) };
}

/** Puts every hand to one AI, one at a time, and keeps what came back. */
export async function askThinker(
  play: Play,
  app: AppDb,
  thinker: Thinker,
  dealt: { asks: HeadAsk[]; names: ReadonlySet<string> },
  onAsk?: () => void,
): Promise<Fitness> {
  setThinker(app, thinker);
  const hands: HandAnswer[] = [];
  for (const ask of dealt.asks) {
    const from = Date.now();
    let text = "";
    try {
      text = (await play.notes.askHead("evil", buildHeadPrompt(ask))) ?? "";
    } catch {
      text = "";
    }
    hands.push({ answered: text.trim() !== "", seconds: (Date.now() - from) / 1000, ideas: readIdeas(text, ask, dealt.names) });
    onAsk?.();
  }
  return { label: thinker.label, hands };
}

export interface FitnessCount {
  label: string;
  hands: number;
  answered: number;
  /** Hands whose answer held at least one idea that code could read. */
  readable: number;
  /** Hands whose answer held at least one idea that code let through. */
  usable: number;
  /** Ideas written, leaving out the pieces the AI itself said had no place here. */
  ideas: number;
  /** Of those, thrown out by code. */
  thrownOut: number;
  /** The middle time one answer took, in seconds. Null when none came. */
  seconds: number | null;
}

const kept = (i: HeadIdea): boolean => i.fate === "passed" || i.fate === "chosen";

export function countFitness(f: Fitness): FitnessCount {
  const judged = f.hands.flatMap((h) => h.ideas.filter((i) => i.fate !== "unfit"));
  const times = f.hands
    .filter((h) => h.answered)
    .map((h) => h.seconds)
    .sort((a, b) => a - b);
  return {
    label: f.label,
    hands: f.hands.length,
    answered: f.hands.filter((h) => h.answered).length,
    readable: f.hands.filter((h) => h.ideas.length > 0).length,
    usable: f.hands.filter((h) => h.ideas.some(kept)).length,
    ideas: judged.length,
    thrownOut: judged.filter((i) => i.fate === "rejected").length,
    seconds: times.length === 0 ? null : (times[Math.floor((times.length - 1) / 2)] ?? null),
  };
}

// ---- the second part: the same story, told twice ---------------------------------------

export interface TrialSide extends ReplaySide {
  /** The AI that thought for Evil in this telling. */
  label: string;
}

export interface TrialPair {
  title: string;
  about: string;
  /** The two tellings in the order they are shown: the first is A. */
  sides: [TrialSide, TrialSide];
}

/**
 * Plays the script once with each AI behind Evil and puts the two tellings in
 * an order the dice choose. Both start from the same dice for Evil's hands, so
 * while the two stories run alike Evil is dealt the same Knives in both.
 */
export async function playTrial(
  play: Play,
  worlds: Worlds,
  app: AppDb,
  script: HeadsScript,
  thinkers: readonly [Thinker, Thinker],
  opts: { standIn: boolean; seed: number; dice?: Dice; onTurn?: (done: number, total: number) => void },
): Promise<TrialPair> {
  const each = script.scenes.reduce((n, s) => n + s.turns.length, 0);
  const usual = play.notes.headDice;
  const sides: TrialSide[] = [];
  try {
    for (const [i, thinker] of thinkers.entries()) {
      setThinker(app, thinker);
      play.notes.headDice = seededDice(opts.seed);
      const side = await playSide(play, worlds, app, script, true, { standIn: opts.standIn, tuning: TRIAL_TUNING, onTurn: (d) => opts.onTurn?.(i * each + d, each * 2) });
      sides.push({ ...side, label: thinker.label });
    }
  } finally {
    play.notes.headDice = usual;
  }
  const [first, second] = sides as [TrialSide, TrialSide];
  return { title: script.story.title, about: script.world.name, sides: (opts.dice ?? realDice)(2) === 0 ? [first, second] : [second, first] };
}

/** What the two tellings show together, without giving away which is which. */
export function trialCounts(pair: TrialPair): { turns: number; failed: number; acted: number; shown: number; quietSides: number } {
  const events = pair.sides.flatMap((s) => s.events);
  return {
    turns: pair.sides[0].turns.length,
    failed: pair.sides.reduce((n, s) => n + s.turns.filter((t) => t.failed).length, 0),
    acted: events.filter((e) => e.idea !== "").length,
    shown: events.filter((e) => e.state === "shown").length,
    /** Tellings in which nothing Evil chose reached the story. */
    quietSides: pair.sides.filter((s) => !s.events.some((e) => e.state === "shown")).length,
  };
}

// ---- the page ---------------------------------------------------------------------

interface TrialKey {
  /** The AI behind Evil in telling A and in telling B. */
  labels: [string, string];
  events: [ReplayEvent[], ReplayEvent[]];
  /** The first part's counts, one for each AI, in the order they were asked. */
  fitness: FitnessCount[];
  /** For each hand of the first part: what it held, and the first ideas each AI made of it that code let through, with how many more there were. */
  hands: { pieces: string[]; ideas: { label: string; texts: string[]; more: number }[] }[];
}

/** How many of an AI's ideas for one hand the page shows. The rest are counted. */
const SHOWN_IDEAS = 2;

/** The answer as the page carries it: not in plain sight for anyone who opens the file in an editor. */
export function sealTrial(pair: TrialPair, asked: Asked): string {
  const key: TrialKey = {
    labels: [pair.sides[0].label, pair.sides[1].label],
    events: [pair.sides[0].events, pair.sides[1].events],
    fitness: asked.fitness.map(countFitness),
    hands: asked.hands.map((pieces, i) => ({
      pieces: pieces.map((p) => p.text),
      ideas: asked.fitness.map((f) => {
        const texts = (f.hands[i]?.ideas ?? []).filter(kept).map((x) => x.text);
        return { label: f.label, texts: texts.slice(0, SHOWN_IDEAS), more: Math.max(0, texts.length - SHOWN_IDEAS) };
      }),
    })),
  };
  return Buffer.from(JSON.stringify(key), "utf8").toString("base64");
}

export function openTrial(sealed: string): TrialKey {
  return JSON.parse(Buffer.from(sealed, "base64").toString("utf8")) as TrialKey;
}

/**
 * One page, with nothing fetched from anywhere, that shows both tellings and
 * asks which was better. Every word of the story is put on the page as text,
 * never as markup.
 */
export function trialPage(pair: TrialPair, asked: Asked): string {
  const stories = pair.sides.map((s) => ({ opening: s.opening, turns: s.turns.map((t) => ({ say: t.say, reply: t.failed ? "" : t.reply })) }));
  const sealed = sealTrial(pair, asked);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Who thinks for Evil</title>
<style>
${BLIND_STYLE}  #answer h3 { font-size: 1rem; font-weight: normal; color: #fff; margin: 2rem 0 .75rem; }
  #answer table { border-collapse: collapse; font-size: .95rem; margin: 0 0 1rem; }
  #answer th, #answer td { text-align: left; padding: .3rem 1.25rem .3rem 0; border-bottom: 1px solid #262626; font-weight: normal; vertical-align: top; }
  #answer th { color: #8d8d89; }
</style>
</head>
<body>
<main>
  <h1 id="title"></h1>
  <p class="lead">The same story, told twice from the same ${pair.sides[0].turns.length} lines. In one telling Evil was thinking with one AI, and in the other with another. Everything else was the same: the narrator, the notes and the Knives Evil had to work from. Chaos was asleep in both. Read both, then say which you liked better. The page tells you which was which once you have chosen.</p>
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
  var sealed = "${sealed}";
  var title = ${embed(pair.title)};
  var place = ${embed(pair.about)};
  var saved = "cerberus.eviltrial." + sealed.slice(0, 24) + sealed.length;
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
  function did(box, letter, label, events) {
    box.appendChild(el("h3", "", "What Evil did in telling " + letter + ", thinking with " + label));
    if (events.length === 0) { box.appendChild(el("p", "dim", "Nothing.")); return; }
    var list = el("ol", "");
    events.forEach(function (e) {
      var li = el("li", "");
      var when = e.line > lines ? "After the last line" : "For the reply to line " + e.line;
      li.appendChild(el("div", "", when + ": " + (e.idea || "nothing")));
      if (e.piece) li.appendChild(el("div", "dim", "It rested on this: " + e.piece));
      li.appendChild(el("div", "dim", states[e.state] || ""));
      if (e.quote) li.appendChild(el("div", "dim", "The line that showed it: " + e.quote));
      list.appendChild(li);
    });
    box.appendChild(list);
  }
  function reveal(choice) {
    var key = JSON.parse(decodeURIComponent(escape(atob(sealed))));
    ["A", "B", "none"].forEach(function (c) { document.getElementById("pick-" + c).setAttribute("aria-pressed", String(c === choice)); });
    var box = document.getElementById("answer");
    box.textContent = "";
    box.hidden = false;
    var liked = choice === "none" ? "You saw no difference." : "You liked the telling where Evil thought with " + key.labels[choice === "A" ? 0 : 1] + ".";
    box.appendChild(el("h2", "", "In telling A, Evil thought with " + key.labels[0] + ". In telling B, with " + key.labels[1] + ". " + liked));
    did(box, "A", key.labels[0], key.events[0]);
    did(box, "B", key.labels[1], key.events[1]);
    if (key.fitness.length > 0) {
      box.appendChild(el("h3", "", "The same " + key.hands.length + " hands of Knives, put to each of them outside any story"));
      var table = el("table", "");
      var head = el("tr", "");
      ["", "Answered", "Gave an idea that could be used", "Ideas thrown out by code", "Time for one answer"].forEach(function (h) { head.appendChild(el("th", "", h)); });
      table.appendChild(head);
      key.fitness.forEach(function (f) {
        var tr = el("tr", "");
        [f.label, f.answered + " of " + f.hands, f.usable + " of " + f.hands, f.thrownOut + " of " + f.ideas, f.seconds === null ? "none came" : (Math.round(f.seconds * 10) / 10) + " s"].forEach(function (c) { tr.appendChild(el("td", "", c)); });
        table.appendChild(tr);
      });
      box.appendChild(table);
      var list = el("ol", "");
      key.hands.forEach(function (h) {
        var li = el("li", "");
        li.appendChild(el("div", "dim", "The hand: " + h.pieces.join(" / ")));
        h.ideas.forEach(function (x) {
          li.appendChild(el("div", "who", x.label));
          if (x.texts.length === 0) li.appendChild(el("div", "dim", "Nothing that could be used."));
          x.texts.forEach(function (t) { li.appendChild(el("div", "", t)); });
          if (x.more > 0) li.appendChild(el("div", "dim", "And " + x.more + " more."));
        });
        list.appendChild(li);
      });
      box.appendChild(list);
    }
    box.appendChild(el("p", "dim", "To pass it on: I chose " + (choice === "none" ? "no difference" : choice + ", where Evil thought with " + key.labels[choice === "A" ? 0 : 1]) + "."));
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
