// Reading a story aloud. These tests guard what makes it safe: it is off
// until switched on, only the words a narrator's reply shows are ever sent to
// a voice service, nothing sealed or private can be, a key never leaves the
// PC, and every service is spoken to in the way it expects. A pretend voice
// service on this machine stands in for the real ones throughout.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { parseBlocks } from "../../src/shared/blocks.ts";
import type { PlayState } from "../../src/shared/types.ts";
import {
  AUTO_LIMITS,
  DEFAULT_AUTO_LIMIT,
  DEFAULT_VOICE_JOB,
  GOOGLE_VOICES,
  PIECE_MAX,
  PRETEND_VOICES,
  SAMPLE_LINE,
  lettersOf,
  piecesOf,
  readAutoLimit,
  readFrom,
  readPick,
  readsByItself,
  replyAfter,
  saidOf,
  spokenText,
  withinLimit,
  type PersonVoices,
  type ReadableMessage,
  type VoiceOption,
  type VoiceTestResult,
  type VoicesView,
} from "../../src/shared/voice.ts";
import { createApp } from "../../src/server/app.ts";
import { UserError } from "../../src/server/errors.ts";
import type { Play } from "../../src/server/play.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { BuiltinVoice } from "../../src/server/voice/builtin.ts";
import { forgetSpoken, listVoices, pcmToWav, soundKind, speak, tryService, voiceAddress } from "../../src/server/voice/speak.ts";
import { voiceRoutes } from "../../src/server/voice/routes.ts";
import { getVoiceJob, listVoiceServices, personVoices, type VoiceService } from "../../src/server/voice/store.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { fakeVoice, MP3, tinyWav, type FakeVoice } from "../helpers/fake-voice.ts";

const KEY = "sk-voice-CANARY-0123456789";

let t: TestApp;
let api: Hono;
let voice: FakeVoice | undefined;

beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  forgetSpoken();
});
afterEach(async () => {
  t.cleanup();
  await voice?.close();
  voice = undefined;
});

interface Answer<T> {
  status: number;
  json: T;
  headers: Headers;
  bytes: Uint8Array;
  text: string;
}

async function ask<T>(app: Hono, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer<T>> {
  const res = await app.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // sound, or nothing
  }
  return { status: res.status, json: json as T, headers: res.headers, bytes, text };
}

const call = <T,>(method: string, path: string, body?: unknown): Promise<Answer<T>> => ask<T>(api, method, path, body);

const service = (over: Partial<VoiceService> = {}): VoiceService => ({ id: 1, name: "My voices", kind: "elevenlabs", baseUrl: voice?.url ?? "", apiKey: KEY, model: "", ...over });

/** Sets up one voice service through the screen's own addresses and gives the Narrator a voice on it. */
async function setUp(kind: "elevenlabs" | "google" | "openai" | "pretend" = "elevenlabs", narrator = "voice-narrator"): Promise<number> {
  const made = await call<VoicesView>("POST", "/api/voices/services", { name: "My voices", kind, baseUrl: kind === "pretend" ? "" : voice!.url, apiKey: kind === "pretend" ? "" : KEY, model: "" });
  expect(made.status).toBe(200);
  const id = made.json.services.at(-1)!.id;
  const set = await call<VoicesView>("PUT", "/api/voices", { narrator: { service: id, voice: narrator, label: "The narrator's" } });
  expect(set.status).toBe(200);
  return id;
}

const switchOn = async (): Promise<void> => {
  expect((await call<VoicesView>("PUT", "/api/voices", { enabled: true })).json.job.enabled).toBe(true);
};

interface Story {
  id: number;
  base: string;
  /** The opening reply. */
  reply: PlayState["messages"][number];
  state: PlayState;
}

async function story(): Promise<Story> {
  t.connect({});
  const id = await startStory(t);
  const state = t.play.getState(t.world, id);
  return { id, base: `/api/worlds/${t.world.id}/stories/${id}`, reply: state.messages.find((m) => m.role === "narrator")!, state };
}

/** Puts words of our own in place of what the stand-in narrator wrote. */
async function rewrite(s: Story, text: string): Promise<void> {
  expect((await call("PUT", `${s.base}/messages/${s.reply.id}`, { text })).status).toBe(200);
}

// ---- which words are said ------------------------------------------------------------

describe("which words are said", () => {
  it("takes the marks for emphasis off and changes nothing else", () => {
    expect(spokenText('She *never* said **that**. "Not once."')).toBe('She never said that. "Not once."');
    expect(spokenText("Two   spaces\nand a new line")).toBe("Two spaces and a new line");
    expect(spokenText("3 o'clock")).toBe("3 o'clock");
  });

  it("has nothing to say for a line of marks alone", () => {
    expect(spokenText("***")).toBe("");
    expect(spokenText("* * *")).toBe("");
    expect(spokenText("  …  ")).toBe("");
    expect(spokenText("")).toBe("");
  });

  it("cuts a long paragraph where sentences end, and loses no word", () => {
    const sentence = "The rain came down on the yard and nobody went out to look at it. ";
    const long = sentence.repeat(80).trim();
    const pieces = piecesOf(long);
    expect(pieces.length).toBeGreaterThan(1);
    for (const p of pieces) {
      expect(p.length).toBeLessThanOrEqual(PIECE_MAX);
      expect(p.endsWith("look at it.")).toBe(true);
    }
    expect(pieces.join(" ")).toBe(long);
    expect(piecesOf("Short.")).toEqual(["Short."]);
    expect(piecesOf("   ")).toEqual([]);
  });

  it("cuts between words when one sentence is longer than a piece", () => {
    const endless = Array.from({ length: 900 }, (_, i) => `word${i}`).join(" ");
    const pieces = piecesOf(endless, 500);
    expect(pieces.every((p) => p.length <= 500)).toBe(true);
    expect(pieces.join(" ")).toBe(endless);
  });

  it("reads from the line that was pressed to the end of the reply, skipping lines with nothing to say", () => {
    const blocks = parseBlocks('Rain.\n\n[Sarah] "You slept."\n\n***\n\nShe turns away.');
    expect(readFrom(blocks, 0)).toEqual([0, 1, 3]);
    expect(readFrom(blocks, 1)).toEqual([1, 3]);
    expect(readFrom(blocks, 2)).toEqual([3]);
    expect(readFrom(blocks, 9)).toEqual([]);
  });

  it("says something written inside the story the way the screen shows it: what it is, then its words", () => {
    const blocks = parseBlocks("Her phone lights up.\n\n[text from Hanne Lund]\nRunning late.\nStart *without* me.\n\n[sign]\n\n[letter]\n***");
    expect(blocks.map((b) => b.type)).toEqual(["narration", "drawn", "drawn", "drawn"]);
    expect(saidOf(blocks[0]!)).toBe("Her phone lights up.");
    expect(saidOf(blocks[1]!)).toBe("Message from Hanne Lund. Running late. Start without me.");
    // A written thing with no words in it is not read for its heading alone.
    expect(saidOf(blocks[2]!)).toBe("");
    expect(saidOf(blocks[3]!)).toBe("");
    expect(readFrom(blocks, 0)).toEqual([0, 1]);
  });

  it("takes a picked voice only when it is one", () => {
    expect(readPick({ service: 2, voice: " Kore ", label: "" })).toEqual({ service: 2, voice: "Kore", label: "Kore" });
    expect(readPick({ service: 0, voice: "Kore" })).toBeNull();
    expect(readPick({ service: 1.5, voice: "Kore" })).toBeNull();
    expect(readPick({ service: 1, voice: "" })).toBeNull();
    expect(readPick({ service: 1, voice: "x".repeat(201) })).toBeNull();
    expect(readPick("Kore")).toBeNull();
    expect(readPick(null)).toBeNull();
  });
});

