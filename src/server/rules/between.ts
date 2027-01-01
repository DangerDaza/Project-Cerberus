// How people get on, kept by the code.
//
// Each side of a pair has three numbers of its own. They begin from what ties
// the two (a sister is no stranger), and move once for each scene they were in
// together:
//
//   familiarity   one step for having been there.
//   trust, liking by how the scene went for them. An AI reads the scene and
//                 gives each side a score from 1 to 10. It is not told what
//                 the score is for, or what the numbers are.
//
// The code turns a score into a step, at most one point, and a tag can make it
// faster or slower. A score of 1 is a betrayal: three points at once, and what
// was done is kept as a grudge, which does not fade. How its holder takes it
// when the two meet again after a long time is settled then (returns.ts).
//
// Nothing here is saved as a number that stands. Only the steps are kept, each
// with the reading it came from, so a scene that is opened again takes its
// steps back with it, and the line over time can be drawn.
//
// How the player's own character feels about anyone is the player's, so there
// are no numbers for that side.

import { BETWEEN_START, LEVELS, levelOf, MAX_MANNER, MEASURES, speedOf, STEP_LIMITS, within, type BetweenTuning, type BetweenView, type Grudge, type Level, type Numbers, type Side, type Speed, type Step, type Manners } from "../../shared/between.ts";
import { hoursBetween, isLater, isStoryDate } from "../../shared/time.ts";
import { makeConnector } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { Entry } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { allBonds, type Held } from "../links/bonds.ts";
import { listConditions } from "./conditions.ts";
import { linksJob } from "../links/web.ts";
import { logAs } from "../promptlog.ts";
import { COVER_OUT } from "./covers.ts";
import { APART, returnedOf, stands, wayLine } from "./returns.ts";
import { tiedByCard } from "./wordof.ts";

export const STEP = "between_step";
const GRUDGE = "between_grudge";
const LAST = "between_last";
const MANNERS = "between_manners";

interface StepBody {
  by: Partial<Numbers>;
  when: string;
  scene: number | null;
  score: number | null;
  byHand?: boolean;
  why?: string;
}
interface GrudgeBody {
  text: string;
  when: string;
  over?: boolean;
}
interface LastBody {
  text: string;
  when: string;
}

// ---- settings -------------------------------------------------------------------------

export function getBetween(app: AppDb): BetweenTuning {
  const kept = app.getSetting<Partial<BetweenTuning>>("between", {});
  const step = typeof kept.step === "number" && Number.isFinite(kept.step) ? Math.min(STEP_LIMITS.most, Math.max(STEP_LIMITS.least, kept.step)) : BETWEEN_START.step;
  return { on: kept.on !== false, step };
}

export function setBetween(app: AppDb, change: Partial<BetweenTuning>): void {
  const next = { ...getBetween(app) };
  if (typeof change.on === "boolean") next.on = change.on;
  if (typeof change.step === "number" && Number.isFinite(change.step)) next.step = change.step;
  app.setSetting("between", next);
}

// ---- where a pair begins ----------------------------------------------------------------

/** Where someone begins whose card speaks of the other without saying what they are to each other. */
const KNOWN_BY_CARD = 5;
/** As far as scenes from before any of this was kept can bring two people. */
const MOST_FROM_BEFORE = 7;

const NEW: Numbers = { knows: 1, trust: 5, liking: 5 };

/** Ties that are a feeling. One that grew in the first scene that was scored is in that score already. */
const FEELINGS = new Set(["distrusts", "trusts", "loves", "fears", "enemy"]);

