// The preset test: does a way of writing make a story better, or only make
// every telling more like the last?
//
// The same small story is told several times under each way of writing: with
// no preset, with a preset that ships, with a preset of the person's own, and
// with a SillyTavern preset brought over as it is. The player's lines are the
// same every time, word for word, so the only thing that differs between two
// tellings is how the narrator was told to write. The two heads sleep, since
// what they bring in would differ by chance and not by preset.
//
// Three kinds of count come out of it:
//
//   by code      how alike two tellings of the same kind are, phrase by
//                phrase; how much of the player's own words comes back; how
//                long the replies run. No AI takes part in these.
//   by judges    what happened in each telling is boiled down and sorted, as
//                in the playthrough test, to see how often the same event
//                comes again; and each judge is shown the same moment from
//                every kind, unmarked and shuffled, and says which is best
//                written and which is most like stock AI prose.
//   by a person  the same unmarked moments go on one page to choose from.
//
// It gives no pass or fail. It is a comparison to read.

import type { PresetInput } from "../../shared/presets.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import type { Dice } from "../rules/heads.ts";
import { shuffled } from "./headtest.ts";
import type { Answer } from "./judges.ts";
import { beginScript, ScriptStopped, type ScriptBase } from "./scripted.ts";
import { embed, seal } from "./toolkit.ts";

export interface PresetScript extends ScriptBase {
  about: string;
  scenes: (ScriptBase["scenes"][number] & { says: string[] })[];
}

/** One way of writing under test. `presetId` is empty for no preset at all. */
export interface Arm {
  id: string;
  label: string;
  presetId: string;
  /** For the fresh material comparison: which of its two switches this way of telling has on. Left out, both are off. */
  fresh?: { trim: boolean; stock: boolean };
  /** For the heads comparison: whether the two heads are awake in this way of telling. */
  heads?: boolean;
}

export interface Telling {
  arm: string;
  /** Counted from 1. */
  run: number;
  opening: string;
  turns: { say: string; reply: string; failed: boolean }[];
}

// ---- telling it ------------------------------------------------------------------------

/** One telling, in a world of its own that is set to the arm's preset. */
export async function tell(
  play: Play,
  worlds: Worlds,
  script: PresetScript,
  arm: Arm,
  run: number,
  onTurn?: () => void,
  /** Run once the story has begun and before the player's first line: for a test that lays something into the world first. */
  prepare?: (world: WorldDb, storyId: number, person: (name: string) => number) => void,
): Promise<{ telling: Telling; world: WorldDb; storyId: number }> {
  const { world, storyId, person } = await beginScript(play, worlds, { ...script, world: { ...script.world, presetId: arm.presetId } });
  prepare?.(world, storyId, person);
  const replies = (): { text: string; failed: boolean; why: string }[] =>
    play
      .getState(world, storyId)
      .messages.filter((m) => m.role === "narrator")
      .map((m) => ({ text: m.text, failed: m.variant?.status === "failed", why: m.variant?.failure?.detail ?? "" }));
  const opening = replies()[0]?.text ?? "";
  await play.freshWork;
  const turns: Telling["turns"] = [];
  let failedInARow = 0;
  for (const [k, scene] of script.scenes.entries()) {
    if (k > 0) {
      play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
      await play.settled(world, storyId);
    }
    for (const say of scene.says) {
      play.send(world, storyId, { text: say, note: "" });
      await play.settled(world, storyId);
      // Anyone's own ways that are being written are finished before the next line, so every telling is dealt from the same point.
      await play.freshWork;
      const reply = replies().at(-1);
      failedInARow = reply?.failed ? failedInARow + 1 : 0;
      if (failedInARow >= 3) throw new ScriptStopped("The narrator could not reply", reply?.why ?? "");
      turns.push({ say, reply: reply?.failed ? "" : (reply?.text ?? ""), failed: reply?.failed ?? true });
      onTurn?.();
    }
  }
  return { telling: { arm: arm.id, run, opening, turns }, world, storyId };
}

// ---- counting by code ------------------------------------------------------------------

