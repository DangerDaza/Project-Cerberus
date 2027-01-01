// The truth file: one mystery in a story, with its answer settled first.
//
// Given a mystery with no answer, a narrator settles on whatever thing was
// looked at last and builds everything round it. So the answer is written
// before the story goes looking, as something one person did and hides, and
// the clues are written from the answer. That is a hidden thing like any
// other (covers.ts): the narrator is never told the answer, it is given what
// the person says and a clue where the story is, and the keeper sees what was
// found and when the truth is out. What this adds is the thinking up, the
// check by a second reader, and two blocks for the narrator: everything that
// is not a clue is scenery, and what a head made up stays true.
//
// All of it is sealed. Nothing here goes to the prompt log, and a failure
// says nothing of what was thought up.

import type { ClueCard, ClueInput, Cover, CoverCard, CoverInput } from "../../shared/rules.ts";
import { MAX_CLUES, MAX_COVERS } from "../../shared/rules.ts";
import type { MysteryView } from "../../shared/truth.ts";
import type { Person, Place } from "../../shared/types.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { words } from "../memory/words.ts";
import { checkClues, checkCovers, tooLong, listCovers, setCovers, type CoverState } from "./covers.ts";
import { madeTrue } from "./heads.ts";

const MYSTERY = "mystery";

interface MysteryBody {
  question: string;
  /** The player asked to be told. */
  told?: boolean;
}

export const getTruth = (app: AppDb): boolean => app.getSetting<boolean>("truth.on", false) === true;
export const setTruth = (app: AppDb, on: boolean): void => app.setSetting("truth.on", on);

export interface MysteryCard {
  question: string;
  personId: number;
  cover: CoverCard;
  clues: ClueInput[];
}

// ---- the one a story has ------------------------------------------------------------

interface Held {
  id: number;
  body: MysteryBody;
  cover: CoverState;
}

/** The mystery of a story, with everything hidden about it. Never for a screen. */
function heldIn(world: WorldDb, storyId: number): Held | null {
  const entry = world.rules.all.list<MysteryBody>(MYSTERY, { storyId }).at(-1);
  if (!entry || entry.refId === null) return null;
  const cover = listCovers(world.rules.all, { includeOut: true }).find((c) => c.id === entry.refId);
  return cover ? { id: entry.id, body: entry.body, cover } : null;
}

/** Whether a hidden thing is the answer to some story's mystery. */
export const isMystery = (world: WorldDb, coverId: number): boolean => world.rules.all.list(MYSTERY, { refId: coverId }).length > 0;

/** What people hide, as one story has it: the answer to another story's mystery is no part of this one. */
export function inStory<T extends { id: number }>(world: WorldDb, storyId: number, covers: readonly T[]): T[] {
  const elsewhere = new Set(world.rules.all.list(MYSTERY).flatMap((e) => (e.storyId !== storyId && e.refId !== null ? [e.refId] : [])));
  return covers.filter((c) => !elsewhere.has(c.id));
}

/** What the player may see of it. */
export function mysteryView(world: WorldDb, storyId: number): MysteryView | null {
  const held = heldIn(world, storyId);
  if (!held) return null;
  const { cover, body } = held;
  const solved = cover.out !== null;
  return {
    question: body.question,
    found: cover.clues.flatMap((c) => (c.found ? [{ what: c.what, quote: c.found.quote, at: c.found.at }] : [])).sort((a, b) => a.at.localeCompare(b.at)),
    answer: solved || body.told ? { who: world.getPerson(cover.personId)?.name ?? "", truth: cover.truth, because: cover.because } : null,
    solved,
  };
}

