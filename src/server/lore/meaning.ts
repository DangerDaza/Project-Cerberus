// Fingerprints of what lorebook entries mean, so an entry can be found by
// what was just said even when none of its keywords was.
//
// The engine is the one search by meaning already runs for memory
// (memory/fingerprints.ts): the same model, switched on in the same place.
// Entries keep their fingerprints in a table of their own beside the notes'.
// The same rules hold as there: it can never hurt or hold up a reply,
// nothing here is the record, and fingerprints by different engines are
// never compared.

import { createHash } from "node:crypto";
import type { WorldDb } from "../db/worlddb.ts";
import type { Meaning } from "../memory/fingerprints.ts";
import { alike } from "../memory/meaning.ts";
import { loreOf } from "./loredb.ts";

const TABLE = `
  CREATE TABLE IF NOT EXISTS lore_meaning (
    entry_id INTEGER PRIMARY KEY,
    made_by TEXT NOT NULL,
    of_text TEXT NOT NULL,
    numbers BLOB NOT NULL
  )`;

/** The most of an entry that its fingerprint is made from. A model reads only so far. */
const WORDS_READ = 2000;

function mark(text: string): string {
  return createHash("sha1").update(text).digest("hex").slice(0, 16);
}

/** The words of an entry that its fingerprint is made from. */
export function entryWords(e: { title: string; content: string }): string {
  return `${e.title}\n${e.content}`.trim().slice(0, WORDS_READ);
}

interface Kept {
  madeBy: string;
  vectors: Map<number, Float32Array>;
  marks: Map<number, string>;
}

export class LoreMeaning {
  private readonly meaning: Meaning;
  private readonly kept = new Map<string, Kept>();
  private readonly catching = new Map<string, Promise<void>>();
  private readonly again = new Set<string>();

  constructor(meaning: Meaning) {
    this.meaning = meaning;
  }

  /** Whether search by meaning is switched on in Settings. */
  on(): boolean {
    return this.meaning.job().enabled;
  }

  private load(world: WorldDb, madeBy: string): Kept {
    const have = this.kept.get(world.id);
    if (have && have.madeBy === madeBy) return have;
    const kept: Kept = { madeBy, vectors: new Map(), marks: new Map() };
    world.db.exec(TABLE);
    for (const row of world.db.all<{ entry_id: number; of_text: string; numbers: Uint8Array }>("SELECT entry_id, of_text, numbers FROM lore_meaning WHERE made_by = ?", madeBy)) {
      if (row.numbers.byteLength === 0 || row.numbers.byteLength % 4 !== 0) continue;
      kept.vectors.set(row.entry_id, new Float32Array(row.numbers.slice().buffer));
      kept.marks.set(row.entry_id, row.of_text);
    }
    this.kept.set(world.id, kept);
    return kept;
  }

  /**
   * Fingerprint every entry that has none yet, or whose words changed since.
   * Runs in the background and never throws. Asked again while it runs, it
   * looks once more when it is done.
   */
  catchUp(world: WorldDb): Promise<void> {
    if (!this.meaning.engineInUse()) return Promise.resolve();
    const running = this.catching.get(world.id);
    if (running) {
      this.again.add(world.id);
      return running;
    }
    const work = (async () => {
      do {
        this.again.delete(world.id);
        const engine = this.meaning.engineInUse();
        if (!engine) break;
        try {
          const lore = loreOf(world);
          const which = lore.getSettings().meaning;
          const entries = which === "off" ? [] : lore.allOn().filter((e) => which === "all" || e.byMeaning);
          const kept = this.load(world, engine.id);
          const wanted = new Set(entries.map((e) => e.id));
          // An entry that is gone, or switched off, is no longer held against what is said.
          for (const id of [...kept.vectors.keys()]) {
            if (wanted.has(id)) continue;
            kept.vectors.delete(id);
            kept.marks.delete(id);
            world.db.run("DELETE FROM lore_meaning WHERE entry_id = ?", id);
          }
          const todo = entries.map((e) => ({ id: e.id, words: entryWords(e) })).filter((e) => e.words && kept.marks.get(e.id) !== mark(e.words));
          for (let at = 0; at < todo.length; at += 16) {
            const batch = todo.slice(at, at + 16);
            const vectors = await engine.notes(batch.map((e) => e.words));
            world.db.transaction(() => {
              batch.forEach((e, i) => {
                const v = vectors[i]!;
                world.db.run(
                  `INSERT INTO lore_meaning (entry_id, made_by, of_text, numbers) VALUES (?, ?, ?, ?)
                   ON CONFLICT (entry_id) DO UPDATE SET made_by = excluded.made_by, of_text = excluded.of_text, numbers = excluded.numbers`,
                  e.id,
                  engine.id,
                  mark(e.words),
                  new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice(),
                );
                kept.vectors.set(e.id, v);
                kept.marks.set(e.id, mark(e.words));
              });
            });
          }
        } catch {
          // The world may have been closed under it, the model may not be there. No fingerprints for now.
          this.again.delete(world.id);
        }
      } while (this.again.has(world.id));
    })().finally(() => {
      if (this.catching.get(world.id) === work) this.catching.delete(world.id);
    });
    this.catching.set(world.id, work);
    return work;
  }

  private against(world: WorldDb, q: Float32Array, madeBy: string): Map<number, number> | null {
    const kept = this.kept.get(world.id);
    if (!kept || kept.madeBy !== madeBy || kept.vectors.size === 0) return null;
    const out = new Map<number, number>();
    for (const [id, v] of kept.vectors) out.set(id, alike(q, v));
    return out;
  }

  /**
   * How close each entry is to `text`, by the entry's number. Never waits:
   * null unless the text was got ready before the reply.
   */
  closeness(world: WorldDb, text: string): Map<number, number> | null {
    const engine = this.meaning.engineInUse();
    const q = this.meaning.questionOf(text);
    if (!engine || !q) return null;
    return this.against(world, q, engine.id);
  }

  /** For trying a line out: waits for the model, because someone is waiting for exactly this. */
  async search(world: WorldDb, text: string): Promise<Map<number, number> | null> {
    const engine = this.meaning.engineInUse();
    if (!engine || !text.trim()) return null;
    try {
      const [q] = await Promise.all([engine.question(text), this.catchUp(world)]);
      return this.against(world, q, engine.id);
    } catch {
      return null;
    }
  }

  forget(worldId: string): void {
    this.kept.delete(worldId);
  }

  /** Wait for everything in the background to finish. Used by tests. */
  async settled(): Promise<void> {
    while (this.catching.size > 0) await Promise.all([...this.catching.values()]);
  }
}
