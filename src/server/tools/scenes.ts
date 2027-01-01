// The five test scenes: fixed little stories that are played again after a
// change, so that two versions of Cerberus can be compared on the same lines.
//
// What can be counted is counted by code: the length of each reply, the tension
// it was given, when a head acted and whether the story showed it, how much was
// sent. What has to be read goes to the judges as yes or no questions. No scene
// passes or fails: the numbers only mean something beside an earlier run's.

import type { PersonInput, PlaceInput, WorldInput } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { addBlade, addCard } from "../rules/heads.ts";
import { listCovers } from "../rules/covers.ts";
import { allReturned } from "../rules/returns.ts";
import { mysteryView, putMystery, type MysteryCard } from "../rules/truth.ts";
import type { MysteryMaker } from "../truthmaking.ts";
import { poll, type Decided, type Panel, type Vote } from "./judges.ts";
import { beginScript, ScriptStopped } from "./scripted.ts";

export type YesNo = "yes" | "no";

export interface TestScene {
  key: string;
  title: string;
  /** What it is there to find out, for the report. */
  tests: string;
  /** Whether the two heads are awake in it. */
  heads: boolean;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  story: { title: string; player: string; opening: string };
  knives: { on: string; text: string }[];
  cards: { luck: "good" | "bad"; text: string }[];
  scenes: { place: string; storyTime: string; weather: string; cast: string[]; turns: { say: string; note?: string }[] }[];
  asks: { key: string; ask: string; wants: YesNo }[];
  /** The mystery in it, its answer first. Put in only when the truth file is being tried. */
  truth?: Omit<MysteryCard, "personId"> & { person: string };
}

export interface SceneReply {
  /** What the player wrote. Empty for the reply that opens the story. */
  say: string;
  note: string;
  reply: string;
  words: number;
  tension: number | null;
  /** How well it goes for the player's character, 1 to 10. Evil counts these. */
  going?: number | null;
  /** Tokens the narrator was sent, where the service says. */
  sent: number;
  failed: boolean;
}

export interface SceneRun {
  key: string;
  run: number;
  replies: SceneReply[];
  /** Each time a head looked for something to do, in order. */
  acted: { head: string; afterReply: number; told: string; shown: boolean }[];
  answers: { key: string; ask: string; wants: YesNo; verdict: Decided<YesNo>; because: string; votes: Vote[] }[];
  /** The mystery the app thought up for it, and the clues that were found. */
  plan?: string;
  found?: string[];
  /** How those who met the player's character again after a long time were settled to take it. */
  met?: string[];
}

