// The settings Sibyl may change, and the ones she may only show the way to.
//
// This list is the whole of what she can touch: a setting that is not on it
// does not exist for her, and each can only be given a value the page itself
// offers. AI connections and their keys, which AI does which job, the phone
// link, updates, backups and the wording of prompts are left out on purpose.
// A new switch in Settings is hers only once it has a line here.

import { EFFORTS, FULL_SCENES } from "../../shared/choices.ts";
import { rangeFrom, WORDS_HIGHEST, WORDS_LOWEST } from "../../shared/replylength.ts";
import { HEAD_LABEL, TUNING_LIMITS } from "../../shared/rules.ts";
import type { SibylClash, SibylSetting } from "../../shared/sibyl.ts";
import { CHAT_LOOK_NAMES, CHAT_LOOKS, cleanStoryLook, SCENE_NAMES, SCENES, type ChatLook, type SceneName, type StoryLook } from "../../shared/storylook.ts";
import { THEMES } from "../../shared/theme-list.ts";
import type { Effort, FullScenes } from "../../shared/types.ts";
import { VOICE_SPEEDS, type VoiceJob } from "../../shared/voice.ts";
import { useThinking } from "../ai/inforce.ts";
import { inWorld } from "../atworld.ts";
import { getBargains, setBargains } from "../rules/bargain.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { getFresh, setFresh } from "../fresh/freshening.ts";
import { getLeftOff, setLeftOff } from "../leftoff.ts";
import { getLinks, getThings, setLinks, setThings } from "../links/web.ts";
import { Look } from "../look.ts";
import { getNewPlaces, setNewPlaces } from "../links/newplaces.ts";
import { getNewcomers, setNewcomers } from "../newcomers/keeping.ts";
import { getDays, setDays } from "../rules/days.ts";
import { getWord, setWord } from "../rules/wordof.ts";
import { getSeeds, setSeeds } from "../seeds/seeding.ts";
import { getSuggest, setSuggest } from "../suggesting.ts";
import { getTellings, setTellings } from "../tellings.ts";
import { getThinking, setThinking } from "../thoughts.ts";
import { getVoiceJob, listVoiceServices, setVoiceJob } from "../voice/store.ts";

/** Where a setting is kept: in the world itself for what each world has of its own (db/ownsettings.ts), or on the PC for every world. */
export interface Home {
  app: AppDb;
  world: WorldDb;
}

/** What it is kept as, the page's own words for it, and more about it for her where the words don't say enough. */
type Choice = readonly [value: string, words: string, more?: string];

interface Setting {
  id: string;
  /** What the page calls it. */
  name: string;
  /** The part of Settings it stands in. */
  part: string;
  /** What it does, for her. */
  about: string;
  /** Every value the page offers, or the numbers it may lie between. A range is two such numbers, kept as "40 to 90". */
  takes: ((home: Home) => readonly Choice[]) | { min: number; max: number; unit: string; range?: true };
  get: (home: Home) => string;
  set: (home: Home, value: string) => void;
  /** What the player should know before keeping that value. */
  note?: (value: string, home: Home) => string;
}

const ON_OFF = (): readonly Choice[] => [
  ["on", "On"],
  ["off", "Off"],
];
const rangeWords = (least: number | string, most: number | string): string => `${least} to ${most}`;
type More = Pick<Setting, "note">;

function onOff(id: string, name: string, part: string, about: string, get: (home: Home) => boolean, set: (home: Home, on: boolean) => void, more: More = {}): Setting {
  return { id, name, part, about, takes: ON_OFF, get: (h) => (get(h) ? "on" : "off"), set: (h, v) => set(h, v === "on"), ...more };
}

function choice(id: string, name: string, part: string, about: string, choices: (home: Home) => readonly Choice[], get: (home: Home) => string, set: (home: Home, value: string) => void, more: More = {}): Setting {
  return { id, name, part, about, takes: choices, get, set, ...more };
}


