// What is written for a dungeon as the party goes in: how each room is told of as it is found, and the short things the
// party may say down there (docs/decisions.md Du8).
//
// One request writes all of it, and while they walk the app shows each piece at its own moment and asks nobody. Each
// piece belongs to one moment of this dungeon, so that a remark is about what is in front of them. The AI sees the whole
// plan for that, and is told what nobody can know yet at each moment. Nothing that is sealed is sent.

import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";
import type { Dungeon, DungeonRun } from "../../shared/dungeon.ts";

export const BANTER_RULES_LABEL = "The rules for what is told and said in a dungeon";

const LINE_MOST = 180;
const TELL_MOST = 900;
const STOCK_MOST = 100;

/** A moment down there by its name, what has just happened then, and how many lines are asked for it. */
export interface DungeonMoment {
  at: string;
  says: string;
  lines: number;
  /** A room that is told of at this moment. */
  room?: string;
}

/** Every moment of a dungeon that somebody may say something at, in the order the rooms stand in its plan. */
export function momentsOf(d: Dungeon, been?: Been): DungeonMoment[] {
  return [...(been ? [{ at: "back", lines: 2, says: `they were down here before, and come back down. It is as they left it. They have been in ${d.rooms.filter((r) => been.rooms.includes(r.id)).map((r) => r.name).join(", ")}.` }] : []), ...allMoments(d).filter((m) => !been || !isPast(m.at, been))];
}

/** What of a dungeon was done in earlier visits, as it has to do with what is still to be told. */
export type Been = Pick<DungeonRun, "told" | "rooms" | "used" | "open" | "met" | "noticed" | "sprung" | "safe">;

/** Whether a moment came already, and will not come again. */
function isPast(at: string, been: Been): boolean {
  const [what, id = ""] = at.split(":");
  const gone: Record<string, readonly string[]> = { room: been.told, use: been.used, lock: been.open, trap: [...been.noticed, ...been.sprung], sprung: [...been.sprung, ...been.safe] };
  return gone[what!]?.includes(id) ?? false;
}

function allMoments(d: Dungeon): DungeonMoment[] {
  const inside = (r: Dungeon["rooms"][number], s: { x: number; y: number }): boolean => s.x >= r.x && s.x < r.x + r.w && s.y >= r.y && s.y < r.y + r.h;
  const rooms = d.rooms.flatMap((r): DungeonMoment[] => {
    const here = d.things.filter((t) => inside(r, t));
    const foes = d.foes.find((f) => f.room === r.id);
    return [
      { at: `room:${r.id}`, room: r.id, lines: 2, says: `they come into ${r.name}. ${r.found}${here.length > 0 ? ` To be seen in it: ${here.map((t) => t.name).join(", ")}.` : ""}` },
      ...here.flatMap((t): DungeonMoment[] => (t.act ? [{ at: `use:${t.id}`, lines: 1, says: `${t.name} was looked at. ${t.act.tells}` }] : [])),
      ...(foes ? [{ at: `won:${r.id}`, lines: 2, says: `a fight in ${r.name} is over, and they won it. This is how it began: ${foes.comes}` }] : []),
      { at: `walk:${r.id}`, lines: 2, says: `they have been in ${r.name} and are walking on. What they saw there is on their minds, and what may be waiting further in.` },
    ];
  });
  return [
    ...rooms,
    ...d.traps.flatMap((t): DungeonMoment[] => [
      { at: `trap:${t.id}`, lines: 1, says: `they have seen a trap before it went off. ${t.seen}` },
      { at: `sprung:${t.id}`, lines: 1, says: `a trap has just gone off, and it may have hurt somebody. ${t.springs}` },
    ]),
    ...d.doors.flatMap((x): DungeonMoment[] => (x.needs ? [{ at: `lock:${x.id}`, lines: 2, says: `${x.name} does not open. ${x.shut ?? "It is locked."}` }] : [])),
    { at: "fled", lines: 2, says: "they ran from a fight and are back at the foot of the stairs, and what they ran from is still down there" },
    { at: "down", lines: 2, says: "a fight is over, and one of them cannot get up and has to be carried" },
  ];
}

