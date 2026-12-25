// A backup and the way back. What matters most here is that every story put
// into a backup comes out of it again, whichever version made the file.

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backupKind, unwrapBackup, wrapBackup } from "../../src/server/db/backupfile.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("latin1");

/** Everything a database file holds: how it is laid out, and every row of every table. */
function everything(db: DatabaseSync): Record<string, unknown> {
  const out: Record<string, unknown> = {
    version: db.prepare("PRAGMA user_version").get(),
    layout: db.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").all(),
  };
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as unknown as { name: string }[]) {
    out[name] = db.prepare(`SELECT * FROM "${name}"`).all().map((row) => JSON.stringify(row, (_, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString("base64") : v)));
  }
  return out;
}

/** The same, for a world, without the two lines that say which copy it is. */
function held(world: WorldDb, dir: string): Record<string, unknown> {
  const file = join(dir, `look-${randomBytes(4).toString("hex")}.db`);
  world.db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const db = new DatabaseSync(file);
  try {
    db.exec("DELETE FROM meta WHERE key IN ('id', 'restored_at')");
    return everything(db);
  } finally {
    db.close();
    rmSync(file, { force: true });
  }
}

describe("the wrapping by itself", () => {
  it("gives back exactly what was put in, whatever its length", () => {
    for (const length of [0, 1, 15, 16, 17, 100, 4095, 4096, 4097, 1_000_003]) {
      const world = randomBytes(length);
      const wrapped = wrapBackup(world);
      expect(wrapped.length, String(length)).toBe(length + 16);
      expect(Buffer.compare(unwrapBackup(wrapped), world), String(length)).toBe(0);
    }
  });

  it("is the same today as in every backup already made", () => {
    // Were this to fail, no backup made before would open any more. Never change the numbers: change the code back.
    const wrapped = wrapBackup(Buffer.from("SQLite format 3\u0000 and then a world, long enough to pass over one block."));
    expect(createHash("sha256").update(wrapped).digest("hex")).toBe("fa2b82a75d2911f82f284d63070b17c74158b1f8996c9a787f8449d0103da2ca");
    expect(text(wrapped.subarray(0, 16))).toBe("Cerberus world 1");
  });

  it("leaves alone what was never wrapped, and knows a later kind when it sees one", () => {
    const plain = Buffer.from("SQLite format 3\u0000 the plain file, as backups were before");
    expect(unwrapBackup(plain)).toBe(plain);
    expect(backupKind(plain)).toBe("other");
    expect(backupKind(new Uint8Array())).toBe("other");
    expect(backupKind(Buffer.from("Cerberus world "))).toBe("other");
    expect(backupKind(Buffer.from("Cerberus world 2 and something not known yet"))).toBe("newer");
  });

  it("keeps damage where it happened: one bad byte is one bad byte, and a cut file keeps all that came before", () => {
    const world = randomBytes(10_000);
    const wrapped = Buffer.from(wrapBackup(world));
    wrapped[16 + 5_000]! ^= 0xff;
    const back = Buffer.from(unwrapBackup(wrapped));
    expect([...back.entries()].filter(([i, byte]) => byte !== world[i]).map(([i]) => i)).toEqual([5_000]);
    expect(Buffer.compare(unwrapBackup(wrapBackup(world).subarray(0, 16 + 7_777)), world.subarray(0, 7_777))).toBe(0);
  });
});

