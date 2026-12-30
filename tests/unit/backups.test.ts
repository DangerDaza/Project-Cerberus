// The backups that make themselves: when one is made, which stay, the second
// place, and bringing one back.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { AT_LEAST_MS, Backups, QUIET_MS, whichStay } from "../../src/server/backups.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const MINUTE = 60_000;
let t: TestApp;
let clock: number;
let busy: boolean;
let place: string;
let backups: Backups;

const make = (): Backups => new Backups({ app: t.app, worlds: t.worlds, dataDir: t.dir, busy: () => busy, now: () => clock });
beforeEach(() => {
  t = makeTestApp();
  clock = Date.UTC(2026, 0, 5, 12);
  busy = false;
  place = mkdtempSync(join(tmpdir(), "cerberus-second-"));
  backups = make();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await backups.stop();
  vi.restoreAllMocks();
  t.cleanup();
  rmSync(place, { recursive: true, force: true });
});

const copies = (id = t.world.id): string[] => {
  const folder = join(t.dir, "backups", id);
  return existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".cerberus")).sort() : [];
};
const play = (): void => t.world.setMeta("premise", `Changed at ${clock}`);
const pass = (ms: number): void => {
  for (let left = ms; left > 0; left -= MINUTE) {
    clock += MINUTE;
    backups.tick();
  }
};
/** Every backup file under the second place, by its own name. */
const second = (): string[] => readdirSync(place, { recursive: true }).map(String).filter((f) => f.endsWith(".cerberus")).map((f) => f.split(/[\\/]/).at(-1)!).sort();

describe("backups that make themselves", () => {
  it("copies a world never copied soon after the start, and an unchanged one never again", () => {
    backups.tick();
    expect(copies()).toHaveLength(1);
    pass(2 * AT_LEAST_MS);
    expect(copies()).toHaveLength(1);
    // Nor at the next start.
    clock += MINUTE;
    backups = make();
    backups.tick();
    expect(copies()).toHaveLength(1);
  });

  it("copies what was changed before a start that had no time for it", () => {
    backups.tick();
    play();
    clock += MINUTE;
    backups = make();
    backups.tick();
    expect(copies()).toHaveLength(2);
  });

  it("waits until play has gone quiet", () => {
    backups.tick();
    play();
    pass(QUIET_MS - MINUTE);
    expect(copies()).toHaveLength(1);
    pass(2 * MINUTE);
    expect(copies()).toHaveLength(2);
  });

  it("copies about once an hour while play goes on, and never while something is being written", () => {
    backups.tick();
    for (let i = 0; i < 65; i++) {
      play();
      pass(MINUTE);
    }
    expect(copies()).toHaveLength(2);
    busy = true;
    play();
    pass(2 * AT_LEAST_MS);
    expect(copies()).toHaveLength(2);
    busy = false;
    pass(MINUTE);
    expect(copies()).toHaveLength(3);
  });

  it("says what went wrong, and tries again later", () => {
    const broken = vi.spyOn(t.worlds, "backup").mockImplementation(() => {
      throw new Error("The disk is full.");
    });
    pass(5 * MINUTE);
    expect(broken).toHaveBeenCalledTimes(1);
    expect(backups.info().worlds[0]!.problem).toBe("The disk is full.");
    broken.mockRestore();
    pass(QUIET_MS);
    expect(copies()).toHaveLength(1);
    expect(backups.info().worlds[0]!.problem).toBe("");
  });

  it("keeps the newest three, one a day for a week and one a week for a month", () => {
    const files: string[] = [];
    let kept: string[] = [];
    for (let hour = 0; hour < 24 * 60; hour++) {
      const f = `${new Date(Date.UTC(2026, 0, 1, hour)).toISOString().slice(0, 19).replaceAll(":", "")}Z.cerberus`;
      files.push(f);
      kept = [...kept, f];
      const stay = whichStay(kept);
      kept = kept.filter((x) => stay.has(x));
    }
    expect(kept.slice(-3)).toEqual(files.slice(-3));
    expect(new Set(kept.map((f) => f.slice(0, 10))).size).toBeGreaterThanOrEqual(9);
    expect(kept.length).toBeLessThanOrEqual(15);
    // The oldest is about three weeks back, whatever was thrown away on the way there.
    const oldest = Date.parse(kept[0]!.slice(0, 10));
    expect((Date.UTC(2026, 2, 1) - oldest) / 86_400_000).toBeGreaterThan(20);
  });

  it("brings one back as a new world, with what was in it", () => {
    t.world.setMeta("premise", "As it was.");
    backups.tick();
    play();
    const back = backups.bringBack(t.world.id, copies()[0]!);
    expect(back.id).not.toBe(t.world.id);
    expect(back.getMeta("premise")).toBe("As it was.");
    expect(() => backups.bringBack("..", copies()[0]!)).toThrow();
    expect(() => backups.bringBack(t.world.id, "../../settings.graph")).toThrow();
  });
});

describe("the second place", () => {
  it("gets the same copies, also those made before it was picked", async () => {
    backups.tick();
    const info = await backups.choose(place);
    expect(info.second).toEqual({ folder: place, problem: "" });
    expect(second()).toEqual(copies());
    play();
    clock += MINUTE;
    await backups.all();
    expect(copies()).toHaveLength(2);
    expect(second()).toEqual(copies());
  });

  it("never stops the copy here when it is missing, is not made up, and catches up when it is back", async () => {
    await backups.choose(place);
    renameSync(place, `${place}-away`);
    const info = await backups.all();
    expect(copies()).toHaveLength(1);
    expect(info.second.problem).toContain("can't be found");
    expect(existsSync(place)).toBe(false);
    renameSync(`${place}-away`, place);
    backups.tick();
    await backups.stop();
    expect(second()).toEqual(copies());
    expect(backups.info().second.problem).toBe("");
  });

  it("refuses a folder that isn't there, half an address, and the folder the worlds are in", async () => {
    await expect(backups.choose(join(place, "nowhere"))).rejects.toThrow("no such folder");
    await expect(backups.choose("Backups")).rejects.toThrow("whole address");
    await expect(backups.choose(join(t.dir, "graph"))).rejects.toThrow("already");
    expect(backups.info().second.folder).toBe("");
  });
});

describe("a world that is deleted", () => {
  it("can still be brought back from its copies, and for good takes them along in both places", async () => {
    await backups.choose(place);
    await backups.all();
    const { id } = t.world;
    const app = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", backups: { backups, dataDir: t.dir } });
    const ask = (method: string, path: string): Promise<Response> => Promise.resolve(app.request(`http://localhost${path}`, { method, headers: { host: "localhost:42070" } }));
    expect((await ask("DELETE", `/api/worlds/${id}`)).status).toBe(200);
    expect(backups.info().worlds).toMatchObject([{ id, here: false }]);
    const file = copies()[0]!;
    const back = await ask("POST", `/api/backups/${id}/${file}/restore`);
    expect(back.status).toBe(200);
    // Something of the player's own beside them stays.
    const mine = join(place, "my own.txt");
    mkdirSync(join(place, "photos"));
    renameSync(join(t.dir, "backups", id, "about.json"), mine);
    expect((await ask("DELETE", `/api/deleted-worlds/${id}`)).status).toBe(200);
    expect(copies(id)).toEqual([]);
    expect(second()).toEqual([]);
    expect(readFileSync(mine, "utf8")).toContain("hash");
  });
});
