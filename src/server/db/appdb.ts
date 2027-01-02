// Every setting, asked for by its name.
//
// Those that belong to this PC never travel with a world: AI connections (with
// their keys), the look, other devices. How a story is written and kept is set
// for each world: asked for or changed while something is done for a world
// (atworld.ts), such a setting is that world's own (ownsettings.ts).

import { contextFrom, USUAL_CONTEXT } from "../../shared/context.ts";
import { DEFAULT_TUNING, TUNING_LIMITS, type HeadName, type HeadsTuning } from "../../shared/rules.ts";
import type { ConnectionInfo, ConnectionInput, HeadJob, MeaningJob, NarratorJob, NoteTakerJob, TrackerJob } from "../../shared/types.ts";
import { BUILTIN_PRESETS, cleanPreset, PRESET_LIMITS, type Preset, type PresetInput } from "../../shared/presets.ts";
import { rangeFrom, USUAL_RANGE } from "../../shared/replylength.ts";
import type { SibylJob } from "../../shared/sibyl.ts";
import type { PretendJob } from "../../shared/world.ts";
import { randomBytes } from "node:crypto";
import { worldNow } from "../atworld.ts";
import type { Wrapper } from "./keylock.ts";
import { keepOwnSettings, OF_A_WORLD, ownSettings } from "./ownsettings.ts";
import { SettingsGraph, type ConnectionRow } from "./settingsgraph.ts";

import type { WorldDb } from "./worlddb.ts";

export type { ConnectionRow };

export const DEFAULT_NARRATOR: NarratorJob = {
  connectionId: null,
  model: "",
  effort: "medium",
  ...USUAL_RANGE,
  fullScenes: "previous",
  ...USUAL_CONTEXT,
};

/** Search by meaning is off until someone switches it on. */
export const DEFAULT_MEANING: MeaningJob = {
  enabled: false,
  engine: "builtin",
  builtinModel: "",
  connectionId: null,
  connectionModel: "",
};

export const DEFAULT_NOTE_TAKER: NoteTakerJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "low",
};

/** A head thinks while you read, so it can afford more thought than the note-taker. */
export const DEFAULT_TRACKER: TrackerJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "low",
};

export const DEFAULT_HEAD: HeadJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "medium",
};

/** The pretend player types short messages, so it needs little thought. */
export const DEFAULT_PRETEND: PretendJob = {
  enabled: true,
  connectionId: null,
  model: "",
  effort: "low",
};

/** Sibyl makes what the player will keep, and is asked seldom, so she thinks as much as the narrator does. */
export const DEFAULT_SIBYL: SibylJob = {
  connectionId: null,
  model: "",
  effort: "medium",
};

function keyHint(key: string): string {
  if (!key) return "";
  return key.length <= 8 ? "••••" : `••••${key.slice(-4)}`;
}

/** What someone typed, ready to be kept. A key left empty keeps the one there is. */
function connectionFields(input: ConnectionInput, key: string): Omit<ConnectionRow, "id"> {
  return {
    name: input.name.trim(),
    kind: input.kind,
    base_url: input.baseUrl.trim(),
    api_key: input.apiKey?.trim() || key,
    default_model: input.defaultModel.trim(),
    refusal_fallback: input.refusalFallback ? 1 : 0,
  };
}

export function toConnectionInfo(row: ConnectionRow): ConnectionInfo {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    baseUrl: row.base_url,
    hasKey: row.api_key.length > 0,
    keyHint: keyHint(row.api_key),
    defaultModel: row.default_model,
    refusalFallback: row.refusal_fallback === 1,
  };
}

export class AppDb {
  readonly db: SettingsGraph;

  /** `dataDir` is the folder that holds this PC's settings and worlds. */
  constructor(dataDir: string, by?: Wrapper | null) {
    this.db = new SettingsGraph(dataDir, by);
  }

  listConnections(): ConnectionRow[] {
    return this.db.list();
  }

  getConnection(id: number): ConnectionRow | undefined {
    return this.db.list().find((c) => c.id === id);
  }

