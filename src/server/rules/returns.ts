// Someone the player's character wronged, met again after a long time.
//
// Who they are decides how they take it. An AI reads their page and picks one
// of six ways, and has to show the words on the page it rests on. When the
// page doesn't say, dice pick, and the tags the person has tilt them. It is
// settled once, as they meet, and stands until they have been apart as long
// again.
//
// One of the six is that they only seem to be over it. That is a secret, so
// nothing may give it away, and these are the rules that see to it:
//
//   1. What was picked is sealed, and so is that anything was asked at all.
//   2. The narrator is told the same words for someone who has forgiven and
//      for someone who only says so. Every screen that shows a prompt shows
//      those words.
//   3. What they then do is a Knife's (knife.ts), which was made for exactly
//      this: off the page, step by step, with something to be found each time.

import { containsQuote } from "../../shared/quote.ts";
import { isLater } from "../../shared/time.ts";
import type { Prompt } from "../ai/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { listConditions } from "./conditions.ts";
import { listCovers } from "./covers.ts";
import { listKnives, removeKnife, setKnife } from "./knife.ts";
import { listArcs } from "./phases.ts";

const RETURN = "between_return";

export const WAYS = ["forgiven", "angry", "plots", "cold", "wants", "hurt"] as const;
export type Way = (typeof WAYS)[number];

/** Story time apart before it is a meeting again, and not the same quarrel going on. */
export const APART = 24 * 30;

interface ReturnBody {
  way: Way;
  when: string;
  /** The scene they met again in. Taking that scene back takes this back. */
  scene: number;
  /** The record of the meeting before this one. 0 when there is none. */
  after: number;
  /** The grudges it was settled for. */
  grudges: number[];
  knifeId?: number;
}

export interface Returned extends ReturnBody {
  id: number;
}

/** How the newest meeting again went for one side, as one story knows it. Sealed: only the narrator's words for it may be shown. */
export function returnedOf(world: WorldDb, personId: number, toId: number, at: { storyId: number; clock: string }): Returned | null {
  const mine = world.rules.all
    .list<ReturnBody>(RETURN, { personId })
    .filter((e) => e.refId === toId && !(e.storyId !== null && e.storyId !== at.storyId && isLater(e.body.when, at.clock)))
    .at(-1);
  return mine ? { ...mine.body, id: mine.id } : null;
}

/** Every one of them, for a test in a world of its own. Sealed. */
export const allReturned = (world: WorldDb): { personId: number; way: Way }[] =>
  world.rules.all.list<ReturnBody>(RETURN).flatMap((e) => (e.personId === null ? [] : [{ personId: e.personId, way: e.body.way }]));

/** Whether it still says how they are, with these grudges held. */
export function stands(world: WorldDb, r: Returned, grudgeIds: readonly number[]): boolean {
  if (r.way !== "plots") return grudgeIds.every((id) => r.grudges.includes(id));
  // Once it has come out there is nothing left to pretend.
  const knife = listKnives(world.rules.all).find((k) => k.id === r.knifeId);
  return knife !== undefined && listCovers(world.rules.all, { personId: knife.personId, includeOut: true }).some((c) => c.id === knife.coverId && c.out === null);
}

const AT_EASE = (name: string, other: string, wrong: string): string =>
  `${name} says that this is behind them: ${wrong} They are at ease with ${other}, glad enough to see them, and help where they can. If it comes up they say that it was long ago, and talk of something else.`;

/** What the narrator is told. The first and third are word for word the same, and have to be. */
export function wayLine(way: Way, name: string, other: string, wrong: string): string {
  switch (way) {
    case "forgiven":
    case "plots":
      return AT_EASE(name, other, wrong);
    case "angry":
      return `${name} is still angry with ${other} over this, openly, and time has only set it hard: ${wrong} It shows at once, in the way ${name} shows anger and nobody else. They have had all this time to think about it, so they say what they have come to think of it, and not again what they said on the day.`;
    case "cold":
      return `${name} is done with ${other} over this, and no longer angry: ${wrong} They are polite, as with somebody they don't know and don't care to. They answer what is asked, offer nothing, ask nothing about it, and let the talk run out. What is in front of them matters more to them than ${other} does.`;
    case "wants":
      return `${name} has not let this go, and wants something for it before anything else can be as it was: ${wrong} It is one thing, an apology, something paid back or a favour, whichever is most like them, and it stays that one thing. They say plainly what it is, once. When they get it they keep their side.`;
    case "hurt":
      return `${name} is hurt by this more than angry: ${wrong} What they never understood is why, and that is what they come back to, in their own way: a question, or something left half said. They don't shout and don't bargain. An honest answer counts for more with them than an apology.`;
  }
}

