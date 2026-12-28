// Material to start a world from. The player says a line or two about a new
// or nearly empty world; one request asks an AI for people, places, true
// things about those people, things that could simply happen, and, when the
// world's first day is given, a plot or two. The player sees all of it and
// keeps what they tick. Nothing is added that they did not pick.
//
// Why it exists: a real comparison (25 December 2026) showed that what
// happens in a story comes again and again when the world is empty, and
// rarely when the world has people who want things, Knives, chance cards and
// facts. The heads invent nothing; they need something to work from.
//
// Two things are done by code and not left to the AI. The first letter of
// each name is dealt, because left alone an AI reaches for the same few
// names in every world. And every answer is read through the same limits a
// player's typing goes through, with anything that names someone the world
// already has thrown away.
//
// This file is pure: what is asked, and how the answer is read. The switch,
// the request and the keeping are in seeding.ts.

import { formatStoryTime } from "../../shared/time.ts";
import { SEED_LIMITS, type SeedCard, type SeedKnife, type SeedPerson, type SeedPlace, type SeedPlot, type SeedSuggestions } from "../../shared/seeds.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";

export const SEED_RULES_LABEL = "Rules for a world's starting material";

export const SEED_RULES = `You suggest material for a world that a person is about to tell stories in. They have written a line or two about it. Everything you write is only a suggestion: they will read each piece and keep the ones they like.

Write for this world and no other. Every piece must be something that could only be true here: use what the person wrote, the time and the kind of place, the work people do there. Nothing generic, nothing that would fit any world of its genre.

What to write:
- People. Each one has a name that starts with the letter you are given for them, one line that says who they are, how they look, how they talk, one thing they want, and one thing they will not do. What a person wants must hang on another person you suggest, on someone the world already has, or on one of the places. Two people must want things that cannot both happen.
- Places. Each one a name, two or three sentences a narrator could set a scene from, and the part of the world it is in. Places in the same part are near each other.
- Knives. A Knife is one true thing about one person that could be turned against them: a debt, a lie they told, someone they failed. Name the person it is on exactly as you named them, or as the world names them.
- Chance cards. One thing that could simply happen here, good luck or bad, in one sentence. Nobody causes it. Half good, half bad.
- Plots, only when you are told to write them. Something a person is doing whether or not anyone is in the room: a title, who is behind it, what they want, where, and up to three steps, each with how many days after the step before it happens.

Never write about the person's own character. Never use a name the world already has for someone or somewhere new. No famous names, no names from books or films.

Answer with one JSON object in a \`\`\`json block and nothing else:
{"people":[{"name":"","summary":"","look":"","voice":"","want":"","refuses":""}],"places":[{"name":"","description":"","area":""}],"knives":[{"on":"","text":""}],"cards":[{"luck":"good","text":""}],"plots":[{"title":"","who":"","wants":"","where":"","steps":[{"what":"","afterDays":1}]}]}`;

/** A number from 0 up to, not including, n. */
export type Dice = (n: number) => number;

// Letters a name can comfortably start with in most languages a world is written in.
const LETTERS = "ABCDEFGHIJKLMNOPRSTVW";

/** A first letter for each person to be suggested: none used twice, and none that a name in the world already starts with while others are left. */
export function dealLetters(count: number, taken: string[], dice: Dice): string[] {
  const used = new Set(taken.map((n) => n.trim().charAt(0).toUpperCase()).filter(Boolean));
  const free = [...LETTERS].filter((l) => !used.has(l));
  const pool = free.length >= count ? free : [...LETTERS];
  const out: string[] = [];
  while (out.length < count && pool.length > 0) out.push(...pool.splice(dice(pool.length), 1));
  return out;
}

export interface SeedAsk {
  /** The world's name and what is written about it. */
  worldName: string;
  premise: string;
  /** What the player typed now. */
  line: string;
  /** Who and where the world already has, by name. */
  people: string[];
  places: string[];
  letters: string[];
  /** The world's first day. Empty means no plots are asked for. */
  starts: string;
}

