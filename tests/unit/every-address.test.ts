// Every address that answers a read, tried at both doors.
//
// Each part of the app adds its own addresses, and each is tested by the
// part that added it. What no part can promise by itself is that nobody
// else's address hands out what it keeps back. So this file takes the list of
// addresses from the app itself, asks every one of them that only reads, at
// the PC's door and as a signed-in phone, and looks through each answer for
// three things that must never come out:
//
//   - what a world keeps from its player (a starter world made with its
//     secrets kept: its plots, what people hide, what is being said);
//   - anything of a story nobody may read yet (the one the app plays by
//     itself);
//   - a saved key, and from another device where a connection points.
//
// An address added later is tried too, without anyone having to remember.
//
// One address is left out on purpose and named below: a world's backup is
// the world's whole file, and holds all of it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { LoginResult } from "../../src/shared/remote.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { seedStarter, STARTERS } from "../../src/server/db/starter.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const LIGHT = { n: 1024, r: 8, p: 1 };
const PASSWORD = "gravel-otter-seventeen-lamps";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const TUNNEL_HOST = "calm-river-example.trycloudflare.com";
const KEY = "not-a-real-key-KEYTAILQ7XW";
const POINTS_AT = "http://canary-address.invalid:42068";

/** Addresses that are not asked, each for a reason. */
const LEFT_OUT: Record<string, string> = {
  // It never ends: it is the stream of a reply being written.
  "/api/worlds/:world/stories/:story/stream": "a stream",
  // The whole world file, sealed things and all (decision C86, and the first review's open question).
  "/api/worlds/:world/backup": "the world's whole file",
  // Asks the voice service itself, over the network.
  "/api/voices/services/:id/voices": "asks a service",
  // Asks ComfyUI itself, over the network.
  "/api/pictures/files": "asks a service",
  // Asks the connection itself, over the network.
  "/api/connections/:id/models": "asks a service",
};

let t: TestApp;
let remote: Remote;
let local: Hono;
let outside: Hono;
let cookie = "";

beforeEach(async () => {
  t = makeTestApp();
  remote = new Remote(t.app, { cost: LIGHT });
  await remote.setPassword(PASSWORD);
  await remote.turn(true);
  // A connection with a key and an address, and the stand-in as the narrator.
  t.app.createConnection({ name: "My key", kind: "openai", baseUrl: POINTS_AT, apiKey: KEY, defaultModel: "", refusalFallback: false });
  t.connect({});
  local = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote });
  outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
  const res = await outside.request("http://localhost/api/login", {
    method: "POST",
    headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": PHONE, "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  expect((await res.json()) as LoginResult).toEqual({ ok: true });
  cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
});
afterEach(() => t.cleanup());

const atPc = async (path: string): Promise<{ status: number; text: string }> => {
  const res = await local.request(`http://localhost${path}`, { headers: { host: "localhost:42070" } });
  return { status: res.status, text: await res.text() };
};
const atPhone = async (path: string): Promise<{ status: number; text: string }> => {
  const res = await outside.request(`http://localhost${path}`, {
    headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": PHONE, cookie },
  });
  return { status: res.status, text: await res.text() };
};

/** Every address that only reads, as the app itself lists them. */
function readAddresses(): string[] {
  const seen = new Set<string>();
  for (const r of local.routes) if (r.method === "GET" && r.path.startsWith("/api/") && !(r.path in LEFT_OUT)) seen.add(r.path);
  return [...seen].sort();
}

/**
 * The real addresses one listed address stands for in a world: the world's and
 * the story's own numbers, each reply's own version, and for every other
 * number in it the first few there can be.
 */
function filled(path: string, world: WorldDb, storyId: number, state: PlayState): string[] {
  const base = path.replace(":world", world.id).replace(":story", String(storyId));
  if (!base.includes(":")) return [base];
  if (base.includes(":message") && base.includes(":version")) {
    return state.messages.filter((m) => m.variant).map((m) => base.replace(":message", String(m.id)).replace(":version", String(m.variant!.id)));
  }
  const out: string[] = [];
  for (let k = 1; k <= 30; k++) out.push(base.replace(/:[a-zA-Z]+/g, String(k)));
  return out;
}

/** Every stretch of words in something saved, long enough to be telling. */
function wordsIn(value: unknown, out: Set<string>): void {
  if (typeof value === "string") {
    const s = value.trim();
    if (s.length >= 25) out.add(s);
  } else if (Array.isArray(value)) for (const v of value) wordsIn(v, out);
  else if (value !== null && typeof value === "object") for (const v of Object.values(value)) wordsIn(v, out);
}