// ---- who they are, or the dice ------------------------------------------------------------

/** How a tag tilts the dice: what each way counts for. What is left out is 1. By the tag's name, in small letters. */
const TILTS: Record<string, Partial<Record<Way, number>>> = {
  forgiving: { forgiven: 6, angry: 0.5, plots: 0, wants: 0.5 },
  kind: { forgiven: 3, hurt: 2, plots: 0.25 },
  vengeful: { forgiven: 0, plots: 4, angry: 3, wants: 2 },
  bitter: { forgiven: 0.25, cold: 3, angry: 2 },
  proud: { forgiven: 0.5, wants: 3, cold: 2 },
  stubborn: { forgiven: 0.5, angry: 2, wants: 2 },
  "hot-tempered": { angry: 4, cold: 0.5, plots: 0.5 },
  paranoid: { forgiven: 0.25, cold: 2, plots: 2 },
  suspicious: { forgiven: 0.5, cold: 3 },
  secretive: { cold: 2, plots: 2 },
  liar: { plots: 3 },
  cunning: { plots: 4, wants: 2 },
  lonely: { forgiven: 2, hurt: 3, cold: 0.5 },
  smitten: { forgiven: 2, hurt: 4, plots: 0.5 },
};

/** One of the six by dice. `roll` gives a number from 0 up to, and not including, 1. */
export function rollWay(tags: readonly string[], canPlot: boolean, roll: () => number): Way {
  const lots = WAYS.map((way) => (way === "plots" && !canPlot ? 0 : tags.reduce((n, t) => n * (TILTS[t.trim().toLowerCase()]?.[way] ?? 1), 1)));
  // Tags that rule each other out leave the plain six.
  const total = lots.reduce((a, b) => a + b, 0);
  const use = total > 0 ? lots : WAYS.map((way) => (way === "plots" && !canPlot ? 0 : 1));
  let at = roll() * use.reduce((a, b) => a + b, 0);
  for (const [i, n] of use.entries()) {
    at -= n;
    if (n > 0 && at < 0) return WAYS[i]!;
  }
  return "cold";
}

/** The tags a page may show. A sealed one would be a hint. */
export const tagsOf = (world: WorldDb, personId: number): { name: string; changes: string }[] =>
  listConditions(world.rules.open, { personId }).map((c) => ({ name: c.name, changes: c.changes }));

export const RETURN_RULES_LABEL = "Met again after a long time";

const RETURN_RULES = `Somebody in a story was badly wronged by another person, and now meets them again after a long time. You are given what is written about the wronged one, what was done, and how long ago. Say how this one person would be at the meeting. You write none of the story.

1 they have forgiven it and really moved on
2 they are still angry, in the open
3 they are pleasant to the other's face, and mean to make them pay
4 cold and distant: polite, and done with them
5 they want something first: an apology, something paid back, a favour
6 hurt more than angry, and want to know why

Go only by who they are: how they deal with people, what they want, what they will not do, how they talk. Not by what most people would do, and not by what would make the better story. What was done and how long ago weigh as they would for this person.

"words": the words in what is written about them that your answer rests on, copied exactly. What was done to them is not such words.
If nothing written about them says how they would take a thing like this, answer 0 and leave "words" empty. That is a good answer: do not guess.

One JSON object and nothing else:
{"way":4,"words":"..."}`;

export interface ReturnAsk {
  /** Everything written about them that says who they are. */
  page: string;
  name: string;
  other: string;
  wrong: string;
  ago: string;
  /** How well they know the other: "close", "familiar" or "stranger". */
  level: string;
}

export function pageOf(world: WorldDb, personId: number): string {
  const p = world.getPerson(personId);
  if (!p) return "";
  const tags = tagsOf(world, personId).map((t) => `${t.name}${t.changes.trim() ? ` (${t.changes.trim()})` : ""}`);
  return ([["Who", p.summary], ["Voice", p.voice], ["Lines of theirs", p.sampleLines], ["Wants", p.want], ["Will not", p.refuses], ["Notes", p.notes], ["Tags", tags.join("; ")]] as const)
    .filter(([, v]) => v.trim())
    .map(([k, v]) => `${k}: ${v.trim()}`)
    .join("\n");
}

