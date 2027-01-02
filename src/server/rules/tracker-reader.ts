// The tracker's reader: what it is asked after each reply, and what is
// believed of its answer.
//
// It is a reader of its own, beside the note-taker. The note-taker writes down
// what must be remembered for weeks; the tracker says how things stand right
// now: what time it is, where the scene is, what the weather is doing, who has
// come and gone, and what can be seen of each person. The narrator is never
// asked to keep any of this itself. A narrator that also has to keep a ledger
// writes a worse story and a worse ledger.
//
// Its answer goes through the same kind of check as the note-taker's. The AI
// reports, the code decides:
//   - every change needs a quote that is really in the passage, or it is thrown out;
//   - the clock only goes forward, and a few minutes at most without a quote;
//   - nobody is brought into a scene who is not in the world's own list;
//   - whoever is being played never leaves and has no lines kept about them;
//   - what is fixed by hand is not touched.
//
// It reads only what the passage shows from outside. It is given nothing
// sealed and asked for nothing a person thinks, so it has nothing to give away.

import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";
import { flatten } from "../../shared/quote.ts";
import { formatStoryTime, isStoryDate } from "../../shared/time.ts";
import { PERSON_LINES, TRACK_LIMITS, ownKey, type OwnField, type SceneFact } from "../../shared/tracker.ts";
import { moveClock, type TimeMove } from "../db/trackdb.ts";
import { passageSection, peopleSection, sourceOf, type PassagePiece } from "../memory/notetaker.ts";

export const TRACKER_RULES_LABEL = "The scene tracker's rules";

