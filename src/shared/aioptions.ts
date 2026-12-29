// The switches of the AI services themselves, for each job the app gives an AI.
//
// A job already picks its connection, model and effort. This is everything
// else a service lets a request set: how long an answer may be, the sampling
// numbers, whether the model thinks, and so on. Nothing here is set until the
// person sets it, and a setting that is not set is not sent, so the service's
// own default stands.
//
// What a Claude model takes differs from model to model, and a request that
// carries something a model has dropped is refused. `claudeTakes` says, for a
// model, which switches are offered and why one is not. It follows Anthropic's
// own tables (see docs/decisions.md, "The AI's own switches"). Pure, so the
// screen and the connector go by the same answer.

import type { Effort } from "./types.ts";

export const AI_JOBS = [
  {
    id: "narrator",
    name: "The narrator",
    about: "Writes the story, and a slow secret's next step.",
  },
  {
    id: "noteTaker",
    name: "The note-taker",
    about:
      "Takes the notes, keeps the scene's account, and watches people's rules.",
  },
  {
    id: "tracker",
    name: "The tracker",
    about: "Keeps the scene up to date: the time, the place, the weather, who is here.",
  },
  {
    id: "evil",
    name: "Evil",
    about: "The head that looks for what could go wrong.",
  },
  {
    id: "chaos",
    name: "Chaos",
    about: "The head that looks for the unexpected.",
  },
  {
    id: "headsChat",
    name: "Evil and Chaos talking",
    about: "What the two heads say to each other beside the story.",
  },
  {
    id: "pretend",
    name: "The pretend player",
    about: "Plays a second story nobody is playing.",
  },
] as const;

export type AiJobId = (typeof AI_JOBS)[number]["id"];

export function isAiJob(id: string): id is AiJobId {
  return AI_JOBS.some((j) => j.id === id);
}

export interface AiOptions {
  /** The most an answer may run to, thinking included where the model thinks. */
  maxTokens: number | null;
  temperature: number | null;
  topP: number | null;
  topK: number | null;
  minP: number | null;
  repeatPenalty: number | null;
  frequencyPenalty: number | null;
  presencePenalty: number | null;
  seed: number | null;
  /** Writing stops when one of these turns up. */
  stop: string[];
  /** Claude: "" leaves thinking to the model, "adaptive" asks for it, "off" asks for none. */
  thinking: "" | "adaptive" | "off";
  /** Claude: "fast" asks for the faster, dearer way of running the same model. */
  speed: "" | "fast";
  /** Claude: how long the parts of a prompt that rarely change are kept ready. "" is five minutes. */
  cacheTtl: "" | "1h";
  /** Other AIs: send the job's effort along as `reasoning_effort`. */
  sendEffort: boolean;
  /** A JSON object of further fields, put into the request as they are. */
  extra: string;
}

export const NO_AI_OPTIONS: AiOptions = {
  maxTokens: null,
  temperature: null,
  topP: null,
  topK: null,
  minP: null,
  repeatPenalty: null,
  frequencyPenalty: null,
  presencePenalty: null,
  seed: null,
  stop: [],
  thinking: "",
  speed: "",
  cacheTtl: "",
  sendEffort: false,
  extra: "",
};

export const AI_OPTION_LIMITS = {
  maxTokens: { min: 16, max: 128_000 },
  temperature: { min: 0, max: 2 },
  topP: { min: 0, max: 1 },
  topK: { min: 0, max: 500 },
  minP: { min: 0, max: 1 },
  repeatPenalty: { min: 0, max: 3 },
  frequencyPenalty: { min: -2, max: 2 },
  presencePenalty: { min: -2, max: 2 },
  seed: { min: 0, max: 2_147_483_647 },
  stopCount: 4,
  stopLength: 100,
  extra: 4000,
} as const;

/** The fields of a request that are the app's own. The box for further fields can't set them. */
export const KEPT_FIELDS = [
  "model",
  "messages",
  "system",
  "stream",
  "tools",
  "tool_choice",
] as const;

type NumberField =
  | "maxTokens"
  | "temperature"
  | "topP"
  | "topK"
  | "minP"
  | "repeatPenalty"
  | "frequencyPenalty"
  | "presencePenalty"
  | "seed";
const NUMBERS: NumberField[] = [
  "maxTokens",
  "temperature",
  "topP",
  "topK",
  "minP",
  "repeatPenalty",
  "frequencyPenalty",
  "presencePenalty",
  "seed",
];
const WHOLE: NumberField[] = ["maxTokens", "topK", "seed"];

/** What the box for further fields holds, as an object, or why it can't be used. */
export function readExtra(text: string): {
  fields: Record<string, unknown>;
  problem: string;
} {
  const raw = text.trim();
  if (!raw) return { fields: {}, problem: "" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      fields: {},
      problem: 'That is not JSON. It should look like {"name": value}.',
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      fields: {},
      problem: 'It has to be one JSON object, like {"name": value}.',
    };
  }
  const kept = Object.keys(parsed).filter((k) =>
    (KEPT_FIELDS as readonly string[]).includes(k),
  );
  if (kept.length > 0)
    return {
      fields: {},
      problem: `Cerberus sets ${kept.map((k) => `"${k}"`).join(", ")} itself, so it can't be set here.`,
    };
  return { fields: parsed as Record<string, unknown>, problem: "" };
}

