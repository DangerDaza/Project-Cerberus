// Where voices are kept.
//
// Voice services, with their keys, and which voice the Narrator reads in
// belong to this PC: they are kept with the app's other settings and never
// travel with a world. Each person's own voice belongs to their world, and is
// kept in that world's file beside its name and premise, so it comes along
// when the world is backed up or moved.

import {
  DEFAULT_VOICE_JOB,
  VOICE_KINDS,
  readAutoLimit,
  readPick,
  readSpeed,
  type PersonVoices,
  type VoiceJob,
  type VoiceKind,
  type VoicePick,
  type VoiceServiceInfo,
  type VoiceServiceInput,
} from "../../shared/voice.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";

/** A voice service as it is saved, key and all. Only src/server/voice ever sees one. */
export interface VoiceService {
  id: number;
  name: string;
  kind: VoiceKind;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const SERVICES = "voice.services";
const LAST_ID = "voice.lastId";
const JOB = "voice.job";
/** Where a world keeps its people's voices. */
const WORLD_VOICES = "voices";

function keyHint(key: string): string {
  if (!key) return "";
  return key.length <= 8 ? "••••" : `••••${key.slice(-4)}`;
}

export function toVoiceServiceInfo(s: VoiceService): VoiceServiceInfo {
  return { id: s.id, name: s.name, kind: s.kind, baseUrl: s.baseUrl, hasKey: s.apiKey.length > 0, keyHint: keyHint(s.apiKey), model: s.model };
}

function isService(value: unknown): value is VoiceService {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "number" &&
    typeof v.name === "string" &&
    typeof v.kind === "string" &&
    (VOICE_KINDS as readonly string[]).includes(v.kind) &&
    typeof v.baseUrl === "string" &&
    typeof v.apiKey === "string" &&
    typeof v.model === "string"
  );
}

export function listVoiceServices(app: AppDb): VoiceService[] {
  const saved = app.getSetting<unknown>(SERVICES, []);
  return Array.isArray(saved) ? saved.filter(isService) : [];
}

export function getVoiceService(app: AppDb, id: number): VoiceService | undefined {
  return listVoiceServices(app).find((s) => s.id === id);
}

function clean(input: VoiceServiceInput, key: string): Omit<VoiceService, "id"> {
  // Neither the pretend voice nor Cerberus's own has an address, a key or a model to name.
  const pretend = input.kind === "pretend" || input.kind === "builtin";
  return {
    name: input.name.trim(),
    kind: input.kind,
    baseUrl: pretend ? "" : input.baseUrl.trim().replace(/\/+$/, ""),
    apiKey: pretend ? "" : key,
    model: pretend ? "" : input.model.trim(),
  };
}

export function createVoiceService(app: AppDb, input: VoiceServiceInput): VoiceService {
  // A number is never used twice, so a voice picked on a deleted service can never come to mean another one.
  const id = Math.max(app.getSetting<number>(LAST_ID, 0), ...listVoiceServices(app).map((s) => s.id)) + 1;
  const service: VoiceService = { id, ...clean(input, (input.apiKey ?? "").trim()) };
  app.setSetting(LAST_ID, id);
  app.setSetting(SERVICES, [...listVoiceServices(app), service]);
  return service;
}

export function updateVoiceService(app: AppDb, id: number, input: VoiceServiceInput): VoiceService | undefined {
  const all = listVoiceServices(app);
  const existing = all.find((s) => s.id === id);
  if (!existing) return undefined;
  // An empty key box keeps the saved key, as it does for an AI connection.
  const typed = (input.apiKey ?? "").trim();
  const next: VoiceService = { id, ...clean(input, typed || existing.apiKey) };
  app.setSetting(
    SERVICES,
    all.map((s) => (s.id === id ? next : s)),
  );
  return next;
}

export function deleteVoiceService(app: AppDb, id: number): void {
  app.setSetting(
    SERVICES,
    listVoiceServices(app).filter((s) => s.id !== id),
  );
  const job = getVoiceJob(app);
  if (job.narrator?.service === id) setVoiceJob(app, { ...job, narrator: null });
}

export function getVoiceJob(app: AppDb): VoiceJob {
  const saved = app.getSetting<Partial<VoiceJob>>(JOB, {});
  return {
    enabled: saved.enabled === true ? true : DEFAULT_VOICE_JOB.enabled,
    narrator: readPick(saved.narrator),
    speed: readSpeed(saved.speed),
    // Both are off unless the saved settings say on in so many words.
    auto: saved.auto === true,
    autoLimit: readAutoLimit(saved.autoLimit),
    readOn: saved.readOn === true,
  };
}

export function setVoiceJob(app: AppDb, job: VoiceJob): VoiceJob {
  app.setSetting(JOB, {
    enabled: job.enabled === true,
    narrator: readPick(job.narrator),
    speed: readSpeed(job.speed),
    auto: job.auto === true,
    autoLimit: readAutoLimit(job.autoLimit),
    readOn: job.readOn === true,
  });
  return getVoiceJob(app);
}

/** Each person's own voice in this world. Whatever else the file holds there is left out. */
export function personVoices(world: WorldDb): PersonVoices {
  let saved: unknown = null;
  try {
    saved = JSON.parse(world.getMeta(WORLD_VOICES) || "{}");
  } catch {
    // A world file can come from anywhere. What cannot be read counts as no voices.
  }
  const out: PersonVoices = {};
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return out;
  for (const [id, value] of Object.entries(saved as Record<string, unknown>)) {
    const pick = readPick(value);
    if (pick && /^\d+$/.test(id)) out[id] = pick;
  }
  return out;
}

/** Gives a person a voice of their own, or with null takes it away again. */
export function setPersonVoice(world: WorldDb, personId: number, pick: VoicePick | null): PersonVoices {
  const voices = personVoices(world);
  if (pick) voices[String(personId)] = pick;
  else delete voices[String(personId)];
  // Someone who has left the world keeps no voice in it.
  const here = new Set(world.listPeople().map((p) => String(p.id)));
  for (const id of Object.keys(voices)) if (!here.has(id)) delete voices[id];
  world.setMeta(WORLD_VOICES, JSON.stringify(voices));
  return voices;
}
