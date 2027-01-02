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

/** What the list is told of the world it is of, beyond what is switched on. */
export interface AtlasWorld {
  /** Whether this world is played by the rule book. */
  byBook: boolean;
}

export type Chapter = {
  word: string;
  /** What is in it, in one plain line. */
  about: string;
  /** Other words a player may look for it by. */
  also?: string;
  /** Left out while this is switched off, or has nothing to do with this world, so that nobody who never asked for it meets it. */
  when?: (app: AppState, world: AtlasWorld) => boolean;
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
      { of: "world", id: "people", word: "Characters", about: "Everyone in this world. Each has a page: who they are, what they carry, their quests, what is remembered of them.", also: "people cast portraits sheet NPC inventory who has what items belongings quests owed and promised what you have heard reputation word of you knives" },
      { of: "world", id: "places", word: "Places", about: "Where things happen, and what happened there.", also: "locations towns" },
      { of: "world", id: "maps", word: "Maps", about: "The maps a fight can be on: the ready ones, and the ones you draw.", also: "battle map grid ground fight draw" },
      { of: "world", id: "web", word: "Relationships", about: "Who is tied to whom, as a picture.", also: "the web links family friends factions graph" },
      { of: "world", id: "tags", word: "Tags", about: "What a tag makes someone do, and who has one now. Change them, or write your own.", also: "conditions hurt frightened states moods traits" },
      { of: "world", id: "days", word: "Schedules", about: "Where everyone is, hour by hour, and who would be where right now.", also: "their days of their own routine at this hour", when: (a) => a.days },
    ],
  },
  {
    id: "happening",
    name: "What is happening",
    chapters: [
      { of: "story", id: "now", word: "Scene tracker", about: "The day, the weather, and where everyone was last seen.", also: "the world now state time clothes injuries" },
      { of: "world", id: "happened", word: "History", about: "The world's own record, by date.", also: "what has happened events timeline news" },
      { of: "world", id: "talk", word: "Rumours", about: "Talk that is going round.", also: "what people are saying gossip rumors" },
      { of: "world", id: "plots", word: "Plots", about: "What people are up to, whether or not you are watching.", also: "schemes plans" },
      { of: "story", id: "changes", word: "Big changes", about: "Turns the world wants to take, waiting for your answer.", also: "events ask" },
      { of: "world", id: "revenge", word: "Revenge", about: "Who died, and who wants an answer for it.", also: "deaths grudges" },
      { of: "world", id: "memory", word: "Memory", about: "Every note from your stories in one place, with the ones about no one in particular.", also: "notes facts summary the world finished scenes" },
      { of: "story", id: "mystery", word: "Mystery", about: "Something to find out.", also: "a mystery secret clue", when: (a) => a.truth },
    ],
  },
  {
    id: "lore",
    name: "Lore and rules",
    chapters: [
      { of: "world", id: "lore", word: "Lorebooks", about: "What is written about this world, told when it comes up.", also: "lore world info entries SillyTavern" },
      { of: "world", id: "chance", word: "Random events", about: "Things that can simply happen here, by nobody's design. Chaos draws from them.", also: "chance cards knives and chance luck heads" },
      { of: "world", id: "rulebook", word: "Homebrew", about: "This world's own species, subclasses, backgrounds, feats and spells.", also: "rule book D&D classes own custom", when: (_, w) => w.byBook },
      { of: "world", id: "about", word: "About this world", about: "What it is, and how it is written.", also: "premise style preset name delete" },
      { of: "world", id: "start", word: "World builder", about: "Have people, places and trouble suggested, and keep the ones you like.", also: "fill in this world material to start from suggestions generate", when: (a) => a.seeds },
    ],
  },
];

const ALL = ATLAS.flatMap((g) => g.chapters);

/** What a page is called, wherever it is named. */
export const chapterWord = (id: WorldSection | StorySection): string => ALL.find((c) => c.id === id)?.word ?? "";

/** The Atlas as it stands with what is switched on. `keep` stays in the list whatever is switched on: the page that is open. */
export function atlasFor(app: AppState, world: AtlasWorld, keep: string | null = null): ChapterGroup[] {
  return ATLAS.map((g) => ({ ...g, chapters: g.chapters.filter((c) => !c.when || c.when(app, world) || c.id === keep) }));
}
