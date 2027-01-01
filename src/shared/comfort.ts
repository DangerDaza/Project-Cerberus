// Comfort: what one person changes on one device so the page is easier to
// read and to use, whichever theme is on.
//
// A theme says how Cerberus looks. Comfort is laid over it: the theme's
// letters made larger, more room put between them, a face made to be read
// with ease, less movement, a line round what the keyboard is on that can't
// be missed, and help for someone who finds their way by keyboard or has the
// page read out. Everything starts switched off, and switched off it changes
// nothing at all: `comfortVars` then answers an empty list.
//
// It is kept on the device, never on the PC with the theme, because a phone
// and a PC want different sizes and two people may play from one PC.
//
// Where the numbers come from:
//   - Letters up to twice their size: WCAG 2.2, 1.4.4 Resize Text.
//   - "Most" room is the set a page must bear under WCAG 2.2, 1.4.12 Text
//     Spacing: lines at least 1.5 times the letters, 0.12 between letters,
//     0.16 between words, twice the letters after a paragraph. "More" is
//     half of it.
//   - No typeface "for dyslexia" is offered. The studies that compared them
//     with plain faces found no gain in speed or in mistakes; room between
//     letters and lines is what helped. The face offered is Atkinson
//     Hyperlegible, drawn so that letters are hard to take for each other.
//   - The focus line: WCAG 2.2, 2.4.13 Focus Appearance asks for a line at
//     least 2 pixels thick; this one is 3.

import { parseBlocks } from "./blocks.ts";
import { FACES } from "./themes.ts";
import { saidOf } from "./voice.ts";

export const TEXT_SIZES = [100, 115, 130, 150, 175, 200] as const;

export const ROOMS = ["theme", "more", "most"] as const;
export type Room = (typeof ROOMS)[number];

export const MOTIONS = ["device", "less", "full"] as const;
export type Motion = (typeof MOTIONS)[number];

/** A screen reader is always told when a reply starts and ends. A device that kept "nothing" from before reads as "status". */
export const SAYS = ["status", "reply"] as const;
export type Say = (typeof SAYS)[number];

export interface Comfort {
  /** The size of every letter, as a percentage of what the theme gives it. */
  text: number;
  /** Room between lines, letters, words and paragraphs. */
  room: Room;
  /** Atkinson Hyperlegible for every word, in place of the theme's faces. */
  easyFace: boolean;
  /** Movement: as the device asks, less whatever it asks, or all of it whatever it asks. */
  motion: Motion;
  /** A thick line round whatever the keyboard is on. */
  focus: boolean;
  /** Finding your way by keyboard or screen reader: the new page's heading taken to, the page named in the window's title, Tab left alone in a story. */
  way: boolean;
  /** What is said aloud to a screen reader as a reply is written: that it starts and ends, or the finished reply too. */
  say: Say;
}

/** Everything as it starts: nothing on any screen looks different. */
export const COMFORT_OFF: Comfort = { text: 100, room: "theme", easyFace: false, motion: "device", focus: false, way: false, say: "status" };

function oneOf<T extends string>(list: readonly T[], value: unknown, otherwise: T): T {
  return typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : otherwise;
}

/** Whatever was kept, read as comfort. Anything it can't make sense of is read as switched off. */
export function readComfort(raw: unknown): Comfort {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...COMFORT_OFF };
  const kept = raw as Record<string, unknown>;
  const text = typeof kept["text"] === "number" && (TEXT_SIZES as readonly number[]).includes(kept["text"]) ? kept["text"] : COMFORT_OFF.text;
  return {
    text,
    room: oneOf(ROOMS, kept["room"], COMFORT_OFF.room),
    easyFace: kept["easyFace"] === true,
    motion: oneOf(MOTIONS, kept["motion"], COMFORT_OFF.motion),
    focus: kept["focus"] === true,
    way: kept["way"] === true,
    say: oneOf(SAYS, kept["say"], COMFORT_OFF.say),
  };
}

export function comfortIsOff(comfort: Comfort): boolean {
  return (Object.keys(COMFORT_OFF) as (keyof Comfort)[]).every((key) => comfort[key] === COMFORT_OFF[key]);
}

/** Whether what moves should stay still: the wipe between pages, the blinking block, words fading in, the page gliding as it scrolls. */
export function lessMotion(comfort: Comfort, deviceAsks: boolean): boolean {
  return comfort.motion === "less" || (comfort.motion === "device" && deviceAsks);
}

// ---- what it does to the theme's names ----------------------------------------------