describe("a world's backup", () => {
  let t: TestApp;
  let a: number;
  let b: number;
  let elsewhere: string;
  const WALL = "The low wall at the turning circle has been knocked flat.";

  // A world with something of everything: a story of yours, one the app plays by itself, notes, a picture, and what is sealed.
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    elsewhere = mkdtempSync(join(tmpdir(), "cerberus-another-pc-"));
    a = await startStory(t);
    b = t.play.second.begin(t.world, {
      title: "What Callum did",
      playerId: personId(t.world, "Callum Reyes"),
      kind: "wrecker",
      goal: "To be feared on the row.",
      opening: "Callum is out and about.",
      followsStoryId: a,
      scenes: [{ place: "The end of the row", castIds: [], turns: 2, moments: [{ turn: 2, does: `For all to see: ${WALL}` }] }],
    });
    t.play.send(t.world, a, { text: "The well in the yard is forty feet deep.", note: "" });
    await t.play.settled(t.world, a);
    t.play.endScene(t.world, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [personId(t.world, "Nine Coins")] });
    await t.play.settled(t.world, a);
    await t.play.second.settled(t.world);
    t.world.setPicture(personId(t.world, "Nine Coins"), "image/png", Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...new Array<number>(500).fill(7)]));
  });
  afterEach(() => {
    t.cleanup();
    rmSync(elsewhere, { recursive: true, force: true });
  });

  it("can't be read by opening it, and says nothing about what is in it", () => {
    const { name, bytes } = t.worlds.backup(t.world.id)!;
    expect(name).toMatch(/^tallow-row-[0-9a-f]+-\d{4}-\d{2}-\d{2}\.cerberus$/);
    // All of this is in the world's own file in so many words, or the test would prove nothing.
    const plain = text(unwrapBackup(bytes));
    const wrapped = text(bytes);
    for (const words of ["SQLite format 3", WALL, "What Callum did", "forty feet deep", "Nine Coins", "CREATE TABLE", t.world.getMeta("seal_key")]) {
      expect(plain, words).toContain(words);
      expect(wrapped, words).not.toContain(words);
    }
    expect(() => {
      const file = join(elsewhere, "opened.db");
      writeFileSync(file, bytes);
      const db = new DatabaseSync(file);
      try {
        db.prepare("SELECT * FROM messages").all();
      } finally {
        db.close();
      }
    }).toThrow(/not a database/);
  });

  it("looks the same from outside whether or not anything in the world is kept from the player", () => {
    const bare = t.worlds.create({ name: "Nothing here", premise: "", style: "" });
    const start = (id: string): string => text(t.worlds.backup(id)!.bytes.subarray(0, 32));
    expect(start(bare.id)).toBe(start(t.world.id));
  });

  it("comes back on another PC with every row of every table as it was", () => {
    const before = held(t.world, elsewhere);
    expect((before.messages as string[]).join()).toContain("low wall");
    const other = new Worlds(join(elsewhere, "worlds"));
    try {
      const back = other.restore(t.worlds.backup(t.world.id)!.bytes);
      expect(held(back, elsewhere)).toEqual(before);
      expect(back.db.get("PRAGMA integrity_check")).toEqual({ integrity_check: "ok" });
      expect(back.db.all("PRAGMA foreign_key_check")).toEqual([]);
      // What was kept from the player is kept from them still, and the app can read it as before.
      expect(back.listStories().map((s) => s.id)).toEqual([a]);
      expect(back.getStory(b)!.sealed).toBe(1);
      const sealed = (w: WorldDb): string[] => w.rules.all.listOfKinds(["happening", "second_story"]).filter((e) => e.sealed).map((e) => JSON.stringify(e.body));
      expect(sealed(back).length).toBeGreaterThan(0);
      expect(sealed(back)).toEqual(sealed(t.world));
      // A backup of what came back is as good as the first.
      expect(held(other.restore(other.backup(back.id)!.bytes), elsewhere)).toEqual(before);
    } finally {
      other.closeAll();
    }
  });

  it("plays on after it comes back, the app's own story too, and that one can still be opened", async () => {
    const back = t.worlds.restore(t.worlds.backup(t.world.id)!.bytes);
    t.play.send(back, a, { text: "Sam comes down for breakfast.", note: "" });
    await t.play.settled(back, a);
    expect(t.play.getState(back, a).messages.filter((m) => m.role === "narrator").at(-1)!.text).toContain(`Word reaches you: ${WALL}`);
    const replies = t.play.moves(back).second!.replies;
    t.play.endScene(back, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-05T08:00", weather: "" }, castIds: [] });
    await t.play.settled(back, a);
    await t.play.second.settled(back);
    expect(t.play.moves(back).second!.replies).toBeGreaterThan(replies);
    expect(await t.play.second.open(back)).toBe(b);
    expect(back.listStories().map((s) => s.id).sort()).toEqual([a, b].sort());
    expect(back.db.all("SELECT id FROM entries WHERE sealed = 1 AND story_id = ? AND removed_at IS NULL", b)).toEqual([]);
  });

  it("is restored just as well from the plain file, as backups were before and as a world's own file is", () => {
    const before = held(t.world, elsewhere);
    const older = unwrapBackup(t.worlds.backup(t.world.id)!.bytes);
    expect(text(older.subarray(0, 15))).toBe("SQLite format 3");
    expect(held(t.worlds.restore(older), elsewhere)).toEqual(before);
    expect(held(t.worlds.restore(readFileSync(join(t.dir, "worlds", `${t.world.id}.db`))), elsewhere)).toEqual(before);
  });

  it("carries a world an older Cerberus wrote", () => {
    const old = gunzipSync(readFileSync(join(import.meta.dirname, "../fixtures/older-world/world-at-data-version-3.db.gz")));
    const plain = t.worlds.restore(old);
    const wrapped = t.worlds.restore(wrapBackup(old));
    expect(held(wrapped, elsewhere)).toEqual(held(plain, elsewhere));
    expect(wrapped.listStories().length).toBeGreaterThan(0);
  });

  it("is refused in words when it is cut short, badly damaged, newer than this Cerberus, or nothing of the kind, and leaves nothing behind", () => {
    const whole = t.worlds.backup(t.world.id)!.bytes;
    const ids = t.worlds.ids();
    const damaged = Buffer.from(whole);
    damaged.fill(0x5a, 16 + 4096, 16 + 4096 * 6);
    for (const [bytes, words] of [
      [whole.subarray(0, 60), /not a Cerberus world backup/],
      [whole.subarray(0, Math.floor(whole.length / 2)), /damaged|couldn't be read/],
      [damaged, /damaged|couldn't be read/],
      [wrapBackup(Buffer.from("not a world at all, only wrapped like one. ".repeat(9))), /not a Cerberus world backup/],
      [Buffer.concat([Buffer.from("Cerberus world 7"), randomBytes(500)]), /newer version of Cerberus. Update/],
    ] as const) {
      expect(() => t.worlds.restore(bytes)).toThrow(words);
    }
    expect(t.worlds.ids()).toEqual(ids);
    // The world it was made from was never touched.
    expect(t.play.getState(t.world, a).messages.length).toBeGreaterThan(1);
  });
});

describe("a backup left in the worlds folder by hand", () => {
  it("is not taken for a world, and does not keep the others from being listed", () => {
    const t = makeTestApp();
    try {
      mkdirSync(join(t.dir, "worlds"), { recursive: true });
      const { name, bytes } = t.worlds.backup(t.world.id)!;
      writeFileSync(join(t.dir, "worlds", name), bytes);
      expect(t.worlds.summaries().map((w) => w.id)).toEqual([t.world.id]);
    } finally {
      t.cleanup();
    }
  });
});
