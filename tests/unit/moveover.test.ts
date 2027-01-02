// Worlds from before the graph. They have to come over whole, and the files
// they come from have to stay exactly as they are, so that the Cerberus from
// before can go on being played as if nothing had happened.
//
// The world in tests/fixtures/before-the-graph was written by the last version
// that kept worlds in SQLite, playing a made-up story with the stand-in: two
// scenes, a second version, Undo, a note put right by hand, lorebooks and
// lines under them, pictures, fingerprints, and a sealed story the app played
// by itself. Beside it is what that version itself showed of it.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { WORLD_MIGRATIONS } from "../../src/server/db/oldworld.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { recordsIn } from "../helpers/held.ts";
import { asWrittenBy } from "../helpers/older.ts";

const fixture = (name: string): URL => new URL(`../fixtures/before-the-graph/${name}`, import.meta.url);
const SAVED = gunzipSync(readFileSync(fixture("world-before-the-graph.db.gz")));
const { worldId, storyId, shown } = JSON.parse(readFileSync(fixture("as-it-was-shown.json"), "utf8")) as { worldId: string; storyId: number; shown: Record<string, unknown> };

let dir: string;
let old: string;
let made: Worlds[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-over-"));
  old = join(dir, "worlds");
  made = [];
  mkdirSync(old);
  writeFileSync(join(old, `${worldId}.db`), SAVED);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  for (const w of made) w.closeAll();
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** Cerberus starting on this data. */
function start(): Worlds {
  for (const w of made) w.closeAll();
  const worlds = new Worlds(join(dir, "graph"), old);
  made.push(worlds);
  return worlds;
}

/** Every file of the old folder: its name, what is in it and when it was last changed. */
function asLeft(folder = old): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, e.name);
    if (e.isDirectory()) Object.assign(out, asLeft(path));
    else out[path] = `${createHash("sha256").update(readFileSync(path)).digest("hex")} ${statSync(path).mtimeMs}`;
  }
  return out;
}

/** How the heads count changed in Hv1 to Hv6: these numbers went with the old way of counting. */
const GONE = /\.heads\.(tuning\.(evilAt|chaosChance|chaosCooldown|rest)|average|resting|evil\.(points|gained)|chaos\.(lastRoll|coolScenes)): was .*, is undefined$/;

