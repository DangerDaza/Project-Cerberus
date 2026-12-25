// Fresh material: each person's own ways of showing a kind of moment, and
// dealing out the one they have used least lately.
//
// Asked to show that someone is uneasy, an AI reaches for the same handful of
// gestures whoever the person is. Forbidding them only brings their cousins.
// So the narrator is not forbidden anything: it is handed something specific
// to work from. Each person has a small stock of things only they would do,
// written once from their card, a few for each kind of moment. Before a reply
// the app deals one for each kind, the one that has waited longest, and after
// the reply it looks at what was used.
//
// Three rules hold in here:
//
//   1. Code deals; no AI decides what is fresh. The stock is written once by
//      an AI and can be read and changed like anything else on a person.
//   2. Nothing sealed goes into a stock: it is written from the same card the
//      narrator is shown, and nothing else.
//   3. A way that was offered and not used stays on offer for a while. It is
//      put to the back only when the story used it, or after it was passed
//      over a few times.
//
// Everything here is plain code. The asking is in freshening.ts.

import type { Person } from "../../shared/types.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";
import { wordsIn } from "./worn.ts";

/** The kinds of moment a stock covers, with the words the narrator is given for each. */
export const MOMENTS = [
  { id: "uneasy", says: "uneasy or on edge" },
  { id: "angry", says: "angry or crossed" },
  { id: "pleased", says: "pleased or relieved" },
  { id: "thinking", says: "thinking something over" },
  { id: "hiding", says: "holding something back" },
  { id: "warm", says: "warm toward someone" },
] as const;
export type MomentId = (typeof MOMENTS)[number]["id"];

/** How many ways a person has for each kind of moment. */
export const WAYS_EACH = 4;
/** The longest a way may be. */
export const MAX_WAY = 140;
/** How many times a way is offered unused before it goes to the back. */
export const OFFERS = 3;
/** How many people are dealt for in one reply. */
export const DEALT_PEOPLE = 4;

export interface Way {
  text: string;
  /** A count that rises each time it is put to the back: the lowest is dealt next. */
  back: number;
  /** How many times it has been offered since it was last put to the back. */
  offered: number;
}

export type Stock = Record<MomentId, Way[]>;

export const emptyStock = (): Stock => ({ uneasy: [], angry: [], pleased: [], thinking: [], hiding: [], warm: [] });

/** A stock read back from where it is kept. Anything that is not one comes back as null. */
export function readStock(raw: string): Stock | null {
  if (!raw.trim()) return null;
  try {
    const from = JSON.parse(raw) as Record<string, unknown>;
    const out = emptyStock();
    let any = false;
    for (const m of MOMENTS) {
      const list = from[m.id];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const w = item as Partial<Way>;
        if (typeof w?.text !== "string" || !w.text.trim()) continue;
        out[m.id].push({ text: w.text.trim().slice(0, MAX_WAY), back: Number.isFinite(w.back) ? Number(w.back) : 0, offered: Number.isFinite(w.offered) ? Number(w.offered) : 0 });
        any = true;
      }
    }
    return any ? out : null;
  } catch {
    return null;
  }
}

/** The way that is dealt next for one kind of moment: the one put back longest ago, the first written among equals. */
export function nextWay(ways: readonly Way[]): Way | null {
  let best: Way | null = null;
  for (const w of ways) if (!best || w.back < best.back) best = w;
  return best;
}

export interface Dealt {
  personId: number;
  name: string;
  ways: { moment: MomentId; text: string }[];
}

/** One way for each kind of moment, for each person who has a stock. Changes nothing. */
export function deal(people: readonly { id: number; name: string; stock: Stock | null }[]): Dealt[] {
  const out: Dealt[] = [];
  for (const p of people) {
    if (!p.stock || out.length >= DEALT_PEOPLE) continue;
    const ways: Dealt["ways"] = [];
    for (const m of MOMENTS) {
      const w = nextWay(p.stock[m.id]);
      if (w) ways.push({ moment: m.id, text: w.text });
    }
    if (ways.length > 0) out.push({ personId: p.id, name: p.name, ways });
  }
  return out;
}

/** What the narrator is given for one reply. Empty when nothing was dealt. */
export function freshPart(dealt: readonly Dealt[]): string {
  if (dealt.length === 0) return "";
  const says = (id: MomentId): string => MOMENTS.find((m) => m.id === id)!.says;
  const lines = dealt.map((d) => `${d.name}\n${d.ways.map((w) => `- ${says(w.moment)}: ${w.text}`).join("\n")}`);
  return (
    "<fresh>\n" +
    "Things these people do that nobody else would, one for each kind of moment. When one of these moments comes for one of them in this reply, show it through the thing given here, in your own words and fitted to what is happening, in place of a gesture anyone might make. Use at most one for each person. When no such moment comes, use none: never bend the scene to fit one in.\n\n" +
    lines.join("\n\n") +
    "\n</fresh>"
  );
}