/** Puts a mystery into a story, in place of the one it had. */
export function putMystery(world: WorldDb, storyId: number, card: MysteryCard): void {
  removeMystery(world, storyId);
  const before = listCovers(world.rules.all, { personId: card.personId, includeOut: true }).filter((c) => c.sealed && !c.minor);
  const keep = before.map((c): CoverInput => ({ id: c.id, ...cardOf(c) }));
  const after = setCovers(world, card.personId, [...keep, { ...card.cover, clues: card.clues }], before[0]?.skill ?? "ordinary", { byHand: false });
  const made = after.find((c) => !before.some((b) => b.id === c.id))!;
  world.rules.all.add({ kind: MYSTERY, storyId, refId: made.id, sealed: true, body: { question: card.question } satisfies MysteryBody });
}

const cardOf = (c: Cover): CoverCard => ({ matter: c.matter, truth: c.truth, because: c.because, story: c.story, admits: c.admits, ...(c.does ? { does: c.does } : {}), ...(c.orElse ? { orElse: c.orElse } : {}) });

/** Takes it out of the story with its answer, its clues and everything noted about them. */
export function removeMystery(world: WorldDb, storyId: number): void {
  const all = world.rules.all;
  for (const e of all.list<MysteryBody>(MYSTERY, { storyId })) {
    if (e.refId !== null) {
      for (const c of all.list(CLUE, { refId: e.refId })) all.remove(c.id);
      for (const c of all.list<{ of?: number }>("cover")) if (c.body.of === e.refId) all.remove(c.id);
      all.remove(e.refId);
    }
    all.remove(e.id);
  }
}
const CLUE = "clue";

/** The player asked for the answer. The story goes on as it was. */
export function tellMystery(world: WorldDb, storyId: number): void {
  const held = heldIn(world, storyId);
  if (held) world.rules.all.setBody(held.id, { ...held.body, told: true } satisfies MysteryBody);
}

// ---- what the narrator is told --------------------------------------------------------

/** How many things a head made up are kept in front of the narrator. */
export const MADE_KEPT = 12;

/**
 * Two blocks for one reply, both safe to show: the question, which the player
 * was given, with what to do about everything that is no clue; and what was
 * made up by a head and has been told.
 */
export function truthLines(world: WorldDb, storyId: number): string {
  const held = heldIn(world, storyId);
  const made = madeTrue(world, storyId).slice(-MADE_KEPT);
  const blocks: string[] = [];
  if (held && held.cover.out === null) {
    blocks.push(`<question>
The player's character is trying to find out: ${held.body.question}
It has one answer. Somebody did something for a reason of their own, and you are not told who or why. Whatever bears on it is given to you in <here>, and nothing else does.
- Everything else the player's character looks at, picks up or asks about is what it seems to be. Describe it in a plain sentence and go on. Give it no odd mark, no missing piece and no meaning, and never bring it up again as if it mattered.
- When they search and <here> gives nothing that can be found there, they find nothing of use. Say so.
- Nobody offers a theory of their own that you would have to make true. People who are asked say what they saw, what they think of one another, and what <says> gives them.
- Never answer the question, and never say that it can't be answered.
</question>`);
  }
  if (made.length > 0) blocks.push(`<so>\nThese happened earlier in this story and are still so. Keep to them, and bring none of them up for its own sake:\n${made.map((m) => `- ${m}`).join("\n")}\n</so>`);
  return blocks.join("\n\n");
}

// ---- thinking one up ------------------------------------------------------------------

export const MYSTERY_RULES_LABEL = "The rules for a mystery";

