// A preset: a named way of writing that a world can be set to.
//
// It holds taste, never the narrator's job. The narrator's rules (who it
// plays, what it must not write, what the app's tags mean) are the same for
// every world and are not in here, so a preset can be swapped, shared or
// thrown away without a story losing its memory, its secrets or its people.
//
// What a preset says is put into the prompt as ordinary sentences, with the
// world. Each switch below becomes a sentence that says what to do, because
// an AI that is told what to avoid tends to find the next thing like it.
//
// The numbers at the end ("sampling") are sent only to services that take
// them. Claude's newer models refuse them, so a Claude connection never
// receives them.
//
// Pure: no server, no screen. Both use it.

/** Numbers some AI services take with a request. null leaves it to the service. */
export interface Sampling {
  temperature: number | null;
  topP: number | null;
  topK: number | null;
  minP: number | null;
  repeatPenalty: number | null;
}

export type PresetPanel = "standard" | "direct";
export type PresetPov = "" | "second" | "third";
export type PresetTense = "" | "present" | "past";
export type PresetSpeech = "" | "little" | "much";

export interface Preset {
  id: string;
  name: string;
  /** A line for the person choosing, never sent to an AI. */
  about: string;
  /**
   * Which panel the preset is worked with. "standard" is the switches below,
   * with patches beside them. "direct" has the panel taken out: the patches,
   * in their order, are everything the preset sends, and nothing else in it
   * is read.
   */
  panel: PresetPanel;
  /** Empty keeps the narrator's own habit: "you", in the present. */
  pov: PresetPov;
  tense: PresetTense;
  /** How much of a reply is people talking. Empty leaves it to the moment. */
  speech: PresetSpeech;
  /** The switches that are on, by id, from SWITCHES. One that is not known is dropped. */
  switches: string[];
  /**
   * The person's own wording for a switch, by the switch's id. Where one is
   * given, it is what the narrator reads when that switch is on, in place of
   * the standard sentence.
   */
  own: Record<string, string>;
  /** Patches of the person's own, for what no switch covers. */
  patches: Patch[];
  /** Anything else about the prose, in the person's own words. */
  prose: string;
  /** How sex and violence are written, in the person's own words. */
  tone: string;
  sampling: Sampling;
  /** True for the ones that ship with the app. They can be copied, not changed. */
  builtin?: boolean;
}

/**
 * A patch of the person's own: a name, their words, and where the narrator
 * reads them. "style" is with the world's lasting notes on how to write.
 * "people" is for how people act and talk: it is read near the end, in one
 * place with the conditions of whoever is in the scene, and a person's own
 * condition wins where the two differ. "last" is in the line for this one reply, the last thing read before it
 * writes, which costs a little more on every reply and weighs the most.
 */
export interface Patch {
  id: string;
  name: string;
  text: string;
  on: boolean;
  where: PatchWhere;
}

export type PatchWhere = "style" | "people" | "last";

export const PATCH_PLACES: readonly PatchWhere[] = ["style", "people", "last"];

export type PresetInput = Omit<Preset, "id" | "builtin">;

/**
 * One thing a reader would notice in a reply, that can be switched on.
 *
 * `tells` is the sentence the narrator reads when it is on. It says what to
 * do. A new switch is a line here and nothing else: the form, the file and
 * the prompt all read this list. Two that would pull against each other
 * belong in one pick list (as point of view, tense and how much people talk
 * are), not here, so that no two switches can contradict each other.
 */
export interface Switch {
  id: string;
  group: SwitchGroup;
  label: string;
  /** What it does, for the person choosing. */
  hint: string;
  tells: string;
  /**
   * "people" for a rule about how people act and talk: it is read beside the
   * conditions of the people in the scene. Left out, it is with the notes on style.
   */
  place?: "people";
}

export const SWITCH_GROUPS = ["Pace", "Description", "Talk", "People"] as const;
export type SwitchGroup = (typeof SWITCH_GROUPS)[number];

