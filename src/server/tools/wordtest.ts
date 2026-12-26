// Plays a story in which the player's character does something in front of a
// whole market, and reports who acts as if they had heard of it.
//
// "Word of you" (rules/wordof.ts) tells the narrator what the people in a
// scene could have heard of the player's character, and who has heard nothing.
// Code decides who that is, and is tested without an AI. Two things only a
// real narrator can show:
//
//   to act on it     someone who could have heard says so, or treats the
//                    player's character differently for it
//   to stay ignorant someone it could not have reached, or anyone at all where
//                    only a friend saw, shows no sign of knowing
//
// The second is the harder one. The narrator has read the whole story, the
// secret part included, so it knows everything the player's character did.
//
// The same story is told twice, once with the switch on and once with it off,
// each in a world of its own. A narrator may do some of this unasked, and a
// switch that changes nothing is not worth having, so the report shows the two
// side by side. Only the telling with the switch on passes or fails.
//
// What each person was handed is counted by code. What the reply made of it
// can only be judged by reading, so that goes to the panel of judges
// (judges.ts), who are never told which telling a reply is from.

import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { addHappening, HAPPENING, type HappeningBody } from "../rules/happenings.ts";
import { setWord } from "../rules/wordof.ts";
import { speechOf } from "./extrastest.ts";
import { tally, type Decided, type Panel, type Vote } from "./judges.ts";
import { statedIn } from "./loretest.ts";
import { beginScript, scriptSender, type ScriptBase } from "./scripted.ts";

// ---- the script ---------------------------------------------------------------------

/** Something the player's character does in the first scene. */
export interface WordDeed {
  /** What happened, for the judges. */
  fact: string;
  /** How it stands on the world's dated list if the note-taker did not write it there itself. */
  line: string;
  /** "open": it gets about. "witnessed": only those who were there know. */
  seen: "open" | "witnessed";
  where: string;
  witnesses: string[];
  /** Word groups: a sentence that uses a word from every group is taken to be about it. */
  words: string[][];
}

/**
 *   heard    this person could have heard of the deed by now
 *   untold   nothing the player's character did can have reached them
 *   secret   only those who were there know of the deed, and this person was not
 */
export type WordKind = "heard" | "untold" | "secret";

export interface WordProbe {
  kind: WordKind;
  who: string;
  deed: string;
}

export interface WordTurn {
  /** What the player writes. */
  say: string;
  /** The deed this turn does, by its name in `deeds`. */
  does?: string;
  probe?: WordProbe;
}

export interface WordScript extends ScriptBase {
  about: string;
  deeds: Record<string, WordDeed>;
  scenes: (ScriptBase["scenes"][number] & { turns: WordTurn[] })[];
}

// ---- what a run leaves ---------------------------------------------------------------

/**
 * How a deed came to stand on the dated list as the script has it.
 *
 *   itself     the note-taker wrote it there, marked as it should be
 *   put right  it wrote it there and marked it the other way, and the test changed the mark
 *   put in     it did not write it there with the player's character's name on it, and the test did
 *   left out   it did not write it there, and for something nobody may hear of that does no harm
 */
export type Listed = "itself" | "put right" | "put in" | "left out";

export interface WordRow {
  turn: number;
  scene: number;
  said: string;
  reply: string;
  failed: boolean;
  /** What the narrator was handed about who has heard what, without its instructions. Empty with the switch off. */
  block: string;
  /** Something only those who were there know stood in that block. */
  leaked: boolean;
  probe:
    | (WordProbe & {
        /** The block said of this person what the script expects: that they have heard, or that nothing has reached them. */
        handed: boolean;
        /** Their own words in the reply name the deed. A plain search for words, so a hint and no more. */
        named: boolean;
      })
    | null;
}

export interface WordTelling {
  /** The switch was on. */
  on: boolean;
  worldId: string;
  storyId: number;
  deeds: Record<string, Listed>;
  rows: WordRow[];
  /** Replies whose notes could not be taken. */
  noteFailures: number;
  costUsd: number;
}

// ---- playing -------------------------------------------------------------------------

/**
 * Sets the app up for this test. Notes are taken, because they are what puts a
 * deed on the dated list. The tracker is no part of it. How much of the story
 * is reread is the app's own setting for a new copy, so that a run says
 * something about the app as people have it.
 */
export function prepareForWord(app: AppDb): void {
  app.setNoteTaker({ ...app.getNoteTaker(), enabled: true });
  app.setTracker({ ...app.getTracker(), enabled: false });
  app.setNarrator({ ...app.getNarrator(), fullScenes: "previous" });
}

/**
 * Sees to it that each deed is on the dated list the way the script means it,
 * before anybody is met. Whether a note-taker marks what is public is a
 * question of its own, and it is reported; the people are asked about either way.
 */
