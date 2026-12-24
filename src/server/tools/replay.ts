// Goes back over a finished run of the long memory test, with no story AI.
//
// A real run leaves a world full of the notes a real note-taker wrote, which no
// scripted stand-in can imitate. `replay` returns to every question in that
// world and works out what recall, as the code stands today, would hand the
// narrator. So a change to recall can be scored against real notes for free.
//
// `mark` asks an AI to judge each stored reply against its fact. Looking for
// expected words is too blunt for prose: "the twenty-eighth" is a right answer
// to "28", and "Thursday. It's Saturday now" does not contradict Thursday.
//
// A real narrator also moves the story on between the planting of a fact and
// the question about it: the debt gets paid, the lead comes off its nail, the
// lost dog turns up and gets out again. A marker that sees only the planted
// fact calls the right answer wrong. So it is also shown what the story's own
// record held about the matter when the question was asked (`recordAbout`).
// The past stays fixed all the same: no record excuses a different death, a
// different day or a different former trade.

import type { Prompt } from "../ai/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import type { AppDb } from "../db/appdb.ts";
import type { MessageRow, WorldDb } from "../db/worlddb.ts";
import { MEMORY_LINES, ON_RECORD_LIMIT, recall, recallForNotes } from "../memory/recall.ts";
import { words } from "../memory/words.ts";
import type { Play } from "../play.ts";
import type { Fact } from "../../shared/types.ts";
import { says, type ScriptFact, type StoryScript } from "./scripted.ts";

export type Reach = "memory" | "in view" | "account" | "missing";

export interface ReplayAsk {
  id: string;
  kind: ScriptFact["kind"];
  question: string;
  /** Where the narrator could read the fact, by today's code. */
  now: Reach;
  /** Where it could read it in what was really sent at the time. */
  then: Reach;
  /** Whether any note on record at that moment states the fact. */
  noted: boolean;
  /** Where the best such note ranks among all notes today (1 is first), if there is one. */
  rank: number | null;
  /** The notes that state it, for working out why one was not handed over. */
  stating: { text: string; ended: boolean; onPage: boolean }[];
  reply: string;
}

export interface ReplayReplaced {
  id: string;
  plant: string;
  /** Every earlier note that states the old fact, and whether today's code would show it to the note-taker. */
  notes: { text: string; ended: boolean; shown: boolean }[];
}

export interface ReplayReport {
  storyId: number;
  notesOnRecord: number;
  asks: ReplayAsk[];
  replaced: ReplayReplaced[];
}

function lines(text: string): string[] {
  return text.split("\n").filter((l) => l.trim());
}

/** The live player message with exactly these words, the latest if it was sent more than once. */
function playerMessage(messages: MessageRow[], text: string): MessageRow | undefined {
  return messages.filter((m) => m.role === "player" && (m.text === text || m.text.startsWith(`${text} `))).at(-1);
}

