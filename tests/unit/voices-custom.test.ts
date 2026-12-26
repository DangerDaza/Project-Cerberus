// Custom voices, kept by Google: listed beside the voices that
// come with the service, made from a description or from a recording, and
// deleted. These tests guard what makes that safe: it happens at the PC only,
// the key goes to Google and nowhere else, nothing is asked of Google before
// what was typed has been looked at, a recording is passed on only with the
// agreement beside it, and a voice Google no longer keeps never stops a
// reading. A stand-in on this machine answers for Google throughout: no test
// makes a real voice or reaches a real service.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { PlayState } from "../../src/shared/types.ts";
import {
  GOOGLE_VOICES,
  CUSTOM_VOICES_MOST,
  CUSTOM_VOICE_CONSENT,
  CUSTOM_VOICE_DESCRIPTION_MAX,
  isCustomVoiceId,
  type MadeVoice,
  type CustomVoicesView,
  type VoiceOption,
  type VoiceTestResult,
  type VoicesView,
} from "../../src/shared/voice.ts";
import { createApp } from "../../src/server/app.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { deleteCustomVoice, describeVoice, listCustomVoices, recordVoice, wavSeconds } from "../../src/server/voice/custom.ts";
import { forgetSpoken, listVoices, pcmToWav, soundKind, tryService } from "../../src/server/voice/speak.ts";
import { getVoiceJob, type VoiceService } from "../../src/server/voice/store.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { fakeVoice, tinyWav, type FakeVoice } from "../helpers/fake-voice.ts";

const KEY = "not-a-real-key-OWNVOICEQ7XW";

let t: TestApp;
let api: Hono;
let google: FakeVoice | undefined;

beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  forgetSpoken();
});
afterEach(async () => {
  t.cleanup();
  await google?.close();
  google = undefined;
});

interface Answer<T> {
  status: number;
  json: T;
  text: string;
  headers: Headers;
}

async function ask<T>(app: Hono, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer<T>> {
  const res = await app.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = new TextDecoder().decode(new Uint8Array(await res.arrayBuffer()));
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // sound, or nothing
  }
  return { status: res.status, json: json as T, text, headers: res.headers };
}

const call = <T,>(method: string, path: string, body?: unknown): Promise<Answer<T>> => ask<T>(api, method, path, body);

const service = (over: Partial<VoiceService> = {}): VoiceService => ({ id: 1, name: "Google", kind: "google", baseUrl: google?.url ?? "", apiKey: KEY, model: "", ...over });

/** Sets Google's voice service up through the screen's own addresses. Answers with its number. */
async function setUp(): Promise<number> {
  const made = await call<VoicesView>("POST", "/api/voices/services", { name: "Google", kind: "google", baseUrl: google!.url, apiKey: KEY, model: "" });
  expect(made.status).toBe(200);
  return made.json.services.at(-1)!.id;
}

/** A recording of nothing that lasts this many seconds, as text standing for its bytes. */
const clip = (seconds: number): string => Buffer.from(pcmToWav(new Uint8Array(Math.round(8000 * seconds) * 2), 8000)).toString("base64");

const MARA = { id: "voice_mara01", type: "prompted" as const, display_name: "Mara, low and dry", expire_time: "2027-09-30T10:00:00Z" };
const TOM = { id: "voice_tom02", type: "replicated" as const, display_name: "Tom", expire_time: "2027-11-02T08:30:00Z" };
const STOCK = { id: "Kore", type: "prebuilt" as const, display_name: "Kore" };