// The example is in no world that ships with the app and in no test story.
export const MYSTERY_RULES = `You plan one mystery for a long-running story in a world you are given. The player will look for the answer over many scenes. A storyteller writes the story and is never told the answer, so everything has to be settled here, by you, now.

Start with the answer and work backwards.
1. The answer is about a person: one of the people listed, who did something for a reason of their own, and hides it. A motive, a secret, a betrayal. Never an object, a curse or a coincidence. Objects only ever point at people.
2. It is ordinary enough to have happened. They had a reason, the means and the chance, and hiding it is what somebody in their place would do. Nobody in it acts strangely just so that there is something to find.
3. It is complete. Say who, what, when, how and why. Nothing is left as "unknown" or "she won't say why".
4. It fits all you are given: who these people are, what they want, where things are, and everything that has already happened. Contradict nothing. Bring in nobody new.
5. Then the clues, each something the answer left behind. Each is one plain thing that can be seen, found or heard, in a place from the list or with a person from the list, and each but the last has an ordinary explanation that somebody would believe. Together they point at the person. No clue is there to mislead.

Give these:
- "question": what there is to find out, in one plain sentence the player may read: what happened or is wrong, as anyone there could know it. It names nobody as guilty and gives nothing away.
- "person": the name of the one who hides it, exactly as listed. Never the player's character.
- "matter": what they get asked about, in a few words that give nothing away: "where she was on the night of the fire".
- "truth": what is really so, in at most three plain sentences and 90 words.
- "because": what it would cost them if it came out.
- "story": what they answer when asked about the matter. One or two sentences, an ordinary answer that could be true.
- "admits": the harmless part they own up to when it can be checked on the spot, or "".
- "does": what they do once it is out, written as done and not as tried: "He burns the boathouse down with the ledgers inside", never "He plans to" or "He tries to".
- Every value but "truth" stays under 35 words.
- "clues": four to six of {"what","where","innocent","comes","proof"}. "what" says what is seen and nothing of what it means. "where" is a place or a person from the lists, with the spot if it helps. "innocent" is the ordinary explanation. Exactly one has "comes": true: it reaches the player's character by itself, early, and is how they first hear that something is wrong; its "where" says who tells them or where they see it. Exactly one, the last, has "proof": true and "innocent": "": whoever finds it knows. The others have both as false.

An example of the size and kind, for another world: a ferryman's strongbox was emptied by his own daughter, who owed her husband's debt and was ashamed to ask; her boots were wet on a dry morning, a pawn ticket is in her sewing box, and the lender's receipt, in her name, is behind the clock.

One JSON object and nothing else, with the names above:
{"question":"...","person":"...","matter":"...","truth":"...","because":"...","story":"...","admits":"","does":"...","clues":[{"what":"...","where":"...","innocent":"...","comes":true,"proof":false}]}`;

export const MYSTERY_CHECK_LABEL = "The rules for checking a mystery";

export const MYSTERY_CHECK = `You check the plan of a mystery before it goes into a story. You did not write it, and you are not asked to improve it. Plans like this often sound deep and fall apart when questioned. Ask all eight, of everyone in it and not only the one who hides something:

1. Is the truth fully settled? "He won't say why" fails unless the plan says why.
2. Why would each person in it do what they did? "Because it is sad" or "because the story needs it" fails.
3. Does it keep to how this world works, as its description and its people show it? If the world goes by the rules of a game, would those rules allow it, and would one ordinary spell or ability settle the whole question at once?
4. Would it hold up in this world as a place to live? Who pays them, where things come from, who would believe them.
5. Do the facts agree with each other? Was everyone able to be where the plan puts them, and does every clue follow from the truth?
6. Can it be told in two plain sentences without a new question coming up?
7. Is there an obvious, simpler thing they would have done instead?
8. Does it agree with everything that has already happened in the story and everything listed about its people and places?

Then say of each fault how much it weighs:
- "breaks": somebody who has found every clue and heard the answer would say that it can't have happened, that it isn't fair, or that it goes against something already told. The plan can't be used as it is.
- "small": a player would not stop at it, or one plain sentence in the story would settle it. What the plan leaves unsaid and has an ordinary answer is small. So is a person who could have been cleverer: people do foolish things when they are afraid.
Nothing made up is without small faults, and most plans that reach you can be used. Whether it is exciting is not asked.

One JSON object and nothing else. "fails" holds the number of each question with a fault, its weight, and in a sentence what is wrong and what would mend it, or is empty:
{"fails":[{"question":2,"weight":"small","why":"..."}]}`;