export const TRACKER_RULES = `You keep track of how things stand in a long-running story: what time it is, where the scene is, what the weather is doing, who is there, and what can be seen of each person. You are shown how things stood, and then the new passage. Report only what the passage changed. A program lays your report over what it holds, so whatever you leave out stays exactly as it was.

Most passages change little. When nothing changed, an empty report is the right report.

# What counts

Only what the passage itself shows, as someone standing in the room would see or hear it. Never what a person thinks, plans or hides. Never something that is only talked about, remembered, feared or hoped for. Never a guess about what probably happened between the lines. Do not repeat what already stands: if someone was mending a net before the passage and still is, leave them out.

# Quotes

Every change except a short passing of time needs a quote: one unbroken run of words, at least two, copied from the passage letter for letter, in which the change can be seen. Copy them. Do not tidy them, do not put a name where the passage says "he" or "she", do not leave words out of the middle, do not join two places together. A change whose quote is not in the passage is thrown away, however true it is.

# Time

"minutes" is how much story time the passage took, as a whole number. A short exchange of words takes 1 to 5. Without a quote you may report at most 15. If the passage says or plainly shows that more time went by ("They walked for an hour"), report that length and quote the words.

"jump" is for a passage that ends at a time it names. That is a time of day the story moves on to (the next morning, that evening, three days later at dusk), and it is just as much any hour the passage says or shows it now is: a clock striking four, someone reading ten past nine off a watch, a shop shutting at five as it always does. Whenever the passage tells you what time it is, use "jump" and not "minutes", however little time seems to have gone by: the program cannot set the clock from "minutes". Give "days" (0 for the same day) and "clock", the time it is at the end of the passage, as 24-hour HH:MM: a quarter to eight in the evening is 19:45. If the passage names no hour, use 07:00 for morning, 12:00 for midday, 15:00 for afternoon, 19:00 for evening and 23:00 for night. A jump always needs a quote. When you give a jump, "minutes" is ignored.

Time never runs backwards. A memory, a dream, a story someone tells or an hour named for later ("meet me at nine") does not move the clock: only a time the passage says it now is.

# Place

Report "place" only when the scene itself has moved: at the end of the passage the player's character is somewhere else than at the start. Someone else leaving does not move the scene. If the new place is on the list of places, use its name exactly as listed. Otherwise name it in a few plain words, as the passage does.

# Weather

Weather is what the air is doing: rain, snow, wind, fog, cloud, a clear sky, heat, cold, a storm. Report "weather" only when the passage shows what it is doing now and that differs from what stood. A few words: "Heavy rain, wind rising." Weather the passage does not mention has not changed: rain that was falling is still falling until the passage shows it stop. Light and dark are the hour, not the weather: night coming on, day breaking or the light changing is no report, and "Night" or "Dark" is never the weather.

# The place itself

"stands" is how the place the scene is in has itself been left, when the passage shows it changed in a way that will still be so when someone comes back tomorrow: a window broken, a door off its hinges, a cellar under water, a wall burned black, the power out. A few words that say all of how it has been left, not only the newest part: "Front window broken, door boarded up." Never who is in it, never the weather, never things being used or moved about, never something that was already so before the passage. If the passage moved the scene, it is about the place the scene is in at the end. Most passages change nothing about the place.

# Who is there

The scene is wherever the player's character is, and being present means being there with them.

"left": someone who was present and, by the end of the passage, is no longer with the player's character. They walked out, were carried off, or stayed behind when the player's character went somewhere else. Crossing the room is not leaving, and neither is going a little ahead or falling a little behind on the same way: people travelling together are together for as long as they can hear each other. Someone who goes along with the player's character to a new place has not left, and is not reported.
When the passage moves the scene, go through everyone who was present, one by one. Whoever came along stays as they are. Whoever did not is reported under "left"; if the passage says nothing more of them, quote the words that show who did go.
"arrived": someone from the list of people who was not present and now is. Only people on the list: a stranger whose name is not on it is not reported.
"apart": the program takes anyone who speaks in the passage to have joined the scene, and lists them under "Joined by speaking". Most of them really did walk in, and need no report. But someone who is only heard, over a telephone or a radio, through a wall, in a recording, or whose words are read out or remembered, is not where the scene is. Someone of the same company who speaks from a few steps on, round a bend or out of the dark, is there, and is not reported here. Report such a person under "apart", with the words that show how they are heard.
Never report the player's character under any of these.

# People

For each person who is present, other than the player's character, you may report up to three lines. Give only the lines that changed.
- "doing": what they are in the middle of at the end of the passage, in a few words. "Mending a net by the window."
- "look": a change in how they look that will outlast this moment: clothes, a wound, something they carry, dirt, blood. "Left sleeve torn, a cut over one eye." When someone arrives and the passage shows how they are dressed or what they carry, that is their look: report it.
- "seems": how they come across from outside right now, in a word or three: "Wary." "Tired and short with everyone." Only what shows in their face, voice or manner in the passage.
One quote per person is enough: the words that show the change best.
A line you report takes the place of the line that stood, so write it whole: what still holds of the old line together with what is new, without what the passage shows is over. Keep every line under 25 words. When more has piled up than fits, keep what someone would notice first and let the smallest details go: a longer line is cut off.

# Fields of this story's own

The passage may come with a list of further fields that whoever plays this story wants kept. Each has a name, says whether it is kept once for the scene or once for each person, and says what belongs in it. Report one under "fields" only when the passage shows that it changed, with a quote: the field's name, "who" (the person's name, or empty for a field of the scene) and "now", its new value in a few words. A field the passage says nothing about is left out: never report one to say that it is unknown or not shown. Where a field is the better home for something, a wound where there is a field for injuries, report it there; it need not be said again as a look.

# The answer

Answer with one JSON object and nothing else. Leave out whatever did not change.

{"minutes": 3, "quote": "", "jump": {"days": 1, "clock": "07:00", "quote": "..."}, "place": {"name": "...", "quote": "..."}, "weather": {"now": "...", "quote": "..."}, "stands": {"now": "...", "quote": "..."}, "left": [{"who": "...", "quote": "..."}], "arrived": [{"who": "...", "quote": "..."}], "apart": [{"who": "...", "quote": "..."}], "people": [{"who": "...", "doing": "...", "look": "...", "seems": "...", "quote": "..."}], "fields": [{"field": "...", "who": "", "now": "...", "quote": "..."}]}`;

