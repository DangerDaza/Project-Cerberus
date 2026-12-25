// Keeps a fingerprint of the meaning of every note in a world, and has them
// ready when a reply is about to be written. See meaning.ts for what a
// fingerprint is and embedder.ts for what makes one.
//
// Four rules hold in here:
//
//   1. It can never hurt a reply. Everything that might fail (a model that is
//      not downloaded, a service that is not running) ends in "no closeness
//      this time", and the word search carries on alone, as it always did.
//   2. It can never hold a reply up for long. Before a reply the newest
//      message is fingerprinted, which takes a few thousandths of a second
//      once the model is awake. If that is not done within the wait below,
//      the reply starts without it.
//   3. Nothing here is the record. Fingerprints are worked out from the notes
//      and can be thrown away and made again at any time, so they are kept in
//      a table of their own that is made when first needed, and a world file
//      from before this, or from a Cerberus without it, opens as it always
//      did.
//   4. Fingerprints by different engines or models are never compared. Each
//      one is saved with the name of what made it, and with a mark of the
//      words it was made from, so a note that was changed by hand, and every
//      note after a change of model, is fingerprinted again.

import { createHash } from "node:crypto";
import type { Fact, MeaningJob, MeaningModelInfo, MeaningState, MeaningStatus } from "../../shared/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { Db } from "../db/sqlite.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { BUILTIN_MODELS, BuiltinEmbedder, builtinInstalled, builtinModel, ConnectionEmbedder, MeaningError, StandInEmbedder, type DownloadProgress, type Embedder } from "./embedder.ts";
import { alike } from "./meaning.ts";

/** The longest a reply waits for the newest message to be fingerprinted, in milliseconds. */
export const PREPARE_WAIT_MS = 400;

/** How many of the newest questions are kept, so "Another version" need not fingerprint again. */
const QUESTIONS_KEPT = 24;

/** The words of a note that its fingerprint is made from. */
export function noteWords(fact: Pick<Fact, "text">): string {
  return fact.text;
}

function mark(text: string): string {
  return createHash("sha1").update(text).digest("hex").slice(0, 16);
}

const TABLE = `
  CREATE TABLE IF NOT EXISTS fact_meaning (
    fact_id INTEGER PRIMARY KEY,
    made_by TEXT NOT NULL,
    of_text TEXT NOT NULL,
    numbers BLOB NOT NULL
  )`;

function toBytes(v: Float32Array): Uint8Array {
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
}

function fromBytes(bytes: Uint8Array): Float32Array | null {
  if (bytes.byteLength === 0 || bytes.byteLength % 4 !== 0) return null;
  // Copied, so the numbers start where a number may start.
  return new Float32Array(bytes.slice().buffer);
}

interface Kept {
  madeBy: string;
  vectors: Map<number, Float32Array>;
  marks: Map<number, string>;
}

export interface MeaningOptions {
  /** Where the built-in model's files are kept. Without it the built-in engine cannot run. */
  modelsDir?: string | null;
  /** For tests: the engine to use whenever search by meaning is switched on. */
  embedder?: Embedder;
  /** For tests: how long a reply waits, in place of PREPARE_WAIT_MS. */
  waitMs?: number;
}

export class Meaning {
  private readonly app: AppDb;
  private readonly modelsDir: string | null;
  private readonly fixed: Embedder | null;
  private readonly waitMs: number;
  /** The engine in use, and the setting it was made for. */
  private made: { key: string; engine: Embedder | null; why: string } | null = null;
  private readonly builtins = new Map<string, BuiltinEmbedder>();
  private readonly kept = new Map<string, Kept>();
  private readonly questions = new Map<string, Float32Array>();
  private readonly catching = new Map<string, Promise<void>>();
  private readonly again = new Set<string>();
  private downloading: { modelId: string; loaded: number; total: number; done: Promise<void> } | null = null;
  private failure = "";
  private awake = false;
  private waking = false;
  private last: MeaningStatus["last"] = null;

  constructor(app: AppDb, opts: MeaningOptions = {}) {
    this.app = app;
    this.modelsDir = opts.modelsDir ?? null;
    this.fixed = opts.embedder ?? null;
    this.waitMs = opts.waitMs ?? PREPARE_WAIT_MS;
  }

  job(): MeaningJob {
    return this.app.getMeaning();
  }