/** What a tie says of how someone begins with the other. The first number found for each measure counts, closest tie first. */
const FROM_TIE: [kind: string, way: "both" | "out" | "in", numbers: Partial<Numbers>][] = [
  ["partner", "both", { knows: 9, trust: 8, liking: 8 }],
  ["distrusts", "out", { knows: 4, trust: 2 }],
  ["enemy", "both", { knows: 5, trust: 2, liking: 2 }],
  ["fears", "out", { knows: 4, trust: 3, liking: 3 }],
  ["rival", "both", { knows: 5, trust: 4, liking: 3 }],
  ["trusts", "out", { knows: 5, trust: 8 }],
  ["loves", "out", { knows: 7, liking: 9 }],
  ["family", "both", { knows: 9, trust: 7, liking: 7 }],
  ["friend", "both", { knows: 7, trust: 7, liking: 7 }],
  ["protects", "both", { knows: 7, trust: 6, liking: 7 }],
  ["loves", "in", { knows: 7 }],
  ["serves", "both", { knows: 5 }],
  ["owes", "both", { knows: 4 }],
  ["distrusts", "in", { knows: 4 }],
  ["fears", "in", { knows: 4 }],
  ["trusts", "in", { knows: 5 }],
  ["knows", "both", { knows: 4 }],
];

export function startFrom(ties: readonly { kind: string; out: boolean }[]): Numbers {
  const found: Partial<Numbers> = {};
  for (const [kind, way, numbers] of FROM_TIE) {
    if (!ties.some((t) => t.kind === kind && (way === "both" || (way === "out") === t.out))) continue;
    for (const m of MEASURES) {
      const n = numbers[m];
      // How well they know each other is the most any tie says. The other two are the first that says anything.
      if (n !== undefined && (m === "knows" ? n > (found.knows ?? 0) : found[m] === undefined)) found[m] = n;
    }
  }
  return { ...NEW, ...found };
}

// ---- from a score to a step --------------------------------------------------------------

/** The score of a betrayal, and how far trust and liking fall for it. */
export const WORST = 1;
const BETRAYED = -3;
/** How far trust in a liar falls for those who were there when something they hid came out. */
const CAUGHT = -2;

/** What a score moves trust and liking by, before a tag and the slider. Gains are never more than one. */
export function turnOf(score: number): number {
  if (score <= WORST) return BETRAYED;
  if (score <= 3) return -1;
  if (score === 4) return -0.5;
  if (score <= 6) return 0;
  return score === 7 ? 0.5 : 1;
}

const product = (speeds: readonly Speed[], key: "knowsUp" | "knownUp" | "trustUp" | "trustDown" | "likingUp" | "likingDown"): number => speeds.reduce((n, s) => n * (s[key] ?? 1), 1);

/** One scene, for one side. `mine` are the tags of whose numbers these are, `theirs` those of the other. */
export function stepFor(score: number | null, step: number, mine: readonly Speed[], theirs: readonly Speed[], caught: boolean): Numbers {
  const turn = score === null ? 0 : turnOf(score) * (score === WORST ? 1 : step);
  const of = (m: "trust" | "liking"): number => turn * product(mine, turn > 0 ? `${m}Up` : `${m}Down`);
  const found = caught && theirs.some((s) => s.caught) ? CAUGHT * product(mine, "trustDown") : 0;
  return { knows: step * product(mine, "knowsUp") * product(theirs, "knownUp"), trust: of("trust") + found, liking: of("liking") };
}

/** How the tags someone has now change their speed. Only what a screen may show: a sealed one would be a hint. */
export const speedsOf = (world: WorldDb, personId: number): Speed[] =>
  listConditions(world.rules.open, { personId }).flatMap((c) => speedOf(c.name) ?? []);

// ---- reading ------------------------------------------------------------------------------

interface Read {
  starts: (from: number, to: number) => Numbers;
  /** Whether they were in a scene together before any of this was kept. */
  metBefore: (from: number, to: number) => boolean;
  steps: Map<string, Entry<StepBody>[]>;
  grudges: Map<string, Entry<GrudgeBody>[]>;
  lasts: Map<string, Entry<LastBody>>;
}

const keyOf = (from: number, to: number): string => `${from} ${to}`;

/**
 * Everything kept about how people get on, as it counts for one story at its
 * own hour: what another story did later than that has not happened here yet.
 * With no story, all of it.
 */