describe("the custom voices among the voices to pick from", () => {
  it("lists them first, marked as their own, and then the voices that come with the service", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [TOM, STOCK, MARA] });
    const voices = await listVoices(service());
    expect(voices).toHaveLength(GOOGLE_VOICES.length + 2);
    expect(voices.slice(0, 2)).toEqual<VoiceOption[]>([
      { id: "voice_mara01", name: "Mara, low and dry", about: "made from a description", custom: true },
      { id: "voice_tom02", name: "Tom", about: "made from a recording", custom: true },
    ]);
    expect(voices.slice(2).some((v) => v.custom)).toBe(false);
    expect(voices[2]).toEqual(GOOGLE_VOICES[0]);
    // The key went to Google, in the place Google reads it from, and the two kinds were asked for by name.
    const asked = google.requests.find((r) => r.url.startsWith("/v1beta/voices"))!;
    expect(asked.headers["x-goog-api-key"]).toBe(KEY);
    expect(asked.url).toContain("type=prompted&type=replicated");
    expect(asked.url).not.toContain(KEY);
  });

  it("counts them when the service is tried", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [TOM, MARA] });
    expect(await tryService(service())).toBe(GOOGLE_VOICES.length + 2);
  });

  it("still offers the voices that come with the service when Google will not list the custom ones", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA] });
    // An address that knows nothing of custom voices, as an older stand-in for Google would not.
    google.failNext(404, JSON.stringify({ error: { code: 404, message: "Not found.", status: "NOT_FOUND" } }));
    const voices = await listVoices(service());
    expect(voices).toEqual([...GOOGLE_VOICES]);
  });

  it("reads Google's answer in either spelling, a page at a time, and leaves out what is not a custom voice", async () => {
    google = await fakeVoice({ key: KEY, customSpelling: "camel", customPageSize: 1, customVoices: [TOM, MARA] });
    const own = await listCustomVoices(service());
    expect(own).toEqual([
      { id: "voice_mara01", name: "Mara, low and dry", how: "described", expires: "2027-09-30T10:00:00.000Z" },
      { id: "voice_tom02", name: "Tom", how: "recorded", expires: "2027-11-02T08:30:00.000Z" },
    ]);
    expect(google.requests.filter((r) => r.url.startsWith("/v1beta/voices")).length).toBe(2);

    // Whatever else an answer holds is passed over: a voice that comes with the
    // service, something that is no voice, a date that is none.
    google.failNext(
      200,
      JSON.stringify({
        voices: [
          { name: "voices/voice_long03", type: "PROMPTED", display_name: "Called by its long name", expire_time: "soon" },
          { id: "Kore", type: "prebuilt" },
          { id: "voice_x", type: "prebuilt" },
          { id: "../../etc", type: "prompted" },
          "voice_text",
          null,
        ],
      }),
    );
    expect(await listCustomVoices(service())).toEqual([{ id: "voice_long03", name: "Called by its long name", how: "described", expires: "" }]);
  });

  it("only Google's voice service keeps custom voices", async () => {
    google = await fakeVoice({ key: KEY });
    await expect(listCustomVoices(service({ kind: "elevenlabs" }))).rejects.toThrow(/Only Google's voice service/);
    await expect(describeVoice(service({ kind: "openai" }), { name: "x", description: "y" })).rejects.toThrow(/Only Google's voice service/);
    await expect(deleteCustomVoice(service({ kind: "pretend" }), "voice_mara01")).rejects.toThrow(/Only Google's voice service/);
    expect(google.requests).toHaveLength(0);
  });

  it("tells a custom voice from one that comes with the service by its name alone", () => {
    expect(isCustomVoiceId("voice_abc123def456")).toBe(true);
    for (const not of ["Kore", "voice_", "voices/voice_abc", "voice_a/b", "voice_a b", "voice_a?x=1", "", `voice_${"a".repeat(200)}`]) expect(isCustomVoiceId(not), not).toBe(false);
  });
});

describe("a voice made from a description", () => {
  it("asks Google for exactly that, and answers with the voice and a sample to hear", async () => {
    google = await fakeVoice({ key: KEY });
    const made = await describeVoice(service({ model: "gemini-3.8-flash-lite-tts" }), { name: "  Old   ferryman ", description: "A man in his sixties,\nlow and gravelly, with a slow river accent." });
    expect(made.voice).toEqual({ id: "voice_made1", name: "Old ferryman", how: "described", expires: "2027-12-26T17:00:00.000Z" });
    expect(made.sample?.kind).toBe("audio/wav");
    expect([...Buffer.from(made.sample!.data, "base64")]).toEqual([...tinyWav()]);

    const sent = google.requests.at(-1)!;
    expect(sent.method).toBe("POST");
    expect(sent.url).toBe("/v1beta/voices");
    expect(sent.headers["x-goog-api-key"]).toBe(KEY);
    expect(sent.body).toEqual({
      store: true,
      voice: { model: "gemini-3.8-flash-lite-tts", type: "prompted", display_name: "Old ferryman", prompted: { input: "A man in his sixties, low and gravelly, with a slow river accent." } },
    });
    expect(google.custom()).toHaveLength(1);
  });

  it("asks for the usual model when the service names none, and makes bare sound into a file", async () => {
    google = await fakeVoice({ key: KEY, customSample: "bare", customSpelling: "camel" });
    const made = await describeVoice(service(), { name: "Clerk", description: "A tired young clerk." });
    expect((google.requests.at(-1)!.body.voice as { model: string }).model).toBe("gemini-3.8-flash-tts");
    expect(soundKind(new Uint8Array(Buffer.from(made.sample!.data, "base64")))).toBe("audio/wav");
  });

  it("still names the voice when Google sends no sample, or one that cannot be played", async () => {
    google = await fakeVoice({ key: KEY, customSample: "none" });
    expect((await describeVoice(service(), { name: "Clerk", description: "A tired young clerk." })).sample).toBeNull();
    google.failNext(200, JSON.stringify({ voice: { id: "voice_wrapped9", type: "prompted", display_name: "Wrapped", sample_audio: { mime_type: "audio/wav", data: "" } } }));
    expect(await describeVoice(service(), { name: "Wrapped", description: "Anything." })).toEqual({ voice: { id: "voice_wrapped9", name: "Wrapped", how: "described", expires: "" }, sample: null });
  });

  it("asks nothing of Google until there is a name and a description of a fit length", async () => {
    google = await fakeVoice({ key: KEY });
    await expect(describeVoice(service(), { name: "  ", description: "A voice." })).rejects.toThrow("Give the voice a name.");
    await expect(describeVoice(service(), { name: "x".repeat(81), description: "A voice." })).rejects.toThrow(/too long for a voice/);
    await expect(describeVoice(service(), { name: "Clerk", description: " \n " })).rejects.toThrow(/Say in a sentence or two/);
    await expect(describeVoice(service(), { name: "Clerk", description: "a".repeat(CUSTOM_VOICE_DESCRIPTION_MAX + 1) })).rejects.toThrow(/more than a voice is made from/);
    expect(google.requests).toHaveLength(0);
  });

  it("says in Google's own words why a voice was not made, and never repeats the key", async () => {
    google = await fakeVoice({ key: KEY, customMost: 0 });
    await expect(describeVoice(service(), { name: "Clerk", description: "A tired young clerk." })).rejects.toThrow(/its limit is reached for now\. It said: “The project exceeded its active stored voice quota\.”/);
    google.failNext(400, JSON.stringify({ error: { message: `Bad request for key ${KEY}.` } }));
    const said = await describeVoice(service(), { name: "Clerk", description: "A tired young clerk." }).then(
      () => "",
      (e: unknown) => (e as Error).message,
    );
    expect(said).toContain("would not take the request");
    expect(said).not.toContain(KEY);
    google.failNext(200, JSON.stringify({ done: true }));
    await expect(describeVoice(service(), { name: "Clerk", description: "A tired young clerk." })).rejects.toThrow(/named no voice it made/);
  });
});

describe("a voice made from a recording", () => {
  it("passes both recordings on as sound files, the voice and the agreement, and nothing else", async () => {
    google = await fakeVoice({ key: KEY });
    const sample = clip(12);
    const consent = clip(5);
    const made = await recordVoice(service(), { name: "My own voice", sample, consent });
    expect(made).toEqual({ voice: { id: "voice_made1", name: "My own voice", how: "recorded", expires: "2027-12-26T17:00:00.000Z" }, sample: null });
    expect(google.requests.at(-1)!.body).toEqual({
      store: true,
      voice: {
        model: "gemini-3.8-flash-tts",
        type: "replicated",
        display_name: "My own voice",
        replicated: { source_audio: { mime_type: "audio/wav", data: sample }, consent_audio: { mime_type: "audio/wav", data: consent } },
      },
    });
  });

  it("asks nothing of Google when a recording is missing, is no sound file, or is too short or too long", async () => {
    google = await fakeVoice({ key: KEY });
    const ok = clip(12);
    const say = clip(5);
    await expect(recordVoice(service(), { name: "", sample: ok, consent: say })).rejects.toThrow("Give the voice a name.");
    await expect(recordVoice(service(), { name: "Me", sample: "", consent: say })).rejects.toThrow("The recording of the voice is missing.");
    await expect(recordVoice(service(), { name: "Me", sample: ok, consent: "" })).rejects.toThrow("The recording of the agreement is missing.");
    await expect(recordVoice(service(), { name: "Me", sample: Buffer.from("<html>not sound</html>").toString("base64"), consent: say })).rejects.toThrow(/not a sound file Cerberus can pass on/);
    await expect(recordVoice(service(), { name: "Me", sample: clip(9), consent: say })).rejects.toThrow(/too short: it should last at least 10 seconds/);
    await expect(recordVoice(service(), { name: "Me", sample: clip(31), consent: say })).rejects.toThrow(/too long: it should last no more than 30 seconds/);
    await expect(recordVoice(service(), { name: "Me", sample: ok, consent: clip(1) })).rejects.toThrow(/The recording of the agreement is too short/);
    await expect(recordVoice(service(), { name: "Me", sample: "A".repeat(7 * 1024 * 1024), consent: say })).rejects.toThrow(/longer than Cerberus takes/);
    expect(google.requests).toHaveLength(0);
  });

  it("says so in Google's words when Google finds the two recordings are not of one person", async () => {
    google = await fakeVoice({ key: KEY, refuseConsent: true });
    await expect(recordVoice(service(), { name: "Me", sample: clip(12), consent: clip(5) })).rejects.toThrow(/would not take the request\. It said: “The consent audio does not match the reference speaker\.”/);
    expect(google.custom()).toHaveLength(0);
  });

  it("knows how long a sound file lasts from what the file itself says", () => {
    expect(wavSeconds(pcmToWav(new Uint8Array(24000 * 2 * 3), 24000))).toBe(3);
    expect(wavSeconds(pcmToWav(new Uint8Array(8000 * 2 * 12), 8000))).toBe(12);
    // A file that says it holds more than it does is believed only as far as it goes.
    const lying = pcmToWav(new Uint8Array(8000 * 2), 8000);
    new DataView(lying.buffer).setUint32(40, 0x7fffffff, true);
    expect(wavSeconds(lying)).toBe(1);
    expect(wavSeconds(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(wavSeconds(Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0x0a, 1, 2]))).toBeNull();
  });

  it("the sentence that is said to agree is Google's, word for word", () => {
    expect(CUSTOM_VOICE_CONSENT).toBe("I am the owner of this voice and I consent to Google using this voice to create a synthetic voice model.");
  });
});

describe("deleting a custom voice", () => {
  it("has Google stop keeping it, and counts one Google no longer knows as done", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA, TOM] });
    await deleteCustomVoice(service(), "voice_mara01");
    expect(google.custom().map((v) => v.id)).toEqual(["voice_tom02"]);
    const sent = google.requests.at(-1)!;
    expect(sent.method).toBe("DELETE");
    expect(sent.url).toBe("/v1beta/voices/voice_mara01");
    expect(sent.headers["x-goog-api-key"]).toBe(KEY);
    await expect(deleteCustomVoice(service(), "voice_mara01")).resolves.toBeUndefined();
  });

  it("never names a voice that comes with the service, and says any other refusal as it is", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA] });
    for (const not of ["Kore", "", "voices/voice_mara01", "voice_a/../b"]) await expect(deleteCustomVoice(service(), not), not).rejects.toThrow("That is not one of your custom voices.");
    expect(google.requests).toHaveLength(0);
    google.failNext(403, JSON.stringify({ error: { message: "Permission denied." } }));
    await expect(deleteCustomVoice(service(), "voice_mara01")).rejects.toThrow(/refused the key/);
    expect(google.custom()).toHaveLength(1);
  });
});

