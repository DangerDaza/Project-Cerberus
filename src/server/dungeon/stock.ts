// The short lines the party may say while they walk through a dungeon (docs/decisions.md Du1).
//
// They are written all at once, by one request as the party goes in, each for a kind of moment. While they walk the app
// picks from them and asks nobody. The AI is told nothing of what is down there, so no line can give it away, and
// nothing that is sealed is sent either.

import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";
import { MOMENTS, type Moment } from "../../shared/dungeon.ts";

export const BANTER_RULES_LABEL = "The rules for what the party says in a dungeon";

const WHEN: Record<Moment, string> = {
  start: "they have just come down the stairs",
  quiet: "nothing is happening, and they are walking",
  dark: "the way ahead is dark",
  bones: "there are bones about",
  blood: "there is old blood on the floor",
  holy: "they stand in front of something holy",
  treasure: "there is something worth taking",
  locked: "the way is locked",
  tomb: "they stand at a grave",
};

/** How many lines each of them gets. */
export const LINES_EACH = 13;
const LINE_MOST = 140;
export const STOCK_MOST = 40;

export const BANTER_RULES = `A party is about to walk through a dungeon in a story. You write the short things its members say to each other, or to nobody, on the way. Each line appears in a small bubble over the head of whoever says it.

Write ${LINES_EACH} lines for each person you are given. Spread them over the moments in the list, at least one for each moment.

- One line is one short sentence or two, at most 16 words, and only what is said out loud. No actions, no quotation marks, no name in front.
- Each person sounds like themself and like nobody else: go by who they are, how they talk, and how they stand with the others.
- What they must or cannot do for now holds in every line. Show it in what they say, and never name it.
- A line has to be true whatever is found. Never say what is in the next room, what somebody found, who is down here, or what just happened. Nobody is hurt and nothing attacks in any of them.
- Most lines are plain. A few are funny, and a few say something about the person that is worth answering. At most one in four is a question to the player's character.
- No two lines say the same thing.

Answer with JSON and nothing else:

{"lines": [{"who": "their name", "when": "one of the moments", "line": "what they say"}]}`;

export interface BanterAsk {
  /** The player's character. */
  name: string;
  party: readonly { personId: number; name: string; who: string; voice: string; samples: string; want: string; refuses: string }[];
  /** What they must and cannot do for now. Empty when nothing is so. */
  conditions: string;
  place: { name: string; about: string };
  /** The end of the story so far. */
  lately: readonly string[];
}

export interface BanterLine {
  personId: number;
  when: Moment;
  line: string;
}

const clip = (text: string, most: number): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > most ? `${t.slice(0, most - 1).trimEnd()}…` : t;
};

export function buildBanterPrompt(q: BanterAsk): Prompt {
  const people = q.party.map((p) =>
    [
      `${p.name}: ${clip(p.who, 500) || "nothing more is known"}`,
      p.voice.trim() && `How they talk: ${clip(p.voice, 400)}`,
      p.samples.trim() && `Lines of theirs: ${clip(p.samples, 500)}`,
      p.want.trim() && `What they want: ${clip(p.want, 250)}`,
      p.refuses.trim() && `What they will not do: ${clip(p.refuses, 250)}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const text = [
    `# The party\nThe player's character is ${q.name}. Write no lines for them.\n\n${people.join("\n\n")}`,
    q.conditions.trim(),
    `# Where they are going\n${q.place.name}. ${q.place.about}`,
    q.lately.length > 0 ? `# The story just before, newest last\n${q.lately.map((l) => clip(l, 1200)).join("\n\n")}` : "",
    `# The moments\n${MOMENTS.map((m) => `${m}: ${WHEN[m]}`).join("\n")}`,
    "Write the lines.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: BANTER_RULES_LABEL, text: edited("dungeonLines", BANTER_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The party", text }] }] };
}

/** The lines out of an answer. What nobody of the party says, or fits no moment, or says nothing new, is left out. */
export function readBanter(answer: string, party: BanterAsk["party"]): BanterLine[] {
  const out: BanterLine[] = [];
  // Each line by itself: an answer that was cut off still gives all it got to.
  for (const [raw] of answer.matchAll(/\{[^{}]*\}/g)) {
    let v: { who?: unknown; when?: unknown; line?: unknown };
    try {
      v = JSON.parse(raw) as typeof v;
    } catch {
      continue;
    }
    if (typeof v.who !== "string" || typeof v.line !== "string") continue;
    const said = v.who.trim().toLowerCase();
    const who = party.find((p) => p.name.toLowerCase() === said) ?? party.find((p) => p.name.toLowerCase().split(" ")[0] === said.split(" ")[0]);
    const when = MOMENTS.find((m) => m === v.when);
    const line = v.line.replace(/\s+/g, " ").trim().replace(/^["“]([^"“”]*)["”]$/, "$1").replace(/["“”]/g, "'").trim();
    if (!who || !when || !line || line.length > LINE_MOST || /[*[\]]/.test(line)) continue;
    if (!out.some((o) => o.line.toLowerCase() === line.toLowerCase())) out.push({ personId: who.personId, when, line });
  }
  return out.slice(0, STOCK_MOST);
}