// ---- telling sound from what is not ---------------------------------------------------

describe("what a voice service answers is looked at before it is passed on", () => {
  const text = (s: string): Uint8Array => new TextEncoder().encode(s);

  it("knows the kinds of sound a browser plays, from how they begin", () => {
    expect(soundKind(MP3)).toBe("audio/mpeg");
    expect(soundKind(Uint8Array.from([0xff, 0xfb, 0x90, 0x64, 0]))).toBe("audio/mpeg");
    expect(soundKind(tinyWav())).toBe("audio/wav");
    expect(soundKind(text("OggS and more"))).toBe("audio/ogg");
    expect(soundKind(text("fLaC and more"))).toBe("audio/flac");
    expect(soundKind(Uint8Array.from([0xff, 0xf1, 0x50, 0x80, 0]))).toBe("audio/aac");
  });

  it("takes nothing else for sound, whatever it is called", () => {
    expect(soundKind(text("<!doctype html><script>alert(1)</script>"))).toBeNull();
    expect(soundKind(text('{"error":"no"}'))).toBeNull();
    expect(soundKind(new Uint8Array(0))).toBeNull();
    // A RIFF file that is a picture, not a sound.
    expect(soundKind(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBeNull();
    expect(soundKind("ID3 as text" as unknown as Uint8Array)).toBeNull();
  });

  it("wraps bare sound into a file that says how long it is", () => {
    const wav = pcmToWav(new Uint8Array(480), 24000);
    expect(soundKind(wav)).toBe("audio/wav");
    const view = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + 480);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(480);
  });
});

// ---- each service, spoken to its own way ----------------------------------------------

describe("ElevenLabs", () => {
  it("is asked for one voice to say one text, with the key in its own header", async () => {
    voice = await fakeVoice({ key: KEY });
    const spoken = await speak(service({ model: "eleven_flash_v2_5" }), "voice/with odd?letters", "Rain ticks on the glass.");
    expect(spoken.kind).toBe("audio/mpeg");
    expect([...spoken.bytes]).toEqual([...MP3]);
    const [req] = voice.spoken();
    expect(req!.url).toBe("/v1/text-to-speech/voice%2Fwith%20odd%3Fletters?output_format=mp3_44100_128");
    expect(req!.headers["xi-api-key"]).toBe(KEY);
    expect(req!.body).toEqual({ text: "Rain ticks on the glass.", model_id: "eleven_flash_v2_5" });
  });

  it("names no model when none was chosen, so the service uses its own", async () => {
    voice = await fakeVoice();
    await speak(service(), "v1", "Rain.");
    expect(voice.spoken()[0]!.body).toEqual({ text: "Rain." });
  });

  it("lists an account's voices, every page of them", async () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ voice_id: `v${i}`, name: `Voice ${i}`, category: "premade", labels: { accent: "british", gender: "female" } }));
    voice = await fakeVoice({ key: KEY, elevenVoices: many, elevenPageSize: 2 });
    const voices = await listVoices(service());
    expect(voices.map((v) => v.id)).toEqual(["v0", "v1", "v2", "v3", "v4"]);
    expect(voices[0]).toEqual({ id: "v0", name: "Voice 0", about: "premade, british, female" });
    expect(voice.requests.map((r) => r.url)).toEqual(["/v2/voices?page_size=100", "/v2/voices?page_size=100&next_page_token=2", "/v2/voices?page_size=100&next_page_token=4"]);
    expect(await tryService(service())).toBe(5);
  });

  it("goes to ElevenLabs' own address unless another is given", () => {
    expect(voiceAddress({ kind: "elevenlabs", baseUrl: "" })).toBe("https://api.elevenlabs.io");
    expect(voiceAddress({ kind: "elevenlabs", baseUrl: "https://api.eu.residency.elevenlabs.io/" })).toBe("https://api.eu.residency.elevenlabs.io");
    expect(voiceAddress({ kind: "google", baseUrl: "" })).toBe("https://generativelanguage.googleapis.com");
    expect(voiceAddress({ kind: "openai", baseUrl: "http://localhost:8880" })).toBe("http://localhost:8880/v1");
    expect(voiceAddress({ kind: "openai", baseUrl: "" })).toBe("");
    expect(voiceAddress({ kind: "openai", baseUrl: "file:///etc/passwd" })).toBe("");
    expect(voiceAddress({ kind: "pretend", baseUrl: "http://anything" })).toBe("");
  });
});

describe("Google's Gemini voices", () => {
  it("are asked the way Google's speech guide shows, and told to keep nothing", async () => {
    voice = await fakeVoice({ key: KEY });
    const spoken = await speak(service({ kind: "google" }), "Kore", "Rain ticks on the glass.");
    expect(spoken.kind).toBe("audio/wav");
    const [req] = voice.spoken();
    expect(req!.url).toBe("/v1beta/interactions");
    expect(req!.headers["x-goog-api-key"]).toBe(KEY);
    expect(req!.body).toEqual({
      model: "gemini-3.8-flash-tts",
      input: [{ type: "user_input", content: [{ type: "text", text: "Rain ticks on the glass." }] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: "Kore" }] },
      store: false,
    });
  });

  it("makes bare sound into a file a browser plays", async () => {
    voice = await fakeVoice({ google: "bare" });
    const spoken = await speak(service({ kind: "google", model: "gemini-3.8-flash-lite-tts" }), "Puck", "Rain.");
    expect(spoken.kind).toBe("audio/wav");
    expect(new DataView(spoken.bytes.buffer, spoken.bytes.byteOffset).getUint32(24, true)).toBe(24000);
    expect(voice.spoken()[0]!.body.model).toBe("gemini-3.8-flash-lite-tts");
  });

  it("offer thirty voices, ask Google only for the custom ones beside them, and are tried without a word being read", async () => {
    voice = await fakeVoice({ key: KEY });
    expect(await listVoices(service({ kind: "google" }))).toHaveLength(30);
    expect(GOOGLE_VOICES.map((v) => v.id)).toContain("Kore");
    expect(await tryService(service({ kind: "google" }))).toBe(30);
    // The thirty are known without asking. What is asked for is the list of voices the person made themselves.
    expect(voice.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET /v1beta/voices?type=prompted&type=replicated&page_size=100",
      "GET /v1beta/models?pageSize=1",
      "GET /v1beta/voices?type=prompted&type=replicated&page_size=100",
    ]);
    expect(voice.spoken()).toHaveLength(0);
  });

  it("say so when the answer holds no sound", async () => {
    voice = await fakeVoice();
    voice.failNext(200, JSON.stringify({ id: "int_1", steps: [{ type: "model_output", content: [{ type: "text", text: "I cannot read that." }] }] }));
    await expect(speak(service({ kind: "google" }), "Kore", "Rain.")).rejects.toThrow(/no sound in it/);
  });
});

