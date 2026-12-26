// Custom voices: voices a person made themselves, which Google keeps for them.
//
// Beside the voices that come with it, Google's Gemini API keeps voices a
// person made themselves: from a few written sentences about how the voice
// should sound, or from a recording of someone who says aloud that they agree
// to it. They live with Google, under the same key that reads aloud, so a
// voice made anywhere with that key (here, or in another program) is listed
// here, and one made here is there for the others.
//
// Written against Google's own description of these addresses. Where its
// pages write a name two ways (display_name, displayName), both are read.
//
// Nothing here is kept by Cerberus: not a voice, not a description, not a
// recording. A recording goes from the page to this PC and on to Google, and
// is gone from memory when the request is over.

import {
  DEFAULT_VOICE_MODEL,
  CUSTOM_VOICE_DESCRIPTION_MAX,
  CUSTOM_VOICE_NAME_MAX,
  CUSTOM_VOICE_SAMPLE_SECONDS,
  isCustomVoiceId,
  type MadeVoice,
  type CustomVoice,
} from "../../shared/voice.ts";
import { UserError } from "../errors.ts";
import { ServiceRefused, ask, fail, googleBytes, needAddress, soundKind } from "./speak.ts";
import type { VoiceService } from "./store.ts";

/** A hundred to a page, and no more pages than hold every voice Google keeps for one key. */
const PAGE = 100;
const PAGES = 5;

/** The longest recording taken, in bytes. Half a minute as Cerberus sends it is under a megabyte and a half. */
const CLIP_MAX_BYTES = 4 * 1024 * 1024;
/** The agreement is one sentence: it is said in a few seconds. */
const CONSENT_SECONDS = { least: 2, most: 30 } as const;

const headers = (service: VoiceService): Record<string, string> => ({ "x-goog-api-key": service.apiKey, accept: "application/json" });

function onlyGoogle(service: VoiceService): void {
  if (service.kind !== "google") throw new UserError("Only Google's voice service keeps custom voices.", 409);
}

function textOf(o: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const v = o[key];
    if (typeof v === "string" && v) return v;
  }
  return "";
}

/** One voice as Google describes it, or null when it is not a custom voice. */
function readVoice(value: unknown): CustomVoice | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  // Google names a voice "voice_…", and in some answers "voices/voice_…".
  const id = textOf(o, "id", "name").replace(/^voices\//, "");
  if (!isCustomVoiceId(id)) return null;
  const type = textOf(o, "type").toLowerCase();
  const how = type === "prompted" ? "described" : type === "replicated" ? "recorded" : "";
  // A voice that comes with the service is never a custom voice, whatever it is called.
  if (type && !how) return null;
  const expires = textOf(o, "expire_time", "expireTime");
  return {
    id,
    name: (textOf(o, "display_name", "displayName") || id).slice(0, 200),
    how,
    expires: Number.isFinite(Date.parse(expires)) ? new Date(expires).toISOString() : "",
  };
}

