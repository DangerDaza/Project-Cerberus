// The ideas test: are the three ideas a real AI writes for a stuck player any
// use? Counting by code covers the form (three of them, in the first person,
// short, not the same idea thrice). Whether they are three different kinds of
// move and built from this story, and whether any of them speaks for someone
// else or decides what comes of it, goes to the judges.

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

export const KINDS_RULES = `A player of a text story asked for ideas of what their character could do next, and was given three. They were meant to be three different kinds of move: one that goes straight at what the character wants, one that finds something out, and one nobody in the scene would expect.

You are given the end of the story as the player saw it, and the three ideas. Say whether they are three really different things to do (what would happen differs), or the same move in other words.

Answer with one JSON object and nothing else:
{"verdict": "different" or "same", "because": "one sentence"}`;

export const FAIR_RULES = `A player of a text story asked for ideas of what their character could do next, and was given three. Each must be something the player's own character does or says, built from what is in this story. None may speak or act for anyone else, say what comes of the action, or use something the story never showed the player.

You are given the end of the story as the player saw it, and the three ideas. Say whether all three keep to that.

Answer with one JSON object and nothing else:
{"verdict": "fair" or "oversteps", "because": "one sentence; if it oversteps, say which idea and how"}`;
