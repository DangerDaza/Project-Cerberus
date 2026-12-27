// Asking a voice service to say something.
//
// Three kinds of service are spoken to, each in its own wire format, written
// against the format directly: ElevenLabs, the voices of Google's Gemini API,
// and any address that answers the way OpenAI's speech address does (which is
// how voice programs on a PC answer). A fourth kind is no service at all: it
// hums, so the screens can be tried without one. A fifth is Cerberus's own
// voice, a model run on this PC: see builtin.ts.
//
// A key is added to a request here, on the PC, and goes nowhere else. What a
// service answers is looked at before it is passed on: only sound is.

import { createHash } from "node:crypto";
import { BUILTIN_VOICES, DEFAULT_VOICE_MODEL, GOOGLE_VOICES, PRETEND_VOICES, type VoiceOption } from "../../shared/voice.ts";
import { normalizeOpenAiBaseUrl } from "../ai/openai.ts";
import { UserError } from "../errors.ts";
import type { BuiltinVoice } from "./builtin.ts";
import { listCustomVoices } from "./custom.ts";
import type { VoiceService } from "./store.ts";

const ELEVENLABS = "https://api.elevenlabs.io";
const GOOGLE = "https://generativelanguage.googleapis.com";

/** How long one piece may take. A piece is a paragraph at most. */
const TIMEOUT_MS = 60_000;
/** The most sound taken for one piece. A paragraph read aloud is far under this. */
const MAX_BYTES = 16 * 1024 * 1024;
/**
 * The answer when a voice service lets a request down. Not 502: a tunnel may
 * put a page of its own in place of one, and the reason would be lost.
 */
const SERVICE_FAILED = 424;

export type SoundKind = "audio/mpeg" | "audio/wav" | "audio/ogg" | "audio/flac" | "audio/aac";

export interface Spoken {
  bytes: Uint8Array;
  kind: SoundKind;
}

/**
 * The kind of sound these bytes are, told from how they begin, or null when
 * they are none a browser plays. What a service calls its answer counts for nothing.
 */
export function soundKind(bytes: Uint8Array): SoundKind | null {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4) return null;
  const has = (at: number, ...want: number[]): boolean => want.every((b, i) => bytes[at + i] === b);
  if (bytes.length >= 12 && has(0, 0x52, 0x49, 0x46, 0x46) && has(8, 0x57, 0x41, 0x56, 0x45)) return "audio/wav";
  if (has(0, 0x49, 0x44, 0x33)) return "audio/mpeg";
  if (has(0, 0x4f, 0x67, 0x67, 0x53)) return "audio/ogg";
  if (has(0, 0x66, 0x4c, 0x61, 0x43)) return "audio/flac";
  if (bytes[0] === 0xff) {
    const b = bytes[1]!;
    if ((b & 0xf6) === 0xf0) return "audio/aac";
    if ((b & 0xe0) === 0xe0 && (b & 0x06) !== 0) return "audio/mpeg";
  }
  return null;
}

/** Bare sound, 16 bits a sample, made into a file a browser plays. */
export function pcmToWav(pcm: Uint8Array, rate: number, channels = 1): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

// ---- what went wrong, in a sentence ------------------------------------------------

export function fail(sentence: string): UserError {
  return new UserError(sentence, SERVICE_FAILED);
}

/** A voice service said no. `answered` is the number it said it with, for the few places that act on which no it was. */
export class ServiceRefused extends UserError {
  readonly answered: number;
  constructor(sentence: string, answered: number) {
    super(sentence, SERVICE_FAILED);
    this.answered = answered;
  }
}

/**
 * Nothing answered at a voice service's address. The sentence names the
 * address, which is right at the PC. `away` is the same thing said to another
 * device, which is never told a voice service's address.
 */
export class Unreachable extends UserError {
  readonly away: string;
  constructor(sentence: string, away: string) {
    super(sentence, SERVICE_FAILED);
    this.away = away;
  }
}