export function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];
}

/** Every run of `n` words in a text, each once. Runs never cross the end of a sentence. */
export function phrases(text: string, n: number): Set<string> {
  const out = new Set<string>();
  for (const sentence of text.toLowerCase().split(/[.!?;:\n"“”()[\]—–]+/)) {
    const words = wordsOf(sentence);
    for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  }
  return out;
}

/** How much two sets share: what is in both over what is in either. 0 for two empty sets. */
export function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both += 1;
  return both / (a.size + b.size - both);
}

const mean = (values: number[]): number => (values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length);

export interface CodeCount {
  tellings: number;
  replies: number;
  failed: number;
  /** Words in a reply, on average. */
  words: number;
  /**
   * How alike two tellings are: for the reply to the same line in two
   * tellings of this kind, the share of three-word phrases they have in
   * common, averaged over every pair. Higher is more alike.
   */
  alike: number;
  /** Of every four-word phrase this kind wrote, the share that turned up in more than one of its tellings. */
  shared: number;
  /** Of the three-word phrases in the player's line, the share that came straight back in the reply. */
  echo: number;
  /** Long dashes for every thousand words. */
  dashes: number;
  /** The four-word phrases found in the most tellings, with how many. For the detail file only. */
  worn: { phrase: string; tellings: number }[];
}

/** What code alone can say about one kind's tellings. `names` are left out of phrases, since every telling must use them. */
export function countByCode(tellings: readonly Telling[], names: readonly string[] = []): CodeCount {
  const good = tellings.flatMap((t) => [t.opening, ...t.turns.filter((x) => !x.failed).map((x) => x.reply)]).filter(Boolean);
  const totalWords = good.reduce((n, r) => n + wordsOf(r).length, 0);
  const nameWords = new Set(names.flatMap((n) => wordsOf(n)));
  const named = (phrase: string): boolean => phrase.split(" ").some((w) => nameWords.has(w));

  // The reply to the same line, in every pair of tellings.
  const pairs: number[] = [];
  const slots = Math.max(0, ...tellings.map((t) => t.turns.length)) + 1;
  for (let slot = 0; slot < slots; slot++) {
    const at = tellings.map((t) => (slot === 0 ? t.opening : t.turns[slot - 1] && !t.turns[slot - 1]!.failed ? t.turns[slot - 1]!.reply : "")).filter(Boolean);
    const sets = at.map((r) => new Set([...phrases(r, 3)].filter((p) => !named(p))));
    for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) if (sets[i]!.size + sets[j]!.size > 0) pairs.push(overlap(sets[i]!, sets[j]!));
  }

  // Four-word phrases, by how many tellings hold them.
  const inTellings = new Map<string, number>();
  for (const t of tellings) {
    const mine = new Set<string>();
    for (const r of [t.opening, ...t.turns.filter((x) => !x.failed).map((x) => x.reply)]) for (const p of phrases(r, 4)) if (!named(p)) mine.add(p);
    for (const p of mine) inTellings.set(p, (inTellings.get(p) ?? 0) + 1);
  }
  const more = [...inTellings].filter(([, n]) => n > 1);

  const echoes: number[] = [];
  for (const t of tellings) {
    for (const turn of t.turns) {
      if (turn.failed) continue;
      const said = phrases(turn.say, 3);
      if (said.size === 0) continue;
      const back = phrases(turn.reply, 3);
      let both = 0;
      for (const p of said) if (back.has(p)) both += 1;
      echoes.push(both / said.size);
    }
  }

  return {
    tellings: tellings.length,
    replies: good.length,
    failed: tellings.reduce((n, t) => n + t.turns.filter((x) => x.failed).length, 0),
    words: good.length === 0 ? 0 : totalWords / good.length,
    alike: mean(pairs),
    shared: inTellings.size === 0 ? 0 : more.length / inTellings.size,
    echo: mean(echoes),
    dashes: totalWords === 0 ? 0 : (good.join(" ").match(/[—–]/g)?.length ?? 0) / (totalWords / 1000),
    worn: more
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([phrase, n]) => ({ phrase, tellings: n })),
  };
}

