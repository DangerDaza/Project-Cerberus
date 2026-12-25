// Settings that belong to this PC and never travel with a world:
// AI connections (with their keys) and which AI does which job.

import { DEFAULT_TUNING, TUNING_LIMITS, type HeadName, type HeadsTuning } from "../../shared/rules.ts";
import type { ConnectionInfo, ConnectionInput, ConnectionKind, HeadJob, MeaningJob, NarratorJob, NoteTakerJob, TrackerJob } from "../../shared/types.ts";
import type { PretendJob } from "../../shared/world.ts";
import { openDb, now, type Db, type Migration } from "./sqlite.ts";

const MIGRATIONS: Migration[] = [
  {
    up: `
      CREATE TABLE connections (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('anthropic','openai','standin')),
        base_url TEXT NOT NULL DEFAULT '',
        api_key TEXT NOT NULL DEFAULT '',
        default_model TEXT NOT NULL DEFAULT '',
        refusal_fallback INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
    `,
  },
];

export interface ConnectionRow {
  id: number;
  name: string;
  kind: ConnectionKind;
  base_url: string;
  api_key: string;
  default_model: string;
  refusal_fallback: number;
}

export const DEFAULT_NARRATOR: NarratorJob = {
  connectionId: null,
  model: "",
  effort: "medium",
  replyLength: "medium",
  fullScenes: "previous",
};

/** Search by meaning is off until someone switches it on. */
export const DEFAULT_MEANING: MeaningJob = {
  enabled: false,
  engine: "builtin",
  builtinModel: "",
  connectionId: null,
  connectionModel: "",
};

export const DEFAULT_NOTE_TAKER: NoteTakerJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "low",
};

/** A head thinks while you read, so it can afford more thought than the note-taker. */
export const DEFAULT_TRACKER: TrackerJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "low",
};

export const DEFAULT_HEAD: HeadJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "medium",
};

/** The pretend player types short messages, so it needs little thought. */
export const DEFAULT_PRETEND: PretendJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "low",
};

function keyHint(key: string): string {
  if (!key) return "";
  return key.length <= 8 ? "••••" : `••••${key.slice(-4)}`;
}

export function toConnectionInfo(row: ConnectionRow): ConnectionInfo {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    baseUrl: row.base_url,
    hasKey: row.api_key.length > 0,
    keyHint: keyHint(row.api_key),
    defaultModel: row.default_model,
    refusalFallback: row.refusal_fallback === 1,
  };
}

export class AppDb {
  readonly db: Db;

  constructor(path: string) {
    this.db = openDb(path, MIGRATIONS);
  }

  listConnections(): ConnectionRow[] {
    return this.db.all<ConnectionRow>("SELECT * FROM connections ORDER BY id");
  }

  getConnection(id: number): ConnectionRow | undefined {
    return this.db.get<ConnectionRow>("SELECT * FROM connections WHERE id = ?", id);
  }