const storyLook = ({ app }: Home): StoryLook => cleanStoryLook(app.getSetting<unknown>("storyLook", null));
const setLook = (h: Home, change: Partial<StoryLook>): void => h.app.setSetting("storyLook", { ...storyLook(h), ...change });
const setThoughts = ({ app }: Home, change: { show?: boolean; open?: boolean }): void => {
  setThinking(app, { ...getThinking(app), ...change });
  useThinking(getThinking(app));
};
const setVoices = ({ app }: Home, change: Partial<VoiceJob>): void => void setVoiceJob(app, { ...getVoiceJob(app), ...change });
const silent = (v: string, { app }: Home): string => (v === "on" && listVoiceServices(app).length === 0 ? "No voice is set up on this PC yet, so nothing is heard until you add one in Settings, under Voice." : "");

const head = (which: "evil" | "chaos", about: string): Setting =>
  onOff(which, HEAD_LABEL[which], "heads", about, ({ app }) => app.getHead(which).enabled, ({ app }, on) => app.setHead(which, { ...app.getHead(which), enabled: on }));
const tuning = (key: keyof typeof TUNING_LIMITS, about: string): Setting => {
  const { min, max, head: which, label, unit } = TUNING_LIMITS[key];
  return { id: key, name: `${HEAD_LABEL[which]}: ${label.replace(/,$/, "").toLowerCase()}`, part: "heads", about, takes: { min, max, unit }, get: ({ app }) => String(app.getTuning()[key]), set: ({ app }, v) => void app.setTuning({ [key]: Number(v) }) };
};