// ---- what repeats, by the judges' sorting -----------------------------------------------

export interface Line {
  arm: string;
  run: number;
  text: string;
}

/**
 * For one kind: how many lines it has, and how many came again in another of
 * its own tellings. A group counts as a repeat for every telling of the kind
 * beyond its first, as in the playthrough test.
 */
export function repeatsFor(groups: readonly number[][], lines: readonly Line[], arm: string): { lines: number; repeats: number; rate: number } {
  const mine = lines.filter((x) => x.arm === arm).length;
  let repeats = 0;
  for (const g of groups) {
    const runs = new Set(g.filter((i) => lines[i]?.arm === arm).map((i) => lines[i]!.run));
    if (runs.size > 1) repeats += runs.size - 1;
  }
  return { lines: mine, repeats, rate: mine === 0 ? 0 : repeats / mine };
}

/** The middle rate of several sortings. Null when none could be read. */
export function middleRate(sortings: readonly (number[][] | null)[], lines: readonly Line[], arm: string): { lines: number; rate: number } | null {
  const read = sortings.filter((g): g is number[][] => g !== null).map((g) => repeatsFor(g, lines, arm));
  if (read.length === 0) return null;
  const rates = read.map((r) => r.rate).sort((a, b) => a - b);
  return { lines: read[0]!.lines, rate: rates[Math.floor((rates.length - 1) / 2)] ?? 0 };
}

// ---- the same moment from every kind -----------------------------------------------------

export interface Round {
  /** What the player wrote, or empty for the opening. */
  say: string;
  /** In the order shown: the first is A. */
  cards: { arm: string; text: string }[];
}

/**
 * One round for each telling number: the reply to one line, from every kind,
 * in an order the dice choose. Round 1 takes the opening, round 2 the first
 * line, and so on, so that a reader meets different moments of the story. A
 * round is left out when a kind has nothing for it.
 */
export function rounds(tellings: readonly Telling[], arms: readonly Arm[], dice: Dice, perRun = 2): Round[] {
  const out: Round[] = [];
  const runs = [...new Set(tellings.map((t) => t.run))].sort((a, b) => a - b);
  const slots = Math.max(0, ...tellings.map((t) => t.turns.length)) + 1;
  let slot = 0;
  for (const run of runs) {
    for (let n = 0; n < perRun; n++, slot++) {
      const at = slot % slots;
      const cards = arms.map((arm) => {
        const t = tellings.find((x) => x.arm === arm.id && x.run === run);
        const text = !t ? "" : at === 0 ? t.opening : t.turns[at - 1] && !t.turns[at - 1]!.failed ? t.turns[at - 1]!.reply : "";
        return { arm: arm.id, text: text.trim() };
      });
      if (cards.some((c) => !c.text)) continue;
      const say = at === 0 ? "" : (tellings.find((t) => t.run === run)?.turns[at - 1]?.say ?? "");
      out.push({ say, cards: shuffled(cards.length, dice).map((i) => cards[i]!) });
    }
  }
  return out;
}

export const LETTERS = ["A", "B", "C", "D", "E", "F"];

export const PICK_RULES = `You are comparing pieces of prose from an interactive story. Each piece below was written by a narrator in answer to the same line from the player, at the same moment of the same story. They differ only in how the narrator was told to write. You are not told how.

Read them as a demanding reader of fiction would. Then say:
- "best": the letter of the piece you would most want to keep reading. Judge the prose itself: whether people sound like themselves and unlike each other, whether detail is specific and earned, whether it moves the moment forward and leaves the player something to do.
- "stock": the letter of the piece that reads most like stock AI prose: worn phrases, tidy summing-up, feelings named instead of shown, every reply built the same way. If none does, write "none".
- "because": one sentence on what set the best apart.

Length alone is neither a virtue nor a fault. One JSON object and nothing else:
{"best": "A", "stock": "C", "because": "..."}`;

