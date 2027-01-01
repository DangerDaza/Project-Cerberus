// What a world remembers: dated facts, who knows each one, and a short account
// of every finished scene. It lives in the world's own file.
//
// Three rules hold everywhere in here:
//
//   1. A fact is never rewritten by the app. When something stops being true
//      the fact gets an ending and stays in the history.
//   2. A note belongs to the reply it was read from. If that reply is undone,
//      or swapped for another version, its notes and its endings stop counting
//      at once, and count again if the reply comes back. Nothing is deleted to
//      make that happen: see live.ts.
//   3. What you write, change or pin by hand belongs to you. When the notes of
//      a reply are taken again, those notes are carried over, not replaced.
//      One exception: the account of a scene is written afresh if the scene is
//      reopened with Undo and then ended again, because the old account no
//      longer covers what happened in it.

import type { Fact, FactEnding, Failure, QuestKind, SceneNote, Usage } from "../../shared/types.ts";
import type { Graph, Params } from "./graph.ts";
import { liveRuns, runCounts } from "./live.ts";
import { now } from "./sqlite.ts";

export interface NoteRunRow {
  id: number;
  story_id: number;
  kind: "reply" | "scene";
  turn_id: number | null;
  message_id: number | null;
  variant_id: number | null;
  scene_id: number | null;
  status: "writing" | "done" | "failed";
  connection_name: string;
  model: string;
  usage: string | null;
  cost_usd: number | null;
  failure: string | null;
  rejected: string | null;
  superseded_at: string | null;
  created_at: string;
  finished_at: string | null;
}

interface FactRow {
  id: number;
  story_id: number | null;
  scene_id: number | null;
  run_id: number | null;
  message_id: number | null;
  text: string;
  about: string;
  found_by: string;
  said_by: number | null;
  quest: string;
  quest_of: number | null;
  quote: string;
  since: string;
  pinned: number;
  origin: "notes" | "player";
  edited: number;
  removed_at: string | null;
  created_at: string;
}

interface EndingRow {
  id: number;
  fact_id: number;
  until: string;
  reason: string;
  quote: string;
  origin: "notes" | "player";
  run_id: number | null;
}

export interface NewFact {
  storyId: number | null;
  sceneId: number | null;
  runId: number | null;
  messageId: number | null;
  text: string;
  about: string[];
  aboutIds: number[];
  knowerIds: number[];
  quote: string;
  since: string;
  origin: "notes" | "player";
  pinned?: boolean;
  /** Words it is also found by, beyond its own. */
  foundBy?: string[];
  /** Whose word it rests on, if the story showed it said and not done. */
  saidById?: number | null;
  /** Set for a debt, a promise or a goal. */
  quest?: QuestKind | "";
  /** The first note of the quest this one carries on from. */
  questOf?: number | null;
}

export interface FactFilter {
  storyId?: number;
  /** Only facts that came from this reply. */
  turnId?: number;
  /** Include facts whose reply has been undone or swapped out. Off by default. */
  includeDead?: boolean;
  /** Include facts you removed. Off by default. */
  includeRemoved?: boolean;
}

