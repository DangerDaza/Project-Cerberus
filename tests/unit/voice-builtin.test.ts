// Cerberus's own voice: a small model run on the PC, fetched only when
// someone asks for it.
//
// Every test here runs a stand-in engine that hums and writes small files in
// place of the model's. None of them fetches anything from anywhere, and the
// real model has never been run by these tests.

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { PlayState } from "../../src/shared/types.ts";
import { BUILTIN_PIECE_MAX, BUILTIN_VOICES, SAMPLE_LINE, VOICE_KINDS, piecesOf, type BuiltinTryResult, type VoiceOption, type VoicesView } from "../../src/shared/voice.ts";
import { createApp } from "../../src/server/app.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { runtimeFix } from "../../src/server/memory/embedder.ts";
import { BUILTIN_VOICE_MODEL, BuiltinVoice, forOwnVoice, soundFile, wontLoad, type VoiceRuntime } from "../../src/server/voice/builtin.ts";
import { forgetSpoken, listVoices, soundKind, speak, tryService, voiceAddress } from "../../src/server/voice/speak.ts";
import { getVoiceJob, listVoiceServices, type VoiceService } from "../../src/server/voice/store.ts";
import { MODEL_FILES, makeEngine, type StandInEngine, type StandInEngineOptions } from "../fixtures/standin-voice-engine.mjs";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

const MODEL = BUILTIN_VOICE_MODEL;
const PUBLISHED = `https://huggingface.co/${MODEL.id}/resolve/${MODEL.revision}/voices/`;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Made {
  dir: string;
  engine: StandInEngine;
  opts: StandInEngineOptions;
  voice: BuiltinVoice;
  /** Where a download puts the model. */
  folder: string;
}

/** A voice with a models folder of its own and a stand-in engine. `opts` can be changed afterwards. */
function make(opts: StandInEngineOptions = {}, fetchVoice?: typeof fetch): Made {
  const dir = mkdtempSync(join(tmpdir(), "cerberus-voice-"));
  dirs.push(dir);
  const engine = makeEngine(opts);
  const voice = new BuiltinVoice({ modelsDir: dir, runtime: async () => engine, fetch: fetchVoice ?? engine.fetch });
  return { dir, engine, opts, voice, folder: join(dir, MODEL.id, MODEL.revision) };
}

async function downloaded(opts: StandInEngineOptions = {}): Promise<Made> {
  const made = make(opts);
  made.voice.fetch();
  await made.voice.settled();
  expect(made.voice.status().error).toBe("");
  expect(made.voice.downloaded()).toBe(true);
  return made;
}

const rateOf = (wav: Uint8Array): number => new DataView(wav.buffer, wav.byteOffset, wav.byteLength).getUint32(24, true);
const samplesOf = (wav: Uint8Array): number => (wav.length - 44) / 2;

// ---- the words it is handed ------------------------------------------------------------------

describe("the text Cerberus's own voice is handed", () => {
  it("turns the curly marks of a story into the plain ones the model knows", () => {
    expect(forOwnVoice("“Stay,” she said. ‘Please.’")).toBe("\"Stay,\" she said. 'Please.'");
    expect(forOwnVoice("He waited — then left… quietly")).toBe("He waited - then left... quietly.");
  });

  it("makes marks that are not said into room between words, and one space of many", () => {
    expect(forOwnVoice("the_old/road  #4 [closed]\n\nat dusk.")).toBe("the old road 4 closed at dusk.");
    expect(forOwnVoice("write to sam@home")).toBe("write to sam at home.");
    expect(forOwnVoice("wait , what ?")).toBe("wait, what?");
  });

  it("gives a line that just stops a full stop, and leaves one that ends properly alone", () => {
    expect(forOwnVoice("The rain had not let up")).toBe("The rain had not let up.");
    expect(forOwnVoice("Had it?")).toBe("Had it?");
    expect(forOwnVoice('"Go."')).toBe('"Go."');
    expect(forOwnVoice("   ")).toBe("");
  });
});

describe("sound as the model gives it", () => {
  it("becomes a file a browser plays, at the model's own rate, with a breath of silence after it", () => {
    const wav = soundFile(new Float32Array([0, 0.5, -0.5, 1, -1]), 44_100, 0.1);
    expect(soundKind(wav)).toBe("audio/wav");
    expect(rateOf(wav)).toBe(44_100);
    expect(samplesOf(wav)).toBe(5 + 4410);
    const view = new DataView(wav.buffer, 44);
    expect([0, 1, 2, 3, 4].map((i) => view.getInt16(i * 2, true))).toEqual([0, 16384, -16383, 32767, -32767]);
    // The breath after it is silence.
    expect(view.getInt16(5 * 2, true)).toBe(0);
  });

  it("holds numbers that are out of range, or no numbers at all, to what a file can carry", () => {
    const wav = soundFile([3, -3, Number.NaN, Number.POSITIVE_INFINITY], 8000, 0);
    const view = new DataView(wav.buffer, 44);
    expect([0, 1, 2, 3].map((i) => view.getInt16(i * 2, true))).toEqual([32767, -32767, 0, 0]);
  });
});