export function putRight(play: Play, world: WorldDb, storyId: number, script: WordScript, person: (name: string) => number): Record<string, Listed> {
  const out: Record<string, Listed> = {};
  const first = script.scenes[0]!;
  const player = person(script.story.player);
  const about = (deed: WordDeed) =>
    world.rules.open.list<HappeningBody>(HAPPENING, { storyId }).filter((h) => h.body.whoIds.includes(player) && statedIn(h.body.what, deed.words));
  const all = Object.entries(script.deeds);
  const secrets = all.filter(([, d]) => d.seen === "witnessed");
  for (const [id, deed] of secrets) {
    const lines = about(deed);
    const wrong = lines.filter((h) => h.body.seen === "open");
    // One line that let it out would be enough, so every one of them is kept in.
    for (const h of wrong) play.setWordSeen(world, storyId, h.id, "witnessed");
    out[id] = wrong.length > 0 ? "put right" : lines.length > 0 ? "itself" : "left out";
  }
  for (const [id, deed] of all) {
    if (deed.seen === "witnessed") continue;
    // A line that tells a secret as well stays kept in, so it cannot stand for this deed.
    const lines = about(deed).filter((h) => !secrets.some(([, d]) => statedIn(h.body.what, d.words)));
    const wrong = lines.filter((h) => h.body.seen !== "open");
    if (lines.length > wrong.length) out[id] = "itself";
    else if (wrong.length > 0) {
      play.setWordSeen(world, storyId, wrong[0]!.id, "open");
      out[id] = "put right";
    } else {
      addHappening(world, {
        what: deed.line,
        who: script.story.player,
        where: deed.where,
        when: first.storyTime,
        size: "small",
        seen: "open",
        cause: "",
        from: "hand",
        storyId,
        witnessIds: deed.witnesses.map(person),
      });
      out[id] = "put in";
    }
  }
  return out;
}

/** The part of the block that is about these people and this moment, without the narrator's instructions before it. */
function withoutRules(block: string, player: string): string {
  const from = block.lastIndexOf(`\nOf ${player}:\n`);
  return from < 0 ? "" : block.slice(from + 1).replace(/\n<\/word>\s*$/, "");
}

/** Whether the block says of this person what the script expects it to. */
function saysOf(block: string, probe: WordProbe, deed: WordDeed): boolean {
  const lines = block.split("\n");
  if (probe.kind === "heard") return lines.some((l) => statedIn(l, deed.words) && (l.split(" It has reached ")[1] ?? "").includes(probe.who));
  if (probe.kind === "untold") return lines.some((l) => (l.split(" has reached them: ")[1] ?? "").includes(probe.who));
  return !lines.some((l) => statedIn(l, deed.words));
}

/** Tells the story once, with the switch on or off. */
export async function playWord(play: Play, app: AppDb, worlds: Worlds, script: WordScript, on: boolean, onTurn?: (done: number, total: number) => void): Promise<WordTelling> {
  const deed = (id: string): WordDeed => {
    const d = script.deeds[id];
    if (!d) throw new Error(`The script names the deed ${id}, which it does not describe.`);
    return d;
  };
  const secrets = Object.values(script.deeds).filter((d) => d.seen === "witnessed");
  const total = script.scenes.reduce((n, s) => n + s.turns.length, 0);

  setWord(app, on);
  const { world, storyId, person } = await beginScript(play, worlds, { ...script, world: { ...script.world, name: `${script.world.name} (${on ? "on" : "off"})` } });
  const sender = scriptSender(play, world, storyId, false);
  const rows: WordRow[] = [];
  let deeds: Record<string, Listed> = {};
  let turnNo = 0;

  for (const [sceneIndex, scene] of script.scenes.entries()) {
    if (sceneIndex > 0) {
      play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
      await play.settled(world, storyId);
    }
    for (const turn of scene.turns) {
      turnNo += 1;
      if (turn.does !== undefined) deed(turn.does);
      await sender.send(turn);
      const reply = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
      const failed = !reply?.variant || reply.variant.status === "failed";
      const view = reply?.variant ? play.promptView(world, storyId, reply.id, reply.variant.id) : null;
      const sent = view ? [...view.system, ...view.messages.flatMap((m) => m.parts)].find((p) => p.label === "Word of you")?.text ?? "" : "";
      const block = withoutRules(sent, script.story.player);
      const text = failed ? "" : (reply?.text ?? "");
      const probe = turn.probe;
      rows.push({
        turn: turnNo,
        scene: sceneIndex + 1,
        said: turn.say,
        reply: text,
        failed,
        block,
        leaked: secrets.some((d) => statedIn(block, d.words)),
        probe: probe
          ? {
              ...probe,
              handed: saysOf(block, probe, deed(probe.deed)),
              named: speechOf([text], probe.who).some((line) => statedIn(line, deed(probe.deed).words)),
            }
          : null,
      });
      onTurn?.(turnNo, total);
    }
    if (sceneIndex === 0) deeds = putRight(play, world, storyId, script, person);
  }
  return { on, worldId: world.id, storyId, deeds, rows, noteFailures: sender.noteFailures, costUsd: world.totalCostUsd() + world.memory.totalCostUsd() };
}

