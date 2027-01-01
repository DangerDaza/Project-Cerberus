// Writing days for people who have none, with an AI. It happens only when the
// button on a world's page "Their days" is pressed: one request for everyone
// ticked, to the note-taker's AI. What comes back is shown to be looked over
// and changed, and nothing is saved until it is kept.
//
// The AI is told what the cards of these people say, the places of the world
// and the days already written, so that lives can cross. It is never told
// anyone's private notes, and nothing sealed.

import { logAs } from "../promptlog.ts";
import { DAY_LIMITS, daysWords, EVERY_DAY, hoursWords, WEEKDAYS, WEEKEND, whereWords, type DayLineInput, type DaysIdeas } from "../../shared/days.ts";
import { flatten } from "../../shared/quote.ts";
import type { Person, Place } from "../../shared/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import { checkLine, dayLines, getDays } from "./days.ts";

export const DAY_PLAN_RULES_LABEL = "The rules for writing someone's day";

// The example is in no world that ships with the app and in no test story.
export const DAY_PLAN_RULES = `You write the ordinary week of people in a story's world: where each of them is, hour by hour, when nothing is happening. A storyteller uses it to have a smith at the forge by day and the forge dark at night.

For each person you are asked for, write three to six lines. Each line has:
- "days": "every day", "weekdays", "weekends", or the days themselves, such as "mon, thu".
- "from" and "to": the hours, as "HH:MM" on a clock of 24 hours. A line may run past midnight, "22:00" to "06:00".
- "place": where they are. Use a place from the list of places, spelled as it is there, wherever one fits. Otherwise a few plain words: "home", "the coast road".
- "doing": what someone walking in would see them at, in two to eight words. "Mending nets on the step", not "working".

Rules:
- Go by what is said of each person: their work, their age, what they want, what they refuse. Where nothing is said, choose something ordinary for this world.
- Invent nothing that changes who they are. No new people by name, no secrets, no crimes, no lovers.
- Cover their waking hours, and say where they sleep.
- Let lives cross. Two of them may well be in one place at one hour. Leave some places empty at night.
- Give each of them one thing in the week that is not like the other days: a market, a rest day, a visit.
- Where two lines cover the same hour, the one for fewer days counts, so "sun" may lie on top of "every day".

One JSON object and nothing else:
{"days": [{"name": "Hanne Lund", "lines": [{"days": "weekdays", "from": "07:00", "to": "15:00", "place": "The east jetty", "doing": "mending nets on the step"}]}]}`;

function card(p: Person): string {
  const line = (label: string, text: string): string => (text.trim() ? `${label}: ${text.trim().replace(/\s+/g, " ").slice(0, 600)}` : "");
  return [`## ${p.name}`, line("Who", p.summary), line("Wants", p.want), line("Will not", p.refuses), line("Notes", p.notes)].filter(Boolean).join("\n");
}

export interface DayPlanAsk {
  world: { name: string; premise: string };
  places: readonly Pick<Place, "name" | "description">[];
  people: readonly Person[];
  /** The days of others that are written already, in words. */
  known: readonly { name: string; lines: readonly string[] }[];
}