describe("a voice program that answers the OpenAI way", () => {
  it("is asked at its speech address, with the key as a bearer when there is one", async () => {
    voice = await fakeVoice({ key: KEY });
    const spoken = await speak(service({ kind: "openai", model: "kokoro" }), "af_bella", "Rain ticks on the glass.");
    expect(spoken.kind).toBe("audio/mpeg");
    const [req] = voice.spoken();
    expect(req!.url).toBe("/v1/audio/speech");
    expect(req!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(req!.body).toEqual({ model: "kokoro", input: "Rain ticks on the glass.", voice: "af_bella", response_format: "mp3" });
  });

  it("sends no key when none was given, and a name most programs take when no model was", async () => {
    voice = await fakeVoice();
    await speak(service({ kind: "openai", apiKey: "" }), "af_bella", "Rain.");
    const [req] = voice.spoken();
    expect(req!.headers.authorization).toBeUndefined();
    expect(req!.body.model).toBe("tts-1");
  });

  it("lists its voices when it keeps a list, in whichever shape", async () => {
    voice = await fakeVoice({ programVoices: ["af_bella", { id: "am_michael" }, { voice_id: "x1", name: "Custom" }, 7] });
    expect(await listVoices(service({ kind: "openai" }))).toEqual<VoiceOption[]>([
      { id: "af_bella", name: "af_bella", about: "" },
      { id: "am_michael", name: "am_michael", about: "" },
      { id: "x1", name: "Custom", about: "" },
    ]);
    expect(await tryService(service({ kind: "openai" }))).toBe(3);
  });

  it("is still there when it keeps no list: its voice is typed by name", async () => {
    voice = await fakeVoice({ programVoices: null });
    expect(await listVoices(service({ kind: "openai" }))).toEqual([]);
    expect(await tryService(service({ kind: "openai" }))).toBe(0);
    expect(voice.requests.map((r) => r.url)).toEqual(["/v1/audio/voices", "/v1/audio/voices", "/v1/models"]);
  });
});

describe("the pretend voice", () => {
  it("hums a sound file without asking anyone, lower or higher by voice", async () => {
    const low = await speak(service({ kind: "pretend", baseUrl: "", apiKey: "" }), "low", "Rain ticks on the glass.");
    const high = await speak(service({ kind: "pretend", baseUrl: "", apiKey: "" }), "high", "Rain ticks on the glass.");
    expect(low.kind).toBe("audio/wav");
    expect(soundKind(low.bytes)).toBe("audio/wav");
    expect(low.bytes.length).toBe(high.bytes.length);
    expect(Buffer.from(low.bytes).equals(Buffer.from(high.bytes))).toBe(false);
    expect(await listVoices(service({ kind: "pretend" }))).toEqual([...PRETEND_VOICES]);
    expect(await tryService(service({ kind: "pretend" }))).toBe(3);
  });
});

describe("when a voice service lets a request down", () => {
  const failed = async (status: number, body: string, type?: string): Promise<UserError> => {
    voice!.failNext(status, body, type);
    try {
      await speak(service(), "v1", `Rain, the ${status} time.`);
    } catch (err) {
      expect(err).toBeInstanceOf(UserError);
      return err as UserError;
    }
    throw new Error("it should have failed");
  };

  it("says what happened in a sentence, with the service's own words", async () => {
    voice = await fakeVoice();
    const key = await failed(401, JSON.stringify({ detail: { status: "quota_exceeded", message: "You have 12 credits left." } }));
    expect(key.message).toBe("My voices refused the key. It said: “You have 12 credits left.” Check the key in Settings, under Voices.");
    expect((await failed(404, JSON.stringify({ detail: { message: "A voice with that id was not found." } }))).message).toMatch(/doesn't know that voice or that model/);
    expect((await failed(429, JSON.stringify({ error: { message: "Rate limit reached." } }))).message).toMatch(/its limit is reached for now.*Rate limit reached/);
    expect((await failed(422, JSON.stringify({ detail: [{ loc: ["body", "text"], msg: "field required", type: "missing" }] }))).message).toMatch(/would not take the request. It said: “field required”/);
    expect((await failed(503, "upstream down", "text/plain")).message).toMatch(/having trouble on its side. It said: “upstream down”/);
  });

  it("answers in a way a tunnel leaves alone, and never passes a page of markup on", async () => {
    voice = await fakeVoice();
    const err = await failed(502, "<html><body><h1>Bad gateway</h1><script>alert(1)</script></body></html>", "text/html");
    expect(err.status).toBe(424);
    expect(err.message).toBe("My voices is having trouble on its side. Try again in a moment.");
  });

  it("never repeats the key, even when the service does", async () => {
    voice = await fakeVoice();
    const err = await failed(401, JSON.stringify({ detail: { message: `The key ${KEY} is not valid.` } }));
    expect(err.message).not.toContain(KEY);
    expect(err.message).toContain("The key •••• is not valid.");
  });

  it("refuses an answer that is not sound", async () => {
    voice = await fakeVoice();
    voice.failNext(200, "<!doctype html><p>Sign in to continue</p>", "audio/mpeg");
    await expect(speak(service(), "v1", "Rain.")).rejects.toThrow(/answered, but not with sound Cerberus can play/);
  });

  it("says when nothing is there at all", async () => {
    await expect(speak(service({ kind: "openai", baseUrl: "http://127.0.0.1:9" }), "v1", "Rain.")).rejects.toThrow(/Couldn't reach My voices: nothing answered at http:\/\/127\.0\.0\.1:9/);
    await expect(speak(service({ kind: "openai", baseUrl: "" }), "v1", "Rain.")).rejects.toThrow(/has no address Cerberus can use/);
  });

  it("is not asked twice for a line it has already said", async () => {
    voice = await fakeVoice();
    const first = await speak(service(), "v1", "Rain ticks on the glass.");
    const again = await speak(service(), "v1", "Rain ticks on the glass.");
    expect(again).toBe(first);
    expect(voice.spoken()).toHaveLength(1);
    await speak(service(), "v2", "Rain ticks on the glass.");
    expect(voice.spoken()).toHaveLength(2);
    forgetSpoken();
    await speak(service(), "v1", "Rain ticks on the glass.");
    expect(voice.spoken()).toHaveLength(3);
  });
});

// ---- off until switched on ------------------------------------------------------------

describe("voices are off until someone switches them on", () => {
  it("start off, with no service and no voice", async () => {
    expect(DEFAULT_VOICE_JOB.enabled).toBe(false);
    const view = (await call<VoicesView>("GET", "/api/voices")).json;
    expect(view).toEqual({
      job: { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: 20_000, readOn: false },
      services: [],
      ready: false,
      missing: "",
      builtin: { installed: false, downloaded: false, megabytes: 263, fetching: null, error: "" },
    });
  });

  it("read nothing while off, even with a service and a voice ready", async () => {
    voice = await fakeVoice();
    await setUp();
    const s = await story();
    const res = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/Voices are switched off/);
    expect(voice.requests).toHaveLength(0);
  });

  it("say what is missing once switched on, until the Narrator has a voice", async () => {
    await switchOn();
    let view = (await call<VoicesView>("GET", "/api/voices")).json;
    expect(view.ready).toBe(false);
    expect(view.missing).toMatch(/No voice service is set up yet/);
    const made = (await call<VoicesView>("POST", "/api/voices/services", { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" })).json;
    expect(made.missing).toMatch(/No voice is picked for the Narrator yet/);
    const s = await story();
    const res = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/No voice is picked for the Narrator yet/);
    view = (await call<VoicesView>("PUT", "/api/voices", { narrator: { service: made.services[0]!.id, voice: "low", label: "Low hum" } })).json;
    expect(view.ready).toBe(true);
    expect(view.missing).toBe("");
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 })).status).toBe(200);
  });

  it("keep the switch, the voice and the speed, each changed alone", async () => {
    const id = await setUp("pretend", "low");
    await call("PUT", "/api/voices", { speed: 1.25 });
    await switchOn();
    expect(getVoiceJob(t.app)).toEqual({ enabled: true, narrator: { service: id, voice: "low", label: "The narrator's" }, speed: 1.25, auto: false, autoLimit: 20_000, readOn: false });
    expect((await call<VoicesView>("PUT", "/api/voices", { speed: 99 })).json.job.speed).toBe(2);
    expect((await call<VoicesView>("PUT", "/api/voices", { enabled: false })).json.job).toMatchObject({ enabled: false, narrator: { voice: "low" } });
    expect((await call("PUT", "/api/voices", { narrator: { service: 999, voice: "x", label: "x" } })).status).toBe(404);
    expect((await call("PUT", "/api/voices", { narrator: "Kore" })).status).toBe(400);
  });
});