const LIST: readonly Setting[] = [
  choice(
    "theme",
    "Theme",
    "look",
    "how the whole app looks: its colours and letters, on every device",
    ({ app }) => [...THEMES, ...new Look(app).state().own].map((t) => [t.id, t.name, t.about] as const),
    ({ app }) => new Look(app).state().chosen,
    ({ app }, v) => new Look(app).choose(v),
  ),
  choice("story_look", "How a story is drawn", "story", "rows or cards with everyone in their own colour, or only the words with no colour and no box", () => CHAT_LOOKS.map((l) => [l, CHAT_LOOK_NAMES[l]] as const), (h) => storyLook(h).chat, (h, v) => setLook(h, { chat: v as ChatLook })),
  onOff("cast_view", "Show Cast View", "story", "who is in the scene, beside the story or as a row of faces on a phone; not in \"words\"", (h) => storyLook(h).cast, (h, on) => setLook(h, { cast: on })),
  choice("story_scene", "Behind the story", "story", "a moving pixel art scene behind every story's words, such as a dungeon with torches, or nothing", () => SCENES.map((n) => [n, SCENE_NAMES[n]] as const), (h) => storyLook(h).scene, (h, v) => setLook(h, { scene: v as SceneName })),
  {
    id: "reply_length",
    name: "Reply length",
    part: "length",
    about: "how long the narrator's replies are, as the least and the most words. 120 to 220 is the usual; 40 to 90 is short, 250 to 450 long",
    takes: { min: WORDS_LOWEST, max: WORDS_HIGHEST, unit: "words", range: true },
    get: ({ app }) => rangeWords(app.getNarrator().minWords, app.getNarrator().maxWords),
    set: ({ app }, v) => {
      const [minWords, maxWords] = v.split(" to ").map(Number);
      app.setNarrator({ ...app.getNarrator(), ...rangeFrom({ minWords, maxWords }) });
    },
  },
  onOff("cut_echoes", "Cut a first question that only repeats my words", "echo", "whether an opening like that is taken out of a reply", ({ app }) => app.getNarrator().cutEchoes, ({ app }, on) => app.setNarrator({ ...app.getNarrator(), cutEchoes: on })),
  choice("full_scenes", "Scenes sent word for word", "context", "how much of the story the narrator rereads whole before each reply; older scenes go as short accounts", () => FULL_SCENES, ({ app }) => app.getNarrator().fullScenes ?? "previous", ({ app }, v) => app.setNarrator({ ...app.getNarrator(), fullScenes: v as FullScenes }), {
    note: (v) => (v === "all" ? "Every reply costs more the longer a story gets." : ""),
  }),
  choice("thinking_effort", "The narrator's effort", "jobs", "how hard the narrator thinks before it writes: more means fewer slips, a longer wait and a higher cost", () => EFFORTS, ({ app }) => app.getNarrator().effort, ({ app }, v) => app.setNarrator({ ...app.getNarrator(), effort: v as Effort }), {
    note: (v) => (v === "high" || v === "xhigh" || v === "max" ? "Every reply takes longer and costs more." : ""),
  }),
  onOff("show_thinking", "Show the narrator's thinking", "thinking", "what the narrator thought, beside each new reply", ({ app }) => getThinking(app).show, (h, on) => setThoughts(h, { show: on }), {
    note: (v) => (v === "on" ? "It can spoil the story: the narrator knows things your character has not found out." : ""),
  }),
  onOff("open_thinking", "Open the thinking on the newest reply", "thinking", "whether shown thinking stands open; only when show_thinking is on", ({ app }) => getThinking(app).open, (h, on) => setThoughts(h, { open: on })),
  choice(
    "preset",
    "Preset for this world",
    "preset",
    "the way of writing this one world is told in: point of view, tense, tone. Only this world",
    ({ app }) => [["", "None"] as const, ...app.listPresets().map((p) => [p.id, p.name] as const)],
    ({ app, world }) => {
      const id = world.getMeta("preset");
      return app.listPresets().some((p) => p.id === id) ? id : "";
    },
    ({ world }, v) => world.setMeta("preset", v),
  ),
  onOff("own_ways", "Give each character their own gestures", "gestures", "so that not everybody shows fear or joy with the same gestures", ({ app }) => getFresh(app).stock, ({ app }, on) => void setFresh(app, { stock: on })),
  onOff("cut_worn", "Cut worn phrases", "worn", "against phrases that come back again and again", ({ app }) => getFresh(app).trim, ({ app }, on) => void setFresh(app, { trim: on })),
  onOff("note_taker", "Remember the story", "notes", "writes down what happens, so that it is remembered", ({ app }) => app.getNoteTaker().enabled, ({ app }, on) => app.setNoteTaker({ ...app.getNoteTaker(), enabled: on }), {
    note: (v) => (v === "off" ? "Nothing new is remembered without it, and the scene tracker and the two heads rest too." : ""),
  }),
  onOff("tracker", "Scene tracker", "tracker", "moves the time, place, weather and who is there after each reply", ({ app }) => app.getTracker().enabled, ({ app }, on) => app.setTracker({ ...app.getTracker(), enabled: on })),
  onOff("tracker_history", "Show how it came to be so", "tracker", "every change the scene tracker wrote down, in \"Scene tracker\"", ({ app }) => app.getTracker().history === true, ({ app }, on) => app.setTracker({ ...app.getTracker(), history: on })),
  onOff("links", "Relationships", "links", "who is what to whom, and who belongs where, kept from what stories show", ({ app }) => getLinks(app), ({ app }, on) => setLinks(app, on)),
  onOff("inventory", "Inventory", "inventory", "who has what on them, kept from what stories show; it works with Relationships off", ({ app }) => getThings(app), ({ app }, on) => setThings(app, on)),
  onOff("newcomers", "Keep characters the narrator invents", "newcomers", "whether someone new in a story joins Characters", ({ app }) => getNewcomers(app), ({ app }, on) => setNewcomers(app, on)),
  onOff("newplaces", "Keep places the story invents", "newplaces", "whether somewhere new in a story joins Places. It rests while Relationships and Inventory are both off", ({ app }) => getNewPlaces(app), ({ app }, on) => setNewPlaces(app, on)),
  onOff("material", "World builder", "seeds", "suggested people, places and plots", ({ app }) => getSeeds(app), ({ app }, on) => setSeeds(app, on)),
  onOff("heads", "Both awake", "heads", "both Evil and Chaos together: whether they change what happens in stories at all", ({ app }) => app.getTuning().on, ({ app }, on) => void app.setTuning({ on })),
  onOff("bargains", "Evil may offer a bargain", "heads", "two ways out of a loss, each at a price somebody else pays", ({ app }) => getBargains(app), ({ app }, on) => setBargains(app, on)),
  head("evil", "turns something true about a person against them, once enough calm has gone by"),
  head("chaos", "brings in luck, good or bad"),
  tuning("evilFrom", "how well things must go for the player's character before Evil starts counting: lower and Evil acts more often"),
  tuning("evilWait", "how many replies things must stay that good before Evil acts"),
  tuning("evilRest", "how long Evil waits after something it did"),
  tuning("evilDice", "the chance after each reply that Evil acts however things go"),
  tuning("chaosFrom", "how calm the story must be before Chaos starts counting: higher and Chaos acts more often"),
  tuning("chaosWait", "how many replies it must stay that calm before Chaos acts"),
  tuning("chaosRest", "how long Chaos waits after something it did"),
  onOff("second_story", "A second story the app plays", "pretend", "the pretend player", ({ app }) => app.getPretend().enabled, ({ app }, on) => app.setPretend({ ...app.getPretend(), enabled: on }), { note: (v) => (v === "on" ? "It asks the AI as often as a story you play yourself." : "") }),
  onOff("ideas", "Suggestions", "ideas", "suggestions for what to do next", ({ app }) => getSuggest(app), ({ app }, on) => setSuggest(app, on)),
  onOff("word_of_you", "Reputation", "word", "whether people have heard what the player's character did", ({ app }) => getWord(app), ({ app }, on) => setWord(app, on)),
  onOff("own_days", "Schedules", "days", "people of the world keep their own hours", ({ app }) => getDays(app), ({ app }, on) => setDays(app, on)),
  onOff("keep_tellings", "Branches", "tellings", "turns left behind by Undo are kept", ({ app }) => getTellings(app), ({ app }, on) => setTellings(app, on)),
  onOff("left_off", "Recap", "leftoff", "a short reminder when a story is opened after hours away", ({ app }) => getLeftOff(app), ({ app }, on) => setLeftOff(app, on)),
  onOff("voices", "Read stories aloud", "voices", "a play button beside each reply", ({ app }) => getVoiceJob(app).enabled, (h, on) => setVoices(h, { enabled: on }), { note: silent }),
  onOff("voices_auto", "Read new replies by themselves", "voices", "without a press; only when voices is on", ({ app }) => getVoiceJob(app).auto, (h, on) => setVoices(h, { auto: on }), {
    note: (v, h) => silent(v, h) || (v === "on" ? "A voice service that charges, charges by the letter." : ""),
  }),
  onOff("voices_read_on", "Read on into the next reply", "voices", "goes on to the next reply after one was started by hand", ({ app }) => getVoiceJob(app).readOn, (h, on) => setVoices(h, { readOn: on })),
  choice("voices_speed", "How fast it is read", "voices", "1 is the voice's own speed", ({ app }) => [...new Set([...VOICE_SPEEDS, getVoiceJob(app).speed])].sort((a, b) => a - b).map((s) => [String(s), `${s} times`] as const), ({ app }) => String(getVoiceJob(app).speed), (h, v) => setVoices(h, { speed: Number(v) })),
];