function parseList(text: string): string[] {
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

type People = ReadonlyMap<number, readonly number[]>;

export class MemoryDb {
  private readonly db: Graph;
  private people: { at: number; about: People; knew: People } | null = null;

  constructor(db: Graph) {
    this.db = db;
  }

  // ---- note-taking runs ---------------------------------------------------------

  /**
   * Start a run. Earlier runs on the same reply or scene keep counting until
   * this one finishes well, so a failed second try never loses the first.
   */
  startRun(r: {
    storyId: number;
    kind: "reply" | "scene";
    turnId?: number | null;
    messageId?: number | null;
    variantId?: number | null;
    sceneId?: number | null;
    connectionName: string;
    model: string;
  }): number {
    return this.db.create("NoteRun", {
      story_id: r.storyId,
      kind: r.kind,
      turn_id: r.turnId ?? null,
      message_id: r.messageId ?? null,
      variant_id: r.variantId ?? null,
      scene_id: r.sceneId ?? null,
      status: "writing",
      connection_name: r.connectionName,
      model: r.model,
      created_at: now(),
    });
  }

  /** Forget a run that never got to ask the AI anything. */
  dropRun(id: number): void {
    this.db.removeWhere("NoteRun", "n.id = $id AND n.status = 'writing'", { id });
  }

  finishRun(
    id: number,
    f: {
      status: "done" | "failed";
      usage?: Usage | null;
      costUsd?: number | null;
      failure?: Failure | null;
      rejected?: { text: string; reason: string }[];
    },
  ): void {
    this.db.transaction(() => {
      const t = now();
      this.db.set("NoteRun", id, {
        status: f.status,
        usage: f.usage ? JSON.stringify(f.usage) : null,
        cost_usd: f.costUsd ?? null,
        failure: f.failure ? JSON.stringify(f.failure) : null,
        rejected: f.rejected && f.rejected.length > 0 ? JSON.stringify(f.rejected) : null,
        finished_at: t,
      });
      if (f.status !== "done") return;
      const run = this.getRun(id);
      if (!run) return;
      const earlier = this.db
        .things<NoteRunRow>("NoteRun", "n.kind = $kind AND n.id <> $id AND n.superseded_at IS NULL", { kind: run.kind, id })
        .filter((r) => (run.kind === "reply" ? r.turn_id === run.turn_id && r.variant_id === run.variant_id : r.scene_id === run.scene_id))
        .map((r) => r.id);
      if (earlier.length === 0) return;
      // Notes you changed or pinned move to the new run instead of being replaced.
      if (run.kind === "reply") {
        this.db.setWhere("Fact", { run_id: id }, "(n.edited = 1 OR n.pinned = 1) AND n.removed_at IS NULL AND n.run_id IN $earlier", { earlier });
      }
      this.db.setWhere("NoteRun", { superseded_at: t }, "n.id IN $earlier", { earlier });
    });
  }

  getRun(id: number): NoteRunRow | undefined {
    return this.db.thing<NoteRunRow>("NoteRun", id);
  }

  /** The latest try at taking notes on one version of a reply, if there was one. */
  runForReply(turnId: number, variantId: number): NoteRunRow | undefined {
    return this.db.things<NoteRunRow>("NoteRun", "n.kind = 'reply' AND n.turn_id = $turnId AND n.variant_id = $variantId", { turnId, variantId }, "n.id DESC LIMIT 1")[0];
  }

  /** Every run that ever read a reply of this turn, whichever version it read. */
  runsOfTurn(turnId: number): number[] {
    return this.db.all<{ id: number }>("MATCH (n:NoteRun) WHERE n.kind = 'reply' AND n.turn_id = $turnId RETURN n.id AS id ORDER BY id", { turnId }).map((r) => r.id);
  }

  runForScene(sceneId: number): NoteRunRow | undefined {
    return this.db.things<NoteRunRow>("NoteRun", "n.kind = 'scene' AND n.scene_id = $sceneId", { sceneId }, "n.id DESC LIMIT 1")[0];
  }

  /** Runs left "writing" by a crash or a restart can never finish. */
  failInterruptedRuns(failure: Failure): number {
    return this.db.setWhere("NoteRun", { status: "failed", failure: JSON.stringify(failure), finished_at: now() }, "n.status = 'writing'");
  }

  countFactsOfRun(runId: number): number {
    return this.db.get<{ n: number }>("MATCH (f:Fact) WHERE f.run_id = $runId AND f.removed_at IS NULL RETURN count(*) AS n", { runId })?.n ?? 0;
  }

  totalCostUsd(): number {
    return this.db.get<{ total: number | null }>("MATCH (n:NoteRun) RETURN sum(n.cost_usd) AS total")?.total ?? 0;
  }

  // ---- facts --------------------------------------------------------------------

  addFact(f: NewFact): number {
    return this.db.transaction(() => {
      const id = this.db.create("Fact", {
        story_id: f.storyId,
        scene_id: f.sceneId,
        run_id: f.runId,
        message_id: f.messageId,
        text: f.text.trim(),
        about: JSON.stringify(f.about),
        found_by: JSON.stringify(f.foundBy ?? []),
        said_by: f.saidById ?? null,
        quest: f.quest ?? "",
        quest_of: f.questOf ?? null,
        quote: f.quote,
        since: f.since.trim(),
        pinned: f.pinned ? 1 : 0,
        origin: f.origin,
        created_at: now(),
      });
      this.setPeople(id, f.aboutIds, f.knowerIds);
      return id;
    });
  }

  private setPeople(factId: number, aboutIds: number[], knowerIds: number[]): void {
    this.db.unlink("ABOUT", factId, null);
    this.db.unlink("KNOWS", null, factId);
    for (const id of new Set(aboutIds)) this.db.link("ABOUT", factId, id);
    for (const id of new Set(knowerIds)) this.db.link("KNOWS", id, factId);
  }

  /** Change a fact by hand. The note-taker's own words are kept beside it the first time. */
  updateFact(
    id: number,
    f: { text: string; about: string[]; aboutIds: number[]; knowerIds: number[]; since: string; pinned: boolean; foundBy?: string[]; saidById?: number | null },
  ): void {
    this.db.transaction(() => {
      const before = this.db.thing<FactRow & { original_text: string | null }>("Fact", id);
      if (!before) return;
      const text = f.text.trim();
      const changed = before.origin === "notes" && text !== before.text;
      this.db.set("Fact", id, {
        text,
        about: JSON.stringify(f.about),
        since: f.since.trim(),
        pinned: f.pinned ? 1 : 0,
        ...(changed ? { edited: 1, original_text: before.original_text ?? before.text } : {}),
        ...(f.foundBy !== undefined ? { found_by: JSON.stringify(f.foundBy) } : {}),
        ...(f.saidById !== undefined ? { said_by: f.saidById } : {}),
      });
      this.setPeople(id, f.aboutIds, f.knowerIds);
      // From here on the list of who knows is the one you set by hand.
      this.db.unlink("LEARNED", null, id);
    });
  }

  /**
   * Say by hand whether a note is a debt, a promise or a goal, or none of them.
   * A note that is none of them carries on from nothing.
   */
  setQuest(id: number, quest: QuestKind | "", questOf: number | null = null): void {
    this.db.set("Fact", id, { quest, quest_of: quest === "" ? null : questOf });
  }

  setPinned(id: number, pinned: boolean): void {
    this.db.set("Fact", id, { pinned: pinned ? 1 : 0 });
  }

  removeFact(id: number): void {
    this.db.setWhere("Fact", { removed_at: now() }, "n.id = $id AND n.removed_at IS NULL", { id });
  }

  restoreFact(id: number): void {
    this.db.set("Fact", id, { removed_at: null });
  }

  /** Record that a fact stopped being true. The fact itself stays as it was. */
  endFact(e: {
    factId: number;
    runId: number | null;
    messageId: number | null;
    until: string;
    reason: string;
    quote: string;
    origin: "notes" | "player";
  }): number {
    return this.db.create("Ending", {
      fact_id: e.factId,
      run_id: e.runId,
      message_id: e.messageId,
      until: e.until.trim(),
      reason: e.reason.trim(),
      quote: e.quote,
      origin: e.origin,
      created_at: now(),
    });
  }

  /** Record that someone found out a fact that was already on record. */
  addLearned(l: { factId: number; personId: number; runId: number | null; messageId: number | null; quote: string }): void {
    this.db.linkAgain("LEARNED", l.personId, l.factId, {
      ord: this.db.nextOrd("LEARNED"),
      run_id: l.runId,
      message_id: l.messageId,
      quote: l.quote,
      created_at: now(),
    });
  }

  /** Take an ending back by hand, so the fact is true again. */
  reopenFact(factId: number): void {
    const holding = this.endings("n.fact_id = $factId", { factId }).map((e) => e.id);
    this.db.setWhere("Ending", { removed_at: now() }, "n.id IN $holding", { holding });
  }

  /** Endings that still count, oldest first. */
  private endings(where = "", params: Params = {}): EndingRow[] {
    return this.db.things<EndingRow>("Ending", ["n.removed_at IS NULL", ...(where ? [where] : [])].join(" AND "), params).filter((e) => runCounts(this.db, e.run_id));
  }

  /** Facts that the reply of this turn showed to be no longer true. */
  factsEndedBy(turnId: number): Fact[] {
    const runs = new Set(this.runsOfTurn(turnId));
    const ended = new Set(this.endings().flatMap((e) => (e.run_id !== null && runs.has(e.run_id) ? [e.fact_id] : [])));
    return [...ended]
      .sort((a, b) => a - b)
      .map((id) => this.getFact(id))
      .filter((f): f is Fact => f !== undefined);
  }

  getFact(id: number): Fact | undefined {
    return this.query(["n.id = $id"], { id }, { includeDead: true, includeRemoved: true })[0];
  }

  listFacts(filter: FactFilter = {}): Fact[] {
    const where: string[] = [];
    const params: Params = {};
    if (filter.storyId !== undefined) {
      where.push("n.story_id = $storyId");
      params.storyId = filter.storyId;
    }
    if (filter.turnId !== undefined) {
      where.push("n.run_id IN $runs");
      params.runs = this.runsOfAnyKind(filter.turnId);
    }
    return this.query(where, params, filter);
  }

  private runsOfAnyKind(turnId: number): number[] {
    return this.db.all<{ id: number }>("MATCH (n:NoteRun) WHERE n.turn_id = $turnId RETURN n.id AS id", { turnId }).map((r) => r.id);
  }

  /** Who each note is about and who knows it, kept until a link, or whether a reply stands, changes. */
  private peopleOfFacts(): { at: number; about: People; knew: People } {
    const at = this.db.version("ABOUT", "KNOWS", "LEARNED", "NoteRun", "Turn", "Message", "Person", "Fact");
    if (this.people?.at === at) return this.people;
    const gather = (rows: { fact: number; person: number }[], into = new Map<number, number[]>()): Map<number, number[]> => {
      for (const r of rows) {
        const list = into.get(r.fact);
        if (!list) into.set(r.fact, [r.person]);
        else if (!list.includes(r.person)) list.push(r.person);
      }
      return into;
    };
    const about = gather(this.db.all("MATCH (f:Fact)-[:ABOUT]->(p:Person) RETURN f.id AS fact, p.id AS person ORDER BY person"));
    const knew = gather(this.db.all("MATCH (p:Person)-[:KNOWS]->(f:Fact) RETURN f.id AS fact, p.id AS person ORDER BY person"));
    // People who found out later count only while the reply that showed it stands.
    gather(
      this.db
        .all<{ fact: number; person: number; run: number | null }>("MATCH (p:Person)-[l:LEARNED]->(f:Fact) RETURN f.id AS fact, p.id AS person, l.run_id AS run, l.ord AS ord ORDER BY ord")
        .filter((l) => runCounts(this.db, l.run)),
      knew,
    );
    return (this.people = { at, about, knew });
  }

  private query(where: string[], params: Params, filter: FactFilter): Fact[] {
    const live = liveRuns(this.db);
    const rows = this.db
      .things<FactRow>("Fact", [...where, ...(filter.includeRemoved ? [] : ["n.removed_at IS NULL"])].join(" AND "), params)
      .map((r) => ({ ...r, live: r.run_id === null || live.has(r.run_id) }))
      .filter((r) => filter.includeDead === true || r.live);
    if (rows.length === 0) return [];

    const { about, knew } = this.peopleOfFacts();
    const titles = new Map(this.db.all<{ id: number; title: string }>("MATCH (n:Story) RETURN n.id AS id, n.title AS title").map((r) => [r.id, r.title]));
    const seqs = new Map(this.db.all<{ id: number; seq: number }>("MATCH (n:Scene) RETURN n.id AS id, n.seq AS seq").map((r) => [r.id, r.seq]));
    const turns = new Map(this.db.all<{ id: number; turn: number | null }>("MATCH (n:NoteRun) RETURN n.id AS id, n.turn_id AS turn").map((r) => [r.id, r.turn]));
    // The newest ending that still counts is the one that holds.
    const endings = new Map<number, FactEnding>();
    for (const e of this.endings()) {
      endings.set(e.fact_id, { id: e.id, until: e.until, reason: e.reason, quote: e.quote, origin: e.origin });
    }

    return rows.map((r) => ({
      id: r.id,
      text: r.text,
      about: parseList(r.about),
      foundBy: parseList(r.found_by),
      aboutIds: [...(about.get(r.id) ?? [])],
      knowerIds: [...(knew.get(r.id) ?? [])],
      saidById: r.said_by,
      quest: r.quest === "debt" || r.quest === "promise" || r.quest === "goal" ? r.quest : "",
      questOf: r.quest_of,
      since: r.since,
      ended: endings.get(r.id) ?? null,
      pinned: r.pinned === 1,
      origin: r.origin,
      edited: r.edited === 1,
      removed: r.removed_at !== null,
      live: r.live,
      source:
        r.story_id !== null
          ? {
              storyId: r.story_id,
              storyTitle: titles.get(r.story_id) ?? "",
              sceneSeq: (r.scene_id === null ? undefined : seqs.get(r.scene_id)) ?? 0,
              messageId: r.message_id,
              turnId: (r.run_id === null ? null : turns.get(r.run_id)) ?? null,
              quote: r.quote,
            }
          : null,
      createdAt: r.created_at,
    }));
  }

  // ---- finished scenes -------------------------------------------------------------

  setSceneNote(sceneId: number, text: string, by: { runId: number | null; edited: boolean }): void {
    const t = now();
    const before = this.db.thing<{ created_at: string }>("SceneNote", sceneId);
    this.db.transaction(() =>
      this.db.put("SceneNote", sceneId, { run_id: by.runId, text: text.trim(), edited: by.edited ? 1 : 0, created_at: before?.created_at ?? t, updated_at: t }),
    );
  }

  /** Drop the account of a scene that has been reopened, and with it whatever its reading wrote down. */
  clearSceneNote(sceneId: number): void {
    this.db.remove("SceneNote", sceneId);
    this.db.setWhere("NoteRun", { superseded_at: now() }, "n.kind = 'scene' AND n.scene_id = $sceneId AND n.superseded_at IS NULL", { sceneId });
  }

  /** The account of a finished scene, or undefined if none has been written. */
  sceneNoteText(sceneId: number): { text: string; edited: boolean } | undefined {
    const row = this.db.thing<{ text: string; edited: number }>("SceneNote", sceneId);
    return row && row.text.trim() ? { text: row.text, edited: row.edited === 1 } : undefined;
  }

  /** Every finished scene with its account, oldest first. Scenes of undone scene changes are left out. */
  listSceneNotes(storyId?: number): SceneNote[] {
    const notes = new Map(this.db.things<{ id: number; text: string; edited: number }>("SceneNote").map((n) => [n.id, n]));
    // The newest try at each scene comes last, so it is the one that stays.
    const runs = new Map(this.db.things<NoteRunRow>("NoteRun", "n.kind = 'scene'").map((r) => [r.scene_id, r]));
    const rows = this.db.all<{ scene_id: number; story_id: number; story_title: string; seq: number; place: string; story_time: string }>(
      `MATCH (sc:Scene), (s:Story) WHERE s.id = sc.story_id AND sc.status = 'ended' ${storyId === undefined ? "" : "AND sc.story_id = $storyId"}
       RETURN sc.id AS scene_id, sc.story_id AS story_id, s.title AS story_title, sc.seq AS seq, sc.place AS place, sc.story_time AS story_time
       ORDER BY story_id, seq`,
      storyId === undefined ? {} : { storyId },
    );
    return rows.map((r) => {
      const note = notes.get(r.scene_id);
      const run = runs.get(r.scene_id);
      const has = Boolean(note?.text.trim());
      let failure: Failure | null = null;
      if (run?.failure) {
        try {
          failure = JSON.parse(run.failure) as Failure;
        } catch {
          failure = null;
        }
      }
      return {
        sceneId: r.scene_id,
        storyId: r.story_id,
        storyTitle: r.story_title,
        sceneSeq: r.seq,
        place: r.place,
        storyTime: r.story_time,
        text: note?.text ?? "",
        edited: note?.edited === 1,
        status: run?.status === "writing" ? "writing" : has ? "ready" : run?.status === "failed" ? "failed" : "missing",
        failure: has ? null : failure,
      };
    });
  }
}
