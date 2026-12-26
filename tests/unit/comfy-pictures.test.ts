// Pictures drawn by ComfyUI: the workflows, the talk with ComfyUI, portraits,
// and scenes under replies. ComfyUI here is a pretend one.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { graphFor, readWorkflow, SCENE_SIZE, START_WAYS, withFilesFound, type PicturesView, type PortraitJob, type Way } from "../../src/shared/pictures.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { comfyAddress } from "../../src/server/pictures/comfy.ts";
import { momentText, PICTURE_RULES_LABEL, readWords } from "../../src/server/pictures/describe.ts";
import { fakeComfy, type FakeComfy } from "../helpers/fake-comfy.mjs";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const anima = START_WAYS.find((w) => w.id === "anima")!;
const moss = START_WAYS.find((w) => w.id === "moss")!;
const asked = { words: "a lamp on a table", width: 1216, height: 832, seed: 77 };
const own = (graph: unknown, more: Partial<Way> = {}): Way => ({ id: "o", name: "Mine", kind: "own", model: "", clip: "", vae: "", before: "Anime.", avoid: "blur", workflow: JSON.stringify(graph), ...more });

describe("a workflow made ready", () => {
  it("fills in Moss Image and Anima with whole numbers where numbers belong", () => {
    const m = graphFor(moss, asked);
    expect(m["2"]!.inputs).toMatchObject({ type: "moss_image", clip_name: moss.clip });
    expect(m["6"]).toEqual({ class_type: "EmptyFlux2LatentImage", inputs: { width: 1216, height: 832, batch_size: 1 } });
    expect(m["7"]!.inputs).toMatchObject({ seed: 77, cfg: 2.5, steps: 25 });
    const a = graphFor(anima, asked);
    expect(a["4"]!.inputs.text).toBe("masterpiece, best quality, score_7, anime. a lamp on a table");
    expect(a["5"]!.inputs.text).toBe(anima.avoid);
    expect(JSON.stringify([m, a])).not.toMatch(/%[a-z_]+%/);
  });

  it("leaves the built-in workflow itself unfilled for the next picture", () => {
    graphFor(moss, asked);
    expect(graphFor(moss, { ...asked, words: "a boat" })["4"]!.inputs.text).toContain("a boat");
  });

  it("fills a workflow of one's own, inside longer words and with what other programs fill in", () => {
    const g = graphFor(
      own({
        1: { class_type: "X", inputs: { text: "%prompt%, detailed", n: "%negative_prompt%", steps: "%steps%", cfg: "%scale%", w: "%width%", file: "%year%-%seed%", unet: "%model%", link: ["2", 0] } },
      }, { model: "mine.safetensors" }),
      asked,
    );
    expect(g["1"]!.inputs).toEqual({ text: "Anime. a lamp on a table, detailed", n: "blur", steps: 30, cfg: 4.5, w: 1216, file: "%year%-77", unet: "mine.safetensors", link: ["2", 0] });
  });

  it("does not fill in a word that stands in the description itself", () => {
    expect(graphFor(own({ 1: { class_type: "X", inputs: { text: "%prompt% end" } } }), { ...asked, words: "100%model% odd" })["1"]!.inputs.text).toBe("Anime. 100%model% odd end");
  });

  it("changes a seed that is written in, so the same words don't always give one picture", () => {
    expect(graphFor(own({ 1: { class_type: "X", inputs: { text: "%prompt%", noise_seed: 5 } } }), asked)["1"]!.inputs.noise_seed).toBe(77);
  });

  it("says in plain words what is wrong with one", () => {
    expect(() => readWorkflow("hello")).toThrow(/Export \(API\)/);
    expect(() => readWorkflow(JSON.stringify({ nodes: [], links: [] }))).toThrow(/for its own screen/);
    expect(() => readWorkflow(JSON.stringify({ 1: { class_type: "X", inputs: {} } }))).toThrow(/%prompt%/);
    expect(() => graphFor(own({ 1: { class_type: "X", inputs: { t: "%prompt%", m: "%model%" } } }), asked)).toThrow(/no file is chosen/);
    expect(() => graphFor(own({ 1: { class_type: "X", inputs: { t: "%prompt%", m: "%style%" } } }), asked)).toThrow(/%style%/);
  });

  it("finds a model under another name, and never changes one that is there", () => {
    const files = { models: ["x.safetensors", "sub\\anima_baseV10.safetensors", "animaTuned.safetensors"], clips: ["qwen_3_06b_base.safetensors"], vaes: [] };
    expect(withFilesFound(anima, files)).toMatchObject({ model: "sub\\anima_baseV10.safetensors", clip: anima.clip, vae: anima.vae });
    expect(withFilesFound({ ...anima, model: "animaTuned.safetensors" }, files).model).toBe("animaTuned.safetensors");
  });
});

