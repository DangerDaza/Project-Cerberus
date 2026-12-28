// Story time is kept as plain text, "YYYY-MM-DDTHH:MM", with no time zone:
// it is a date inside the story, not a moment in the real world.

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number | null;
  minute: number;
}

function parse(storyTime: string): Parts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(storyTime.trim());
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day, hour: m[4] === undefined ? null : Number(m[4]), minute: m[5] === undefined ? 0 : Number(m[5]) };
}

/** Milliseconds for a story time, counted in UTC. `Date.UTC` reads the years 0 to 99 as 1900 to 1999, so the year is set by itself. */
function utc(p: Parts): number {
  const at = new Date(Date.UTC(2000, 0, 1, p.hour ?? 0, p.minute));
  at.setUTCFullYear(p.year, p.month - 1, p.day);
  return at.getTime();
}

const DAY_MS = 86_400_000;

/**
 * Where the clock starts in a world that has given no date of its own. Nobody
 * is asked for one, and a date made up for them would tell the narrator a year
 * the world never had: so days are only counted from here, and shown as "Day 1".
 */
export const FIRST_DAY = "0001-01-01T09:00";

/** Which day of such a count it is, 1 for the first. Null for a date of a real calendar. */
function countedDay(p: Parts): number | null {
  return p.year < 10 ? Math.floor((utc(p) - utc(parse(FIRST_DAY)!)) / DAY_MS + 9 / 24) + 1 : null;
}

/** "7:40 pm". */
export function clock(hour: number, minute: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const mm = minute.toString().padStart(2, "0");
  return `${h}:${mm} ${hour < 12 ? "am" : "pm"}`;
}

/** "Tuesday 3 March 2026, 7:40 pm", or "Day 3, 7:40 pm" in a world with no dates of its own. Text that is not a date is returned as written. */
export function formatStoryTime(storyTime: string, opts: { short?: boolean } = {}): string {
  const p = parse(storyTime);
  if (!p) return storyTime.trim();
  const time = p.hour === null ? "" : `, ${clock(p.hour, p.minute)}`;
  const counted = countedDay(p);
  if (counted !== null) return `Day ${counted}${time}`;
  // Counted in UTC, so the local time zone never shifts the weekday.
  const weekday = DAYS[new Date(utc(p)).getUTCDay()]!;
  if (opts.short) return `${weekday}${time}`;
  return `${weekday} ${p.day} ${MONTHS[p.month - 1]} ${p.year}${time}`;
}

const NUMBER = String.raw`(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+|a few|a couple of|several)`;
const SPAN = String.raw`(?:minutes?|hours?|days?|nights?|weeks?|fortnights?|months?|years?)`;
const WEEKDAY = String.raw`(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)`;
const COUNTED = new RegExp(
  String.raw`\b(?:today|tonight|tomorrow|yesterday|this (?:morning|afternoon|evening|week|weekend|month|year)|(?:last|next) (?:night|week|weekend|fortnight|month|year|spring|summer|autumn|winter|${WEEKDAY})(?! of\b)|${NUMBER} ${SPAN} (?:ago|from now|back|hence)|in ${NUMBER} ${SPAN}|the day (?:before yesterday|after tomorrow)|the (?:coming|past) (?:${SPAN}|${WEEKDAY})|this coming (?:${SPAN}|${WEEKDAY})|a week (?:on|from) ${WEEKDAY})\b`,
  "i",
);

/**
 * Whether the text holds words that count from the day it was written:
 * "tomorrow", "last week", "three days ago". Read on a later day, they point
 * at the wrong one unless the reader knows which day they count from.
 */
export function countsFromItsDay(text: string): boolean {
  return COUNTED.test(text);
}

/** Whether two story times fall on the same day. False when either is words, not a date. */
export function sameStoryDay(a: string, b: string): boolean {
  const [x, y] = [parse(a), parse(b)];
  return x !== null && y !== null && x.year === y.year && x.month === y.month && x.day === y.day;
}