export function pickText(round: Round): string {
  const head = round.say ? `THE PLAYER WROTE\n\n${round.say}` : "THIS IS HOW THE STORY OPENS. THE PLAYER HAS NOT WRITTEN YET.";
  return [head, ...round.cards.map((c, i) => `PIECE ${LETTERS[i]}\n\n${c.text}`)].join("\n\n\n");
}

export interface Picks {
  /** Votes for best and for most like stock prose, by kind. */
  best: Record<string, number>;
  stock: Record<string, number>;
  /** Votes that could be read, and those that named no piece as stock. */
  read: number;
  noStock: number;
}

/** Adds the judges' answers on one round to the running count. */
export function addPicks(picks: Picks, round: Round, answers: readonly Answer[]): void {
  const armOf = (v: unknown): string | null => {
    const at = typeof v === "string" ? LETTERS.indexOf(v.trim().toUpperCase().replace(/^PIECE\s+/, "")) : -1;
    return at >= 0 && at < round.cards.length ? round.cards[at]!.arm : null;
  };
  for (const a of answers) {
    if (!a.object) continue;
    const best = armOf(a.object.best);
    if (!best) continue;
    picks.read += 1;
    picks.best[best] = (picks.best[best] ?? 0) + 1;
    const stock = armOf(a.object.stock);
    if (stock) picks.stock[stock] = (picks.stock[stock] ?? 0) + 1;
    else picks.noStock += 1;
  }
}

// ---- the blind page ----------------------------------------------------------------------

/**
 * One page, with nothing fetched from anywhere, that shows each round's
 * pieces as A, B, C and D and asks which the reader would rather read on. It
 * says which way of writing wrote which only when every round has an answer.
 * Every word of the story is put on the page as text, never as markup.
 */