export function buildSeedPrompt(ask: SeedAsk): Prompt {
  const text = [
    `# The world\n${ask.worldName.trim() || "It has no name yet."}\n${ask.premise.trim() || "Nothing else is written about it."}`,
    `# What the person says about it now\n${ask.line.trim()}`,
    `# People the world already has\n${ask.people.length > 0 ? ask.people.join(", ") : "Nobody yet."}`,
    `# Places the world already has\n${ask.places.length > 0 ? ask.places.join(", ") : "None yet."}`,
    `# How much to write\n${ask.letters.length} people, whose names start with: ${ask.letters.join(", ")}. ${SEED_LIMITS.places} places. ${SEED_LIMITS.knives} Knives. ${SEED_LIMITS.cards} chance cards. ${
      ask.starts ? `${SEED_LIMITS.plots} plots, counted from the world's first day, ${formatStoryTime(ask.starts)}.` : "No plots: write an empty list for them."
    }`,
    "Write the material.",
  ].join("\n\n");
  return {
    system: [{ label: SEED_RULES_LABEL, text: edited("seed", SEED_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The world", text }] }],
  };
}

const one = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The object an answer holds, whether or not it came inside a fence. Null when there is none. */
function objectIn(answer: string): Record<string, unknown> | null {
  const from = answer.indexOf("{");
  const to = answer.lastIndexOf("}");
  if (from < 0 || to <= from) return null;
  try {
    const v: unknown = JSON.parse(answer.slice(from, to + 1));
    if (typeof v === "object" && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // Not something that can be read.
  }
  return null;
}

/**
 * The suggestions out of an answer. Null when nothing could be read at all.
 * Thrown away: anyone or anywhere the world already has, a name used twice,
 * a name with brackets in it, a Knife on nobody who is here or suggested,
 * plots when none were asked for, and anything past the limits.
 */
export function readSeeds(answer: string, have: { people: string[]; places: string[]; plots: boolean }): SeedSuggestions | null {
  const o = objectIn(answer);
  if (!o) return null;

  const people: SeedPerson[] = [];
  for (const p of list(o.people)) {
    const name = one(p.name, 80);
    if (!name || /[[\]]/.test(name)) continue;
    if (have.people.some((n) => same(n, name)) || people.some((x) => same(x.name, name))) continue;
    const summary = one(p.summary, 300);
    if (!summary) continue;
    people.push({ name, summary, look: one(p.look, 600), voice: one(p.voice, 600), want: one(p.want, 400), refuses: one(p.refuses, 400) });
    if (people.length >= SEED_LIMITS.people) break;
  }

  const places: SeedPlace[] = [];
  for (const p of list(o.places)) {
    const name = one(p.name, 120);
    if (!name || have.places.some((n) => same(n, name)) || places.some((x) => same(x.name, name))) continue;
    places.push({ name, description: one(p.description, 800), area: one(p.area, 120) });
    if (places.length >= SEED_LIMITS.places) break;
  }

  const known = [...have.people, ...people.map((p) => p.name)];
  const knives: SeedKnife[] = [];
  for (const k of list(o.knives)) {
    const on = known.find((n) => same(n, one(k.on, 80)));
    const text = one(k.text, 400);
    if (!on || !text) continue;
    knives.push({ on, text });
    if (knives.length >= SEED_LIMITS.knives) break;
  }

  const cards: SeedCard[] = [];
  for (const c of list(o.cards)) {
    const text = one(c.text, 400);
    if (!text) continue;
    cards.push({ luck: c.luck === "bad" ? "bad" : "good", text });
    if (cards.length >= SEED_LIMITS.cards) break;
  }

  const plots: SeedPlot[] = [];
  for (const p of have.plots ? list(o.plots) : []) {
    const title = one(p.title, 120);
    const who = one(p.who, 200);
    const wants = one(p.wants, 400);
    const steps = list(p.steps)
      .map((s) => ({ what: one(s.what, 400), afterDays: Math.min(365, Math.max(0, Math.round(Number(s.afterDays)) || 0)) }))
      .filter((s) => s.what)
      .slice(0, SEED_LIMITS.steps);
    const where = one(p.where, 200);
    if (!title || !who || !wants || !where || steps.length === 0) continue;
    plots.push({ title, who, wants, where, steps });
    if (plots.length >= SEED_LIMITS.plots) break;
  }

  const out = { people, places, knives, cards, plots };
  return people.length + places.length + knives.length + cards.length + plots.length > 0 ? out : null;
}