describe("the addresses for the custom voices, at the PC", () => {
  beforeEach(async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA, TOM] });
  });

  it("lists them with how each was made and when Google stops keeping it", async () => {
    const id = await setUp();
    const own = await call<CustomVoicesView>("GET", `/api/voices/services/${id}/custom`);
    expect(own.status).toBe(200);
    expect(own.json).toEqual({
      most: CUSTOM_VOICES_MOST,
      voices: [
        { id: "voice_mara01", name: "Mara, low and dry", how: "described", expires: "2027-09-30T10:00:00.000Z" },
        { id: "voice_tom02", name: "Tom", how: "recorded", expires: "2027-11-02T08:30:00.000Z" },
      ],
    });
    expect(own.text).not.toContain(KEY);
    // The same voices are among those to pick from, and the service's test counts them.
    const pick = await call<{ voices: VoiceOption[] }>("GET", `/api/voices/services/${id}/voices`);
    expect(pick.json.voices.filter((v) => v.custom).map((v) => v.id)).toEqual(["voice_mara01", "voice_tom02"]);
    const tried = await call<VoiceTestResult>("POST", "/api/voices/services/test", { id, name: "Google", kind: "google", baseUrl: google!.url, apiKey: "", model: "" });
    expect(tried.json).toMatchObject({ ok: true, voices: GOOGLE_VOICES.length + 2 });
  });

  it("makes one from a description and answers with its sample", async () => {
    const id = await setUp();
    const made = await call<MadeVoice>("POST", `/api/voices/services/${id}/custom/described`, { name: "Ferryman", description: "Low, gravelly, unhurried." });
    expect(made.status).toBe(200);
    expect(made.json.voice).toMatchObject({ id: "voice_made1", name: "Ferryman", how: "described" });
    expect(made.json.sample?.kind).toBe("audio/wav");
    expect(made.text).not.toContain(KEY);
    expect(google!.custom().map((v) => v.display_name)).toContain("Ferryman");
    // What was typed is looked at before Google is asked.
    const before = google!.requests.length;
    expect((await call("POST", `/api/voices/services/${id}/custom/described`, { name: "", description: "Low." })).status).toBe(400);
    expect((await call("POST", `/api/voices/services/${id}/custom/described`, { name: "Ferryman", description: 7 })).status).toBe(400);
    expect((await call("POST", `/api/voices/services/${id}/custom/described`, { name: "Ferryman", description: "a".repeat(5000) })).status).toBe(413);
    expect(google!.requests.length).toBe(before);
  });

  it("makes one from a recording only with the agreement said and both recordings there", async () => {
    const id = await setUp();
    const path = `/api/voices/services/${id}/custom/recorded`;
    const body = { name: "Me", sample: clip(12), consent: clip(5) };
    const unsaid = await call<{ error: string }>("POST", path, body);
    expect(unsaid.status).toBe(400);
    expect(unsaid.json.error).toMatch(/your own voice, or the voice of an adult who is with you and agrees/);
    expect((await call("POST", path, { ...body, agreed: "yes" })).status).toBe(400);
    expect((await call("POST", path, { ...body, consent: "", agreed: true })).status).toBe(400);
    expect(google!.requests.filter((r) => r.method === "POST")).toHaveLength(0);

    const made = await call<MadeVoice>("POST", path, { ...body, agreed: true });
    expect(made.status).toBe(200);
    expect(made.json).toMatchObject({ voice: { id: "voice_made1", name: "Me", how: "recorded" }, sample: null });
    // Neither recording comes back out, and neither is kept: Cerberus holds no file and no setting of them.
    expect(made.text).not.toContain(body.sample.slice(0, 64));
    expect(JSON.stringify(t.app.getSetting("voice.services", []))).not.toContain(body.sample.slice(0, 64));
  });

  it("deletes one, and the Narrator has no voice when it was read in it", async () => {
    const id = await setUp();
    await call("PUT", "/api/voices", { enabled: true, narrator: { service: id, voice: "voice_mara01", label: "Mara, low and dry" } });
    expect((await call<VoicesView>("GET", "/api/voices")).json.ready).toBe(true);

    // Another voice goes, and the Narrator's stays.
    const other = await call<VoicesView>("DELETE", `/api/voices/services/${id}/custom/voice_tom02`);
    expect(other.status).toBe(200);
    expect(other.json.job.narrator?.voice).toBe("voice_mara01");

    const gone = await call<VoicesView>("DELETE", `/api/voices/services/${id}/custom/voice_mara01`);
    expect(gone.status).toBe(200);
    expect(gone.json.job.narrator).toBeNull();
    expect(gone.json.ready).toBe(false);
    expect(gone.json.missing).toMatch(/No voice is picked for the Narrator yet/);
    expect(getVoiceJob(t.app).narrator).toBeNull();
    expect(google!.custom()).toHaveLength(0);
    // A voice that comes with the service is never one to delete.
    expect((await call("DELETE", `/api/voices/services/${id}/custom/Kore`)).status).toBe(404);
  });

  it("is only for Google's voice service, and only for one that is there", async () => {
    const hum = (await call<VoicesView>("POST", "/api/voices/services", { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" })).json.services.at(-1)!.id;
    for (const [method, path] of [
      ["GET", "/custom"],
      ["POST", "/custom/described"],
      ["POST", "/custom/recorded"],
      ["DELETE", "/custom/voice_mara01"],
    ] as const) {
      const wrong = await call<{ error: string }>(method, `/api/voices/services/${hum}${path}`, method === "POST" ? { name: "x", description: "y", agreed: true } : undefined);
      expect(wrong.status, `${method} ${path}`).toBe(409);
      expect(wrong.json.error).toBe("Only Google's voice service keeps custom voices.");
      expect((await call(method, `/api/voices/services/77${path}`, method === "POST" ? {} : undefined)).status, `${method} ${path}`).toBe(404);
    }
    expect(google!.requests).toHaveLength(0);
  });
});

describe("reading in a custom voice", () => {
  interface Story {
    base: string;
    reply: PlayState["messages"][number];
  }
  async function story(): Promise<Story> {
    t.connect({});
    const id = await startStory(t);
    const state = t.play.getState(t.world, id);
    const s = { base: `/api/worlds/${t.world.id}/stories/${id}`, reply: state.messages.find((m) => m.role === "narrator")! };
    expect((await call("PUT", `${s.base}/messages/${s.reply.id}`, { text: 'Rain ticks against the window.\n\n[Nine Coins] "You slept through the night."' })).status).toBe(200);
    return s;
  }
  const voiceAsked = (): unknown[] => google!.spoken().map((r) => (r.body.generation_config as { speech_config: { voice: string }[] }).speech_config[0]!.voice);

  it("reads a person in it while Google keeps it", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA] });
    const id = await setUp();
    await call("PUT", "/api/voices", { enabled: true, narrator: { service: id, voice: "Kore", label: "Kore" } });
    const s = await story();
    const nine = personId(t.world, "Nine Coins");
    expect((await call("PUT", `/api/worlds/${t.world.id}/people/${nine}/voice`, { pick: { service: id, voice: "voice_mara01", label: "Mara, low and dry" } })).status).toBe(200);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 })).status).toBe(200);
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 })).status).toBe(200);
    expect(voiceAsked()).toEqual(["Kore", "voice_mara01"]);
  });

  it("reads them in the Narrator's voice once Google no longer keeps it, and the reading does not stop", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [] });
    const id = await setUp();
    await call("PUT", "/api/voices", { enabled: true, narrator: { service: id, voice: "Kore", label: "Kore" } });
    const s = await story();
    const nine = personId(t.world, "Nine Coins");
    await call("PUT", `/api/worlds/${t.world.id}/people/${nine}/voice`, { pick: { service: id, voice: "voice_gone77", label: "A voice that ran out" } });
    const line = await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 });
    expect(line.status).toBe(200);
    expect(line.headers.get("content-type")).toBe("audio/wav");
    // Asked for in their own voice first, then in the Narrator's.
    expect(voiceAsked()).toEqual(["voice_gone77", "Kore"]);
    expect(google.texts()).toEqual(['"You slept through the night."', '"You slept through the night."']);
  });

  it("says any other refusal as it is, and says it when the Narrator's voice is the one that is gone", async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA] });
    const id = await setUp();
    await call("PUT", "/api/voices", { enabled: true, narrator: { service: id, voice: "Kore", label: "Kore" } });
    const s = await story();
    const nine = personId(t.world, "Nine Coins");
    await call("PUT", `/api/worlds/${t.world.id}/people/${nine}/voice`, { pick: { service: id, voice: "voice_mara01", label: "Mara" } });
    // Google's limit is reached: that is not a voice that is gone, and no second request is made for the line.
    google.failNext(429, JSON.stringify({ error: { message: "Quota exceeded." } }));
    const limited = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 });
    expect(limited.status).toBe(424);
    expect(limited.json.error).toMatch(/its limit is reached for now/);
    expect(google.spoken()).toHaveLength(1);

    // The Narrator's voice was a custom voice and is gone: there is no other voice to read in.
    await call("PUT", "/api/voices", { narrator: { service: id, voice: "voice_gone77", label: "Gone" } });
    const narration = await call<{ error: string }>("POST", `${s.base}/speak`, { message: s.reply.id, block: 0 });
    expect(narration.status).toBe(424);
    expect(narration.json.error).toMatch(/doesn't know that voice or that model/);
    // And a person read in that same voice is not asked for twice.
    await call("PUT", `/api/worlds/${t.world.id}/people/${nine}/voice`, { pick: { service: id, voice: "voice_gone77", label: "Gone" } });
    const before = google.spoken().length;
    expect((await call("POST", `${s.base}/speak`, { message: s.reply.id, block: 1 })).status).toBe(424);
    expect(google.spoken().length).toBe(before + 1);
  });
});

