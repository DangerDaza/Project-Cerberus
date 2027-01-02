// The tabs of a character's page, in their two rows, and the address that
// opens a character at one of them. No screen is drawn here.

/** The tabs that are read from the story, and saved as they are changed. */
export type StoryTab = "tags" | "inventory" | "quests" | "memory" | "word";

export type PersonTab = "identity" | "appearance" | "dialogue" | "description" | "voice" | "attributes" | "secrets" | "between" | StoryTab;

/** A tab: its word, and the line that says what is in it where the tabs are a list. */
export interface TabWord {
  id: PersonTab;
  word: string;
  about: string;
}

/** What you write about them. */
export const PERSON_WHO: TabWord[] = [
  { id: "identity", word: "Identity", about: "Their name, what they want and what they will not do." },
  { id: "appearance", word: "Appearance", about: "Their portrait, their colour and how they look." },
  { id: "dialogue", word: "Dialogue", about: "How they talk, and a few lines as they would say them." },
  { id: "description", word: "Description", about: "Anything else the narrator should know, and their lorebooks." },
  { id: "voice", word: "Voice", about: "Who reads their lines aloud." },
  { id: "attributes", word: "Attributes", about: "Their class, level and sheet." },
  { id: "secrets", word: "Secrets and Knives", about: "What is hidden about them, and what could be turned against them." },
];

/** What the story has made of them. */
export const PERSON_STORY: TabWord[] = [
  { id: "tags", word: "Tags", about: "What they are under now: hurt, jealous, afraid." },
  { id: "inventory", word: "Inventory", about: "What they wear, carry and own." },
  { id: "quests", word: "Quests", about: "What is owed, promised and aimed for." },
  { id: "between", word: "Relationships", about: "How they stand with everyone they know." },
  { id: "memory", word: "Memory", about: "Every note about them, what they told you and what they know." },
  { id: "word", word: "Reputation", about: "What people have heard of what they did." },
];

/** Every tab there is, for reading one out of an address. */
export const PERSON_TABS: readonly PersonTab[] = [...PERSON_WHO, ...PERSON_STORY].map((t) => t.id);


/** Words an address may use for a tab, beside the tab's own. */
const TAB_WORDS: Record<string, PersonTab> = { relationships: "between", reputation: "word", knives: "secrets", told: "memory" };

/**
 * Who the address names, and at which tab: `…/people/<their number>/<tab>`. "you" in the place of
 * the number is whoever is played in the story the address is in: null for `id`, for the page to work out.
 */
export function personInAddress(hash: string): { id: number | null; storyId: number | null; tab: PersonTab | undefined; told: boolean } | null {
  const found = /\/people\/(\d+|you)(?:\/([a-z]+))?/.exec(hash);
  if (!found) return null;
  const word = found[2] ?? "";
  const tab = TAB_WORDS[word] ?? PERSON_TABS.find((t) => t === word);
  const story = /\/story\/(\d+)\//.exec(hash);
  return { id: found[1] === "you" ? null : Number(found[1]), storyId: story ? Number(story[1]) : null, tab, told: word === "told" };
}
