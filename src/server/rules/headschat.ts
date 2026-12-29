// The heads' chat: Evil and Chaos talking about the story, beside it.
//
// Every few replies one request to an AI writes a few short lines for both of
// them. Six rules:
//
//   1. Whoever writes it is told only what the player has been shown: the
//      newest replies, the account of the last scene, who is here, the
//      character's own card, and what a head has done where the story showed
//      it. It cannot give away what it does not know.
//   2. A line belongs to the version of the reply it was said after. Undo the
//      reply or swap it, and the line goes; bring the reply back and so does
//      the line.
//   3. The narrator, the note-taker and memory never read the chat.
//   4. Now and then a line may be meant. Then the narrator is given a private
//      note beside it, a nudge: something small it may use or leave. It is no
//      order, unlike what a head does by its points or its dice. It has to
//      rest on words the story has shown, it lapses after a few replies, and
//      there is never one while a head's own doing is on its way.
//   5. When a head has chosen something to do, it may tease it with one line.
//      Code throws the line out if it shares a word with what is coming
//      (`safeHint` in heads.ts).
//   6. A story the app plays by itself has no chat, and nobody talks during a
//      fight.

import { CHAT_EVERY, DEFAULT_HEADS_CHAT, type HeadsChatJob, type HeadsChatLine } from "../../shared/headschat.ts";
import { flatten } from "../../shared/quote.ts";
import { BEATS, BEAT_LABEL, HEAD_LABEL, type Beat, type HeadName, type HeadsTuning } from "../../shared/rules.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { Entry } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { fightNow } from "../rulebook/fight.ts";
import { NUDGE, NUDGE_RESULT, headBusy, shownIn, steers, unquoted } from "./heads.ts";

const ROUND = "head_chat";
const NUDGE_GIVEN = "head_nudge_given";

/** Replies a nudge is offered for before it lapses. */
export const NUDGE_REPLIES = 3;
/** How many of the newest lines are read back to the writer, so that it does not say them again. */
const OWN_LINES = 12;
const MAX_LINES = 4;
const MAX_LINE = 280;
const MAX_NOTE = 320;
/** How many lines a screen is sent. */
const SHOWN_LINES = 80;

// ---- the choices -----------------------------------------------------------------

export function getHeadsChat(app: AppDb): HeadsChatJob {
  const kept = app.getSetting<Partial<HeadsChatJob>>("job.headsChat", {});
  // Like the heads themselves, a fresh install under test starts without it.
  const on = process.env.CERBERUS_HEADS === "off" ? false : DEFAULT_HEADS_CHAT.on;
  return cleanHeadsChat({ ...DEFAULT_HEADS_CHAT, on, ...kept });
}

export function setHeadsChat(app: AppDb, change: Partial<HeadsChatJob>): void {
  app.setSetting("job.headsChat", cleanHeadsChat({ ...getHeadsChat(app), ...change }));
}

function cleanHeadsChat(job: HeadsChatJob): HeadsChatJob {
  const every = Math.round(Number(job.every));
  return { ...job, on: job.on === true, influence: job.influence === true, every: Number.isFinite(every) ? Math.min(CHAT_EVERY.max, Math.max(CHAT_EVERY.min, every)) : DEFAULT_HEADS_CHAT.every };
}

// ---- what is kept ----------------------------------------------------------------

interface RoundBody {
  /** The version of the reply they were talking about. */
  variantId: number;
  /** "talk" is a round of the chat; "hint" is one line about what a head has chosen to do. */
  kind: "talk" | "hint";
  lines: { head: HeadName; text: string }[];
}

interface NudgeBody {
  variantId: number;
  head: HeadName;
  /** Which line of its round was meant. */
  line: number;
  note: string;
  /** The words of the story it rests on. */
  rests: string;
  beat: Beat;
}

export interface Meant {
  line: number;
  head: HeadName;
  note: string;
  rests: string;
  beat: Beat;
}

/** The narrator's reply of a turn, as the page has it now. */
function replyAt(world: WorldDb, turnId: number | null): { messageId: number; variantId: number } | null {
  const message = turnId === null ? undefined : world.turnMessages(turnId).find((m) => m.role === "narrator");
  return message && message.active_variant_id !== null ? { messageId: message.id, variantId: message.active_variant_id } : null;
}

