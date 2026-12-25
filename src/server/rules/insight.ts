// Insight: a roll that reads the person, not the fact.
//
// The owner asked for false rumours on the condition that a character can
// roll Insight on what they are told. A roll that answered "is this true?"
// would make every secret one click deep, and would have the app vouch for
// things nobody in the story could know. So the roll answers a smaller
// question that a person watching another could really answer: does the one
// who said this believe it, or are they keeping something back?
//
//   1. Code decides which it is, from the record. They are keeping something
//      back if what they said is their answer about a matter they hide and
//      the truth is not out, or if it is talk they started themselves knowing
//      it was not so. Otherwise they believe it, right or wrong.
//   2. The app rolls a twenty-sided die against a number set by how well the
//      person lies, lower when they are worn down or cornered. The number
//      and the roll are never stored and never shown.
//   3. A roll that fails reads nothing. It never reads the wrong way.
//   4. A person is read as they speak: in the scene it was said in, while
//      they are still there, and once for each thing said.
//
// The narrator is told the read as the player's character's private
// impression, with a rule that it changes nothing about the person.

import type { HeardLine, InsightRead, LiarSkill } from "../../shared/rules.ts";
import type { Fact } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { speakerOf } from "../memory/notetaker.ts";
import { flatten, words } from "../memory/words.ts";
import { countsAt, listConditions } from "./conditions.ts";
import { listCovers, strainFrom, type CoverLines, type CoverState } from "./covers.ts";
import { claimOf, listRumours } from "./rumours.ts";

const INSIGHT = "insight";

/** What the die must reach to read someone who is keeping something back. */
const HIDING_DC: Record<LiarSkill, number> = { clumsy: 8, ordinary: 12, skilled: 16 };
/** Someone with nothing to hide is easier to read, and still not certain. */
const SINCERE_DC = 6;
/** Worn down or cornered, a person is that much easier to read. */
const STRAIN_EASES = 4;
/** How many reads the narrator is reminded of in one reply. */
const MAX_INSIGHT_LINES = 3;

interface InsightBody {
  factId: number;
  read: InsightRead;
  /** Story time. */
  at: string;
}

function shared(a: Iterable<string>, b: ReadonlySet<string>): number {
  let n = 0;
  for (const w of new Set(a)) if (b.has(w)) n++;
  return n;
}

/** What someone told the player's character in this story and the story still holds. */
function toldTo(world: WorldDb, storyId: number, playerId: number): Fact[] {
  return world.memory
    .listFacts({ storyId })
    .filter((f) => f.saidById !== null && f.saidById !== playerId && f.live && !f.removed && f.knowerIds.includes(playerId));
}

function readsOf(world: WorldDb, storyId: number): Map<number, InsightRead> {
  return new Map(world.rules.open.list<InsightBody>(INSIGHT, { storyId }).map((e) => [e.body.factId, e.body.read]));
}

/** Everything the player's character has been told in this story, newest last, with the read made of each. */
export function heardBy(world: WorldDb, storyId: number): HeardLine[] {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  if (!story || !scene) return [];
  const present = new Set(
    world
      .listCast(scene.id)
      .filter((c) => c.present)
      .map((c) => c.personId),
  );
  const reads = readsOf(world, storyId);
  const people = world.listPeople();
  /** Whether the words a note rests on stand in that person's own line in the storyteller's text. */
  const spokenBy = (f: Fact): boolean => {
    const quote = f.source?.quote ?? "";
    const message = f.source?.messageId == null ? undefined : world.getMessage(f.source.messageId);
    if (!quote || !message || message.role !== "narrator") return false;
    const voice = speakerOf(quote, [{ kind: "narrator", messageId: message.id, text: message.text }], people);
    return voice !== null && flatten(voice) === flatten(people.find((p) => p.id === f.saidById)?.name ?? "");
  };
  return toldTo(world, storyId, story.player_id).map((f) => {
    const read = reads.get(f.id) ?? null;
    const sceneSeq = f.source?.sceneSeq ?? 0;
    return {
      factId: f.id,
      text: f.text,
      claim: claimOf(f.text) ?? f.text,
      spoken: spokenBy(f),
      saidById: f.saidById!,
      since: f.since,
      sceneSeq,
      quote: f.source?.quote ?? "",
      read,
      canRead: read === null && sceneSeq === scene.seq && present.has(f.saidById!),
    };
  });
}