/** Recap has no switch any more (Fl5): a story that had it off is now told where it was left. */
const ALWAYS_NOW = /\.leftOff: was null, is \{/;

/** What was shown before and is not shown the same now. Anything new beside it is fine. */
function differences(before: unknown, now: unknown, path: string): string[] {
  if (before === null || typeof before !== "object") return JSON.stringify(before) === JSON.stringify(now) ? [] : [`${path}: was ${JSON.stringify(before)}, is ${JSON.stringify(now)}`];
  if (now === null || typeof now !== "object") return [`${path}: was there, is ${JSON.stringify(now)}`];
  if (Array.isArray(before) && (now as unknown[]).length !== before.length) return [`${path}: held ${before.length}, holds ${(now as unknown[]).length}`];
  return Object.entries(before).flatMap(([key, value]) => differences(value, (now as Record<string, unknown>)[key], `${path}.${key}`));
}

describe("a world from before the graph", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());

  it("shows everything it showed before, and plays on, while its old file stays as it was", async () => {
    const left = asLeft();
    const worlds = start();
    expect(worlds.ids()).toEqual([worldId]);
    const api = createApp({ app: t.app, worlds, play: t.play, version: "test" });
    // Search by meaning was on when it was shown. That is a setting of the app's and not in the world.
    t.app.setMeaning({ ...t.app.getMeaning(), enabled: true });
    for (const [path, before] of Object.entries(shown)) {
      const res = await api.request(path);
      expect(res.status, path).toBe(200);
      expect(differences(before, await res.json(), path).filter((d) => !GONE.test(d) && !ALWAYS_NOW.test(d))).toEqual([]);
    }
    const world = worlds.get(worldId)!;
    const lines = t.play.getState(world, storyId).messages.length;
    t.play.send(world, storyId, { text: "I bolt the door.", note: "" });
    await t.play.settled(world, storyId);
    expect(t.play.getState(world, storyId).messages.length).toBeGreaterThan(lines);
    worlds.closeAll();
    expect(asLeft()).toEqual(left);
  });

  it("holds every line of every table, sealed ones scrambled as they were", () => {
    const world = start().get(worldId)!;
    const db = new DatabaseSync(join(old, `${worldId}.db`), { readOnly: true });
    const count = (table: string): number => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const of = { people: "Person", person_pictures: "PersonPicture", places: "Place", stories: "Story", scenes: "Scene", turns: "Turn", messages: "Message", variants: "Variant", note_runs: "NoteRun", facts: "Fact", entries: "Entry", lore_books: "LoreBook", lore_entries: "LoreEntry", lore_told: "LoreTold", lore_since: "LoreSince", fact_meaning: "FactMeaning", lore_meaning: "LoreMeaning", scene_pictures: "ScenePicture" } as const;
    for (const [table, label] of Object.entries(of)) {
      expect(count(table), table).toBeGreaterThan(0);
      expect(world.db.things(label), table).toHaveLength(count(table));
    }
    for (const [table, link] of [["scene_cast", "IN_SCENE"], ["fact_people", "ABOUT"], ["fact_knowers", "KNOWS"]] as const) {
      expect(world.db.get<{ n: number }>(`MATCH ()-[r:${link}]->() RETURN count(*) AS n`)!.n, table).toBe(count(table));
    }
    const bodies = db.prepare("SELECT id, body FROM entries ORDER BY id").all().map((r) => ({ ...r }));
    expect(world.db.all("MATCH (n:Entry) RETURN n.id AS id, n.body AS body ORDER BY id")).toEqual(bodies);
    expect(bodies.some((r) => String((r as { body: string }).body).startsWith("s1:"))).toBe(true);
    const picture = db.prepare("SELECT bytes FROM person_pictures").get() as { bytes: Uint8Array };
    const whose = world.listPeople().find((p) => p.picture)!;
    expect(Buffer.from(world.getPicture(whose.id)!.bytes).equals(Buffer.from(picture.bytes))).toBe(true);
    db.close();
  });

  it("comes over from every earlier way worlds were kept", async () => {
    for (let version = 3; version < WORLD_MIGRATIONS.length; version++) {
      const file = join(dir, `at-${version}.db`);
      writeFileSync(file, SAVED);
      asWrittenBy(file, version);
      const world = t.worlds.restore(readFileSync(file));
      const story = world.listStories().find((s) => s.id === storyId)!;
      expect(t.play.getState(world, story.id).messages.length, `data version ${version}`).toBeGreaterThan(8);
    }
    // One world after another, from every layout there was: slow on a slow machine.
  }, 60_000);
});