export interface TrackerInput {
  people: { id: number; name: string }[];
  places: string[];
  /** How places themselves stood before the passage, for those the tracker holds something about. */
  stands?: { place: string; text: string; locked: boolean }[];
  playerId: number;
  /** How things stood just before the passage. */
  before: {
    seq: number;
    place: string;
    storyTime: string;
    weather: string;
    presentIds: number[];
    /** Whoever the passage itself put in the scene, because they speak in it. They are not among the present. */
    joinedIds?: number[];
    /** What is kept about each person, by person and then by line. */
    lines: Map<number | null, Record<string, { text: string; locked: boolean }>>;
  };
  /** The facts of the scene that are fixed by hand. */
  locked: SceneFact[];
  /** The fields of this world's own. */
  fields: OwnField[];
  passage: PassagePiece[];
}

/** Text made comparable, with the full stop a sentence ends on taken off. */
const plain = (text: string): string => flatten(text).replace(/[.!?]+$/, "");

function nameOf(input: Pick<TrackerInput, "people">, id: number): string {
  return input.people.find((p) => p.id === id)?.name ?? "";
}

/** What is held about how a place itself stands, by its name. */
function standsOf(input: TrackerInput, place: string): { place: string; text: string; locked: boolean } | undefined {
  const name = plain(place);
  return name ? (input.stands ?? []).find((s) => plain(s.place) === name) : undefined;
}

/** Beside a listed place: how it has itself been left, when that is known. */
function leftAs(input: TrackerInput, place: string): string {
  const text = standsOf(input, place)?.text.trim();
  return text ? ` (as it has been left: ${text.replace(/[.]+$/, "")})` : "";
}

function stoodSection(input: TrackerInput): string {
  const b = input.before;
  const out: string[] = [`Scene ${b.seq}.`];
  const fixed = (fact: SceneFact): string => (input.locked.includes(fact) ? " (fixed by hand: do not report it)" : "");
  if (isStoryDate(b.storyTime)) out.push(`Time: ${formatStoryTime(b.storyTime)}.${fixed("time")}`);
  else out.push(`Time: ${b.storyTime.trim() || "not said"}. This story keeps its time in words: do not report time.`);
  out.push(`Place: ${b.place.trim() || "not said"}.${fixed("place")}`);
  const stood = standsOf(input, b.place);
  if (stood?.text.trim() || stood?.locked) out.push(`The place itself: ${stood.text.trim().replace(/[.]+$/, "") || "nothing kept"}.${stood.locked ? " (fixed by hand: do not report it)" : ""}`);
  out.push(`Weather: ${b.weather.trim() || "not said"}.${fixed("weather")}`);
  const present = b.presentIds.map((id) => nameOf(input, id)).filter(Boolean);
  out.push(`Present: ${present.join(", ") || "nobody"}.`);
  const joined = (b.joinedIds ?? []).map((id) => nameOf(input, id)).filter(Boolean);
  if (joined.length > 0) out.push(`Joined by speaking in this passage: ${joined.join(", ")}.`);
  for (const id of b.presentIds) {
    if (id === input.playerId) continue;
    const kept = b.lines.get(id) ?? {};
    const bits = PERSON_LINES.filter((l) => kept[l]?.text.trim()).map((l) => `${l}: ${kept[l]!.text.trim()}${kept[l]!.locked ? " (fixed by hand)" : ""}`);
    if (bits.length > 0) out.push(`- ${nameOf(input, id)}. ${bits.join(" | ")}`);
  }
  return `# How things stood before the passage\n${out.join("\n")}`;
}

function fieldsSection(input: TrackerInput): string {
  if (input.fields.length === 0) return "";
  const b = input.before;
  const lines = input.fields.map((f) => {
    const key = ownKey(f.id);
    const head = `- "${f.name}" (${f.about === "scene" ? "kept for the scene" : "kept for each person"})${f.hint.trim() ? `: ${f.hint.trim()}` : ""}`;
    if (f.about === "scene") {
      const now = b.lines.get(null)?.[key];
      return `${head}\n  Now: ${now?.text.trim() || "nothing yet"}${now?.locked ? " (fixed by hand: do not report it)" : ""}`;
    }
    const each = b.presentIds
      .filter((id) => b.lines.get(id)?.[key]?.text.trim())
      .map((id) => `  ${nameOf(input, id)}: ${b.lines.get(id)![key]!.text.trim()}${b.lines.get(id)![key]!.locked ? " (fixed by hand)" : ""}`);
    return each.length > 0 ? `${head}\n${each.join("\n")}` : head;
  });
  return `# Fields of this story's own\n${lines.join("\n")}`;
}