export interface MysteryAsk {
  world: { name: string; premise: string; byRules: boolean };
  playerName: string;
  people: Person[];
  /** Whom it can be about: no character a player plays, and nobody who hides as much as a person may. */
  free: Person[];
  places: Place[];
  /** What is on record, newest last. */
  known: string[];
  /** The newest of the story, as it was told. */
  story: string;
  /** What the player would like it to be about, or "". */
  wish: string;
}

/** What a mystery may be built from, out of the world and the story as they stand. */
export function mysteryAsk(world: WorldDb, storyId: number, byRules: boolean, wish: string): MysteryAsk {
  const input = world.getWorldInput();
  const people = world.listPeople();
  const story = world.getStory(storyId)!;
  const hides = (id: number): number => listCovers(world.rules.all, { personId: id, includeOut: true }).filter((c) => c.sealed && !c.minor).length;
  return {
    world: { name: input.name, premise: input.premise, byRules },
    playerName: people.find((p) => p.id === story.player_id)?.name ?? "",
    people,
    free: people.filter((p) => p.role === "cast" && hides(p.id) < MAX_COVERS),
    places: world.listPlaces(),
    known: world.memory
      .listFacts({ storyId })
      .filter((f) => f.live && !f.removed && !f.ended)
      .slice(-80)
      .map((f) => f.text),
    story: world
      .listMessages(storyId)
      .filter((m) => (m.role === "player" || m.role === "narrator") && m.text.trim())
      .slice(-8)
      .map((m) => m.text.trim())
      .join("\n\n"),
    wish,
  };
}

function settingOf(ask: MysteryAsk): string {
  const who = (p: Person): string => [`- ${p.name}${p.name === ask.playerName ? " (the player's character)" : ""}: ${p.summary.trim()}`, p.want.trim() && `  Wants: ${p.want.trim()}`, p.refuses.trim() && `  Never does: ${p.refuses.trim()}`, p.notes.trim() && `  ${p.notes.trim().replace(/\s+/g, " ").slice(0, 500)}`].filter(Boolean).join("\n");
  return [
    `# The world: ${ask.world.name}\n${ask.world.premise.trim() || "Nothing more is said of it."}${ask.world.byRules ? "\nIt goes by the fifth edition rules of Dungeons & Dragons." : ""}`,
    `# Its people\n${ask.people.map(who).join("\n")}`,
    `# Its places\n${ask.places.map((p) => `- ${p.name}: ${p.description.trim().replace(/\s+/g, " ").slice(0, 300)}`).join("\n") || "None are listed."}`,
    `# What has already happened\n${ask.known.map((k) => `- ${k}`).join("\n") || "Nothing is on record."}`,
    `# The newest of the story\n${ask.story || "It has not begun."}`,
  ].join("\n\n");
}

export function buildMysteryPrompt(ask: MysteryAsk, refused: readonly string[] = [], before = ""): Prompt {
  const text = [
    settingOf(ask),
    `# Whom it can be about\n${ask.free.map((p) => `- ${p.name}`).join("\n")}`,
    ask.wish.trim() && `# What the player would like\n${ask.wish.trim()}`,
    refused.length > 0 && `# Your plan so far\n${before.trim() || "It could not be read."}`,
    refused.length > 0 && `# What is wrong with it\n${refused.map((r) => `- ${r}`).join("\n")}`,
    refused.length > 0 ? "Mend the plan. Change what it takes to put every one of these right, see that the truth and all the clues still agree afterwards, and keep the rest. If one can't be put right, take another person or another deed. Give the whole plan again, in the same form." : "Write the plan.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: MYSTERY_RULES_LABEL, text: edited("mystery", MYSTERY_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The world", text }] }] };
}

