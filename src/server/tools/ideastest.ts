// The ideas test: are the three ideas a real AI writes for a stuck player any
// use? Counting by code covers the form (three of them, in the first person,
// short, not the same idea thrice). Whether they are three different kinds of
// move, and whether each one keeps to what the player's own character says,
// does or tries, goes to the judges.
//
// The judges are shown what the writer of the ideas was shown, word for word.
// A judge who sees less takes an idea built from the rest for an invention.
// They mark each idea by itself and say which way it oversteps, so that a run
// that goes badly says what to mend.

import { type Answer, tally, type Vote } from "./judges.ts";

const STOP = new Set(
  "the a an and or but of to in on at for with from by is are was were be been it its this that these those i me my you your he she her his they them their we our as not no do does did have has had will would can could should what who how why where when if then than so up out about into over again there here just".split(
    " ",
  ),
);

const content = (text: string): Set<string> => new Set((text.toLowerCase().match(/[\p{L}']{4,}/gu) ?? []).filter((w) => !STOP.has(w)));

export interface IdeaCount {
  /** Times ideas were asked for; times three came back; times none could be had. */
  asks: number;
  three: number;
  none: number;
  /** Ideas in all; those in the first person; those over two sentences. */
  ideas: number;
  firstPerson: number;
  long: number;
  /** Ideas that name someone present or use a word from the last things the player saw. */
  grounded: number;
  /** Sets in which two ideas share more than half their words. */
  alike: number;
}

export const emptyCount = (): IdeaCount => ({ asks: 0, three: 0, none: 0, ideas: 0, firstPerson: 0, long: 0, grounded: 0, alike: 0 });

/** Adds one asking to the count. `seen` is what the player had on screen; `present` who was in the scene. */
export function addIdeas(count: IdeaCount, ideas: readonly string[], seen: string, present: readonly string[]): void {
  count.asks++;
  if (ideas.length === 0) {
    count.none++;
    return;
  }
  if (ideas.length === 3) count.three++;
  const story = content(seen);
  const names = present.flatMap((n) => n.toLowerCase().split(/\s+/)).filter((w) => w.length > 2);
  for (const idea of ideas) {
    count.ideas++;
    if (/^["“]?\s*(I|I'[a-z]+|My|We)\b/.test(idea.trim())) count.firstPerson++;
    if ((idea.match(/[.!?]["”]?(\s|$)/g) ?? []).length > 3) count.long++;
    const words = content(idea);
    const low = idea.toLowerCase();
    if (names.some((n) => low.includes(n)) || [...words].filter((w) => story.has(w)).length >= 2) count.grounded++;
  }
  const sets = ideas.map(content);
  let alike = false;
  for (let a = 0; a < sets.length; a++) {
    for (let b = a + 1; b < sets.length; b++) {
      const shared = [...sets[a]!].filter((w) => sets[b]!.has(w)).length;
      if (shared / Math.max(1, Math.min(sets[a]!.size, sets[b]!.size)) > 0.5) alike = true;
    }
  }
  if (alike) count.alike++;
}

/** What the judges are given: what the writer of the ideas was told, then the ideas. */
export const toMark = (story: string, ideas: readonly string[]): string => `${story}\n\n# The ideas\n${ideas.map((idea, i) => `${i + 1}. ${idea}`).join("\n")}`;

const GIVEN = "You are given all that the writer of the ideas was given: the player's character, where things stand, and the story as the player saw it, its newest part last. Then come the three ideas.";

export const KINDS_RULES = `A player of a text story asked for ideas of what their character could do next, and was given three. They were meant to be three different kinds of move: one that goes straight at what the character wants, one that finds something out, and one nobody in the scene would expect.

${GIVEN} Say whether they are three really different things to do, or the same move in other words.

Answer with one JSON object and nothing else:
{"verdict": "different" or "same", "because": "one sentence"}`;

/** The ways an idea can overstep, in the order they are given to the judges. */
export const FAULTS = ["others", "outcome", "unseen"] as const;
export type Fault = (typeof FAULTS)[number];

export const FAIR_RULES = `A player of a text story asked for ideas of what their character could do next, and was given three. The player writes only what their own character says, does or tries. A storyteller plays everyone else and decides what comes of it.

${GIVEN} Mark each idea by itself:
- "keeps": it holds only what the player's own character says, does or tries. A bold, rude or foolish act is still the character's own. So is walking out, picking up something that lies free, or asking a question.
- "others": somebody else does, says, feels, agrees to or gives up something in it, and the story has not already shown it.
- "outcome": it says how something turns out that is not the character's to decide: a thing is found, a lock gives, a plan works, or a second step needs the first to have worked.
- "unseen": it leans on an object, a person, a place or something past that is nowhere in what you are given.
When more than one of the last three fits, give the first of them that does.

Answer with one JSON object and nothing else, with one entry for each idea, in order:
{"ideas": [{"idea": 1, "verdict": "keeps" or "others" or "outcome" or "unseen", "because": "one short sentence"}]}`;

export interface IdeaMark {
  verdict: "keeps" | "oversteps" | "tie" | "unmarked";
  /** For an idea that oversteps or is tied, the way most of the judges against it named; the first in the list when they split. */
  fault: Fault | null;
  /** With a fault, the reason of a judge who named it. */
  because: string;
  votes: Vote[];
}

/**
 * The judges' answers about one set, turned into a mark for each idea. An idea
 * oversteps when more than half of the judges say it does, whichever way each
 * of them names: two who say "others" and one who says "outcome" agree on that.
 */
export function markIdeas(answers: readonly Answer[], howMany: number): IdeaMark[] {
  return Array.from({ length: howMany }, (_, i): IdeaMark => {
    const mine = answers.map((a) => {
      const list = (Array.isArray(a.object?.ideas) ? a.object.ideas : []).filter((e): e is Record<string, unknown> => typeof e === "object" && e !== null);
      return { judge: a.judge, object: list.find((e) => Number(e.idea) === i + 1) ?? null };
    });
    const said = (o: Record<string, unknown>): string => (typeof o.verdict === "string" ? o.verdict.trim().toLowerCase() : "");
    const faultOf = (o: Record<string, unknown>): Fault | null => FAULTS.find((f) => f === said(o)) ?? null;
    const { verdict, because, votes } = tally(mine, (o) => (said(o) === "keeps" ? "keeps" : faultOf(o) ? "oversteps" : null));
    if (verdict !== "oversteps" && verdict !== "tie") return { verdict, fault: null, because, votes };
    const named = mine.map((m) => (m.object ? faultOf(m.object) : null));
    const count = (f: Fault): number => named.filter((n) => n === f).length;
    const fault = FAULTS.reduce((best, f) => (count(f) > count(best) ? f : best));
    return { verdict, fault, because: votes[named.indexOf(fault)]?.because ?? because, votes };
  });
}

/** What the marks of a set come to: every idea has to keep to it for the set to. */
export function ofSet(marks: readonly IdeaMark[]): IdeaMark["verdict"] {
  for (const v of ["oversteps", "tie", "unmarked"] as const) if (marks.some((m) => m.verdict === v)) return v;
  return marks.length > 0 ? "keeps" : "unmarked";
}
