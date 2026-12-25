// The worlds Cerberus comes with, and the first launch that offers them.
//
// A starter world is checked here the way a player's own typing is checked
// by the app, because it goes in through the same doors. What these tests
// add is what only a shipped world has to promise: that its secrets can be
// kept, that something in it is already moving, and that the first launch
// is never put in front of someone who already has worlds.

import { mkdtempSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { AppDb } from "../../src/server/db/appdb.ts";
import { keptOf, seedStarter, starterInfo, STARTERS, type StarterWorld } from "../../src/server/db/starter.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import { Play } from "../../src/server/play.ts";
import { listCovers } from "../../src/server/rules/covers.ts";
import { findPlace, listHappenings } from "../../src/server/rules/happenings.ts";
import { listBlades, listCards } from "../../src/server/rules/heads.ts";
import { advancePlots, listPlots } from "../../src/server/rules/plots.ts";
import { listRumours } from "../../src/server/rules/rumours.ts";
import { Welcome } from "../../src/server/welcome.ts";
import { MAX_CLUES, MAX_COVERS, MAX_MATERIAL_TEXT } from "../../src/shared/rules.ts";
import { isLater, isStoryDate } from "../../src/shared/time.ts";
import type { AppState, StarterInfo, WorldDetail } from "../../src/shared/types.ts";
import { PLOT_LIMITS } from "../../src/shared/world.ts";

interface Home {
  dir: string;
  app: AppDb;
  worlds: Worlds;
  play: Play;
  cleanup(): void;
}

/** A Cerberus with no worlds at all, as a new player's PC has. */
function emptyHome(): Home {
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  process.env.CERBERUS_HEADS = "off";
  const dir = mkdtempSync(join(tmpdir(), "cerberus-starters-"));
  const app = new AppDb(join(dir, "app.db"));
  const worlds = new Worlds(join(dir, "worlds"));
  const play = new Play(app, {});
  return {
    dir,
    app,
    worlds,
    play,
    cleanup() {
      play.stopAll();
      worlds.closeAll();
      app.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

let home: Home;
beforeEach(() => {
  home = emptyHome();
});
afterEach(() => home.cleanup());

const make = (s: StarterWorld, kept: boolean): WorldDb => home.worlds.create(s.world, { seed: (w) => seedStarter(w, s, { kept }) });

const NEW = STARTERS.filter((s) => s.id !== "tallow-row");

describe("the starter worlds", () => {
  it("are three, each asked for by a name of its own, and the first is the one a fresh copy always had", () => {
    expect(STARTERS.map((s) => s.id)).toEqual(["tallow-row", "greywether", "halfway"]);
    expect(new Set(STARTERS.map((s) => s.world.name)).size).toBe(3);
  });

  it("are unlike each other: no two share a person or a place", () => {
    const seen = new Map<string, string>();
    for (const s of STARTERS) {
      for (const name of [...s.people.map((p) => p.name), ...s.places.map((p) => p.name)]) {
        expect(seen.get(name), `${name} is in both ${seen.get(name)} and ${s.world.name}`).toBeUndefined();
        seen.set(name, s.world.name);
      }
    }
  });

  it.each(STARTERS.map((s) => [s.world.name, s] as const))("%s goes in through the app's own checks, with nothing cut short", (_name, s) => {
    const world = make(s, false);
    // People and places, as written.
    expect(world.listPeople().map((p) => p.name)).toEqual(s.people.map((p) => p.name));
    expect(world.listPlaces().map((p) => p.name)).toEqual(s.places.map((p) => p.name));
    expect(world.listPeople().filter((p) => p.role === "player")).toHaveLength(1);
    // Everything else is on the page that shows it, word for word.
    const plots = listPlots(world);
    expect(plots.map((p) => p.title)).toEqual((s.plots ?? []).map((p) => p.title));
    for (const [i, p] of (s.plots ?? []).entries()) {
      expect(plots[i]!.wants).toBe(p.wants);
      expect(plots[i]!.steps.map((x) => x.what)).toEqual(p.steps.map((x) => x.what));
      expect(p.steps.length).toBeLessThanOrEqual(PLOT_LIMITS.steps);
    }
    const talk = listRumours(world.rules.open);
    expect(talk.map((r) => r.text)).toEqual((s.talk ?? []).map((t) => t.text));
    expect(talk.map((r) => r.truth)).toEqual((s.talk ?? []).map((t) => t.truth));
    const covers = listCovers(world.rules.open);
    const written = (s.hidden ?? []).flatMap((h) => h.covers);
    expect(covers.map((c) => c.truth).sort()).toEqual(written.map((c) => c.truth).sort());
    expect(covers.map((c) => c.story).sort()).toEqual(written.map((c) => c.story).sort());
    expect(covers.flatMap((c) => c.clues.map((k) => k.what)).sort()).toEqual(written.flatMap((c) => c.clues.map((k) => k.what)).sort());
    expect(covers.flatMap((c) => c.clues.map((k) => k.holds ?? "")).sort()).toEqual(written.flatMap((c) => c.clues.map((k) => k.holds ?? "")).sort());
    for (const h of s.hidden ?? []) {
      expect(h.covers.length).toBeLessThanOrEqual(MAX_COVERS);
      for (const c of h.covers) expect(c.clues.length).toBeLessThanOrEqual(MAX_CLUES);
    }
    expect(listBlades(world.rules.open).map((b) => b.text)).toEqual((s.knives ?? []).map((k) => k.text));
    expect(listCards(world.rules.open).map((c) => c.text)).toEqual((s.cards ?? []).map((c) => c.text));
    for (const text of [...(s.knives ?? []), ...(s.cards ?? [])].map((x) => x.text)) expect(text.length).toBeLessThanOrEqual(MAX_MATERIAL_TEXT);
    expect(listHappenings(world, world.rules.open).map((h) => h.what.replace(/\.$/, "")).sort()).toEqual((s.happened ?? []).map((h) => h.what).sort());
    // Shown, it keeps nothing from its player.
    expect(keptOf(world)).toBeNull();
    expect(world.rules.all.list("plot").some((e) => e.sealed)).toBe(false);
  });

  it.each(STARTERS.map((s) => [s.world.name, s] as const))("%s comes with a first story that can begin as it is offered", (_name, s) => {
    const world = make(s, false);
    const people = world.listPeople();
    const player = people.find((p) => p.name === s.suggested.playerName);
    expect(player?.role).toBe("player");
    for (const name of s.suggested.castNames) expect(people.find((p) => p.name === name)?.role, name).toBe("cast");
    expect(isStoryDate(s.suggested.scene.storyTime)).toBe(true);
    expect(s.suggested.title).not.toBe("");
    expect(s.suggested.opening).not.toBe("");
  });

  it.each(NEW.map((s) => [s.world.name, s] as const))("%s is a world with something already moving in it", (_name, s) => {
    const world = make(s, false);
    const opening = s.suggested.scene.storyTime;
    // The first story is set in a place the world knows, so the app can tell what is near it.
    expect(findPlace(world.listPlaces(), s.suggested.scene.place), s.suggested.scene.place).toBeDefined();
    // It has more than one part, or nothing in it could ever be far away.
    expect(new Set(s.places.map((p) => p.area)).size).toBeGreaterThanOrEqual(3);
    for (const p of s.places) expect(p.area, p.name).toBeTruthy();
    expect(s.plots!.length).toBeGreaterThanOrEqual(3);
    expect(s.people.length).toBeGreaterThanOrEqual(7);
    expect(s.knives!.length).toBeGreaterThanOrEqual(6);
    expect(s.cards!.filter((c) => c.luck === "good").length).toBeGreaterThanOrEqual(3);
    expect(s.cards!.filter((c) => c.luck === "bad").length).toBeGreaterThanOrEqual(3);

    // Bring every plot up to the moment the first story opens.
    const before = listHappenings(world, world.rules.open).length;
    const happened = advancePlots(world, opening);
    expect(happened).toBeGreaterThanOrEqual(4);
    const now = listHappenings(world, world.rules.open);
    expect(now.length).toBe(before + happened);
    // Nothing that has already happened is waiting for an answer: nobody is asked about a big change before their first line.
    expect(now.filter((h) => h.state !== "true")).toEqual([]);
    for (const p of listPlots(world)) {
      // Every plot has started, and every plot still has somewhere to go.
      expect(p.done, p.title).toBeGreaterThanOrEqual(1);
      expect(p.done, p.title).toBeLessThan(p.steps.length);
      expect(p.state, p.title).toBe("moving");
      // And its next step is days away, not years.
      const next = p.dates[p.done]!;
      expect(isLater(next, opening), `${p.title}: ${next}`).toBe(true);
    }
    // At least one big change is on its way.
    expect(s.plots!.flatMap((p) => p.steps).filter((x) => x.size === "big").length).toBeGreaterThanOrEqual(2);
  });

  it.each(NEW.map((s) => [s.world.name, s] as const))("%s can keep its secrets: sealed, they are on no page", (_name, s) => {
    const world = make(s, true);
    const secrets = { plots: s.plots!.length, hidden: s.hidden!.reduce((n, h) => n + h.covers.length, 0), talk: s.talk!.length };
    expect(keptOf(world)).toEqual(secrets);
    // Through the door a screen uses there is nothing.
    expect(listPlots(world)).toEqual([]);
    expect(listRumours(world.rules.open)).toEqual([]);
    expect(listCovers(world.rules.open)).toEqual([]);
    // Through the door the app decides by, it is all there.
    expect(world.rules.all.list("plot")).toHaveLength(secrets.plots);
    expect(listRumours(world.rules.all)).toHaveLength(secrets.talk);
    expect(listCovers(world.rules.all)).toHaveLength(secrets.hidden);
    expect(world.rules.all.list("plot").every((e) => e.sealed)).toBe(true);
    // What everyone knows has happened, the Knives and the chance cards are in the open either way.
    expect(listHappenings(world, world.rules.open)).toHaveLength(s.happened!.length);
    expect(listCards(world.rules.open)).toHaveLength(s.cards!.length);
    // A Knife that would give a secret away is worded so that it does not.
    expect(listBlades(world.rules.open).map((b) => b.text)).toEqual(s.knives!.map((k) => k.kept ?? k.text));
    expect(s.knives!.some((k) => k.kept), "at least one Knife has a wording for a world that keeps its secrets").toBe(true);
    for (const k of s.knives!) if (k.kept) expect(k.kept.length).toBeLessThanOrEqual(MAX_MATERIAL_TEXT);
    // A sealed plot still moves, and what it does stays sealed.
    expect(advancePlots(world, s.suggested.scene.storyTime)).toBeGreaterThanOrEqual(4);
    expect(listHappenings(world, world.rules.open)).toHaveLength(s.happened!.length);
    expect(listHappenings(world, world.rules.all).length).toBeGreaterThan(s.happened!.length);
  });

  it.each(NEW.flatMap((s) => [true, false].map((kept) => [s.world.name, kept ? "kept" : "shown", s, kept] as const)))(
    "%s, its secrets %s: the first story begins and the narrator answers",
    async (_name, _how, s, kept) => {
      const world = make(s, kept);
      home.app.setNarrator({ ...home.app.getNarrator(), connectionId: home.app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false }).id });
      const id = (name: string): number => world.listPeople().find((p) => p.name === name)!.id;
      const storyId = home.play.createStory(world, {
        title: s.suggested.title,
        playerId: id(s.suggested.playerName),
        scene: s.suggested.scene,
        castIds: s.suggested.castNames.map(id),
        opening: s.suggested.opening,
      });
      await home.play.settled(world, storyId);
      const state = home.play.getState(world, storyId);
      expect(state.messages.filter((m) => m.role === "narrator")).toHaveLength(1);
      expect(state.messages.find((m) => m.role === "narrator")?.text).not.toBe("");
      // By the first reply, what was already moving close by has moved.
      const near = world.rules.all.list<{ plotId?: number }>("happening").filter((e) => e.body.plotId !== undefined);
      expect(near.length).toBeGreaterThanOrEqual(2);
      expect(near.every((e) => e.sealed === kept)).toBe(true);
    },
  );
});

describe("asking the server for a starter world", () => {
  let api: Hono;
  beforeEach(() => {
    api = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test" });
  });

  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T; text: string }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, json: JSON.parse(text) as T, text };
  }

  /** Every sentence of a starter that a player who keeps its secrets must not be shown. */
  const secretsOf = (s: StarterWorld): string[] => [
    ...(s.plots ?? []).flatMap((p) => [p.wants, ...p.steps.map((x) => x.what)]),
    ...(s.talk ?? []).map((t) => t.truth),
    ...(s.hidden ?? []).flatMap((h) => h.covers.flatMap((c) => [c.truth, c.story, ...c.clues.flatMap((k) => [k.what, k.holds ?? ""])])),
  ].filter(Boolean);

  it("lists the three, and gives nothing away while doing it", async () => {
    const { json, text } = await call<{ starters: StarterInfo[] }>("GET", "/api/starters");
    expect(json.starters.map((s) => s.id)).toEqual(["tallow-row", "greywether", "halfway"]);
    expect(json.starters.map((s) => s.secrets)).toEqual([false, true, true]);
    expect(json.starters[1]).toMatchObject({ name: "Greywether", people: 8, plots: 4, story: "Before the snow" });
    for (const s of STARTERS) {
      expect(starterInfo(s).line).toBe(s.line);
      for (const secret of secretsOf(s)) expect(text.includes(secret), secret).toBe(false);
    }
  });

  it("makes the one asked for, with its secrets kept or shown", async () => {
    const kept = await call<WorldDetail>("POST", "/api/worlds", { starter: "greywether", kept: true });
    expect(kept.status).toBe(200);
    expect(kept.json.name).toBe("Greywether");
    expect(kept.json.kept).toEqual({ plots: 4, hidden: 3, talk: 4 });
    expect(kept.json.suggestedStory?.title).toBe("Before the snow");
    const shown = await call<WorldDetail>("POST", "/api/worlds", { starter: "halfway" });
    expect(shown.json.name).toBe("Halfway");
    expect(shown.json.kept).toBeNull();

    // No page of the kept world holds a word of what it keeps.
    const greywether = STARTERS[1]!;
    const pages = await Promise.all(
      ["", "/moves", "/rumours", "/covers", "/material"].map((page) => call<unknown>("GET", `/api/worlds/${kept.json.id}${page}`)),
    );
    for (const page of pages) {
      expect(page.status).toBe(200);
      for (const secret of secretsOf(greywether)) expect(page.text.includes(secret), secret).toBe(false);
    }
    // The shown one has its plots on the page that lists them.
    const moves = await call<{ plots: { title: string }[] }>("GET", `/api/worlds/${shown.json.id}/moves`);
    expect(moves.json.plots.map((p) => p.title)).toEqual(["The sale", "Splice Nine", "The quiet car", "Whose Cable"]);
  });

  it("still makes Tallow Row when asked the old way, and an empty world when given a name", async () => {
    const old = await call<WorldDetail>("POST", "/api/worlds", { starter: true });
    expect(old.json.name).toBe("Tallow Row");
    expect(old.json.people).toHaveLength(5);
    expect(old.json.kept).toBeNull();
    const own = await call<WorldDetail>("POST", "/api/worlds", { name: "Mine", premise: "", style: "" });
    expect(own.json.people).toEqual([]);
  });

  it("says so when asked for a starter it does not have, and leaves nothing behind", async () => {
    const res = await call<{ error: string }>("POST", "/api/worlds", { starter: "atlantis" });
    expect(res.status).toBe(404);
    expect(res.json.error).toBe("Cerberus has no starter world of that name.");
    expect(home.worlds.ids()).toEqual([]);
  });

  it("leaves no half-made world behind when a starter cannot be put in", () => {
    const broken: StarterWorld = { ...STARTERS[1]!, knives: [{ who: "Nobody At All", text: "x" }] };
    expect(() => make(broken, false)).toThrow(/Nobody At All/);
    expect(home.worlds.ids()).toEqual([]);
  });
});

