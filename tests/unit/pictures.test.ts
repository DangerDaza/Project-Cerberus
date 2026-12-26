import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { Hono } from "hono";
import type { PlayState, World } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { WORLD_MIGRATIONS, WorldDb } from "../../src/server/db/worlddb.ts";
import { PICTURE_MAX_BYTES, pictureKind } from "../../src/server/picture.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { asWrittenBy } from "../helpers/older.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

/** The start of each kind of file, with a little after it so no two are the same picture. */
const png = (tail = 1): Uint8Array => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, tail]);
const jpeg = (): Uint8Array => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
const webp = (): Uint8Array => Uint8Array.from([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50]);
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

const headers = { host: "localhost:42070" };
const path = (name: string): string => `/api/worlds/${t.world.id}/people/${personId(t.world, name)}/picture`;
const put = (name: string, bytes: Uint8Array, type = "application/octet-stream"): Promise<Response> =>
  Promise.resolve(api.request(`http://localhost${path(name)}`, { method: "PUT", headers: { ...headers, "content-type": type }, body: bytes as Uint8Array<ArrayBuffer> }));
const get = (name: string, query = ""): Promise<Response> => Promise.resolve(api.request(`http://localhost${path(name)}${query}`, { headers }));
const stampOf = (world: World, name: string): string => world.people.find((p) => p.name === name)!.picture;

describe("telling a picture from its first bytes", () => {
  it("knows the three kinds it takes and nothing else", () => {
    expect(pictureKind(png())).toBe("image/png");
    expect(pictureKind(jpeg())).toBe("image/jpeg");
    expect(pictureKind(webp())).toBe("image/webp");
    expect(pictureKind(text("GIF89a not taken"))).toBeNull();
    expect(pictureKind(text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(pictureKind(text("<!doctype html><script>alert(1)</script>"))).toBeNull();
    expect(pictureKind(new Uint8Array(0))).toBeNull();
    // A RIFF file that is not a WebP, such as a sound.
    expect(pictureKind(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]))).toBeNull();
    expect(pictureKind("\u0089PNG\r\n\u001a\n and more" as unknown as Uint8Array)).toBeNull();
  });
});