  private builtin(modelId: string): BuiltinEmbedder | null {
    if (this.modelsDir === null) return null;
    const model = builtinModel(modelId);
    let engine = this.builtins.get(model.id);
    if (!engine) {
      engine = new BuiltinEmbedder({ model, modelsDir: this.modelsDir });
      this.builtins.set(model.id, engine);
    }
    return engine;
  }

  /** The engine Settings asks for, or null with the reason there is none. */
  private engine(): { engine: Embedder | null; why: string } {
    const job = this.job();
    const key = JSON.stringify([job, this.app.getConnection(job.connectionId ?? -1) ?? null]);
    if (this.made?.key === key) return this.made;
    let engine: Embedder | null = null;
    let why = "";
    if (!job.enabled) why = "Switched off.";
    else if (this.fixed) engine = this.fixed;
    else if (job.engine === "connection") {
      const row = job.connectionId === null ? undefined : this.app.getConnection(job.connectionId);
      if (!row) why = "No connection is chosen for it.";
      else if (row.kind === "standin") engine = new StandInEmbedder();
      else if (row.kind !== "openai") why = `"${row.name}" is a Claude connection, and Claude offers no fingerprints. Choose an OpenAI-style connection such as Ollama, or the built-in model.`;
      else if (!job.connectionModel.trim()) why = "The connection needs the name of an embedding model.";
      else engine = new ConnectionEmbedder({ name: row.name, baseUrl: row.base_url, apiKey: row.api_key, model: job.connectionModel });
    } else {
      engine = this.builtin(job.builtinModel);
      if (!engine) why = "This copy of Cerberus was started without a folder for models.";
    }
    if (this.made?.engine !== engine) {
      // Another engine: what was worked out with the old one is of no use to it.
      this.questions.clear();
      this.failure = "";
      this.awake = false;
    }
    this.made = { key, engine, why };
    return this.made;
  }

  // ---- what is kept for a world ---------------------------------------------------

  private load(world: WorldDb, madeBy: string): Kept {
    const have = this.kept.get(world.id);
    if (have && have.madeBy === madeBy) return have;
    const kept: Kept = { madeBy, vectors: new Map(), marks: new Map() };
    world.db.exec(TABLE);
    for (const row of world.db.all<{ fact_id: number; of_text: string; numbers: Uint8Array }>("SELECT fact_id, of_text, numbers FROM fact_meaning WHERE made_by = ?", madeBy)) {
      const v = fromBytes(row.numbers);
      if (!v) continue;
      kept.vectors.set(row.fact_id, v);
      kept.marks.set(row.fact_id, row.of_text);
    }
    this.kept.set(world.id, kept);
    return kept;
  }

  private static save(db: Db, madeBy: string, rows: { id: number; mark: string; vector: Float32Array }[]): void {
    db.transaction(() => {
      for (const r of rows) {
        db.run(
          `INSERT INTO fact_meaning (fact_id, made_by, of_text, numbers) VALUES (?, ?, ?, ?)
           ON CONFLICT (fact_id) DO UPDATE SET made_by = excluded.made_by, of_text = excluded.of_text, numbers = excluded.numbers`,
          r.id,
          madeBy,
          r.mark,
          toBytes(r.vector),
        );
      }
    });
  }

  /**
   * Fingerprint every note of this world that has none yet, or whose words
   * have changed since. Runs in the background and is safe to ask for at any
   * time: a second call while one is running makes it look once more when it
   * is done.
   */
  catchUp(world: WorldDb): Promise<void> {
    if (!this.engine().engine) return Promise.resolve();
    const running = this.catching.get(world.id);
    if (running) {
      this.again.add(world.id);
      return running;
    }
    const work = (async () => {
      do {
        this.again.delete(world.id);
        // Asked again on every pass: the setting may have changed while the last pass ran.
        const { engine } = this.engine();
        if (!engine) break;
        try {
          const kept = this.load(world, engine.id);
          const todo = world.memory
            .listFacts()
            .map((f) => ({ id: f.id, words: noteWords(f) }))
            .filter((f) => kept.marks.get(f.id) !== mark(f.words));
          for (let at = 0; at < todo.length; at += 32) {
            const batch = todo.slice(at, at + 32);
            const vectors = await engine.notes(batch.map((f) => f.words));
            this.awake = true;
            const rows = batch.map((f, i) => ({ id: f.id, mark: mark(f.words), vector: vectors[i]! }));
            Meaning.save(world.db, engine.id, rows);
            for (const r of rows) {
              kept.vectors.set(r.id, r.vector);
              kept.marks.set(r.id, r.mark);
            }
          }
          this.failure = "";
        } catch (err) {
          // The world may have been closed under it, the model may not be there. Either way: no fingerprints for now.
          this.failure = err instanceof MeaningError ? err.message : `Fingerprinting the notes failed: ${err instanceof Error ? err.message : String(err)}`;
          this.again.delete(world.id);
        }
      } while (this.again.has(world.id));
    })().finally(() => {
      if (this.catching.get(world.id) === work) this.catching.delete(world.id);
    });
    this.catching.set(world.id, work);
    return work;
  }