export const SWITCHES: readonly Switch[] = [
  {
    id: "noEcho",
    group: "Pace",
    label: "Never retell what I just wrote",
    hint: "A reply starts with what happens next, not with your own message said back to you.",
    tells:
      "Begin with what happens next. The player has just read their own message, so nothing in it is told a second time: their words are not quoted back, their actions are not described again, and neither is summed up. Someone answering them answers the point, without first repeating the player's phrase as a question or an echo. Show only what their words and actions cause.",
  },
  {
    id: "oneMove",
    group: "Pace",
    label: "One move each, then my turn",
    hint: "Each person does one thing and says their piece, and the reply stops so you can answer.",
    tells: "In one reply each person present does one thing and says what they have to say about it. Show what comes of it, and stop there so the player can answer.",
  },
  {
    id: "slow",
    group: "Pace",
    label: "Take it slowly",
    hint: "The story stays in the moment at hand and does not hurry to where it is going.",
    tells: "Take your time. Stay inside the moment at hand and let it run its full length; where it leads can wait until the player gets there.",
  },
  {
    id: "describeOnce",
    group: "Description",
    label: "Describe a thing once",
    hint: "Something is described in full the first time, and afterwards only when it has changed.",
    tells: "Describe a person, a place or a thing in full the first time it matters, and then leave it alone. Come back to it only when it has changed, and say only what changed. A detail used in the last few replies has done its work.",
  },
  {
    id: "drawn",
    group: "Description",
    label: "Show messages, letters and signs as what they are",
    hint: "A phone message, a letter, a note or a sign is set apart on the page in its own hand. The narrator only marks it; the app draws it.",
    tells:
      "When something written is read in the story (a message on a phone, a letter, a note, a sign), give it a paragraph of its own. Start that paragraph with one of the words text, letter, note or sign in square brackets, the way a speaker's name is given. Inside the brackets, after the word, add from and the writer's name when there is one, spelled as in the cast. Then, on the next line, its words exactly as written, with no quotation marks round them and no blank line inside them. Write no other markup for it: the page draws it.",
  },
  {
    id: "newPeople",
    group: "Description",
    label: "Show someone new from head to foot",
    hint: "A new person gets a full look the first time, and a name that is not the first one an AI reaches for.",
    tells: "When someone new comes into the story, show them once from head to foot, worked into what they are doing: face and hair, build, what they wear and carry. Give them a name that belongs to this world's people, and pass over the first name that comes to mind.",
  },
  {
    id: "literal",
    group: "Description",
    label: "Say it as it is",
    hint: "Exact, physical detail in place of comparisons.",
    tells: "Say a thing as it is. Where a comparison comes to mind, give the exact detail it was reaching for: a size, a colour, a sound, a weight.",
  },
  {
    id: "bodies",
    group: "Description",
    place: "people",
    label: "Feelings show in what people do",
    hint: "What someone feels is shown by what anyone in the room could see or hear, in large movements more than small tells.",
    tells: "Show what people feel through what anyone in the room could see or hear them do: where they go, what they pick up or put down, how their voice changes. Choose the large, plain movement over the small tell.",
  },
  {
    id: "flow",
    group: "Description",
    label: "Flowing narration",
    hint: "Narration in full, connected sentences of varied length.",
    tells: "Narration runs in full, connected sentences of varied length, each leading into the next.",
  },
  {
    id: "voices",
    group: "Talk",
    place: "people",
    label: "Everyone has their own way of talking",
    hint: "Someone whose card gives no voice is given one habit of speech, and keeps it.",
    tells: "Every person talks in their own way. Where a card gives no voice, settle on one habit of speech for them the first time they speak, and keep to it.",
  },
  {
    id: "actionBreaks",
    group: "Talk",
    place: "people",
    label: "Break up long speeches",
    hint: "Someone who talks at length does something every few lines.",
    tells: "When someone speaks at length, break it up every few lines with what they are doing while they talk.",
  },
  {
    id: "sounds",
    group: "Talk",
    place: "people",
    label: "Write the sounds people make",
    hint: "A laugh, a groan, a slurred or unfinished word is written into the line as it would sound.",
    tells: "The sounds people make are part of their speech and are written as they would sound: a laugh, a groan, a slurred word from someone drunk, a word left unfinished by someone hurt or tired.",
  },
  {
    id: "civil",
    group: "People",
    place: "people",
    label: "Calm until given cause",
    hint: "People are civil by default. Anger and threat have to be earned, and stay in proportion.",
    tells: "People are as calm and civil as their card and the moment allow. Anger and threat come when someone has been given cause, and in proportion to it.",
  },
];