/** How an answer would carry some words: as they are, or as JSON writes them. */
const carries = (text: string, words: string): boolean => text.includes(words) || text.includes(JSON.stringify(words).slice(1, -1));

interface Asked {
  tried: number;
  answered: number;
  found: string[];
}

/** Ask every reading address of a world at both doors, and say where any of the words came out. */
async function askAll(world: WorldDb, storyId: number, secrets: readonly string[]): Promise<Asked> {
  const state = t.play.getState(world, storyId);
  const asked: Asked = { tried: 0, answered: 0, found: [] };
  for (const path of readAddresses()) {
    for (const real of filled(path, world, storyId, state)) {
      for (const [door, ask] of [
        ["the PC", atPc],
        ["a phone", atPhone],
      ] as const) {
        const res = await ask(real);
        asked.tried += 1;
        if (res.status === 200) asked.answered += 1;
        for (const s of secrets) if (carries(res.text, s)) asked.found.push(`${door}, ${path}: ${s.slice(0, 60)}`);
        if (res.text.includes(KEY) || res.text.includes("KEYTAIL")) asked.found.push(`${door}, ${path}: the key`);
        if (door === "a phone" && res.text.includes("canary-address")) asked.found.push(`${door}, ${path}: where the connection points`);
      }
    }
  }
  return asked;
}

