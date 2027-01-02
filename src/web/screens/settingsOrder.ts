// The order of Settings: its sections, and what stands on the page of each.
//
// One list of sections down the left, in two halves: what is set for one
// world, and what holds for every world. A section is one page, and what
// stands on it, row by row, are its parts. A new part is a line here, in the
// section it belongs to, and on the page an element with id="settings-<id>",
// in the same place in the order (Settings.tsx, inside that section's
// <SectionPage>).

export interface SettingsSection {
  /** The word after "settings" in its address. */
  id: string;
  /** What the list calls it, and what its page is headed with. One or two plain words. */
  name: string;
  /** What is in it, in one plain line: said under its name on its page. */
  about: string;
  /** Whether each world is set by itself ("world"), or one choice holds everywhere ("all"). The server keeps the same split (db/ownsettings.ts). */
  of: "world" | "all";
  /**
   * Each part's id and the name it goes by, down the page. "all" marks a part
   * that holds for every world though its section is a world's: the page says
   * so beside its name.
   */
  parts: [id: string, word: string, of?: "all"][];
}

// A section's id is never the id of a part, unless that part is its own first
// one ("pictures"): so an address names one place, whichever it is read as.
export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: "ai",
    name: "AI",
    about: "The services that do the writing, which one does each job, and what they have cost.",
    of: "world",
    parts: [
      ["connections", "Connections", "all"],
      ["jobs", "Who does what"],
      ["spent", "Spent so far", "all"],
    ],
  },
  {
    id: "writing",
    name: "Writing",
    about: "How long a reply is, and how this world is written.",
    of: "world",
    parts: [
      ["length", "Reply length"],
      ["preset", "Preset for this world"],
      ["presets", "Manage presets", "all"],
      ["gestures", "Give each character their own gestures"],
      ["worn", "Cut worn phrases"],
      ["thinking", "Show the narrator's thinking"],
      ["echo", "Cut a first question that only repeats my words"],
    ],
  },
  {
    id: "memory",
    name: "Memory",
    about: "What Cerberus keeps track of while you play in this world.",
    of: "world",
    parts: [
      ["notes", "Remember the story"],
      ["tracker", "Scene tracker"],
      ["links", "Relationships"],
      ["inventory", "Inventory"],
      ["between", "Feelings change over time"],
      ["newcomers", "Keep characters the narrator invents"],
      ["newplaces", "Keep places the story invents"],
      ["meaning", "Search by meaning", "all"],
    ],
  },
  {
    id: "heads",
    name: "Evil and Chaos",
    about: "The two troublemakers: whether they act in this world, and how often.",
    of: "world",
    parts: [["heads", "Evil and Chaos"]],
  },
  {
    id: "extras",
    name: "Extras",
    about: "Help and surprises, each off until you want it.",
    of: "world",
    parts: [
      ["ideas", "Suggestions"],
      ["word", "Reputation"],
      ["days", "Schedules"],
      ["mystery", "Mystery"],
      ["tellings", "Branches"],
      ["leftoff", "Recap"],
      ["seeds", "World builder"],
      ["pretend", "A second story the app plays"],
    ],
  },
  {
    id: "rules",
    name: "Rules",
    about: "Whether this world plays by the rule book, and how strictly.",
    of: "world",
    parts: [["rules", "Rules"]],
  },
  {
    id: "advanced",
    name: "Advanced",
    about: "Most players never open this section. It is for people who tune models and write prompts.",
    of: "world",
    parts: [
      ["switches", "Model settings"],
      ["prompts", "Prompts"],
      ["context", "What the narrator is sent"],
      ["marks", "How a model marks its thinking"],
      ["log", "The prompt log", "all"],
      ["core", "Cerberus Core"],
    ],
  },
  {
    id: "appearance",
    name: "Appearance",
    about: "The theme, how a story is drawn, and help for eyes, hands and ears.",
    of: "all",
    parts: [
      ["look", "Theme"],
      ["story", "Story page"],
      ["comfort", "Accessibility"],
    ],
  },
  {
    id: "voice",
    name: "Voice",
    about: "Reading a story aloud.",
    of: "all",
    parts: [["voices", "Voice"]],
  },
  {
    id: "pictures",
    name: "Pictures",
    about: "Drawing characters and scenes.",
    of: "all",
    parts: [["pictures", "Pictures"]],
  },
  {
    id: "phone",
    name: "Phone link",
    about: "Playing from a phone or another computer.",
    of: "all",
    parts: [["devices", "Phone link"]],
  },
  {
    id: "extensions",
    name: "Extensions",
    about: "Add-ons made by other people.",
    of: "all",
    parts: [["extensions", "Extensions"]],
  },
  {
    id: "backups",
    name: "Backups and updates",
    about: "Copies of your worlds, new versions, bug reports and what is running.",
    of: "all",
    parts: [
      ["backups", "Backups"],
      ["update", "Updates"],
      ["report", "Bug report"],
      ["services", "What is running"],
    ],
  },
];

/** The two halves of the list, and what each is headed with. */
export const SETTINGS_HALVES: ["world" | "all", string][] = [
  ["world", "This world"],
  ["all", "Every world"],
];