  createConnection(input: ConnectionInput): ConnectionRow {
    const { lastId } = this.db.run(
      `INSERT INTO connections (name, kind, base_url, api_key, default_model, refusal_fallback, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      input.name.trim(),
      input.kind,
      input.baseUrl.trim(),
      (input.apiKey ?? "").trim(),
      input.defaultModel.trim(),
      input.refusalFallback ? 1 : 0,
      now(),
    );
    return this.getConnection(lastId)!;
  }

  updateConnection(id: number, input: ConnectionInput): ConnectionRow | undefined {
    const existing = this.getConnection(id);
    if (!existing) return undefined;
    const key = input.apiKey && input.apiKey.trim().length > 0 ? input.apiKey.trim() : existing.api_key;
    this.db.run(
      `UPDATE connections SET name = ?, kind = ?, base_url = ?, api_key = ?, default_model = ?, refusal_fallback = ?
       WHERE id = ?`,
      input.name.trim(),
      input.kind,
      input.baseUrl.trim(),
      key,
      input.defaultModel.trim(),
      input.refusalFallback ? 1 : 0,
      id,
    );
    return this.getConnection(id);
  }

  deleteConnection(id: number): void {
    this.db.run("DELETE FROM connections WHERE id = ?", id);
    const job = this.getNarrator();
    if (job.connectionId === id) this.setNarrator({ ...job, connectionId: null });
    const notes = this.getNoteTaker();
    if (notes.connectionId === id) this.setNoteTaker({ ...notes, connectionId: null });
    for (const head of ["evil", "chaos"] as const) {
      const own = this.getHead(head);
      if (own.connectionId === id) this.setHead(head, { ...own, connectionId: null });
    }
    const pretend = this.getPretend();
    if (pretend.connectionId === id) this.setPretend({ ...pretend, connectionId: null });
    const tracker = this.getTracker();
    if (tracker.connectionId === id) this.setTracker({ ...tracker, connectionId: null });
    const meaning = this.getMeaning();
    if (meaning.connectionId === id) this.setMeaning({ ...meaning, connectionId: null });
  }

  getSetting<T>(key: string, fallback: T): T {
    const row = this.db.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return fallback;
    }
  }

  setSetting(key: string, value: unknown): void {
    this.db.run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      JSON.stringify(value),
    );
  }

  getNarrator(): NarratorJob {
    return { ...DEFAULT_NARRATOR, ...this.getSetting<Partial<NarratorJob>>("job.narrator", {}) };
  }

  setNarrator(job: NarratorJob): void {
    this.setSetting("job.narrator", job);
  }

  getNoteTaker(): NoteTakerJob {
    return { ...DEFAULT_NOTE_TAKER, ...this.getSetting<Partial<NoteTakerJob>>("job.noteTaker", {}) };
  }

  setNoteTaker(job: NoteTakerJob): void {
    this.setSetting("job.noteTaker", job);
  }

  getTracker(): TrackerJob {
    return { ...DEFAULT_TRACKER, ...this.getSetting<Partial<TrackerJob>>("job.tracker", {}) };
  }

  setTracker(job: TrackerJob): void {
    this.setSetting("job.tracker", job);
  }

  getMeaning(): MeaningJob {
    return { ...DEFAULT_MEANING, ...this.getSetting<Partial<MeaningJob>>("job.meaning", {}) };
  }

  setMeaning(job: MeaningJob): void {
    this.setSetting("job.meaning", job);
  }

  getHead(head: HeadName): HeadJob {
    return { ...DEFAULT_HEAD, ...this.getSetting<Partial<HeadJob>>(`job.${head}`, {}) };
  }

  setHead(head: HeadName, job: HeadJob): void {
    this.setSetting(`job.${head}`, job);
  }

  getPretend(): PretendJob {
    return { ...DEFAULT_PRETEND, ...this.getSetting<Partial<PretendJob>>("job.pretend", {}) };
  }

  setPretend(job: PretendJob): void {
    this.setSetting("job.pretend", job);
  }

  /** The numbers the heads run on, kept inside their limits whatever was stored. */
  getTuning(): HeadsTuning {
    const stored = this.getSetting<Partial<HeadsTuning>>("heads.tuning", {});
    // CERBERUS_HEADS=off starts a fresh install with the heads asleep. The tests use it, so that a roll of the dice cannot change a story they check word for word.
    const startOn = process.env.CERBERUS_HEADS === "off" ? false : DEFAULT_TUNING.on;
    const out: HeadsTuning = { ...DEFAULT_TUNING, on: stored.on === undefined ? startOn : stored.on === true };
    for (const key of Object.keys(TUNING_LIMITS) as (keyof typeof TUNING_LIMITS)[]) {
      const v = Number(stored[key]);
      if (Number.isFinite(v)) out[key] = Math.min(TUNING_LIMITS[key].max, Math.max(TUNING_LIMITS[key].min, Math.round(v)));
    }
    return out;
  }

  setTuning(tuning: Partial<HeadsTuning>): HeadsTuning {
    this.setSetting("heads.tuning", { ...this.getTuning(), ...tuning });
    return this.getTuning();
  }

  addCost(usd: number): void {
    if (!(usd > 0)) return;
    this.setSetting("cost.total", this.getSetting<number>("cost.total", 0) + usd);
  }
}