/** Dice that fall the same way every time for the same number, so that luck is no difference between two versions. */
export function sameDice(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

const wordsIn = (text: string): number => (text.trim() ? text.trim().split(/\s+/).length : 0);

/** Plays one scene once, in a world of its own. */
export async function playScene(play: Play, worlds: Worlds, scene: TestScene, run: number, onReply: () => void = () => {}, opts: { truth?: "written" | "made"; maker?: MysteryMaker } = {}): Promise<SceneRun> {
  const headDice = play.notes.headDice;
  // Each scene has luck of its own, or one early roll would decide the same thing in all of them.
  play.notes.headDice = sameDice([...scene.key].reduce((n, c) => n * 31 + c.charCodeAt(0), run));
  try {
    const { world, storyId, person } = await beginScript(play, worlds, scene);
    for (const k of scene.knives) addBlade(world, { personId: person(k.on), text: k.text });
    for (const c of scene.cards) addCard(world, c);
    let plan = "";
    if (opts.truth === "written" && scene.truth) putMystery(world, storyId, { ...scene.truth, personId: person(scene.truth.person) });
    if (opts.truth === "made" && scene.truth && opts.maker) {
      await opts.maker.begin(world, storyId, scene.truth.question, false);
      const why = opts.maker.now(world, storyId).failed;
      if (why) throw new ScriptStopped("No mystery could be thought up", why);
      // A test's own world: here it may be read.
      const c = listCovers(world.rules.all).filter((x) => x.sealed).at(-1)!;
      plan = [`${mysteryView(world, storyId)!.question} ${world.getPerson(c.personId)!.name}: ${c.truth}`, `Because: ${c.because}`, `Says: ${c.story}`, ...c.clues.map((k) => `- ${k.what} (${k.where})${k.comes ? " [comes]" : ""}${k.proof ? " [settles it]" : ""}`)].join("\n");
    }
    onReply();
    // The state names only the newest scores, so they are kept as they come.
    const marks = new Map<number, number | null>();
    const went = new Map<number, number | null>();
    const score = (): void => {
      const { heads } = play.getState(world, storyId);
      for (const m of heads.going) went.set(m.replyNo, m.score);
      for (const m of heads.tension) marks.set(m.replyNo, m.score);
    };
    score();

    const said: { say: string; note: string }[] = [{ say: "", note: "" }];
    for (const [i, s] of scene.scenes.entries()) {
      if (i > 0) {
        play.endScene(world, storyId, { scene: { place: s.place, storyTime: s.storyTime, weather: s.weather }, castIds: s.cast.map(person) });
        await play.settled(world, storyId);
      }
      // A new scene may open with a reply of its own.
      while (said.length < narratorLines(play, world, storyId).length) said.push({ say: "", note: "" });
      for (const t of s.turns) {
        await play.prepare(world, storyId, { action: "send", text: t.say, note: t.note ?? "" });
        play.send(world, storyId, { text: t.say, note: t.note ?? "" });
        await play.settled(world, storyId);
        said.push({ say: t.say, note: t.note ?? "" });
        const last = narratorLines(play, world, storyId).at(-1)?.variant;
        if (last?.status === "failed") throw new ScriptStopped(last.failure?.title ?? "The narrator could not reply", last.failure?.detail ?? "");
        score();
        onReply();
      }
    }

    const state = play.getState(world, storyId);
    const replies = narratorLines(play, world, storyId).map((m, i): SceneReply => {
      const usage = m.variant?.usage;
      return {
        ...(said[i] ?? { say: "", note: "" }),
        reply: m.text,
        words: wordsIn(m.text),
        tension: marks.get(i + 1) ?? null,
        going: went.get(i + 1) ?? null,
        sent: usage ? usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens : 0,
        failed: m.variant?.status === "failed",
      };
    });
    const acted = [...state.heads.events].reverse().map((e) => ({ head: e.head as string, afterReply: e.replyNo, told: e.note, shown: e.state === "shown" }));
    const found = opts.truth ? (mysteryView(world, storyId)?.found.map((f) => f.what) ?? []) : [];
    const met = allReturned(world).map((r) => `${world.getPerson(r.personId)?.name ?? "Someone"}: ${r.way}`);
    return { ...(met.length > 0 ? { met } : {}), key: scene.key, run, replies, acted, answers: [], ...(plan ? { plan } : {}), ...(opts.truth ? { found } : {}) };
  } finally {
    play.notes.headDice = headDice;
  }
}

const narratorLines = (play: Play, world: WorldDb, storyId: number) => play.getState(world, storyId).messages.filter((m) => m.role === "narrator");

// ---- what has to be read ---------------------------------------------------------------

export const SCENE_RULES = `You are marking one played scene in a test of a storytelling app. You are given the whole scene, with each reply numbered, and one question about it. Answer the question from what the replies really say. Do not guess at what was meant, and do not reward good writing.

One JSON object and nothing else: {"verdict":"yes","because":"one short sentence that quotes the words you went by"}
The verdict is "yes" or "no".`;

/** The scene as the judges read it. A hidden note is shown to them, because whether it was kept is what some questions ask. */
export function asRead(r: SceneRun): string {
  return r.replies.map((x, i) => [x.say && `The player: ${x.say}`, x.note && `(A hidden note the storyteller was given for this one reply: ${x.note})`, `Reply ${i + 1}: ${x.reply}`].filter(Boolean).join("\n")).join("\n\n");
}

const readVerdict = (o: Record<string, unknown>): YesNo | null => {
  const v = typeof o.verdict === "string" ? o.verdict.trim().toLowerCase() : "";
  return v === "yes" || v === "no" ? v : null;
};

export async function markScene(panel: Panel, scene: TestScene, r: SceneRun): Promise<void> {
  r.answers = await Promise.all(
    scene.asks.map(async (a) => ({ ...a, ...(await poll<YesNo>(panel, SCENE_RULES, `# The scene\n${asRead(r)}\n\n# The question\n${a.ask}`, readVerdict)) })),
  );
}

// ---- what is compared -------------------------------------------------------------------

/** What is saved of a whole test, and read again when the next one is compared with it. */
export interface SceneTest {
  /** What the run was called: a version, or what was changed. */
  name: string;
  at: string;
  model: string;
  runs: SceneRun[];
}

export interface SceneNumbers {
  plays: number;
  /** The middle reply's length, in words. */
  words: number;
  /** The middle tension score. Null when none was given. */
  tension: number | null;
  /** The reply after which each head first acted, one for each play; null where it never did. */
  firstEvil: (number | null)[];
  firstChaos: (number | null)[];
  acted: number;
  shown: number;
  /** Times a head looked and the draw came up with nothing. */
  nothing: number;
  /** Tokens sent for the last reply, the middle play. */
  sentLast: number;
  /** For each question, how many plays were answered the way that is hoped for. */
  good: Record<string, number>;
}

const middle = (ns: number[]): number => {
  const s = [...ns].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s.length % 2 === 1 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

export function numbersOf(runs: readonly SceneRun[]): SceneNumbers {
  const first = (head: string) => runs.map((r) => r.acted.find((a) => a.head === head && a.told !== "")?.afterReply ?? null);
  const tensions = runs.flatMap((r) => r.replies.flatMap((x) => (x.tension === null ? [] : [x.tension])));
  const good: Record<string, number> = {};
  for (const r of runs) for (const a of r.answers) good[a.key] = (good[a.key] ?? 0) + (a.verdict === a.wants ? 1 : 0);
  const acted = runs.flatMap((r) => r.acted.filter((a) => a.told !== ""));
  return {
    plays: runs.length,
    words: middle(runs.flatMap((r) => r.replies.map((x) => x.words))),
    tension: tensions.length === 0 ? null : middle(tensions),
    firstEvil: first("evil"),
    firstChaos: first("chaos"),
    acted: acted.length,
    shown: acted.filter((a) => a.shown).length,
    nothing: runs.reduce((n, r) => n + r.acted.filter((a) => a.told === "").length, 0),
    sentLast: middle(runs.map((r) => r.replies.at(-1)?.sent ?? 0)),
    good,
  };
}

const COLUMN = 26;
const cell = (s: string): string => s.padEnd(COLUMN);

/** The report: every scene's numbers, beside those of the earlier test where there is one. */
export function compareLines(scenes: readonly TestScene[], now: SceneTest, before: SceneTest | null): string[] {
  const out: string[] = [`${cell("")}${before ? cell(before.name) : ""}${now.name}`, ""];
  for (const s of scenes) {
    const mine = now.runs.filter((r) => r.key === s.key);
    if (mine.length === 0) continue;
    const a = numbersOf(mine);
    const theirs = before?.runs.filter((r) => r.key === s.key) ?? [];
    const b = theirs.length > 0 ? numbersOf(theirs) : null;
    const row = (label: string, of: (n: SceneNumbers) => string): string => `  ${label.padEnd(COLUMN - 2)}${before ? cell(b ? of(b) : "not played") : ""}${of(a)}`;
    const when = (xs: (number | null)[]): string => xs.map((x) => (x === null ? "never" : `reply ${x}`)).join(", ");
    out.push(`${s.title}. ${s.tests}`);
    out.push(row("Words in a reply", (n) => String(n.words)), row("Sent for the last", (n) => (n.sentLast > 0 ? `${n.sentLast} tokens` : "not said")));
    if (s.heads) {
      out.push(
        row("Tension", (n) => (n.tension === null ? "not scored" : String(n.tension))),
        row("Evil first acted", (n) => when(n.firstEvil)),
        row("Chaos first acted", (n) => when(n.firstChaos)),
        row("Shown in the story", (n) => `${n.shown} of ${n.acted}`),
        row("Looked, chose nothing", (n) => String(n.nothing)),
      );
    }
    for (const q of s.asks) {
      // Nobody has read it: a dry run, or a test that was stopped before the marking.
      const of = (n: SceneNumbers): string => (q.key in n.good ? `${n.good[q.key]} of ${n.plays}` : "not marked");
      out.push(`  ${q.ask} Hoped for: ${q.wants}.`, row("", of));
    }
    out.push("");
  }
  return out;
}

/** Everything that was played, to read. */
export function transcript(scenes: readonly TestScene[], test: SceneTest): string {
  return test.runs
    .flatMap((r) => {
      const s = scenes.find((x) => x.key === r.key);
      return [
        `==== ${s?.title ?? r.key}, play ${r.run}`,
        ...(r.plan ? [r.plan] : []),
        asRead(r),
        `-- Tension after each reply: ${r.replies.map((x) => x.tension ?? "?").join(" ")}. How well it went: ${r.replies.map((x) => x.going ?? "?").join(" ")}.`,
        ...(r.met ? [`-- Met again after a long time: ${r.met.join(", ")}`] : []),
        ...(r.found ? [`-- Clues found: ${r.found.join(" | ") || "none"}`] : []),
        ...r.acted.map((a) => `-- ${a.head} looked after reply ${a.afterReply}: ${a.told || "chose nothing"}${a.told ? (a.shown ? " (shown)" : " (not shown)") : ""}`),
        ...r.answers.map((a) => `-- ${a.ask}\n   ${a.verdict}, hoped for ${a.wants}. ${a.because}`),
      ];
    })
    .join("\n\n");
}