  /**
   * A screen has opened a story of this world. Read whatever notes have no
   * fingerprint yet and wake the model now, so the first reply does not have
   * to wait for either.
   */
  warm(world: WorldDb): void {
    const { engine } = this.engine();
    if (!engine) return;
    void this.catchUp(world);
    if (this.awake || this.waking) return;
    this.waking = true;
    engine
      .question("wake")
      .then(
        () => {
          this.awake = true;
        },
        () => {
          // Whatever is wrong with it is said when a reply needs it.
        },
      )
      .finally(() => {
        this.waking = false;
      });
  }

  /** Forget what is held in memory for a world, as when it is closed or replaced. The file keeps its own. */
  forget(worldId: string): void {
    this.kept.delete(worldId);
  }

  // ---- before a reply -------------------------------------------------------------

  private questionKey(engine: Embedder, text: string): string {
    return `${engine.id}\n${text}`;
  }

  /**
   * Get ready for a reply to `text`: fingerprint it, and any note that has no
   * fingerprint yet. Never throws, and gives up waiting after PREPARE_WAIT_MS:
   * whatever is not ready by then is simply not used this time, and is ready
   * for the next.
   */
  async prepare(world: WorldDb, text: string): Promise<void> {
    const { engine } = this.engine();
    if (!engine || !text.trim()) return;
    const started = performance.now();
    const key = this.questionKey(engine, text);
    const work = (async () => {
      const notes = this.catchUp(world);
      if (!this.questions.has(key)) {
        const v = await engine.question(text);
        this.awake = true;
        this.questions.set(key, v);
        while (this.questions.size > QUESTIONS_KEPT) this.questions.delete(this.questions.keys().next().value!);
      }
      await notes;
    })().catch((err: unknown) => {
      this.failure = err instanceof MeaningError ? err.message : `Fingerprinting what was said failed: ${err instanceof Error ? err.message : String(err)}`;
    });
    let timer: NodeJS.Timeout | undefined;
    const inTime = await Promise.race([
      work.then(() => true),
      new Promise<boolean>((done) => {
        timer = setTimeout(() => done(false), this.waitMs);
      }),
    ]);
    clearTimeout(timer);
    this.last = { ms: Math.round(performance.now() - started), inTime, used: false, added: 0 };
  }

  /**
   * How close each note of this world is to `text`, by the note's number.
   * Never waits: null unless `prepare` has had this text ready in time.
   */
  closeness(world: WorldDb, text: string): Map<number, number> | null {
    const { engine } = this.engine();
    if (!engine) return null;
    const q = this.questions.get(this.questionKey(engine, text));
    const kept = this.kept.get(world.id);
    if (!q || !kept || kept.madeBy !== engine.id || kept.vectors.size === 0) return null;
    const out = new Map<number, number>();
    for (const [id, v] of kept.vectors) out.set(id, alike(q, v));
    return out;
  }

  /**
   * For a search box: how close every note of this world is to `text`. Unlike
   * a reply it waits for the model, because someone is waiting for exactly
   * this. Null when search by meaning is off or cannot answer.
   */
  async search(world: WorldDb, text: string): Promise<Map<number, number> | null> {
    const { engine } = this.engine();
    if (!engine || !text.trim()) return null;
    try {
      const [q] = await Promise.all([engine.question(text), this.catchUp(world)]);
      this.awake = true;
      const kept = this.kept.get(world.id);
      if (!kept || kept.madeBy !== engine.id || kept.vectors.size === 0) return null;
      const out = new Map<number, number>();
      for (const [id, v] of kept.vectors) out.set(id, alike(q, v));
      return out;
    } catch (err) {
      this.failure = err instanceof MeaningError ? err.message : `Fingerprinting what was searched for failed: ${err instanceof Error ? err.message : String(err)}`;
      return null;
    }
  }