  createConnection(input: ConnectionInput): ConnectionRow {
    return this.getConnection(this.db.add(connectionFields(input, "")))!;
  }

  updateConnection(id: number, input: ConnectionInput): ConnectionRow | undefined {
    const existing = this.getConnection(id);
    if (!existing) return undefined;
    this.db.change(id, connectionFields(input, existing.api_key));
    return this.getConnection(id);
  }

  /** Deletes it, and takes it off every job. A world that had it for a job of its own goes back to Cerberus's AI for that job (`ownOf`). */
  deleteConnection(id: number): void {
    this.db.remove(id);
    const job = this.getNarrator();
    if (job.connectionId === id) this.setNarrator({ ...job, connectionId: null });
    const notes = this.getNoteTaker();
    if (notes.connectionId === id) this.setNoteTaker({ ...notes, connectionId: null });
    for (const head of ["evil", "chaos"] as const) {
      const own = this.getHead(head);
      if (own.connectionId === id) this.setHead(head, { ...own, connectionId: null });
    }
    const pretend = this.getPretend();
    if (pretend.connectionId === id) this.setPretend({ ...pretend, connectionId: null });
    const sibyl = this.getSibyl();
    if (sibyl.connectionId === id) this.setSibyl({ ...sibyl, connectionId: null });
    const tracker = this.getTracker();
    if (tracker.connectionId === id) this.setTracker({ ...tracker, connectionId: null });
    const meaning = this.getMeaning();
    if (meaning.connectionId === id) this.setMeaning({ ...meaning, connectionId: null });
  }

  getSetting<T>(key: string, fallback: T): T {
    const world = OF_A_WORLD.has(key) ? worldNow() : undefined;
    if (world) {
      const own = this.ownOf(world);
      // A copy, so that nobody can change what is held by changing what they were given.
      if (key in own) return structuredClone(own[key]) as T;
    }
    return this.ofCerberus(key, fallback);
  }

  /** A setting as Cerberus has it, whatever a world has of its own. */
  private ofCerberus<T>(key: string, fallback: T): T {
    const value = this.db.get(key);
    if (value === undefined) return fallback;
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }

  setSetting(key: string, value: unknown): void {
    const world = OF_A_WORLD.has(key) ? worldNow() : undefined;
    if (world) keepOwnSettings(world, this.pc(), { ...this.ownOf(world), [key]: value });
    else this.db.set(key, JSON.stringify(value));
  }

  // what each world has of its own

  /** Made up once. It says nothing of the PC: it only tells this one from another. */
  private pc(): string {
    let id = this.ofCerberus<string>("pc.id", "");
    if (!id) this.db.set("pc.id", JSON.stringify((id = randomBytes(8).toString("hex"))));
    return id;
  }

  /**
   * What a world has of its own, fit to be used here: a job whose AI connection
   * was deleted since, or was one of another PC's, goes back to the AI the job
   * has in Cerberus.
   */
  private ownOf(world: WorldDb): Record<string, unknown> {
    const { pc, values } = ownSettings(world);
    const here = pc === this.pc();
    const out = { ...values };
    for (const key of Object.keys(out)) {
      if (!key.startsWith("job.")) continue;
      const job = out[key] as { connectionId?: unknown } | null;
      if (!job || typeof job !== "object") {
        delete out[key];
        continue;
      }
      const narrates = key === "job.narrator";
      if (typeof job.connectionId === "number" ? here && this.getConnection(job.connectionId) : !narrates) continue;
      const usual = this.ofCerberus<{ connectionId?: number | null; model?: string }>(key, {});
      out[key] = { ...job, connectionId: usual.connectionId ?? null, model: usual.model ?? "" };
    }
    return out;
  }