// ---- reading without a press, and reading on --------------------------------------------

describe("reading new replies by themselves, and reading on into the next reply", () => {
  const line = (id: number, role: string, text: string, status: string | null = "done", variantId = id * 10): ReadableMessage => ({
    id,
    role,
    text,
    variant: status === null ? null : { id: variantId, status },
  });

  it("are both off until someone switches them on, and nothing but a plain yes does", async () => {
    expect(DEFAULT_VOICE_JOB).toMatchObject({ auto: false, readOn: false, autoLimit: DEFAULT_AUTO_LIMIT });
    await setUp("pretend", "low");
    await switchOn();
    // Voices switched on does not switch either of them on.
    expect(getVoiceJob(t.app)).toMatchObject({ enabled: true, auto: false, readOn: false });
    for (const not of ["yes", 1, "true", null, {}]) {
      const job = (await call<VoicesView>("PUT", "/api/voices", { auto: not, readOn: not })).json.job;
      expect(job).toMatchObject({ auto: false, readOn: false });
    }
    // Whatever a settings file holds there, only true counts.
    t.app.setSetting("voice.job", { enabled: true, auto: "on", readOn: 1, autoLimit: -5 });
    expect(getVoiceJob(t.app)).toMatchObject({ auto: false, readOn: false, autoLimit: DEFAULT_AUTO_LIMIT });
  });

  it("are kept, each changed alone, and leave the rest as it was", async () => {
    const id = await setUp("pretend", "low");
    await switchOn();
    expect((await call<VoicesView>("PUT", "/api/voices", { auto: true })).json.job).toMatchObject({ auto: true, readOn: false, enabled: true });
    expect((await call<VoicesView>("PUT", "/api/voices", { readOn: true })).json.job).toMatchObject({ auto: true, readOn: true });
    expect((await call<VoicesView>("PUT", "/api/voices", { autoLimit: 50_000 })).json.job).toMatchObject({ auto: true, readOn: true, autoLimit: 50_000 });
    expect((await call<VoicesView>("PUT", "/api/voices", { auto: false })).json.job).toMatchObject({ auto: false, readOn: true, autoLimit: 50_000 });
    expect(getVoiceJob(t.app)).toEqual({ enabled: true, narrator: { service: id, voice: "low", label: "The narrator's" }, speed: 1, auto: false, autoLimit: 50_000, readOn: true });
    // Switching voices off keeps them for the day voices are switched on again, and reads nothing meanwhile.
    await call("PUT", "/api/voices", { auto: true, enabled: false });
    const s = await story();
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 })).status).toBe(409);
  });

  it("take only a limit the screen offers: anything else is the usual one, and nothing is no limit", async () => {
    expect(AUTO_LIMITS).toContain(DEFAULT_AUTO_LIMIT);
    for (const limit of AUTO_LIMITS) expect(readAutoLimit(limit)).toBe(limit);
    for (const odd of [7, -1, 1e9, "5000", null, undefined, Number.NaN]) expect(readAutoLimit(odd)).toBe(DEFAULT_AUTO_LIMIT);
    expect((await call<VoicesView>("PUT", "/api/voices", { autoLimit: 123 })).json.job.autoLimit).toBe(DEFAULT_AUTO_LIMIT);
    expect((await call<VoicesView>("PUT", "/api/voices", { autoLimit: 0 })).json.job.autoLimit).toBe(0);
  });

  it("read a reply by itself only once it is written, whole, and still the version on screen", () => {
    const asked = { messageId: 4, variantId: 40 };
    const before = [line(1, "narrator", "The opening."), line(3, "player", "I knock.", null)];
    // Nothing was asked for from this screen: nothing is read.
    expect(readsByItself(null, [...before, line(4, "narrator", "The door opens.")], false)).toBe("leave");
    // Still being written, by either sign.
    expect(readsByItself(asked, [...before, line(4, "narrator", "The door", "writing")], true)).toBe("wait");
    expect(readsByItself(asked, [...before, line(4, "narrator", "The door opens.")], true)).toBe("wait");
    expect(readsByItself(asked, [...before, line(4, "narrator", "The door", "writing")], false)).toBe("wait");
    // Written.
    expect(readsByItself(asked, [...before, line(4, "narrator", "The door opens.")], false)).toBe("read");
    // Stopped, failed, empty, taken back, or another version showing: left alone for good.
    expect(readsByItself(asked, [...before, line(4, "narrator", "The door", "stopped")], false)).toBe("leave");
    expect(readsByItself(asked, [...before, line(4, "narrator", "", "failed")], false)).toBe("leave");
    expect(readsByItself(asked, [...before, line(4, "narrator", "  ")], false)).toBe("leave");
    expect(readsByItself(asked, before, false)).toBe("leave");
    expect(readsByItself(asked, [...before, line(4, "narrator", "Another telling.", "done", 41)], false)).toBe("leave");
    // Never anything but what the narrator wrote.
    expect(readsByItself({ messageId: 3, variantId: 30 }, [line(3, "player", "I knock.", "done")], false)).toBe("leave");
  });

  it("count what a reply sends in letters as they are said, and keep to the limit", () => {
    const blocks = parseBlocks('The **kettle** clicks off.\n\n***\n\n[Sarah] "Sit down."', { knownNames: ["Sarah"] });
    const which = readFrom(blocks, 0);
    // The marks for emphasis are not said, a line of marks alone is not read, and a name over a line is not said.
    expect(lettersOf(blocks, which)).toBe("The kettle clicks off.".length + '"Sit down."'.length);
    expect(lettersOf(blocks, [])).toBe(0);
    expect(lettersOf(blocks, [99])).toBe(0);
    expect(withinLimit(0, 5_000, 5_000)).toBe(true);
    expect(withinLimit(1, 5_000, 5_000)).toBe(false);
    expect(withinLimit(4_990, 11, 5_000)).toBe(false);
    // No limit is no limit.
    expect(withinLimit(1e9, 1e9, 0)).toBe(true);
  });

  it("go on to the next thing the narrator wrote, passing over what was typed, a roll, and anything unfinished", () => {
    const names = ["Sarah"];
    const lines = [
      line(1, "narrator", "The opening.\n\nIt rains."),
      line(2, "player", "I knock.", null),
      line(3, "event", "A roll of the dice.", null),
      line(4, "narrator", "", "failed"),
      line(5, "narrator", "***"),
      line(6, "narrator", '[Sarah] "Sit down."\n\n***\n\nShe pours.'),
      line(7, "player", "I sit.", null),
      line(8, "narrator", "She waits", "writing"),
    ];
    // The paragraphs of the next reply that have something to say, by their place in it.
    expect(replyAfter(lines, 1, names)).toEqual({ messageId: 6, blocks: [0, 2] });
    // From something that is not the narrator's, too: the next reply is the same one.
    expect(replyAfter(lines, 2, names)).toEqual({ messageId: 6, blocks: [0, 2] });
    // A reply still being written is not read on into. That is the story's newest words.
    expect(replyAfter(lines, 6, names)).toBeNull();
    expect(replyAfter(lines, 8, names)).toBeNull();
    // A reply that is no longer in the story leads nowhere.
    expect(replyAfter(lines, 99, names)).toBeNull();
    expect(replyAfter([], 1, names)).toBeNull();
  });

  it("put a limit into words, and count one visit's reading", async () => {
    const { allowance, limitInWords, limitSentence, storyBegunHere, takeBegunHere, asked } = await import("../../src/web/voice/byItself.ts");
    expect(AUTO_LIMITS.map(limitInWords)).toEqual([
      "About 5 minutes (5,000 letters)",
      "About 20 minutes (20,000 letters)",
      "About an hour (50,000 letters)",
      "About 3 hours (150,000 letters)",
      "No limit",
    ]);
    expect(limitSentence(5_000)).toMatch(/has stopped for this visit.*about 5 minutes \(5,000 letters\).*The play button still reads any line/);

    expect(allowance.spent()).toBe(0);
    expect(allowance.room(5_000, 5_000)).toBe(true);
    allowance.count(3_000);
    allowance.count(1_500);
    expect(allowance.spent()).toBe(4_500);
    expect(allowance.room(500, 5_000)).toBe(true);
    expect(allowance.room(501, 5_000)).toBe(false);
    expect(allowance.room(1e6, 0)).toBe(true);
    // That the limit is reached is said once in a visit.
    expect(allowance.tellOnce()).toBe(true);
    expect(allowance.tellOnce()).toBe(false);

    // The story a screen has just begun is known once, on that story's page only.
    storyBegunHere("w1", 7);
    expect(takeBegunHere("w1", 8)).toBe(false);
    expect(takeBegunHere("w2", 7)).toBe(false);
    expect(takeBegunHere("w1", 7)).toBe(true);
    expect(takeBegunHere("w1", 7)).toBe(false);

    // A reply is settled once.
    expect(asked.isSettled("w1/7/4:40")).toBe(false);
    asked.settle("w1/7/4:40");
    expect(asked.isSettled("w1/7/4:40")).toBe(true);
    expect(asked.isSettled("w1/7/4:41")).toBe(false);
  });
});