export function blindPage(title: string, all: readonly Round[], arms: readonly Arm[]): string {
  const shown = all.map((r) => ({ say: r.say, cards: r.cards.map((c) => c.text) }));
  const key = seal(all.map((r) => r.cards.map((c) => c.arm)));
  const names = Object.fromEntries(arms.map((a) => [a.id, a.label]));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blind presets</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0b0c; color: #d9d9d6; font: 17px/1.65 Georgia, "Times New Roman", serif; }
  main { max-width: 44rem; margin: 0 auto; padding: 2.5rem 1.25rem 6rem; }
  h1 { font-size: 1.35rem; font-weight: normal; margin: 0 0 .4rem; color: #fff; }
  h2 { font-size: 1.05rem; font-weight: normal; margin: 2rem 0 .5rem; color: #fff; }
  .lead, .dim { color: #8d8d89; font-size: .95rem; }
  .say { border-left: 2px solid #3a3a3a; padding-left: 1rem; color: #b9b9b5; white-space: pre-wrap; }
  .bar { display: flex; flex-wrap: wrap; gap: .4rem; padding: .75rem 0; border-bottom: 1px solid #262626; }
  button { font: inherit; font-size: .95rem; color: #d9d9d6; background: none; border: 1px solid #3a3a3a; padding: .4rem .85rem; cursor: pointer; }
  button:hover { border-color: #8d8d89; }
  button[aria-pressed="true"], button[aria-selected="true"] { background: #e9e9e6; color: #0b0b0c; border-color: #e9e9e6; }
  button.done { border-style: dashed; }
  button:disabled { opacity: .4; cursor: default; }
  .card { border-top: 1px solid #262626; padding: 1.25rem 0; }
  .card b { font-weight: normal; color: #8d8d89; letter-spacing: .06em; display: block; margin-bottom: .35rem; }
  .card p { margin: 0 0 .9rem; white-space: pre-wrap; }
  .pick { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid #262626; }
  #answer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid #262626; }
</style>
</head>
<body>
<main>
  <h1 id="title"></h1>
  <p class="lead">The same story was told several times, and the player's lines were the same every time. The only thing that changed was how the narrator was told to write. Each round below shows one moment of the story as each way of writing told it, in a shuffled order. For each round, pick the one you would most want to keep reading. The page says which was which once every round has an answer.</p>
  <div class="bar" id="rounds" role="tablist" aria-label="Rounds"></div>
  <h2 id="where"></h2>
  <p class="say" id="say"></p>
  <div id="cards"></div>
  <div class="pick" id="pick"></div>
  <div class="bar"><button id="reveal" disabled>Show which was which</button></div>
  <div id="answer" hidden></div>
</main>
<script type="application/json" id="data">${embed(shown)}</script>
<script>
(function () {
  var all = JSON.parse(document.getElementById("data").textContent);
  var sealed = "${key}";
  var names = ${embed(names)};
  var letters = ${embed(LETTERS)};
  var saved = "cerberus.presets." + sealed.slice(0, 24);
  var picks = {};
  var round = 0;
  try { picks = JSON.parse(localStorage.getItem(saved) || "{}") || {}; } catch (err) { picks = {}; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  document.getElementById("title").textContent = ${embed(title)};
  function done() { return all.every(function (r, i) { return picks[i] !== undefined; }); }
  function draw() {
    var bar = document.getElementById("rounds");
    bar.textContent = "";
    all.forEach(function (r, i) {
      var b = el("button", picks[i] !== undefined ? "done" : "", String(i + 1));
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(i === round));
      b.setAttribute("aria-label", "Round " + (i + 1) + (picks[i] !== undefined ? ", answered" : ""));
      b.addEventListener("click", function () { round = i; draw(); window.scrollTo(0, 0); });
      bar.appendChild(b);
    });
    document.getElementById("where").textContent = "Round " + (round + 1) + " of " + all.length;
    var say = document.getElementById("say");
    say.textContent = all[round].say ? "The player wrote: " + all[round].say : "This is how the story opens.";
    var box = document.getElementById("cards");
    box.textContent = "";
    all[round].cards.forEach(function (text, i) {
      var card = el("div", "card");
      card.appendChild(el("b", "", "Telling " + letters[i]));
      card.appendChild(el("p", "", text));
      box.appendChild(card);
    });
    var pick = document.getElementById("pick");
    pick.textContent = "";
    pick.appendChild(el("span", "dim", "Which would you most want to keep reading?"));
    all[round].cards.map(function (s, i) { return letters[i]; }).concat(["None stands out"]).forEach(function (label, i) {
      var value = i < all[round].cards.length ? i : -1;
      var b = el("button", "", label);
      b.setAttribute("aria-pressed", String(picks[round] === value));
      b.addEventListener("click", function () {
        picks[round] = value;
        try { localStorage.setItem(saved, JSON.stringify(picks)); } catch (err) {}
        for (var n = 1; n <= all.length; n++) {
          var next = (round + n) % all.length;
          if (picks[next] === undefined) { round = next; window.scrollTo(0, 0); break; }
        }
        draw();
      });
      pick.appendChild(b);
    });
    document.getElementById("reveal").disabled = !done();
  }
  document.getElementById("reveal").addEventListener("click", function () {
    if (!done()) return;
    var key = JSON.parse(decodeURIComponent(escape(atob(sealed))));
    var counts = {};
    var none = 0;
    var box = document.getElementById("answer");
    box.textContent = "";
    box.hidden = false;
    var list = el("ol", "");
    key.forEach(function (arms, i) {
      var c = picks[i];
      if (c === -1) none++; else counts[arms[c]] = (counts[arms[c]] || 0) + 1;
      list.appendChild(el("li", "", arms.map(function (a, n) { return letters[n] + " was " + names[a]; }).join(". ") + ". You chose " + (c === -1 ? "none" : letters[c]) + "."));
    });
    var parts = Object.keys(names).map(function (a) { return names[a] + ": " + (counts[a] || 0); });
    box.appendChild(el("h2", "", "Of " + key.length + " rounds, you chose " + parts.join(", ") + ", and none in " + none + "."));
    box.appendChild(list);
    box.appendChild(el("p", "dim", "To pass it on: " + parts.join(", ") + ", none " + none + ", of " + key.length + "."));
    box.scrollIntoView();
  });
  draw();
})();
</script>
</body>
</html>
`;
}