export function buildTrackerPrompt(input: TrackerInput): Prompt {
  const sections = [
    peopleSection(input),
    input.places.length > 0 ? `# Places\n${input.places.map((p) => `- ${p}${leftAs(input, p)}`).join("\n")}` : "",
    stoodSection(input),
    fieldsSection(input),
    passageSection(input),
  ].filter(Boolean);
  return {
    system: [{ label: TRACKER_RULES_LABEL, text: edited("tracker", TRACKER_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The passage", text: sections.join("\n\n") }] }],
  };
}

// ---- reading the answer -------------------------------------------------------------

export interface TrackerFound {
  facts: { fact: SceneFact; value: string; move?: TimeMove; quote: string; messageId: number | null }[];
  /** `personId` null is a field of the scene's own. */
  lines: { personId: number | null; line: string; text: string; quote: string; messageId: number | null }[];
  here: { personId: number; here: boolean; quote: string; messageId: number | null; apart?: boolean }[];
  /** How the place the scene is in at the end of the passage has itself been left. */
  stands?: { text: string; quote: string; messageId: number | null };
  /** What was thrown out and why, with the quote that came with it where there was one. */
  rejected: { text: string; reason: string; quote?: string }[];
}

const NO_QUOTE = "Its quote is not in the passage.";
const HOUR_NOT_WEATHER = "That is the hour, not the weather.";

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function obj(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function list(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.map(obj).filter((o): o is Record<string, unknown> => o !== null) : [];
}

/** The JSON object in an answer, whatever was wrapped around it. Null if there is none. */
function parse(answer: string): Record<string, unknown> | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  const body = answer.slice(start, end + 1);
  for (const candidate of [body, body.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const v = obj(JSON.parse(candidate));
      if (v) return v;
    } catch {
      // Try the next form.
    }
  }
  return null;
}

/** Cut to a length at the end of a word, so a line never stops mid-word. */
function cut(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const at = t.lastIndexOf(" ", max);
  return t.slice(0, at > max / 2 ? at : max).trim();
}

/**
 * A line the tracker keeps, cut to its length. A line that runs over is
 * ended after its last whole clause, so what is kept never stops in the
 * middle of a thought ("scratches bleeding down both"); only a line with no
 * such place in its second half is cut at the end of a word.
 */
export function cutLine(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max + 1);
  const clause = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(". "), head.lastIndexOf(": "));
  return clause > max / 2 ? head.slice(0, clause).trim() : cut(t, max);
}

/** Words for a part of the day. Opening a "weather", they give away that the hour was taken for it. */
const PARTS_OF_DAY = new Set(["night", "nightfall", "nighttime", "midnight", "evening", "dusk", "twilight", "sunset", "sundown", "dawn", "daybreak", "sunrise", "morning", "noon", "midday", "afternoon", "daylight", "daytime"]);
/** Words about the light alone, and the small words that go with them. */
const LIGHT_WORDS = new Set(["dark", "darker", "darkness", "darkening", "dim", "dimmer", "light", "lighter", "black", "pitch", "full", "deep", "falling", "fallen", "coming", "on", "now", "outside", "and", "the", "a", "is", "it", "its", "getting", "growing", "almost", "nearly", "fully", "early", "late", "still"]);
/** What the air does, by how the word begins: enough to know a weather when one is named. */
const WEATHER_WORD =
  /^(rain|drizzl|shower|downpour|pour|storm|thunder|lightning|snow|sleet|hail|frost|ice|icy|freez|frozen|cold|cool|chill|mild|warm|hot|heat|humid|mugg|sultry|close|dry|wet|damp|fog|mist|haz|smog|smok|cloud|overcast|clear|sun|wind|breez|gale|gust|squall|blizzard|calm|thaw|dew|dust|ash|sand|star|moonless)/;

/**
 * Whether a "weather" is really the hour. The rules say light and dark are
 * the clock's, and a small model now and then takes dusk at a window for the
 * weather all the same, with a true quote, so the quote check cannot catch
 * it. Two shapes are known for what they are: nothing but words about the
 * time of day and its light ("Dark now"), and a part of the day followed by
 * nothing the air is doing ("Evening, lamps lit"). Anything that names a
 * weather is left alone, whatever else it says: "Night fog", "Cold morning,
 * clear". A weather in words this does not know is only doubted when it
 * opens with a part of the day.
 */
export function hourNotWeather(value: string): boolean {
  const words = value.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.length === 0) return false;
  if (words.every((w) => PARTS_OF_DAY.has(w) || LIGHT_WORDS.has(w))) return true;
  return PARTS_OF_DAY.has(words[0]!) && !words.some((w) => !PARTS_OF_DAY.has(w) && WEATHER_WORD.test(w));
}