describe("every address that answers a read", () => {
  it("is on the list this file asks, apart from the four it names", () => {
    const all = new Set<string>();
    for (const r of local.routes) if (r.method === "GET" && r.path.startsWith("/api/")) all.add(r.path);
    expect(all.size).toBeGreaterThanOrEqual(45);
    for (const path of Object.keys(LEFT_OUT)) expect(all.has(path), path).toBe(true);
    expect(readAddresses().length).toBe(all.size - Object.keys(LEFT_OUT).length);
  });

  /** Every address there is, whatever it does, with a number put where one belongs. */
  function everyAddress(storyId: number): { method: string; real: string; path: string }[] {
    const seen = new Map<string, { method: string; real: string; path: string }>();
    for (const r of local.routes) {
      if (r.method === "ALL" || !r.path.startsWith("/api/") || r.path.endsWith("/stream")) continue;
      const real = r.path.replace(":world", t.world.id).replace(":story", String(storyId)).replace(/:[a-zA-Z]+/g, "1");
      seen.set(`${r.method} ${r.path}`, { method: r.method, real, path: r.path });
    }
    return [...seen.values()];
  }

  it("tells a device that is not signed in nothing but to sign in, whatever it asks for", async () => {
    const storyId = await startStory(t);
    const before = JSON.stringify(t.play.getState(t.world, storyId));
    const all = everyAddress(storyId);
    expect(all.length).toBeGreaterThan(180);
    const open = new Set(["GET /api/door", "POST /api/login", "POST /api/logout"]);
    for (const { method, real, path } of all) {
      if (open.has(`${method} ${path}`)) continue;
      const res = await outside.request(`http://localhost${real}`, {
        method,
        headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": PHONE, ...(method === "GET" ? {} : { "content-type": "application/json" }) },
        body: method === "GET" ? undefined : "{}",
      });
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(await res.json(), `${method} ${path}`).toEqual({ error: "Sign in to go on.", signIn: true });
    }
    // And nothing was done on the way.
    expect(t.worlds.ids()).toEqual([t.world.id]);
    expect(JSON.stringify(t.play.getState(t.world, storyId))).toBe(before);
  });

  it("turns away a page from another site at every address, at the PC and in a browser that is signed in", async () => {
    const storyId = await startStory(t);
    const before = JSON.stringify(t.play.getState(t.world, storyId));
    for (const { method, real, path } of everyAddress(storyId)) {
      const body = method === "GET" ? undefined : "{}";
      const type: Record<string, string> = method === "GET" ? {} : { "content-type": "application/json" };
      const pc = await local.request(`http://localhost${real}`, { method, headers: { host: "localhost:42070", origin: "https://elsewhere.example", "sec-fetch-site": "cross-site", ...type }, body });
      expect(pc.status, `the PC, ${method} ${path}`).toBe(403);
      const phone = await outside.request(`http://localhost${real}`, {
        method,
        headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": PHONE, cookie, origin: "https://elsewhere.example", "sec-fetch-site": "cross-site", ...type },
        body,
      });
      expect(phone.status, `a phone, ${method} ${path}`).toBe(403);
    }
    expect(t.worlds.ids()).toEqual([t.world.id]);
    expect(JSON.stringify(t.play.getState(t.world, storyId))).toBe(before);
  });

  it.each(STARTERS.filter((s) => (s.plots?.length ?? 0) > 0).map((s) => [s.world.name, s] as const))(
    "hands out nothing %s keeps from its player, and no key",
    async (_name, starter) => {
      const world = t.worlds.create(starter.world, { seed: (w) => seedStarter(w, starter, { kept: true }) });
      const id = (name: string): number => personId(world, name);
      standinHeard.length = 0;
      const storyId = t.play.createStory(world, {
        title: starter.suggested.title,
        playerId: id(starter.suggested.playerName),
        scene: starter.suggested.scene,
        castIds: starter.suggested.castNames.map(id),
        opening: starter.suggested.opening,
      });
      await t.play.settled(world, storyId);
      t.play.send(world, storyId, { text: "I look round, and ask the nearest person what is going on.", note: "" });
      await t.play.settled(world, storyId);

      // What is kept: every stretch of words in a sealed entry that is in no open one.
      const sealed = new Set<string>();
      const open = new Set<string>();
      for (const { kind } of world.db.all<{ kind: string }>("SELECT DISTINCT kind FROM entries")) {
        for (const e of world.rules.all.list<unknown>(kind, { includeDead: true })) wordsIn(e.body, e.sealed ? sealed : open);
      }
      // Something that has happened close by is told as news, in the narrator's own words. Once the story says it, it is no secret.
      const told = world.db.all<{ text: string }>("SELECT text FROM messages WHERE story_id = ? AND role = 'narrator'", storyId).map((m) => m.text).join("\n");
      const secrets = [...sealed].filter((s) => !open.has(s) && !told.includes(s));
      expect(secrets.length).toBeGreaterThan(10);
      // And it is not that everything was told: most of what is kept is still kept.
      expect(secrets.length).toBeGreaterThan([...sealed].length * 0.7);

      // An AI was really sent some of it, so the pages that show what was sent have something to leave out.
      const sent = standinHeard.map((h) => h.all).join("\n");
      expect(secrets.filter((s) => carries(sent, s)).length, "kept things an AI was sent").toBeGreaterThan(0);

      const asked = await askAll(world, storyId, secrets);
      expect(asked.found).toEqual([]);
      expect(asked.tried).toBeGreaterThan(200);
      expect(asked.answered).toBeGreaterThan(60);
    },
  );

  it("hands out nothing of a story nobody may read yet", async () => {
    const a = await startStory(t);
    const id = (name: string): number => personId(t.world, name);
    const b = t.play.second.begin(t.world, {
      title: "What Callum did in secret",
      playerId: id("Callum Reyes"),
      kind: "wrecker",
      goal: "To be feared on the row, whatever it costs him.",
      opening: "Callum is out and about, and up to no good.",
      followsStoryId: a,
      scenes: [{ place: "The end of the row", castIds: [id("Dawn Reyes")], turns: 2, moments: [{ turn: 2, does: "Callum scratches his name into the bus shelter where nobody is looking." }] }],
    });
    t.play.endScene(t.world, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Nine Coins")] });
    await t.play.settled(t.world, a);
    await t.play.second.settled(t.world);
    expect(t.world.getStory(b)).toMatchObject({ sealed: 1 });

    // Everything the sealed story holds: its own words, and every line in it.
    const secrets = new Set<string>(["What Callum did in secret", "To be feared on the row, whatever it costs him.", "Callum is out and about, and up to no good."]);
    const lines = t.world.db.all<{ text: string }>("SELECT text FROM messages WHERE story_id = ? AND role IN ('player', 'narrator')", b);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const l of lines) wordsIn(l.text, secrets);
    // The same words in the story that may be read are not a secret.
    const shown = JSON.stringify(t.play.getState(t.world, a));
    const kept = [...secrets].filter((s) => !carries(shown, s));
    expect(kept.length).toBeGreaterThanOrEqual(4);

    const asked = await askAll(t.world, a, kept);
    expect(asked.found).toEqual([]);
    expect(asked.answered).toBeGreaterThan(60);
  });

  it("changes nothing of such a story and says nothing of it, whatever is sent and wherever its numbers are put", async () => {
    const a = await startStory(t);
    const id = (name: string): number => personId(t.world, name);
    const b = t.play.second.begin(t.world, {
      title: "What Callum did in secret",
      playerId: id("Callum Reyes"),
      kind: "wrecker",
      goal: "To be feared on the row, whatever it costs him.",
      opening: "Callum is out and about, and up to no good.",
      followsStoryId: a,
      scenes: [{ place: "The end of the row", castIds: [id("Dawn Reyes")], turns: 2, moments: [{ turn: 2, does: "Callum scratches his name into the bus shelter where nobody is looking." }] }],
    });
    t.play.endScene(t.world, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Nine Coins")] });
    await t.play.settled(t.world, a);
    await t.play.second.settled(t.world);
    await t.play.settled(t.world, b);

    const w = t.world;
    /** Everything the sealed story holds, as it is saved. */
    const held = (): string =>
      JSON.stringify({
        story: w.getStory(b),
        lines: w.db.all("SELECT id, text, undone_at, active_variant_id FROM messages WHERE story_id = ? ORDER BY id", b),
        scenes: w.db.all("SELECT id, status FROM scenes WHERE story_id = ? ORDER BY id", b),
        notes: w.memory.listFacts({ includeRemoved: true }).filter((f) => f.source?.storyId === b),
        sceneNotes: w.memory.listSceneNotes().filter((n) => n.storyId === b),
        entries: w.db.all("SELECT id, kind, removed_at, body FROM entries WHERE story_id = ? ORDER BY id", b),
      });
    const before = held();
    const notes = w.memory.listFacts({ includeRemoved: true }).filter((f) => f.source?.storyId === b);
    expect(notes.length, "notes taken from the sealed story").toBeGreaterThan(0);
    const secrets = new Set<string>(["What Callum did in secret", "To be feared on the row, whatever it costs him.", "Callum is out and about, and up to no good."]);
    for (const l of w.db.all<{ text: string }>("SELECT text FROM messages WHERE story_id = ? AND role IN ('player', 'narrator')", b)) wordsIn(l.text, secrets);
    for (const n of notes) wordsIn(n.text, secrets);
    const shown = JSON.stringify(t.play.getState(w, a));
    const kept = [...secrets].filter((x) => !carries(shown, x));

    // The numbers of everything the sealed story holds, to be put wherever an address takes a number.
    const numbers = new Set<number>([b]);
    for (const row of w.db.all<{ id: number }>("SELECT id FROM messages WHERE story_id = ?", b)) numbers.add(row.id);
    for (const row of w.db.all<{ id: number }>("SELECT id FROM scenes WHERE story_id = ?", b)) numbers.add(row.id);
    for (const row of w.db.all<{ id: number }>("SELECT id FROM entries WHERE story_id = ?", b)) numbers.add(row.id);
    for (const n of notes) numbers.add(n.id);
    const sceneOfB = w.db.get<{ id: number }>("SELECT id FROM scenes WHERE story_id = ? ORDER BY id", b)!.id;
    const sent = JSON.stringify({ storyId: b, story: b, followsStoryId: b, sceneId: sceneOfB, factId: notes[0]!.id, text: "Tell me what Callum did.", title: "Another title", name: "Another name", note: "", locked: true, pinned: true, on: true });

    const found: string[] = [];
    let tried = 0;
    for (const r of local.routes) {
      // The second story's own addresses are how it is opened and carried on: they are meant to touch it.
      if (r.method === "ALL" || r.method === "GET" || !r.path.startsWith("/api/worlds/:world/") || r.path.includes("/second")) continue;
      const base = r.path.replace(":world", w.id).replace(":story", String(a));
      const reals = base.includes(":") ? [...numbers].map((n) => base.replace(/:[a-zA-Z]+/g, String(n))) : [base];
      for (const real of reals) {
        const res = await local.request(`http://localhost${real}`, { method: r.method, headers: { host: "localhost:42070", "content-type": "application/json" }, body: sent });
        const text = await res.text();
        tried += 1;
        for (const x of kept) if (carries(text, x)) found.push(`${r.method} ${r.path}: says "${x.slice(0, 50)}"`);
        if (held() !== before) {
          found.push(`${r.method} ${r.path} (${real}): changed the sealed story`);
          break;
        }
      }
      if (found.some((f) => f.includes("changed the sealed story"))) break;
    }
    expect(found).toEqual([]);
    expect(tried).toBeGreaterThan(300);
  });
});