  /** For the lorebooks, which keep fingerprints of their own entries: the engine in use, or null when there is none. */
  engineInUse(): Embedder | null {
    return this.engine().engine;
  }

  /** The fingerprint of `text`, if `prepare` has had it ready. Never waits. */
  questionOf(text: string): Float32Array | null {
    const { engine } = this.engine();
    return engine ? (this.questions.get(this.questionKey(engine, text)) ?? null) : null;
  }

  /** Written down by whoever was given a closeness and used it: how many notes it added to the reply. */
  used(added: number): void {
    if (this.last) this.last = { ...this.last, used: true, added };
  }

  /** Wait for everything in the background to finish. Used by tests and tools. */
  async settled(): Promise<void> {
    while (this.catching.size > 0 || this.downloading) {
      await Promise.all([...this.catching.values(), this.downloading?.done.catch(() => {})]);
    }
  }

  // ---- for the screen -------------------------------------------------------------

  /** Fetch a built-in model's files. Returns at once; `status` says how far it has got. */
  startDownload(modelId: string): void {
    if (this.downloading) throw new MeaningError("A model is already being downloaded.");
    if (!BUILTIN_MODELS.some((m) => m.id === modelId)) throw new MeaningError("Cerberus has no built-in model of that name.");
    const engine = this.builtin(modelId);
    if (!engine) throw new MeaningError("This copy of Cerberus was started without a folder for models.");
    const state = { modelId, loaded: 0, total: 0, done: Promise.resolve() };
    this.failure = "";
    state.done = engine
      .download((p: DownloadProgress) => {
        state.loaded = p.loaded;
        state.total = p.total;
      })
      .then(
        () => {
          this.awake = true;
        },
        (err: unknown) => {
          this.failure = err instanceof Error ? err.message : String(err);
        },
      )
      .finally(() => {
        if (this.downloading === state) this.downloading = null;
      });
    this.downloading = state;
  }

  /** In one word and one line, for the list of what runs in the background. */
  service(): { state: MeaningState; detail: string } {
    const job = this.job();
    if (!job.enabled) return { state: "off", detail: "Search by meaning is switched off." };
    const { engine, why } = this.engine();
    if (this.downloading) {
      const mb = (n: number): string => (n / 1_000_000).toFixed(0);
      return { state: "starting", detail: this.downloading.total > 0 ? `Downloading the model: ${mb(this.downloading.loaded)} of ${mb(this.downloading.total)} MB.` : "Downloading the model." };
    }
    if (!engine) return { state: "failed", detail: why };
    if (this.failure) return { state: "failed", detail: this.failure };
    if (engine instanceof BuiltinEmbedder && !engine.downloaded()) return { state: "failed", detail: `The model "${engine.model.label}" has not been downloaded yet.` };
    if (!this.awake) return { state: "starting", detail: "Ready. The model wakes up with the first reply." };
    return { state: "on", detail: engine instanceof BuiltinEmbedder ? `Running inside Cerberus: ${engine.model.label}.` : engine instanceof ConnectionEmbedder ? "Running through a connection." : "Running." };
  }

  // Asked for by a screen. It answers at once; it is a promise only so that it may one day ask something.
  async status(): Promise<MeaningStatus> {
    const models: MeaningModelInfo[] = BUILTIN_MODELS.map((m) => ({
      id: m.id,
      label: m.label,
      megabytes: m.megabytes,
      licence: m.licence,
      about: m.about,
      downloaded: this.builtin(m.id)?.downloaded() ?? false,
    }));
    return {
      job: this.job(),
      models,
      builtinInstalled: builtinInstalled(),
      ...this.service(),
      download: this.downloading ? { modelId: this.downloading.modelId, loaded: this.downloading.loaded, total: this.downloading.total } : null,
      last: this.last,
    };
  }

  /** How many of a world's notes have a fingerprint by the engine in use. */
  coverage(world: WorldDb): { notes: number; ready: number } {
    const { engine } = this.engine();
    const notes = world.memory.listFacts().length;
    if (!engine) return { notes, ready: 0 };
    try {
      return { notes, ready: this.load(world, engine.id).vectors.size };
    } catch {
      return { notes, ready: 0 };
    }
  }
}
