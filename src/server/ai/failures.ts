// Every way a reply can fail, in plain words, with what to try next.
// The screen shows `title` and `detail`, lists `tryThis`, and keeps `raw`
// behind a "details" fold for anyone who wants the technical message.

import type { Failure, FailureKind } from "../../shared/types.ts";

interface Where {
  /** The connection's name, such as "My proxy". */
  name: string;
  /** Where it points, such as "http://localhost:42068". Empty for the official service. */
  address: string;
  model: string;
}

function f(kind: FailureKind, title: string, detail: string, tryThis: string[], raw = ""): Failure {
  return { kind, title, detail, tryThis, raw };
}

const NOTHING_AT = "Nothing answered at ";

/**
 * A failure as a device other than the PC is told it. Where a connection
 * points stays with the PC, like its key: the device hears what went wrong
 * and what to try, without the address, and without the technical words,
 * which can repeat it (the name and port a refused call was made to).
 */
export function forOtherDevice(failure: Failure): Failure {
  return {
    ...failure,
    detail: failure.detail.startsWith(NOTHING_AT) ? `${NOTHING_AT}the address saved for it on the PC.` : failure.detail,
    raw: "",
  };
}

/** Whether a value sent to a screen is a failure, by its shape. */
export function isFailure(value: unknown): value is Failure {
  if (typeof value !== "object" || value === null) return false;
  const f = value as Partial<Record<keyof Failure, unknown>>;
  return typeof f.kind === "string" && typeof f.title === "string" && typeof f.detail === "string" && typeof f.raw === "string" && Array.isArray(f.tryThis);
}

/** Anything about to be sent to another device, with every failure in it told as `forOtherDevice` tells it. */
export function failuresForOtherDevice<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => failuresForOtherDevice(item as unknown)) as T;
  if (typeof value !== "object" || value === null) return value;
  if (isFailure(value)) return forOtherDevice(value) as T;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = failuresForOtherDevice(item as unknown);
  return out as T;
}

export const failures = {
  noConnection: (): Failure =>
    f(
      "no_connection",
      "No AI is connected for the narrator",
      "Cerberus needs an AI to write the story, and none has been chosen yet.",
      ["Open Settings and add a connection.", "Then choose it for the narrator."],
    ),

  unreachable: (w: Where, raw: string): Failure =>
    f(
      "unreachable",
      `Couldn't reach ${w.name}`,
      w.address
        ? `${NOTHING_AT}${w.address}.`
        : "The AI service didn't answer. This PC may be offline, or the service may be down.",
      w.address
        ? [
            "If this is a proxy or a local model, check that it is running.",
            "Check the address and port in Settings.",
            "Then press Try again.",
          ]
        : ["Check the internet connection.", "Then press Try again."],
      raw,
    ),

  timeout: (w: Where, raw: string): Failure =>
    f(
      "timeout",
      `${w.name} took too long to answer`,
      "The request was sent, but no reply came back in time.",
      ["Press Try again.", "If it keeps happening, try a lower effort or a faster model in Settings."],
      raw,
    ),

  auth: (w: Where, raw: string): Failure =>
    f(
      "auth",
      `${w.name} refused the key`,
      "The AI service answered, but it didn't accept the key or sign-in that was sent.",
      [
        "Open Settings and check the key for this connection.",
        "If this is a proxy, check that it is still signed in.",
      ],
      raw,
    ),

  notFound: (w: Where, raw: string): Failure =>
    f(
      "not_found",
      `${w.name} doesn't know "${w.model}"`,
      "The address answered, but it has no model by that name, or it doesn't speak this kind of connection.",
      [
        "Check the model name in Settings.",
        "Check that the connection type matches the service: Claude format or OpenAI format.",
      ],
      raw,
    ),

  rateLimit: (w: Where, raw: string): Failure =>
    f(
      "rate_limit",
      `${w.name} is asking you to slow down`,
      "The limit for this key or plan has been reached for now.",
      ["Wait a minute, then press Try again.", "A plan's usage limit can take longer to reset."],
      raw,
    ),

  overloaded: (w: Where, raw: string): Failure =>
    f(
      "overloaded",
      `${w.name} is having trouble right now`,
      "The AI service reported a problem on its side. Nothing is wrong with your story.",
      ["Wait a moment, then press Try again."],
      raw,
    ),

  badRequest: (w: Where, raw: string): Failure =>
    f(
      "bad_request",
      `${w.name} rejected the request`,
      "The AI service said something in the request was not acceptable. The details below say what.",
      [
        "If the details mention the model or a setting, change it in Settings.",
        "If the details mention effort, set effort to Default for this model.",
      ],
      raw,
    ),

  refusal: (w: Where, raw: string): Failure =>
    f(
      "refusal",
      "The AI declined to write this reply",
      `${w.model} stopped before writing, or part-way through, for its own safety reasons.`,
      [
        "Press Try again to ask once more.",
        "Or undo, reword your last message, and send it again.",
        "A different model can be chosen in Settings.",
      ],
      raw,
    ),

  cutOff: (raw: string): Failure =>
    f(
      "cut_off",
      "The reply hit its length limit",
      "What was written so far is kept.",
      ["Press Continue to carry on from where it stopped."],
      raw,
    ),

  empty: (w: Where, raw: string): Failure =>
    f(
      "empty",
      "The AI answered with nothing",
      `${w.model} finished without writing any text.`,
      ["Press Try again."],
      raw,
    ),

  stopped: (): Failure =>
    f("stopped", "You stopped this reply", "What was written before you pressed Stop is kept.", [
      "Press Continue to carry on, or Another version to start it again.",
    ]),

  interrupted: (): Failure =>
    f(
      "interrupted",
      "Cerberus closed while this reply was being written",
      "The reply could not be finished.",
      ["Press Try again."],
    ),

  notesInterrupted: (): Failure =>
    f(
      "interrupted",
      "Cerberus closed while these notes were being written",
      "The notes were not finished. The story itself is not affected.",
      ["Press Try again next to the notes."],
    ),

  unreadable: (w: Where, raw: string): Failure =>
    f(
      "unreadable",
      "The note-taker's answer couldn't be read",
      `${w.name} answered, but not in the form the notes need, so nothing was written down from this reply. The story itself is not affected.`,
      [
        "Press Try again next to the notes.",
        "If it keeps happening, pick a more capable model for the note-taker in Settings.",
      ],
      raw,
    ),

  unknown: (w: Where, raw: string): Failure =>
    f(
      "unknown",
      `Something went wrong talking to ${w.name}`,
      "Cerberus didn't recognise the problem. The details below have the exact message.",
      ["Press Try again.", "If it keeps happening, the details will help track it down."],
      raw,
    ),
};

export type { Where };