// ---- the model on this PC ----------------------------------------------------------------------

describe("the voice's files", () => {
  it("asks nothing of anyone until someone asks for the download", async () => {
    const { voice, engine, dir } = make();
    expect(voice.status()).toEqual({ installed: true, downloaded: false, megabytes: 263, fetching: null, error: "" });
    await expect(voice.speak("F1", "Hello there.")).rejects.toThrow(/not on this PC yet/);
    await expect(voice.measure("F1", "Hello there.")).rejects.toThrow(/not on this PC yet/);
    expect(engine.calls.pipelines).toEqual([]);
    expect(engine.calls.fetched).toEqual([]);
    expect(engine.env.allowRemoteModels).toBe(false);
    expect(existsSync(join(dir, MODEL.id))).toBe(false);
  });

  it("downloads the pinned version into Cerberus's own folder, and lets the internet be asked only meanwhile", async () => {
    const { voice, engine, dir, folder } = make({ fileMs: 15 });
    let done = 0;
    voice.fetch(() => done++);
    // A second press while it runs starts nothing new.
    voice.fetch(() => done++);
    expect(voice.status().fetching).toEqual({ loaded: 0, total: 0 });
    await new Promise((r) => setTimeout(r, 60));
    const midway = voice.status();
    expect(midway.downloaded).toBe(false);
    expect(midway.fetching!.loaded).toBeGreaterThan(0);
    await voice.settled();

    expect(voice.status()).toEqual({ installed: true, downloaded: true, megabytes: 263, fetching: null, error: "" });
    expect(done).toBe(1);
    expect(engine.calls.pipelines).toEqual([{ task: "text-to-speech", model: MODEL.id, revision: MODEL.revision, dtype: "fp32", localOnly: false, cacheDir: dir, remoteAllowed: true }]);
    // The door to the internet is shut again the moment the download is over.
    expect(engine.env.allowRemoteModels).toBe(false);
    expect(engine.env.localModelPath).toBe(dir);
    for (const file of MODEL.files) expect(existsSync(join(folder, file)), file).toBe(true);
    // Its ten voices come from the same place and the same version, and lie beside the model.
    expect(engine.calls.fetched).toEqual(BUILTIN_VOICES.map((v) => `${PUBLISHED}${v.id}.bin`));
    for (const v of BUILTIN_VOICES) expect(existsSync(join(folder, "voices", `${v.id}.bin`)), v.id).toBe(true);
    // The files the stand-in and the real list name are the same ones.
    expect(MODEL_FILES.map(([file]) => file)).toEqual([...MODEL.files]);
  });

  it("does nothing when asked to download what is already here, but still says it is here", async () => {
    const { voice, engine } = await downloaded();
    const before = engine.calls.pipelines.length;
    let done = 0;
    voice.fetch(() => done++);
    await voice.settled();
    expect(done).toBe(1);
    expect(engine.calls.pipelines.length).toBe(before);
  });

  it("says why a download stopped, counts nothing as downloaded, and finishes on a second press", async () => {
    const { voice, opts, engine } = make({ failAt: "onnx/voice_decoder.onnx_data", failWith: "fetch failed" });
    voice.fetch();
    await voice.settled();
    expect(voice.status()).toEqual({ installed: true, downloaded: false, megabytes: 263, fetching: null, error: "The voice could not be downloaded: fetch failed" });
    expect(engine.env.allowRemoteModels).toBe(false);
    await expect(voice.speak("F1", "Hello.")).rejects.toThrow(/not on this PC yet/);

    opts.failAt = undefined;
    voice.fetch();
    expect(voice.status().error).toBe("");
    await voice.settled();
    expect(voice.status().downloaded).toBe(true);
  });

  it("says to start Cerberus again when the place the files come from answered with something else", async () => {
    const { voice } = make({ failAt: "config.json", failWith: "Cannot read properties of null (reading 'tokenizer_class')" });
    voice.fetch();
    await voice.settled();
    expect(voice.status().error).toBe("The voice could not be downloaded: the place its files come from did not answer. Close Cerberus, start it again, and try once more.");
  });

  it("does not believe a download that says it finished while a file is missing", async () => {
    const { voice } = make({ skipFile: "onnx/latent_denoiser.onnx_data" });
    voice.fetch();
    await voice.settled();
    expect(voice.status().downloaded).toBe(false);
    expect(voice.status().error).toMatch(/not where Cerberus looks for them/);
  });

  it("is not downloaded until every voice has arrived, and fetches only the missing ones next time", async () => {
    const { voice, opts, engine, folder } = make({ failVoices: 503 });
    voice.fetch();
    await voice.settled();
    expect(voice.status().downloaded).toBe(false);
    expect(voice.status().error).toMatch(/answered with an error \(503\)/);
    expect(existsSync(join(folder, "voices"))).toBe(false);
    // The model that had started is let go of: nothing could reach it any more.
    expect(engine.calls.disposed).toBe(1);

    opts.failVoices = undefined;
    engine.calls.fetched.length = 0;
    voice.fetch();
    await voice.settled();
    expect(voice.status().downloaded).toBe(true);
    expect(engine.calls.fetched).toHaveLength(10);
    expect(engine.calls.disposed).toBe(1);
  });

  it("says what a PC lacks when the engine is there and will not load, and never sends anyone to fetch the packages again", async () => {
    const missing = Object.assign(new Error("Cannot find package"), { code: "ERR_MODULE_NOT_FOUND" });
    const refused = Object.assign(new Error("The specified module could not be found."), { code: "ERR_DLOPEN_FAILED" });
    // Not there at all is the card's own business ("not installed").
    expect(wontLoad(missing)).toBeNull();
    expect(wontLoad("no words")).toBeNull();
    const windows = { platform: "win32", arch: "x64" };
    const said = wontLoad(refused, windows)!;
    // The same remedy search by meaning names for the same engine, in the voice's own words.
    expect(runtimeFix(windows)).toContain("Visual C++ Redistributable");
    expect(said.message).toContain(runtimeFix(windows));
    expect(said.message).toContain("its own voice");
    expect(said.message).toContain("The specified module could not be found.");
    expect(said.message).not.toContain("npm install");
    expect(wontLoad(refused, { platform: "linux", arch: "x64" })!.message).not.toContain("Redistributable");

    // A press on the download then says so on the card, and nothing was asked of anyone.
    const dir = mkdtempSync(join(tmpdir(), "cerberus-voice-"));
    dirs.push(dir);
    const engine = makeEngine();
    const voice = new BuiltinVoice({
      modelsDir: dir,
      runtime: async () => {
        throw wontLoad(refused, windows)!;
      },
      fetch: engine.fetch,
    });
    voice.fetch();
    await voice.settled();
    expect(voice.status().error).toBe(said.message);
    expect(voice.status().downloaded).toBe(false);
    expect(engine.calls.pipelines).toEqual([]);
    expect(engine.calls.fetched).toEqual([]);
  });

  it("takes for a voice only what can be one", async () => {
    const { voice, folder } = make({}, async () => new Response(new Uint8Array([1, 2, 3])));
    voice.fetch();
    await voice.settled();
    expect(voice.status().error).toBe("The voice could not be downloaded: what came for one of its voices is not a voice.");
    expect(existsSync(join(folder, "voices", "F1.bin"))).toBe(false);
  });

  it("says so when this PC is offline for the voices' own files", async () => {
    const { voice } = make({}, async () => {
      throw new TypeError("fetch failed");
    });
    voice.fetch();
    await voice.settled();
    expect(voice.status().error).toMatch(/Check that this PC is online/);
  });

  it("uses a model that was put in the folder by hand", async () => {
    const { voice, engine, dir } = make();
    const base = join(dir, MODEL.id);
    for (const file of MODEL.files) {
      mkdirSync(join(base, file, ".."), { recursive: true });
      writeFileSync(join(base, file), "by hand");
    }
    expect(voice.downloaded()).toBe(false);
    mkdirSync(join(base, "voices"), { recursive: true });
    for (const v of BUILTIN_VOICES) writeFileSync(join(base, "voices", `${v.id}.bin`), new Uint8Array(new Float32Array(8).fill(7).buffer));
    expect(voice.downloaded()).toBe(true);
    const spoken = await voice.speak("F3", "By hand.");
    expect(soundKind(spoken.bytes)).toBe("audio/wav");
    expect(engine.calls.pipelines.at(-1)).toMatchObject({ model: base, localOnly: true, remoteAllowed: false });
    expect(engine.calls.fetched).toEqual([]);
  });

  it("is removed from this PC whole, and nothing beside it is touched", async () => {
    const { voice, engine, dir } = await downloaded();
    await voice.speak("F1", "Before it goes.");
    const neighbour = join(dir, "Xenova", "all-MiniLM-L6-v2", "config.json");
    mkdirSync(join(neighbour, ".."), { recursive: true });
    writeFileSync(neighbour, "{}");
    writeFileSync(join(dir, "onnx-community", "another.txt"), "kept");

    await voice.remove();
    expect(existsSync(join(dir, MODEL.id))).toBe(false);
    expect(existsSync(neighbour)).toBe(true);
    expect(existsSync(join(dir, "onnx-community", "another.txt"))).toBe(true);
    expect(voice.status()).toEqual({ installed: true, downloaded: false, megabytes: 263, fetching: null, error: "" });
    await expect(voice.speak("F1", "After.")).rejects.toThrow(/not on this PC yet/);
    // The model's memory was given back, before its files were touched.
    expect(engine.calls.disposed).toBe(1);
  });

  it("lets a line that is being made finish before it is removed", async () => {
    const { voice, engine, dir } = await downloaded({ sayMs: 30 });
    const line = voice.speak("F1", "Nearly done.");
    const gone = voice.remove();
    expect(soundKind((await line).bytes)).toBe("audio/wav");
    await gone;
    expect(existsSync(join(dir, MODEL.id))).toBe(false);
    expect(engine.calls.disposed).toBe(1);
  });

  it("is not removed while it is being downloaded", async () => {
    const { voice } = make({ fileMs: 10 });
    voice.fetch();
    await expect(voice.remove()).rejects.toThrow(/being downloaded right now/);
    await expect(voice.speak("F1", "Too soon.")).rejects.toThrow(/still being downloaded/);
    await voice.settled();
    expect(voice.downloaded()).toBe(true);
  });

  it("is no part of a Cerberus that has no folder for models: nothing is looked for, fetched or removed", async () => {
    const engine = makeEngine();
    const voice = new BuiltinVoice({ modelsDir: null, runtime: async () => engine, fetch: engine.fetch });
    expect(voice.status()).toEqual({ installed: false, downloaded: false, megabytes: 263, fetching: null, error: "" });
    voice.fetch();
    await voice.settled();
    await voice.remove();
    await expect(voice.speak("F1", "Hello.")).rejects.toThrow(/not installed/);
    expect(engine.calls.pipelines).toEqual([]);
    expect(engine.calls.fetched).toEqual([]);
  });

  it("says the part that runs it is missing when Cerberus was installed without it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-voice-"));
    dirs.push(dir);
    const voice = new BuiltinVoice({ modelsDir: dir, runtime: async () => null, installed: () => false });
    expect(voice.status().installed).toBe(false);
    await expect(voice.speak("F1", "Hello.")).rejects.toThrow(/not installed/);
    voice.fetch();
    await voice.settled();
    expect(voice.status().error).toMatch(/not installed/);
  });
});