function stands(world: WorldDb, e: Entry<{ variantId: number }>): boolean {
  return replyAt(world, e.turnId)?.variantId === e.body.variantId;
}

const roundsOf = (world: WorldDb, storyId: number): Entry<RoundBody>[] => world.rules.open.list<RoundBody>(ROUND, { storyId }).filter((e) => stands(world, e));
const nudgesOf = (world: WorldDb, storyId: number): Entry<NudgeBody>[] => world.rules.open.list<NudgeBody>(NUDGE, { storyId }).filter((e) => stands(world, e));

/** Write down what they said after a reply. */
export function recordRound(world: WorldDb, r: { storyId: number; turnId: number; variantId: number; kind: RoundBody["kind"]; lines: RoundBody["lines"]; meant?: Meant | null }): void {
  world.db.transaction(() => {
    const id = world.rules.open.add({ kind: ROUND, storyId: r.storyId, turnId: r.turnId, body: { variantId: r.variantId, kind: r.kind, lines: r.lines } satisfies RoundBody });
    if (r.meant) world.rules.open.add({ kind: NUDGE, storyId: r.storyId, turnId: r.turnId, refId: id, body: { variantId: r.variantId, ...r.meant } satisfies NudgeBody });
  });
}

/** The chat of a story as its screen shows it, oldest line first. */
export function chatLines(world: WorldDb, storyId: number): HeadsChatLine[] {
  const no = new Map(world.listTurns(storyId).map((t, i) => [t.id, i + 1]));
  const came = new Map<string, string>();
  const results = world.rules.open.list<{ shown: boolean; quote: string }>(NUDGE_RESULT, { storyId }).filter((r) => r.body.shown);
  for (const n of nudgesOf(world, storyId)) {
    const shown = results.find((r) => r.refId === n.id);
    if (shown) came.set(`${n.refId}.${n.body.line}`, shown.body.quote);
  }
  return roundsOf(world, storyId)
    .flatMap((e) =>
      e.body.lines.map((l, i) => ({
        id: `${e.id}.${i}`,
        head: l.head,
        text: l.text,
        messageId: replyAt(world, e.turnId)?.messageId ?? 0,
        replyNo: no.get(e.turnId ?? 0) ?? 0,
        came: came.get(`${e.id}.${i}`) ?? "",
      })),
    )
    .slice(-SHOWN_LINES);
}

// ---- when they speak -------------------------------------------------------------

/** Whether this reply is one they speak after. */
export function chatDue(world: WorldDb, storyId: number, turnId: number, every: number): boolean {
  if (world.getStory(storyId)?.sealed !== 0 || fightNow(world, storyId)) return false;
  const turns = world.listTurns(storyId);
  const at = turns.findIndex((t) => t.id === turnId);
  if (at < 0) return false;
  // The story has moved on, and a newer reply that is finished is the one to talk about.
  if (turns.slice(at + 1).some((t) => world.turnMessages(t.id).some((m) => m.role === "narrator" && m.text.trim()))) return false;
  const spoke = roundsOf(world, storyId).filter((e) => e.body.kind === "talk").at(-1);
  const last = spoke ? turns.findIndex((t) => t.id === spoke.turnId) : -1;
  return at - last >= every;
}

/** Whether one line of the next round may be meant. Never two rounds running, and never while a head's own doing is on its way. */
export function mayNudge(world: WorldDb, storyId: number, tuning: HeadsTuning): boolean {
  if (headBusy(world, storyId, tuning) || fightNow(world, storyId)) return false;
  const before = roundsOf(world, storyId).filter((e) => e.body.kind === "talk").at(-1);
  return !before || !nudgesOf(world, storyId).some((n) => n.refId === before.id);
}

// ---- what they are told, and asked --------------------------------------------------

export const HEADS_CHAT_RULES_LABEL = "The rules for the heads' chat";