describe("starting again", () => {
  it("brings nothing over twice, not even a world deleted here since", () => {
    let worlds = start();
    worlds.get(worldId)!.renameStory(storyId, "Played on here");
    worlds = start();
    expect(worlds.ids()).toEqual([worldId]);
    expect(worlds.get(worldId)!.getStory(storyId)!.title).toBe("Played on here");
    worlds.delete(worldId);
    worlds.deleteForGood(worldId);
    const left = asLeft();
    expect(start().ids()).toEqual([]);
    expect(asLeft()).toEqual(left);
  });

  it("takes no notice of an old file that was only touched", () => {
    start();
    utimesSync(join(old, `${worldId}.db`), new Date(), new Date(Date.now() + 5000));
    expect(start().ids()).toEqual([worldId]);
  });

  it("brings a world that was played on the old way in beside the one here, and writes over neither", () => {
    const here = recordsIn(start().get(worldId)!);
    const db = new DatabaseSync(join(old, `${worldId}.db`));
    db.exec("UPDATE stories SET title = 'Played on the old way' WHERE sealed = 0");
    db.close();
    const worlds = start();
    expect(worlds.ids()).toHaveLength(2);
    expect(recordsIn(worlds.get(worldId)!)).toEqual(here);
    const other = worlds.get(worlds.ids().find((id) => id !== worldId)!)!;
    expect(other.getMeta("id")).toBe(other.id);
    expect(other.getWorldInput().name).toMatch(/ \(played on since\)$/);
    expect(other.getStory(storyId)!.title).toBe("Played on the old way");
    // And only once.
    expect(start().ids()).toHaveLength(2);
  });

  it("goes on when a world cannot come, says so, and brings it once it can", () => {
    const broken = Buffer.from(SAVED);
    broken.fill(0x5a, 4096, 4096 * 8);
    writeFileSync(join(old, "broken-0001.db"), broken);
    const newer = join(old, "newer-0001.db");
    writeFileSync(newer, SAVED);
    const db = new DatabaseSync(newer);
    db.exec(`PRAGMA user_version = ${WORLD_MIGRATIONS.length + 1}`);
    db.close();
    const left = asLeft();
    const worlds = start();
    expect(worlds.ids()).toEqual([worldId]);
    expect(worlds.notBrought.map((n) => n.id).sort()).toEqual(["broken-0001", "newer-0001"]);
    expect(readdirSync(join(dir, "graph")).filter((f) => f.startsWith("incoming"))).toEqual([]);
    expect(asLeft()).toEqual(left);
    writeFileSync(join(old, "broken-0001.db"), SAVED);
    expect(start().ids()).toEqual(["broken-0001", worldId].sort());
  });

  it("refuses a world with a table it has never heard of, and does not drop it without a word", () => {
    const db = new DatabaseSync(join(old, `${worldId}.db`));
    db.exec("CREATE TABLE something_new (id INTEGER PRIMARY KEY)");
    db.close();
    const worlds = start();
    expect(worlds.ids()).toEqual([]);
    expect(worlds.notBrought[0]!.why).toContain("something_new");
  });

  it("finishes nothing in the old folder: a save that was cut off there is taken back only in the copy", () => {
    // A journal beside the file, as a stop in the middle of a save leaves it.
    const file = join(old, `${worldId}.db`);
    const db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = DELETE; PRAGMA cache_size = 1; PRAGMA cache_spill = 1; BEGIN IMMEDIATE");
    db.exec("UPDATE variants SET prompt = prompt || prompt; UPDATE messages SET text = 'half saved'");
    const halfway = { file: readFileSync(file), journal: readFileSync(`${file}-journal`) };
    db.exec("ROLLBACK");
    db.close();
    writeFileSync(file, halfway.file);
    writeFileSync(`${file}-journal`, halfway.journal);
    expect(halfway.file.equals(SAVED)).toBe(false);
    const left = asLeft();
    const world = start().get(worldId)!;
    expect(world.listMessages(storyId).some((m) => m.text === "half saved")).toBe(false);
    expect(world.listMessages(storyId).length).toBeGreaterThan(8);
    expect(asLeft()).toEqual(left);
  });

  it("brings the worlds that were deleted and can still be put back", () => {
    mkdirSync(join(old, "deleted"));
    writeFileSync(join(old, "deleted", "gone-0001.db"), SAVED);
    const left = asLeft();
    const worlds = start();
    expect(worlds.ids()).toEqual([worldId]);
    expect(worlds.deleted().map((d) => d.id)).toEqual(["gone-0001"]);
    expect(worlds.putBack("gone-0001")!.listStories()).toHaveLength(1);
    expect(existsSync(join(old, "deleted", "gone-0001.db"))).toBe(true);
    expect(start().deleted()).toEqual([]);
    expect(asLeft()).toEqual(left);
  });
});
