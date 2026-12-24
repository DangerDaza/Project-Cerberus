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
//      make that happen: see the live_runs view.
//   3. What you write, change or pin by hand belongs to you. When the notes of
//      a reply are taken again, those notes are carried over, not replaced.
//      One exception: the account of a scene is written afresh if the scene is
//      reopened with Undo and then ended again, because the old account no
//      longer covers what happened in it.

import type { Fact, FactEnding, Failure, QuestKind, SceneNote, Usage } from "../../shared/types.ts";
import { now, type Db } from "./sqlite.ts";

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
  live: number;
  story_title: string | null;
  scene_seq: number | null;
  turn_id: number | null;
}

interface EndingRow {
  id: number;
  fact_id: number;
  until: string;
  reason: string;
  quote: string;
  origin: "notes" | "player";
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

const LIVE = "(f.run_id IS NULL OR f.run_id IN (SELECT id FROM live_runs))";
const LIVE_ENDING = "e.removed_at IS NULL AND (e.run_id IS NULL OR e.run_id IN (SELECT id FROM live_runs))";

export class MemoryDb {
  private readonly db: Db;

  constructor(db: Db) {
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
    return this.db.run(
      `INSERT INTO note_runs (story_id, kind, turn_id, message_id, variant_id, scene_id, status, connection_name, model, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'writing', ?, ?, ?)`,
      r.storyId,
      r.kind,
      r.turnId ?? null,
      r.messageId ?? null,
      r.variantId ?? null,
      r.sceneId ?? null,
      r.connectionName,
      r.model,
      now(),
    ).lastId;
  }

