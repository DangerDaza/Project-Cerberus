// The order of Settings, and the column that leads to each part of it.
//
// Settings grew a part at a time, each added where its work happened to end.
// This is the order a player meets them in: what a new copy needs first, how
// the story is written, what the app keeps by itself, what a story can have
// besides, and the PC it all runs on. A new part is a line here, and in
// Settings.tsx a <Part id="<id>"> round a <section id="settings-<id>">, in the
// same place in the order. One part is shown at a time.

export interface SettingsGroup {
  id: string;
  /** What the group is called in the column. */
  name: string;
  /** Each part's id and the word the column shows for it. */
  parts: [id: string, word: string][];
}

// A group's name never holds the name of a part ("The look"), so that a
// heading can always be found by its own words.
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    id: "start",
    name: "To begin with",
    parts: [
      ["connections", "AI connections"],
      ["look", "The look"],
      ["story", "The story page"],
      ["comfort", "Comfort"],
    ],
  },
  {
    id: "writing",
    name: "How the story is written",
    parts: [
      ["narrator", "The narrator"],
      ["thinking", "Thinking"],
      ["presets", "Presets"],
      ["fresh", "Fresh material"],
      ["switches", "The AI's own switches"],
      ["prompts", "The prompts"],
      ["log", "The prompt log"],
    ],
  },
  {
    id: "keeping",
    name: "What the app keeps",
    parts: [
      ["core", "Cerberus Core"],
      ["notes", "The note-taker"],
      ["tracker", "The tracker"],
      ["links", "Links"],
      ["between", "How people get on"],
      ["newcomers", "Made-up people"],
      ["seeds", "Material to start from"],
      ["sibyl", "Sibyl"],
      ["meaning", "Search by meaning"],
    ],
  },
  {
    id: "more",
    name: "More in a story",
    parts: [
      ["heads", "The two heads"],
      ["pretend", "The pretend player"],
      ["mystery", "A mystery"],
      ["ideas", "Ideas"],
      ["word", "Word of you"],
      ["days", "Days of their own"],
      ["tellings", "The telling you left"],
      ["leftoff", "Where you left off"],
      ["voices", "Voices"],
      ["pictures", "Pictures"],
    ],
  },
  {
    id: "pc",
    name: "This PC",
    parts: [
      ["extensions", "Extensions"],
      ["backups", "Backups"],
      ["devices", "Other devices"],
      ["services", "In the background"],
      ["update", "Update"],
      ["report", "Report a bug"],
      ["spent", "Spent so far"],
    ],
  },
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
  tracker: "state world inventory clothes injuries weather",
  newcomers: "NPC NPCs characters new people",
  seeds: "generate suggest suggestions world building",
  sibyl: "assistant helper copilot chat ask build make lorebook agent",
  meaning: "memory semantic embedding embeddings vector recall",
  heads: "Evil Chaos Cerberus events",
  pretend: "test second story simulate autopilot",
  ideas: "suggestions stuck help",
  word: "reputation rumours rumors gossip fame",
  days: "schedule routine routines hours",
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
