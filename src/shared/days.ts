// A day of their own: where each person of a world usually is, and what they
// are at, by the day of the week and the hour.
//
// A person's day is a handful of lines: "Monday to Friday, 8:00 am to 6:00 pm,
// the forge, shoeing and mending". Everything the app says about an hour is
// worked out from those lines and the story's own clock, by the sums in this
// file, which the server and the screen share. Nothing here asks an AI
// anything, and nothing here is a fact about the story: it is where someone
// would be if nothing had happened.

import { flatten } from "./quote.ts";
import { addHours, clock, DAYS, formatStoryTime, minuteOfDay, sameStoryDay, weekdayOf } from "./time.ts";

/** One line of someone's day. */
export interface DayLine {
  id: number;
  /** The days it begins on, 0 for Sunday, in order. Never empty. */
  days: number[];
  /** "HH:MM". */
  from: string;
  /** "HH:MM". At or before `from`, it runs past midnight into the next day. */
  to: string;
  place: string;
  /** What they are at there. May be empty. */
  doing: string;
}

/** A line as it is typed, or as an AI wrote it: no number yet for one that is new. */
export type DayLineInput = Omit<DayLine, "id"> & { id?: number };

export const DAY_LIMITS = { lines: 12, place: 200, doing: 160, people: 12 };

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const WEEKEND = [0, 6];

const DAY = 1440;
/** A week and a day, so that a line kept to one day of the week is always found again. */
const AHEAD = 8 * DAY;