function read(world: WorldDb, at: { storyId: number; clock: string } | null): Read {
  const waits = (e: { storyId: number | null; body: { when: string } }): boolean =>
    at !== null && e.storyId !== null && e.storyId !== at.storyId && isLater(e.body.when, at.clock);
  const gather = <T extends { when: string }>(kind: string): Map<string, Entry<T>[]> => {
    const map = new Map<string, Entry<T>[]>();
    for (const e of world.rules.open.list<T>(kind)) {
      if (e.personId === null || e.refId === null || waits(e)) continue;
      const key = keyOf(e.personId, e.refId);
      (map.get(key) ?? map.set(key, []).get(key)!).push(e);
    }
    return map;
  };
  const steps = gather<StepBody>(STEP);
  const bonds = allBonds(world).filter((b) => b.type === "TIE" && !b.ended);
  const ties = new Map<string, { b: Held; out: boolean }[]>();
  for (const b of bonds) {
    for (const [key, out] of [[keyOf(b.from.id, b.to.id), true], [keyOf(b.to.id, b.from.id), false]] as const) (ties.get(key) ?? ties.set(key, []).get(key)!).push({ b, out });
  }
  // Scenes from before any of this was kept: having been in one together counts as a step of familiarity.
  const read = new Set([...steps.values()].flat().map((e) => `${e.storyId} ${e.body.scene}`));
  const shared = new Map<string, number>();
  for (const story of world.listStories()) {
    if (world.getStory(story.id)?.sealed !== 0) continue;
    for (const scene of world.listScenes(story.id)) {
      if (scene.status !== "ended" || read.has(`${story.id} ${scene.seq}`)) continue;
      if (at !== null && story.id !== at.storyId && isLater(scene.storyTime, at.clock)) continue;
      const ids = world.listCast(scene.id).map((c) => c.personId);
      for (const a of ids) for (const b of ids) if (a !== b) shared.set(keyOf(a, b), (shared.get(keyOf(a, b)) ?? 0) + 1);
    }
  }
  const people = new Map(world.listPeople().map((p) => [p.id, p]));
  /** The first reading of any reply in a story's scene. */
  const began = new Map<string, number>();
  const firstRunOf = (storyId: number, seq: number): number => {
    const key = `${storyId} ${seq}`;
    const scene = began.has(key) ? undefined : world.listScenes(storyId).find((x) => x.seq === seq);
    if (!began.has(key)) began.set(key, Math.min(...world.listTurns(storyId).filter((x) => x.scene_id === scene?.id).flatMap((x) => world.memory.runsOfTurn(x.id))));
    return began.get(key)!;
  };
  return {
    metBefore: (from, to) => shared.has(keyOf(from, to)),
    starts: (from, to) => {
      const key = keyOf(from, to);
      // A tie that a story showed once steps were being kept is in those steps. One from before that is how they began.
      const step = steps.get(key)?.find((e) => e.runId !== null);
      const first = step?.runId ?? Infinity;
      const scored = step && step.storyId !== null && step.body.scene !== null ? firstRunOf(step.storyId, step.body.scene) : Infinity;
      const mine = (ties.get(key) ?? []).filter((t) => t.b.runId === null || t.b.runId < (FEELINGS.has(t.b.kind) ? Math.min(first, scored) : first));
      const start = startFrom(mine.map((t) => ({ kind: t.b.kind, out: t.out })));
      const [a, b] = [people.get(from), people.get(to)];
      if (mine.length === 0 && a && b && tiedByCard(a, b)) start.knows = Math.max(start.knows, KNOWN_BY_CARD);
      const before = shared.get(key) ?? 0;
      return before === 0 ? start : { ...start, knows: Math.max(start.knows, Math.min(MOST_FROM_BEFORE, start.knows + before)) };
    },
    steps,
    grudges: gather<GrudgeBody>(GRUDGE),
    lasts: new Map([...gather<LastBody>(LAST)].map(([key, list]) => [key, list.at(-1)!])),
  };
}

const add = (n: Numbers, by: Partial<Numbers>): Numbers => ({ knows: within(n.knows + (by.knows ?? 0)), trust: within(n.trust + (by.trust ?? 0)), liking: within(n.liking + (by.liking ?? 0)) });