  /** Forget a run that never got to ask the AI anything. */
  dropRun(id: number): void {
    this.db.run("DELETE FROM note_runs WHERE id = ? AND status = 'writing'", id);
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
      this.db.run(
        "UPDATE note_runs SET status = ?, usage = ?, cost_usd = ?, failure = ?, rejected = ?, finished_at = ? WHERE id = ?",
        f.status,
        f.usage ? JSON.stringify(f.usage) : null,
        f.costUsd ?? null,
        f.failure ? JSON.stringify(f.failure) : null,
        f.rejected && f.rejected.length > 0 ? JSON.stringify(f.rejected) : null,
        t,
        id,
      );
      if (f.status !== "done") return;
      const run = this.getRun(id);
      if (!run) return;
      if (run.kind === "reply") {
        const earlier =
          "SELECT id FROM note_runs WHERE kind = 'reply' AND turn_id IS ? AND variant_id IS ? AND id <> ? AND superseded_at IS NULL";
        // Notes you changed or pinned move to the new run instead of being replaced.
        this.db.run(
          `UPDATE facts SET run_id = ? WHERE (edited = 1 OR pinned = 1) AND removed_at IS NULL AND run_id IN (${earlier})`,
          id,
          run.turn_id,
          run.variant_id,
          id,
        );
        this.db.run(
          "UPDATE note_runs SET superseded_at = ? WHERE kind = 'reply' AND turn_id IS ? AND variant_id IS ? AND id <> ? AND superseded_at IS NULL",
          t,
          run.turn_id,
          run.variant_id,
          id,
        );
      } else {
        this.db.run(
          "UPDATE note_runs SET superseded_at = ? WHERE kind = 'scene' AND scene_id IS ? AND id <> ? AND superseded_at IS NULL",
          t,
          run.scene_id,
          id,
        );
      }
    });
  }

  getRun(id: number): NoteRunRow | undefined {
    return this.db.get<NoteRunRow>("SELECT * FROM note_runs WHERE id = ?", id);
  }

  /** The latest try at taking notes on one version of a reply, if there was one. */
  runForReply(turnId: number, variantId: number): NoteRunRow | undefined {
    return this.db.get<NoteRunRow>(
      "SELECT * FROM note_runs WHERE kind = 'reply' AND turn_id = ? AND variant_id = ? ORDER BY id DESC LIMIT 1",
      turnId,
      variantId,
    );
  }

  /** Every run that ever read a reply of this turn, whichever version it read. */
  runsOfTurn(turnId: number): number[] {
    return this.db.all<{ id: number }>("SELECT id FROM note_runs WHERE kind = 'reply' AND turn_id = ?", turnId).map((r) => r.id);
  }

  runForScene(sceneId: number): NoteRunRow | undefined {
    return this.db.get<NoteRunRow>(
      "SELECT * FROM note_runs WHERE kind = 'scene' AND scene_id = ? ORDER BY id DESC LIMIT 1",
      sceneId,
    );
  }

  /** Runs left "writing" by a crash or a restart can never finish. */
  failInterruptedRuns(failure: Failure): number {
    return this.db.run(
      "UPDATE note_runs SET status = 'failed', failure = ?, finished_at = ? WHERE status = 'writing'",
      JSON.stringify(failure),
      now(),
    ).changes;
  }

  countFactsOfRun(runId: number): number {
    return this.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM facts WHERE run_id = ? AND removed_at IS NULL", runId)?.n ?? 0;
  }

  totalCostUsd(): number {
    return this.db.get<{ total: number | null }>("SELECT SUM(cost_usd) AS total FROM note_runs")?.total ?? 0;
  }

  // ---- facts --------------------------------------------------------------------

  addFact(f: NewFact): number {
    return this.db.transaction(() => {
      const id = this.db.run(
        `INSERT INTO facts (story_id, scene_id, run_id, message_id, text, about, found_by, said_by, quest, quest_of, quote, since, pinned, origin, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        f.storyId,
        f.sceneId,
        f.runId,
        f.messageId,
        f.text.trim(),
        JSON.stringify(f.about),
        JSON.stringify(f.foundBy ?? []),
        f.saidById ?? null,
        f.quest ?? "",
        f.questOf ?? null,
        f.quote,
        f.since.trim(),
        f.pinned ? 1 : 0,
        f.origin,
        now(),
      ).lastId;
      this.setPeople(id, f.aboutIds, f.knowerIds);
      return id;
    });
  }

  private setPeople(factId: number, aboutIds: number[], knowerIds: number[]): void {
    this.db.run("DELETE FROM fact_people WHERE fact_id = ?", factId);
    this.db.run("DELETE FROM fact_knowers WHERE fact_id = ?", factId);
    for (const id of new Set(aboutIds)) this.db.run("INSERT INTO fact_people (fact_id, person_id) VALUES (?, ?)", factId, id);
    for (const id of new Set(knowerIds)) this.db.run("INSERT INTO fact_knowers (fact_id, person_id) VALUES (?, ?)", factId, id);
  }

  /** Change a fact by hand. The note-taker's own words are kept beside it the first time. */
  updateFact(
    id: number,
    f: { text: string; about: string[]; aboutIds: number[]; knowerIds: number[]; since: string; pinned: boolean; foundBy?: string[]; saidById?: number | null },
  ): void {
    this.db.transaction(() => {
      const before = this.db.get<{ text: string; origin: string; edited: number }>("SELECT text, origin, edited FROM facts WHERE id = ?", id);
      if (!before) return;
      const text = f.text.trim();
      const changed = before.origin === "notes" && text !== before.text;
      this.db.run(
        `UPDATE facts SET text = ?, about = ?, since = ?, pinned = ?,
           edited = CASE WHEN ? THEN 1 ELSE edited END,
           original_text = CASE WHEN ? AND original_text IS NULL THEN ? ELSE original_text END
         WHERE id = ?`,
        text,
        JSON.stringify(f.about),
        f.since.trim(),
        f.pinned ? 1 : 0,
        changed ? 1 : 0,
        changed ? 1 : 0,
        before.text,
        id,
      );
      if (f.foundBy !== undefined) this.db.run("UPDATE facts SET found_by = ? WHERE id = ?", JSON.stringify(f.foundBy), id);
      if (f.saidById !== undefined) this.db.run("UPDATE facts SET said_by = ? WHERE id = ?", f.saidById, id);
      this.setPeople(id, f.aboutIds, f.knowerIds);
      // From here on the list of who knows is the one you set by hand.
      this.db.run("DELETE FROM fact_learned WHERE fact_id = ?", id);
    });
  }

  /**
   * Say by hand whether a note is a debt, a promise or a goal, or none of them.
   * A note that is none of them carries on from nothing.
   */
  setQuest(id: number, quest: QuestKind | "", questOf: number | null = null): void {
    this.db.run("UPDATE facts SET quest = ?, quest_of = ? WHERE id = ?", quest, quest === "" ? null : questOf, id);
  }

  setPinned(id: number, pinned: boolean): void {
    this.db.run("UPDATE facts SET pinned = ? WHERE id = ?", pinned ? 1 : 0, id);
  }

  removeFact(id: number): void {
    this.db.run("UPDATE facts SET removed_at = ? WHERE id = ? AND removed_at IS NULL", now(), id);
  }

  restoreFact(id: number): void {
    this.db.run("UPDATE facts SET removed_at = NULL WHERE id = ?", id);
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
    return this.db.run(
      `INSERT INTO fact_endings (fact_id, run_id, message_id, until, reason, quote, origin, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      e.factId,
      e.runId,
      e.messageId,
      e.until.trim(),
      e.reason.trim(),
      e.quote,
      e.origin,
      now(),
    ).lastId;
  }

  /** Record that someone found out a fact that was already on record. */
  addLearned(l: { factId: number; personId: number; runId: number | null; messageId: number | null; quote: string }): void {
    this.db.run(
      "INSERT INTO fact_learned (fact_id, person_id, run_id, message_id, quote, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      l.factId,
      l.personId,
      l.runId,
      l.messageId,
      l.quote,
      now(),
    );
  }

  /** Take an ending back by hand, so the fact is true again. */
  reopenFact(factId: number): void {
    this.db.run(`UPDATE fact_endings AS e SET removed_at = ? WHERE e.fact_id = ? AND ${LIVE_ENDING}`, now(), factId);
  }

  /** Facts that the reply of this turn showed to be no longer true. */
  factsEndedBy(turnId: number): Fact[] {
    const rows = this.db.all<{ fact_id: number }>(
      `SELECT DISTINCT e.fact_id FROM fact_endings e JOIN note_runs r ON r.id = e.run_id WHERE r.turn_id = ? AND ${LIVE_ENDING} ORDER BY e.fact_id`,
      turnId,
    );
    return rows.map((r) => this.getFact(r.fact_id)).filter((f): f is Fact => f !== undefined);
  }

  getFact(id: number): Fact | undefined {
    return this.query("f.id = ?", [id], { includeDead: true, includeRemoved: true })[0];
  }

  listFacts(filter: FactFilter = {}): Fact[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (filter.storyId !== undefined) {
      where.push("f.story_id = ?");
      params.push(filter.storyId);
    }
    if (filter.turnId !== undefined) {
      where.push("r.turn_id = ?");
      params.push(filter.turnId);
    }
    return this.query(where.join(" AND "), params, filter);
  }

  private query(where: string, params: (string | number)[], filter: FactFilter): Fact[] {
    const conditions = [where || "1 = 1"];
    if (!filter.includeDead) conditions.push(LIVE);
    if (!filter.includeRemoved) conditions.push("f.removed_at IS NULL");
    const rows = this.db.all<FactRow>(
      `SELECT f.id, f.story_id, f.scene_id, f.run_id, f.message_id, f.text, f.about, f.found_by, f.said_by, f.quest, f.quest_of, f.quote, f.since, f.pinned,
              f.origin, f.edited, f.removed_at, f.created_at,
              CASE WHEN ${LIVE} THEN 1 ELSE 0 END AS live,
              s.title AS story_title, sc.seq AS scene_seq, r.turn_id AS turn_id
       FROM facts f
       LEFT JOIN stories s ON s.id = f.story_id
       LEFT JOIN scenes sc ON sc.id = f.scene_id
       LEFT JOIN note_runs r ON r.id = f.run_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY f.id`,
      ...params,
    );
    if (rows.length === 0) return [];

    const about = new Map<number, number[]>();
    for (const r of this.db.all<{ fact_id: number; person_id: number }>("SELECT fact_id, person_id FROM fact_people ORDER BY person_id")) {
      const list = about.get(r.fact_id) ?? [];
      list.push(r.person_id);
      about.set(r.fact_id, list);
    }
    const knowers = new Map<number, number[]>();
    for (const r of this.db.all<{ fact_id: number; person_id: number }>("SELECT fact_id, person_id FROM fact_knowers ORDER BY person_id")) {
      const list = knowers.get(r.fact_id) ?? [];
      list.push(r.person_id);
      knowers.set(r.fact_id, list);
    }
    // People who found out later count only while the reply that showed it stands.
    for (const r of this.db.all<{ fact_id: number; person_id: number }>(
      "SELECT l.fact_id, l.person_id FROM fact_learned l WHERE l.run_id IS NULL OR l.run_id IN (SELECT id FROM live_runs) ORDER BY l.id",
    )) {
      const list = knowers.get(r.fact_id) ?? [];
      if (!list.includes(r.person_id)) list.push(r.person_id);
      knowers.set(r.fact_id, list);
    }
    // The newest ending that still counts is the one that holds.
    const endings = new Map<number, FactEnding>();
    for (const e of this.db.all<EndingRow>(
      `SELECT e.id, e.fact_id, e.until, e.reason, e.quote, e.origin FROM fact_endings e WHERE ${LIVE_ENDING} ORDER BY e.id`,
    )) {
      endings.set(e.fact_id, { id: e.id, until: e.until, reason: e.reason, quote: e.quote, origin: e.origin });
    }

    return rows.map((r) => ({
      id: r.id,
      text: r.text,
      about: parseList(r.about),
      foundBy: parseList(r.found_by),
      aboutIds: about.get(r.id) ?? [],
      knowerIds: knowers.get(r.id) ?? [],
      saidById: r.said_by,
      quest: r.quest === "debt" || r.quest === "promise" || r.quest === "goal" ? r.quest : "",
      questOf: r.quest_of,
      since: r.since,
      ended: endings.get(r.id) ?? null,
      pinned: r.pinned === 1,
      origin: r.origin,
      edited: r.edited === 1,
      removed: r.removed_at !== null,
      live: r.live === 1,
      source:
        r.story_id !== null
          ? {
              storyId: r.story_id,
              storyTitle: r.story_title ?? "",
              sceneSeq: r.scene_seq ?? 0,
              messageId: r.message_id,
              turnId: r.turn_id,
              quote: r.quote,
            }
          : null,
      createdAt: r.created_at,
    }));
  }

  // ---- finished scenes -------------------------------------------------------------

  setSceneNote(sceneId: number, text: string, by: { runId: number | null; edited: boolean }): void {
    const t = now();
    this.db.run(
      `INSERT INTO scene_notes (scene_id, run_id, text, edited, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (scene_id) DO UPDATE SET run_id = excluded.run_id, text = excluded.text, edited = excluded.edited, updated_at = excluded.updated_at`,
      sceneId,
      by.runId,
      text.trim(),
      by.edited ? 1 : 0,
      t,
      t,
    );
  }

  /** Drop the account of a scene that has been reopened. */
  clearSceneNote(sceneId: number): void {
    this.db.run("DELETE FROM scene_notes WHERE scene_id = ?", sceneId);
  }

  /** The account of a finished scene, or undefined if none has been written. */
  sceneNoteText(sceneId: number): { text: string; edited: boolean } | undefined {
    const row = this.db.get<{ text: string; edited: number }>("SELECT text, edited FROM scene_notes WHERE scene_id = ?", sceneId);
    return row && row.text.trim() ? { text: row.text, edited: row.edited === 1 } : undefined;
  }

  /** Every finished scene with its account, oldest first. Scenes of undone scene changes are left out. */
  listSceneNotes(storyId?: number): SceneNote[] {
    const rows = this.db.all<{
      scene_id: number;
      story_id: number;
      story_title: string;
      seq: number;
      place: string;
      story_time: string;
      text: string | null;
      edited: number | null;
      run_status: string | null;
      run_failure: string | null;
    }>(
      `SELECT sc.id AS scene_id, sc.story_id, s.title AS story_title, sc.seq, sc.place, sc.story_time,
              n.text, n.edited,
              (SELECT status FROM note_runs r WHERE r.kind = 'scene' AND r.scene_id = sc.id ORDER BY r.id DESC LIMIT 1) AS run_status,
              (SELECT failure FROM note_runs r WHERE r.kind = 'scene' AND r.scene_id = sc.id ORDER BY r.id DESC LIMIT 1) AS run_failure
       FROM scenes sc
       JOIN stories s ON s.id = sc.story_id
       LEFT JOIN scene_notes n ON n.scene_id = sc.id
       WHERE sc.status = 'ended' ${storyId === undefined ? "" : "AND sc.story_id = ?"}
       ORDER BY sc.story_id, sc.seq`,
      ...(storyId === undefined ? [] : [storyId]),
    );
    return rows.map((r) => {
      const has = Boolean(r.text && r.text.trim());
      let failure: Failure | null = null;
      if (r.run_failure) {
        try {
          failure = JSON.parse(r.run_failure) as Failure;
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
        text: r.text ?? "",
        edited: r.edited === 1,
        status: r.run_status === "writing" ? "writing" : has ? "ready" : r.run_status === "failed" ? "failed" : "missing",
        failure: has ? null : failure,
      };
    });
  }
}