describe("reading a line", () => {
  it("starts the model from its folder with the internet shut, tidies the text, and hands over the voice's own numbers", async () => {
    const { voice, engine, folder } = await downloaded({ soundMs: 300 });
    // As after Cerberus is started again: the model is on the PC, and not yet in memory.
    await voice.forget();
    const spoken = await voice.speak("M2", "“Stay,” she said — and smiled");
    expect(engine.calls.pipelines.at(-1)).toEqual({ task: "text-to-speech", model: folder, revision: "main", dtype: "fp32", localOnly: true, cacheDir: join(folder, "..", "..", ".."), remoteAllowed: false });
    expect(engine.env.allowRemoteModels).toBe(false);
    // M2's file, as the stand-in made it: eight twelves. Five steps, at the pace its makers set.
    expect(engine.calls.said).toEqual([{ text: '"Stay," she said - and smiled.', style: new Array(8).fill(12), steps: 5, speed: 1.05 }]);
    expect(spoken.kind).toBe("audio/wav");
    expect(soundKind(spoken.bytes)).toBe("audio/wav");
    expect(rateOf(spoken.bytes)).toBe(44_100);
    // A third of a second of sound and a fifth of a second of quiet after it.
    expect(samplesOf(spoken.bytes)).toBe(Math.round(44_100 * 0.3) + Math.round(44_100 * 0.2));
  });

  it("starts the model once, however many lines are read", async () => {
    const { voice, engine } = await downloaded();
    await voice.forget();
    const before = engine.calls.pipelines.length;
    await Promise.all([voice.speak("F1", "One."), voice.speak("F2", "Two."), voice.speak("M1", "Three.")]);
    await voice.speak("F1", "Four.");
    expect(engine.calls.pipelines.length).toBe(before + 1);
    expect(engine.calls.said.map((s) => s.text)).toEqual(["One.", "Two.", "Three.", "Four."]);
  });

  it("makes one line at a time, in the order they were asked for", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-voice-"));
    dirs.push(dir);
    const engine = makeEngine({ sayMs: 15 });
    let now = 0;
    let most = 0;
    const counting: VoiceRuntime = {
      env: engine.env,
      pipeline: async (task, model, options) => {
        const synth = await engine.pipeline(task, model, options);
        return async (text, o) => {
          most = Math.max(most, ++now);
          try {
            return await synth(text, o);
          } finally {
            now--;
          }
        };
      },
    };
    const voice = new BuiltinVoice({ modelsDir: dir, runtime: async () => counting, fetch: engine.fetch });
    voice.fetch();
    await voice.settled();
    await Promise.all(["First.", "Second.", "Third.", "Fourth."].map((line) => voice.speak("F1", line)));
    expect(most).toBe(1);
    expect(engine.calls.said.map((s) => s.text)).toEqual(["First.", "Second.", "Third.", "Fourth."]);
  });

  it("does not make a line whose listener has gone while it waited its turn", async () => {
    const { voice, engine } = await downloaded({ sayMs: 30 });
    const gone = new AbortController();
    const first = voice.speak("F1", "Still wanted.");
    const second = voice.speak("F1", "No longer wanted.", gone.signal);
    gone.abort();
    await expect(second).rejects.toThrow(/stopped before it began/);
    await first;
    // And the one after it is still made.
    await voice.speak("F1", "Wanted again.");
    expect(engine.calls.said.map((s) => s.text)).toEqual(["Still wanted.", "Wanted again."]);
  });

  it("passes over in silence a line with nothing in it the model can say, without asking the model", async () => {
    const { voice, engine } = await downloaded();
    for (const line of ["…", "— — —", "你好。", "***"]) {
      const spoken = await voice.speak("F1", line);
      expect(soundKind(spoken.bytes), line).toBe("audio/wav");
      const view = new DataView(spoken.bytes.buffer, 44);
      expect(view.getInt16(0, true)).toBe(0);
    }
    expect(engine.calls.said).toEqual([]);
  });

  it("refuses a voice it does not have, by name, before anything else", async () => {
    const { voice, engine } = await downloaded();
    await expect(voice.speak("../../secret", "Hello.")).rejects.toThrow(/no voice of that name/);
    await expect(voice.speak("X9", "Hello.")).rejects.toThrow(/no voice of that name/);
    expect(engine.calls.said).toEqual([]);
  });

  it("says in a sentence when the model fails on a line, and reads the next one", async () => {
    const { voice, opts } = await downloaded();
    opts.failSaying = "Non-zero status code returned while running Conv node";
    await expect(voice.speak("F1", "This one fails.")).rejects.toThrow("Cerberus's own voice could not read that line: Non-zero status code returned while running Conv node");
    opts.failSaying = undefined;
    expect(soundKind((await voice.speak("F1", "This one works.")).bytes)).toBe("audio/wav");
  });

  it("says so when a voice's file on this PC is damaged", async () => {
    const { voice, folder } = await downloaded();
    writeFileSync(join(folder, "voices", "F4.bin"), new Uint8Array([1, 2, 3, 4, 5]));
    await expect(voice.speak("F4", "Hello.")).rejects.toThrow(/damaged/);
    expect(soundKind((await voice.speak("F5", "Hello.")).bytes)).toBe("audio/wav");
  });

  it("measures how long a line took against how long it lasts, and says whether the model had to be started", async () => {
    const { voice } = await downloaded({ soundMs: 300, sayMs: 20 });
    await voice.forget();
    const cold = await voice.measure("F1", SAMPLE_LINE);
    expect(cold.warm).toBe(false);
    expect(cold.soundMs).toBe(500);
    expect(cold.ms).toBeGreaterThanOrEqual(15);
    const warm = await voice.measure("F1", SAMPLE_LINE);
    expect(warm.warm).toBe(true);
  });
});