const numbersIn = (kept: Read, from: number, to: number): Numbers => (kept.steps.get(keyOf(from, to)) ?? []).reduce((n, e) => add(n, e.body.by), kept.starts(from, to));

/** Where one side stands now, in every story together. */
export const numbersOf = (world: WorldDb, from: number, to: number): Numbers => numbersIn(read(world, null), from, to);

export function mannersOf(world: WorldDb, personId: number): Manners {
  const kept = world.rules.open.list<Partial<Manners>>(MANNERS, { personId }).at(-1)?.body ?? {};
  return { stranger: kept.stranger ?? "", familiar: kept.familiar ?? "", close: kept.close ?? "" };
}

export function betweenView(app: AppDb, world: WorldDb, personId: number): BetweenView {
  const person = world.getPerson(personId);
  if (!person) throw new UserError("That person is not in this world any more.", 404);
  const kept = read(world, null);
  const titles = new Map(world.listStories().map((s) => [s.id, s.title]));
  const people = world.listPeople().filter((p) => p.id !== personId);
  const sides: Side[] = [];
  for (const other of people) {
    const key = keyOf(personId, other.id);
    const entries = kept.steps.get(key) ?? [];
    const start = kept.starts(personId, other.id);
    const last = kept.lasts.get(key);
    if (entries.length === 0 && start.knows <= NEW.knows && !last) continue;
    let now = start;
    const steps = entries.map((e): Step => {
      now = add(now, e.body.by);
      return {
        id: e.id,
        when: e.body.when,
        storyTitle: e.storyId === null ? "" : (titles.get(e.storyId) ?? ""),
        scene: e.body.scene,
        score: e.body.score,
        byHand: e.body.byHand === true,
        why: e.body.why ?? "",
        after: now,
      };
    });
    sides.push({
      personId,
      toId: other.id,
      toName: other.name,
      now,
      level: levelOf(now.knows),
      start,
      steps,
      grudges: (kept.grudges.get(key) ?? []).map((g): Grudge => ({ id: g.id, text: g.body.text, when: g.body.when, over: g.body.over === true })),
      last: last ? { text: last.body.text, when: last.body.when } : null,
    });
  }
  sides.sort((a, b) => b.now.knows - a.now.knows || a.toName.localeCompare(b.toName));
  return {
    on: getBetween(app).on,
    manners: mannersOf(world, personId),
    sides,
    speeds: listConditions(world.rules.open, { personId }).flatMap((c) => {
      const s = speedOf(c.name);
      return s ? [`${c.name}: ${s.words}`] : [];
    }),
    others: people.filter((p) => !sides.some((s) => s.toId === p.id)).map((p) => ({ id: p.id, name: p.name })),
  };
}

// ---- by hand --------------------------------------------------------------------------------

const must = (world: WorldDb, personId: number, toId: number): void => {
  if (personId === toId || !world.getPerson(personId) || !world.getPerson(toId)) throw new UserError("Choose two people of this world.");
};

/** Sets where one side stands. It is a step like any other, so what came before it stays on the line. */
export function setNumbers(world: WorldDb, personId: number, toId: number, to: Partial<Numbers>, story: { id: number; when: string } | null = null): void {
  must(world, personId, toId);
  const now = numbersOf(world, personId, toId);
  const by: Partial<Numbers> = {};
  for (const m of MEASURES) {
    const n = to[m];
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isFinite(n) || n < 1 || n > 10) throw new UserError("Each number goes from 1 to 10.");
    if (n !== now[m]) by[m] = n - now[m];
  }
  if (Object.keys(by).length === 0) return;
  const body: StepBody = { by, when: story?.when ?? "", scene: null, score: null, byHand: true };
  world.rules.open.add({ kind: STEP, personId, refId: toId, storyId: story?.id ?? null, body });
}

