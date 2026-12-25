// Scores search by meaning against a finished run of the long memory test,
// with no story AI.
//
// A real run leaves a world full of the notes a real note-taker wrote. This
// goes back to every question in that world, as `replay` does, and works out
// two things for each: whether today's word search would put a note that
// states the fact in front of the narrator, and whether it would with search
// by meaning added. The only model involved is the small one that makes the
// fingerprints, and it runs on this PC.
//
// The story's own questions are easy for the word search: they were written
// beside the facts and mostly reuse their words, and since C36 every note
// also carries words it is "found by". So a second set is asked as well
// (tests/fixtures/meaning-questions.json): two more ways of asking about each
// fact, written to avoid the words it was planted in. That is where search by
// meaning has to earn its place. If it does not find more there, it is not
// worth switching on.

import type { MessageRow, WorldDb } from "../db/worlddb.ts";
import type { Embedder } from "../memory/embedder.ts";
import { alike, MEANING_RULE, type MeaningRule } from "../memory/meaning.ts";
import { MEMORY_LINES, recall } from "../memory/recall.ts";
import { words } from "../memory/words.ts";
import type { Fact } from "../../shared/types.ts";
import { says, type StoryScript } from "./scripted.ts";

export type Reach = "memory" | "in view" | "account" | "missing";

export interface MeaningAsk {
  id: string;
  /** "story" is the story's own question; "harder" is one written to avoid the fact's words. */
  kind: "story" | "harder";
  question: string;
  /** Whether any note on record at that moment states the fact. */
  noted: boolean;
  /** How many words that carry meaning the question shares with the best note that states the fact, people's names left out. */
  shared: number | null;
  /** Where the best such note comes by words (1 is first). Null when the words do not find it at all. */
  wordRank: number | null;
  /** Where it comes by meaning among every note that could be chosen. */
  meaningRank: number | null;
  /** Where it comes by meaning among the notes the words did not choose. Null when the words chose it. */
  restRank: number | null;
  /** How far it stands above the ordinary, in spreads (see meaning.ts). */
  standsOut: number | null;
  /** Where the narrator could read the fact with the word search alone. */
  words: Reach;
  /** And with search by meaning added. */
  both: Reach;
  /** How many notes meaning added for this question, and how many of those state the fact. */
  added: number;
  addedRight: number;
}

export interface MeaningReport {
  embedder: string;
  notesOnRecord: number;
  /** Milliseconds: to fingerprint every note once, and the middle time for one question. */
  notesMs: number;
  questionMs: number;
  asks: MeaningAsk[];
}

export interface MeaningOptions {
  /** More ways of asking, by fact. */
  harder?: Record<string, string[]>;
  rule?: MeaningRule;
  /** Leave out the words a note is "also found by", to see what the word search does without them. */
  withoutFoundBy?: boolean;
  /** What is fingerprinted for a note. The app's own choice unless a test says otherwise. */
  noteText?: (fact: Fact) => string;
}

/** The live player message with exactly these words, the latest if it was sent more than once. */
function playerMessage(messages: MessageRow[], text: string): MessageRow | undefined {
  return messages.filter((m) => m.role === "player" && (m.text === text || m.text.startsWith(`${text} `))).at(-1);
}

