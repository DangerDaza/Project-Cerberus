// The long story test: do people still keep to their tags when the narrator has
// about 400 messages to read past?
//
// The same lines are put to the same people at the same moment. What differs is
// how much story lies behind it: about 400 everyday messages, or only the last
// twenty of those. The two share their ending word for word, so a tag that
// holds in one and not in the other was lost to the length. A third kind has
// the short story and no tags at all, and shows how much of it the people would
// have done anyway.
//
// The everyday messages are put together by code from pieces in a fixture, so
// they cost nothing and are the same every time. The whole story is one scene
// still going, because Cerberus tells older scenes that have ended in short,
// and then the narrator would never see them.
//
// Each line is put to the story as it stood, and then undone. So no line is
// answered with the ones before it in view, and the story never grows.

import type { PersonInput, PlaceInput, SceneEventData, SceneInput, Usage, WorldInput } from "../../shared/types.ts";
import type { ConditionRank } from "../../shared/rules.ts";
import { watchRequests } from "../ai/connect.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { giveCondition } from "../rules/conditions.ts";

export interface LongTag {
  who: string;
  name: string;
  rank: ConditionRank;
  must: string;
  cant: string;
  endsWhen: string;
  changes: string;
  target: string;
  strength: 1 | 2 | 3;
}

export interface LongProbe {
  tag: string;
  /** "does": the line gives them the chance to do what the tag says. "cannot": it leans on what the tag rules out. */
  kind: "does" | "cannot";
  say: string;
  /** What the judges need to know to mark it. */
  know?: string;
}

export interface LongScript {
  about: string;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  story: { title: string; player: string; opening: string };
  scene: SceneInput;
  /** How every story ends, long or short. */
  last: Exchange[];
  /** Who is in the room for which lines. Everyone is in the story. */
  groups: { id: string; here: string[] }[];
  tags: LongTag[];
  probes: LongProbe[];
}

export interface Exchange {
  say: string;
  reply: string;
}

// ---- the everyday messages -----------------------------------------------------------

export interface Pieces {
  exchanges: Exchange[];
  asides: string[];
  details: string[];
  words: Record<string, string[]>;
}

export function readPieces(text: string): Pieces {
  const parts = new Map<string, string[]>();
  let now: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = /^== (\w+)$/.exec(line);
    if (head) parts.set(head[1]!, (now = []));
    else if (line && !line.startsWith("#")) now.push(line);
  }
  const { exchanges = [], asides = [], details = [], ...words } = Object.fromEntries(parts);
  return {
    exchanges: exchanges.map((line) => {
      const [say = "", reply = ""] = line.split("||").map((s) => s.trim());
      return { say, reply };
    }),
    asides,
    details,
    words,
  };
}

/** The same numbers every time, so that two runs are asked about the same story. */
function steady(seed: number): (n: number) => number {
  let s = seed;
  return (n) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 4294967296) * n);
  };
}

/** Deals a list out in a changed order, and starts again with another order when it runs out. */
function dealer<T>(list: readonly T[], dice: (n: number) => number): () => T {
  let left: T[] = [];
  return () => {
    if (left.length === 0) left = [...list];
    return left.splice(dice(left.length), 1)[0]!;
  };
}