export const HEADS_CHAT_RULES = `Someone is playing a long story, and two voices watch it with them. They are two of the three heads of the thing that tells it. The third writes the story and never speaks here. You write what the two say to each other beside the page. The player reads it. Nobody in the story can.

# The two

Evil is patient and precise. It notices weakness, debts, lies, and what somebody hoped would go unnoticed. It is courteous, dry and never in a hurry. It speaks in finished sentences and does not raise its voice. It is interested in people the way a locksmith is interested in doors.

Chaos is amused. It loves accidents, bad timing, odd objects, and plans that depend on everything going right. It takes nobody's side and holds no grudge. It speaks in quick, loose bits, changes the subject, and notices the thing in the corner that nobody else is looking at.

They have known each other for ever. They needle each other, disagree about what matters, and now and then agree, which annoys them both. A reader should know who is speaking with the names covered up.

# What they say

- Two to four lines in all, and at least one from each. One or two short sentences a line. Someone glances at them between two paragraphs of a story.
- Every line is about something particular that the story has shown: what someone did or said, an object, a choice the player's character made. Name it. A line that would fit any story is worthless.
- They answer each other. The second line picks up the first, or pointedly does not.
- They comment. They do not retell. The player has just read it.
- They have an opinion about what the player's character did, and may tease them for it. They are fond of whoever keeps things interesting. They are never cruel to the player and never tell them what to do next.
- They know only what you are given here. They do not claim to know what someone is hiding, how something will turn out, or what they themselves have planned. They may guess, and it has to sound like a guess.
- If you are told that one of them did something in the story, it may be pleased with itself, once.
- You are shown what they said lately. Say nothing of it again: no joke twice, no pet phrase, no object they have already been over unless it has changed.
- Plain talk, as said aloud. No stage directions, no names in front of the lines, no emoji, no hashtags, no talk of tokens, prompts, players or replies.

Example, from a story in which Hanne Lund has just told the harbour master that her boat was in all night, while her boots drip on his floor.
Evil: "She told him the boat was in all night. She told him with wet boots on."
Chaos: "I was looking at the kettle. Nobody has taken it off, and he is still pretending he can't hear it."
Evil: "He hears it. He is letting her talk."

# A line that is meant

You are told whether one line may be meant this time. If it may, and only if something in the story truly invites it, one of the lines may go with a private note to the storyteller, called a nudge. Most of the time the honest answer is that nothing invites it, and you leave it out. The storyteller may use a nudge or ignore it.

- It is one small thing the world could do soon: someone here notices, asks, comes back to something, turns up, puts something down in the wrong place. In Evil's hands a person does it for a reason of their own. In Chaos's hands nobody means it.
- It grows out of one thing the story has shown. Copy the words of the story that show it, letter for letter, into "rests".
- It says what happens, not how it ends. It never says what the player's character does, says, feels or decides.
- Nothing big: nobody dies, nothing is destroyed, no secret comes out, no new enemy and no new past.
- No dice, no rules, no wounds.
- The line itself must not give it away. The line is the look on their face. The note is what the storyteller gets.
- "kind" is the one word from this list that fits it best: ${BEATS.filter((b) => b !== "quiet").join(", ")}. Not a kind you are told the story has just had.

# Your answer

One JSON object and nothing else. Leave "nudge" out when there is none.
{"lines":[{"head":"evil","text":"..."},{"head":"chaos","text":"..."}],"nudge":{"line":2,"note":"The harbour master's boy comes back for the lantern he left on the bench.","rests":"the boy's lantern still stood on the bench","kind":"arrival"}}
"line" is the number of the line it goes with, counted from 1.`;

export interface ChatAsk {
  player: { name: string; who: string };
  scene: { place: string; storyTime: string };
  /** Who is here besides the player's character. */
  present: string[];
  /** The account of the last scene that ended. */
  before: string;
  /** The newest replies, as the reader of a reply is shown them. */
  passage: string;
  /** What the heads have done that the story has lately shown. */
  did: { head: HeadName; quote: string }[];
  /** Their own newest lines, oldest first. */
  said: { head: HeadName; text: string }[];
  /** The kinds of thing the story has had lately. */
  recent: Beat[];
  mayMean: boolean;
}