const SWITCH_IDS = new Set(SWITCHES.map((s) => s.id));

/** The ids that are real switches, each once, in the list's own order. */
export function cleanSwitches(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const on = new Set(raw.filter((x): x is string => typeof x === "string" && SWITCH_IDS.has(x)));
  return SWITCHES.filter((s) => on.has(s.id)).map((s) => s.id);
}

export const NO_SAMPLING: Sampling = { temperature: null, topP: null, topK: null, minP: null, repeatPenalty: null };

export const PRESET_LIMITS = { name: 80, about: 300, prose: 8000, tone: 2000, count: 60, own: 2000, patch: 8000, patches: 40 } as const;

/** What each number may be. `whole` numbers are rounded. */
export const SAMPLING_LIMITS: Record<keyof Sampling, { min: number; max: number; whole?: boolean; label: string; hint: string }> = {
  temperature: { min: 0, max: 2, label: "Temperature", hint: "Higher takes more chances with each word. Around 0.7 to 1 is usual." },
  topP: { min: 0, max: 1, label: "Top P", hint: "Only the likeliest words that add up to this share are considered. 1 is everything." },
  topK: { min: 0, max: 200, whole: true, label: "Top K", hint: "Only this many of the likeliest words are considered. 0 is no limit." },
  minP: { min: 0, max: 1, label: "Min P", hint: "Words far less likely than the best one are dropped. 0 is off." },
  repeatPenalty: { min: 0.5, max: 2, label: "Repeat penalty", hint: "Above 1 makes a word less likely once it has been used. 1 is off." },
};

export const EMPTY_PRESET: PresetInput = {
  name: "",
  about: "",
  panel: "standard",
  pov: "",
  tense: "",
  speech: "",
  switches: [],
  own: {},
  patches: [],
  prose: "",
  tone: "",
  sampling: NO_SAMPLING,
};

/**
 * The presets that come with the app. Written for it; none is anyone else's
 * preset. They are a place to start from: copy one and change the copy.
 */
export const BUILTIN_PRESETS: Preset[] = [
  {
    id: "builtin:close",
    builtin: true,
    name: "Close and literal",
    about: "What can be seen, heard and touched, in full sentences. People talk a lot. Nothing is described twice.",
    panel: "standard",
    pov: "",
    tense: "",
    speech: "much",
    switches: ["noEcho", "describeOnce", "drawn", "newPeople", "literal", "bodies", "flow", "voices", "actionBreaks"],
    own: {},
    patches: [],
    prose: "Write what a person standing in the room could see, hear, smell and touch, and let that carry the scene.",
    tone: "",
    sampling: NO_SAMPLING,
  },
  {
    id: "builtin:teller",
    builtin: true,
    name: "A told tale",
    about: "Third person, past tense, with a storyteller's unhurried voice and more narration than talk.",
    panel: "standard",
    pov: "third",
    tense: "past",
    speech: "little",
    switches: ["noEcho", "slow", "describeOnce", "drawn", "flow"],
    own: {},
    patches: [],
    prose:
      "Tell it the way someone tells a story they know well: unhurried, sure of where things stand, with room for the weather, the hour and the small business of the place. One well-chosen detail does more than three. Keep the storyteller out of people's heads; what they feel shows in what they do.",
    tone: "",
    sampling: NO_SAMPLING,
  },
];

// ---- reading one in, from a form or a file --------------------------------------

function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\r\n/g, "\n").slice(0, max) : "";
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Own wordings for switches that exist, and that say something. */
export function cleanOwn(raw: unknown): Record<string, string> {
  const from = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, string> = {};
  for (const s of SWITCHES) {
    const words = text(from[s.id], PRESET_LIMITS.own).trim();
    if (words) out[s.id] = words;
  }
  return out;
}