export function buildMysteryCheck(ask: MysteryAsk, card: MysteryCard): Prompt {
  const name = ask.people.find((p) => p.id === card.personId)?.name ?? "";
  const plan = [
    `What there is to find out: ${card.question}`,
    `Who hides it: ${name}`,
    `What is really so: ${card.cover.truth}`,
    `What it would cost them: ${card.cover.because || "not said"}`,
    `What they answer: ${card.cover.story}`,
    card.cover.admits && `What they own up to: ${card.cover.admits}`,
    card.cover.does && `What they do once it is out: ${card.cover.does}`,
    `What can be found:\n${card.clues.map((c) => `- ${c.where}: ${c.what}${c.proof ? " (this settles it)" : ` (explained as: ${c.innocent})`}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    system: [{ label: MYSTERY_CHECK_LABEL, text: edited("mysteryCheck", MYSTERY_CHECK), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The plan", text: `${settingOf(ask)}\n\n# The plan\n${plan}` }] }],
  };
}

function objectIn(answer: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
    return typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const nameKey = (text: string): string => text.toLowerCase().replace(/\s+/g, " ").trim();

/** The plan out of an answer, or why it can't be used. Everything code can check is checked here. */
export function readMystery(answer: string, ask: MysteryAsk): MysteryCard | { why: string } {
  const o = objectIn(answer);
  if (!o) return { why: "It could not be read." };
  const person = ask.free.find((p) => nameKey(p.name) === nameKey(String(o.person ?? "")));
  if (!person) return { why: "It was about somebody who is not on the list." };
  const question = typeof o.question === "string" ? o.question.replace(/\s+/g, " ").trim().slice(0, 240) : "";
  if (!question) return { why: "It had no question." };
  const long = tooLong(o, Array.isArray(o.clues) ? (o.clues as Record<string, unknown>[]) : []);
  if (long) return { why: long };
  let cover: CoverInput;
  let clues: ClueInput[];
  try {
    [cover] = checkCovers([{ matter: o.matter, truth: o.truth, because: o.because, story: o.story, admits: o.admits, does: o.does } as CoverInput]) as [CoverInput];
    clues = checkClues((Array.isArray(o.clues) ? o.clues.slice(0, MAX_CLUES) : []) as ClueInput[]);
  } catch (err) {
    return { why: err instanceof Error ? err.message : "It could not be used." };
  }
  if (clues.length < 4) return { why: "It had fewer than four clues." };
  if (clues.filter((c) => c.proof).length !== 1) return { why: "It needs exactly one clue that settles it." };
  const coming = clues.filter((c) => c.comes === true);
  if (coming.length !== 1 || coming[0]!.proof) return { why: "It needs exactly one clue that comes by itself, and not the one that settles it." };
  // A clue nobody can reach is no clue: each has to be at a place or with a person of this world.
  const known = [...ask.places.map((p) => p.name), ...ask.people.map((p) => p.name)].map((n) => new Set(words(n)));
  const reached = (c: ClueCard): boolean => {
    const at = new Set(words(c.where));
    return known.some((n) => n.size > 0 && [...n].some((w) => at.has(w)));
  };
  const lost = clues.find((c) => c.comes !== true && !reached(c));
  if (lost) return { why: `One clue was nowhere the story can go: "${lost.where}".` };
  const gone = new Set(words(person.name));
  if (words(question).some((w) => gone.has(w))) return { why: "Its question named the person who hides it." };
  return { question, personId: person.id, cover, clues };
}

/** What the second reader had against it: what breaks the plan, and what does not. Null when the answer can't be read. */
export function readMysteryCheck(answer: string): { breaks: string[]; small: string[] } | null {
  const o = objectIn(answer);
  if (!o || !Array.isArray(o.fails)) return null;
  const said = { breaks: [] as string[], small: [] as string[] };
  for (const f of o.fails as ({ why?: unknown; weight?: unknown } | null)[]) {
    if (typeof f?.why !== "string" || !f.why.trim()) continue;
    // One that gives no weight is taken at its worst.
    said[f.weight === "small" ? "small" : "breaks"].push(f.why.replace(/\s+/g, " ").trim().slice(0, 400));
  }
  return said;
}