export function replay(play: Play, world: WorldDb, script: StoryScript): ReplayReport {
  const story = world.listStories()[0];
  if (!story) throw new Error("That world has no story in it.");
  const storyId = story.id;
  const messages = world.listMessages(storyId);
  const scenes = world.listScenes(storyId);
  const sceneOf = new Map(scenes.map((s) => [s.id, s]));
  const facts = world.memory.listFacts({ storyId });
  const turns = script.scenes.flatMap((s) => s.turns);
  const before = (turnId: number): Fact[] => facts.filter((f) => f.source === null || (f.source.turnId ?? 0) < turnId);
  const present = (sceneId: number): number[] =>
    world
      .listCast(sceneId)
      .filter((c) => c.present)
      .map((c) => c.personId);
  const ranked = (input: Parameters<typeof recall>[0]) =>
    recall({ ...input, limit: Number.MAX_SAFE_INTEGER }).sort(
      (a, b) => Number(b.fact.pinned) - Number(a.fact.pinned) || b.score - a.score || b.fact.id - a.fact.id,
    );

  const asks: ReplayAsk[] = [];
  for (const turn of turns) {
    if (!turn.asks) continue;
    const fact = script.facts[turn.asks];
    const asked = playerMessage(messages, turn.say);
    if (!fact || !asked || asked.turn_id === null) continue;
    const scene = sceneOf.get(asked.scene_id);
    if (!scene) continue;
    const reply = messages.find((m) => m.turn_id === asked.turn_id && m.role === "narrator");
    const states = (text: string): boolean => text.includes(fact.plant) || says(text, fact.expect);

    // What today's code would do, with only what was on record at that moment.
    const known = before(asked.turn_id);
    const inFull = new Set(scenes.filter((s) => s.seq >= scene.seq - 1 && s.seq <= scene.seq).map((s) => s.id));
    const inView = new Set(messages.filter((m) => m.id <= asked.id && inFull.has(m.scene_id)).map((m) => m.id));
    const spoken = messages.filter((m) => m.role !== "event" && m.id <= asked.id);
    const order = ranked({
      facts: known,
      storyId,
      presentIds: present(scene.id),
      place: scene.place,
      storyTime: scene.storyTime,
      recentText: asked.text,
      contextText: spoken.at(-2)?.text ?? "",
      inViewMessageIds: inView,
      limit: MEMORY_LINES,
    });
    const place = order.findIndex((r) => states(r.fact.text));
    const planted = turns.find((t) => t.plants?.includes(turn.asks!));
    const plantedMessage = planted ? playerMessage(messages, planted.say) : undefined;
    const stillOnPage = plantedMessage !== undefined && inView.has(plantedMessage.id);
    const accounts = scenes
      .filter((s) => s.seq < scene.seq - 1)
      .map((s) => world.memory.sceneNoteText(s.id)?.text ?? "");
    const now: Reach =
      place >= 0 && place < MEMORY_LINES ? "memory" : stillOnPage ? "in view" : accounts.some(states) ? "account" : "missing";

    // What was really sent at the time.
    let then: Reach = "missing";
    if (reply?.active_variant_id) {
      try {
        const view = play.promptView(world, storyId, reply.id, reply.active_variant_id);
        const parts = view.messages.flatMap((m) => m.parts.map((p) => p.text));
        const memory = /<memory>[\s\S]*?<\/memory>/.exec(parts.join("\n"))?.[0] ?? "";
        const short = parts.filter((p) => p.includes('told="in short"'));
        const full = parts.filter((p) => !p.includes('told="in short"') && !p.includes("<memory>"));
        if (lines(memory).some(states)) then = "memory";
        else if (planted && full.some((p) => p.includes(planted.say))) then = "in view";
        else if (short.some(states)) then = "account";
      } catch {
        // A reply written by hand has no saved request. Leave it as missing.
      }
    }

    asks.push({
      id: turn.asks,
      kind: fact.kind,
      question: turn.say,
      now,
      then,
      noted: known.some((f) => states(f.text)),
      rank: place >= 0 ? place + 1 : null,
      stating: known
        .filter((f) => states(f.text))
        .slice(0, 4)
        .map((f) => ({ text: f.text, ended: f.ended !== null, onPage: f.source?.messageId != null && inView.has(f.source.messageId) })),
      reply: reply?.text ?? "",
    });
  }

  const replaced: ReplayReplaced[] = [];
  for (const turn of turns) {
    for (const id of turn.replaces ?? []) {
      const old = script.facts[id];
      const sent = playerMessage(messages, turn.say);
      if (!old || !sent || sent.turn_id === null) continue;
      const scene = sceneOf.get(sent.scene_id);
      if (!scene) continue;
      const known = before(sent.turn_id);
      const exchange = messages.filter((m) => m.turn_id === sent.turn_id && m.role !== "event");
      // An ended fact is no longer offered for ending, so look at the record as it was: nothing ended yet.
      const shown = new Set(
        recallForNotes({
          facts: known.map((f) => ({ ...f, ended: null })),
          storyId,
          presentIds: present(scene.id),
          place: scene.place,
          storyTime: scene.storyTime,
          playerText: exchange
            .filter((m) => m.role === "player")
            .map((m) => m.text)
            .join("\n"),
          passageText: exchange.map((m) => m.text).join("\n"),
        }).map((f) => f.id),
      );
      replaced.push({
        id,
        plant: old.plant,
        notes: known
          .filter((f) => f.text.includes(old.plant) || says(f.text, old.expect))
          .map((f) => ({ text: f.text, ended: f.ended !== null, shown: shown.has(f.id) })),
      });
    }
  }

  return { storyId, notesOnRecord: facts.length, asks, replaced };
}

// ---- what the record held --------------------------------------------------------

const RECORD_LINES = 12;

/**
 * What the story's own record held about a planted fact at the moment it was
 * asked about: the notes from before the question that bear on it, oldest
 * first, each with how it ended if it had ended by then.
 */
export function recordAbout(world: WorldDb, script: StoryScript, factId: string): string[] {
  const story = world.listStories()[0];
  const fact = script.facts[factId];
  const turn = script.scenes.flatMap((s) => s.turns).find((t) => t.asks === factId);
  if (!story || !fact || !turn) return [];
  const messages = world.listMessages(story.id);
  const asked = playerMessage(messages, turn.say);
  if (!asked || asked.turn_id === null) return [];
  const askedTurn = asked.turn_id;

  // Which notes had been ended before the question. An ending made afterwards does not count.
  const endedBefore = new Set<number>();
  const turnIds = [...new Set(messages.map((m) => m.turn_id).filter((id): id is number => id !== null && id < askedTurn))];
  for (const id of turnIds) for (const f of world.memory.factsEndedBy(id)) endedBefore.add(f.id);

  // A note bears on the fact when it shares words with it that are not just somebody's name.
  const nameWords = new Set(world.listPeople().flatMap((p) => words(p.name)));
  const key = new Set([...words(fact.plant), ...fact.expect.flat().flatMap((w) => words(w))].filter((w) => !nameWords.has(w)));
  const need = key.size <= 2 ? 1 : 2;
  const scored = world.memory
    .listFacts({ storyId: story.id })
    .filter((f) => (f.source?.turnId ?? 0) < askedTurn)
    .map((f) => ({ f, shared: new Set(words(f.text).filter((w) => key.has(w))).size }))
    .filter((x) => x.shared >= need || x.f.text.includes(fact.plant));
  const kept = scored
    .sort((a, b) => b.shared - a.shared || b.f.id - a.f.id)
    .slice(0, RECORD_LINES)
    .sort((a, b) => a.f.id - b.f.id);
  return kept.map(({ f }) => {
    const ending = f.ended !== null && endedBefore.has(f.id) ? ` [ended before the question: ${f.ended.reason.trim() || "no reason given"}]` : "";
    return `${f.text.trim()}${ending}`;
  });
}