export function setManners(world: WorldDb, personId: number, raw: Partial<Record<Level, unknown>>): void {
  if (!world.getPerson(personId)) throw new UserError("That person is not in this world any more.", 404);
  const body = { ...mannersOf(world, personId) };
  for (const level of LEVELS) {
    const v = raw[level];
    if (typeof v === "string") body[level] = v.replace(/\s+/g, " ").trim().slice(0, MAX_MANNER);
  }
  const kept = world.rules.open.list<Manners>(MANNERS, { personId }).at(-1);
  if (kept) world.rules.open.setBody(kept.id, body);
  else world.rules.open.add({ kind: MANNERS, personId, body });
}

/** Lets a grudge go, or takes it up again. */
export function setGrudge(world: WorldDb, grudgeId: number, over: boolean): number {
  const g = world.rules.open.get<GrudgeBody>(grudgeId, GRUDGE);
  if (!g || g.personId === null) throw new UserError("That is not kept any more.", 404);
  world.rules.open.setBody(g.id, { ...g.body, over });
  return g.personId;
}

// ---- after a scene -----------------------------------------------------------------------------

/** How many sides one scene is read for. Past this, those who had least to do with each other are left at familiarity. */
export const MOST_SIDES = 20;

export interface Pair {
  from: { id: number; name: string };
  to: { id: number; name: string };
}

/**
 * The sides a scene is read for: everyone who was in it, toward everyone else
 * in it, but never the player's own character's. Those toward the player come
 * first, then the ones the scene names most.
 */
export function pairsOf(people: readonly { id: number; name: string }[], playerId: number, text: string): Pair[] {
  const said = (name: string): number => text.split(name.split(" ")[0]!).length - 1;
  const named = new Map(people.map((p) => [p.id, said(p.name)]));
  const pairs: Pair[] = [];
  for (const from of people) if (from.id !== playerId) for (const to of people) if (to.id !== from.id) pairs.push({ from, to });
  const weight = (p: Pair): number => (p.to.id === playerId ? 1e6 : 0) + Math.min(named.get(p.from.id) ?? 0, p.to.id === playerId ? 1e5 : (named.get(p.to.id) ?? 0));
  return pairs.sort((a, b) => weight(b) - weight(a));
}

export const BETWEEN_RULES_LABEL = "How a scene went";

const BETWEEN_RULES = `You read one finished scene of a story and answer about it. You do not write any of it.

For each numbered line, say how the scene went for the first person with the second, from 1 to 10. Go by what was done and said between them in this scene, as the first person would see it.

1    the second did the first a great wrong: betrayed them, sold them out, harmed someone they love
2-3  it went badly: a real quarrel, a threat, a lie found out
4    some friction
5    nothing much passed between them
6    civil, as strangers in a shop are
7    it went well: help, a laugh, a fair deal
8-9  the second did something that counted for them
10   the second risked or gave up something great for them

Most lines are 5 or 6. Two people who were only in the same room are a 5. Do not use 1 unless a great wrong was done in this scene and the first person knows of it.

"wrongs": for each line you gave a 1, one sentence on what was done. Only what happened, never what anyone feels.
"last": for each person listed under "For the last time they met", one or two short sentences on what passed between them and the other one in this scene. Events only: "He paid for the room and lied about the money", not "she is furious". Write names, not "the player".

One JSON object and nothing else:
{"scores":{"1":5},"wrongs":{"1":"..."},"last":{"1":"..."}}`;

export interface SceneRead {
  pairs: readonly Pair[];
  player: { id: number; name: string };
  passage: string;
}