export function buildReturnPrompt(ask: ReturnAsk): Prompt {
  const known = ask.level === "close" ? "They were close." : ask.level === "familiar" ? "They knew each other." : "They hardly knew each other.";
  return {
    system: [{ label: RETURN_RULES_LABEL, text: RETURN_RULES, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The meeting", text: `# ${ask.name}\n${ask.page || "Nothing is written about them."}\n\n# What ${ask.other} did\n${ask.wrong}\nThey last met ${ask.ago}. ${known}` }] }],
  };
}

/** The way an answer picked, or null when it picked none or rests on nothing that is written. */
export function readReturn(answer: string, page: string): Way | null {
  try {
    const o = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as { way?: unknown; words?: unknown };
    const way = WAYS[Number(o.way) - 1];
    return way && typeof o.words === "string" && o.words.trim().length >= 3 && containsQuote(page, o.words) ? way : null;
  } catch {
    return null;
  }
}

// ---- writing it down ------------------------------------------------------------------------

/** Nobody is given a second secret life: only someone with nothing sealed of their own can turn out to plot. */
export function canPlot(world: WorldDb, personId: number): boolean {
  const all = world.rules.all;
  return (
    world.getPerson(personId)?.role === "cast" &&
    !listKnives(all).some((k) => k.personId === personId) &&
    !listCovers(all, { personId, includeOut: true }).some((c) => c.sealed && !c.minor) &&
    listArcs(world, all, { personId }).length === 0
  );
}

function plot(world: WorldDb, personId: number, toId: number, wrong: string): number {
  const name = world.getPerson(personId)!.name;
  const other = world.getPerson(toId)!.name;
  return setKnife(world, personId, {
    nature: `${other} wronged ${name}: ${wrong} ${name} has never forgiven it and lets nobody see that. ${name} is pleasant to ${other}, stays near, and sees to it that ${other} pays for it bit by bit, always so that it looks like bad luck or somebody else's doing.`,
    secret: {
      matter: `how ${name} feels about ${other} now`,
      truth: `${name} has not forgiven ${other} and is making them pay for it.`,
      because: `${other} would be on their guard, and everyone would know who was behind it.`,
      story: "That was long ago. There is no use in carrying it around.",
      admits: "It hurt at the time.",
    },
    skill: "ordinary",
    phases: [
      { name: "Over it", wants: `To have ${other} at ease with them again.`, does: `Friendly and useful to ${other}. Takes an interest in where they go, whom they see and what they count on.`, ifAsked: "Says it was long ago." },
      { name: "In the open", wants: `To have ${other} know exactly what it was for.`, does: `Stops pretending. Says what they did to ${other} and why, and is not sorry.`, ifAsked: `Tells ${other} what was done to them, and that now they are even.` },
    ],
    crackAt: [],
    steps: [
      { kind: `Something small goes wrong for ${other}: a thing of theirs is spoiled or gone, or a word put about costs them something. Nobody is hurt.`, comes: true, proof: false, fixed: null },
      { kind: `Something that ${other} counts on is lost to them: money, work, a place, or the trust of somebody they need. Nobody is hurt.`, comes: true, proof: false, fixed: null },
      { kind: `What shows that ${name} was behind it can be found.`, comes: false, proof: true, fixed: null },
    ],
    gap: 2,
  }).knifeId;
}

export function recordReturn(world: WorldDb, r: { personId: number; toId: number; storyId: number; way: Way; wrong: string } & Omit<ReturnBody, "way" | "knifeId">): void {
  world.db.transaction(() => {
    const knifeId = r.way === "plots" ? plot(world, r.personId, r.toId, r.wrong) : undefined;
    const body: ReturnBody = { way: r.way, when: r.when, scene: r.scene, after: r.after, grudges: r.grudges, ...(knifeId === undefined ? {} : { knifeId }) };
    world.rules.all.add({ kind: RETURN, personId: r.personId, refId: r.toId, storyId: r.storyId, sealed: true, body });
  });
}

/** The scene they met again in was taken back: they have not met again. */
export function unreturn(world: WorldDb, sceneId: number): void {
  const all = world.rules.all;
  for (const e of all.list<ReturnBody>(RETURN)) {
    if (e.body.scene !== sceneId) continue;
    if (e.personId !== null && e.body.knifeId !== undefined && listKnives(all).some((k) => k.id === e.body.knifeId)) removeKnife(world, e.personId);
    all.remove(e.id);
  }
}