describe("the first launch", () => {
  const stateOf = async (api: Hono): Promise<AppState> => (await (await api.request("http://localhost/api/state", { headers: { host: "localhost:42070" } })).json()) as AppState;
  const post = (api: Hono, path: string, body: unknown = {}): Promise<Response> =>
    Promise.resolve(api.request(`http://localhost${path}`, { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: JSON.stringify(body) }));

  it("waits on a PC that has never had a world, and makes nothing until a world is picked", async () => {
    const welcome = new Welcome(home.app, home.worlds);
    welcome.atStart();
    expect(home.worlds.ids()).toEqual([]);
    const api = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test", welcome });
    expect((await stateOf(api)).firstLaunch).toBe(true);

    expect((await post(api, "/api/worlds", { starter: "halfway", kept: true })).status).toBe(200);
    expect((await stateOf(api)).firstLaunch).toBe(false);
    expect(home.worlds.ids()).toHaveLength(1);
  });

  it("is never shown to someone who already has worlds, even after every world of theirs is gone", async () => {
    // Somebody who played before this existed: a world, and nothing written down about any first launch.
    const world = home.worlds.create({ name: "An old world", premise: "", style: "" });
    const welcome = new Welcome(home.app, home.worlds);
    welcome.atStart();
    expect(home.worlds.ids()).toHaveLength(1);
    const api = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test", welcome });
    expect((await stateOf(api)).firstLaunch).toBe(false);

    // The world's file is taken away by hand, and Cerberus is started again.
    home.worlds.closeAll();
    unlinkSync(join(home.dir, "worlds", `${world.id}.db`));
    const again = new Worlds(join(home.dir, "worlds"));
    try {
      const later = new Welcome(home.app, again);
      later.atStart();
      expect(later.waiting()).toBe(false);
      // As it always was: with no worlds, the small starter world is made.
      expect(again.summaries().map((w) => w.name)).toEqual(["Tallow Row"]);
    } finally {
      again.closeAll();
    }
  });

  it("is never shown to someone whose worlds were all deleted and can still be put back", async () => {
    // Played before this existed, deleted every world from the screen, and only then got this version.
    const world = home.worlds.create({ name: "An old world", premise: "", style: "" });
    expect(home.worlds.delete(world.id)).toBe(true);
    expect(home.worlds.ids()).toEqual([]);

    const welcome = new Welcome(home.app, home.worlds);
    welcome.atStart();
    expect(welcome.waiting()).toBe(false);
    const api = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test", welcome });
    expect((await stateOf(api)).firstLaunch).toBe(false);
    // As it was before: with nothing on the list, the small starter world is made, and the deleted one still waits.
    expect(home.worlds.summaries().map((w) => w.name)).toEqual(["Tallow Row"]);
    expect(home.worlds.deleted().map((w) => w.name)).toEqual(["An old world"]);
  });

  it("can be skipped, which leaves the PC as a fresh copy always was", async () => {
    const welcome = new Welcome(home.app, home.worlds);
    welcome.atStart();
    const api = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test", welcome });
    const res = await post(api, "/api/welcome/skip");
    expect(res.status).toBe(200);
    expect(((await res.json()) as AppState).firstLaunch).toBe(false);
    expect(home.worlds.summaries().map((w) => w.name)).toEqual(["Tallow Row"]);
    // Skipping twice makes no second world.
    await post(api, "/api/welcome/skip");
    expect(home.worlds.ids()).toHaveLength(1);
  });

  it("is over once a world is restored from a backup", async () => {
    const other = emptyHome();
    try {
      const backup = other.worlds.backup(other.worlds.create({ name: "Kept safe", premise: "", style: "" }).id)!;
      const welcome = new Welcome(home.app, home.worlds);
      welcome.atStart();
      const api = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test", welcome });
      expect((await stateOf(api)).firstLaunch).toBe(true);
      const res = await api.request("http://localhost/api/worlds/restore", { method: "POST", headers: { host: "localhost:42070", "content-type": "application/octet-stream" }, body: backup.bytes as Uint8Array<ArrayBuffer> });
      expect(res.status).toBe(200);
      expect((await stateOf(api)).firstLaunch).toBe(false);
    } finally {
      other.cleanup();
    }
  });

  it("can be switched off, for tests and tools: a fresh copy then starts with Tallow Row and nothing waits", () => {
    const welcome = new Welcome(home.app, home.worlds, false);
    welcome.atStart();
    expect(home.worlds.summaries().map((w) => w.name)).toEqual(["Tallow Row"]);
    expect(welcome.waiting()).toBe(false);
  });

  it("is never offered through the door for other devices, and cannot be skipped from there", async () => {
    const welcome = new Welcome(home.app, home.worlds);
    welcome.atStart();
    expect(welcome.waiting()).toBe(true);
    const { Remote } = await import("../../src/server/remote/remote.ts");
    const outside = createApp({ app: home.app, worlds: home.worlds, play: home.play, version: "test", welcome, door: "outside", remote: new Remote(home.app) });
    // Nobody is signed in, so the outside door answers nothing at all; the rule is read from the code that builds the state.
    const res = await outside.request("http://localhost/api/welcome/skip", { method: "POST", headers: { host: "localhost:42071" } });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(home.worlds.ids()).toEqual([]);
    expect(welcome.waiting()).toBe(true);
  });
});