describe("a person's picture", () => {
  it("is not there until one is given", async () => {
    expect(t.world.listPeople().every((p) => p.picture === "")).toBe(true);
    expect((await get("Nine Coins")).status).toBe(404);
  });

  it("is saved, listed by its stamp and sent back as the kind its bytes are", async () => {
    // What the sender calls it counts for nothing.
    const saved = await put("Nine Coins", png(), "text/html");
    expect(saved.status).toBe(200);
    const world = (await saved.json()) as World;
    const stamp = stampOf(world, "Nine Coins");
    expect(stamp).toMatch(/^[0-9a-f]{12}$/);
    expect(stampOf(world, "Walter Brask")).toBe("");

    const res = await get("Nine Coins", `?v=${stamp}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    // Like the rest of a world, it is not for a browser or anything in between to keep.
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(png());
  });

  it("takes a JPEG and a WebP too", async () => {
    expect((await put("Nine Coins", jpeg())).status).toBe(200);
    expect((await get("Nine Coins")).headers.get("content-type")).toBe("image/jpeg");
    expect((await put("Nine Coins", webp())).status).toBe(200);
    expect((await get("Nine Coins")).headers.get("content-type")).toBe("image/webp");
  });

  it("changes its stamp when the picture changes, and only then", async () => {
    const first = stampOf((await (await put("Nine Coins", png(1))).json()) as World, "Nine Coins");
    const same = stampOf((await (await put("Nine Coins", png(1))).json()) as World, "Nine Coins");
    const other = stampOf((await (await put("Nine Coins", png(2))).json()) as World, "Nine Coins");
    expect(same).toBe(first);
    expect(other).not.toBe(first);
    expect(new Uint8Array(await (await get("Nine Coins")).arrayBuffer())).toEqual(png(2));
  });

  it("is in what a story is shown, so the screen can draw it beside what is said", async () => {
    t.connect({});
    const storyId = await startStory(t);
    await put("Nine Coins", png());
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/stories/${storyId}`, { headers });
    const state = (await res.json()) as PlayState;
    expect(state.people.find((p) => p.name === "Nine Coins")!.picture).toMatch(/^[0-9a-f]{12}$/);
    expect(state.people.find((p) => p.name === "Sam Calloway")!.picture).toBe("");
  });

  it("is not changed by saving the rest of the person", async () => {
    await put("Nine Coins", png());
    const before = t.world.getPerson(personId(t.world, "Nine Coins"))!;
    const { id, picture, ...input } = before;
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/people/${id}`, {
      method: "PUT",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ ...input, summary: "Changed.", picture: "" }),
    });
    expect(res.status).toBe(200);
    const after = t.world.getPerson(id)!;
    expect(after.summary).toBe("Changed.");
    expect(after.picture).toBe(picture);
  });

  it("can be taken away again", async () => {
    await put("Nine Coins", png());
    const res = await api.request(`http://localhost${path("Nine Coins")}`, { method: "DELETE", headers });
    expect(res.status).toBe(200);
    expect(stampOf((await res.json()) as World, "Nine Coins")).toBe("");
    expect((await get("Nine Coins")).status).toBe(404);
    // Taking away what is not there is no mistake.
    expect((await api.request(`http://localhost${path("Nine Coins")}`, { method: "DELETE", headers })).status).toBe(200);
  });

  it("refuses a file that is not a picture, in a sentence, and saves nothing", async () => {
    for (const bytes of [text("<!doctype html><script>alert(1)</script>"), text('<svg xmlns="http://www.w3.org/2000/svg"/>'), text("GIF89a"), new Uint8Array(0)]) {
      const res = await put("Nine Coins", bytes, "image/png");
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toMatch(/not a picture/);
    }
    expect(t.world.getPerson(personId(t.world, "Nine Coins"))!.picture).toBe("");
  });

  it("refuses a picture that is too large", async () => {
    const big = new Uint8Array(PICTURE_MAX_BYTES + 1);
    big.set(png());
    const res = await put("Nine Coins", big);
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: string }).error).toMatch(/too large/);
    expect(t.world.getPerson(personId(t.world, "Nine Coins"))!.picture).toBe("");
    const justFits = new Uint8Array(PICTURE_MAX_BYTES);
    justFits.set(png());
    expect((await put("Nine Coins", justFits)).status).toBe(200);
  });

  it("says so when there is no such person", async () => {
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/people/9999/picture`, {
      method: "PUT",
      headers: { ...headers, "content-type": "image/png" },
      body: png() as Uint8Array<ArrayBuffer>,
    });
    expect(res.status).toBe(404);
    expect((await api.request(`http://localhost/api/worlds/${t.world.id}/people/9999/picture`, { headers })).status).toBe(404);
  });
});

describe("pictures and the world's file", () => {
  it("goes with a backup and comes back with it", async () => {
    await put("Nine Coins", png(7));
    const restored = t.worlds.restore(t.worlds.backup(t.world.id)!.bytes);
    const nine = restored.listPeople().find((p) => p.name === "Nine Coins")!;
    expect(nine.picture).toMatch(/^[0-9a-f]{12}$/);
    expect(restored.getPicture(nine.id)!.bytes).toEqual(png(7));
  });

  it("never sends out what a file made elsewhere calls a picture when it is not one", async () => {
    const id = personId(t.world, "Nine Coins");
    const file = join(t.dir, "worlds", `${t.world.id}.db`);
    const raw = new DatabaseSync(file);
    raw.prepare("INSERT INTO person_pictures (person_id, mime, bytes, stamp) VALUES (?, 'image/png', ?, 'feedfacecafe')").run(id, text("<!doctype html><script>alert(1)</script>"));
    raw.close();
    // The list says there is one, since the file says so. Asking for it finds nothing to show.
    expect(t.world.getPerson(id)!.picture).toBe("feedfacecafe");
    const res = await get("Nine Coins", "?v=feedfacecafe");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("is added to a world saved before pictures, with nobody's picture in it", () => {
    const id = t.world.id;
    const file = join(t.dir, "worlds", `${id}.db`);
    t.worlds.closeAll();
    asWrittenBy(file, WORLD_MIGRATIONS.length - 1);
    const older = new DatabaseSync(file);
    expect(older.prepare("SELECT name FROM sqlite_master WHERE name = 'person_pictures'").all()).toHaveLength(0);
    older.close();

    const opened = new WorldDb(id, file);
    try {
      expect(opened.listPeople().map((p) => p.picture)).toEqual(["", "", "", "", ""]);
      const nine = opened.listPeople().find((p) => p.name === "Nine Coins")!;
      expect(opened.setPicture(nine.id, "image/png", png())).toMatch(/^[0-9a-f]{12}$/);
      expect(opened.getPicture(nine.id)!.bytes).toEqual(png());
    } finally {
      opened.close();
    }
  });
});