/** The list, each read and set for the world she is asked in: what that world has of its own is its own here too. */
const SETTINGS: readonly Setting[] = LIST.map((s) => ({
  ...s,
  get: (home) => inWorld(home.world, () => s.get(home)),
  set: (home, value) => inWorld(home.world, () => s.set(home, value)),
}));

type Part = readonly [id: string, holds: string, every?: "all"];
/**
 * The parts of Settings in the order its pages have them, for when she can
 * only say where something is. "all" marks a part where one choice holds in
 * every world; in the rest each world is set by itself. A test holds this
 * list against the page's own.
 */
export const PARTS: readonly Part[] = [
  ["connections", "AI connections and their keys", "all"],
  ["jobs", "which AI, model and effort does each job: the narrator, memory, the scene tracker, Evil, Chaos, suggestions and you yourself"],
  ["spent", "what the AI has cost so far", "all"],
  ["length", "how long a reply is"],
  ["preset", "the preset this world is written with"],
  ["presets", "making and changing presets, bringing one in from SillyTavern", "all"],
  ["gestures", "each character's own gestures, against everybody showing a moment the same way"],
  ["worn", "cutting worn phrases from what the narrator rereads"],
  ["thinking", "showing the narrator's thinking beside a reply"],
  ["echo", "cutting a first question that only repeats the player's words"],
  ["notes", "remembering the story: notes on each reply"],
  ["tracker", "the scene tracker: the time, the place, the weather and who is here"],
  ["links", "relationships: who is what to whom"],
  ["inventory", "inventory: who has what"],
  ["between", "feelings that change over time: how well people know, trust and like one another, and how fast that moves"],
  ["newcomers", "keeping characters the narrator invents"],
  ["newplaces", "keeping places a story invents"],
  ["meaning", "finding memories by what they mean, rather than by their words", "all"],
  ["heads", "Evil and Chaos: whether each acts, how often, and Evil's bargains"],
  ["ideas", "suggestions for what to do next"],
  ["word", "reputation: who has heard what the player's character did"],
  ["days", "schedules: the hours people of the world keep"],
  ["mystery", "a mystery with its answer settled before the first clue"],
  ["tellings", "branches: turns left behind by Undo are kept"],
  ["leftoff", "a recap when a story is opened after hours away"],
  ["seeds", "the world builder: suggested people, places and trouble"],
  ["pretend", "a second story the app plays by itself"],
  ["rules", "whether this world is played by the rule book, Light or Full, and how fights are run"],
  ["switches", "model settings for each job, such as temperature and the longest reply in tokens"],
  ["prompts", "the wording of every prompt the app uses"],
  ["context", "what the narrator is sent: how many scenes word for word, how many whole cards, how large a request"],
  ["marks", "the marks a model puts round its thinking"],
  ["log", "the prompt log: every request sent to an AI, and what came back", "all"],
  ["core", "what works behind every story, and one switch for all of it"],
  ["look", "the theme, and making one of your own", "all"],
  ["story", "how a story is drawn", "all"],
  ["comfort", "accessibility: bigger letters, more room between lines, less movement, help for a keyboard or a screen reader; kept on each device by itself", "all"],
  ["voices", "voice services, the Narrator's voice, reading aloud", "all"],
  ["pictures", "making pictures of scenes and people", "all"],
  ["devices", "the phone link and its password", "all"],
  ["extensions", "what others have made for the app, and what each may use", "all"],
  ["backups", "backups of worlds, and a second place for them", "all"],
  ["update", "updating Cerberus", "all"],
  ["report", "a bug report to copy, with nothing private in it", "all"],
  ["services", "what is running in the background", "all"],
];