  /** Every setting a world goes by, as another world can be given them: its own, and the rest as Cerberus has them. */
  settingsOf(world: WorldDb): Record<string, unknown> {
    const own = this.ownOf(world);
    const out: Record<string, unknown> = {};
    for (const key of OF_A_WORLD) {
      const value = key in own ? own[key] : this.ofCerberus<unknown>(key, undefined);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }

  /** Has a world go by these from now on, in place of all it had. */
  giveSettings(world: WorldDb, values: Record<string, unknown>): void {
    keepOwnSettings(world, this.pc(), values);
  }

  getNarrator(): NarratorJob {
    // An earlier version kept a word for the length ("short"), which is read as the range it stood for.
    const { replyLength, ...saved } = this.getSetting<Partial<NarratorJob> & { replyLength?: string }>("job.narrator", {});
    return { ...DEFAULT_NARRATOR, ...saved, ...rangeFrom({ ...saved, replyLength }), ...contextFrom(saved) };
  }

  setNarrator(job: NarratorJob): void {
    this.setSetting("job.narrator", job);
  }

  getNoteTaker(): NoteTakerJob {
    return { ...DEFAULT_NOTE_TAKER, ...this.getSetting<Partial<NoteTakerJob>>("job.noteTaker", {}) };
  }

  setNoteTaker(job: NoteTakerJob): void {
    this.setSetting("job.noteTaker", job);
  }

  getTracker(): TrackerJob {
    return { ...DEFAULT_TRACKER, ...this.getSetting<Partial<TrackerJob>>("job.tracker", {}) };
  }

  setTracker(job: TrackerJob): void {
    this.setSetting("job.tracker", job);
  }

  getMeaning(): MeaningJob {
    return { ...DEFAULT_MEANING, ...this.getSetting<Partial<MeaningJob>>("job.meaning", {}) };
  }

  setMeaning(job: MeaningJob): void {
    this.setSetting("job.meaning", job);
  }

  getHead(head: HeadName): HeadJob {
    return { ...DEFAULT_HEAD, ...this.getSetting<Partial<HeadJob>>(`job.${head}`, {}) };
  }

  setHead(head: HeadName, job: HeadJob): void {
    this.setSetting(`job.${head}`, job);
  }

  /**
   * Whether a head acts. Settings has one switch for each and no longer one
   * for both, but the one for both is still kept (`heads.tuning.on`), so that
   * a world whose heads were put to sleep with it stays as it was left.
   */
  headAwake(head: HeadName): boolean {
    return this.getTuning().on && this.getHead(head).enabled;
  }

  /**
   * Wake one head or put it to sleep. Waking one while both were asleep under
   * the old switch wakes only that one: the other is put to sleep by its own
   * switch first, so it does not come awake unasked.
   */
  wakeHead(head: HeadName, awake: boolean): void {
    if (awake && !this.getTuning().on) {
      const other: HeadName = head === "evil" ? "chaos" : "evil";
      this.setHead(other, { ...this.getHead(other), enabled: false });
      this.setTuning({ on: true });
    }
    this.setHead(head, { ...this.getHead(head), enabled: awake });
  }

  getPretend(): PretendJob {
    return { ...DEFAULT_PRETEND, ...this.getSetting<Partial<PretendJob>>("job.pretend", {}) };
  }

  setPretend(job: PretendJob): void {
    this.setSetting("job.pretend", job);
  }

  getSibyl(): SibylJob {
    return { ...DEFAULT_SIBYL, ...this.getSetting<Partial<SibylJob>>("job.sibyl", {}) };
  }

  setSibyl(job: SibylJob): void {
    this.setSetting("job.sibyl", job);
  }

  /** The numbers the heads run on, kept inside their limits whatever was stored. */
  getTuning(): HeadsTuning {
    const stored = this.getSetting<Partial<HeadsTuning>>("heads.tuning", {});
    // CERBERUS_HEADS=off starts a fresh install with the heads asleep. The tests use it, so that a roll of the dice cannot change a story they check word for word.
    const startOn = process.env.CERBERUS_HEADS === "off" ? false : DEFAULT_TUNING.on;
    const out: HeadsTuning = { ...DEFAULT_TUNING, on: stored.on === undefined ? startOn : stored.on === true };
    for (const key of Object.keys(TUNING_LIMITS) as (keyof typeof TUNING_LIMITS)[]) {
      const v = Number(stored[key]);
      if (Number.isFinite(v)) out[key] = Math.min(TUNING_LIMITS[key].max, Math.max(TUNING_LIMITS[key].min, Math.round(v)));
    }
    return out;
  }

  setTuning(tuning: Partial<HeadsTuning>): HeadsTuning {
    this.setSetting("heads.tuning", { ...this.getTuning(), ...tuning });
    return this.getTuning();
  }

  // presets: ways of writing that a world can be set to

  /** This PC's own presets, in the order they were made. What is stored is cleaned on the way out. */
  ownPresets(): Preset[] {
    const stored = this.getSetting<unknown>("presets", []);
    if (!Array.isArray(stored)) return [];
    const out: Preset[] = [];
    for (const raw of stored) {
      const id = raw && typeof raw === "object" && typeof (raw as { id?: unknown }).id === "string" ? (raw as { id: string }).id : "";
      const preset = cleanPreset(raw);
      if (id && !id.startsWith("builtin:") && preset.name) out.push({ id, ...preset });
    }
    return out;
  }

  /** The ones that ship with the app, then this PC's own. */
  listPresets(): Preset[] {
    return [...BUILTIN_PRESETS, ...this.ownPresets()];
  }

  getPreset(id: string): Preset | undefined {
    return id ? this.listPresets().find((p) => p.id === id) : undefined;
  }

  /** Keep a new preset, or change one of this PC's own. Returns undefined when `id` is not one of them. */
  savePreset(id: string | null, input: PresetInput): Preset | undefined {
    const own = this.ownPresets();
    const clean = cleanPreset(input);
    if (id === null) {
      if (own.length >= PRESET_LIMITS.count) return undefined;
      const made: Preset = { id: `p_${randomBytes(5).toString("hex")}`, ...clean };
      this.setSetting("presets", [...own, made]);
      return made;
    }
    const at = own.findIndex((p) => p.id === id);
    if (at < 0) return undefined;
    own[at] = { id, ...clean };
    this.setSetting("presets", own);
    return own[at];
  }

  deletePreset(id: string): void {
    this.setSetting("presets", this.ownPresets().filter((p) => p.id !== id));
  }

  // the person's own versions of the prompts the app runs on

  getPromptEdits(): Record<string, { text: string; base: string }> {
    const stored = this.getSetting<unknown>("prompts.edits", {});
    const out: Record<string, { text: string; base: string }> = {};
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return out;
    for (const [id, v] of Object.entries(stored as Record<string, unknown>)) {
      const e = v as { text?: unknown; base?: unknown } | null;
      if (e && typeof e.text === "string" && e.text.trim()) out[id] = { text: e.text, base: typeof e.base === "string" ? e.base : "" };
    }
    return out;
  }

  /** `edit` null goes back to the default. */
  setPromptEdit(id: string, edit: { text: string; base: string } | null): void {
    const all = this.getPromptEdits();
    if (edit) all[id] = edit;
    else delete all[id];
    this.setSetting("prompts.edits", all);
  }

  clearPromptEdits(): void {
    this.setSetting("prompts.edits", {});
  }

  // the AI's own switches, for each job

  getAiOptions(): Record<string, unknown> {
    const stored = this.getSetting<unknown>("ai.options", {});
    return stored && typeof stored === "object" && !Array.isArray(stored) ? { ...(stored as Record<string, unknown>) } : {};
  }

  /** `options` null goes back to the service's own defaults. */
  setAiOptions(job: string, options: unknown | null): void {
    const all = this.getAiOptions();
    if (options) all[job] = options;
    else delete all[job];
    this.setSetting("ai.options", all);
  }

  clearAiOptions(): void {
    this.setSetting("ai.options", {});
  }

  addCost(usd: number): void {
    if (!(usd > 0)) return;
    this.setSetting("cost.total", this.getSetting<number>("cost.total", 0) + usd);
  }
}