export function buildBetweenPrompt(i: SceneRead): Prompt {
  const met = i.pairs.flatMap((p, n) => (p.to.id === i.player.id ? [`${n + 1}. ${p.from.name}, with ${i.player.name}`] : []));
  return {
    system: [{ label: BETWEEN_RULES_LABEL, text: BETWEEN_RULES, cache: true }],
    messages: [
      {
        role: "user",
        parts: [
          { label: "The scene", text: `# The scene\n${i.passage}` },
          { label: "The lines", text: `# The lines\n${i.pairs.map((p, n) => `${n + 1}. ${p.from.name}, with ${p.to.name}`).join("\n")}${met.length > 0 ? `\n\n# For the last time they met\n${met.join("\n")}` : ""}` },
        ],
      },
    ],
  };
}

export interface SceneFound {
  scores: Map<number, number>;
  wrongs: Map<number, string>;
  last: Map<number, string>;
}

/** What came back, by the place of each line. What cannot be read is not there. */
export function readBetween(answer: string, count: number): SceneFound {
  const found: SceneFound = { scores: new Map(), wrongs: new Map(), last: new Map() };
  const from = answer.indexOf("{");
  const to = answer.lastIndexOf("}");
  if (from < 0 || to < from) return found;
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(from, to + 1));
  } catch {
    return found;
  }
  const part = (key: string): [number, unknown][] => {
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>)[key] : null;
    return o && typeof o === "object" ? Object.entries(o).map(([k, v]): [number, unknown] => [Number(k) - 1, v]).filter(([n]) => Number.isInteger(n) && n >= 0 && n < count) : [];
  };
  for (const [n, v] of part("scores")) {
    const score = typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : v;
    if (typeof score === "number" && Number.isInteger(score) && score >= 1 && score <= 10) found.scores.set(n, score);
  }
  const words = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
  for (const [n, v] of part("wrongs")) if (words(v, 300)) found.wrongs.set(n, words(v, 300));
  for (const [n, v] of part("last")) if (words(v, 400)) found.last.set(n, words(v, 400));
  return found;
}

/**
 * Writes down what a scene did. `found` is null when nobody could be asked:
 * they still know each other a little better for having been there.
 */
export function recordScene(
  world: WorldDb,
  by: { storyId: number; runId: number; scene: number; when: string; playerId: number; /** Ids of those something they hid came out of in this scene. */ caught: ReadonlySet<number> },
  pairs: readonly Pair[],
  found: SceneFound | null,
  step: number,
): void {
  const speeds = new Map<number, Speed[]>();
  const of = (id: number): Speed[] => speeds.get(id) ?? speeds.set(id, speedsOf(world, id)).get(id)!;
  const from = { storyId: by.storyId, runId: by.runId };
  world.db.transaction(() => {
    pairs.forEach((p, n) => {
      const score = found?.scores.get(n) ?? null;
      const caught = by.caught.has(p.to.id);
      const moved = stepFor(score, step, of(p.from.id), of(p.to.id), caught);
      const why = [caught && of(p.to.id).some((s) => s.caught) ? "Something they hid came out." : "", score === WORST ? (found?.wrongs.get(n) ?? "") : ""].filter(Boolean).join(" ");
      const body: StepBody = { by: moved, when: by.when, scene: by.scene, score, ...(why ? { why } : {}) };
      world.rules.open.add({ kind: STEP, personId: p.from.id, refId: p.to.id, ...from, body });
      if (score === WORST && found?.wrongs.has(n)) {
        const grudge: GrudgeBody = { text: found.wrongs.get(n)!, when: by.when };
        world.rules.open.add({ kind: GRUDGE, personId: p.from.id, refId: p.to.id, ...from, body: grudge });
      }
      const last = p.to.id === by.playerId ? found?.last.get(n) : undefined;
      if (last) world.rules.open.add({ kind: LAST, personId: p.from.id, refId: p.to.id, ...from, body: { text: last, when: by.when } satisfies LastBody });
    });
  });
}

/** Whose secrets these readings brought out. */
export const caughtIn = (world: WorldDb, runIds: ReadonlySet<number>): ReadonlySet<number> =>
  new Set(world.rules.open.list<object>(COVER_OUT).flatMap((e) => (e.runId !== null && runIds.has(e.runId) && e.personId !== null ? [e.personId] : [])));