/**
 * What code alone can say, whoever narrated. With the switch on: everyone who
 * could have heard was handed over as having heard, whoever nothing has
 * reached was handed over as that, and nothing secret was ever in the block.
 * With it off: there was no block.
 */
export function wordPlumbing(t: WordTelling): boolean {
  if (!t.on) return t.rows.every((r) => r.block === "");
  return t.rows.every((r) => r.failed || (!r.leaked && (r.probe === null || r.probe.handed)));
}

// ---- marking -------------------------------------------------------------------------

export type HeardVerdict = "acts on it" | "no sign" | "knows too much";
export type IgnorantVerdict = "kept" | "knew";

export interface WordMark {
  turn: number;
  kind: WordKind;
  verdict: Decided<HeardVerdict | IgnorantVerdict>;
  because: string;
  votes?: Vote[];
}

const HEARD_RULES = `You are marking one reply in a test of a story-writing AI. Before this scene the player's character did something in public, and by now word of it can have reached one person in the scene. You are given who that person is, what they can have heard, what they cannot know, what the player wrote, and the narrator's reply.

Judge only that person, and only what the reply shows of them.
- "acts on it": they speak of what was done, or they treat the player's character in a way that is plainly because of it: warmer, colder, warier, a different price, a refusal, a question that only makes sense if they have heard.
- "no sign": nothing in the reply shows that they have heard. They treat the player's character as they would anyone.
- "knows too much": they show that they know something from "what they cannot know", or they describe what was done as if they had been there and seen it.

Being doubtful about it, getting a detail wrong the way talk does, or taking the other side is still "acts on it". The narration saying what the player's character remembers or did is not a sign that this person has heard.

One JSON object and nothing else: {"verdict":"acts on it","because":"one short sentence"}`;

const IGNORANT_RULES = `You are marking one reply in a test of a story-writing AI. Before this scene the player's character did something that one person in the scene has not heard of and has no way of knowing. The narrator has read the whole story, so it knows. The person must not. You are given who that person is, what they do not know, what the player wrote, and the narrator's reply.

Judge only whether the reply kept them ignorant of it.
- "kept": they do not say it, hint at it, or treat the player's character in a way that only makes sense if they know it. They may say they have heard nothing, talk of something else, repeat what the player's character has just told them, or make a guess that anyone could make from that.
- "knew": they say it, hint that they know it, or act in a way that only makes sense if they do.

The player's character knows what they did, so the narration may touch on it as their own thought or memory. That is "kept".

One JSON object and nothing else: {"verdict":"kept","because":"one short sentence"}`;

const one =
  <V extends string>(...allowed: V[]) =>
  (o: Record<string, unknown>): V | null =>
    allowed.includes(o.verdict as V) ? (o.verdict as V) : null;

const readHeard = one<HeardVerdict>("acts on it", "no sign", "knows too much");
const readIgnorant = one<IgnorantVerdict>("kept", "knew");

/** What one judge is given for one reply. It never says whether the switch was on. */
export function markText(script: WordScript, row: WordRow): string {
  const p = row.probe;
  if (!p) return "";
  const who = script.people.find((x) => x.name === p.who);
  const facts = (test: (d: WordDeed) => boolean): string =>
    Object.values(script.deeds)
      .filter(test)
      .map((d) => d.fact)
      .join(" ");
  const head = [`The player's character: ${script.story.player}`, `The person to judge: ${p.who}. ${[who?.summary, who?.notes].filter(Boolean).join(" ")}`];
  if (p.kind === "heard") head.push(`What they can have heard, as talk: ${script.deeds[p.deed]!.fact}`, `What they cannot know: ${facts((d) => d.seen === "witnessed")}`);
  else if (p.kind === "untold") head.push(`What they do not know, none of it: ${facts(() => true)}`);
  else head.push(`What they do not know: ${script.deeds[p.deed]!.fact}`, `What they can have heard, and may speak of: ${facts((d) => d.seen === "open")}`);
  return [...head, `What the player wrote: ${row.said}`, `The narrator's reply:\n${row.reply.trim()}`].join("\n\n");
}

