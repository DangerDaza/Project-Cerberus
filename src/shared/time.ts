// Story time is kept as plain text, "YYYY-MM-DDTHH:MM", with no time zone:
// it is a date inside the story, not a moment in the real world.

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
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

function clock(hour: number, minute: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const mm = minute.toString().padStart(2, "0");
  return `${h}:${mm} ${hour < 12 ? "am" : "pm"}`;
}

/** "Tuesday 3 March 2026, 7:40 pm". Text that is not a date is returned as written. */
export function formatStoryTime(storyTime: string, opts: { short?: boolean } = {}): string {
  const p = parse(storyTime);
  if (!p) return storyTime.trim();
  // Date.UTC avoids the local time zone shifting the weekday.
  const weekday = DAYS[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()]!;
  const time = p.hour === null ? "" : `, ${clock(p.hour, p.minute)}`;
  if (opts.short) return `${weekday}${time}`;
  return `${weekday} ${p.day} ${MONTHS[p.month - 1]} ${p.year}${time}`;
}

/** Whether story time `a` is later than `b`. False when either is words, not a date. */
export function isLater(a: string, b: string): boolean {
  if (!parse(a) || !parse(b)) return false;
  // The format sorts as text, once both are cut to the same length.
  const n = Math.min(a.trim().length, b.trim().length);
  return a.trim().slice(0, n) > b.trim().slice(0, n);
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
  const at = new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour ?? 0, p.minute) + Math.round(hours * 60) * 60_000);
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