/** Where a service answers, or empty when its address cannot be one. */
export function voiceAddress(service: Pick<VoiceService, "kind" | "baseUrl">): string {
  const typed = service.baseUrl.trim().replace(/\/+$/, "");
  if (service.kind === "pretend" || service.kind === "builtin") return "";
  if (typed && !/^https?:\/\//i.test(typed)) return "";
  if (service.kind === "elevenlabs") return typed || ELEVENLABS;
  if (service.kind === "google") return typed || GOOGLE;
  return normalizeOpenAiBaseUrl(typed);
}

/** What a service said went wrong, out of whichever shape it answered in. Never a page of markup. */
function saidBy(service: VoiceService, body: string): string {
  let said = "";
  try {
    const j = JSON.parse(body) as Record<string, unknown>;
    const inner = j.detail ?? j.error ?? j.message;
    if (typeof inner === "string") said = inner;
    else if (Array.isArray(inner)) said = inner.map((x) => (x && typeof x === "object" && typeof (x as { msg?: unknown }).msg === "string" ? (x as { msg: string }).msg : "")).filter(Boolean).join("; ");
    else if (inner && typeof inner === "object") {
      const o = inner as Record<string, unknown>;
      said = typeof o.message === "string" ? o.message : typeof o.msg === "string" ? o.msg : "";
    }
  } catch {
    const plain = body.trim();
    if (plain && !plain.startsWith("<") && plain.length <= 300) said = plain;
  }
  // A key must never come back out in a sentence, whatever a service chooses to repeat.
  if (service.apiKey.length >= 6) said = said.split(service.apiKey).join("••••");
  return said.replace(/\s+/g, " ").trim().slice(0, 300);
}

async function refusal(service: VoiceService, res: Response): Promise<UserError> {
  let body = "";
  try {
    body = (await res.text()).slice(0, 4000);
  } catch {
    // Nothing more to say than the number.
  }
  const said = saidBy(service, body);
  const tail = said ? ` It said: “${said}”` : "";
  const s = res.status;
  const no = (sentence: string): UserError => new ServiceRefused(sentence, s);
  if (s === 401 || s === 403) return no(`${service.name} refused the key.${tail} Check the key in Settings, under Voices.`);
  if (s === 404) return no(`${service.name} doesn't know that voice or that model.${tail} Pick the voice again in Settings, under Voices.`);
  if (s === 429) return no(`${service.name} says its limit is reached for now.${tail} Wait a little, or look at your plan on the service's own site.`);
  if (s === 400 || s === 422) return no(`${service.name} would not take the request.${tail}`);
  if (s >= 500) return no(`${service.name} is having trouble on its side.${tail} Try again in a moment.`);
  return no(`${service.name} answered with an error (${s}).${tail}`);
}

export async function ask(service: VoiceService, url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch {
    if (signal?.aborted) throw new UserError("Reading aloud was stopped.", 400);
    if (timeout.aborted) throw fail(`${service.name} took too long to answer. Try again in a moment.`);
    if (!service.baseUrl) throw fail(`Couldn't reach ${service.name}. This PC may be offline, or the service may be down.`);
    throw new Unreachable(
      `Couldn't reach ${service.name}: nothing answered at ${service.baseUrl}. If it is a program on this PC, check that it is running.`,
      `Couldn't reach ${service.name}: nothing answered at its address. If it is a program on the PC Cerberus runs on, check there that it is running.`,
    );
  }
  if (!res.ok) throw await refusal(service, res);
  return res;
}

async function soundOf(service: VoiceService, res: Response): Promise<Spoken> {
  const bytes = new Uint8Array(await res.arrayBuffer());
  return checked(service, bytes);
}

export function checked(service: VoiceService, bytes: Uint8Array): Spoken {
  if (bytes.length > MAX_BYTES) throw fail(`${service.name} answered with more sound than Cerberus takes for one paragraph.`);
  const kind = soundKind(bytes);
  if (!kind) throw fail(`${service.name} answered, but not with sound Cerberus can play. Check the address and the model in Settings, under Voices.`);
  return { bytes, kind };
}

export function needAddress(service: VoiceService): string {
  const base = voiceAddress(service);
  if (!base) throw new UserError(`${service.name} has no address Cerberus can use. Give it one in Settings, under Voices, starting with http:// or https://.`, 409);
  return base;
}

// ---- ElevenLabs ----------------------------------------------------------------------

async function elevenSpeak(service: VoiceService, voice: string, text: string, signal?: AbortSignal): Promise<Spoken> {
  const body: Record<string, unknown> = { text };
  const model = service.model || DEFAULT_VOICE_MODEL.elevenlabs;
  if (model) body.model_id = model;
  const res = await ask(
    service,
    `${needAddress(service)}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
    { method: "POST", headers: { "xi-api-key": service.apiKey, "content-type": "application/json", accept: "audio/mpeg" }, body: JSON.stringify(body) },
    signal,
  );
  return soundOf(service, res);
}

interface ElevenVoices {
  voices?: { voice_id?: unknown; name?: unknown; category?: unknown; description?: unknown; labels?: unknown }[];
  has_more?: unknown;
  next_page_token?: unknown;
}

async function elevenVoices(service: VoiceService, signal?: AbortSignal): Promise<VoiceOption[]> {
  const out: VoiceOption[] = [];
  let token = "";
  // An account's voices, a hundred at a time. Five hundred is plenty to choose from.
  for (let page = 0; page < 5; page++) {
    const url = `${needAddress(service)}/v2/voices?page_size=100${token ? `&next_page_token=${encodeURIComponent(token)}` : ""}`;
    const res = await ask(service, url, { headers: { "xi-api-key": service.apiKey, accept: "application/json" } }, signal);
    const json = (await res.json().catch(() => ({}))) as ElevenVoices;
    for (const v of Array.isArray(json.voices) ? json.voices : []) {
      if (typeof v.voice_id !== "string" || !v.voice_id) continue;
      const labels = v.labels && typeof v.labels === "object" ? Object.values(v.labels as Record<string, unknown>).filter((x): x is string => typeof x === "string" && x.length > 0) : [];
      const about = [typeof v.category === "string" ? v.category : "", ...labels].filter(Boolean).join(", ");
      out.push({ id: v.voice_id, name: typeof v.name === "string" && v.name ? v.name : v.voice_id, about: about.slice(0, 120) });
    }
    if (json.has_more !== true || typeof json.next_page_token !== "string" || !json.next_page_token) break;
    token = json.next_page_token;
  }
  return out;
}

// ---- Google's Gemini voices --------------------------------------------------------------

/** The sound in an answer of Google's: the last piece of audio the model put out, wherever it sits. */
function googleSound(json: unknown): { data: string; mime: string } | null {
  let found: { data: string; mime: string } | null = null;
  const look = (v: unknown, depth: number): void => {
    if (!v || typeof v !== "object" || depth > 8) return;
    if (Array.isArray(v)) {
      for (const x of v) look(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const mime = typeof o.mime_type === "string" ? o.mime_type : typeof o.mimeType === "string" ? o.mimeType : "";
    if (typeof o.data === "string" && o.data.length > 0 && (o.type === "audio" || mime.toLowerCase().startsWith("audio/"))) found = { data: o.data, mime };
    for (const x of Object.values(o)) look(x, depth + 1);
  };
  look(json, 0);
  return found;
}

async function googleSpeak(service: VoiceService, voice: string, text: string, signal?: AbortSignal): Promise<Spoken> {
  const res = await ask(
    service,
    `${needAddress(service)}/v1beta/interactions`,
    {
      method: "POST",
      headers: { "x-goog-api-key": service.apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        model: service.model || DEFAULT_VOICE_MODEL.google,
        input: [{ type: "user_input", content: [{ type: "text", text }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] },
        // Nothing read aloud is to be kept by the service afterwards.
        store: false,
      }),
    },
    signal,
  );
  const sound = googleSound(await res.json().catch(() => null));
  if (!sound) throw fail(`${service.name} answered, but there was no sound in it. Check the model in Settings, under Voices.`);
  return googleBytes(service, sound);
}

/** Sound as Google hands it over, as text with a label, made into sound a browser plays. */
export function googleBytes(service: VoiceService, sound: { data: string; mime: string }): Spoken {
  const bytes = new Uint8Array(Buffer.from(sound.data, "base64"));
  if (soundKind(bytes)) return checked(service, bytes);
  // Bare sound with no file around it: 16 bits a sample, one channel, at the speed its label says.
  const rate = Number(/rate=(\d+)/i.exec(sound.mime)?.[1] ?? 24000);
  return checked(service, pcmToWav(bytes, rate >= 8000 && rate <= 48000 ? rate : 24000));
}

// ---- an address that answers the OpenAI way ----------------------------------------------

function bearer(service: VoiceService): Record<string, string> {
  return service.apiKey ? { authorization: `Bearer ${service.apiKey}` } : {};
}

async function openAiSpeak(service: VoiceService, voice: string, text: string, signal?: AbortSignal): Promise<Spoken> {
  const res = await ask(
    service,
    `${needAddress(service)}/audio/speech`,
    {
      method: "POST",
      headers: { ...bearer(service), "content-type": "application/json" },
      body: JSON.stringify({ model: service.model || DEFAULT_VOICE_MODEL.openai, input: text, voice, response_format: "mp3" }),
    },
    signal,
  );
  return soundOf(service, res);
}

/** The voices such an address lists, when it lists any. OpenAI's own service does not; most voice programs do. */
async function openAiVoices(service: VoiceService, signal?: AbortSignal): Promise<VoiceOption[]> {
  const res = await ask(service, `${needAddress(service)}/audio/voices`, { headers: { ...bearer(service), accept: "application/json" } }, signal);
  const json = (await res.json().catch(() => null)) as { voices?: unknown; data?: unknown } | unknown[] | null;
  const list = Array.isArray(json) ? json : Array.isArray(json?.voices) ? json.voices : Array.isArray(json?.data) ? json.data : [];
  const out: VoiceOption[] = [];
  for (const v of list as unknown[]) {
    if (typeof v === "string" && v) out.push({ id: v, name: v, about: "" });
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const id = typeof o.id === "string" ? o.id : typeof o.voice_id === "string" ? o.voice_id : typeof o.name === "string" ? o.name : "";
      if (id) out.push({ id, name: typeof o.name === "string" && o.name ? o.name : id, about: "" });
    }
    if (out.length >= 500) break;
  }
  return out;
}

// ---- the pretend voice ---------------------------------------------------------------------

/** A hum as long as the words would take, at the height of the voice picked. No words, no service, no cost. */
function hum(voice: string, text: string): Spoken {
  const rate = 8000;
  // The tests set this, so that a paragraph is over in a moment.
  const forced = Number(process.env.CERBERUS_PRETEND_VOICE_MS);
  const ms = Number.isFinite(forced) && forced > 0 ? forced : Math.min(2500, Math.max(300, text.length * 14));
  const pitch = voice === "low" ? 110 : voice === "high" ? 247 : 165;
  const samples = Math.max(1, Math.round((rate * ms) / 1000));
  const pcm = new Uint8Array(samples * 2);
  const view = new DataView(pcm.buffer);
  const edge = rate * 0.03;
  for (let i = 0; i < samples; i++) {
    // It comes in and goes out softly, so that no piece starts or ends with a click.
    const soft = Math.min(1, i / edge, (samples - i) / edge);
    view.setInt16(i * 2, Math.round(Math.sin((2 * Math.PI * pitch * i) / rate) * 5000 * soft), true);
  }
  return { bytes: pcmToWav(pcm, rate), kind: "audio/wav" };
}

// ---- one way in ----------------------------------------------------------------------------

const held = new Map<string, Spoken>();
let heldBytes = 0;
/** Sound already made is kept for a while in memory, never on disk, so hearing a line twice is paid for once. */
const HELD_MAX_BYTES = 24 * 1024 * 1024;

function keep(key: string, spoken: Spoken): void {
  if (spoken.bytes.length > HELD_MAX_BYTES / 4) return;
  held.set(key, spoken);
  heldBytes += spoken.bytes.length;
  for (const [oldest, sound] of held) {
    if (heldBytes <= HELD_MAX_BYTES) break;
    held.delete(oldest);
    heldBytes -= sound.bytes.length;
  }
}

/** Forgets every sound kept in memory. A changed or deleted service must not go on being heard. */
export function forgetSpoken(): void {
  held.clear();
  heldBytes = 0;
}

let asking = 0;
/** A screen asks for one piece at a time, and the next while one plays. More than this at once is something gone wrong. */
const AT_ONCE = 4;

const NO_OWN_VOICE = "Cerberus's own voice is not part of this copy of Cerberus. Pick another voice in Settings, under Voices.";

/**
 * Has one piece of text said in one voice. Answers with sound a browser plays, or throws a sentence a person can read.
 * `own` is Cerberus's own voice, for a service of that kind: the one kind that asks nobody.
 */
export async function speak(service: VoiceService, voice: string, text: string, signal?: AbortSignal, own?: BuiltinVoice): Promise<Spoken> {
  if (service.kind === "pretend") return hum(voice, text);
  if (service.kind === "builtin" && !own) throw new UserError(NO_OWN_VOICE, 409);
  const key = createHash("sha256").update(JSON.stringify([service.id, service.kind, service.baseUrl, service.model, voice, text])).digest("base64");
  const before = held.get(key);
  if (before) return before;
  if (asking >= AT_ONCE) throw new UserError("Cerberus is already reading as much as it reads at once. Try again in a moment.", 429);
  asking++;
  try {
    const spoken =
      service.kind === "builtin"
        ? await own!.speak(voice, text, signal)
        : service.kind === "elevenlabs"
          ? await elevenSpeak(service, voice, text, signal)
          : service.kind === "google"
            ? await googleSpeak(service, voice, text, signal)
            : await openAiSpeak(service, voice, text, signal);
    keep(key, spoken);
    return spoken;
  } finally {
    asking--;
  }
}

/**
 * The Custom voices that Google keeps under this key, as voices
 * to pick from. When Google will not list them (no key yet, offline, an
 * address that knows nothing of them), the voices that come with the service
 * are still there to pick, so this answers with none instead of failing.
 */
async function customOptions(service: VoiceService, signal?: AbortSignal): Promise<VoiceOption[]> {
  try {
    return (await listCustomVoices(service, signal)).map((v) => ({
      id: v.id,
      name: v.name,
      about: v.how === "described" ? "made from a description" : v.how === "recorded" ? "made from a recording" : "",
      custom: true,
    }));
  } catch {
    return [];
  }
}

/** The voices a service offers. Empty when it has no way of saying: its voice is then typed by name. */
export async function listVoices(service: VoiceService, signal?: AbortSignal): Promise<VoiceOption[]> {
  if (service.kind === "pretend") return [...PRETEND_VOICES];
  if (service.kind === "builtin") return [...BUILTIN_VOICES];
  if (service.kind === "google") return [...(await customOptions(service, signal)), ...GOOGLE_VOICES];
  if (service.kind === "elevenlabs") return elevenVoices(service, signal);
  try {
    return await openAiVoices(service, signal);
  } catch {
    return [];
  }
}

/**
 * Finds out whether a service answers and takes its key, without having a
 * word read: it costs nothing. Answers with how many voices it offers, 0 when
 * it cannot say.
 */
export async function tryService(service: VoiceService, signal?: AbortSignal): Promise<number> {
  if (service.kind === "pretend") return PRETEND_VOICES.length;
  // Cerberus's own voice is tried with its own button, which has it read a line.
  if (service.kind === "builtin") return BUILTIN_VOICES.length;
  if (service.kind === "elevenlabs") return (await elevenVoices(service, signal)).length;
  if (service.kind === "google") {
    await ask(service, `${needAddress(service)}/v1beta/models?pageSize=1`, { headers: { "x-goog-api-key": service.apiKey, accept: "application/json" } }, signal);
    return GOOGLE_VOICES.length + (await customOptions(service, signal)).length;
  }
  try {
    return (await openAiVoices(service, signal)).length;
  } catch {
    // No list of voices: OpenAI's own service keeps none. If it lists its models, it is there and takes the key.
    await ask(service, `${needAddress(service)}/models`, { headers: { ...bearer(service), accept: "application/json" } }, signal);
    return 0;
  }
}