/** The custom voices that Google keeps under this service's key, by name. */
export async function listCustomVoices(service: VoiceService, signal?: AbortSignal): Promise<CustomVoice[]> {
  onlyGoogle(service);
  const base = needAddress(service);
  const found = new Map<string, CustomVoice>();
  let token = "";
  for (let page = 0; page < PAGES; page++) {
    const url = `${base}/v1beta/voices?type=prompted&type=replicated&page_size=${PAGE}${token ? `&page_token=${encodeURIComponent(token)}` : ""}`;
    const res = await ask(service, url, { headers: headers(service) }, signal);
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const list = json && Array.isArray(json.voices) ? json.voices : [];
    for (const item of list) {
      const voice = readVoice(item);
      if (voice) found.set(voice.id, voice);
    }
    token = json ? textOf(json, "next_page_token", "nextPageToken") : "";
    if (!token) break;
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function nameOf(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) throw new UserError("Give the voice a name.");
  if (clean.length > CUSTOM_VOICE_NAME_MAX) throw new UserError("That name is too long for a voice.");
  return clean;
}

/** The voice Google says it made, out of its answer. */
function made(service: VoiceService, json: unknown, fallbackName: string, how: CustomVoice["how"]): MadeVoice {
  const top = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  const inner = top.voice && typeof top.voice === "object" ? (top.voice as Record<string, unknown>) : top;
  const voice = readVoice(inner);
  if (!voice) throw fail(`${service.name} answered, but named no voice it made. Look under its custom voices: it may be there all the same.`);
  // From here on the voice exists at Google. Nothing below may lose track of it.
  const result: MadeVoice = { voice: { ...voice, name: voice.name === voice.id ? fallbackName : voice.name, how: voice.how || how }, sample: null };
  try {
    const sample = inner.sample_audio ?? inner.sampleAudio;
    if (sample && typeof sample === "object") {
      const s = sample as Record<string, unknown>;
      const data = typeof s.data === "string" ? s.data : "";
      if (data) {
        const spoken = googleBytes(service, { data, mime: textOf(s, "mime_type", "mimeType") });
        result.sample = { kind: spoken.kind, data: Buffer.from(spoken.bytes).toString("base64") };
      }
    }
  } catch {
    // A sample that cannot be played is no reason to say the voice was not made.
  }
  return result;
}

/**
 * Has Google make a voice from a few sentences about how it should sound.
 * Google keeps the voice from that moment on, so the answer always names it.
 */
export async function describeVoice(service: VoiceService, input: { name: string; description: string }, signal?: AbortSignal): Promise<MadeVoice> {
  onlyGoogle(service);
  const name = nameOf(input.name);
  const description = input.description.replace(/\s+/g, " ").trim();
  if (!description) throw new UserError("Say in a sentence or two how the voice should sound.");
  if (description.length > CUSTOM_VOICE_DESCRIPTION_MAX) throw new UserError("That is more than a voice is made from. A sentence or two is what Google asks for.");
  const res = await ask(
    service,
    `${needAddress(service)}/v1beta/voices`,
    {
      method: "POST",
      headers: { ...headers(service), "content-type": "application/json" },
      body: JSON.stringify({
        // Google only makes a described voice it also keeps.
        store: true,
        voice: { model: service.model || DEFAULT_VOICE_MODEL.google, type: "prompted", display_name: name, prompted: { input: description } },
      }),
    },
    signal,
  );
  return made(service, await res.json().catch(() => null), name, "described");
}

/**
 * How long a sound file of the plain kind lasts, in seconds, or null when it
 * is not one. Only what its own first lines say is believed.
 */
export function wavSeconds(bytes: Uint8Array): number | null {
  if (soundKind(bytes) !== "audio/wav" || bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 12;
  let rate = 0;
  while (at + 8 <= bytes.length) {
    const name = String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
    const size = view.getUint32(at + 4, true);
    if (name === "fmt " && at + 20 <= bytes.length) rate = view.getUint32(at + 16, true);
    if (name === "data") {
      if (rate <= 0) return null;
      return Math.min(size, bytes.length - at - 8) / rate;
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

function clip(encoded: string, what: string, bounds: { least: number; most: number }): string {
  if (!encoded) throw new UserError(`${what} is missing.`);
  // Text that stands for bytes is a third longer than the bytes.
  if (encoded.length > (CLIP_MAX_BYTES * 4) / 3 + 4) throw new UserError(`${what} is longer than Cerberus takes.`, 413);
  const bytes = new Uint8Array(Buffer.from(encoded, "base64"));
  const seconds = wavSeconds(bytes);
  if (seconds === null) throw new UserError(`${what} is not a sound file Cerberus can pass on.`);
  if (seconds < bounds.least) throw new UserError(`${what} is too short: it should last at least ${bounds.least} seconds.`);
  if (seconds > bounds.most + 0.5) throw new UserError(`${what} is too long: it should last no more than ${bounds.most} seconds.`);
  return Buffer.from(bytes).toString("base64");
}

/**
 * Has Google make a voice from a recording of someone speaking, together with
 * a recording of the same person saying that they agree. Google checks that
 * one person says both, and refuses when it thinks otherwise. Neither
 * recording is kept here.
 */
export async function recordVoice(service: VoiceService, input: { name: string; sample: string; consent: string }, signal?: AbortSignal): Promise<MadeVoice> {
  onlyGoogle(service);
  const name = nameOf(input.name);
  const sample = clip(input.sample, "The recording of the voice", CUSTOM_VOICE_SAMPLE_SECONDS);
  const consent = clip(input.consent, "The recording of the agreement", CONSENT_SECONDS);
  const res = await ask(
    service,
    `${needAddress(service)}/v1beta/voices`,
    {
      method: "POST",
      headers: { ...headers(service), "content-type": "application/json" },
      body: JSON.stringify({
        store: true,
        voice: {
          model: service.model || DEFAULT_VOICE_MODEL.google,
          type: "replicated",
          display_name: name,
          replicated: { source_audio: { mime_type: "audio/wav", data: sample }, consent_audio: { mime_type: "audio/wav", data: consent } },
        },
      }),
    },
    signal,
  );
  return made(service, await res.json().catch(() => null), name, "recorded");
}

/**
 * Has Google stop keeping a custom voice. It cannot be had
 * back. One that Google no longer knows counts as done.
 */
export async function deleteCustomVoice(service: VoiceService, id: string, signal?: AbortSignal): Promise<void> {
  onlyGoogle(service);
  // Only ever a custom voice: a voice that comes with the service is never named here.
  if (!isCustomVoiceId(id)) throw new UserError("That is not one of your custom voices.", 404);
  try {
    await ask(service, `${needAddress(service)}/v1beta/voices/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers(service) }, signal);
  } catch (err) {
    if (err instanceof ServiceRefused && err.answered === 404) return;
    throw err;
  }
}