// ---- as one of the kinds of voice ---------------------------------------------------------------

describe("as one of the kinds of voice", () => {
  const own: VoiceService = { id: 7, name: "Cerberus's own voice", kind: "builtin", baseUrl: "", apiKey: "", model: "" };
  beforeEach(() => forgetSpoken());

  it("is a kind of its own, with ten voices told apart by number and no address", async () => {
    expect(VOICE_KINDS).toContain("builtin");
    expect(BUILTIN_VOICES.map((v) => v.id)).toEqual(["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"]);
    expect(BUILTIN_VOICES[0]).toEqual({ id: "F1", name: "Woman 1", about: "" });
    expect(BUILTIN_VOICES[9]).toEqual({ id: "M5", name: "Man 5", about: "" });
    expect(await listVoices(own)).toEqual([...BUILTIN_VOICES]);
    expect(await tryService(own)).toBe(10);
    expect(voiceAddress(own)).toBe("");
    expect([...MODEL.voices]).toEqual(BUILTIN_VOICES.map((v) => v.id));
  });

  it("is read through the same way in as every voice, and a line heard twice is made once", async () => {
    const { voice, engine } = await downloaded();
    const first = await speak(own, "F2", "The same line.", undefined, voice);
    const again = await speak(own, "F2", "The same line.", undefined, voice);
    expect(again).toBe(first);
    expect(engine.calls.said).toHaveLength(1);
    await speak(own, "M1", "The same line.", undefined, voice);
    expect(engine.calls.said).toHaveLength(2);
  });

  it("says so where this copy of Cerberus has none", async () => {
    await expect(speak(own, "F1", "Hello.")).rejects.toThrow(/not part of this copy/);
  });
});

