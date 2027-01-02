// The Atlas of a world: every page that tells what is in the world, or what
// has become of it, as the chapters of one book. This is the one list of them.
// The Atlas's own page, the words down the left and the search all read it, so
// a page that is added here has its place in all three.
//
// A chapter of the world is the same whichever story you come from. A chapter
// of a story is about one story, and from the world's own pages it leads to
// the story played last.

import type { AppState } from "../../shared/types.ts";
import type { StorySection, WorldSection } from "../App.tsx";

export type Chapter = {
  word: string;
  /** What is in it, in one plain line. */
  about: string;
  /** Other words a player may look for it by. */
  also?: string;
  /** Left out while this is switched off, so that nobody who never asked for it meets it. */
  when?: (app: AppState) => boolean;
} & ({ of: "world"; id: WorldSection } | { of: "story"; id: StorySection });

export interface ChapterGroup {
  id: string;
  name: string;
  chapters: Chapter[];
}

export const ATLAS: ChapterGroup[] = [
  {
    id: "folk",
    name: "Characters and places",
    chapters: [
      { of: "world", id: "people", word: "Characters", about: "Everyone in this world: who they are, how they talk, what they can do.", also: "people cast portraits sheet NPC" },
      { of: "world", id: "places", word: "Places", about: "Where things happen, and what happened there.", also: "locations towns map" },
      { of: "world", id: "web", word: "Relationships", about: "Who is tied to whom, as a picture.", also: "the web links family friends factions graph" },
      { of: "world", id: "things", word: "Inventory", about: "What everyone carries and owns.", also: "who has what items belongings things" },
      { of: "world", id: "days", word: "Schedules", about: "Where everyone is, hour by hour.", also: "their days of their own routine", when: (a) => a.days },
      { of: "story", id: "hour", word: "At this hour", about: "Who would be where right now.", also: "schedule", when: (a) => a.days },
    ],
  },
  {
    id: "sofar",
    name: "The story so far",
    chapters: [
      { of: "story", id: "now", word: "Scene tracker", about: "The day, the weather, and where everyone was last seen.", also: "the world now state time clothes injuries" },
      { of: "story", id: "quests", word: "Quests", about: "Debts, promises and goals, open and done.", also: "owed and promised goals tasks" },
      { of: "story", id: "heard", word: "What you have heard", about: "What people told your character.", also: "rumours claims insight lies" },
      { of: "world", id: "memory", word: "Memory", about: "What is remembered from your stories.", also: "notes facts summary" },
      { of: "world", id: "happened", word: "History", about: "The world's own record, by date.", also: "what has happened events timeline news" },
      { of: "story", id: "word", word: "Reputation", about: "What people know of your character's deeds.", also: "word of you fame", when: (a) => a.word },
      { of: "story", id: "mystery", word: "Mystery", about: "Something to find out.", also: "a mystery secret clue", when: (a) => a.truth },
    ],
  },
  {
    id: "motion",
    name: "In motion",
    chapters: [
      { of: "story", id: "changes", word: "Big changes", about: "Turns the world wants to take, waiting for your answer.", also: "events ask" },
      { of: "world", id: "plots", word: "Plots", about: "What people are up to, whether or not you are watching.", also: "schemes plans" },
      { of: "world", id: "talk", word: "Rumours", about: "Talk that is going round.", also: "what people are saying gossip rumors" },
      { of: "world", id: "revenge", word: "Revenge", about: "Who died, and who wants an answer for it.", also: "deaths grudges" },
    ],
  },
  {
    id: "rules",
    name: "Rules and lore",
    chapters: [
      { of: "world", id: "lore", word: "Lorebooks", about: "What is written about this world, told when it comes up.", also: "lore world info entries SillyTavern" },
      { of: "world", id: "rulebook", word: "Rule book", about: "Whether this world is played by the rules, and how.", also: "D&D dice classes levels species feats spells" },
      { of: "world", id: "material", word: "Knives and chance", about: "What Evil and Chaos work from.", also: "heads cards weakness" },
      { of: "world", id: "about", word: "About this world", about: "What it is, and how it is written.", also: "premise style preset name delete" },
      { of: "world", id: "start", word: "World builder", about: "Have people, places and trouble suggested, and keep the ones you like.", also: "fill in this world material to start from suggestions generate", when: (a) => a.seeds },
    ],
  },
];

const ALL = ATLAS.flatMap((g) => g.chapters);

/** What a page is called, wherever it is named. */
export const chapterWord = (id: WorldSection | StorySection): string => ALL.find((c) => c.id === id)?.word ?? "";

/** The Atlas as it stands with what is switched on. `keep` stays in the list whatever is switched on: the page that is open. */
export function atlasFor(app: AppState, keep: string | null = null): ChapterGroup[] {
  return ATLAS.map((g) => ({ ...g, chapters: g.chapters.filter((c) => !c.when || c.when(app) || c.id === keep) }));
}