/** Everything the writer of the chat is told that the story itself does not hold already. The passage comes from whoever renders it. */
export function chatAsk(world: WorldDb, storyId: number, turnId: number, given: { passage: string; recent: Beat[]; mayMean: boolean; every: number }): ChatAsk {
  const story = world.getStory(storyId);
  const player = story ? world.getPerson(story.player_id) : undefined;
  const scenes = world.listScenes(storyId);
  const scene = scenes.at(-1);
  const ended = scenes.filter((s) => s.status === "ended").at(-1);
  const near = new Set(
    world
      .listTurns(storyId)
      .filter((t) => t.id <= turnId)
      .slice(-given.every)
      .map((t) => t.id),
  );
  return {
    player: { name: player?.name ?? "", who: player?.summary ?? "" },
    scene: { place: scene?.place ?? "", storyTime: scene?.storyTime ?? "" },
    present: scene
      ? world
          .listCast(scene.id)
          .filter((c) => c.present && c.personId !== story?.player_id)
          .flatMap((c) => world.getPerson(c.personId)?.name ?? [])
      : [],
    before: ended ? (world.memory.sceneNoteText(ended.id)?.text ?? "") : "",
    passage: given.passage,
    did: shownIn(world, storyId)
      .filter((s) => near.has(s.turnId))
      .map((s) => ({ head: s.head, quote: s.quote })),
    said: roundsOf(world, storyId)
      .flatMap((e) => e.body.lines)
      .slice(-OWN_LINES),
    recent: given.recent,
    mayMean: given.mayMean,
  };
}