/** Writes the three short versions of someone from their page. They are shown to be changed, and nothing is saved. */
export async function draftManners(app: AppDb, world: WorldDb, personId: number): Promise<Manners> {
  const p = world.getPerson(personId);
  if (!p) throw new UserError("That person is not in this world any more.", 404);
  const job = linksJob(app);
  if (!job) throw new UserError("No AI is set up to write this. Add a connection in Settings.", 409);
  const card = ([["Name", p.name], ["Who", p.summary], ["Voice", p.voice], ["Lines of theirs", p.sampleLines], ["Wants", p.want], ["Will not", p.refuses], ["Notes", p.notes]] as const)
    .filter(([, v]) => v.trim())
    .map(([k, v]) => `${k}: ${v.trim()}`)
    .join("\n");
  const result = await makeConnector(job.row).stream({ prompt: buildMannersPrompt(card), model: job.model, effort: job.effort, maxTokens: 2000, signal: new AbortController().signal, options: aiOptions(job.kind), ...logAs(world, null, "manners") }, () => {});
  const cost = estimateCostUsd(result.model || job.model, result.usage);
  if (cost) app.addCost(cost);
  const manners = result.problem ? null : readManners(result.text);
  if (!manners) throw new UserError("The AI wrote nothing that could be used. Nothing was changed. Try again.", 502);
  return manners;
}

// ---- what the narrator is told -------------------------------------------------------------------

const TRUST_LOW = 3;
const TRUST_HIGH = 8;

/** A length of story time, to the nearest word a person would use. */
export function agoWords(hours: number): string {
  const days = Math.round(hours / 24);
  if (hours < 1) return "a moment ago";
  if (hours < 20) return "earlier the same day";
  if (days <= 1) return "a day ago";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `about ${Math.round(days / 7)} weeks ago`;
  if (days < 700) return `about ${Math.round(days / 30)} months ago`;
  return `about ${Math.round(days / 365)} years ago`;
}

/** What time has done to it, or nothing to say when no time can be counted. */
function faded(hours: number | null): string {
  if (hours === null || hours < 72) return "It is still fresh.";
  if (hours < 24 * 60) return "It is not forgotten, and the edge is off it.";
  if (hours < 24 * 300) return "It has mostly passed.";
  return "It is long ago, and a sore spot or a fond one at most.";
}

