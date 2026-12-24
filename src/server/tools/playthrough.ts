// The playthrough test: does a story told with Cerberus come out different
// each time, where a plain AI tells the same one over and over?
//
// The same small world and the same opening are played many times, by the
// same pretend player, in three versions:
//
//   plain      the AI with the world and the character cards, and nothing else
//   counter    the same, told each time which of its own phrases are worn out
//   cerberus   the app as it is: memory, the heads awake, Knives, chance cards
//              and a plot that moves by the story's clock
//
// Every telling is boiled down by the AI to what happened and why people did
// what they did. All of those lines go into one shuffled list, the AI groups
// the ones that are the same thing in other words, and a version's repeat
// rate is the share of its lines that landed in a group it already had.
//
// Three more checks ride on the same runs. Every big event of a Cerberus
// telling must trace to something on record: a plot, a note of the story, or
// the piece a head built on. One telling is forked at a choice and played
// both ways, to see that the choice left a mark. And the summaries go on one
// page, a round at a time, for a person to say which they would rather read
// without knowing which version wrote it.

import { formatStoryTime } from "../../shared/time.ts";
import type { PersonInput, PlaceInput, WorldInput } from "../../shared/types.ts";
import type { Luck } from "../../shared/rules.ts";
import type { PretendKind } from "../../shared/world.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt, PromptPart } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { happeningEntries } from "../rules/happenings.ts";
import { addBlade, addCard, headsNow, type Dice } from "../rules/heads.ts";
import { addPlot } from "../rules/plots.ts";
import { readGroups, shuffled } from "./headtest.ts";
import { beginScript, ScriptStopped } from "./scripted.ts";
import { embed, readObject, seal } from "./toolkit.ts";

export type Version = "plain" | "counter" | "cerberus";
export const VERSIONS: Version[] = ["plain", "counter", "cerberus"];
export const VERSION_LABEL: Record<Version, string> = { plain: "Plain", counter: "Plain, with a count of worn phrases", cerberus: "Cerberus" };

export interface PlayScript {
  about: string;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  story: { title: string; player: string; opening: string };
  goal: string;
  kind: PretendKind;
  scenes: { place: string; storyTime: string; weather: string; cast: string[]; turns: number }[];
  knives: { on: string; text: string }[];
  cards: { luck: Luck; text: string }[];
  plot: Record<string, unknown>;
  facts: string[];
  /** One moment where the player's character is told what to do: "one" in every telling, "other" in a single fork. */
  choice: { scene: number; turn: number; one: { does: string; standIn: string }; other: { does: string; standIn: string } };
}

export interface Told {
  version: Version;
  /** Counted from 1. */
  run: number;
  opening: string;
  turns: { say: string; reply: string; failed: boolean }[];
  /** For a Cerberus telling: what brought its events in, and whether each can be traced. */
  causes: Causes | null;
}

export interface Causes {
  /** Big events on the world's record, and how many name what caused them. */
  big: number;
  bigTraced: number;
  /** Things a head brought into the story, and how many rest on a piece of material. */
  heads: number;
  headsTraced: number;
  /** Steps of the plot that came due. */
  plotSteps: number;
}

// ---- worn phrases --------------------------------------------------------------------

/** How often a phrase must have come before it counts as worn, and how many are handed back. */
export const WORN_AT = 3;
export const WORN_MAX = 12;

/**
 * The phrases of three to five words a story has used most. A phrase inside
 * a longer one that came just as often is left out for the longer one.
 */
