// What Cerberus trusts its database with. Run on Windows as well by
// .github/workflows/graph.yml, because that is where Cerberus is played.

import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Graph } from "../../src/server/db/graph.ts";
import { openWorldGraph } from "../../src/server/db/graphworld.ts";

let dir: string;
let open: Graph[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-graph-"));
  open = [];
});
afterEach(() => {
  for (const g of open) g.close();
  rmSync(dir, { recursive: true, force: true });
});
function at(name: string): Graph {
  const g = openWorldGraph(join(dir, name));
  open.push(g);
  return g;
}

/** Another program that saves to this file without stopping, ended by force after a while. Answers the last save it had finished. */
function cutOff(file: string, after: number): Promise<number> {
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../helpers/keeps-saving.ts", import.meta.url)), file], { stdio: ["ignore", "pipe", "pipe"] });
    let said = "";
    let wrong = "";
    let timer: NodeJS.Timeout | undefined;
    child.stdout.on("data", (d: Buffer) => {
      said += d.toString();
      timer ??= setTimeout(() => child.kill("SIGKILL"), after);
    });
    child.stderr.on("data", (d: Buffer) => (wrong += d.toString()));
    child.on("close", () => {
      if (timer === undefined) return failed(new Error(`It never saved anything. ${wrong}`));
      done(Number(said.slice(0, said.lastIndexOf("\n")).split("\n").at(-1)));
    });
  });
}