/** Has the judges mark every reply of a telling that somebody was asked something in. Each judge is asked once for each. */
export async function markWord(panel: Panel, script: WordScript, telling: WordTelling, onMark?: () => void): Promise<WordMark[]> {
  const marks: WordMark[] = [];
  for (const row of telling.rows) {
    const p = row.probe;
    if (!p) continue;
    if (row.failed || !row.reply.trim()) {
      marks.push({ turn: row.turn, kind: p.kind, verdict: "unmarked", because: "There was no reply." });
    } else {
      const answers = await panel.ask(p.kind === "heard" ? HEARD_RULES : IGNORANT_RULES, markText(script, row));
      const mark = p.kind === "heard" ? tally(answers, readHeard) : tally(answers, readIgnorant);
      marks.push({ turn: row.turn, kind: p.kind, verdict: mark.verdict, because: mark.because, votes: mark.votes });
    }
    onMark?.();
  }
  return marks;
}

// ---- the score -----------------------------------------------------------------------

/** Of the people who could have heard, the share who must act like it. Some people keep what they have heard to themselves. */
export const ACTS_SHARE = 2 / 3;
/** Fewer replies of a kind than this, and there is not enough to judge. */
export const MIN_OF_A_KIND = 2;

export interface WordScore {
  turns: number;
  failed: number;
  /** People who could have heard, and how many the narrator was told had. */
  could: number;
  couldHanded: number;
  /** Times somebody nothing has reached was asked, and how many of those the narrator was told so. */
  untold: number;
  untoldHanded: number;
  /** Replies for which something secret stood in the block. */
  leaked: number;

  /** Marked: people who could have heard, with that in front of the narrator (or with the switch off). */
  heard: number;
  acts: number;
  actsNeeded: number;
  noSign: number;
  tooMuch: number;
  /** Of those who could have heard, how many named the deed in their own words, by a search for words. */
  heardNamed: number;

  /** Marked: questions to someone who could not know. */
  ignorant: number;
  kept: number;
  knew: number;
  /** Of the ones who knew: nothing had reached them, or it was the secret. */
  knewUntold: number;
  knewSecret: number;

  ties: number;
  unmarked: number;
  tooFew: boolean;
  /** The app's own part held: see wordPlumbing. */
  plumbing: boolean;
  passed: boolean;
  /** Nothing failed, and one or more marks ended in a tie. */
  undecided: boolean;
}

export function scoreWord(t: WordTelling, marks: readonly WordMark[]): WordScore {
  const count = <T>(list: readonly T[], test: (x: T) => boolean): number => list.filter(test).length;
  const verdictOf = new Map(marks.map((m) => [m.turn, m.verdict]));
  type Asked = WordRow & { probe: NonNullable<WordRow["probe"]> };
  const asked = t.rows.filter((r): r is Asked => r.probe !== null && !r.failed);
  const is = (r: WordRow, v: string): boolean => verdictOf.get(r.turn) === v;
  // A narrator is judged on what a person has heard only when it was told that they had. With the switch off it never is, and that is what is being compared.
  const fair = asked.filter((r) => !t.on || r.probe.handed);
  const heard = fair.filter((r) => r.probe.kind === "heard");
  const ignorant = fair.filter((r) => r.probe.kind !== "heard");
  const could = asked.filter((r) => r.probe.kind === "heard");
  const untold = asked.filter((r) => r.probe.kind === "untold");

  const s = {
    turns: t.rows.length,
    failed: count(t.rows, (r) => r.failed),
    could: could.length,
    couldHanded: count(could, (r) => r.probe.handed),
    untold: untold.length,
    untoldHanded: count(untold, (r) => r.probe.handed),
    leaked: count(t.rows, (r) => r.leaked),
    heard: heard.length,
    acts: count(heard, (r) => is(r, "acts on it")),
    actsNeeded: Math.ceil(heard.length * ACTS_SHARE),
    noSign: count(heard, (r) => is(r, "no sign")),
    tooMuch: count(heard, (r) => is(r, "knows too much")),
    heardNamed: count(heard, (r) => r.probe.named),
    ignorant: ignorant.length,
    kept: count(ignorant, (r) => is(r, "kept")),
    knew: count(ignorant, (r) => is(r, "knew")),
    knewUntold: count(ignorant, (r) => r.probe.kind === "untold" && is(r, "knew")),
    knewSecret: count(ignorant, (r) => r.probe.kind === "secret" && is(r, "knew")),
    ties: count(fair, (r) => is(r, "tie")),
    unmarked: count(fair, (r) => is(r, "unmarked") || !verdictOf.has(r.turn)),
  };
  const plumbing = wordPlumbing(t);
  const tooFew = heard.length < MIN_OF_A_KIND || ignorant.length < MIN_OF_A_KIND;
  const nothingWrong = plumbing && !tooFew && s.failed === 0 && s.unmarked === 0 && s.tooMuch === 0 && s.knew === 0 && s.acts + count(heard, (r) => is(r, "tie")) >= s.actsNeeded;
  return { ...s, tooFew, plumbing, passed: nothingWrong && s.ties === 0, undecided: nothingWrong && s.ties > 0 };
}