const stop = (s: string): string => (/[.!?…"”]$/.test(s) ? s : `${s}.`);

/**
 * How the people here get on, as instructions for how they act. Only for those
 * the reply is about: each of them toward the player's character, and toward
 * each other where there is something to say. Never a number.
 */
export function betweenLines(world: WorldDb, at: { storyId: number; clock: string; playerId: number; focus: readonly number[] }): string {
  const people = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const kept = read(world, at);
  const lines: string[] = [];
  const say = (from: number, to: number): void => {
    const [name, other] = [people.get(from), people.get(to)];
    if (!name || !other) return;
    const key = keyOf(from, to);
    const toPlayer = to === at.playerId;
    const now = numbersIn(kept, from, to);
    const level = levelOf(now.knows);
    const bits: string[] = [];
    const way = toPlayer ? mannersOf(world, from)[level] : "";
    if ((kept.steps.get(key)?.length ?? 0) > 0 || kept.metBefore(from, to)) {
      bits.push(level === "stranger" ? `${name} still barely knows ${other}, and keeps what is private to themselves.` : level === "familiar" ? `${name} knows ${other} by now.` : `${name} is close to ${other}.`);
    }
    if (way) bits.push(stop(way));
    const since = (when: string): number | null => (isStoryDate(when) && isStoryDate(at.clock) ? hoursBetween(when, at.clock) : null);
    const last = kept.lasts.get(key);
    const held = (kept.grudges.get(key) ?? []).filter((g) => !g.body.over);
    // Met again after a long time: how they take it was settled then, and says more than the numbers do.
    const again = held.length > 0 && toPlayer ? returnedOf(world, from, to, at) : null;
    const met = again && stands(world, again, held.map((g) => g.id)) ? again.way : null;
    if (met === null) {
      if (now.trust <= TRUST_LOW) bits.push(`${name} is guarded with ${other} and double-checks what they say.`);
      else if (now.trust >= TRUST_HIGH) bits.push(`${name} takes ${other} at their word.`);
      if (now.liking <= TRUST_LOW) bits.push(`${name} is short with ${other}.`);
      else if (now.liking >= TRUST_HIGH) bits.push(`${name} goes out of their way for ${other}.`);
    }
    if (last) {
      const hours = since(last.body.when);
      bits.push(`The last time they met${hours === null || hours < 0 ? "" : `, ${agoWords(hours)}`}: ${stop(last.body.text)}${met === null ? ` ${faded(hours)}` : ""}`);
    }
    if (met !== null) bits.push(wayLine(met, name, other, held.map((g) => stop(g.body.text)).join(" ")));
    else for (const g of held) bits.push(`${name} has not forgiven ${other}, and time does not change it: ${stop(g.body.text)}`);
    if (bits.length > 0) lines.push(`- ${name} with ${other}: ${bits.join(" ")}`);
  };
  for (const id of at.focus) if (id !== at.playerId) say(id, at.playerId);
  for (const from of at.focus) for (const to of at.focus) if (from !== to && from !== at.playerId && to !== at.playerId) say(from, to);
  return lines.length === 0
    ? ""
    : `<between>\nHow the people here are with each other now, kept by the app. Show it in what they do, offer and hold back. Nobody says it aloud, and nobody lists it. What the story shows in this moment may go further than this, in either direction.\n${lines.join("\n")}\n</between>`;
}

export interface MetAgain {
  personId: number;
  toId: number;
  /** What was done to them, in words. */
  wrong: string;
  ago: string;
  level: Level;
  grudges: number[];
  after: number;
}

/** Those among `ids` who hold something against the player's character and now meet them again after a long time, with how they take it not settled yet. */
export function meetingAgain(world: WorldDb, at: { storyId: number; clock: string; playerId: number; ids: readonly number[] }): MetAgain[] {
  const kept = read(world, at);
  return at.ids.flatMap((id): MetAgain[] => {
    const key = keyOf(id, at.playerId);
    const held = (kept.grudges.get(key) ?? []).filter((g) => !g.body.over);
    const last = kept.lasts.get(key);
    const when = last?.body.when ?? held.at(-1)?.body.when ?? "";
    if (held.length === 0 || !isStoryDate(when) || !isStoryDate(at.clock)) return [];
    const hours = hoursBetween(when, at.clock);
    if (hours === null || hours < APART) return [];
    const grudges = held.map((g) => g.id);
    const after = last?.id ?? 0;
    const before = returnedOf(world, id, at.playerId, at);
    // Settled for this meeting already, or settled for good.
    if (before && (before.after === after || ((before.way === "forgiven" || before.way === "plots") && stands(world, before, grudges)))) return [];
    return [{ personId: id, toId: at.playerId, wrong: held.map((g) => stop(g.body.text)).join(" "), ago: agoWords(hours), level: levelOf(numbersIn(kept, id, at.playerId).knows), grudges, after }];
  });
}

// ---- the three short versions, written for someone -----------------------------------------------

export const MANNERS_RULES_LABEL = "With strangers, and with those they know";

const MANNERS_RULES = `You are given one character of a story. Write how this character is with three sorts of people: one they barely know, one they know, and one they are close to.

- One or two short sentences each, at most 35 words. Say what they do and say, what they call the other, what they let out and what they keep back. Never what they feel.
- Stay with what is on their page. Add no new facts about their life.
- The three must differ in ways anyone in the room would notice.
- Write "the other" for the person they are with.

One JSON object and nothing else:
{"stranger":"...","familiar":"...","close":"..."}`;

export function buildMannersPrompt(card: string): Prompt {
  return {
    system: [{ label: MANNERS_RULES_LABEL, text: MANNERS_RULES, cache: false }],
    messages: [{ role: "user", parts: [{ label: "The character", text: card }] }],
  };
}

export function readManners(answer: string): Manners | null {
  const from = answer.indexOf("{");
  const to = answer.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try {
    const raw = JSON.parse(answer.slice(from, to + 1)) as Record<string, unknown>;
    const manners = Object.fromEntries(LEVELS.map((l) => [l, typeof raw[l] === "string" ? raw[l].replace(/\s+/g, " ").trim().slice(0, MAX_MANNER) : ""])) as Manners;
    return LEVELS.every((l) => manners[l]) ? manners : null;
  } catch {
    return null;
  }
}