describe("the custom voices, from another device than the PC", () => {
  const PASSWORD = "gravel-otter-seventeen-lamps";
  const TUNNEL_HOST = "calm-river-example.trycloudflare.com";
  let outside: Hono;
  let cookie = "";

  const phone = <T,>(method: string, path: string, body?: unknown): Promise<Answer<T>> =>
    ask<T>(outside, method, path, body, { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", ...(cookie ? { cookie } : {}) });

  beforeEach(async () => {
    google = await fakeVoice({ key: KEY, customVoices: [MARA] });
    const remote = new Remote(t.app, { cost: { n: 1024, r: 8, p: 1 } });
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
    cookie = "";
  });

  const ADDRESSES = [
    ["GET", "/custom"],
    ["POST", "/custom/described"],
    ["POST", "/custom/recorded"],
    ["DELETE", "/custom/voice_mara01"],
  ] as const;

  it("nothing of them is answered before signing in", async () => {
    const id = await setUp();
    for (const [method, path] of ADDRESSES) {
      const res = await phone<{ signIn?: boolean }>(method, `/api/voices/services/${id}${path}`, method === "POST" ? {} : undefined);
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(res.json.signIn).toBe(true);
    }
    expect(google!.requests).toHaveLength(0);
  });

  it("signed in, none can be listed with its details, made or deleted, and Google is asked nothing", async () => {
    const id = await setUp();
    const res = await phone("POST", "/api/login", { password: PASSWORD });
    cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
    for (const [method, path] of ADDRESSES) {
      const refused = await phone<{ error: string }>(method, `/api/voices/services/${id}${path}`, method === "POST" ? { name: "Theirs", description: "From outside.", sample: clip(12), consent: clip(5), agreed: true } : undefined);
      expect(refused.status, `${method} ${path}`).toBe(403);
      expect(refused.json.error).toBe("That can only be done at the PC Cerberus runs on.");
    }
    expect(google!.requests).toHaveLength(0);
    expect(google!.custom()).toHaveLength(1);

    // It is picked from like any other voice: by its name, and nothing of the key or the address comes along.
    const pick = await phone<{ voices: VoiceOption[] }>("GET", `/api/voices/services/${id}/voices`);
    expect(pick.status).toBe(200);
    expect(pick.json.voices[0]).toEqual({ id: "voice_mara01", name: "Mara, low and dry", about: "made from a description", custom: true });
    expect(pick.text).not.toContain(KEY);
    expect(pick.text).not.toContain(google!.url);
  });
});

describe("what the page does to a recording before it is sent", () => {
  it("writes a plain sound file of one channel that the PC measures to the same length", async () => {
    const { wavOf, textOfBytes, CLIP_RATE } = await import("../../src/web/voice/recording.ts");
    const samples = new Float32Array(CLIP_RATE * 12);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i / 20) * 0.5;
    // Louder than a file can hold: held at the loudest it can, not wrapped round to silence.
    samples[0] = 3;
    samples[1] = -3;
    const bytes = wavOf(samples, CLIP_RATE);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(new TextDecoder("latin1").decode(bytes.subarray(0, 4))).toBe("RIFF");
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(24_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(wavSeconds(bytes)).toBe(12);
    // As text it comes back the same, byte for byte, however long it is.
    expect(Buffer.from(textOfBytes(bytes), "base64").equals(Buffer.from(bytes))).toBe(true);
  });

  it("says when a voice runs out: plainly while that is far off, and in days once it is near", async () => {
    const { keptWords } = await import("../../src/web/screens/CustomVoices.tsx");
    const now = Date.parse("2026-12-26T12:00:00Z");
    const day = 24 * 60 * 60 * 1000;
    expect(keptWords(new Date(now + 200 * day).toISOString(), now)).toMatchObject({ soon: false, words: expect.stringMatching(/^Kept until .*2027$/) });
    expect(keptWords(new Date(now + 31 * day).toISOString(), now).soon).toBe(false);
    expect(keptWords(new Date(now + 30 * day).toISOString(), now)).toMatchObject({ soon: true, words: expect.stringMatching(/^Runs out on .*, in 30 days$/) });
    expect(keptWords(new Date(now + 0.5 * day).toISOString(), now).words).toMatch(/, in 1 day$/);
    expect(keptWords(new Date(now - day).toISOString(), now)).toMatchObject({ soon: true, words: expect.stringMatching(/^Ran out on /) });
    // Google sent no day, or something that is not one: nothing is said.
    expect(keptWords("", now)).toEqual({ words: "", soon: false });
    expect(keptWords("soon", now)).toEqual({ words: "", soon: false });
  });
});