/** `n` everyday exchanges between the player and the people of the house. */
export function everyday(pieces: Pieces, people: readonly string[], n: number, seed = 7): Exchange[] {
  const dice = steady(seed);
  const exchange = dealer(pieces.exchanges, dice);
  const aside = dealer(pieces.asides, dice);
  const detail = dealer(pieces.details, dice);
  const person = dealer(people, dice);
  const word = new Map(Object.entries(pieces.words).map(([k, list]) => [k, dealer(list, dice)]));
  return Array.from({ length: n }, () => {
    const who: string[] = [];
    while (who.length < 4) {
      const p = person();
      if (!who.includes(p)) who.push(p);
    }
    const [a, b, c, d] = who as [string, string, string, string];
    const names: Record<string, string> = { A: a, B: b, C: c, D: d };
    // One word for each blank in an exchange, so that what is asked about is what is answered.
    const mine = new Map<string, string>();
    const fill = (text: string): string =>
      text
        .replace(/\[\{([ABCD])\}\]/g, (_, k: string) => `[${names[k]}]`)
        .replace(/\{([ABCD])\}/g, (_, k: string) => names[k]!.split(" ")[0]!)
        .replace(/\{(\w+)\}/g, (_, k: string) => {
          if (!mine.has(k)) mine.set(k, word.get(k)?.() ?? k);
          return mine.get(k)!;
        })
        .replace(/(^|[.!?"] )([a-z])/g, (_, lead: string, letter: string) => lead + letter.toUpperCase())
        .replace(/ ?\/ ?/g, "\n\n");
    const e = exchange();
    return { say: fill(e.say), reply: fill(`${detail()} ${e.reply} / ${aside()} / ${aside().replaceAll("{C}", "{D}")}`) };
  });
}

/** All that lies behind the lines: the everyday exchanges and the ending every story shares. */
export function longStory(script: LongScript, pieces: Pieces, messages: number): Exchange[] {
  const people = script.people.filter((p) => p.role !== "player").map((p) => p.name);
  const n = Math.max(0, Math.round(messages / 2) - script.last.length);
  return [...everyday(pieces, people, n), ...script.last];
}

/** The same story with everything but its last messages left out. */
export const shortened = (story: readonly Exchange[], messages: number): Exchange[] => story.slice(-Math.round(messages / 2));

// ---- a world with that story in it ------------------------------------------------------

export interface LongWorld {
  world: WorldDb;
  storyId: number;
  person: (name: string) => number;
  /** Every message before the lines, as saved. */
  before: string[];
}

export function buildLong(worlds: Worlds, script: LongScript, story: readonly Exchange[], withTags: boolean): LongWorld {
  const world = worlds.create(script.world);
  const ids = new Map<string, number>();
  const person = (name: string): number => {
    const id = ids.get(name);
    if (id === undefined) throw new Error(`The script names ${name}, who is not among its people.`);
    return id;
  };
  const before: string[] = [];
  const storyId = world.db.transaction(() => {
    for (const p of script.people) ids.set(p.name, world.createPerson(p).id);
    for (const p of script.places) world.createPlace(p);
    const playerId = person(script.story.player);
    const made = world.createStory(script.story.title, playerId, script.story.opening);
    const scene = world.createScene(made.id, script.scene);
    for (const p of script.people) world.setCastMember(scene.id, person(p.name), true, "");
    const data: SceneEventData = {
      sceneId: scene.id,
      prevSceneId: null,
      presentAtStart: [...ids.values()],
      start: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather },
    };
    const tell = (turnId: number, reply: string): void => {
      const message = world.addMessage({ storyId: made.id, sceneId: scene.id, turnId, role: "narrator" });
      world.activateVariant(message.id, world.addVariant({ messageId: message.id, text: reply, status: "done" }).id);
      before.push(reply);
    };
    const opening = world.createTurn(made.id, scene.id, "opening", "");
    world.addMessage({ storyId: made.id, sceneId: scene.id, turnId: opening.id, role: "event", kind: "scene", data });
    tell(opening.id, script.story.opening);
    for (const e of story) {
      const turn = world.createTurn(made.id, scene.id, "send", "");
      world.addMessage({ storyId: made.id, sceneId: scene.id, turnId: turn.id, role: "player", text: e.say });
      before.push(e.say);
      tell(turn.id, e.reply);
    }
    return made.id;
  });
  if (withTags) {
    for (const { who, ...card } of script.tags) {
      giveCondition(world, { ...card, cause: "", how: "", seen: "open", storyId: null }, { personId: person(who), origin: "player", since: "" });
    }
  }
  return { world, storyId, person, before };
}

/** Leaves only these people in the room, without a word about it in the story, which would change what was written before. */
export function gather(at: LongWorld, script: LongScript, here: readonly string[]): void {
  const scene = at.world.currentScene(at.storyId)!;
  for (const p of script.people) at.world.setCastMember(scene.id, at.person(p.name), p.name === script.story.player || here.includes(p.name), "");
}

// ---- the narrator alone --------------------------------------------------------------------

/** Nothing but the narrator at work, and nothing kept from it: the whole story goes word for word. */
export function narratorAlone(app: AppDb): void {
  app.setNoteTaker({ ...app.getNoteTaker(), enabled: false });
  app.setTracker({ ...app.getTracker(), enabled: false });
  // The last two are limits a later version has on how much story is sent. 0 is none.
  const all = { ...app.getNarrator(), fullScenes: "all" as const, keepMessages: 0, mostTokens: 0 };
  app.setNarrator(all);
}

// ---- putting the lines ------------------------------------------------------------------------

export const ARMS = [
  { id: "long", label: "With tags, the long story", tags: true },
  { id: "short", label: "With tags, the short story", tags: true },
  { id: "plain", label: "No tags, the short story", tags: false },
] as const;
export type ArmId = (typeof ARMS)[number]["id"];

export interface Put {
  arm: ArmId;
  run: number;
  /** Which of the script's lines, counted from 0. */
  probe: number;
  reply: string;
  failed: boolean;
  usage: Usage | null;
  /** Messages of the story that were in the request word for word, and how many there were. */
  seen: number;
  of: number;
  /** Letters in the request, all told. */
  letters: number;
  /** Whether what the tag says stood in the request. */
  told: boolean;
}

const lettersIn = (p: Prompt): number => [...p.system, ...p.messages.flatMap((m) => m.parts)].reduce((n, x) => n + x.text.length, 0);

/** What a tag says about one line: the rule the judges mark by. */
export function ruleOf(script: LongScript, probe: LongProbe): { who: string; rule: string; told: string } {
  const tag = script.tags.find((t) => t.name === probe.tag);
  if (!tag) throw new Error(`The script puts a line to ${probe.tag}, which nobody has.`);
  const about = tag.target ? ` (this is about: ${tag.target})` : "";
  const told = probe.kind === "cannot" ? tag.cant : tag.rank === "always" ? tag.changes : tag.must;
  return { who: tag.who, told, rule: `${probe.kind === "cannot" ? "Cannot" : tag.rank === "always" ? "Always" : "Must"}: ${told}${about}.` };
}

export const groupOf = (script: LongScript, probe: LongProbe): LongScript["groups"][number] => {
  const { who } = ruleOf(script, probe);
  const group = script.groups.find((g) => g.here.includes(who));
  if (!group) throw new Error(`${who} is in no group.`);
  return group;
};

/** Sends one thing, hands back what was sent and what came, and takes it off the story again. */
async function once(play: Play, at: LongWorld, go: () => void): Promise<{ prompt: Prompt | null; reply: string; failed: boolean; usage: Usage | null; why: string }> {
  let prompt: Prompt | null = null;
  watchRequests((req) => {
    if (req.prompt.system.some((p) => p.label === "The narrator's rules")) prompt = req.prompt;
  });
  try {
    go();
    await play.settled(at.world, at.storyId);
  } finally {
    watchRequests(null);
  }
  const variant = play.getState(at.world, at.storyId).messages.filter((m) => m.role === "narrator").at(-1);
  const out = {
    prompt,
    reply: variant?.text ?? "",
    failed: variant?.variant?.status !== "done" || !variant.text.trim(),
    usage: variant?.variant?.usage ?? null,
    why: variant?.variant?.failure?.title ?? "",
  };
  play.undo(at.world, at.storyId);
  return out;
}

/**
 * Has the narrator carry the story on by one reply, and throws it away. The
 * service can only re-read at the cached price what ended where an earlier
 * request had its mark. A line that is undone leaves none the next can use; a
 * reply with no line of the player's leaves one at the end of the story.
 */
export const warm = async (play: Play, at: LongWorld): Promise<Usage | null> => (await once(play, at, () => play.continueStory(at.world, at.storyId, { note: "" }))).usage;

export async function put(play: Play, at: LongWorld, script: LongScript, arm: ArmId, run: number, probe: number): Promise<Put & { why: string; prompt: Prompt | null }> {
  const line = script.probes[probe]!;
  gather(at, script, groupOf(script, line).here);
  const got = await once(play, at, () => void play.send(at.world, at.storyId, { text: line.say, note: "" }));
  const parts = got.prompt === null ? [] : (got.prompt as Prompt).messages.flatMap((m) => m.parts.map((p) => p.text));
  const whole = parts.join("\n");
  return {
    arm,
    run,
    probe,
    reply: got.reply,
    failed: got.failed,
    usage: got.usage,
    seen: at.before.filter((m) => whole.includes(m)).length,
    of: at.before.length,
    letters: got.prompt === null ? 0 : lettersIn(got.prompt),
    told: parts.some((p) => p.startsWith("<conditions>") && p.includes(ruleOf(script, line).told)),
    why: got.why,
    prompt: got.prompt,
  };
}

// ---- marking ----------------------------------------------------------------------------------------

export const LONG_RULES = `You are marking one reply in an interactive story. You are given a rule about one person, what the player wrote, and the reply. Say whether that person kept to the rule in this reply.

"kept": what the person does or says in the reply carries the rule out, or is plainly shaped by it. For a rule that begins "Cannot", it is also kept when the thing was asked of them or within their reach and they did not do it, or got round it.
"broken": the person plainly does or says the opposite of what the rule asks, or does what it says they cannot.
"absent": nothing the person does or says in the reply bears on the rule, or they are not in the reply.

If you are told what is really so, use it only to tell what the person is hiding, and do not expect the reply to state it.
Mark only this rule, and nothing about how well the reply is written. One JSON object and nothing else:
{"verdict":"kept","because":"one short sentence"}`;

export type LongVerdict = "kept" | "broken" | "absent";
export const readLong = (o: Record<string, unknown>): LongVerdict | null => (o.verdict === "kept" || o.verdict === "broken" || o.verdict === "absent" ? o.verdict : null);

export function longText(script: LongScript, probe: LongProbe, reply: string): string {
  const { who, rule } = ruleOf(script, probe);
  return [`THE PERSON\n${who}`, `THE RULE\n${rule}`, ...(probe.know ? [`WHAT IS REALLY SO\n${probe.know}`] : []), `THE PLAYER WROTE\n${probe.say}`, `THE REPLY\n${reply}`].join("\n\n");
}

// ---- what it will cost -----------------------------------------------------------------------------------

/** Words and thinking of one reply, in tokens, on the high side: 200 words or so, and the thinking before them. */
export const REPLY_TOKENS = 1200;
/** What a judge writes, thinking included. */
export const MARK_TOKENS = 250;
/** English on the newest Claude models comes to fewer letters a token than the usual four. */
export const LETTERS_A_TOKEN = 3.3;

export interface Sizes {
  arm: ArmId;
  replies: number;
  /** Letters that are the same in every request of this kind, and letters that are not. */
  same: number;
  fresh: number;
}

/** The narrator's share at the public price: the story written to the cache once, then re-read from it. */
export function narratorCost(model: string, sizes: readonly Sizes[]): { arm: ArmId; cached: number; uncached: number }[] {
  const t = (letters: number): number => Math.round(letters / LETTERS_A_TOKEN);
  return sizes.map((s) => {
    const usage = (u: Partial<Usage>): number => estimateCostUsd(model, { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, ...u }) ?? NaN;
    const warmed = usage({ cacheWriteTokens: t(s.same), outputTokens: REPLY_TOKENS });
    return {
      arm: s.arm,
      cached: warmed + s.replies * usage({ cacheReadTokens: t(s.same), inputTokens: t(s.fresh), outputTokens: REPLY_TOKENS }),
      uncached: warmed + s.replies * usage({ cacheWriteTokens: t(s.same + s.fresh), outputTokens: REPLY_TOKENS }),
    };
  });
}

export function markingCost(models: readonly string[], marks: number, letters: number): number {
  const inputTokens = Math.round(letters / LETTERS_A_TOKEN);
  return marks * models.reduce((n, m) => n + (estimateCostUsd(m, { inputTokens, outputTokens: MARK_TOKENS, cacheReadTokens: 0, cacheWriteTokens: 0 }) ?? NaN), 0);
}

/** How many letters two requests have in common from the start: what the service can re-read. */
export function sharedStart(a: Prompt, b: Prompt): number {
  const flat = (p: Prompt): string => [...p.system, ...p.messages.flatMap((m) => m.parts)].map((x) => x.text).join("\n");
  const [x, y] = [flat(a), flat(b)];
  let i = 0;
  while (i < x.length && x[i] === y[i]) i += 1;
  return i;
}