// ---- only what a reply shows -----------------------------------------------------------

describe("only the words a narrator's reply shows are sent to a voice service", () => {
  beforeEach(async () => {
    voice = await fakeVoice({ key: KEY });
  });

  it("reads each paragraph as the story holds it: narration in the Narrator's voice, a person in their own", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    const sarah = personId(t.world, "Sarah");
    const serviceId = listVoiceServices(t.app)[0]!.id;
    expect((await call("PUT", `/api/worlds/${t.world.id}/people/${sarah}/voice`, { pick: { service: serviceId, voice: "voice-sarah", label: "Hers" } })).status).toBe(200);
    await rewrite(s, 'Rain *ticks* against the window.\n\n[Sarah] "You slept through the **night**."\n\n[Somebody New] "Did I?"');

    const first = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("audio/mpeg");
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(first.headers.get("x-cerberus-more")).toBe("0");
    expect([...first.bytes]).toEqual([...MP3]);
    await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 });
    await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 2 });

    expect(voice!.texts()).toEqual(["Rain ticks against the window.", '"You slept through the night."', '"Did I?"']);
    // Sarah in her own voice. Narration, and someone with no voice, in the Narrator's.
    expect(voice!.spoken().map((r) => r.url.split("?")[0])).toEqual(["/v1/text-to-speech/voice-narrator", "/v1/text-to-speech/voice-sarah", "/v1/text-to-speech/voice-narrator"]);
  });

  it("reads a message or a letter in the Narrator's voice, under the words that say what it is", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    const sarah = personId(t.world, "Sarah");
    const serviceId = listVoiceServices(t.app)[0]!.id;
    await call("PUT", `/api/worlds/${t.world.id}/people/${sarah}/voice`, { pick: { service: serviceId, voice: "voice-sarah", label: "Hers" } });
    await rewrite(s, "Sam's phone lights up on the table.\n\n[text from Sarah]\nWhere are you?\nI made dinner.");
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 })).status).toBe(200);
    expect(voice!.texts()).toEqual(["Message from Sarah. Where are you? I made dinner."]);
    // She wrote it, but nobody is speaking: it is read by the Narrator.
    expect(voice!.spoken()[0]!.url).toContain("/v1/text-to-speech/voice-narrator");
  });

  it("takes no words from the screen: only where they are", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    await rewrite(s, "Rain ticks against the window.");
    const res = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0, text: "SMUGGLED WORDS", input: "SMUGGLED WORDS", voice: "someone-else" });
    expect(res.status).toBe(200);
    expect(voice!.texts()).toEqual(["Rain ticks against the window."]);
    expect(JSON.stringify(voice!.requests)).not.toContain("SMUGGLED");
    expect(voice!.spoken()[0]!.url).toContain("/voice-narrator");
  });

  it("never reads a private note, what you typed, or a line that is not the narrator's", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    expect((await call("POST", `${s.base}/send`, { text: "I put the kettle on. PLAYER-CANARY", note: "Make her lie about the dog. NOTE-CANARY" })).status).toBe(200);
    await t.play.settled(t.world, s.id);
    const state = t.play.getState(t.world, s.id);
    const mine = state.messages.find((m) => m.role === "player")!;
    const event = state.messages.find((m) => m.role === "event")!;
    expect(mine.note).toContain("NOTE-CANARY");

    for (const m of [mine, event]) {
      const res = await call<{ error: string }>("POST", `${s.base}/speak`, { message: m.id, block: 0 });
      expect(res.status, m.role).toBe(404);
    }
    // Every paragraph of every reply, read to the end.
    for (const m of state.messages.filter((x) => x.role === "narrator")) {
      const blocks = parseBlocks(m.text, { knownNames: state.people.map((p) => p.name) });
      for (let i = 0; i < blocks.length; i++) expect((await call("POST", `${s.base}/speak`, { message: m.id, block: i })).status).toBeLessThan(300);
    }
    const sent = JSON.stringify(voice!.requests);
    expect(voice!.spoken().length).toBeGreaterThan(3);
    expect(sent).not.toContain("NOTE-CANARY");
    expect(sent).not.toContain("PLAYER-CANARY");
    // And what was sent is word for word what those replies show.
    const shown = state.messages.filter((x) => x.role === "narrator").flatMap((m) => parseBlocks(m.text, { knownNames: state.people.map((p) => p.name) }).map((b) => spokenText(b.text)));
    // A line said before in the same voice is not asked for twice, so each is there once.
    expect(voice!.texts()).toEqual([...new Set(shown.filter(Boolean))]);
  });

  it("cannot read a sealed story at all", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    await rewrite(s, "SEALED-CANARY. Nobody may read this until it is opened.");
    t.world.setStorySealed(s.id, true);
    const res = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(res.status).toBe(404);
    expect(res.json.error).toBe("That story doesn't exist in this world.");
    expect(voice!.requests).toHaveLength(0);
    // Opened again, it reads like any other.
    t.world.setStorySealed(s.id, false);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 })).status).toBe(200);
  });

  it("does not rest on the order the addresses were set up in: the reading address checks the seal itself", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    await rewrite(s, "SEALED-CANARY. Nobody may read this until it is opened.");
    t.world.setStorySealed(s.id, true);
    // The voice addresses alone, with none of the app's own guards in front of them.
    const bare = new Hono();
    bare.onError((err, c) => c.json({ error: err.message }, err instanceof UserError ? (err.status as 400) : 500));
    voiceRoutes(bare, { app: t.app, play: t.play, builtin: new BuiltinVoice({ modelsDir: null }), outside: false, world: () => t.world, id: (c, name) => Number(c.req.param(name)) });
    const res = await ask<{ error: string }>(bare, "POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(res.status).toBe(404);
    expect(res.json.error).toBe("That story doesn't exist in this world.");
    expect(voice!.requests).toHaveLength(0);
  });

  it("waits for a reply to be finished before reading it, and reads the ones before it meanwhile", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    expect((await call("POST", `${s.base}/send`, { text: "I put the kettle on.", note: "" })).status).toBe(200);
    await t.play.settled(t.world, s.id);
    const replies = t.play.getState(t.world, s.id).messages.filter((m) => m.role === "narrator");
    expect(replies.length).toBe(2);
    // The same addresses, told that the newest reply is still being written.
    const writing = Object.create(t.play, { isWriting: { value: () => true } }) as Play;
    const bare = new Hono();
    bare.onError((err, c) => c.json({ error: err.message }, err instanceof UserError ? (err.status as 400) : 500));
    voiceRoutes(bare, { app: t.app, play: writing, builtin: new BuiltinVoice({ modelsDir: null }), outside: false, world: () => t.world, id: (c, name) => Number(c.req.param(name)) });
    const newest = await ask<{ error: string }>(bare, "POST", `${s.base}/speak`, { message: replies[1]!.id, block: 0 });
    expect(newest.status).toBe(409);
    expect(newest.json.error).toMatch(/still being written/);
    expect(voice!.requests).toHaveLength(0);
    expect((await ask(bare, "POST", `${s.base}/speak`, { message: replies[0]!.id, block: 0 })).status).toBe(200);
  });

  it("tries a voice with one fixed sentence, and nothing of a story", async () => {
    const id = await setUp();
    const res = await call("POST", "/api/voices/sample", { service: id, voice: "voice-narrator", label: "x", text: "SMUGGLED WORDS" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(voice!.texts()).toEqual([SAMPLE_LINE]);
    expect((await call("POST", "/api/voices/sample", { service: 999, voice: "x", label: "x" })).status).toBe(404);
  });

  it("says a long paragraph in pieces, and tells the screen when there is more", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    // Sixty sentences, each its own, so that no piece is the same as another.
    const long = Array.from({ length: 60 }, (_, i) => `The rain came down on yard number ${i + 1} and nobody went out to look at it.`).join(" ");
    await rewrite(s, long);
    const pieces = piecesOf(long);
    expect(pieces.length).toBe(3);
    const mores: string[] = [];
    for (let part = 0; part < pieces.length; part++) {
      const res = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0, part });
      expect(res.status).toBe(200);
      mores.push(res.headers.get("x-cerberus-more")!);
    }
    expect(mores).toEqual(["1", "1", "0"]);
    expect(voice!.texts()).toEqual(pieces);
    const past = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0, part: 3 });
    expect(past.status).toBe(204);
    expect(past.bytes.length).toBe(0);
  });

  it("answers with nothing for a line that has nothing to say, and asks no service", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    await rewrite(s, "Rain.\n\n***\n\nMore rain.");
    const res = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 });
    expect(res.status).toBe(204);
    expect(voice!.requests).toHaveLength(0);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 7 })).status).toBe(404);
    expect((await call("POST", `${s.base}/speak`, { message: 99999, block: 0 })).status).toBe(404);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: -1 })).status).toBe(400);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id })).status).toBe(400);
  });

  it("passes the service's own reason on when a line cannot be read", async () => {
    await setUp();
    await switchOn();
    const s = await story();
    await rewrite(s, "Rain ticks against the window.");
    voice!.failNext(401, JSON.stringify({ detail: { status: "quota_exceeded", message: "This request exceeds your quota." } }));
    const res = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(res.status).toBe(424);
    expect(res.json.error).toBe("My voices refused the key. It said: “This request exceeds your quota.” Check the key in Settings, under Voices.");
  });

  it("reads someone in the Narrator's voice once their own voice's service is gone", async () => {
    const narratorService = await setUp();
    await switchOn();
    const other = (await call<VoicesView>("POST", "/api/voices/services", { name: "Other", kind: "openai", baseUrl: voice!.url, apiKey: KEY, model: "" })).json.services.at(-1)!.id;
    const s = await story();
    const sarah = personId(t.world, "Sarah");
    await call("PUT", `/api/worlds/${t.world.id}/people/${sarah}/voice`, { pick: { service: other, voice: "af_bella", label: "Bella" } });
    await rewrite(s, '[Sarah] "You slept."');
    await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(voice!.spoken().at(-1)!.url).toBe("/v1/audio/speech");
    expect((await call("DELETE", `/api/voices/services/${other}`)).status).toBe(200);
    await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(voice!.spoken().at(-1)!.url).toContain("/v1/text-to-speech/voice-narrator");
    expect(narratorService).not.toBe(other);
  });
});