/** Whether a setting in this part is set for the world she is asked in, and no other. */
export const ofThisWorld = (part: string): boolean => PARTS.some(([id, , every]) => id === part && !every);

const find = (id: unknown): Setting | undefined => SETTINGS.find((s) => s.id === id);

/** What a value is called on the page. */
function wordsFor(s: Setting, home: Home, value: string): string {
  if (typeof s.takes !== "function") return `${value} ${s.takes.unit}`.replace(" %", "%");
  return s.takes(home).find(([v]) => v === value)?.[1] ?? value;
}

/** The value meant, if the page offers it: by what it is kept as, or by the page's word for it. */
function readValue(s: Setting, home: Home, raw: unknown): string | null {
  if (typeof s.takes !== "function" && s.takes.range) {
    const { min, max } = s.takes;
    const m = /^(\d+)(?:\s*(?:to|-|\u2013)\s*(\d+))?(?:\s*words)?$/i.exec(Array.isArray(raw) ? raw.join(" to ") : String(raw ?? "").trim());
    const [least, most] = [Number(m?.[1]), Number(m?.[2] ?? m?.[1])];
    return m && least >= min && most <= max && least <= most ? rangeWords(least, most) : null;
  }
  const text = raw === true ? "on" : raw === false ? "off" : typeof raw === "number" || typeof raw === "string" ? String(raw).trim() : null;
  if (text === null) return null;
  if (typeof s.takes !== "function") {
    const n = text === "" ? NaN : Number(text);
    return Number.isInteger(n) && n >= s.takes.min && n <= s.takes.max ? String(n) : null;
  }
  const low = text.toLowerCase();
  const all = s.takes(home);
  return (all.find(([v]) => v.toLowerCase() === low) ?? all.find(([, words]) => words.toLowerCase() === low))?.[0] ?? null;
}

const offered = (s: Setting, home: Home): string => (typeof s.takes === "function" ? s.takes(home).map(([, words]) => words).join("; ") : s.takes.range ? `two whole numbers from ${s.takes.min} to ${s.takes.max}, the least and the most` : `a whole number from ${s.takes.min} to ${s.takes.max}`);