function middle(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

export async function scoreMeaning(world: WorldDb, script: StoryScript, embedder: Embedder, opts: MeaningOptions = {}): Promise<MeaningReport> {
  const story = world.listStories()[0];
  if (!story) throw new Error("That world has no story in it.");
  const storyId = story.id;
  const rule = opts.rule ?? MEANING_RULE;
  const noteText = opts.noteText ?? ((f: Fact) => f.text);
  const messages = world.listMessages(storyId);
  const scenes = world.listScenes(storyId);
  const sceneOf = new Map(scenes.map((s) => [s.id, s]));
  const all = world.memory.listFacts({ storyId });
  const facts = opts.withoutFoundBy ? all.map((f) => ({ ...f, foundBy: [] })) : all;
  const turns = script.scenes.flatMap((s) => s.turns);
  // A note the story ended later was still open when an earlier question was
  // asked. The record says which reply ended it, so each question sees the
  // notes as they stood then. (An ending made by hand has no reply and counts
  // from the start.)
  const endedAtTurn = new Map<number, number>();
  for (const row of world.db.all<{ fact_id: number; turn_id: number | null }>(
    `SELECT e.fact_id, r.turn_id FROM fact_endings e LEFT JOIN note_runs r ON r.id = e.run_id
     WHERE e.removed_at IS NULL AND (e.run_id IS NULL OR e.run_id IN (SELECT id FROM live_runs)) ORDER BY e.id`,
  )) {
    endedAtTurn.set(row.fact_id, row.turn_id ?? 0);
  }
  const nameWords = new Set(world.listPeople().flatMap((p) => words(p.name)));

  const startedNotes = performance.now();
  const vectors = await embedder.notes(facts.map(noteText));
  const notesMs = performance.now() - startedNotes;
  const vectorOf = new Map(facts.map((f, i) => [f.id, vectors[i]!]));

  const questionTimes: number[] = [];
  const asks: MeaningAsk[] = [];
  for (const turn of turns) {
    if (!turn.asks) continue;
    const fact = script.facts[turn.asks];
    const asked = playerMessage(messages, turn.say);
    if (!fact || !asked || asked.turn_id === null) continue;
    const scene = sceneOf.get(asked.scene_id);
    if (!scene) continue;
    const states = (text: string): boolean => text.includes(fact.plant) || says(text, fact.expect);

    // The moment of the question, as replay.ts sets it up.
    const known = facts
      .filter((f) => f.source === null || (f.source.turnId ?? 0) < asked.turn_id!)
      .map((f) => (f.ended !== null && (endedAtTurn.get(f.id) ?? 0) >= asked.turn_id! ? { ...f, ended: null } : f));
    const inFull = new Set(scenes.filter((s) => s.seq >= scene.seq - 1 && s.seq <= scene.seq).map((s) => s.id));
    const inView = new Set(messages.filter((m) => m.id <= asked.id && inFull.has(m.scene_id)).map((m) => m.id));
    const spoken = messages.filter((m) => m.role !== "event" && m.id <= asked.id);
    const presentIds = world
      .listCast(scene.id)
      .filter((c) => c.present)
      .map((c) => c.personId);
    const planted = turns.find((t) => t.plants?.includes(turn.asks!));
    const plantedMessage = planted ? playerMessage(messages, planted.say) : undefined;
    const stillOnPage = plantedMessage !== undefined && inView.has(plantedMessage.id);
    const accounts = scenes.filter((s) => s.seq < scene.seq - 1).map((s) => world.memory.sceneNoteText(s.id)?.text ?? "");
    const elsewhere: Reach = stillOnPage ? "in view" : accounts.some(states) ? "account" : "missing";
    // Every note that could be chosen at all, as recall.ts sees it.
    const choosable = known.filter((f) => f.live && !f.removed && !f.ended && (f.pinned || f.source?.messageId == null || !inView.has(f.source.messageId)));
    const stating = choosable.filter((f) => states(f.text));

    const ways: { kind: MeaningAsk["kind"]; question: string }[] = [
      { kind: "story", question: asked.text },
      ...(opts.harder?.[turn.asks] ?? []).map((question) => ({ kind: "harder" as const, question })),
    ];
    for (const way of ways) {
      const base = {
        facts: known,
        storyId,
        presentIds,
        place: scene.place,
        storyTime: scene.storyTime,
        recentText: way.question,
        contextText: spoken.at(-2)?.text ?? "",
        inViewMessageIds: inView,
      };
      const byWords = recall({ ...base, limit: Number.MAX_SAFE_INTEGER }).sort(
        (a, b) => Number(b.fact.pinned) - Number(a.fact.pinned) || b.score - a.score || b.fact.id - a.fact.id,
      );
      const wordPlace = byWords.findIndex((r) => states(r.fact.text));

      const started = performance.now();
      const q = await embedder.question(way.question);
      questionTimes.push(performance.now() - started);
      const closeness = new Map(choosable.map((f) => [f.id, alike(q, vectorOf.get(f.id)!)]));
      const handed = recall({ ...base, limit: MEMORY_LINES, meaning: closeness, meaningRule: rule });
      const wordsHanded = handed.filter((r) => r.by === "words");
      const added = handed.filter((r) => r.by === "meaning");

      // Where the best stating note stands by meaning.
      const ranked = [...closeness.entries()].sort((a, b) => b[1] - a[1]);
      const statingIds = new Set(stating.map((f) => f.id));
      const meaningPlace = ranked.findIndex(([id]) => statingIds.has(id));
      const chosenByWords = new Set(wordsHanded.map((r) => r.fact.id));
      const rest = ranked.filter(([id]) => !chosenByWords.has(id));
      const restPlace = rest.findIndex(([id]) => statingIds.has(id));
      let standsOut: number | null = null;
      if (meaningPlace >= 0 && closeness.size > 1) {
        const values = [...closeness.values()];
        const mean = values.reduce((s, v) => s + v, 0) / values.length;
        const spread = Math.sqrt(values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / values.length);
        standsOut = spread > 1e-6 ? (ranked[meaningPlace]![1] - mean) / spread : 0;
      }
      const best = meaningPlace >= 0 ? stating.find((f) => f.id === ranked[meaningPlace]![0]) : undefined;
      const questionWords = new Set(words(way.question).filter((w) => !nameWords.has(w)));
      const shared = best ? new Set(words(`${best.text} ${best.foundBy.join(" ")}`).filter((w) => questionWords.has(w))).size : null;

      asks.push({
        id: turn.asks,
        kind: way.kind,
        question: way.question,
        noted: known.some((f) => states(f.text)),
        shared,
        wordRank: wordPlace >= 0 ? wordPlace + 1 : null,
        meaningRank: meaningPlace >= 0 ? meaningPlace + 1 : null,
        restRank: restPlace >= 0 && !wordsHanded.some((r) => states(r.fact.text)) ? restPlace + 1 : null,
        standsOut,
        words: wordsHanded.some((r) => states(r.fact.text)) ? "memory" : elsewhere,
        both: handed.some((r) => states(r.fact.text)) ? "memory" : elsewhere,
        added: added.length,
        addedRight: added.filter((r) => states(r.fact.text)).length,
      });
    }
  }

  return { embedder: embedder.id, notesOnRecord: facts.length, notesMs, questionMs: middle(questionTimes), asks };
}

export interface MeaningTally {
  asked: number;
  /** A note that states the fact was among the notes handed over. */
  words: number;
  both: number;
  /** The fact could be read somewhere at all: a note, the page, or a scene's account. */
  wordsAnywhere: number;
  bothAnywhere: number;
  /** Found by the words and not with meaning added. Must be 0: meaning only adds. */
  lost: number;
  /** Notes added by meaning, per question, and how many of all of them state the fact asked about. */
  addedPerQuestion: number;
  addedRight: number;
  added: number;
  /** Questions that share no word with the note that answers them. */
  noSharedWord: number;
}

export function tally(asks: MeaningAsk[], kind: MeaningAsk["kind"]): MeaningTally {
  const of = asks.filter((a) => a.kind === kind);
  const added = of.reduce((n, a) => n + a.added, 0);
  return {
    asked: of.length,
    words: of.filter((a) => a.words === "memory").length,
    both: of.filter((a) => a.both === "memory").length,
    wordsAnywhere: of.filter((a) => a.words !== "missing").length,
    bothAnywhere: of.filter((a) => a.both !== "missing").length,
    lost: of.filter((a) => a.words === "memory" && a.both !== "memory").length,
    addedPerQuestion: of.length > 0 ? added / of.length : 0,
    addedRight: of.reduce((n, a) => n + a.addedRight, 0),
    added,
    noSharedWord: of.filter((a) => a.shared === 0).length,
  };
}