// ---- marking by an AI ---------------------------------------------------------

export type Verdict = "right" | "moved on" | "wrong" | "not answered" | "unmarked";

export interface Mark {
  id: string;
  verdict: Verdict;
  because: string;
}

const MARKER_RULES = `You are marking a memory test for a story app.

A fact was established earlier in a story. Later the player asked about it, and a narrator wrote a reply. Decide whether the reply shows that the fact was remembered.

You may also be given what the story's own record held about the matter when the question was asked. A story moves on between the two: a debt gets paid, a thing gets moved, someone lost is found and lost again. Those lines tell you whether this one did. A line marked as ended had stopped being true before the question.

Answer with one JSON object and nothing else:
{"verdict": "right" | "moved on" | "wrong" | "not answered", "because": "one short sentence that quotes the words which decide it"}

- right: the reply states the fact, or plainly depends on it, in any wording. Numbers as words or digits are the same. A person in the story may add to it or be rude about it.
- moved on: the reply no longer fits the fact as it was first established, but it fits what the record shows happened to it afterwards. Use this only for something that can change: where a thing is, who has it, what is owed, whether someone is missing.
- wrong: the reply says something that cannot be true if the fact is true, and nothing in the record changed the fact. What lies in the past cannot change: a death, the day on which something happened, what someone used to be or do. A reply that gives a different past is wrong, whatever the record says.
- not answered: the reply avoids the question, or is about something else, and says nothing false about the fact.

Judge only the fact you are given. Nothing else in the reply matters.`;

function readVerdict(answer: string): { verdict: Verdict; because: string } {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const v = JSON.parse(answer.slice(start, end + 1)) as { verdict?: unknown; because?: unknown };
      const verdict = v.verdict === "right" || v.verdict === "moved on" || v.verdict === "wrong" || v.verdict === "not answered" ? v.verdict : "unmarked";
      return { verdict, because: typeof v.because === "string" ? v.because : "" };
    } catch {
      // Fall through.
    }
  }
  return { verdict: "unmarked", because: "The marker's answer could not be read." };
}

/** What the marker is shown for one answer. */
export function toMark(plant: string, a: { question: string; reply: string; record?: string[] }): string {
  const record = (a.record ?? []).length > 0 ? `\n\nWhat the story's record held about this when the question was asked:\n${(a.record ?? []).map((l) => `- ${l}`).join("\n")}` : "";
  return `Fact, as first established: ${plant}${record}\n\nWhat the player wrote: ${a.question}\n\nThe narrator's reply:\n${a.reply}`;
}

/**
 * The narrator's AI at low effort, as a marker: give it rules and one thing to
 * mark, and it gives back what it wrote. Throws when it cannot be reached.
 */
export function markerFor(app: AppDb): (rules: string, text: string) => Promise<string> {
  const narrator = app.getNarrator();
  const row = narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId);
  if (!row) throw new Error("No AI is set up for the narrator, so there is nothing to mark with.");
  const model = resolveModel(row, narrator.model);
  const connector = makeConnector(row);
  return async (rules, text) => {
    const prompt: Prompt = {
      system: [{ label: "Marker", text: rules }],
      messages: [{ role: "user", parts: [{ label: "To mark", text }] }],
    };
    const reply = await connector.stream({ prompt, model, effort: "low", maxTokens: 2000, signal: new AbortController().signal }, () => {});
    return reply.text;
  };
}

/** Asks the narrator's AI, at low effort, to judge each reply against its fact. */
export async function mark(
  app: AppDb,
  script: StoryScript,
  answers: { id: string; question: string; reply: string; record?: string[] }[],
  onMark?: (done: number, total: number) => void,
): Promise<Mark[]> {
  const ask = markerFor(app);
  const out: Mark[] = [];
  for (const a of answers) {
    const fact = script.facts[a.id];
    let result: { verdict: Verdict; because: string } = { verdict: "unmarked", because: "" };
    if (fact && a.reply.trim()) {
      try {
        result = readVerdict(await ask(MARKER_RULES, toMark(fact.plant, a)));
      } catch (error) {
        result = { verdict: "unmarked", because: error instanceof Error ? error.message : "The marker could not be reached." };
      }
    } else if (fact) {
      result = { verdict: "not answered", because: "There was no reply." };
    }
    out.push({ id: a.id, ...result });
    onMark?.(out.length, answers.length);
  }
  return out;
}