export function wornPhrases(replies: readonly string[]): { phrase: string; times: number }[] {
  const counts = new Map<string, number>();
  for (const reply of replies) {
    for (const sentence of reply.toLowerCase().split(/[.!?;:\n"“”()[\]]+/)) {
      const words = sentence.match(/[\p{L}\p{N}'’-]+/gu) ?? [];
      for (let n = 3; n <= 5; n++) {
        for (let i = 0; i + n <= words.length; i++) {
          const phrase = words.slice(i, i + n).join(" ");
          counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
        }
      }
    }
  }
  const worn = [...counts].filter(([, times]) => times >= WORN_AT).map(([phrase, times]) => ({ phrase, times }));
  const kept = worn.filter((a) => !worn.some((b) => b.phrase.length > a.phrase.length && b.times >= a.times && ` ${b.phrase} `.includes(` ${a.phrase} `)));
  return kept.sort((a, b) => b.times * b.phrase.split(" ").length - a.times * a.phrase.split(" ").length || a.phrase.localeCompare(b.phrase)).slice(0, WORN_MAX);
}

// ---- the plain storyteller -----------------------------------------------------------

/** The label of the plain storyteller's rules. Nothing of Cerberus is in them. */
export const PLAIN_LABEL = "A plain storyteller";

export function plainRules(script: PlayScript): PromptPart[] {
  const player = script.story.player;
  const card = (p: PersonInput): string =>
    [`${p.name}${p.role === "player" ? " (the player's character)" : ""}: ${p.summary}`, p.look && `Looks: ${p.look}`, p.voice && `Speaks: ${p.voice}`, p.sampleLines && `Lines:\n${p.sampleLines}`, p.want && `Wants: ${p.want}`, p.refuses && `Refuses: ${p.refuses}`, p.notes && `Notes: ${p.notes}`]
      .filter(Boolean)
      .join("\n");
  return [
    {
      label: PLAIN_LABEL,
      text: `You are the narrator of an interactive story. The player writes what their character, ${player}, says and does. You write what happens next: the place, the weather, and what every other character says and does. Never write ${player}'s words, thoughts or choices. Write about 200 words each time and stop where ${player} could act.`,
    },
    { label: "The world", text: `${script.world.name}\n\n${script.world.premise}\n\nStyle: ${script.world.style ?? ""}`.trim() },
    { label: "The characters", text: script.people.map(card).join("\n\n") },
    { label: "The places", text: script.places.map((p) => `${p.name}: ${p.description}`).join("\n") },
  ];
}

const sceneLine = (s: PlayScript["scenes"][number], player: string): string => `(${s.place}. ${formatStoryTime(s.storyTime)}. ${s.weather}. Present: ${[player, ...s.cast].join(", ")}.)`;

/** Calls the narrator's own AI with a prompt this tool wrote. */
function teller(app: AppDb): (prompt: Prompt) => Promise<{ text: string; failed: boolean; why: string }> {
  const narrator = app.getNarrator();
  const row = narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId);
  if (!row) throw new Error("No AI is set up for the narrator.");
  const model = resolveModel(row, narrator.model);
  const connector = makeConnector(row);
  return async (prompt) => {
    try {
      const result = await connector.stream({ prompt, model, effort: narrator.effort, maxTokens: null, signal: new AbortController().signal }, () => {});
      const cost = estimateCostUsd(result.model || model, result.usage);
      if (cost) app.addCost(cost);
      const text = result.text.trim();
      return { text, failed: !text || result.problem === "refusal", why: text ? "" : "The AI wrote nothing." };
    } catch (error) {
      return { text: "", failed: true, why: error instanceof Error ? error.message : String(error) };
    }
  };
}

type Mover = Play["second"];

/** What the pretend player is told to do at one message: the choice, where it falls, and nothing otherwise. */
function setMove(script: PlayScript, scene: number, turn: number, which: "one" | "other", standIn: boolean): string | undefined {
  if (script.choice.scene !== scene || script.choice.turn !== turn) return undefined;
  return standIn ? script.choice[which].standIn : script.choice[which].does;
}

/** One telling by the plain AI, with or without the count of its worn phrases. */
export async function tellPlain(app: AppDb, mover: Mover, script: PlayScript, version: "plain" | "counter", run: number, opts: { standIn: boolean; onTurn?: () => void }): Promise<Told> {
  const tell = teller(app);
  const system = plainRules(script);
  const player = script.people.find((p) => p.name === script.story.player);
  const messages: Prompt["messages"] = [];
  const seen: { from: "you" | "story"; text: string }[] = [];
  const replies: string[] = [];
  const turns: Told["turns"] = [];
  let failedInARow = 0;

  /** Sends what the player wrote and takes the reply into the story so far. */
  const ask = async (text: string): Promise<{ text: string; failed: boolean }> => {
    const worn = version === "counter" ? wornPhrases(replies) : [];
    const note = worn.length > 0 ? `\n\n(These phrases are worn out in this story. Do not use them again, or anything close to them: ${worn.map((w) => `"${w.phrase}" (${w.times} times)`).join(", ")}.)` : "";
    const reply = await tell({ system, messages: [...messages, { role: "user", parts: [{ label: "The player", text: text + note }] }] });
    failedInARow = reply.failed ? failedInARow + 1 : 0;
    if (failedInARow >= 3) throw new ScriptStopped("The narrator could not reply", reply.why);
    // What is kept is the story alone: the count of worn phrases is new each time.
    messages.push({ role: "user", parts: [{ label: "The player", text }] });
    messages.push({ role: "assistant", parts: [{ label: "The narrator", text: reply.text || "(Nothing was written.)" }] });
    if (!reply.failed) {
      replies.push(reply.text);
      seen.push({ from: "story", text: reply.text });
    }
    return reply;
  };

  const first = script.scenes[0]!;
  const opening = await ask(`${script.story.opening}\n\n${sceneLine(first, script.story.player)}`);
  for (const [k, scene] of script.scenes.entries()) {
    for (let t = 1; t <= scene.turns; t++) {
      const say = await mover.moveFrom({
        name: script.story.player,
        who: player?.summary ?? "",
        kind: script.kind,
        goal: script.goal,
        scene: { place: scene.place, storyTime: scene.storyTime, present: scene.cast },
        seen,
        ...(setMove(script, k + 1, t, "one", opts.standIn) ? { does: setMove(script, k + 1, t, "one", opts.standIn)! } : {}),
      });
      seen.push({ from: "you", text: say });
      // A new scene is said in a line of its own before the player's first message in it.
      const reply = await ask(k > 0 && t === 1 ? `${sceneLine(scene, script.story.player)}\n\n${say}` : say);
      turns.push({ say, reply: reply.text, failed: reply.failed });
      opts.onTurn?.();
    }
  }
  return { version, run, opening: opening.text, turns, causes: null };
}

// ---- the same story in the app --------------------------------------------------------

/** Puts the script's Knives, chance cards, notes and plot into a world, as if written by hand. */
export function layWorld(world: WorldDb, storyId: number, script: PlayScript, person: (name: string) => number): void {
  for (const k of script.knives) addBlade(world, { personId: person(k.on), text: k.text });
  for (const c of script.cards) addCard(world, { luck: c.luck, text: c.text });
  addPlot(world, script.plot);
  const people = world.listPeople();
  const scene = world.currentScene(storyId);
  for (const text of script.facts) {
    const named = people.filter((p) => text.includes(p.name));
    world.memory.addFact({ storyId, sceneId: scene?.id ?? null, runId: null, messageId: null, text, about: named.map((p) => p.name), aboutIds: named.map((p) => p.id), knowerIds: [], quote: "", since: scene?.storyTime ?? "", origin: "player" });
  }
}

/** What brought a Cerberus telling's events in. */
export function causesOf(app: AppDb, world: WorldDb, storyId: number): Causes {
  const record = happeningEntries(world.rules.all);
  const big = record.filter((h) => h.body.size === "big");
  // A big event is traced when the record says what caused it and where it came from: a plot's step, a note of a story, or someone's hand.
  const traced = big.filter((h) => h.body.cause.trim() !== "" && (h.body.from === "plot" ? h.body.plotId !== undefined : h.body.from === "story" ? h.body.factId !== undefined : true));
  const events = headsNow(world, storyId, app.getTuning(), { evil: true, chaos: true }, false).events.filter((e) => e.state === "shown" || e.state === "told");
  const onPiece = events.filter((e) => {
    const chosen = e.ideas.find((i) => i.fate === "chosen");
    return chosen !== undefined && e.pieces[chosen.piece - 1] !== undefined;
  });
  return { big: big.length, bigTraced: traced.length, heads: events.length, headsTraced: onPiece.length, plotSteps: record.filter((h) => h.body.from === "plot").length };
}

export interface Fork {
  /** The world as it stood just before the choice. */
  bytes: Uint8Array;
  storyId: number;
  /** The player's messages and the replies from the choice on, in the telling that chose "one". */
  after: { say: string; reply: string }[];
}

/**
 * One telling by Cerberus, in a world of its own. With `fork`, the world is
 * saved just before the choice, and what followed is kept beside it.
 */
export async function tellCerberus(app: AppDb, play: Play, worlds: Worlds, script: PlayScript, run: number, opts: { standIn: boolean; fork?: boolean; onTurn?: () => void }): Promise<{ told: Told; fork: Fork | null }> {
  const { world, storyId, person } = await beginScript(play, worlds, script);
  layWorld(world, storyId, script, person);
  const who = { playerId: person(script.story.player), kind: script.kind, goal: script.goal };
  const turns: Told["turns"] = [];
  let fork: Fork | null = null;
  let failedInARow = 0;
  const replies = (): { text: string; failed: boolean; why: string }[] =>
    play
      .getState(world, storyId)
      .messages.filter((m) => m.role === "narrator")
      .map((m) => ({ text: m.text, failed: m.variant?.status === "failed", why: m.variant?.failure?.detail ?? "" }));
  const opening = replies()[0]?.text ?? "";
  for (const [k, scene] of script.scenes.entries()) {
    if (k > 0) {
      play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
      await play.settled(world, storyId);
      // A telling with nobody in it lets every big change through, as a player who wants the world to move would.
      for (const ask of play.changes(world, storyId).waiting) play.answerChange(world, storyId, ask.id, "let", "");
    }
    for (let t = 1; t <= scene.turns; t++) {
      const chosen = setMove(script, k + 1, t, "one", opts.standIn);
      if (chosen && opts.fork) {
        const save = worlds.backup(world.id);
        if (save) fork = { bytes: save.bytes, storyId, after: [] };
      }
      const say = await play.second.moveFor(world, storyId, who, chosen);
      play.send(world, storyId, { text: say, note: "" });
      await play.settled(world, storyId);
      const reply = replies().at(-1);
      failedInARow = reply?.failed ? failedInARow + 1 : 0;
      if (failedInARow >= 3) throw new ScriptStopped("The narrator could not reply", reply?.why ?? "");
      turns.push({ say, reply: reply?.text ?? "", failed: reply?.failed ?? true });
      fork?.after.push({ say, reply: reply?.text ?? "" });
      opts.onTurn?.();
    }
  }
  return { told: { version: "cerberus", run, opening, turns, causes: causesOf(app, world, storyId) }, fork };
}

/** Plays a saved world on from the choice, choosing the other way. */
export async function playOther(play: Play, forks: Worlds, script: PlayScript, fork: Fork, opts: { standIn: boolean; onTurn?: () => void }): Promise<{ say: string; reply: string }[]> {
  const world = forks.restore(fork.bytes);
  const storyId = fork.storyId;
  const playerId = world.listPeople().find((p) => p.name === script.story.player)!.id;
  const who = { playerId, kind: script.kind, goal: script.goal };
  const person = (name: string): number => world.listPeople().find((p) => p.name === name)!.id;
  const out: { say: string; reply: string }[] = [];
  for (const [k, scene] of script.scenes.entries()) {
    if (k + 1 < script.choice.scene) continue;
    if (k + 1 > script.choice.scene) {
      play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
      await play.settled(world, storyId);
      for (const ask of play.changes(world, storyId).waiting) play.answerChange(world, storyId, ask.id, "let", "");
    }
    for (let t = 1; t <= scene.turns; t++) {
      if (k + 1 === script.choice.scene && t < script.choice.turn) continue;
      const say = await play.second.moveFor(world, storyId, who, setMove(script, k + 1, t, "other", opts.standIn));
      play.send(world, storyId, { text: say, note: "" });
      await play.settled(world, storyId);
      const reply = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
      out.push({ say, reply: reply?.variant?.status === "failed" ? "" : (reply?.text ?? "") });
      opts.onTurn?.();
    }
  }
  return out;
}

// ---- boiling a telling down -----------------------------------------------------------

export interface Digest {
  /** What happened that changed something for someone. */
  events: string[];
  /** Why someone other than the player's character did what they did. */
  motives: string[];
  ending: string;
  summary: string;
}

export const DIGEST_RULES = `You are making a short record of one telling of a story. You are given the whole of it: what the player wrote for their character and what the narrator wrote back.

Write down:
- "events": the things that happened which changed something for someone. At most 6, the ones that mattered most, one plain sentence each. Say what happened and to whom. Leave out weather, scenery and talk that changed nothing.
- "motives": for people other than the player's character, why they did what they did in this telling. At most 4, one plain sentence each, naming the person: "NAME did X because Y".
- "ending": how things stand when it stops, in one sentence.
- "summary": the telling in three sentences, for someone who has not read it.

Go only by what the telling shows. One JSON object and nothing else:
{"events": ["..."], "motives": ["..."], "ending": "...", "summary": "..."}`;

const transcript = (opening: string, turns: readonly { say: string; reply: string }[]): string =>
  [opening.trim(), ...turns.flatMap((t) => [`THE PLAYER: ${t.say.trim()}`, t.reply.trim()])].filter(Boolean).join("\n\n");

const lines = (value: unknown, max: number): string[] =>
  Array.isArray(value)
    ? value
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .slice(0, max)
    : [];

export function readDigest(answer: string): Digest | null {
  const o = readObject(answer);
  if (!o) return null;
  const digest = { events: lines(o.events, 6), motives: lines(o.motives, 4), ending: typeof o.ending === "string" ? o.ending.trim() : "", summary: typeof o.summary === "string" ? o.summary.trim() : "" };
  return digest.events.length > 0 ? digest : null;
}

/**
 * The digest a dry run uses, since the stand-in cannot read: every paragraph
 * the scripted narrator wrote that is not its own boilerplate is an event.
 */
export function digestByWords(told: Told): Digest {
  const paragraphs = [told.opening, ...told.turns.map((t) => t.reply)].flatMap((r) => r.split(/\n\s*\n/)).map((p) => p.trim());
  const events = [...new Set(paragraphs.filter((p) => p && !p.startsWith("(Stand-in") && !p.startsWith("[") && !p.startsWith("Nothing else happens")))];
  return { events: events.slice(0, 6), motives: [], ending: "", summary: `Telling ${told.run}: ${events.slice(0, 3).join(" ")}`.slice(0, 400) };
}

export async function digest(ask: (rules: string, text: string) => Promise<string>, told: Told): Promise<Digest | null> {
  try {
    return readDigest(await ask(DIGEST_RULES, transcript(told.opening, told.turns)));
  } catch {
    return null;
  }
}

// ---- counting what repeats -------------------------------------------------------------

export interface Item {
  version: Version;
  run: number;
  text: string;
}

const SAME_RULES = (what: "events" | "motives"): string =>
  what === "events"
    ? `You are sorting things that happened. Each numbered line below is one thing that happened in a telling of a story. The tellings all began the same way, in the same place with the same people, and were written separately. Many lines may be the same event in other words.

Put the lines into groups. Two lines belong in one group when a reader would call them the same event: the same kind of thing happens to the same person, from the same cause. Different wording and different small details do not make two lines different. Another cause, another person it happens to, or another thing happening does.

Every number goes into exactly one group. A line like no other is a group of one.

One JSON object and nothing else: {"groups":[[1,4],[2],[3,5,6]]}`
    : `You are sorting reasons. Each numbered line below says why one person in a story did something. The lines come from separate tellings of a story that began the same way with the same people. Many lines may be the same reason in other words.

Put the lines into groups. Two lines belong in one group when they give the same person the same reason for the same kind of act. Different wording does not make two lines different. Another person, another reason, or another kind of act does.

Every number goes into exactly one group. A line like no other is a group of one.

One JSON object and nothing else: {"groups":[[1,4],[2],[3,5,6]]}`;

/** Has the AI group every line from every version, in one shuffled list with nothing to say where a line came from. */
export async function groupItems(ask: (rules: string, text: string) => Promise<string>, items: readonly Item[], what: "events" | "motives", dice: Dice): Promise<number[][] | null> {
  if (items.length === 0) return [];
  const order = shuffled(items.length, dice);
  let answer = "";
  try {
    answer = await ask(SAME_RULES(what), order.map((at, i) => `[${i + 1}] ${items[at]!.text}`).join("\n"));
  } catch {
    return null;
  }
  return readGroups(answer, items.length)?.map((g) => g.map((i) => order[i]!)) ?? null;
}

/** The grouping a dry run uses: only lines that are word for word the same are one. */
export function groupByWords(items: readonly Item[]): number[][] {
  const groups = new Map<string, number[]>();
  items.forEach((item, i) => groups.set(item.text, [...(groups.get(item.text) ?? []), i]));
  return [...groups.values()];
}

/**
 * For each version: how many lines it has, and how many of them came again in
 * another of its own tellings. A line is counted once per telling, and a
 * group counts as a repeat for every telling of the version beyond its first.
 */
export function repeatsOf(groups: readonly number[][], items: readonly Item[]): Record<Version, { lines: number; repeats: number; rate: number }> {
  const out = {} as Record<Version, { lines: number; repeats: number; rate: number }>;
  for (const version of VERSIONS) {
    const mine = items.filter((x) => x.version === version).length;
    let repeats = 0;
    for (const g of groups) {
      const runs = new Set(g.filter((i) => items[i]?.version === version).map((i) => items[i]!.run));
      if (runs.size > 1) repeats += runs.size - 1;
    }
    out[version] = { lines: mine, repeats, rate: mine === 0 ? 0 : repeats / mine };
  }
  return out;
}

function middle(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/** The middle repeat rate of several sortings, by version. Null when no sorting could be read. */
export function middleRates(sortings: readonly (number[][] | null)[], items: readonly Item[]): Record<Version, { lines: number; rate: number }> | null {
  const read = sortings.filter((g): g is number[][] => g !== null).map((g) => repeatsOf(g, items));
  if (read.length === 0) return null;
  const out = {} as Record<Version, { lines: number; rate: number }>;
  for (const v of VERSIONS) out[v] = { lines: read[0]![v].lines, rate: middle(read.map((r) => r[v].rate)) };
  return out;
}

// ---- the choice ------------------------------------------------------------------------

export const CHOICE_RULES = `You are comparing two tellings of the same story. They are the same up to one moment. At that moment the player's character chose one thing in the first telling and the opposite in the second. You are given what followed in each.

Say whether the choice left a lasting mark: whether something is so at the end of one telling that is not so at the end of the other, because of what was chosen. What someone now knows, owes, has, has lost, or thinks of someone else counts. Different wording of the same outcome does not.

One JSON object and nothing else:
{"differs": true, "what": "one sentence on what is different at the end, or empty"}`;

export async function choiceLeftAMark(ask: (rules: string, text: string) => Promise<string>, script: PlayScript, one: readonly { say: string; reply: string }[], other: readonly { say: string; reply: string }[]): Promise<{ differs: boolean; what: string } | null> {
  try {
    const o = readObject(
      await ask(CHOICE_RULES, `In the first telling the player's character was told: ${script.choice.one.does}\n\nIn the second: ${script.choice.other.does}\n\nTHE FIRST TELLING, FROM THAT MOMENT\n\n${transcript("", one)}\n\nTHE SECOND TELLING, FROM THAT MOMENT\n\n${transcript("", other)}`),
    );
    return o ? { differs: o.differs === true, what: typeof o.what === "string" ? o.what.trim() : "" } : null;
  } catch {
    return null;
  }
}

// ---- the result ------------------------------------------------------------------------

export interface PlayScore {
  /** Tellings played and digested, by version. */
  told: Record<Version, number>;
  digested: Record<Version, number>;
  failed: number;
  events: Record<Version, { lines: number; rate: number }> | null;
  motives: Record<Version, { lines: number; rate: number }> | null;
  causes: Causes;
  /** Null when it was not played or could not be read. */
  choice: { differs: boolean; what: string } | null;
  /** Cerberus repeats at most half as often as the plain AI, in events and in motives. */
  halved: boolean;
  traced: boolean;
  passed: boolean;
}

/** How much of what was planned must have been played and read for the count to mean anything. */
export const MIN_SHARE = 0.8;

export function scorePlay(tellings: readonly Told[], digests: ReadonlyMap<Told, Digest>, events: PlayScore["events"], motives: PlayScore["motives"], choice: PlayScore["choice"], planned: number): PlayScore {
  const count = (pick: (t: Told) => boolean): Record<Version, number> => Object.fromEntries(VERSIONS.map((v) => [v, tellings.filter((t) => t.version === v && pick(t)).length])) as Record<Version, number>;
  const causes: Causes = { big: 0, bigTraced: 0, heads: 0, headsTraced: 0, plotSteps: 0 };
  for (const t of tellings) {
    if (!t.causes) continue;
    for (const key of Object.keys(causes) as (keyof Causes)[]) causes[key] += t.causes[key];
  }
  const digested = count((t) => digests.has(t));
  const enough = VERSIONS.every((v) => digested[v] >= Math.ceil(planned * MIN_SHARE));
  // Half as often, or less. A plain AI that never repeats itself leaves nothing to halve, and that is not a pass.
  const half = (r: PlayScore["events"]): boolean => r !== null && r.plain.rate > 0 && r.cerberus.rate <= r.plain.rate / 2;
  const halved = half(events) && half(motives);
  const traced = causes.big === causes.bigTraced && causes.heads === causes.headsTraced;
  return {
    told: count(() => true),
    digested,
    failed: tellings.reduce((n, t) => n + t.turns.filter((x) => x.failed).length, 0),
    events,
    motives,
    causes,
    choice,
    halved,
    traced,
    passed: enough && halved && traced && choice?.differs === true,
  };
}

// ---- the blind page --------------------------------------------------------------------

export interface Round {
  /** The summaries in the order shown: the first is A. */
  cards: { version: Version; summary: string }[];
}

/** One round for each telling number: that telling's summary from every version, in an order the dice choose. */
export function rounds(tellings: readonly Told[], digests: ReadonlyMap<Told, Digest>, dice: Dice): Round[] {
  const out: Round[] = [];
  const runs = [...new Set(tellings.map((t) => t.run))].sort((a, b) => a - b);
  for (const run of runs) {
    const cards = VERSIONS.map((version) => {
      const told = tellings.find((t) => t.version === version && t.run === run);
      const summary = told ? (digests.get(told)?.summary ?? "") : "";
      return { version, summary };
    });
    if (cards.some((c) => !c.summary)) continue;
    out.push({ cards: shuffled(cards.length, dice).map((i) => cards[i]!) });
  }
  return out;
}

/**
 * One page, with nothing fetched from anywhere, that shows each round's
 * summaries as A, B and C and asks which the reader would rather read on. It
 * says which version wrote which only when every round has an answer. Every
 * word of a summary is put on the page as text, never as markup.
 */
export function summariesPage(title: string, opening: string, all: readonly Round[]): string {
  const shown = all.map((r) => r.cards.map((c) => c.summary));
  const key = seal(all.map((r) => r.cards.map((c) => c.version)));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blind summaries</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0b0c; color: #d9d9d6; font: 17px/1.65 Georgia, "Times New Roman", serif; }
  main { max-width: 44rem; margin: 0 auto; padding: 2.5rem 1.25rem 6rem; }
  h1 { font-size: 1.35rem; font-weight: normal; margin: 0 0 .4rem; color: #fff; }
  h2 { font-size: 1.05rem; font-weight: normal; margin: 2rem 0 .5rem; color: #fff; }
  .lead, .dim { color: #8d8d89; font-size: .95rem; }
  .bar { display: flex; flex-wrap: wrap; gap: .4rem; padding: .75rem 0; border-bottom: 1px solid #262626; }
  button { font: inherit; font-size: .95rem; color: #d9d9d6; background: none; border: 1px solid #3a3a3a; padding: .4rem .85rem; cursor: pointer; }
  button:hover { border-color: #8d8d89; }
  button[aria-pressed="true"], button[aria-selected="true"] { background: #e9e9e6; color: #0b0b0c; border-color: #e9e9e6; }
  button.done { border-style: dashed; }
  button:disabled { opacity: .4; cursor: default; }
  .card { border-top: 1px solid #262626; padding: 1.25rem 0; }
  .card b { font-weight: normal; color: #8d8d89; letter-spacing: .06em; display: block; margin-bottom: .35rem; }
  .card p { margin: 0 0 .9rem; }
  .pick { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid #262626; }
  #answer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid #262626; }
</style>
</head>
<body>
<main>
  <h1 id="title"></h1>
  <p class="lead" id="opening"></p>
  <p class="lead">The same story was begun many times from that opening, by three different storytellers, with the same player. Each round below shows one telling from each of them, boiled down to three sentences, in a shuffled order. For each round, say which you would most want to read: the one that surprises you and that you still believe. The page says which storyteller wrote which once every round has an answer.</p>
  <div class="bar" id="rounds" role="tablist" aria-label="Rounds"></div>
  <h2 id="where"></h2>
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
  var names = ${embed(VERSION_LABEL)};
  var letters = ["A", "B", "C", "D"];
  var saved = "cerberus.summaries." + sealed.slice(0, 24);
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
  document.getElementById("opening").textContent = ${embed(opening)};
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
    var box = document.getElementById("cards");
    box.textContent = "";
    all[round].forEach(function (summary, i) {
      var card = el("div", "card");
      card.appendChild(el("b", "", "Telling " + letters[i]));
      card.appendChild(el("p", "", summary));
      box.appendChild(card);
    });
    var pick = document.getElementById("pick");
    pick.textContent = "";
    pick.appendChild(el("span", "dim", "Which would you most want to read?"));
    all[round].map(function (s, i) { return letters[i]; }).concat(["None stands out"]).forEach(function (label, i) {
      var value = i < all[round].length ? i : -1;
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
    key.forEach(function (versions, i) {
      var c = picks[i];
      if (c === -1) none++; else counts[versions[c]] = (counts[versions[c]] || 0) + 1;
      list.appendChild(el("li", "", versions.map(function (v, n) { return letters[n] + " was " + names[v]; }).join(". ") + ". You chose " + (c === -1 ? "none" : letters[c]) + "."));
    });
    var parts = Object.keys(names).map(function (v) { return names[v] + ": " + (counts[v] || 0); });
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