export const BANTER_RULES = `A party is about to walk through a dungeon in a story. You are the story's narrator. You write beforehand how each room is told of as they find it, and the short things they say to each other on the way. You are given every moment of it. Each piece you write is shown at its own moment and at no other.

How a room is told of:

- 40 to 75 words of the story, in the same person and tense as the story so far, in its style.
- What they see, hear and smell as they come in. Everything you are told of the room is in it, and you may add what it is made of, its air, its light and its sounds. Add no door, no thing that could be used or taken, no creature and no person.
- Nobody of the party speaks, acts or thinks in it, and it does not say what the player's character feels or does.
- Something may be wrong with a room. Never say that somebody is waiting in it.

What they say:

- Each line is about what is in front of them at that moment: this room, this thing, what has just happened, or what might still be down there and why they think so. It should make no sense anywhere else. A line that could be said in any dungeon is a catchphrase. Do not write it.
- One or two short sentences, at most 22 words, and only what is said out loud. No actions, no quotation marks, no name in front.
- Two lines for one moment are by two different people where there are two, and the second adds something or answers the first.
- Each person notices what somebody like them would notice, and sounds like themself and like nobody else. Who they are shows in what they see and how they put it, not in talk about themself.
- What they must or cannot do for now holds in every line. Show it in what they say, and never name it.
- Share the lines out evenly.

What nobody knows yet:

- At each moment they know what is written beside that moment, and nothing of any other room, thing or fight. They may guess, and a guess may be wrong. Never let a line or a room give away what is somewhere else, or what is found by looking closer.

Go through the moments in the order you are given them. For a room, write first how it is told of and then its lines. Answer with JSON and nothing else:

{"parts": [{"at": "room:name", "tell": "how the room is told of"}, {"at": "room:name", "who": "their name", "line": "what they say"}]}`;

export interface BanterAsk {
  /** The player's character. */
  name: string;
  party: readonly { personId: number; name: string; who: string; voice: string; samples: string; want: string; refuses: string }[];
  /** What they must and cannot do for now. Empty when nothing is so. */
  conditions: string;
  d: Dungeon;
  /** They were down there before. */
  been?: Been;
  /** How the world's stories are written. */
  style: string;
  /** The end of the story so far. */
  lately: readonly string[];
}

export interface BanterLine {
  personId: number;
  /** The moment it is for, by its name. */
  at: string;
  line: string;
}
/** What was written for one visit. */
export interface Stock {
  /** How a room is told of, by the room. */
  tells: Record<string, string>;
  lines: BanterLine[];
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
    `# The party\nThe player's character is ${q.name}. Write no lines for them.\n\n${people.join("\n\n") || "Nobody else came along, so write no lines at all, and only how the rooms are told of."}`,
    q.conditions.trim(),
    q.style.trim() ? `# How the story is written\n${clip(q.style, 1500)}` : "",
    `# Where they are going\n${q.d.name}. ${q.d.about}`,
    q.lately.length > 0 ? `# The story just before, newest last\n${q.lately.map((l) => clip(l, 1200)).join("\n\n")}` : "",
    `# The moments\n${momentsOf(q.d, q.been)
      .filter((m) => m.room || people.length > 0)
      .map((m) => `${m.at} (${[m.room && "told of", people.length > 0 && `${m.lines} ${m.lines === 1 ? "line" : "lines"}`].filter(Boolean).join(", ")}): ${m.says}`)
      .join("\n")}`,
    "Write it.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: BANTER_RULES_LABEL, text: edited("dungeonStock", BANTER_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The party", text }] }] };
}

/** What can be used of an answer, or of as much of it as has come. What nobody of the party says, or is for no moment, or says nothing new, is left out. */
export function readBanter(answer: string, q: Pick<BanterAsk, "party" | "d" | "been">): Stock {
  const out: Stock = { tells: {}, lines: [] };
  const moments = new Map(momentsOf(q.d, q.been).map((m) => [m.at, m]));
  const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();
  // Each piece by itself: an answer that was cut off still gives all it got to.
  for (const [raw] of answer.matchAll(/\{[^{}]*\}/g)) {
    let v: { at?: unknown; tell?: unknown; who?: unknown; line?: unknown };
    try {
      v = JSON.parse(raw) as typeof v;
    } catch {
      continue;
    }
    const m = typeof v.at === "string" ? moments.get(v.at.trim()) : undefined;
    if (!m) continue;
    if (m.room && typeof v.tell === "string") {
      const tell = tidy(v.tell);
      if (tell && tell.length <= TELL_MOST) out.tells[m.room] ??= tell;
    }
    if (typeof v.who !== "string" || typeof v.line !== "string") continue;
    const said = v.who.trim().toLowerCase();
    const who = q.party.find((p) => p.name.toLowerCase() === said) ?? q.party.find((p) => p.name.toLowerCase().split(" ")[0] === said.split(" ")[0]);
    const line = tidy(v.line).replace(/^["“]([^"“”]*)["”]$/, "$1").replace(/["“”]/g, "'").trim();
    if (!who || !line || line.length > LINE_MOST || /[*[\]]/.test(line) || out.lines.length >= STOCK_MOST) continue;
    if (!out.lines.some((o) => o.line.toLowerCase() === line.toLowerCase())) out.lines.push({ personId: who.personId, at: m.at, line });
  }
  return out;
}