/** The theme's names that hold a size of letters, or of something drawn to the size of letters. */
export const SIZED = ["--size", "--size-story", "--small", "--size-head", "--size-index", "--size-name", "--size-code", "--caret-w", "--caret-h"] as const;

/** Every name comfort reads from the theme to work out its own. */
export const READ_FROM_THEME = [...SIZED, "--column", "--lead", "--lead-story", "--track", "--track-head", "--para"] as const;

/** Every name comfort may set. They are cleared before the theme is read, so the theme's own values are what is read. */
export const COMFORT_NAMES = [...READ_FROM_THEME, "--text-scale", "--word-gap", "--type", "--type-head", "--type-block", "--type-label", "--focus-line", "--focus-field"] as const;

const EASY = FACES.find((face) => face.id === "atkinson")!.stack;

/** The number at the front of "17px", "0.02em", "1.55" or "0". Null when there is none. */
function numberIn(value: string | undefined): number | null {
  const found = /^\s*(-?\d+(?:\.\d+)?)/.exec(value ?? "");
  return found ? Number(found[1]) : null;
}

const round = (n: number, places: number): number => Number(n.toFixed(places));

/**
 * The names to lay over the theme's, given the theme's own values for them.
 * Nothing switched on, nothing answered. A name the theme gives no value
 * that can be read for is left as the theme has it.
 */
export function comfortVars(comfort: Comfort, theme: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  const scale = comfort.text / 100;

  if (scale !== 1) {
    for (const name of SIZED) {
      const size = numberIn(theme[name]);
      if (size !== null) out[name] = `${round(size * scale, 2)}px`;
    }
    // The few sizes the stylesheet writes for itself are multiplied by this.
    out["--text-scale"] = String(scale);
    // The column grows half as fast as the letters, so a line neither runs to a hundred letters nor shrinks to thirty.
    const column = numberIn(theme["--column"]);
    if (column !== null) out["--column"] = `${Math.round(column * (1 + (scale - 1) / 2))}px`;
  }

  if (comfort.room !== "theme") {
    const most = comfort.room === "most";
    for (const name of ["--lead", "--lead-story"] as const) {
      const lead = numberIn(theme[name]);
      if (lead !== null) out[name] = String(round(Math.min(2, Math.max(1.5, lead) + (most ? 0.3 : 0.15)), 2));
    }
    const between = most ? 0.12 : 0.06;
    for (const name of ["--track", "--track-head"] as const) {
      out[name] = `${round(Math.max(numberIn(theme[name]) ?? 0, between), 3)}em`;
    }
    out["--word-gap"] = `${most ? 0.16 : 0.08}em`;
    const story = numberIn(theme["--size-story"]);
    if (story !== null) {
      const after = Math.round(story * scale * (most ? 2 : 1));
      out["--para"] = `${Math.max(numberIn(theme["--para"]) ?? 0, after)}px`;
    }
  }

  if (comfort.easyFace) {
    out["--type"] = EASY;
    out["--type-head"] = EASY;
    // The two faces of a theme dressed in blocks: a page's name, and its buttons.
    out["--type-block"] = EASY;
    out["--type-label"] = EASY;
  }

  if (comfort.focus) {
    out["--focus-line"] = "max(var(--rule), 3px)";
    out["--focus-field"] = "3px";
  }

  return out;
}

// ---- what is said as a reply is written ----------------------------------------------

/** What became of the reply that was being written. */
export type ReplyEnd = "done" | "stopped" | "failed";

/** The words for a screen reader when a reply starts. */
export const SAID_WRITING = "The narrator is writing.";

/**
 * The words for a screen reader when a reply ends. With "reply" chosen the
 * finished reply follows, so it is read out without the reader having to go
 * and find it.
 */
export function saidAtEnd(say: Say, end: ReplyEnd, text: string, knownNames: readonly string[] = []): string {
  if (end === "stopped") return "The reply was stopped.";
  if (end === "failed") return "The reply could not be written.";
  const plain = say === "reply" ? spoken(text, knownNames) : "";
  return plain ? `The reply is finished. ${plain}` : "The reply is finished.";
}

/**
 * A reply as it is read out: paragraph by paragraph the way the voices say
 * it, with "Name says:" where the page shows a name over the words.
 */
export function spoken(text: string, knownNames: readonly string[] = []): string {
  const parts: string[] = [];
  let last: string | null = null;
  for (const block of parseBlocks(text, { knownNames })) {
    const said = saidOf(block);
    if (!said) continue;
    const speaker = block.type === "speech" ? block.speaker : null;
    parts.push(speaker && speaker !== last ? `${speaker} says: ${said}` : said);
    last = speaker;
  }
  return parts.join(" ");
}