// ---- through the app's own addresses ------------------------------------------------------------

describe("through the app's addresses", () => {
  let t: TestApp;
  let api: Hono;
  let engine: StandInEngine;
  let opts: StandInEngineOptions;
  let builtin: BuiltinVoice;
  let models: string;

  beforeEach(() => {
    t = makeTestApp();
    models = join(t.dir, "models");
    opts = {};
    engine = makeEngine(opts);
    builtin = new BuiltinVoice({ modelsDir: models, runtime: async () => engine, fetch: engine.fetch });
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", builtinVoice: builtin });
    forgetSpoken();
  });
  afterEach(async () => {
    await builtin.settled();
    t.cleanup();
  });

  interface Answer<T> {
    status: number;
    json: T;
    headers: Headers;
    bytes: Uint8Array;
  }

  async function ask<T>(app: Hono, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer<T>> {
    const res = await app.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const bytes = new Uint8Array(await res.arrayBuffer());
    let json: unknown = null;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      // sound, or nothing
    }
    return { status: res.status, json: json as T, headers: res.headers, bytes };
  }
  const call = <T,>(method: string, path: string, body?: unknown): Promise<Answer<T>> => ask<T>(api, method, path, body);

  /** Presses the button under what its makers forbid, and waits for the download. */
  async function download(): Promise<VoicesView> {
    expect((await call("POST", "/api/voices/builtin/fetch", { agreed: true })).status).toBe(200);
    await builtin.settled();
    return (await call<VoicesView>("GET", "/api/voices")).json;
  }

  interface Story {
    id: number;
    base: string;
    reply: PlayState["messages"][number];
  }
  async function story(): Promise<Story> {
    t.connect({});
    const id = await startStory(t);
    const state = t.play.getState(t.world, id);
    return { id, base: `/api/worlds/${t.world.id}/stories/${id}`, reply: state.messages.find((m) => m.role === "narrator")! };
  }
  async function rewrite(s: Story, text: string): Promise<void> {
    expect((await call("PUT", `${s.base}/messages/${s.reply.id}`, { text })).status).toBe(200);
  }

  it("tells how it stands, and is no voice service until it has been downloaded", async () => {
    const view = (await call<VoicesView>("GET", "/api/voices")).json;
    expect(view.builtin).toEqual({ installed: true, downloaded: false, megabytes: 263, fetching: null, error: "" });
    expect(view.services).toEqual([]);
    expect(view.job.enabled).toBe(false);
    expect(view.job.narrator).toBeNull();
    // Switched on with nothing set up, it is the first thing pointed to.
    const on = (await call<VoicesView>("PUT", "/api/voices", { enabled: true })).json;
    expect(on.ready).toBe(false);
    expect(on.missing).toBe("No voice service is set up yet. Download Cerberus's own voice, which needs no key, or add a voice service: both are in Settings, under Voices, at the PC Cerberus runs on.");
    expect(engine.calls.pipelines).toEqual([]);
  });

  it("is downloaded only by the button under what its makers forbid", async () => {
    for (const body of [{}, { agreed: false }, { agreed: "yes" }, { agreed: 1 }]) {
      const res = await call<{ error: string }>("POST", "/api/voices/builtin/fetch", body);
      expect(res.status).toBe(400);
      expect(res.json.error).toBe("Read what the voice may not be used for first, then download it with the button under that.");
    }
    await builtin.settled();
    expect(engine.calls.pipelines).toEqual([]);
    expect(existsSync(models)).toBe(false);

    opts.fileMs = 10;
    const started = await call<VoicesView>("POST", "/api/voices/builtin/fetch", { agreed: true });
    expect(started.status).toBe(200);
    expect(started.json.builtin.fetching).not.toBeNull();
    expect(started.json.builtin.downloaded).toBe(false);
    expect(started.json.services).toEqual([]);
    await builtin.settled();
    expect((await call<VoicesView>("GET", "/api/voices")).json.builtin).toEqual({ installed: true, downloaded: true, megabytes: 263, fetching: null, error: "" });
  });

  it("once downloaded it is a voice to pick, the Narrator is given it, and voices stay switched off", async () => {
    const view = await download();
    expect(view.services).toEqual([{ id: 1, name: "Cerberus's own voice", kind: "builtin", baseUrl: "", hasKey: false, keyHint: "", model: "" }]);
    expect(view.job.narrator).toEqual({ service: 1, voice: "F1", label: "Woman 1" });
    // Downloading it switches nothing on.
    expect(view.job.enabled).toBe(false);
    expect(view.ready).toBe(false);
    const offered = await call<{ voices: VoiceOption[] }>("GET", "/api/voices/services/1/voices");
    expect(offered.json.voices).toEqual([...BUILTIN_VOICES]);
    // Pressing download again makes no second service.
    await download();
    expect(listVoiceServices(t.app)).toHaveLength(1);
  });

  it("never replaces a voice the Narrator already has", async () => {
    const made = await call<VoicesView>("POST", "/api/voices/services", { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" });
    const humId = made.json.services[0]!.id;
    await call("PUT", "/api/voices", { narrator: { service: humId, voice: "low", label: "Low hum" } });
    const view = await download();
    expect(view.job.narrator).toEqual({ service: humId, voice: "low", label: "Low hum" });
    expect(view.services.map((s) => s.kind)).toEqual(["pretend", "builtin"]);
  });

  it("a model that is already on the PC when Cerberus starts is found, with nothing fetched", async () => {
    await download();
    const again = makeEngine();
    const t2 = makeTestApp();
    try {
      // The same models folder, a Cerberus that knows nothing of it yet.
      const found = new BuiltinVoice({ modelsDir: models, runtime: async () => again, fetch: again.fetch });
      const api2 = createApp({ app: t2.app, worlds: t2.worlds, play: t2.play, version: "test", builtinVoice: found });
      const view = (await ask<VoicesView>(api2, "GET", "/api/voices")).json;
      expect(view.builtin.downloaded).toBe(true);
      expect(view.services.map((s) => s.kind)).toEqual(["builtin"]);
      expect(view.job.narrator?.voice).toBe("F1");
      expect(again.calls.pipelines).toEqual([]);
      expect(again.calls.fetched).toEqual([]);
    } finally {
      t2.cleanup();
    }
  });

  it("can be heard saying the one fixed sentence", async () => {
    await download();
    const res = await call("POST", "/api/voices/sample", { service: 1, voice: "M3", label: "Man 3", text: "SMUGGLED WORDS" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/wav");
    expect(soundKind(res.bytes)).toBe("audio/wav");
    expect(engine.calls.said.map((s) => s.text)).toEqual([forOwnVoice(SAMPLE_LINE)]);
    expect(engine.calls.said[0]!.style).toEqual(new Array(8).fill(13));
  });

  it("reads a reply a few sentences at a time, from the story as saved", async () => {
    await download();
    await call("PUT", "/api/voices", { enabled: true });
    const s = await story();
    const sentence = (n: number): string => `The rain came down on the yard for the ${n}th hour, and nobody at the window said a word about it.`;
    const paragraph = Array.from({ length: 9 }, (_, i) => sentence(i + 1)).join(" ");
    await rewrite(s, `${paragraph}\n\nA second paragraph, short.`);
    const expected = piecesOf(paragraph, BUILTIN_PIECE_MAX);
    expect(expected.length).toBeGreaterThan(2);
    expect(Math.max(...expected.map((p) => p.length))).toBeLessThanOrEqual(BUILTIN_PIECE_MAX);

    for (let part = 0; part < expected.length; part++) {
      const res = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0, part, text: "SMUGGLED WORDS" });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("audio/wav");
      expect(res.headers.get("x-cerberus-more")).toBe(part + 1 < expected.length ? "1" : "0");
    }
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0, part: expected.length })).status).toBe(204);
    expect(engine.calls.said.map((x) => x.text)).toEqual(expected.map(forOwnVoice));
    // The Narrator's voice, the first of the ten.
    expect(new Set(engine.calls.said.map((x) => x.style[0]))).toEqual(new Set([1]));
  });

  it("reads a person in their own voice of the ten", async () => {
    await download();
    await call("PUT", "/api/voices", { enabled: true });
    const s = await story();
    const nine = t.world.listPeople().find((p) => p.name === "Nine Coins")!;
    expect((await call("PUT", `/api/worlds/${t.world.id}/people/${nine.id}/voice`, { pick: { service: 1, voice: "F4", label: "Woman 4" } })).status).toBe(200);
    await rewrite(s, 'The kettle clicked off.\n\nNine Coins: "You are late."');
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 })).status).toBe(200);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 })).status).toBe(200);
    expect(engine.calls.said.map((x) => x.style[0])).toEqual([1, 4]);
  });

  it("reads nothing of a sealed story, and nothing while voices are off", async () => {
    await download();
    const s = await story();
    const off = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(off.status).toBe(409);
    await call("PUT", "/api/voices", { enabled: true });
    await rewrite(s, "SEALED-CANARY. Nobody may hear this until it is opened.");
    t.world.setStorySealed(s.id, true);
    const sealed = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(sealed.status).toBe(404);
    expect(engine.calls.said).toEqual([]);
  });

  it("is tried by having it read one line, which says how fast it is on this PC", async () => {
    const before = await call<BuiltinTryResult>("POST", "/api/voices/builtin/try", {});
    expect(before.json).toEqual({ ok: false, ms: 0, soundMs: 0, warm: false, error: "Cerberus's own voice is not on this PC yet. Download it in Settings, under Voices, at the PC Cerberus runs on." });
    await download();
    const found = await call<BuiltinTryResult>("POST", "/api/voices/builtin/try", {});
    expect(found.status).toBe(200);
    expect(found.json).toMatchObject({ ok: true, soundMs: 500, warm: true, error: "" });
    expect(engine.calls.said.map((x) => x.text)).toEqual([forOwnVoice(SAMPLE_LINE)]);
  });

  it("is not added, changed, tested or deleted through the addresses for voice services", async () => {
    const input = { name: "Mine", kind: "builtin", baseUrl: "", apiKey: "", model: "" };
    const add = await call<{ error: string }>("POST", "/api/voices/services", input);
    expect(add.status).toBe(400);
    expect(add.json.error).toMatch(/has its own buttons/);
    expect((await call("POST", "/api/voices/services/test", input)).status).toBe(400);
    expect(listVoiceServices(t.app)).toEqual([]);

    await download();
    expect((await call("PUT", "/api/voices/services/1", { name: "Renamed", kind: "pretend", baseUrl: "", apiKey: "", model: "" })).status).toBe(409);
    const gone = await call<{ error: string }>("DELETE", "/api/voices/services/1");
    expect(gone.status).toBe(409);
    expect(gone.json.error).toMatch(/has its own buttons/);
    expect(listVoiceServices(t.app).map((s) => [s.name, s.kind])).toEqual([["Cerberus's own voice", "builtin"]]);
    expect(builtin.downloaded()).toBe(true);
  });

  it("is removed with its own button: its files go, it is no voice to pick any more, and the Narrator has none", async () => {
    await download();
    await call("PUT", "/api/voices", { enabled: true });
    const s = await story();
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 })).status).toBe(200);

    const view = await call<VoicesView>("DELETE", "/api/voices/builtin");
    expect(view.status).toBe(200);
    expect(view.json.builtin).toEqual({ installed: true, downloaded: false, megabytes: 263, fetching: null, error: "" });
    expect(view.json.services).toEqual([]);
    expect(view.json.job.narrator).toBeNull();
    expect(getVoiceJob(t.app).narrator).toBeNull();
    expect(existsSync(join(models, MODEL.id))).toBe(false);
    // What it said before is not kept in memory to be heard again.
    const after = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(after.status).toBe(409);
    expect(after.json.error).toMatch(/No voice is picked for the Narrator/);
  });

  describe("from another device than the PC", () => {
    const PASSWORD = "gravel-otter-seventeen-lamps";
    const TUNNEL_HOST = "calm-river-example.trycloudflare.com";
    let outside: Hono;
    let cookie = "";
    const phone = <T,>(method: string, path: string, body?: unknown): Promise<Answer<T>> =>
      ask<T>(outside, method, path, body, { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", ...(cookie ? { cookie } : {}) });

    beforeEach(async () => {
      const remote = new Remote(t.app, { cost: { n: 1024, r: 8, p: 1 } });
      await remote.setPassword(PASSWORD);
      await remote.turn(true);
      outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside", builtinVoice: builtin });
      cookie = "";
    });
    const signIn = async (): Promise<void> => {
      const res = await phone("POST", "/api/login", { password: PASSWORD });
      expect(res.status).toBe(200);
      cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
    };

    it("nothing about it is answered before signing in", async () => {
      for (const [method, path] of [
        ["POST", "/api/voices/builtin/fetch"],
        ["POST", "/api/voices/builtin/try"],
        ["DELETE", "/api/voices/builtin"],
      ] as const) {
        const res = await phone<{ signIn?: boolean }>(method, path, method === "DELETE" ? undefined : { agreed: true });
        expect(res.status, `${method} ${path}`).toBe(401);
      }
      await builtin.settled();
      expect(engine.calls.pipelines).toEqual([]);
    });

    it("it cannot be downloaded, tried or removed, and can be listened to once it is there", async () => {
      await signIn();
      for (const [method, path] of [
        ["POST", "/api/voices/builtin/fetch"],
        ["POST", "/api/voices/builtin/try"],
        ["DELETE", "/api/voices/builtin"],
      ] as const) {
        const res = await phone<{ error: string }>(method, path, method === "DELETE" ? undefined : { agreed: true });
        expect(res.status, `${method} ${path}`).toBe(403);
        expect(res.json.error).toBe("That can only be done at the PC Cerberus runs on.");
      }
      await builtin.settled();
      expect(engine.calls.pipelines).toEqual([]);
      expect((await phone<VoicesView>("GET", "/api/voices")).json.builtin).toEqual({ installed: true, downloaded: false, megabytes: 263, fetching: null, error: "" });

      // Downloaded at the PC, it reads for the phone as well, and still cannot be removed from there.
      await download();
      await call("PUT", "/api/voices", { enabled: true });
      const s = await story();
      const heard = await phone("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
      expect(heard.status).toBe(200);
      expect(soundKind(heard.bytes)).toBe("audio/wav");
      expect((await phone("DELETE", "/api/voices/builtin")).status).toBe(403);
      expect(builtin.downloaded()).toBe(true);
    });
  });
});

describe("a Cerberus put together without it, as most tests are", () => {
  it("says the part is missing and fetches nothing", async () => {
    const t = makeTestApp();
    try {
      const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
      const get = await api.request("http://localhost/api/voices", { headers: { host: "localhost:42070" } });
      expect(((await get.json()) as VoicesView).builtin).toEqual({ installed: false, downloaded: false, megabytes: 263, fetching: null, error: "" });
      const res = await api.request("http://localhost/api/voices/builtin/fetch", { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: JSON.stringify({ agreed: true }) });
      expect(res.status).toBe(409);
    } finally {
      t.cleanup();
    }
  });
});