export function buildHeadsChatPrompt(ask: ChatAsk): Prompt {
  const who = [`Name: ${ask.player.name}`, ask.player.who.trim() && `Who: ${ask.player.who.trim()}`].filter(Boolean).join("\n");
  const where = [
    `Place: ${ask.scene.place.trim() || "not given"}. Time: ${ask.scene.storyTime ? formatStoryTime(ask.scene.storyTime) : "not given"}.`,
    ask.present.length > 0 ? `Present: ${ask.present.join(", ")}.` : "Nobody else is present.",
  ].join("\n");
  const sections = [
    `# The player's character\n${who}`,
    `# Where the story stands\n${where}`,
    ask.before.trim() ? `# The scene before this one\n${ask.before.trim()}` : "",
    `# The newest passage\n${ask.passage}`,
    ask.did.length > 0 ? `# What the two have just done\n${ask.did.map((d) => `${HEAD_LABEL[d.head]} brought this about: "${d.quote}"`).join("\n")}` : "",
    ask.said.length > 0 ? `# What they said lately\n${ask.said.map((l) => `${HEAD_LABEL[l.head]}: ${l.text}`).join("\n")}` : "",
    ask.mayMean
      ? `# This time\nOne line may be meant, if something truly invites it. What the story has had lately: ${ask.recent.length > 0 ? ask.recent.map((b) => BEAT_LABEL[b]).join("; ") : "nothing of note"}.`
      : "# This time\nNo line may be meant. Give no nudge.",
  ];
  return {
    system: [{ label: HEADS_CHAT_RULES_LABEL, text: edited("headsChat", HEADS_CHAT_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The moment", text: sections.filter(Boolean).join("\n\n") }] }],
  };
}

// ---- what code makes of the answer --------------------------------------------------

const line = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Kinds of thing too big for a nudge: those are for the heads' own doing, or for the player to say yes to. */
const TOO_BIG: ReadonlySet<Beat> = new Set(["violence", "secret", "betrayal"]);
const DEADLY = /\b(?:dies|died|dead|dying|death|kill(?:s|ed|ing)?|murder\w*|corpse|hit points?|saving throw|roll(?:s|ed)? (?:a|the) d\d+)\b/i;

/** The lines of an answer and the one that is meant, if it holds. Null when there is nothing to show. */
export function readChat(answer: string, ask: ChatAsk): { lines: { head: HeadName; text: string }[]; meant: Meant | null } | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: { lines?: unknown; nudge?: unknown };
  try {
    raw = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as typeof raw;
  } catch {
    return null;
  }
  if (!Array.isArray(raw.lines)) return null;
  const before = new Set(ask.said.map((l) => flatten(l.text)));
  const out: { head: HeadName; text: string; was: number }[] = [];
  (raw.lines as unknown[]).forEach((item, i) => {
    if (typeof item !== "object" || item === null || out.length >= MAX_LINES) return;
    const o = item as Record<string, unknown>;
    const head = line(o.head).toLowerCase();
    const text = unquoted(o.text);
    if ((head !== "evil" && head !== "chaos") || !text || text.length > MAX_LINE) return;
    const flat = flatten(text);
    if (before.has(flat)) return;
    before.add(flat);
    out.push({ head, text, was: i + 1 });
  });
  if (out.length === 0) return null;
  return { lines: out.map(({ head, text }) => ({ head, text })), meant: readNudge(raw.nudge, ask, out) };
}

function readNudge(raw: unknown, ask: ChatAsk, lines: { head: HeadName; was: number }[]): Meant | null {
  if (!ask.mayMean || typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const at = lines.findIndex((l) => l.was === Number(o.line));
  const note = line(o.note);
  const rests = line(o.rests);
  const kind = line(o.kind).toLowerCase();
  const beat: Beat = (BEATS as readonly string[]).includes(kind) && kind !== "quiet" ? (kind as Beat) : "other";
  if (at < 0 || !note || note.length > MAX_NOTE) return null;
  // It rests on the story's own words, or it rests on nothing.
  if (flatten(rests).length < 8 || !flatten(ask.passage).includes(flatten(rests))) return null;
  if (ask.recent.includes(beat) || TOO_BIG.has(beat) || DEADLY.test(note) || steers(note, ask.player.name)) return null;
  return { line: at, head: lines[at]!.head, note, rests, beat };
}

// ---- nudges, on their way to the narrator ---------------------------------------------

/**
 * The nudge the narrator is given with the reply of this turn, if there is one.
 * Another version of the same reply is given the same one again.
 */
export function nudgeFor(world: WorldDb, storyId: number, turnId: number, tuning: HeadsTuning): { nudgeId: number; text: string } | null {
  const ledger = world.rules.open;
  const write = (e: Entry<NudgeBody>): { nudgeId: number; text: string } => ({
    nudgeId: e.id,
    text: `<nudge>\nYou may use this in this reply, or leave it: ${e.body.note}\nIt grows out of this, which the story has shown: "${e.body.rests}"\n</nudge>`,
  });
  const open = nudgesOf(world, storyId);
  const given = ledger.list(NUDGE_GIVEN, { storyId });
  const here = given.find((g) => g.turnId === turnId);
  if (here) {
    const again = open.find((e) => e.id === here.refId);
    return again ? write(again) : null;
  }
  if (headBusy(world, storyId, tuning) || fightNow(world, storyId)) return null;
  const last = open.at(-1);
  if (!last || (last.turnId ?? 0) >= turnId) return null;
  const turns = world.listTurns(storyId);
  const age = turns.findIndex((t) => t.id === turnId) - turns.findIndex((t) => t.id === last.turnId);
  // A new scene is another place or another hour: what was at hand is not at hand any more.
  const scene = (id: number | null): number | undefined => turns.find((t) => t.id === id)?.scene_id;
  if (age < 1 || age > NUDGE_REPLIES || scene(last.turnId) !== scene(turnId)) return null;
  const results = ledger.list<{ shown: boolean }>(NUDGE_RESULT, { storyId, refId: last.id });
  if (results.some((r) => r.body.shown)) return null;
  // The narrator had it and nobody has read that reply yet: it may be in there.
  if (given.some((g) => g.refId === last.id && !results.some((r) => r.turnId === g.turnId))) return null;
  return write(last);
}

export function recordNudgeGiven(world: WorldDb, storyId: number, turnId: number, nudgeId: number): void {
  if (world.rules.open.list(NUDGE_GIVEN, { storyId, turnId }).some((g) => g.refId === nudgeId)) return;
  world.rules.open.add({ kind: NUDGE_GIVEN, storyId, turnId, refId: nudgeId, body: {} });
}

/** What the narrator was free to use in the reply of this turn, for whoever reads that reply. */
export function nudgeAskedOf(world: WorldDb, storyId: number, turnId: number): { nudgeId: number; note: string } | null {
  const given = world.rules.open.list(NUDGE_GIVEN, { storyId, turnId }).at(-1);
  const entry = given?.refId == null ? undefined : world.rules.open.get<NudgeBody>(given.refId, NUDGE);
  return entry?.live ? { nudgeId: entry.id, note: entry.body.note } : null;
}

/** Whether the reply used it. Belongs to that reading of the reply. */
export function recordNudgeResult(world: WorldDb, r: { storyId: number; turnId: number; runId: number; nudgeId: number; shown: boolean; quote: string }): void {
  world.rules.open.add({ kind: NUDGE_RESULT, storyId: r.storyId, turnId: r.turnId, runId: r.runId, refId: r.nudgeId, body: { shown: r.shown, quote: r.quote } });
}