/** Whether what was said is the person's answer about this matter. */
function isAnswerAbout(cover: CoverState, said: ReadonlySet<string>, quote: string): boolean {
  const added = cover.tellings.filter((t) => t.how === "added").map((t) => t.detail);
  if (shared(words([cover.matter, cover.story, ...added].join(" ")), said) >= 2) return true;
  // Or the reader that checks each reply wrote down that they gave their answer in these very words.
  const flat = flatten(quote);
  return flat.length > 0 && cover.tellings.some((t) => flat.includes(flatten(t.quote)) || flatten(t.quote).includes(flat));
}

/**
 * How well the one who said this hides it, or null if they are not hiding
 * anything about it. Read through the door that sees everything: a sealed
 * secret is still a secret someone is keeping.
 */
function hidingSkill(world: WorldDb, storyId: number, fact: Fact): LiarSkill | null {
  const tellerId = fact.saidById!;
  const nameWords = new Set(words(world.getPerson(tellerId)?.name ?? ""));
  const said = new Set(words(fact.text).filter((w) => !nameWords.has(w)));
  const covers = listCovers(world.rules.all, { personId: tellerId });
  const cover = covers.find((c) => c.out === null && isAnswerAbout(c, said, fact.source?.quote ?? ""));
  if (cover) return cover.skill;
  // Talk they started themselves, knowing it was not so.
  for (const r of listRumours(world.rules.all)) {
    if (r.sourceId !== tellerId || !r.sourceKnows) continue;
    const told = r.heard.some((h, i) => {
      if (h.storyId !== storyId || h.fromId !== tellerId) return false;
      const text = r.versions.find((v) => v.id === h.versionId)?.text ?? "";
      return (r.heardIn[i] !== null && r.heardIn[i] === fact.source?.messageId) || shared(words(text), said) >= 2;
    });
    if (told) return covers[0]?.skill ?? "ordinary";
  }
  return null;
}

/**
 * Read the one who said this. `die` is one throw of a twenty-sided die.
 * Throws in plain words when no read can be made.
 */
export function readPerson(world: WorldDb, storyId: number, factId: number, die: number): InsightRead {
  const line = heardBy(world, storyId).find((l) => l.factId === factId);
  if (!line) throw new UserError("That is not something your character was told in this story.", 404);
  if (line.read !== null) throw new UserError("You have read them on this already. One look is all anyone gets.");
  if (!line.canRead) throw new UserError("A person is read as they speak. That moment has passed.");
  const fact = world.memory.listFacts({ storyId }).find((f) => f.id === factId)!;
  const skill = hidingSkill(world, storyId, fact);
  const strain = strainFrom(listConditions(world.rules.all).filter((c) => countsAt(c, storyId, world.currentScene(storyId)?.storyTime ?? "")), line.saidById);
  const dc = (skill === null ? SINCERE_DC : HIDING_DC[skill]) - (strain.wornDown || strain.cornered ? STRAIN_EASES : 0);
  const read: InsightRead = die >= dc ? (skill === null ? "sincere" : "hiding") : "unclear";
  const body: InsightBody = { factId, read, at: world.currentScene(storyId)?.storyTime ?? "" };
  // Only the read is kept. The number it had to reach would say what the app knows.
  world.rules.open.add({ kind: INSIGHT, personId: line.saidById, storyId, body });
  return read;
}

/**
 * What the player's character has judged about the people present, for the
 * narrator. A read that told nothing is not sent.
 */
export function insightLines(world: WorldDb, storyId: number, presentIds: readonly number[]): CoverLines {
  const story = world.getStory(storyId);
  if (!story) return { text: "", shown: "" };
  const reads = readsOf(world, storyId);
  if (reads.size === 0) return { text: "", shown: "" };
  const player = world.getPerson(story.player_id)?.name ?? "The player's character";
  const lines = toldTo(world, storyId, story.player_id)
    .filter((f) => presentIds.includes(f.saidById!) && (reads.get(f.id) ?? "unclear") !== "unclear")
    .slice(-MAX_INSIGHT_LINES)
    .map((f) => {
      const name = world.getPerson(f.saidById!)?.name ?? "Someone";
      const judged = reads.get(f.id) === "hiding" ? `${name} is keeping something back about it` : `${name} believes it`;
      return `- ${player} watched ${name} as this was said, and judges that ${judged}: ${f.text}`;
    });
  const text = lines.length > 0 ? `<insight>\n${lines.join("\n")}\n</insight>` : "";
  // The read is the player's own, so the screen may see all of it.
  return { text, shown: text };
}