describe("small things", () => {
  it("takes an address with or without http in front", () => {
    expect(comfyAddress(" ganon:8188/ ")).toBe("http://ganon:8188");
    expect(comfyAddress("https://a.example/comfy/")).toBe("https://a.example/comfy");
    expect(comfyAddress("")).toBe("");
    expect(() => comfyAddress("ftp://x")).toThrow();
    expect(() => comfyAddress("http://me:pass@x")).toThrow();
  });

  it("takes a description out of what a model puts round it", () => {
    expect(readWords('<think>hm</think>"A lamp\n\nburns."')).toBe("A lamp burns.");
    expect(readWords("**Description:**\nA lamp.")).toBe("A lamp.");
    expect(readWords("```\nA lamp.\n```")).toBe("A lamp.");
  });
});

describe("with a pretend ComfyUI", () => {
  let t: TestApp;
  let comfy: FakeComfy;
  let hono: Hono;
  let outside: Hono;
  let storyId: number;

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    t.play.studio.lookEvery = 3;
    comfy = await fakeComfy();
    hono = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    storyId = await startStory(t);
  });
  afterEach(async () => {
    t.cleanup();
    await comfy.close();
  });

  const ask = async <T>(method: string, path: string, body?: unknown, app = hono): Promise<{ status: number; json: T & { error?: string } }> => {
    const res = await app.request(`http://localhost${path}`, { method, headers: { host: "localhost:42070", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: res.status, json: (await res.json()) as T & { error?: string } };
  };
  const setUp = () => ask<PicturesView>("PUT", "/api/pictures/address", { address: comfy.url });
  const state = (): PlayState => t.play.getState(t.world, storyId);
  const last = (): number => state().lastNarratorId!;
  const at = (id: number, end = ""): string => `/api/worlds/${t.world.id}/stories/${storyId}/messages/${id}/picture${end}`;
  const picture = (id: number, body: unknown = {}) => ask<PlayState>("POST", at(id), body);

  it("is off, and refuses to draw, until an address is saved", async () => {
    expect(state().pictures).toEqual({ on: false, kept: [], drawing: [] });
    expect((await picture(last())).status).toBe(409);
    expect((await ask("POST", "/api/pictures/portraits", { words: "x" })).status).toBe(409);
    expect(comfy.asked).toEqual([]);
  });

  it("saves the address and puts in the files this ComfyUI has", async () => {
    const { json } = await setUp();
    expect(json).toMatchObject({ on: true, address: comfy.url, job: { portrait: "anima", scene: "moss", every: 0 } });
    expect(json.ways.map((w) => w.model)).toEqual(["anima\\anima_baseV10.safetensors", "moss_image_sft_int8_convrot.safetensors"]);
    for (const w of json.ways) expect((await ask("POST", "/api/pictures/ways/check", w)).json).toEqual({ missing: [] });
  });

  it("tests an address without saving it", async () => {
    expect((await ask("POST", "/api/pictures/test", { address: comfy.url })).json).toMatchObject({ ok: true, version: "0.42.1" });
    expect((await ask("POST", "/api/pictures/test", { address: "http://127.0.0.1:1" })).json).toMatchObject({ ok: false });
    expect((await ask<PicturesView>("GET", "/api/pictures")).json.on).toBe(false);
  });

  it("says which files and steps a way lacks", async () => {
    await setUp();
    const { json } = await ask<{ missing: string[] }>("POST", "/api/pictures/ways/check", { ...own({ 1: { class_type: "FaceDetailer", inputs: { t: "%prompt%" } }, 2: { class_type: "VAELoader", inputs: { vae_name: "gone.safetensors" } } }) });
    expect(json.missing).toEqual(["It has no step called FaceDetailer.", "VAELoader has no gone.safetensors."]);
  });

  it("draws a portrait and saves it nowhere", async () => {
    await setUp();
    const { json: job } = await ask<PortraitJob>("POST", "/api/pictures/portraits", { words: "A woman with a grey braid." });
    await t.play.studio.settled();
    expect((await ask<PortraitJob>("GET", `/api/pictures/portraits/${job.id}`)).json.state).toBe("done");
    const res = await hono.request(`http://localhost/api/pictures/portraits/${job.id}/picture`, { headers: { host: "localhost:42070" } });
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(comfy.graphs[0]!["6"]!.inputs).toMatchObject({ width: 832, height: 1216 });
    expect(t.world.listPeople().every((p) => p.picture === "")).toBe(true);
    await ask("DELETE", `/api/pictures/portraits/${job.id}`);
    expect((await ask("GET", `/api/pictures/portraits/${job.id}`)).status).toBe(404);
  });

  it("writes a portrait's words from the look and the one line, when asked", async () => {
    expect((await ask<{ words: string }>("POST", "/api/pictures/portrait-words", { look: "Grey braid", summary: "A smith" })).json.words).toContain("grey braid");
    expect(standinHeard.at(-1)!.last).toContain("How they look: Grey braid");
  });

  it("draws a reply and keeps the picture under it", async () => {
    await setUp();
    const id = last();
    const { json } = await picture(id);
    expect(json.pictures.drawing).toMatchObject([{ messageId: id, state: "words" }]);
    await t.play.studio.settled();
    const { kept, drawing } = state().pictures;
    expect(drawing).toEqual([]);
    expect(kept).toMatchObject([{ messageId: id, way: "Moss Image", ...SCENE_SIZE, before: false }]);
    expect(kept[0]!.words).toContain("lamplit kitchen");
    const res = await hono.request(`http://localhost/api/worlds/${t.world.id}/stories/${storyId}/pictures/${kept[0]!.id}`, { headers: { host: "localhost:42070" } });
    expect(res.status).toBe(200);
    // A picture of one story is not at another story's address.
    expect((await ask("GET", `/api/worlds/${t.world.id}/stories/${storyId + 1}/pictures/${kept[0]!.id}`)).status).toBe(404);
  });

  it("tells the AI nothing the player was not shown", async () => {
    await setUp();
    const nine = t.world.listPeople().find((p) => p.name === "Nine Coins")!;
    t.world.updatePerson(nine.id, { ...nine, look: "A long grey coat", privateNotes: "SECRET-PRIVATE", notes: "SECRET-NOTES", want: "SECRET-WANT" });
    t.play.send(t.world, storyId, { text: "I put the kettle on.", note: "SECRET-NOTE-TO-NARRATOR" });
    await t.play.settled(t.world, storyId);
    await picture(last());
    await t.play.studio.settled();
    const told = standinHeard.filter((h) => h.job === PICTURE_RULES_LABEL).at(-1)!.last;
    expect(told).toContain("A long grey coat");
    expect(told).toContain("I put the kettle on.");
    expect(told).not.toContain("SECRET");
    expect(momentText(state(), last())).not.toContain("SECRET");
  });

  it("draws from words of one's own, another way, and can go back to the one before", async () => {
    await setUp();
    const id = last();
    await picture(id);
    await t.play.studio.settled();
    const first = state().pictures.kept[0]!;
    await picture(id, { words: "Only a kettle.", way: "anima" });
    await t.play.studio.settled();
    expect(state().pictures.kept).toMatchObject([{ words: "Only a kettle.", way: "Anima", before: true }]);
    await ask("POST", at(id, "/swap"));
    expect(state().pictures.kept).toMatchObject([{ id: first.id, before: true }]);
    await ask("DELETE", at(id));
    expect(state().pictures.kept).toEqual([]);
  });

  it("belongs to one version of a reply, and stays under it when the words are edited", async () => {
    await setUp();
    const id = last();
    await picture(id);
    await t.play.studio.settled();
    t.play.editMessage(t.world, storyId, id, "Other words.");
    expect(state().pictures.kept).toHaveLength(1);
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(state().pictures.kept).toEqual([]);
  });

  it("draws by itself after so many replies, and not before", async () => {
    await setUp();
    await ask("PUT", "/api/pictures", { every: 3 });
    const say = async (): Promise<void> => {
      t.play.send(t.world, storyId, { text: "I wait.", note: "" });
      await t.play.settled(t.world, storyId);
      await t.play.studio.settled();
    };
    await say();
    expect(comfy.graphs).toHaveLength(0);
    await say();
    expect(state().pictures.kept).toMatchObject([{ messageId: last() }]);
    await say();
    await say();
    expect(comfy.graphs).toHaveLength(1);
    await say();
    expect(comfy.graphs).toHaveLength(2);
  });

  it("stops trying by itself after two failures, until something is changed", async () => {
    await setUp();
    comfy.breaks = { node_type: "KSampler", exception_type: "OOM", exception_message: "Allocation on device" };
    await ask("PUT", "/api/pictures", { every: 1 });
    for (let k = 0; k < 4; k++) {
      t.play.send(t.world, storyId, { text: "I wait.", note: "" });
      await t.play.settled(t.world, storyId);
      await t.play.studio.settled();
    }
    expect(comfy.graphs).toHaveLength(2);
    expect(state().pictures.drawing.at(-1)!.error).toMatch(/ran out of memory/);
  });

  it("stops a picture, and takes only its own off ComfyUI", async () => {
    await setUp();
    comfy.hold = true;
    await picture(last(), { words: "a lamp" });
    await expect.poll(() => state().pictures.drawing[0]?.state).toBe("drawing");
    const { json } = await ask<PlayState>("POST", at(last(), "/stop"));
    expect(json.pictures.drawing).toEqual([]);
    await t.play.studio.settled();
    expect(comfy.interrupted).toEqual(["job-1"]);
    expect(state().pictures.kept).toEqual([]);
  });

  it("says why there is no picture", async () => {
    await setUp();
    const why = async (): Promise<string> => {
      await picture(last(), { words: "a lamp" });
      await t.play.studio.settled();
      return state().pictures.drawing[0]!.error;
    };
    comfy.refuse = { error: { message: "Prompt outputs failed validation" }, node_errors: { 1: { errors: [{ message: "Value not in list", details: "unet_name: 'x'" }] } } };
    expect(await why()).toBe("ComfyUI would not take the workflow. Value not in list: unet_name: 'x'");
    comfy.refuse = null;
    comfy.forget = true;
    expect(await why()).toMatch(/lost the picture/);
    comfy.forget = false;
    await ask("PUT", "/api/pictures/address", { address: "http://127.0.0.1:1" });
    expect(await why()).toMatch(/isn't answering/);
    expect(await why()).not.toContain("127.0.0.1");
  });

  it("says so when the AI declines, and draws nothing", async () => {
    await setUp();
    t.connect({ model: "stand-in-refuses" });
    const id = last();
    await picture(id);
    await t.play.studio.settled();
    expect(state().pictures.drawing[0]!.error).toMatch(/declined/);
    expect(comfy.graphs).toHaveLength(0);
  });

  it("never draws a story the app plays by itself", async () => {
    await setUp();
    await ask("PUT", "/api/pictures", { every: 1 });
    t.world.db.run("UPDATE stories SET sealed = 1 WHERE id = ?", storyId);
    t.play.studio.afterReply(t.world, storyId, last());
    await t.play.studio.settled();
    expect(comfy.asked.filter((a) => a.includes("prompt"))).toEqual([]);
    expect((await picture(last())).status).toBe(404);
  });

  it("tells another device nothing of where ComfyUI is, and lets it change none of that", async () => {
    await setUp();
    const { Remote } = await import("../../src/server/remote/remote.ts");
    const remote = new Remote(t.app, { cost: { n: 1024, r: 8, p: 1 } });
    await remote.setPassword("gravel-otter-seventeen-lamps");
    await remote.turn(true);
    outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
    const headers = { host: "x-y.trycloudflare.com", "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "content-type": "application/json" };
    const login = await outside.request("http://localhost/api/login", { method: "POST", headers, body: JSON.stringify({ password: "gravel-otter-seventeen-lamps" }) });
    const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
    const phone = (method: string, path: string, body?: unknown) => outside.request(`http://localhost${path}`, { method, headers: { ...headers, cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const seen = await (await phone("GET", "/api/pictures")).text();
    expect(seen).toContain("Moss Image");
    expect(seen).not.toMatch(/127\.0\.0\.1|safetensors/);
    for (const [method, path] of [["PUT", "/api/pictures/address"], ["POST", "/api/pictures/test"], ["GET", "/api/pictures/files"], ["POST", "/api/pictures/ways"], ["POST", "/api/pictures/ways/check"], ["PUT", "/api/pictures/ways/moss"], ["DELETE", "/api/pictures/ways/moss"]] as const) {
      expect((await phone(method, path, method === "GET" || method === "DELETE" ? undefined : { address: "http://evil.example" })).status, path).toBe(403);
    }
    // Drawing itself works from there.
    expect((await phone("POST", at(last()), { words: "a lamp" })).status).toBe(200);
    await t.play.studio.settled();
    expect(state().pictures.kept).toHaveLength(1);
  });

  it("adds, changes and removes a way, and a job whose way has gone takes the first there is", async () => {
    await setUp();
    const mine = own({ 1: { class_type: "X", inputs: { t: "%prompt%" } } });
    const added = (await ask<PicturesView>("POST", "/api/pictures/ways", mine)).json;
    const id = added.ways.at(-1)!.id;
    expect((await ask<PicturesView>("PUT", "/api/pictures", { scene: id })).json.job.scene).toBe(id);
    expect((await ask<PicturesView>("PUT", `/api/pictures/ways/${id}`, { ...mine, name: "Renamed" })).json.ways.at(-1)!.name).toBe("Renamed");
    expect((await ask("POST", "/api/pictures/ways", { ...mine, workflow: "{}" })).status).toBe(400);
    expect((await ask<PicturesView>("DELETE", `/api/pictures/ways/${id}`)).json.job.scene).toBe("anima");
  });

  it("leaves a world without pictures exactly as it was, and never upgrades its file", async () => {
    const has = () => t.world.db.get("SELECT 1 FROM sqlite_master WHERE name = 'scene_pictures'");
    const layout = () => t.world.db.get<{ user_version: number }>("PRAGMA user_version")!.user_version;
    const before = layout();
    state();
    expect(has()).toBeUndefined();
    await setUp();
    await picture(last(), { words: "a lamp" });
    await t.play.studio.settled();
    expect(has()).toBeDefined();
    // Not an upgrade: an older Cerberus still opens this world.
    expect(layout()).toBe(before);
  });

  it("people named in the lines are described, and nobody else", async () => {
    const other = t.world.listPeople().find((p) => p.id !== personId(t.world, "Nine Coins") && p.id !== state().story.playerId);
    if (other) expect(momentText(state(), last())).not.toContain(`- ${other.name}`);
    expect(momentText(state(), last())).toContain("Nine Coins");
  });
});