/** Whether story time `a` is later than `b`. False when either is words, not a date. */
export function isLater(a: string, b: string): boolean {
  if (!parse(a) || !parse(b)) return false;
  // The format sorts as text, once both are cut to the same length.
  const n = Math.min(a.trim().length, b.trim().length);
  return a.trim().slice(0, n) > b.trim().slice(0, n);
}

/** Hours from story time `a` to `b`. Null when either is words, or a date with no time of day. */
export function hoursBetween(a: string, b: string): number | null {
  const at = (t: string): number | null => {
    const p = parse(t);
    return p && p.hour !== null ? utc(p) : null;
  };
  const x = at(a);
  const y = at(b);
  return x === null || y === null ? null : (y - x) / 3_600_000;
}

/** A length of story time in plain words: "less than an hour", "about 3 hours", "2 days". */
export function spanWords(hours: number): string {
  if (hours < 1) return "less than an hour";
  const whole = Math.round(hours);
  if (whole < 24) return whole === 1 ? "about an hour" : `about ${whole} hours`;
  const days = Math.round(hours / 24);
  return days === 1 ? "about a day" : `about ${days} days`;
}

/** Which day of the week a story time falls on, 0 for Sunday. Null when it is words, not a date. */
export function weekdayOf(storyTime: string): number | null {
  const p = parse(storyTime);
  return p ? new Date(utc(p)).getUTCDay() : null;
}

/** How many minutes into its day a story time is. Null when it is words, or a date with no time of day. */
export function minuteOfDay(storyTime: string): number | null {
  const p = parse(storyTime);
  return !p || p.hour === null || p.hour > 23 || p.minute > 59 ? null : p.hour * 60 + p.minute;
}

/** Whether the text is a story date this app can count with. */
export function isStoryDate(storyTime: string): boolean {
  return parse(storyTime) !== null;
}

/**
 * Story time `hours` later, as "YYYY-MM-DDTHH:MM". Empty when the text is
 * words and not a date, because nothing can be counted from words.
 * A date with no time of day counts from its midnight.
 */
export function addHours(storyTime: string, hours: number): string {
  const p = parse(storyTime);
  if (!p) return "";
  // Counted in UTC so no clock change in the real world moves a story's day.
  const at = new Date(utc(p) + Math.round(hours * 60) * 60_000);
  const two = (n: number): string => n.toString().padStart(2, "0");
  return `${at.getUTCFullYear().toString().padStart(4, "0")}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}T${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`;
}

export function addDays(storyTime: string, days: number): string {
  return addHours(storyTime, days * 24);
}

/** Whether story time `a` is at or after `b`. True when either is words: nothing can be held back by a date that is not one. */
export function hasCome(a: string, now: string): boolean {
  if (!parse(a) || !parse(now)) return true;
  return !isLater(a, now);
}

const HOURS: Record<string, number> = {
  dawn: 6, daybreak: 6, sunrise: 6, morning: 9, noon: 12, midday: 12, afternoon: 15, dusk: 19, sunset: 19, evening: 19, tonight: 21, night: 21, nightfall: 21, midnight: 0,
};
/** Words before an hour that make it some other time than now: "this morning", "the night before". */
const ELSEWHEN = new Set(["this", "last", "yesterday", "tomorrow", "every", "each", "since", "until", "till", "by", "one", "other", "good", "next"]);

/**
 * When a story starts, told from where its world stands and what its opening
 * says. "Late at night in the taproom" starts it at night, the first one that
 * comes; an opening that names no hour of its own changes nothing.
 */
export function startingAt(clockNow: string, opening: string): string {
  const now = minuteOfDay(clockNow);
  if (now === null) return clockNow;
  const words = opening.toLowerCase().match(/[a-z']+/g) ?? [];
  const at = words.findIndex((w, i) => HOURS[w] !== undefined && !ELSEWHEN.has(words[i - 1] ?? "") && !["before", "after", "ago", "watch", "shift"].includes(words[i + 1] ?? ""));
  if (at < 0) return clockNow;
  const minute = HOURS[words[at]!]! * 60;
  return addHours(clockNow, (minute - now + (minute < now ? 24 * 60 : 0)) / 60);
}