export function cleanPatches(raw: unknown): Patch[] {
  if (!Array.isArray(raw)) return [];
  const out: Patch[] = [];
  const used = new Set<string>();
  for (const item of raw) {
    if (out.length >= PRESET_LIMITS.patches) break;
    if (!item || typeof item !== "object") continue;
    const from = item as Record<string, unknown>;
    const words = text(from.text, PRESET_LIMITS.patch).trim();
    const name = text(from.name, PRESET_LIMITS.name).trim();
    if (!words && !name) continue;
    let id = typeof from.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(from.id) && !used.has(from.id) ? from.id : "";
    for (let n = out.length + 1; !id; n++) if (!used.has(`patch${n}`)) id = `patch${n}`;
    used.add(id);
    out.push({ id, name: name || "My patch", text: words, on: from.on !== false, where: pick(from.where, PATCH_PLACES, "style") });
  }
  return out;
}

export function cleanSampling(raw: unknown): Sampling {
  const from = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Sampling = { ...NO_SAMPLING };
  for (const key of Object.keys(SAMPLING_LIMITS) as (keyof Sampling)[]) {
    const v = from[key];
    if (v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    const { min, max, whole } = SAMPLING_LIMITS[key];
    const held = Math.min(max, Math.max(min, n));
    out[key] = whole ? Math.round(held) : Math.round(held * 1000) / 1000;
  }
  return out;
}

/** Anything at all, made into a preset that is safe to keep. Never throws. */
export function cleanPreset(raw: unknown): PresetInput {
  const from = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    name: text(from.name, PRESET_LIMITS.name).trim(),
    about: text(from.about, PRESET_LIMITS.about).trim(),
    panel: pick(from.panel, ["standard", "direct"] as const, "standard"),
    pov: pick(from.pov, ["", "second", "third"] as const, ""),
    tense: pick(from.tense, ["", "present", "past"] as const, ""),
    speech: pick(from.speech, ["", "little", "much"] as const, ""),
    switches: cleanSwitches(from.switches),
    own: cleanOwn(from.own),
    patches: cleanPatches(from.patches),
    prose: text(from.prose, PRESET_LIMITS.prose).trim(),
    tone: text(from.tone, PRESET_LIMITS.tone).trim(),
    sampling: cleanSampling(from.sampling),
  };
}

/** True when any number is set. */
export function hasSampling(s: Sampling | null | undefined): boolean {
  return !!s && Object.values(s).some((v) => v !== null);
}

// ---- as a file ------------------------------------------------------------------

/** The first thing in a preset's file, so another kind of file is not taken for one. */
export const PRESET_FILE_KIND = "cerberus-preset";

export function presetToFile(p: PresetInput): string {
  const { name, about, panel, pov, tense, speech, switches, own, patches, prose, tone, sampling } = p;
  return JSON.stringify({ kind: PRESET_FILE_KIND, version: 1, preset: { name, about, panel, pov, tense, speech, switches, own, patches, prose, tone, sampling } }, null, 2);
}

/** A preset read from one of our own files, or null when the file is something else. */
export function presetFromFile(parsed: unknown): PresetInput | null {
  if (!parsed || typeof parsed !== "object") return null;
  const file = parsed as Record<string, unknown>;
  if (file.kind !== PRESET_FILE_KIND || !file.preset || typeof file.preset !== "object") return null;
  const preset = cleanPreset(file.preset);
  return preset.name ? preset : null;
}

/** A name for a file that every system will take. */
export function presetFileName(name: string): string {
  const base = name.trim().replace(/[^A-Za-z0-9 _-]+/g, "").replace(/\s+/g, "-").slice(0, 60) || "preset";
  return `${base}.cerberus-preset.json`;
}

// ---- as the narrator reads it -----------------------------------------------------

type Told = Pick<Preset, "panel" | "pov" | "tense" | "speech" | "switches" | "own" | "patches" | "prose" | "tone">;

function povLine(p: Pick<Preset, "pov" | "tense">): string {
  if (p.pov === "third" && p.tense === "past") return 'Write in the third person and the past tense. Call the player\'s character by name and by the pronouns their card gives, not "you".';
  if (p.pov === "third") return 'Write in the third person, in the present tense. Call the player\'s character by name and by the pronouns their card gives, not "you".';
  if (p.tense === "past") return 'Write in the past tense, and call the player\'s character "you".';
  if (p.pov === "second" || p.tense === "present") return 'Write in the present tense, and call the player\'s character "you".';
  return "";
}

