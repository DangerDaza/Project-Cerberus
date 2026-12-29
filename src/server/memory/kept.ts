// Fingerprints as a world keeps them: beside the things they were made from,
// each with the name of what made it and a mark of the words it was made from.
// They can be worked out again at any time, so nothing here is the record.

import { createHash } from "node:crypto";
import type { Graph } from "../db/graph.ts";
import { fromText, toText } from "../db/worlddb.ts";

export interface Kept {
  madeBy: string;
  vectors: Map<number, Float32Array>;
  marks: Map<number, string>;
}

export type KeptFor = "FactMeaning" | "LoreMeaning";

/** A mark of some words: another mark means other words. */
export function mark(text: string): string {
  return createHash("sha1").update(text).digest("hex").slice(0, 16);
}

/** Every fingerprint this engine made. Those of another engine are of no use to it. */
export function readKept(db: Graph, what: KeptFor, madeBy: string): Kept {
  const kept: Kept = { madeBy, vectors: new Map(), marks: new Map() };
  for (const row of db.things<{ id: number; of_text: string; numbers: string }>(what, "n.made_by = $madeBy", { madeBy })) {
    const bytes = fromText(row.numbers);
    if (bytes.byteLength === 0 || bytes.byteLength % 4 !== 0) continue;
    // Copied, so the numbers start where a number may start.
    kept.vectors.set(row.id, new Float32Array(bytes.slice().buffer));
    kept.marks.set(row.id, row.of_text);
  }
  return kept;
}

export function saveKept(db: Graph, what: KeptFor, madeBy: string, rows: { id: number; mark: string; vector: Float32Array }[]): void {
  db.transaction(() => {
    for (const r of rows) {
      const v = r.vector;
      db.put(what, r.id, { made_by: madeBy, of_text: r.mark, numbers: toText(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) });
    }
  });
}