export function buildDayPlanPrompt(ask: DayPlanAsk): Prompt {
  const places = ask.places.map((p) => `- ${p.name}${p.description.trim() ? `: ${p.description.trim().replace(/\s+/g, " ").slice(0, 200)}` : ""}`).join("\n");
  const known = ask.known.map((k) => `- ${k.name}: ${k.lines.join("; ")}`).join("\n");
  return {
    system: [{ label: DAY_PLAN_RULES_LABEL, text: edited("dayplan", DAY_PLAN_RULES), cache: true }],
    messages: [
      {
        role: "user",
        parts: [
          {
            label: "Who to write a day for",
            text: [
              `# The world: ${ask.world.name}\n${ask.world.premise.trim() || "Nothing more is said of it."}`,
              `# Its places\n${places || "None are listed. Name them in a few plain words."}`,
              known ? `# Days already written, for others\n${known}` : "",
              `# Write a day for these people\n${ask.people.map(card).join("\n\n")}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
        ],
      },
    ],
  };
}

const SHORT = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** The days of the week out of the words an AI used for them. Empty when none can be read. */
export function readDays(raw: unknown): number[] {
  const text = (Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "").toLowerCase();
  if (/\b(?:every ?day|daily|all days|all week|each day)\b/.test(text)) return EVERY_DAY;
  const out = new Set<number>();
  if (/\bweekdays?\b/.test(text)) for (const d of WEEKDAYS) out.add(d);
  if (/\bweekends?\b/.test(text)) for (const d of WEEKEND) out.add(d);
  const day = `(${SHORT.join("|")})[a-z]*`;
  // "mon-fri", "Monday to Friday": round the end of the week if it has to.
  const rest = text.replace(new RegExp(`\\b${day}\\s*(?:-|–|to|through)\\s*${day}\\b`, "g"), (_all, a: string, b: string) => {
    for (let d = SHORT.indexOf(a); ; d = (d + 1) % 7) {
      out.add(d);
      if (d === SHORT.indexOf(b)) break;
    }
    return " ";
  });
  for (const m of rest.matchAll(new RegExp(`\\b${day}\\b`, "g"))) out.add(SHORT.indexOf(m[1]!));
  return [...out].sort((a, b) => a - b);
}

/** An hour as an AI may write it. "24:00" is midnight. */
const readTime = (raw: unknown): unknown => (typeof raw === "string" ? raw.trim().replace(/^24:/, "00:").replace(/^(\d):/, "0$1:") : raw);

/** The days out of an answer, for the people who were asked for and nobody else. A line that cannot be used is left out. */
export function readDayPlan(answer: string, asked: readonly { id: number; name: string }[], places: readonly { name: string }[]): DaysIdeas {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  let raw: unknown;
  try {
    raw = start >= 0 && end > start ? (JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as { days?: unknown }).days : undefined;
  } catch {
    raw = undefined;
  }
  const found = new Map<number, DayLineInput[]>();
  for (const item of Array.isArray(raw) ? raw : []) {
    const r = (typeof item === "object" && item !== null ? item : {}) as { name?: unknown; lines?: unknown };
    const person = typeof r.name === "string" ? asked.find((p) => flatten(p.name) === flatten(r.name as string)) : undefined;
    if (!person || found.has(person.id) || !Array.isArray(r.lines)) continue;
    const lines: DayLineInput[] = [];
    for (const l of r.lines) {
      const v = (typeof l === "object" && l !== null ? l : {}) as Record<string, unknown>;
      try {
        const line = checkLine({ days: readDays(v.days), from: readTime(v.from), to: readTime(v.to), place: v.place, doing: v.doing });
        const listed = places.find((p) => flatten(p.name) === flatten(line.place));
        lines.push({ ...line, place: listed?.name ?? line.place });
      } catch {
        // A line with no hour, no day or no place says nothing.
      }
    }
    if (lines.length > 0) found.set(person.id, lines.slice(0, DAY_LIMITS.lines));
  }
  return {
    drafts: asked.filter((p) => found.has(p.id)).map((p) => ({ personId: p.id, name: p.name, lines: found.get(p.id)! })),
    without: asked.filter((p) => !found.has(p.id)).map((p) => p.name),
  };
}

/** Days for the people given, from one request. Saves nothing. Throws in plain words when it is off, nothing is set up, or nothing usable came back. */
export async function suggestDays(app: AppDb, world: WorldDb, personIds: unknown, signal?: AbortSignal): Promise<DaysIdeas> {
  if (!getDays(app)) throw new UserError("Days of their own are switched off. Switch them on in Settings.", 409);
  const ids = new Set(Array.isArray(personIds) ? personIds : []);
  const people = world.listPeople();
  const asked = people.filter((p) => ids.has(p.id));
  if (asked.length === 0) throw new UserError("Tick who to write a day for.");
  if (asked.length > DAY_LIMITS.people) throw new UserError(`Tick at most ${DAY_LIMITS.people} people at a time.`);
  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const connectionId = notes.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) throw new UserError("No AI is set up to write days. Add a connection in Settings, or write them by hand.", 409);
  const model = resolveModel(row, notes.model.trim() || (connectionId === narrator.connectionId ? narrator.model : ""));
  const places = world.listPlaces();
  const written = dayLines(world);
  const input = world.getWorldInput();
  const prompt = buildDayPlanPrompt({
    world: { name: input.name, premise: input.premise },
    places,
    people: asked,
    known: people
      .filter((p) => !ids.has(p.id) && written.has(p.id))
      .slice(0, DAY_LIMITS.people)
      .map((p) => ({ name: p.name, lines: written.get(p.id)!.map((l) => `${daysWords(l.days)}, ${hoursWords(l)}, ${whereWords(l)}`) })),
  });
  const result = await makeConnector(row).stream({ prompt, model, effort: notes.effort, maxTokens: 2000 + 700 * asked.length, signal: signal ?? new AbortController().signal, options: aiOptions("noteTaker"), ...logAs(world, null, "days") }, () => {});
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  if (result.problem === "refusal") throw new UserError("The AI declined to write these days. You can write them by hand.", 502);
  const ideas = readDayPlan(result.text, asked, places);
  if (ideas.drafts.length === 0) throw new UserError("The AI wrote no days that could be read. Try again, or write them by hand.", 502);
  return ideas;
}