/**
 * Parts that were once pages of their own and are now inside another: an old
 * address, a link on another page or a card of Sibyl's still leads somewhere.
 */
export const MOVED_PARTS: Record<string, string> = {
  narrator: "jobs",
  sibyl: "jobs",
  fresh: "gestures",
};

/**
 * Other words a player may look for a part by (settingsSearch.ts). The search
 * reads the page itself, so what a part says needs no word here: only what it
 * doesn't say, or shows after a press. The names a part went by before are
 * here too.
 */
export const ALSO_CALLED: Record<string, string> = {
  connections: "AI connections encrypted encryption locked safe API key keys provider service proxy OpenRouter Anthropic Claude OpenAI Gemini Ollama LM Studio local model URL",
  jobs: "the narrator writer note-taker which AI model models effort reasoning hard think Sibyl assistant helper pretend player job jobs",
  spent: "cost costs money price usage tokens bill",
  length: "the narrator long short words paragraphs",
  preset: "point of view tense tone prose style",
  presets: "point of view tense tone prose style SillyTavern jailbreak panels",
  gestures: "fresh material repetition repeats repeating clichés own ways stock",
  worn: "fresh material repetition repeats repeating clichés",
  thinking: "reasoning think tags chain of thought",
  echo: "echo echoing parrot parroting repeat repeats",
  notes: "the note-taker memory notes remember facts summary",
  tracker: "the tracker state the world now clothes injuries weather time place",
  links: "links web ties bonds family friends who knows whom",
  inventory: "links who has what items things belongings gear pack",
  between: "how people get on familiarity trust liking affinity grudge grudges",
  newcomers: "made-up people NPC NPCs new people",
  newplaces: "made-up places locations taverns towns new places map",
  meaning: "memory semantic embedding embeddings vector recall",
  heads: "the two heads Cerberus events tension score sliders tune awake asleep bargain smoke deal trouble luck",
  ideas: "ideas stuck help what to do next",
  word: "word of you rumours rumors gossip fame",
  days: "days of their own routine routines hours",
  mystery: "a mystery secret clue clues",
  tellings: "the telling you left undo branch swipe alternate versions other tellings",
  leftoff: "where you left off summary resume reminder",
  seeds: "fill in a world material to start from generate suggest suggestions world building",
  pretend: "the pretend player test simulate autopilot",
  rules: "rule book D&D dice rolls sheets fights combat hit points death companions party enemies",
  switches: "the AI's own switches temperature top p top k min p sampler samplers penalty repetition frequency presence seed stop thinking tokens max maximum length effort parameters",
  prompts: "the prompts instructions system prompt edit rewrite",
  context: "context window budget size scenes cards messages tokens",
  marks: "think tags prefix suffix parse reasoning",
  log: "the prompt log logs inspector viewer debug request requests sent answer response raw tokens history",
  core: "extension extensions plugin plugins switch off turn off disable modular features pieces",
  look: "the look themes appearance dark light mode colour colours color colors font typeface style background",
  story: "chat Doom Scroll rows cards bubbles cast view dialogue colour colours color portraits faces only the words minimal",
  comfort: "comfort font text size bigger larger letters zoom dyslexia contrast animation screen reader keyboard",
  voices: "voices TTS text to speech read aloud speak audio sound narration ElevenLabs Google",
  pictures: "images image generation art portrait portraits ComfyUI Moss Anima draw",
  devices: "other devices mobile tablet remote tunnel Cloudflare password login sign out QR code",
  extensions: "plugin plugins add-ons mods GitHub",
  backups: "backup back up copy copies restore save saved second place drive disk OneDrive cloud recover lost",
  update: "upgrade version branch newest latest git",
  report: "report a bug bugs problem issue error crash support help Discord diagnostics",
  services: "in the background server tray window start close",
};

/** The name a part goes by: what its row or block on the page is headed with. */
export const partWord = (part: string): string => SETTINGS_SECTIONS.flatMap((s) => s.parts).find(([id]) => id === part)?.[1] ?? part;

/** Every part with the section it is in, in the order of the list. */
const PLACES = new Map(SETTINGS_SECTIONS.flatMap((s) => s.parts.map(([part]) => [part, s.id] as const)));

/** The section a part is in. */
export const sectionOf = (part: string): string | undefined => PLACES.get(part);

/** The first section: what a wide screen shows beside the list when the address names none. */
export const FIRST_SECTION = SETTINGS_SECTIONS[0]!.id;

/**
 * Where in Settings an address leads: the word after "settings", read as a
 * section, as a part of one, or as a part that has moved. A section alone has
 * no part. Nothing when the address is Settings itself, or names what is not
 * there.
 */
export function placeIn(hash: string): { section: string; part: string | null } | null {
  const found = /\/settings\/([a-z-]+)\/?$/.exec(hash);
  if (!found) return null;
  const word = found[1]!;
  if (SETTINGS_SECTIONS.some((s) => s.id === word)) return { section: word, part: null };
  const part = PLACES.has(word) ? word : MOVED_PARTS[word];
  const section = part ? PLACES.get(part) : undefined;
  return part && section ? { section, part } : null;
}