// ---- keys stay on the PC -----------------------------------------------------------------

describe("a voice service's key", () => {
  beforeEach(async () => {
    voice = await fakeVoice({ key: KEY, elevenVoices: [{ voice_id: "v1", name: "One" }] });
  });

  it("is never sent back, only its last letters, and an empty box keeps it", async () => {
    const made = await call<VoicesView>("POST", "/api/voices/services", { name: "My voices", kind: "elevenlabs", baseUrl: voice!.url, apiKey: KEY, model: "" });
    expect(made.text).not.toContain(KEY);
    expect(made.json.services).toEqual([{ id: 1, name: "My voices", kind: "elevenlabs", baseUrl: voice!.url, hasKey: true, keyHint: "••••6789", model: "" }]);
    const changed = await call<VoicesView>("PUT", "/api/voices/services/1", { name: "Renamed", kind: "elevenlabs", baseUrl: `${voice!.url}/`, apiKey: "", model: "eleven_v3" });
    expect(changed.json.services[0]).toMatchObject({ name: "Renamed", hasKey: true, keyHint: "••••6789", model: "eleven_v3", baseUrl: voice!.url });
    expect(listVoiceServices(t.app)[0]!.apiKey).toBe(KEY);
    for (const path of ["/api/voices", "/api/state", "/api/voices/services/1/voices"]) expect((await call("GET", path)).text, path).not.toContain(KEY);
    expect((await call("PUT", "/api/voices/services/77", { name: "x", kind: "pretend", baseUrl: "", apiKey: "", model: "" })).status).toBe(404);
  });

  it("is tried without a word being read, using the saved key when the box is empty", async () => {
    await call("POST", "/api/voices/services", { name: "My voices", kind: "elevenlabs", baseUrl: voice!.url, apiKey: KEY, model: "" });
    const ok = await call<VoiceTestResult>("POST", "/api/voices/services/test", { id: 1, name: "My voices", kind: "elevenlabs", baseUrl: voice!.url, apiKey: "", model: "" });
    expect(ok.json).toMatchObject({ ok: true, voices: 1, error: "" });
    const wrong = await call<VoiceTestResult>("POST", "/api/voices/services/test", { name: "New", kind: "elevenlabs", baseUrl: voice!.url, apiKey: "sk-wrong-key-000000", model: "" });
    expect(wrong.status).toBe(200);
    expect(wrong.json.ok).toBe(false);
    expect(wrong.json.error).toMatch(/New refused the key. It said: “Invalid API key”/);
    expect(wrong.text).not.toContain("sk-wrong-key-000000");
    expect(voice!.spoken()).toHaveLength(0);
  });

  it("turns away a service with no name, no kind or an address that is not one", async () => {
    const bad = async (over: Record<string, unknown>): Promise<number> => (await call("POST", "/api/voices/services", { name: "x", kind: "openai", baseUrl: voice!.url, apiKey: "", model: "", ...over })).status;
    expect(await bad({ name: "  " })).toBe(400);
    expect(await bad({ kind: "telepathy" })).toBe(400);
    expect(await bad({ baseUrl: "localhost:8880" })).toBe(400);
    expect(await bad({ baseUrl: "file:///etc/passwd" })).toBe(400);
    expect(await bad({ baseUrl: "" })).toBe(400);
    expect(await bad({ kind: "elevenlabs", baseUrl: "" })).toBe(200);
    // The pretend voice keeps no address and no key, whatever was typed.
    await call("POST", "/api/voices/services", { name: "Hum", kind: "pretend", baseUrl: "http://somewhere", apiKey: "sk-not-kept-123456", model: "x" });
    expect(listVoiceServices(t.app).at(-1)).toMatchObject({ kind: "pretend", baseUrl: "", apiKey: "", model: "" });
  });

  it("goes when its service is deleted, and takes the Narrator's voice with it", async () => {
    const id = await setUp();
    await switchOn();
    const view = (await call<VoicesView>("DELETE", `/api/voices/services/${id}`)).json;
    expect(view.services).toEqual([]);
    expect(view.job.narrator).toBeNull();
    expect(view.ready).toBe(false);
    expect(JSON.stringify(t.app.db.everything())).not.toContain(KEY);
    // A new service never takes the number of one that is gone.
    const next = (await call<VoicesView>("POST", "/api/voices/services", { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" })).json;
    expect(next.services[0]!.id).toBe(id + 1);
  });
});

describe("from another device than the PC", () => {
  const PASSWORD = "gravel-otter-seventeen-lamps";
  const TUNNEL_HOST = "calm-river-example.trycloudflare.com";
  let outside: Hono;
  let cookie = "";

  const phone = <T,>(method: string, path: string, body?: unknown): Promise<Answer<T>> =>
    ask<T>(outside, method, path, body, { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", ...(cookie ? { cookie } : {}) });

  beforeEach(async () => {
    voice = await fakeVoice({ key: KEY, elevenVoices: [{ voice_id: "v1", name: "One" }] });
    const remote = new Remote(t.app, { cost: { n: 1024, r: 8, p: 1 } });
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
    cookie = "";
  });

  const signIn = async (): Promise<void> => {
    const res = await phone("POST", "/api/login", { password: PASSWORD });
    expect(res.status).toBe(200);
    cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
  };

  it("nothing about voices is answered before signing in", async () => {
    await setUp();
    const s = await story();
    for (const [method, path] of [
      ["GET", "/api/voices"],
      ["PUT", "/api/voices"],
      ["GET", "/api/voices/services/1/voices"],
      ["POST", "/api/voices/sample"],
      ["POST", "/api/voices/services"],
      ["GET", `/api/worlds/${t.world.id}/voices`],
      ["POST", `${s.base}/speak`],
    ] as const) {
      const res = await phone<{ signIn?: boolean }>(method, path, method === "GET" ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(res.json.signIn).toBe(true);
    }
    expect(voice!.requests).toHaveLength(0);
  });

  it("a voice service can be added, changed, tried and deleted, and its key is never told", async () => {
    await setUp();
    await signIn();
    const added = await phone<VoicesView>("POST", "/api/voices/services", { name: "Theirs", kind: "openai", baseUrl: "http://10.0.0.5:8880", apiKey: "sk-from-outside-1234", model: "" });
    expect(added.status).toBe(200);
    expect(added.text).not.toContain("sk-from-outside");
    expect(added.text).not.toContain(KEY);
    const id = added.json.services.at(-1)!.id;
    expect((await phone("PUT", `/api/voices/services/${id}`, { name: "Renamed", kind: "openai", baseUrl: "http://10.0.0.5:8880", apiKey: "", model: "" })).status).toBe(200);
    expect(listVoiceServices(t.app).find((s) => s.id === id)).toMatchObject({ name: "Renamed", apiKey: "sk-from-outside-1234" });
    expect((await phone("DELETE", `/api/voices/services/${id}`)).status).toBe(200);
    expect(listVoiceServices(t.app)).toHaveLength(1);
    const saved = { id: 1, name: "My voices", kind: "elevenlabs", baseUrl: voice!.url, apiKey: "", model: "" };
    expect((await phone<{ ok: boolean }>("POST", "/api/voices/services/test", saved)).json.ok).toBe(true);
  });

  it("a saved key is not sent to another address unless it is typed again", async () => {
    await setUp();
    await signIn();
    const asked = voice!.requests.length;
    const moved = { id: 1, name: "My voices", kind: "elevenlabs", baseUrl: "http://127.0.0.1:9", apiKey: "", model: "" };
    for (const [method, path, body] of [
      ["PUT", "/api/voices/services/1", moved],
      ["POST", "/api/voices/services/test", moved],
      ["PUT", "/api/voices/services/1", { ...moved, kind: "openai", baseUrl: voice!.url }],
    ] as const) {
      const res = await phone<{ error: string }>(method, path, body);
      expect(res.status, `${method} ${path}`).toBe(409);
      expect(res.json.error).toMatch(/Type the key again/);
    }
    expect(voice!.requests).toHaveLength(asked);
    expect(listVoiceServices(t.app)[0]).toMatchObject({ baseUrl: voice!.url, apiKey: KEY });
    expect((await phone("PUT", "/api/voices/services/1", { ...moved, apiKey: "typed-again" })).status).toBe(200);
    expect(listVoiceServices(t.app)[0]).toMatchObject({ baseUrl: "http://127.0.0.1:9", apiKey: "typed-again" });
  });

  it("a story can still be listened to, and a voice picked and heard", async () => {
    await setUp();
    await signIn();
    const s = await story();
    await rewrite(s, "Rain ticks against the window.");
    expect((await phone<VoicesView>("PUT", "/api/voices", { enabled: true })).json.ready).toBe(true);
    expect((await phone<{ voices: VoiceOption[] }>("GET", "/api/voices/services/1/voices")).json.voices).toEqual([{ id: "v1", name: "One", about: "" }]);
    const sarah = personId(t.world, "Sarah");
    expect((await phone("PUT", `/api/worlds/${t.world.id}/people/${sarah}/voice`, { pick: { service: 1, voice: "v1", label: "One" } })).status).toBe(200);
    expect((await phone("POST", "/api/voices/sample", { service: 1, voice: "v1", label: "One" })).status).toBe(200);
    const res = await phone("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(voice!.texts()).toEqual([SAMPLE_LINE, "Rain ticks against the window."]);
  });

  it("is told that a voice program did not answer, in words that fit another device", async () => {
    // A voice program on the PC that is not running: nothing listens at its address.
    const gone = "http://127.0.0.1:9";
    const made = await call<VoicesView>("POST", "/api/voices/services", { name: "Kitchen voice", kind: "openai", baseUrl: gone, apiKey: "", model: "" });
    const id = made.json.services.at(-1)!.id;
    await call("PUT", "/api/voices", { enabled: true, narrator: { service: id, voice: "alloy", label: "Alloy" } });
    const s = await story();
    await rewrite(s, "Rain ticks against the window.");
    await signIn();

    // At the PC the sentence says where nothing answered, so it can be put right there.
    const here = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(here.status).toBe(424);
    expect(here.json.error).toBe(`Couldn't reach Kitchen voice: nothing answered at ${gone}. If it is a program on this PC, check that it is running.`);

    // Another device hears the same, and that the program is on the PC, not on it: from a story's line, and from a voice being tried.
    for (const [path, body] of [
      [`${s.base}/speak`, { message: s.reply.id, block: 0 }],
      ["/api/voices/sample", { service: id, voice: "alloy", label: "Alloy" }],
    ] as const) {
      const there = await phone<{ error: string }>("POST", path, body);
      expect(there.status, path).toBe(424);
      expect(there.json.error, path).toBe("Couldn't reach Kitchen voice: nothing answered at http://127.0.0.1:9. If it is a program on the PC Cerberus runs on, check there that it is running.");
    }
  });
});

// ---- each person's own voice ----------------------------------------------------------

describe("a person's own voice", () => {
  it("is kept with their world, picked and taken away again", async () => {
    const id = await setUp("pretend", "low");
    const sarah = personId(t.world, "Sarah");
    const path = `/api/worlds/${t.world.id}/people/${sarah}/voice`;
    expect((await call<{ voices: PersonVoices }>("GET", `/api/worlds/${t.world.id}/voices`)).json.voices).toEqual({});
    const set = await call<{ voices: PersonVoices }>("PUT", path, { pick: { service: id, voice: "high", label: "High hum" } });
    expect(set.json.voices).toEqual({ [sarah]: { service: id, voice: "high", label: "High hum" } });
    // It is in the world's own file, so it comes along when the world is backed up or moved.
    expect(JSON.parse(t.world.getMeta("voices"))).toEqual({ [sarah]: { service: id, voice: "high", label: "High hum" } });
    expect((await call<{ voices: PersonVoices }>("PUT", path, { pick: null })).json.voices).toEqual({});
  });

  it("is turned away for someone who is not in the world, a voice that is not one, or a service that is gone", async () => {
    const id = await setUp("pretend", "low");
    const sarah = personId(t.world, "Sarah");
    expect((await call("PUT", `/api/worlds/${t.world.id}/people/99999/voice`, { pick: { service: id, voice: "high", label: "x" } })).status).toBe(404);
    expect((await call("PUT", `/api/worlds/${t.world.id}/people/${sarah}/voice`, { pick: { service: id, voice: "" } })).status).toBe(400);
    expect((await call("PUT", `/api/worlds/${t.world.id}/people/${sarah}/voice`, { pick: { service: 999, voice: "high", label: "x" } })).status).toBe(404);
    expect(personVoices(t.world)).toEqual({});
  });

  it("reads whatever a world file holds there without trusting it", () => {
    t.world.setMeta("voices", '{"3":{"service":1,"voice":"ok","label":"Fine"},"x":{"service":1,"voice":"no"},"4":{"service":"1","voice":"no"},"5":"Kore"}');
    expect(personVoices(t.world)).toEqual({ "3": { service: 1, voice: "ok", label: "Fine" } });
    t.world.setMeta("voices", "not json at all");
    expect(personVoices(t.world)).toEqual({});
    t.world.setMeta("voices", "[1,2,3]");
    expect(personVoices(t.world)).toEqual({});
  });
});

describe("what the page may play", () => {
  it("lets a page play sound it fetched itself, and from nowhere else", async () => {
    const res = await api.request("http://localhost/api/voices", { headers: { host: "localhost:42070" } });
    const rules = res.headers.get("content-security-policy") ?? "";
    expect(rules).toContain("media-src 'self' blob:");
    expect(rules).toContain("connect-src 'self'");
  });
});