function speechLine(p: Pick<Preset, "speech">): string {
  if (p.speech === "much") return "Let people talk. Where the moment allows it, between a third and a half of a reply is speech, in whole sentences.";
  if (p.speech === "little") return "Let narration carry most of a reply. People speak when they have something to say, and a line or two is usually enough.";
  return "";
}

const patchesAt = (p: Pick<Preset, "patches">, where: PatchWhere): string[] =>
  p.patches.filter((patch) => patch.on && patch.where === where && patch.text.trim()).map((patch) => patch.text.trim());

/** A switch's sentence, unless the person has put their own in its place. */
const switchLines = (p: Pick<Preset, "switches" | "own">, people: boolean): string[] =>
  SWITCHES.filter((s) => p.switches.includes(s.id) && (s.place === "people") === people).map((s) => p.own[s.id]?.trim() || s.tells);

/**
 * What a preset says about how people act and talk, a rule to a line, or
 * nothing. The narrator reads these in one place with the conditions of the
 * people in the scene (narrator/prompt.ts).
 */
export function presetPeople(p: Told): string[] {
  return [...(p.panel === "direct" ? [] : switchLines(p, true)), ...patchesAt(p, "people")];
}

/**
 * What a preset tells the narrator about how to write, or "" when it says
 * nothing. What it says of people is in presetPeople. Sentences, in
 * a fixed order: who is "you", how much people talk, each switch that is on
 * in the list's own order, the person's own patches, and then their notes.
 * With the panel taken out it is the patches alone, in their order.
 */
export function presetText(p: Told): string {
  const patches = patchesAt(p, "style");
  if (p.panel === "direct") return patches.join("\n");
  const lines: string[] = [];
  const pov = povLine(p);
  if (pov) lines.push(pov);
  const speech = speechLine(p);
  if (speech) lines.push(speech);
  lines.push(...switchLines(p, false), ...patches);
  if (p.prose.trim()) lines.push(p.prose.trim());
  if (p.tone.trim()) lines.push(`Sex and violence: ${p.tone.trim()}`);
  return lines.join("\n");
}

/**
 * What a preset has the narrator read last, in the line for this one reply:
 * the person's own patches that are set to go there. "" when there are none.
 */
export function presetReminder(p: Pick<Preset, "patches">): string {
  return patchesAt(p, "last").join("\n");
}

/**
 * The same preset with the panel taken out. Everything the panel was sending
 * becomes a patch that can be read and changed, in the order it was sent, so
 * the narrator is told exactly what it was told before.
 */
export function withoutPanel(p: PresetInput): PresetInput {
  if (p.panel === "direct") return p;
  const made: { name: string; text: string; where?: PatchWhere }[] = [];
  const pov = povLine(p);
  if (pov) made.push({ name: "Point of view and tense", text: pov });
  const speech = speechLine(p);
  if (speech) made.push({ name: "How much people talk", text: speech });
  const on = new Set(p.switches);
  for (const s of SWITCHES) if (on.has(s.id)) made.push({ name: s.label, text: p.own[s.id]?.trim() || s.tells, where: s.place ?? "style" });
  const before = made.map((m) => ({ ...m, on: true, where: m.where ?? ("style" as const) }));
  const after: { name: string; text: string; on: boolean; where: PatchWhere }[] = [];
  if (p.prose.trim()) after.push({ name: "My notes on the prose", text: p.prose.trim(), on: true, where: "style" });
  if (p.tone.trim()) after.push({ name: "Sex and violence", text: `Sex and violence: ${p.tone.trim()}`, on: true, where: "style" });
  // Ids are given afresh, so the ones made here can never meet one already in use.
  const all = [...before, ...p.patches.map(({ name, text, on, where }) => ({ name, text, on, where })), ...after];
  return { ...p, panel: "direct", pov: "", tense: "", speech: "", switches: [], own: {}, prose: "", tone: "", patches: cleanPatches(all) };
}