/** Whatever was sent, as settings that are safe to keep. Anything out of range or malformed is left unset. */
export function cleanAiOptions(raw: unknown): AiOptions {
  const r =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: AiOptions = { ...NO_AI_OPTIONS, stop: [] };
  for (const field of NUMBERS) {
    const v = r[field];
    const lim = AI_OPTION_LIMITS[field];
    if (
      typeof v !== "number" ||
      !Number.isFinite(v) ||
      v < lim.min ||
      v > lim.max
    )
      continue;
    out[field] = WHOLE.includes(field) ? Math.round(v) : v;
  }
  if (Array.isArray(r.stop)) {
    out.stop = r.stop
      .filter(
        (s): s is string =>
          typeof s === "string" &&
          s.length > 0 &&
          s.length <= AI_OPTION_LIMITS.stopLength,
      )
      .slice(0, AI_OPTION_LIMITS.stopCount);
  }
  if (r.thinking === "adaptive" || r.thinking === "off")
    out.thinking = r.thinking;
  if (r.speed === "fast") out.speed = "fast";
  if (r.cacheTtl === "1h") out.cacheTtl = "1h";
  out.sendEffort = r.sendEffort === true;
  if (
    typeof r.extra === "string" &&
    r.extra.length <= AI_OPTION_LIMITS.extra &&
    !readExtra(r.extra).problem
  )
    out.extra = r.extra.trim();
  return out;
}

export function hasAiOptions(o: AiOptions): boolean {
  return JSON.stringify(cleanAiOptions(o)) !== JSON.stringify(NO_AI_OPTIONS);
}

// ---- what each kind of service takes -------------------------------------------------

export type AiOptionField = keyof AiOptions;

export interface Offered {
  /** Whether the switch is offered for this service and model. */
  ok: boolean;
  /** When it is not: why. When it is: a caution worth reading first, or nothing. */
  note: string;
  /** Set when switching it on costs more. */
  dearer?: boolean;
}

export type Takes = Record<AiOptionField, Offered>;

const yes = (note = "", dearer = false): Offered =>
  dearer ? { ok: true, note, dearer } : { ok: true, note };
const no = (note: string): Offered => ({ ok: false, note });

const NOT_CLAUDE = "Claude has no such setting.";
const NOT_OTHER = "This is a setting of Claude's own.";

/** The model's family, read from its id. Null for an id that is not one of Anthropic's own. */
function claudeFamily(
  model: string,
): { line: "fable" | "opus" | "sonnet" | "haiku"; version: number } | null {
  const m =
    /^(?:[a-z.]+\.)?claude-(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d))?(?![\d])/.exec(
      model.trim().toLowerCase(),
    );
  if (!m) return null;
  const line =
    m[1] === "mythos"
      ? "fable"
      : (m[1] as "fable" | "opus" | "sonnet" | "haiku");
  return { line, version: Number(m[2]) + (m[3] ? Number(m[3]) / 10 : 0) };
}

/**
 * What a Claude model does about thinking, from Anthropic's own table (docs,
 * "Thinking configuration"): whether it thinks when nothing is asked, and
 * whether it is asked the older way, with a number of tokens. Null for a model
 * this app does not know.
 */
export function claudeThinks(model: string): { unasked: boolean; byBudget: boolean } | null {
  const f = claudeFamily(model);
  if (!f) return null;
  return { unasked: f.line === "fable" || f.version >= 5, byBudget: f.line !== "fable" && f.version < 4.6 };
}

/** The effort as this model takes it, or nothing when it takes none. A level it doesn't know would get the request refused. */
export function claudeEffort(model: string, effort: Effort): Exclude<Effort, "default"> | null {
  if (effort === "default") return null;
  const f = claudeFamily(model);
  if (!f || f.line === "fable" || f.version >= 4.7) return effort;
  if (f.version >= 4.6) return effort === "xhigh" ? "high" : effort;
  if (f.line === "opus" && f.version === 4.5) return effort === "xhigh" || effort === "max" ? "high" : effort;
  return null;
}