const SMALL = new Set("their there these those which while where about after before again other under would could should hands hand looks look turns turn takes take makes make".split(" "));

/** The words of a way that would show it was used: the longer, rarer ones. */
function marks(text: string): string[] {
  return [...new Set(wordsIn(text).filter((w) => w.length >= 5 && !SMALL.has(w)))];
}

/** Whether a reply made use of a way: two of its telling words, or its only one, stand in the reply. Loose on purpose; a miss only keeps the way on offer. */
export function used(way: string, reply: string): boolean {
  const need = marks(way);
  if (need.length === 0) return false;
  const have = new Set(wordsIn(reply).map((w) => w.slice(0, 5)));
  const hits = need.filter((w) => have.has(w.slice(0, 5))).length;
  return hits >= Math.min(2, need.length);
}

/**
 * A stock after a reply: each way that was dealt and used goes to the back,
 * and so does one that has now been offered and passed over a few times.
 * Comes back as a new stock; the one given is not changed.
 */
export function afterReply(stock: Stock, dealt: Dealt["ways"], reply: string): Stock {
  const out = emptyStock();
  for (const m of MOMENTS) {
    const ways = stock[m.id].map((w) => ({ ...w }));
    const offered = dealt.find((d) => d.moment === m.id);
    const way = offered ? ways.find((w) => w.text === offered.text) : undefined;
    if (way) {
      const last = Math.max(0, ...ways.map((w) => w.back));
      if (used(way.text, reply) || way.offered + 1 >= OFFERS) {
        way.back = last + 1;
        way.offered = 0;
      } else way.offered += 1;
    }
    out[m.id] = ways;
  }
  return out;
}

// ---- having one written ------------------------------------------------------------

export const STOCK_RULES_LABEL = "The rules for a person's own ways";

export const STOCK_RULES = `You are helping a narrator show the people in a story as themselves. You are given one person's card. For each kind of moment listed, write ${WAYS_EACH} things this person does at such a moment that nobody else in the story would do.

Each one is a single plain sentence of at most twenty words, in the present tense, starting with what they do, without their name. It is something a person in the room could see or hear. It comes out of who they are: their trade, their body, what they wear and carry, where they are from, a habit their card gives or plainly allows. Two people with different cards must never get the same thing.

Leave out what anyone might do. A sigh, a breath let out or held, a jaw, a swallow, a shrug, a smirk, a raised eyebrow, narrowed eyes, a look away, a pause, a silence, fingers tapping, a hand through hair, crossed arms: none of these, and nothing like them. If the sentence would fit a stranger, it is not theirs.

Do not write what they say, only what they do. Do not use anything the card does not give or plainly allow, and nothing about what they hide.

Answer with one JSON object and nothing else, with these keys, each a list of ${WAYS_EACH} sentences:
{"uneasy": [], "angry": [], "pleased": [], "thinking": [], "hiding": [], "warm": []}

The moments: "uneasy" is uneasy or on edge. "angry" is angry or crossed. "pleased" is pleased or relieved. "thinking" is thinking something over. "hiding" is holding something back. "warm" is warm toward someone.`;

/** What the AI is asked, for one person. Only what the narrator's own card of them holds. */
export function buildStockPrompt(p: Pick<Person, "name" | "summary" | "look" | "voice" | "sampleLines" | "want" | "refuses" | "notes">): Prompt {
  const card = [
    `Name: ${p.name}`,
    p.summary.trim() && `Who: ${p.summary.trim()}`,
    p.look.trim() && `Look: ${p.look.trim()}`,
    p.voice.trim() && `Voice: ${p.voice.trim()}`,
    p.want.trim() && `Wants: ${p.want.trim()}`,
    p.refuses.trim() && `Will not: ${p.refuses.trim()}`,
    p.notes.trim() && `More: ${p.notes.trim().slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    system: [{ label: STOCK_RULES_LABEL, text: edited("stock", STOCK_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The person", text: `# The person\n${card}\n\nWrite their ways.` }] }],
  };
}

/** A stock out of an answer. Null when fewer than half the kinds of moment came back with anything. */
export function readStockAnswer(answer: string): Stock | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const out = emptyStock();
  let kinds = 0;
  for (const m of MOMENTS) {
    const list = raw[m.id];
    if (!Array.isArray(list)) continue;
    for (const v of list) {
      if (typeof v !== "string" || out[m.id].length >= WAYS_EACH) continue;
      let text = v
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[-•\d.)\s]+/, "");
      if (text.length > MAX_WAY) text = `${text.slice(0, MAX_WAY - 1).trimEnd()}…`;
      if (text && !out[m.id].some((w) => w.text.toLowerCase() === text.toLowerCase())) out[m.id].push({ text, back: 0, offered: 0 });
    }
    if (out[m.id].length > 0) kinds++;
  }
  return kinds * 2 >= MOMENTS.length ? out : null;
}