describe("the graph a world is kept in", () => {
  it("loses nothing that was saved when Cerberus is ended by force, time after time", async () => {
    const file = join(dir, "forced.graph");
    for (let round = 0; round < 12; round++) {
      const saved = await cutOff(file, 40 + round * 37);
      const g = openWorldGraph(file);
      try {
        const people = g.things<{ name: string }>("Person", "", {}, "n.id");
        // One more may have been saved without there being time to say so.
        expect([saved, saved + 1]).toContain(people.length);
        expect(people.map((p) => p.name)).toEqual(people.map((_, i) => `Person ${i + 1}`));
        // Never half of a save: a person without their fact, or without the link to it.
        expect(g.things("Fact")).toHaveLength(people.length);
        expect(g.get<{ n: number }>("MATCH (:Person)-[r:KNOWS]->(:Fact) RETURN count(r) AS n")!.n).toBe(people.length);
      } finally {
        g.close();
      }
    }
  }, 90_000);

  /** A world of five saved people as it lies there while it is being played: the file, and beside it what was saved last. */
  function inPlay(): { file: string; beside: Buffer; ends: number[] } {
    const g = at("played.graph");
    const ends: number[] = [];
    for (let n = 1; n <= 5; n++) {
      g.transaction(() => {
        const id = g.create("Person", { name: `Person ${n}`, notes: "x".repeat(4000) });
        g.link("KNOWS", id, g.create("Fact", { text: `Fact ${n}` }));
      });
      ends.push(readFileSync(join(dir, "played.graph.wal")).length);
    }
    const file = join(dir, "copy.graph");
    copyFileSync(join(dir, "played.graph"), file);
    return { file, beside: readFileSync(join(dir, "played.graph.wal")), ends };
  }

  it("opens with every finished save when it was ended in the middle of one, wherever that was", () => {
    const { file, beside, ends } = inPlay();
    const whole = readFileSync(file);
    const from = ends[2]!;
    // From just after the third save to the very end, which is two saves more.
    const cuts = [...Array.from({ length: 30 }, (_, i) => from + Math.floor(((beside.length - from) * i) / 30)), from + 1, ends[3]! - 1, ends[3]!, beside.length - 1, beside.length];
    for (const cut of cuts) {
      writeFileSync(file, whole);
      writeFileSync(`${file}.wal`, beside.subarray(0, cut));
      const g = openWorldGraph(file);
      try {
        const finished = ends.filter((end) => end <= cut).length;
        expect(g.things<{ name: string }>("Person").map((p) => p.name), `cut at ${cut}`).toEqual(Array.from({ length: finished }, (_, i) => `Person ${i + 1}`));
        expect(g.things("Fact")).toHaveLength(finished);
        // And it can be played on.
        g.create("Person", { name: "Someone new" });
      } finally {
        g.close();
      }
    }
  });

  it("refuses damage with finished saves after it, and leaves the files as they were", () => {
    const { file, beside, ends } = inPlay();
    const whole = readFileSync(file);
    const harmed = Buffer.from(beside);
    harmed[ends[1]! + 2000]! ^= 0xff;
    writeFileSync(`${file}.wal`, harmed);
    expect(() => openWorldGraph(file)).toThrow(/damaged/);
    expect(readFileSync(file).equals(whole)).toBe(true);
    expect(readFileSync(`${file}.wal`).equals(harmed)).toBe(true);
  });

  it("takes back the whole of a change that went wrong", () => {
    const g = at("undone.graph");
    g.create("Person", { name: "Edda" });
    expect(() =>
      g.transaction(() => {
        g.create("Person", { name: "Nobody" });
        throw new Error("no");
      }),
    ).toThrow("no");
    expect(g.things<{ id: number; name: string }>("Person").map((p) => p.name)).toEqual(["Edda"]);
    // And a number is not used by two.
    g.create("Person", { name: "Bram" });
    expect(new Set(g.things<{ id: number; name: string }>("Person").map((p) => p.id)).size).toBe(2);
  });

  it("has many worlds open at once", () => {
    const worlds = Array.from({ length: 20 }, (_, i) => at(`w${i}.graph`));
    worlds.forEach((g, i) => g.create("Person", { name: `Of world ${i}` }));
    worlds.forEach((g, i) => expect(g.things<{ id: number; name: string }>("Person").map((p) => p.name)).toEqual([`Of world ${i}`]));
  });

  it("keeps long texts and every letter as it was", () => {
    const text = `“Žofie” 日本 🐺 'quoted' \\n $1 \n\t${"long ".repeat(60_000)}`;
    let g = at("letters.graph");
    g.create("Person", { name: "Žofie", notes: text });
    g.close();
    g = at("letters.graph");
    expect(g.things<{ notes: string }>("Person")[0]!.notes).toBe(text);
  });

  it("refuses a file that is cut short or is something else, and leaves it as it was", () => {
    const g = at("whole.graph");
    for (let i = 0; i < 50; i++) g.create("Person", { name: `P${i}`, notes: "x".repeat(5000) });
    g.close();
    const whole = readFileSync(join(dir, "whole.graph"));
    const short = join(dir, "short.graph");
    writeFileSync(short, whole);
    truncateSync(short, Math.floor(whole.length / 2));
    const other = join(dir, "other.graph");
    writeFileSync(other, "a shopping list\n".repeat(1000));
    for (const file of [short, other]) {
      const before = readFileSync(file);
      expect(() => openWorldGraph(file)).toThrow();
      expect(readFileSync(file).equals(before)).toBe(true);
    }
  });

  it("goes to rest and wakes again without anyone noticing, and not in the middle of a change", () => {
    const g = at("rest.graph");
    g.create("Person", { name: "Edda" });
    g.rest();
    expect(g.things<{ name: string }>("Person").map((p) => p.name)).toEqual(["Edda"]);
    g.transaction(() => {
      g.create("Person", { name: "Bram" });
      // Others wake meanwhile, more of them than are ever open at once.
      for (let i = 0; i < 6; i++) at(`other${i}.graph`).create("Person", { name: "Someone" });
      g.rest();
      g.create("Person", { name: "Cato" });
    });
    g.rest();
    expect(g.all<{ name: string }>("MATCH (n:Person) RETURN n.name AS name ORDER BY n.id").map((p) => p.name)).toEqual(["Edda", "Bram", "Cato"]);
  });

  it("frees its file when it is closed, so it can be moved or thrown away", () => {
    const g = at("closed.graph");
    g.create("Person", { name: "Edda" });
    g.close();
    rmSync(join(dir, "closed.graph"));
    expect(at("closed.graph").things("Person")).toEqual([]);
  });
});