function clockOf(v: unknown): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(str(v));
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${m[2]}` : "";
}

/** How a move of the clock reads in the list of what was not believed. */
function moveWords(move: TimeMove): string {
  return "minutes" in move ? `${move.minutes} minutes pass` : `${move.days === 0 ? "The same day" : move.days === 1 ? "The next day" : `${move.days} days on`}, ${move.clock}`;
}

/**
 * What is believed of the tracker's answer. Null when the answer cannot be
 * read at all. Everything else it reports is either kept or listed under
 * `rejected` with the reason.
 */
export function readTracker(answer: string, input: TrackerInput): TrackerFound | null {
  const raw = parse(answer);
  if (!raw) return null;
  const found: TrackerFound = { facts: [], lines: [], here: [], rejected: [] };
  const b = input.before;
  // What was thrown out, why, and the quote that came with it, so that it can be seen what the reader offered.
  const reject = (text: string, reason: string, quote = ""): void => {
    found.rejected.push({ text: cut(text, 200), reason, ...(quote.trim() ? { quote: cut(quote.trim(), 240) } : {}) });
  };

  // Who a name means: the whole name, or a first name only one person has.
  const byName = new Map(input.people.map((p) => [flatten(p.name), p.id]));
  const who = (v: unknown): number | undefined => {
    const name = flatten(str(v));
    if (!name) return undefined;
    const whole = byName.get(name);
    if (whole !== undefined) return whole;
    const first = input.people.filter((p) => flatten(p.name).split(" ")[0] === name);
    return first.length === 1 ? first[0]!.id : undefined;
  };

  // ---- time ----
  if (isStoryDate(b.storyTime)) {
    const jump = obj(raw.jump);
    const minutes = typeof raw.minutes === "number" && Number.isFinite(raw.minutes) ? Math.round(raw.minutes) : 0;
    let move: TimeMove | null = null;
    let quote = "";
    let messageId: number | null = null;
    if (jump) {
      const days = typeof jump.days === "number" && Number.isInteger(jump.days) ? jump.days : -1;
      const clock = clockOf(jump.clock);
      const said = str(jump.quote);
      const source = said ? sourceOf(said, input.passage) : null;
      const words = days >= 0 && clock ? moveWords({ days, clock }) : `A jump in time: ${JSON.stringify(jump).slice(0, 120)}`;
      if (days < 0 || days > TRACK_LIMITS.days || !clock) reject(words, "It does not say a number of days and a time of day.");
      else if (source === null) reject(words, NO_QUOTE, said);
      else {
        move = { days, clock };
        quote = said;
        messageId = source;
      }
    }
    if (!move && minutes > 0) {
      const said = str(raw.quote);
      const source = said ? sourceOf(said, input.passage) : null;
      const most = TRACK_LIMITS.days * 1440;
      if (minutes > TRACK_LIMITS.quietMinutes && source === null) {
        // Some time did pass. How much is not shown, so it counts as a little.
        reject(moveWords({ minutes }), `No line of the passage says so. Counted as ${TRACK_LIMITS.quietMinutes} minutes.`);
        move = { minutes: TRACK_LIMITS.quietMinutes };
      } else {
        move = { minutes: Math.min(minutes, most) };
        quote = source === null ? "" : said;
        messageId = source;
      }
    }
    if (move) {
      const next = moveClock(b.storyTime, move);
      if (input.locked.includes("time")) reject(moveWords(move), "The time is fixed by hand.");
      else if (!next) {
        // A few minutes on a clock that keeps only the day change nothing, and that is no fault.
        if (!("minutes" in move)) reject(moveWords(move), "It would turn the clock back.");
      } else found.facts.push({ fact: "time", value: next, move, quote, messageId });
    }
  }

  // ---- place ----
  const place = obj(raw.place);
  const placeName = cut(str(place?.name), TRACK_LIMITS.place);
  if (place && placeName && plain(placeName) !== plain(b.place)) {
    const said = str(place.quote);
    const source = said ? sourceOf(said, input.passage) : null;
    const listed = input.places.find((p) => plain(p) === plain(placeName));
    if (input.locked.includes("place")) reject(`Place: ${placeName}`, "The place is fixed by hand.");
    else if (source === null) reject(`Place: ${placeName}`, NO_QUOTE, said);
    else found.facts.push({ fact: "place", value: listed ?? placeName, quote: said, messageId: source });
  }

  // ---- weather ----
  const weather = obj(raw.weather);
  const weatherNow = cutLine(str(weather?.now), TRACK_LIMITS.weather);
  if (weather && weatherNow && plain(weatherNow) !== plain(b.weather)) {
    const said = str(weather.quote);
    const source = said ? sourceOf(said, input.passage) : null;
    if (input.locked.includes("weather")) reject(`Weather: ${weatherNow}`, "The weather is fixed by hand.");
    else if (source === null) reject(`Weather: ${weatherNow}`, NO_QUOTE, said);
    else if (hourNotWeather(weatherNow)) reject(`Weather: ${weatherNow}`, HOUR_NOT_WEATHER, said);
    else found.facts.push({ fact: "weather", value: weatherNow, quote: said, messageId: source });
  }

  // ---- the place itself ----
  const stands = obj(raw.stands);
  const standsNow = cutLine(str(stands?.now), TRACK_LIMITS.stands);
  if (stands && standsNow) {
    // It is about the place the scene is in once the passage is over.
    const where = found.facts.find((f) => f.fact === "place")?.value ?? b.place;
    const held = standsOf(input, where);
    const said = str(stands.quote);
    const source = said ? sourceOf(said, input.passage) : null;
    if (plain(standsNow) === plain(held?.text ?? "")) {
      // Nothing new: it already stands so.
    } else if (!where.trim()) reject(`The place itself: ${standsNow}`, "The scene has no place to say it of.");
    else if (held?.locked) reject(`The place itself: ${standsNow}`, "How the place stands is fixed by hand.");
    else if (source === null) reject(`The place itself: ${standsNow}`, NO_QUOTE, said);
    else found.stands = { text: standsNow, quote: said, messageId: source };
  }

  // ---- who is there ----
  const wasHere = new Set(b.presentIds);
  const moves = new Map<number, { here: boolean; quote: string; messageId: number | null; both: boolean }>();
  for (const [key, here] of [["arrived", true], ["left", false]] as const) {
    for (const item of list(raw[key]).slice(0, 12)) {
      const name = str(item.who);
      const words = `${name || "Someone"} ${here ? "arrived" : "left"}`;
      const id = who(item.who);
      const said = str(item.quote);
      const source = said ? sourceOf(said, input.passage) : null;
      if (id === undefined) reject(words, "Nobody of that name is in this world.");
      else if (id === input.playerId) reject(words, "Your own character is always in the scene.");
      else if (source === null) reject(words, NO_QUOTE, said);
      else moves.set(id, { here, quote: said, messageId: source, both: moves.has(id) });
    }
  }
  // Someone who speaks in the passage and is only heard: the passage did not bring them in.
  const joined = new Set(b.joinedIds ?? []);
  const voices = new Set<number>();
  for (const item of list(raw.apart).slice(0, 12)) {
    const name = str(item.who);
    const words = `${name || "Someone"} is only heard`;
    const id = who(item.who);
    const said = str(item.quote);
    const source = said ? sourceOf(said, input.passage) : null;
    if (id === undefined) reject(words, "Nobody of that name is in this world.");
    else if (id === input.playerId) reject(words, "Your own character is always in the scene.");
    else if (source === null) reject(words, NO_QUOTE, said);
    // Someone who was there before the passage, or who never spoke in it, is not changed by this.
    else if (!joined.has(id)) reject(words, wasHere.has(id) ? "They were in the scene before this reply. If they have gone, that is leaving." : "This reply did not bring them into the scene.");
    else if (moves.get(id)?.here === true) reject(words, "The same report says they arrived.");
    else if (!voices.has(id)) {
      voices.add(id);
      moves.delete(id);
      found.here.push({ personId: id, here: false, quote: said, messageId: source, apart: true });
    }
  }
  for (const [personId, m] of moves) {
    // Someone who came and went within the passage is written down as gone: by speaking they may have been put in the scene.
    if (m.here !== wasHere.has(personId) || m.both || (!m.here && joined.has(personId))) found.here.push({ personId, here: m.here, quote: m.quote, messageId: m.messageId });
  }
  const hereNow = (id: number): boolean => !voices.has(id) && (moves.has(id) ? moves.get(id)!.here : wasHere.has(id) || joined.has(id));

  // ---- people ----
  for (const item of list(raw.people).slice(0, 16)) {
    const name = str(item.who);
    const given = PERSON_LINES.map((line) => ({ line, text: cutLine(str(item[line]), TRACK_LIMITS.line) })).filter((l) => l.text);
    if (given.length === 0) continue;
    const words = `${name || "Someone"}: ${given.map((l) => l.text).join(" | ")}`;
    const id = who(item.who);
    if (id === undefined) {
      reject(words, "Nobody of that name is in this world.");
      continue;
    }
    if (id === input.playerId) continue;
    if (!hereNow(id)) {
      reject(words, "They are not in the scene.");
      continue;
    }
    const kept = b.lines.get(id) ?? {};
    const changed = given.filter((l) => plain(l.text) !== plain(kept[l.line]?.text ?? "") && !kept[l.line]?.locked);
    if (changed.length === 0) continue;
    const said = str(item.quote);
    const source = said ? sourceOf(said, input.passage) : null;
    if (source === null) {
      reject(words, NO_QUOTE, said);
      continue;
    }
    for (const l of changed) found.lines.push({ personId: id, line: l.line, text: l.text, quote: said, messageId: source });
  }

  // ---- fields of the world's own ----
  const fieldByName = new Map(input.fields.map((f) => [flatten(f.name), f]));
  for (const item of list(raw.fields).slice(0, 24)) {
    const field = fieldByName.get(flatten(str(item.field)));
    const now = cutLine(str(item.now), TRACK_LIMITS.line);
    if (!field || !now) continue;
    const key = ownKey(field.id);
    const name = str(item.who);
    const words = `${field.name}${name ? ` (${name})` : ""}: ${now}`;
    let personId: number | null = null;
    if (field.about === "person") {
      const id = who(item.who);
      if (id === undefined) {
        reject(words, "Nobody of that name is in this world.");
        continue;
      }
      if (!hereNow(id)) {
        reject(words, "They are not in the scene.");
        continue;
      }
      personId = id;
    }
    const kept = b.lines.get(personId)?.[key];
    if (kept?.locked || plain(kept?.text ?? "") === plain(now)) continue;
    const said = str(item.quote);
    const source = said ? sourceOf(said, input.passage) : null;
    if (source === null) {
      reject(words, NO_QUOTE, said);
      continue;
    }
    found.lines.push({ personId, line: key, text: now, quote: said, messageId: source });
  }

  return found;
}