/** Every setting as it stands, for her. */
export function settingsText(home: Home): string {
  const rows = SETTINGS.map((s) => {
    const now = s.get(home);
    const takes = typeof s.takes !== "function" && s.takes.range ? `two numbers of ${s.takes.unit} from ${s.takes.min} to ${s.takes.max}, written like "120 to 220"` : typeof s.takes !== "function" ? `${s.takes.min} to ${s.takes.max} ${s.takes.unit}` : s.takes === ON_OFF ? "on, off" : s.takes(home).map(([v, words, more]) => `"${v}" (${words}${more ? `: ${more}` : ""})`).join(", ");
    return `- ${s.id}: ${s.name}. ${s.about}. Now ${typeof s.takes === "function" || s.takes.range ? `"${now}"` : now}. Takes ${takes}.`;
  });
  return `# The app's settings you can suggest a change to\n${rows.join("\n")}\n\n# The parts of Settings, to show them the way\n${PARTS.map(([id, holds]) => `- ${id}: ${holds}`).join("\n")}`;
}

/** What she asked for, as a setting and a value it can have, or why not. */
export function readSetting(home: Home, raw: Record<string, unknown>): { id: string; to: string } | { why: string } {
  const s = find(raw.setting);
  if (!s) return { why: `${typeof raw.setting === "string" && raw.setting.trim() ? `"${raw.setting.trim().slice(0, 60)}"` : "That"} is not a setting Sibyl can change.` };
  const to = readValue(s, home, raw.to);
  if (to === null) return { why: `${s.name} can't be set to "${String(raw.to ?? "").slice(0, 60)}". It can be: ${offered(s, home)}.` };
  if (to === s.get(home)) return { why: `${s.name} is already set to ${wordsFor(s, home, to)}.` };
  return { id: s.id, to };
}

/** Their ids, for the test that goes through all of them. */
export const SETTING_IDS: readonly string[] = SETTINGS.map((s) => s.id);

/** How a suggested setting looks on its card, as things stand. */
export function drawSetting(home: Home, change: { id: string; to: string }): { title: string; rows: { label: string; was: string | null; now: string }[]; note: string; stuck: string; stamp: string; part: string; edit: SibylSetting | null } {
  const s = find(change.id);
  if (!s) return { title: "A setting", rows: [], note: "", stuck: "Cerberus no longer has this setting.", stamp: "", part: "", edit: null };
  const now = s.get(home);
  const can = readValue(s, home, change.to) !== null;
  return {
    title: s.name,
    rows: [{ label: ofThisWorld(s.part) ? "In this world" : "In every world", was: wordsFor(s, home, now), now: wordsFor(s, home, change.to) }],
    note: can ? (s.note?.(change.to, home) ?? "") : "",
    stuck: can ? "" : "What it was to be set to is no longer there.",
    stamp: now,
    part: s.part,
    edit: { value: change.to, ...(typeof s.takes === "function" ? { options: s.takes(home).map(([v, words]) => [v, words] as [string, string]) } : { min: s.takes.min, max: s.takes.max, unit: s.takes.unit, ...(s.takes.range ? { range: true as const } : {}) }) },
  };
}

/** The player's own pick in a card, if the page offers it. */
export const pickSetting = (home: Home, id: string, raw: unknown): string | null => {
  const s = find(id);
  return s ? readValue(s, home, raw) : null;
};

export const getSetting = (home: Home, id: string): string => find(id)?.get(home) ?? "";

/** Sets it, if the value is still one it can have. */
export function putSetting(home: Home, id: string, value: string): boolean {
  const s = find(id);
  if (!s || readValue(s, home, value) === null) return false;
  s.set(home, value);
  return true;
}

// ---- taking back -------------------------------------------------------------------------

export type SettingCopies = Record<string, string>;

/** Settings that were set by hand after they were kept. */
export function settingClashes(home: Home, before: SettingCopies, after: SettingCopies): SibylClash[] {
  return Object.keys(after).flatMap((id) => {
    const s = find(id);
    const now = s?.get(home);
    if (!s || now === undefined || now === after[id] || now === before[id]) return [];
    return [{ title: s.name, now: wordsFor(s, home, now), back: wordsFor(s, home, before[id]!) }];
  });
}

/** Puts them back as they were. What was left alone is said. */
export function backSettings(home: Home, before: SettingCopies, after: SettingCopies, leaveChanged: boolean): string[] {
  const left: string[] = [];
  for (const [id, was] of Object.entries(before)) {
    const s = find(id);
    if (!s || s.get(home) === was) continue;
    if (leaveChanged && s.get(home) !== after[id]) left.push(`${s.name} was left as it is now.`);
    else if (!putSetting(home, id, was)) left.push(`${s.name} was left: what it was set to before is no longer there.`);
  }
  return left;
}
