// The order of Settings, and the column that leads to each part of it.
//
// In two halves: what is set for one world, and what holds for every world.
// A new part is a line here, in the half it belongs to, and in
// Settings.tsx a <Part id="<id>"> round a <section id="settings-<id>">, in the
// same place in the order. One part is shown at a time.

export interface SettingsGroup {
  id: string;
  /** What the group is called in the column. */
  name: string;
  /** What is in it, in one plain line. */
  about: string;
  /** Whether each world is set by itself ("world"), or one choice holds everywhere ("all"). The server keeps the same split (db/ownsettings.ts). */
  of: "world" | "all";
  /** Each part's id and the word the column shows for it. A group with one part is that part. */
  parts: [id: string, word: string][];
}

// The column shows the groups, and a group shows its parts when it is pressed.
// A group's name never holds the name of a part ("The look"), so that a
// heading can always be found by its own words.
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    id: "writing",
    name: "How the story is written",
    about: "Which AI tells it, and how long a reply is.",
    of: "world",
    parts: [
      ["narrator", "The narrator"],
      ["thinking", "Thinking"],
      ["fresh", "Fresh material"],
    ],
  },
  {
    id: "keeping",
    name: "What is remembered",
    about: "Notes, and who stands where with whom.",
    of: "world",
    parts: [
      ["notes", "The note-taker"],
      ["tracker", "Scene tracker"],
      ["links", "Links"],
      ["between", "How people get on"],
      ["newcomers", "Made-up people"],
      ["newplaces", "Made-up places"],
    ],
  },
  {
    id: "trouble",
    name: "Evil and Chaos",
    about: "The trouble and luck they bring.",
    of: "world",
    parts: [["heads", "The two heads"]],
  },
  {
    id: "more",
    name: "Extras",
    about: "Help and surprises. Switch on what you like.",
    of: "world",
    parts: [
      ["ideas", "Ideas"],
      ["word", "Reputation"],
      ["days", "Schedules"],
      ["mystery", "Mystery"],
      ["tellings", "The telling you left"],
      ["leftoff", "Where you left off"],
      ["seeds", "World builder"],
      ["pretend", "The pretend player"],
    ],
  },
  {
    id: "under",
    name: "Advanced",
    about: "Most people never need these.",
    of: "world",
    parts: [
      ["switches", "The AI's own switches"],
      ["prompts", "The prompts"],
      ["core", "Cerberus Core"],
    ],
  },
  {
    id: "start",
    name: "Connecting an AI",
    about: "The services that do the writing.",
    of: "all",
    parts: [["connections", "AI connections"]],
  },
  {
    id: "looks",
    name: "How it looks",
    about: "Colours, letters and how a story is drawn.",
    of: "all",
    parts: [
      ["look", "The look"],
      ["story", "The story page"],
      ["comfort", "Comfort"],
    ],
  },
  {
    id: "shared",
    name: "Shared by every world",
    about: "Ways of writing, voices, pictures and add-ons.",
    of: "all",
    parts: [
      ["presets", "Presets"],
      ["voices", "Voices"],
      ["pictures", "Pictures"],
      ["meaning", "Search by meaning"],
      ["sibyl", "Sibyl"],
      ["extensions", "Extensions"],
      ["log", "The prompt log"],
    ],
  },
  {
    id: "pc",
    name: "This PC",
    about: "Backups, phones, updates and what it cost.",
    of: "all",
    parts: [
      ["backups", "Backups"],
      ["devices", "Other devices"],
      ["services", "In the background"],
      ["update", "Update"],
      ["report", "Report a bug"],
      ["spent", "Spent so far"],
    ],
  },
];

/** The two halves of the column, and what each is headed with. */
export const SETTINGS_HALVES: ["world" | "all", string][] = [
  ["world", "This world"],
  ["all", "Every world"],
];

/**
 * Other words a player may look for a part by (settingsSearch.ts). The search
 * reads the page itself, so what a part says needs no word here: only what it
 * doesn't say, or shows after a press.
 */
export const ALSO_CALLED: Record<string, string> = {
  connections: "encrypted encryption locked safe API key keys provider service proxy OpenRouter Anthropic Claude OpenAI Gemini Ollama LM Studio local model URL",
  look: "theme themes appearance dark light mode colour colours color colors font typeface style background",
  story: "chat Doom Scroll rows cards bubbles cast view dialogue colour colours color portraits faces only the words minimal",
  comfort: "accessibility font text size bigger larger letters zoom dyslexia contrast animation screen reader keyboard",
  narrator: "writer model length words paragraphs echo echoing parrot parroting repeat repeats my words",
  thinking: "reasoning effort think tags prefix suffix parse chain of thought hard",
  presets: "point of view tense tone prose style SillyTavern jailbreak panels",
  fresh: "repetition repeats repeating clichés",
  switches: "temperature top p top k min p sampler samplers penalty repetition frequency presence seed stop thinking tokens max maximum length effort advanced parameters",
  prompts: "instructions system prompt advanced edit rewrite",
  log: "logs inspector viewer debug request requests sent answer response raw tokens history",
  core: "extension extensions plugin plugins switch off turn off disable modular features pieces",
  notes: "memory notes remember facts summary",
  tracker: "the tracker state the world now inventory clothes injuries weather",
  newplaces: "locations taverns towns new places map",
  newcomers: "NPC NPCs characters new people",
  seeds: "fill in a world material to start from generate suggest suggestions world building",
  sibyl: "assistant helper copilot chat ask build make lorebook agent",
  meaning: "memory semantic embedding embeddings vector recall",
  heads: "Evil Chaos Cerberus events tension score sliders tune awake asleep",
  pretend: "test second story simulate autopilot",
  ideas: "suggestions stuck help",
  word: "word of you rumours rumors gossip fame",
  days: "days of their own routine routines hours",
  tellings: "undo branch branches swipe alternate versions",
  leftoff: "recap summary resume reminder",
  voices: "TTS text to speech read aloud speak audio sound narration ElevenLabs Google",
  pictures: "images image generation art portrait portraits ComfyUI Moss Anima draw",
  backups: "backup back up copy copies restore save saved second place drive disk OneDrive cloud recover lost",
  devices: "phone mobile tablet remote tunnel Cloudflare password login sign out",
  services: "server tray window start close",
  update: "upgrade version branch newest latest git",
  report: "bug bugs problem issue error crash support help Discord diagnostics",
  spent: "cost costs money price usage tokens bill",
};

/** The groups as a device sees them: all of them everywhere, and away from the PC the last one is not called "This PC". */
export function groupsFor(away: boolean): SettingsGroup[] {
  return SETTINGS_GROUPS.map((g) => (g.id === "pc" && away ? { ...g, name: "The PC it runs on" } : g));
}

/**
 * Which part of Settings an address asks for: the word after "settings",
 * whether Settings is its own page or one of a story's. Nothing when the
 * address is Settings itself, or names a part that is not there.
 */
export function partIn(hash: string): string | null {
  const found = /\/settings\/([a-z-]+)\/?$/.exec(hash);
  if (!found) return null;
  const id = found[1]!;
  return SETTINGS_GROUPS.some((g) => g.parts.some(([part]) => part === id)) ? id : null;
}