/** "HH:MM" as minutes into the day. Null when it is not a time. */
export function minutesOf(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** How long a line runs, in minutes. The same time twice is the whole day round. */
function lasts(line: DayLineInput): number {
  return ((minutesOf(line.to) ?? 0) - (minutesOf(line.from) ?? 0) + DAY) % DAY || DAY;
}

function covers(line: DayLineInput, weekday: number, minute: number): boolean {
  const from = minutesOf(line.from) ?? 0;
  const long = lasts(line);
  if (line.days.includes(weekday) && minute >= from && minute < from + long) return true;
  // Begun the day before and still running.
  return line.days.includes((weekday + 6) % 7) && minute + DAY < from + long;
}

/** Which of two lines counts where both cover the same hour: the one for fewer days, then the shorter, then the later written. */
function closer<T extends DayLineInput>(a: T, b: T): T {
  if (a.days.length !== b.days.length) return a.days.length < b.days.length ? a : b;
  if (lasts(a) !== lasts(b)) return lasts(a) < lasts(b) ? a : b;
  return b;
}

function at<T extends DayLineInput>(lines: readonly T[], weekday: number, minute: number): T | null {
  let best: T | null = null;
  for (const line of lines) if (covers(line, weekday, minute)) best = best ? closer(best, line) : line;
  return best;
}

/** Whether a story's clock can be read by the hour. It cannot when its time is words, or a date with no time of day. */
export function tellsTheHour(storyTime: string): boolean {
  return weekdayOf(storyTime) !== null && minuteOfDay(storyTime) !== null;
}

/** The line someone's day is on at a story time. Null when nothing is written for that hour, or the clock cannot be read. */
export function lineAt<T extends DayLineInput>(lines: readonly T[], storyTime: string): T | null {
  const [weekday, minute] = [weekdayOf(storyTime), minuteOfDay(storyTime)];
  return weekday === null || minute === null ? null : at(lines, weekday, minute);
}

/** One moment at which someone's day changes: what it changes to, and when. */
export interface DayTurn<T extends DayLineInput = DayLine> {
  /** Story time. */
  at: string;
  /** Minutes from now. */
  in: number;
  /** Null when nothing is written for the hours that follow. */
  line: T | null;
}

/** The next moments at which someone's day changes, soonest first, for a little over a week. */
export function turnsAfter<T extends DayLineInput>(lines: readonly T[], storyTime: string): DayTurn<T>[] {
  const [weekday, minute] = [weekdayOf(storyTime), minuteOfDay(storyTime)];
  if (weekday === null || minute === null) return [];
  const edges = new Set<number>();
  for (const line of lines) {
    const from = minutesOf(line.from) ?? 0;
    // From the day before, whose line may still be running.
    for (let d = -1; d * DAY <= AHEAD; d++) {
      if (!line.days.includes((((weekday + d) % 7) + 7) % 7)) continue;
      const start = d * DAY + from - minute;
      for (const edge of [start, start + lasts(line)]) if (edge > 0 && edge <= AHEAD) edges.add(edge);
    }
  }
  const out: DayTurn<T>[] = [];
  let was = at(lines, weekday, minute);
  for (const edge of [...edges].sort((a, b) => a - b)) {
    const total = minute + edge;
    const now = at(lines, (weekday + Math.floor(total / DAY)) % 7, total % DAY);
    if (now !== was) out.push({ at: addHours(storyTime, edge / 60), in: edge, line: now });
    was = now;
  }
  return out;
}

/**
 * Whether where a line has someone is where a scene is: the same listed place,
 * however the scene words it ("The forge, back room"), or the same words when
 * the scene is on no list. A line that only says "home" is nobody's kitchen.
 */
export function isAt(places: readonly { name: string }[], scene: string, line: string): boolean {
  const [s, l] = [flatten(scene), flatten(line)];
  if (!s || !l) return false;
  if (s === l) return true;
  if (places.some((p) => flatten(p.name) === s)) return false;
  const listed = places.map((p) => flatten(p.name)).filter((n) => n && (s.includes(n) || n.includes(s)));
  return listed.sort((a, b) => b.length - a.length)[0] === l;
}

// ---- in words ---------------------------------------------------------------------------

function listed(words: readonly string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && b.every((d) => a.includes(d));

/** "Every day", "Monday to Friday", "Tuesday and Thursday". Read from Monday, as a week is. */
export function daysWords(days: readonly number[]): string {
  if (same(days, EVERY_DAY)) return "Every day";
  if (same(days, WEEKDAYS)) return "Monday to Friday";
  if (same(days, WEEKEND)) return "Saturday and Sunday";
  return listed([1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => DAYS[d]!));
}

/** "8:00 am". */
export function timeWords(time: string): string {
  const m = minutesOf(time);
  return m === null ? time : clock(Math.floor(m / 60), m % 60);
}

/** "8:00 am to 6:00 pm", "10:00 pm to 6:00 am, into the next day", "all day". */
export function hoursWords(line: Pick<DayLineInput, "from" | "to">): string {
  const [from, to] = [minutesOf(line.from) ?? 0, minutesOf(line.to) ?? 0];
  if (from === to) return from === 0 ? "all day" : `${timeWords(line.from)}, all day round`;
  return `${timeWords(line.from)} to ${to === 0 ? "midnight" : timeWords(line.to)}${to < from && to !== 0 ? " the next day" : ""}`;
}

/** "The forge, shoeing and mending". */
export function whereWords(line: Pick<DayLineInput, "place" | "doing">): string {
  return [line.place.trim(), line.doing.trim()].filter(Boolean).join(", ");
}

/** A time as it is said from another: "6:00 pm" on the same day, "8:00 am on Wednesday" on another. */
export function momentWords(storyTime: string, from: string): string {
  const minute = minuteOfDay(storyTime) ?? 0;
  const time = clock(Math.floor(minute / 60), minute % 60);
  const weekday = weekdayOf(storyTime);
  return weekday === null ? formatStoryTime(storyTime) : sameStoryDay(storyTime, from) ? time : `${time} on ${DAYS[weekday]!}`;
}

// ---- what the screens are given ------------------------------------------------------------

/** One person on a world's page "Their days". */
export interface PersonDay {
  id: number;
  name: string;
  summary: string;
  /** They are not keeping to it for now: nothing is said about their day until that is taken off. */
  paused: boolean;
  /** What a note or the world's record says that means they are dead. Empty otherwise. Their day is left alone then. */
  gone: string;
  lines: DayLine[];
}

export interface DaysView {
  on: boolean;
  people: PersonDay[];
}

/** Lines an AI wrote for one person, to be looked over. Nothing is saved until they are kept. */
export interface DayDraft {
  personId: number;
  name: string;
  lines: DayLineInput[];
}

export interface DaysIdeas {
  drafts: DayDraft[];
  /** Whoever nothing usable came back for. */
  without: string[];
}

/** One person on a story's page "At this hour". */
export interface HourPerson {
  id: number;
  name: string;
  present: boolean;
  /** They were in this scene and have left it. */
  left: boolean;
  /** Whether where their day has them is where the scene is. */
  here: boolean;
  /** Where their day has them now. Null when nothing is written for this hour. */
  line: DayLine | null;
  /** The next change to it. */
  next: { at: string; line: DayLine | null } | null;
  /** The title of another story they are in the middle of at about this hour, so their day is not counted on. */
  busyIn: string;
}

export interface HourView {
  on: boolean;
  /** The scene's story time. */
  clock: string;
  /** False when that time is words, or has no hour: then nothing can be worked out. */
  tells: boolean;
  place: string;
  people: HourPerson[];
  /** When the scene is somewhere people are by day and nobody is now: who is next, and when. */
  empty: { name: string; at: string; line: DayLine } | null;
  /** Whoever has no day written. */
  without: string[];
  paused: string[];
  gone: { name: string; note: string }[];
}