/** Which switches a Claude model is offered, and why one is not. */
export function claudeTakes(model: string, effort: Effort): Takes {
  const f = claudeFamily(model);
  const known = f !== null;
  const unknownNote = known
    ? ""
    : "Cerberus doesn't know this model, so it is sent as you set it. A model that has dropped it will refuse the request.";

  // The sampling numbers: gone from Opus 4.7 on, Sonnet 5 on, Haiku 5.5 and every Fable.
  const samplingGone =
    known &&
    (f.line === "fable" ||
      (f.line === "opus" && f.version >= 4.7) ||
      (f.line === "sonnet" && f.version >= 5) ||
      (f.line === "haiku" && f.version >= 5));
  const sampling = samplingGone
    ? no(
        "This model no longer takes it: Anthropic removed the sampling numbers from its newer models, and a request that carries one is refused.",
      )
    : yes(unknownNote);

  // Asking for no thinking.
  let off: Offered = yes(unknownNote);
  const high = effort === "xhigh" || effort === "max";
  if (known) {
    const always =
      f.line === "fable" ||
      (f.line === "opus" && f.version >= 5.5) ||
      (f.line === "sonnet" && f.version >= 5.5);
    const upToHigh =
      (f.line === "opus" && f.version === 5) ||
      (f.line === "haiku" && f.version >= 5);
    if (always)
      off = no(
        "This model always thinks, and refuses a request that asks it not to. Lower the effort instead.",
      );
    else if (upToHigh && high)
      off = no("This model takes thinking off only at effort high or lower.");
  }
  const thinking: Offered = off.ok
    ? yes(
        known
          ? claudeThinks(model)?.unasked
            ? "Left alone, the model decides for itself. Asking for none can make it reason in the reply instead."
            : "Left alone, this model does not think. While it thinks, it takes no sampling numbers, so none are sent."
          : unknownNote,
      )
    : { ok: true, note: `Asking for none is not offered: ${off.note}` };

  const fast =
    known &&
    ((f.line === "opus" && f.version === 5.5) ||
      (f.line === "fable" && f.version === 5.2));
  const speed = !known
    ? yes(unknownNote, true)
    : fast
      ? yes(
          "Costs about twice as much for the same words. A proxy may not pass it on.",
          true,
        )
      : no(
          "Fast mode is offered on Claude Opus 5.5 and Claude Fable 5.2 only.",
        );

  return {
    maxTokens: yes(
      "Thinking counts towards it. Too low and replies are cut off; a job that asks for a short answer is given this instead.",
    ),
    temperature: sampling,
    topP: sampling,
    topK: sampling,
    minP: no(NOT_CLAUDE),
    repeatPenalty: no(NOT_CLAUDE),
    frequencyPenalty: no(NOT_CLAUDE),
    presencePenalty: no(NOT_CLAUDE),
    seed: no(NOT_CLAUDE),
    stop: yes(
      "A reply that stops this way stops mid-thought, and reads as finished.",
    ),
    thinking,
    speed,
    cacheTtl: yes(
      "An hour instead of five minutes. Writing to it costs more, reading from it the same. Some proxies refuse the field.",
      true,
    ),
    sendEffort: no("Claude is always sent the job's effort."),
    extra: yes(
      "Sent as written, after everything else. A field the service doesn't know can get the whole request refused.",
    ),
  };
}

/** Which switches the other AIs are offered. One connector serves many services, so all are offered and the service decides. */
export function openAiTakes(): Takes {
  const ignored =
    "A service that doesn't know it ignores it or refuses the request, depending on the service.";
  return {
    maxTokens: yes(
      "Too low and replies are cut off; a job that asks for a short answer is given this instead.",
    ),
    temperature: yes("OpenAI's reasoning models refuse it."),
    topP: yes("OpenAI's reasoning models refuse it."),
    topK: yes(`llama.cpp, LM Studio, KoboldCpp and the like. ${ignored}`),
    minP: yes(`llama.cpp, LM Studio, KoboldCpp and the like. ${ignored}`),
    repeatPenalty: yes(
      `llama.cpp, LM Studio, KoboldCpp and the like. ${ignored}`,
    ),
    frequencyPenalty: yes(),
    presencePenalty: yes(),
    seed: yes(
      "The same seed and the same prompt give the same reply, on services that honour it.",
    ),
    stop: yes(
      "A reply that stops this way stops mid-thought, and reads as finished.",
    ),
    thinking: no(NOT_OTHER),
    speed: no(NOT_OTHER),
    cacheTtl: no(NOT_OTHER),
    sendEffort: yes(
      "Sends the job's effort as reasoning_effort. Only reasoning models take it, and not every one takes every level.",
      true,
    ),
    extra: yes(
      "Sent as written, after everything else. A field the service doesn't know can get the whole request refused.",
    ),
  };
}

/** The stand-in used by tests answers from a script, so nothing applies. */
export function standInTakes(): Takes {
  const none = no("The stand-in answers from a script and takes no settings.");
  return Object.fromEntries(
    (Object.keys(NO_AI_OPTIONS) as AiOptionField[]).map((k) => [k, none]),
  ) as Takes;
}

/** The settings with everything this service and model doesn't take left out. */
export function offeredOnly(o: AiOptions, takes: Takes): AiOptions {
  const out: AiOptions = { ...NO_AI_OPTIONS, stop: [] };
  for (const key of Object.keys(NO_AI_OPTIONS) as AiOptionField[]) {
    if (takes[key].ok)
      (out as unknown as Record<string, unknown>)[key] = o[key];
  }
  // "Asking for none" can be refused though the switch itself is offered.
  if (
    out.thinking === "off" &&
    takes.thinking.note.startsWith("Asking for none is not offered")
  )
    out.thinking = "";
  return out;
}
