// Types shared by the server and the screen. Nothing here may import from
// either side, so both can depend on it.

import type { Rising } from "./rulebook-remains.ts";
import type { DungeonDeed, DungeonView } from "./dungeon.ts";
import type { BetweenTuning } from "./between.ts";
import type { SibylJob } from "./sibyl.ts";
import type { AiJobId, AiOptions, Takes } from "./aioptions.ts";
import type { Preset } from "./presets.ts";
import type { ThinkingState } from "./thinking.ts";
import type { DoorKind } from "./remote.ts";
import type { Intro } from "./stintro.ts";
import type { StoryLook } from "./storylook.ts";
import type { LookState } from "./themes.ts";

export type ConnectionKind = "anthropic" | "openai" | "standin";

/** A connection as the screen sees it. The key itself never leaves the PC. */
export interface ConnectionInfo {
  id: number;
  name: string;
  kind: ConnectionKind;
  baseUrl: string;
  hasKey: boolean;
  keyHint: string;
  defaultModel: string;
  refusalFallback: boolean;
}

export interface ConnectionInput {
  name: string;
  kind: ConnectionKind;
  baseUrl: string;
  /** Omitted or empty on update means "keep the stored key". */
  apiKey?: string;
  defaultModel: string;
  refusalFallback?: boolean;
}

export type Effort = "default" | "low" | "medium" | "high" | "xhigh" | "max";

/**
 * How much of a story the narrator rereads word for word. Scenes older than
 * this are sent as the notes that were taken on them.
 */
export type FullScenes = "current" | "previous" | "all";

/** Which AI does the narrator's job, and how. */
export interface NarratorJob extends ContextLimits {
  connectionId: number | null;
  /** Empty means "use the connection's default model". */
  model: string;
  effort: Effort;
  /** The range of words a reply is asked for (replylength.ts). */
  minWords: number;
  maxWords: number;
  /** Whether an opening that only hands the player's words back is cut (narrator/echo.ts). */
  cutEchoes: boolean;
  fullScenes: FullScenes;
}

/** Which AI takes the notes after each reply. */
export interface NoteTakerJob {
  enabled: boolean;
  /** null means "the same connection as the narrator". */
  connectionId: number | null;
  /** Empty means the narrator's model when the connection is shared, otherwise the connection's default. */
  model: string;
  effort: Effort;
}

/** Which AI keeps the tracker up to date after each reply. It reads beside the note-taker, so it rests when the note-taker is off. */
export interface TrackerJob {
  enabled: boolean;
  /** null means "the same connection as the note-taker". */
  connectionId: number | null;
  /** Empty means the note-taker's model when the connection is shared, otherwise the connection's default. */
  model: string;
  effort: Effort;
  /** Whether "The world now" also shows how each person and place came to be as they are. Off unless switched on. */
  history?: boolean;
}

/**
 * Finding memory notes by what they mean, behind the word search. Off until
 * switched on. It asks no AI anything: a small model turns each note into a
 * fingerprint, and that runs inside Cerberus or through a connection.
 */
export interface MeaningJob {
  enabled: boolean;
  /** "builtin" runs a small model inside Cerberus itself. "connection" asks an OpenAI-style service such as Ollama. */
  engine: "builtin" | "connection";
  /** Which built-in model. Empty means the one a new install is offered. */
  builtinModel: string;
  connectionId: number | null;
  /** The embedding model to ask the connection for. */
  connectionModel: string;
}

/** How something that runs in the background is doing. */
export type MeaningState = "off" | "starting" | "on" | "failed";

export interface MeaningModelInfo {
  id: string;
  label: string;
  /** The size of what is fetched, in megabytes. */
  megabytes: number;
  licence: string;
  about: string;
  /** Whether its files are on this computer. */
  downloaded: boolean;
}

/** What the search box on the Memory page is told about what was typed. */
export interface MemoryAlike {
  /** Whether search by meaning is switched on at all. */
  on: boolean;
  /** The notes that stand out as close in meaning, closest first. */
  ids: number[];
}

export interface MeaningStatus {
  job: MeaningJob;
  models: MeaningModelInfo[];
  /** Whether the part of Cerberus that runs a built-in model is installed. */
  builtinInstalled: boolean;
  state: MeaningState;
  /** One line that says what the state means right now. */
  detail: string;
  download: { modelId: string; loaded: number; total: number } | null;
  /**
   * The last reply it got ready for: how long that took, whether that was in
   * time, whether the reply then had fingerprints to go by, and how many notes
   * they added to what the words found.
   */
  last: { ms: number; inTime: boolean; used: boolean; added: number } | null;
}

/** Which AI does the thinking for one of the two heads. The shape is the note-taker's. */
export type HeadJob = NoteTakerJob;

export interface AppState {
  version: string;
  /** The world whose own settings are in this answer, or null when it is as Cerberus has them for a world that has set nothing. */
  settingsOf: string | null;
  /** The world to show the settings of when none was asked for: the one played last, or the first. Null before there is any. */
  settingsFirst: string | null;
  /** Which door this screen came in by: the PC's own, or the one for other devices. */
  door: DoorKind;
  connections: ConnectionInfo[];
  narrator: NarratorJob;
  /** How the narrator thinks before it writes, and whether that is shown. */
  thinking: ThinkingState;
  noteTaker: NoteTakerJob;
  tracker: TrackerJob;
  /** Whether people the narrator makes up are kept as people of the world. On unless switched off in Settings. */
  newcomers: boolean;
  /** Whether places a story makes up are kept as places of the world. On unless switched off in Settings. */
  newPlaces: boolean;
  /** Whether links between people, places, factions and things are kept from what stories show. On unless switched off in Settings. */
  links: boolean;
  /** Whether how people get on is kept after each scene, and how far a number moves for one. */
  between: BetweenTuning;
  /** Whether the narrator is told what the people in a scene could have heard of the player's character. Off until switched on in Settings. */
  word: boolean;
  /** Whether the people of a world can have a day of their own. Off until switched on in Settings. */
  days: boolean;
  /** Whether a world's page offers material to start from. Off until switched on in Settings. */
  seeds: boolean;
  /** Fresh material: whether worn phrases are cut from what the narrator rereads, and whether each person's own ways are dealt out. Both off until switched on. */
  fresh: { trim: boolean; stock: boolean };
  /** Whether Evil may offer a bargain when something is lost. */
  bargains: boolean;
  evil: HeadJob;
  chaos: HeadJob;
  /** Which AI plays the pretend player of a second story. */
  pretend: PretendJob;
  /** Which AI Sibyl is. */
  sibyl: SibylJob;
  /** True when that would be the very AI that narrates. */
  pretendIsNarrator: boolean;
  /** Whether the play screen offers ideas for what to do next. Off until switched on in Settings. */
  ideas: boolean;
  /** Whether a story can have a mystery whose answer is settled first. Off until switched on in Settings. */
  truth: boolean;
  /** Whether a story keeps the turns you leave when you Undo and play on differently. Off until switched on in Settings. */
  keepTellings: boolean;
  /** Whether a story opened after hours away says where it was left. Off until switched on in Settings. */
  leftOff: boolean;
  /** The numbers the heads run on. */
  heads: HeadsTuning;
  lastPlayed: { worldId: string; storyId: number } | null;
  totalCostUsd: number;
  /** Which theme is on, and the themes made on this PC. */
  look: LookState;
  /** How a story is drawn: in rows, in cards, or as only the words. */
  storyLook: StoryLook;
  /**
   * True only on a PC that has never had a world: the screen then opens on
   * the first launch in place of the list of worlds. It is never true for
   * someone who already has worlds.
   */
  firstLaunch: boolean;
  /** True while the phone link is switched on. */
  phoneLink: boolean;
  /** Every way of writing a world can be set to: the ones that ship first, then this PC's own. */
  presets: Preset[];
}

/** One of the prompts the app runs on, as Settings shows it. */
/** One AI job's switches of the service's own, as Settings shows them. */
export interface AiSwitches {
  id: AiJobId;
  name: string;
  about: string;
  /** The connection the job uses now, or null when none is set up. */
  connection: string | null;
  kind: "anthropic" | "openai" | "standin" | null;
  model: string;
  effort: Effort;
  options: AiOptions;
  /** Whether any is set. */
  changed: boolean;
  takes: Takes;
}

export interface PromptEdit {
  id: string;
  name: string;
  about: string;
  /** What in the text the code depends on, as a warning. */
  leansOn: string;
  theDefault: string;
  /** The person's own version, or null when the default is in use. */
  text: string | null;
  /** True when an update has rewritten the default since the person made theirs. Theirs is still what is used. */
  defaultChanged: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  model: string;
  ms: number;
  sample: string;
  failure: Failure | null;
}

export interface WorldSummary {
  id: string;
  name: string;
  premise: string;
  storyCount: number;
  peopleCount: number;
  lastPlayedAt: string | null;
  /** When this world came in from a backup file, so it can be told from the one it copies. */
  restoredAt: string | null;
}

/** A world that is there and whose file can't be read. */
export interface UnreadableWorld {
  id: string;
  name: string;
  /** When Cerberus last made a backup of it, if it ever did. */
  backedUpAt: string | null;
}

export interface Person {
  id: number;
  name: string;
  /** "player" marks someone a player can play. Everyone else is "cast". */
  role: "player" | "cast";
  /** One line on who they are, shown in lists. */
  summary: string;
  look: string;
  voice: string;
  sampleLines: string;
  want: string;
  refuses: string;
  /** Anything else the narrator should know about them. */
  notes: string;
  /** The player's own notes. Never sent to any AI. */
  privateNotes: string;
  /**
   * Empty while they have no picture. Otherwise a few letters that change
   * whenever the picture does, so a screen knows to fetch it again.
   */
  picture: string;
  /** The colour their words are drawn in, as "#rrggbb". Empty while the app picks one (`colourOf` in personcolour.ts says which). */
  colour: string;
}

/** A picture is sent by itself, never with the rest of a person. A colour that is left out is left as it is. */
export type PersonInput = Omit<Person, "id" | "picture" | "colour"> & { colour?: string };

export interface Place {
  id: number;
  name: string;
  description: string;
  /**
   * The part of the world it is in: a town, a district, a country. Places
   * that share one are close to each other. Empty counts as one part of its own,
   * so a world that never uses this is a single neighbourhood.
   */
  area: string;
  /** How big it is. Empty for an ordinary one: a room, a street, a building. */
  size: PlaceSize;
  /** The number of the place it is inside. Null when it lies in the world itself. */
  inside: number | null;
  /**
   * What counts as its neighbourhood, for how fast word travels. Worked out,
   * never written: the city it is in, or else `area`. See places.ts.
   */
  part: string;
  /** What it was called before. Stories keep a place by the name it had, so this is how what happened there stays with it. */
  formerly: string[];
}

/** From a street up to a continent. A place has only bigger ones, or one of its own size, around it. */
export const PLACE_SIZES = ["", "site", "city", "region", "continent"] as const;
export type PlaceSize = (typeof PLACE_SIZES)[number];

/** Whatever is left out stays as it is, or starts empty. */
export type PlaceInput = Pick<Place, "name" | "description"> & { area?: string; size?: PlaceSize; inside?: number | null };

export interface StorySummary {
  id: number;
  title: string;
  playerId: number;
  createdAt: string;
  lastPlayedAt: string | null;
  sceneCount: number;
  replyCount: number;
}

/** Something that was deleted from a world and can still be put back. */
export interface DeletedThing {
  id: number;
  /** A person's or place's name, or a story's title. */
  name: string;
  deletedAt: string;
}

/** What a world has had deleted: off every list, kept in its file. */
export interface Deleted {
  stories: DeletedThing[];
  people: DeletedThing[];
  places: DeletedThing[];
}

/** A whole world that was deleted. Its file waits beside the others until it is put back or deleted for good. */
export interface DeletedWorld {
  id: string;
  name: string;
  deletedAt: string;
}

export interface World {
  id: string;
  name: string;
  premise: string;
  /** How the narrator should write in this world. */
  style: string;
  /** The preset this world is written with. Empty, or one that is gone, means none. */
  presetId?: string;
  people: Person[];
  places: Place[];
  stories: StorySummary[];
  /** What was deleted from this world and can be put back. */
  deleted: Deleted;
}

/** A ready-made first story a starter world can offer. */
export interface SuggestedStory {
  title: string;
  playerName: string;
  scene: SceneInput;
  castNames: string[];
  opening: string;
}

/** A world with everything its own page shows. */
export interface WorldDetail extends World {
  suggestedStory: SuggestedStory | null;
  /** Ready-written beginnings its stories can open with. */
  intros: Intro[];
  /** When a new story here starts, worked out by the app. Nobody is asked for a date. */
  startsAt: string;
  /** Where the world stands: the clock of the story played last. What is written by hand is dated from it. */
  now: string;
  /** For a world made from a starter with its secrets kept: how many things it keeps out of sight. */
  kept: KeptCount | null;
}

/** How many things a world keeps from whoever plays it. Only the counts: never what they are. */
export interface KeptCount {
  /** Plots that are moving. */
  plots: number;
  /** Things someone hides. */
  hidden: number;
  /** Things people are saying, with what is really so. */
  talk: number;
}

/** One of the worlds Cerberus comes with, as the screen that offers it is told. Nothing here gives anything away. */
export interface StarterInfo {
  id: string;
  name: string;
  /** What kind of story it is, in a few words. */
  kind: string;
  /** One sentence on what is going on in it. */
  line: string;
  people: number;
  places: number;
  /** Plots that are already moving. */
  plots: number;
  knives: number;
  cards: number;
  /** The title of the first story it comes with. */
  story: string;
  /** Whether it has anything that can be kept out of sight when it is made. */
  secrets: boolean;
}

export interface WorldInput {
  name: string;
  premise: string;
  style: string;
  /** Left out keeps the world's preset as it is. */
  presetId?: string;
}

export interface Scene {
  id: number;
  seq: number;
  place: string;
  /** Story time as "YYYY-MM-DDTHH:MM", or empty if the story does not track it. */
  storyTime: string;
  weather: string;
  status: "open" | "ended";
}

export type { SceneEventData, CastEventData } from "./events.ts";
import type { ScenePictures } from "./pictures.ts";
import type { CheckRoll, RulebookPlay } from "./rulebook-play.ts";
import type { AttackRoll } from "./rulebook-attack.ts";
import type { FightEvent, FightTalk } from "./rulebook-fight.ts";
import type { LegendDone } from "./rulebook-legends.ts";
import type { Again } from "./rulebook-answers.ts";
import type { Given, Lift, Settled } from "./rulebook-lasting.ts";
import type { OwnDone } from "./rulebook-subplay.ts";
import type { GiftDone } from "./rulebook-born.ts";
import type { Tape } from "./rulebook-inspire.ts";
import type { Mended } from "./rulebook-mend.ts";
import type { Apart, FightTell } from "./rulebook-tell.ts";
import type { OnMap } from "./rulebook-board.ts";
import type { Spends, Turned } from "./rulebook-turn.ts";
import type { Readied } from "./rulebook-ready.ts";
import type { RestRoll } from "./rulebook-rest.ts";
import type { GoodsChange } from "./rulebook-goods.ts";
import type { UseRoll } from "./rulebook-classes.ts";
import type { CastRoll, Held } from "./rulebook-spells.ts";
import type { BookEvent, Stood } from "./rulebook-full.ts";
import type { PretendJob } from "./world.ts";
import type { ContextLimits } from "./context.ts";
import type { Arc, BargainNow, Condition, Cover, HeadMark, HeadsNow, HeadsTuning, Quest, QuestKind, QuestsNow } from "./rules.ts";
import type { SceneNow } from "./tracker.ts";
export type { Arc, Condition, ConditionCard, ConditionInput, ConditionRank, Cover, CoverCard, CoverInput, LiarSkill, PhaseCard, PhaseMove, Quest, QuestEnd, QuestKind, QuestNote, QuestOffer, QuestsNow, Seen, Telling } from "./rules.ts";

export interface SceneInput {
  place: string;
  storyTime: string;
  weather: string;
}

export interface CastMember {
  personId: number;
  present: boolean;
  /** A short line on how they are right now, such as "Cheerful, cooking". */
  state: string;
}

export interface NewStoryInput {
  title: string;
  playerId: number;
  scene: SceneInput;
  castIds: number[];
  opening: string;
  /** An intro of the world's that the story opens with, word for word. No AI is asked for the opening then. */
  introId?: number;
  /** Lorebooks to set to the story, besides those in use for the whole world. */
  bookIds?: number[];
}

export type MessageRole = "player" | "narrator" | "event";
export type EventKind = "scene" | "cast" | "dice" | "dungeon";
export type VariantStatus = "writing" | "done" | "stopped" | "failed";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface Timing {
  /** Milliseconds from sending the request to the first word of the reply. */
  firstTextMs: number | null;
  totalMs: number;
}

export type FailureKind =
  | "no_connection"
  | "unreachable"
  | "auth"
  | "not_found"
  | "rate_limit"
  | "overloaded"
  | "bad_request"
  | "refusal"
  | "cut_off"
  | "empty"
  | "timeout"
  | "stopped"
  | "interrupted"
  | "unreadable"
  | "unknown";

/** Why a reply failed, in plain words, with what to try next. */
export interface Failure {
  kind: FailureKind;
  title: string;
  detail: string;
  tryThis: string[];
  /** The technical message, for the "details" fold. */
  raw: string;
}

export interface VariantInfo {
  id: number;
  status: VariantStatus;
  edited: boolean;
  connectionName: string;
  model: string;
  stopReason: string;
  usage: Usage | null;
  timing: Timing | null;
  costUsd: number | null;
  failure: Failure | null;
}

export interface DiceRoll {
  label: string;
  sides: number;
  rolled: number;
  bonus: number;
  total: number;
  /** Whose held spell this line ended for them: by a spell of somebody else's (docs/rulebook.md R171), in a rest it did not outlast, or as its time ran out in a fight (R204). */
  stops?: number[];
  /** What somebody got ready for with the Ready action, on that action's line (src/shared/rulebook-ready.ts; docs/rulebook.md R215). */
  readied?: Readied;
  /** Whose readied attack or spell this line is: what it waited for has happened, and it is used up. */
  fires?: number;
  /** The damage of this line is a spell area's, dealt with no saving throw: whose area it is, and what it is of (docs/rulebook.md R200). */
  harms?: { by: number; source: string };
  /** Set when the roll was a check or a saving throw made by the rule book: how it was worked out and how it came out. */
  check?: CheckRoll;
  /** Set when this is something the rule book did to someone's Hit Points, in a world played the Full way. */
  book?: BookEvent;
  /** Beside `book`: how they stood before and after, for the screen. The story is never read from it. */
  stood?: Stood;
  /** Set when the roll was an attack made by the rule book. A hit that did damage carries `book` and `stood` as well. */
  attack?: AttackRoll;
  /** Set when this is something that happened in a fight: it began, the turn passed, someone joined or left, it ended. A turn handed to someone dying carries their Death Saving Throw in `book` as well. */
  fight?: FightEvent;
  /** Set when this is a spell cast by the rule book. What it did to each target's Hit Points is inside it, target by target. */
  cast?: CastRoll;
  /** Set when someone's Concentration on a spell was at stake: they were hurt while holding it, fell, or let it go. */
  held?: Held;
  /** Set when this is a rest: spell slots and the day's castings come back by it. */
  rest?: RestRoll;
  /** Set when someone used a feature of their class: what it spent, what it rolled and what it did. What is left of it is read back from these. */
  use?: UseRoll;
  /** Set when someone came to have something or gave it up, by the player's own word. What they carry is read back from these. */
  goods?: GoodsChange;
  /** Set when this is something said in the middle of a fight. No die was thrown. */
  talk?: FightTalk;
  /** Set when the player told the narrator what they do in a fight, and on what came of the roll it needed. No die was thrown for the line itself. */
  tell?: FightTell;
  /** In a fight: what the line cost of someone's turn. */
  spends?: Spends;
  /** A ward turned the attack or the spell this line was to be from whoever it was aimed at. The saving throw that failed is in `check`, or with the spell in `cast`. */
  turned?: Turned;
  /** Beside an attack or a spell of a Goliath's that hit: the giant's gift that went with it. One use is read back from here. */
  gift?: GiftDone;
  /** What of a subclass of the world's own went with it: what that spent, and how its saving throws came out. */
  own?: OwnDone[];
  /** What it left on anyone until a turn comes round (src/shared/rulebook-lasting.ts). */
  gives?: Given[];
  /** Who was moved by it: beside nobody any more, or beside just one. */
  away?: Apart[];
  /** In a fight on a map: the ground it is on from here on, and whoever stands somewhere else after this line. */
  board?: OnMap;
  /** The dice the line was made of and what was asked for, while somebody could still throw one of them again by Heroic Inspiration. */
  tape?: Tape;
  /** Someone spent their Heroic Inspiration on it: one die was thrown again, and this is the line with the new one. */
  inspired?: { personId: number; who: string; was: number; sides: number; now: number };
  /** One of its rolls failed and was mended, and the line was made again with it: a Bardic Inspiration die added, a saving throw rolled anew (rulebook-mend.ts). */
  mended?: Mended;
  /** Somebody takes a Legendary Action right after another's turn: which, and what it lets them do (docs/rulebook.md R252). */
  legend?: LegendDone;
  /** Who failed a saving throw of it and succeeded instead, by which Trait of theirs (src/server/rulebook/legends.ts). */
  defied?: { personId: number; act: string }[];
  /** Who died of it out of whose body something rises hours later: what, and when (src/shared/rulebook-remains.ts). The story is told of it when it comes. */
  rises?: Rising[];
  /** Out of whose body it rose, and who it is. */
  risen?: { personId: number; as: number };
  /** What it took off anyone of what earlier lines left on them. */
  lifts?: Lift[];
  /** The app's own answer of a ward (Warding Bond, Fire Shield, Holy Aura): which one, so that it is not given again. */
  settled?: Settled;
  /**
   * The cards (a condition given by hand or read from the story) it ended beside that, by their ids. A card is kept
   * apart from the story, so the line names them: taken back, they stand again (docs/rulebook.md R124).
   */
  cards?: number[];
  /**
   * The cards it gave another name, by their ids: a level of Exhaustion a rest took off ("Exhaustion 3" is
   * "Exhaustion 2" now). Taken back, the card has the name it had (docs/rulebook.md R125).
   */
  named?: { id: number; name: string }[];
  /**
   * The app did this as somebody's turn began (what a spell that holds them does to them then): it is nobody's doing,
   * so "Take it back" does not stop at it (src/server/rulebook/breakfree.ts).
   */
  began?: true;
  /** As somebody's turn began: the actions of theirs a d6 brought back ("Recharge 5–6"; docs/rulebook.md R225). */
  recharged?: { personId: number; acts: string[] };
  /** On an attack's line: what was asked and the dice it drew, so the same attack can be made again when a Reaction answers it (src/shared/rulebook-answers.ts). */
  again?: Again;
  /** On the line of an attack or a spell: the Reaction that answered it. It stands as it is, and is not answered twice. */
  answered?: string;
  /** The app's own words, with no die thrown: a spell called for in the story that could not be cast, or that is for somebody no count is kept of (docs/rulebook.md R173). */
  words?: true;
  /** What the player reads in place of the line, where the line itself tells the narrator what to do with it (docs/rulebook.md R173). */
  shown?: string;
  /** On a spell's line: an enemy cast it on their turn of a fight, so the app stops there for whoever has a Reaction to it (docs/rulebook.md R148). */
  waits?: true;
}

export interface StoryMessage {
  id: number;
  turnId: number | null;
  sceneId: number;
  role: MessageRole;
  kind: EventKind | null;
  text: string;
  /**
   * A private note to the narrator sent with this message. Never part of the
   * story. On a narrator reply it is set only when the player sent a note with
   * no message of their own, so the note still has somewhere to be seen.
   */
  note: string;
  dice: DiceRoll | null;
  /** For a line that was played on a dungeon's map: what it did there. */
  deed?: DungeonDeed;
  /** For the line that opens a scene: where and when it began. */
  sceneStart: SceneInput | null;
  /** Which version is showing, counted from 0, and how many exist. */
  variantIndex: number;
  variantCount: number;
  variant: VariantInfo | null;
}

export interface LiveInfo {
  messageId: number;
  variantId: number;
  text: string;
  /** What the narrator has thought so far. Only when Settings says to show it. */
  thinking?: string;
  /** The reply it goes on from, when a roll that one called for made the app ask for this one by itself. */
  follows?: number;
}

/** What a screen asks for, over and over, when it cannot keep a stream open. */
export interface LiveNow {
  /** The reply being written right now, with all its words so far. */
  live: LiveInfo | null;
  /** Moves whenever the saved story has changed. The screen then fetches the story again. */
  stamp: number;
}

// ---- memory ----------------------------------------------------------------

/** One thing the world remembers. */
export interface Fact {
  id: number;
  text: string;
  /** Names of the people, places or things it is about. */
  about: string[];
  /**
   * Words it is also found by: what someone might say when asking about it,
   * where the note's own words would not match. "job" and "work" for a note
   * that says someone was a signalman.
   */
  foundBy: string[];
  /** Ids of the people it is about, for those the world has a card for. */
  aboutIds: number[];
  /** Ids of the people who know it. */
  knowerIds: number[];
  /**
   * Set when the note rests on one person's word: who said it. The story
   * showed them saying it, not that it is so. Null for what the story showed.
   */
  saidById: number | null;
  /**
   * Set when the note is unfinished business: something owed, something
   * promised or something aimed for. Such a note is a quest. "" for any other.
   */
  quest: QuestKind | "";
  /** For a later note about a quest already on record: the id of that quest's first note. */
  questOf: number | null;
  /** Story time it became true, as the scene's clock read, or words. May be empty. */
  since: string;
  /** Set when it stopped being true. A fact is never rewritten, only ended. */
  ended: FactEnding | null;
  pinned: boolean;
  /** "notes" if the note-taker wrote it, "player" if you added it by hand. */
  origin: "notes" | "player";
  /** You changed the note-taker's words. */
  edited: boolean;
  removed: boolean;
  /**
   * False when the reply it came from has been undone or swapped for another
   * version. It is kept, and comes back if the reply does.
   */
  live: boolean;
  source: FactSource | null;
  createdAt: string;
}

export interface FactEnding {
  id: number;
  until: string;
  reason: string;
  quote: string;
  origin: "notes" | "player";
}

/** Where a fact came from: the exact words, and the message they are in. */
export interface FactSource {
  storyId: number;
  storyTitle: string;
  sceneSeq: number;
  messageId: number | null;
  turnId: number | null;
  quote: string;
}

export interface FactInput {
  text: string;
  about: string[];
  knowerIds: number[];
  since: string;
  pinned?: boolean;
  /** Words it is also found by. Left out, the ones it has are kept. */
  foundBy?: string[];
  /** Whose word it rests on, or null if the story showed it. Left out, it stays as it is. */
  saidById?: number | null;
  /** The story it belongs to, if it was added while playing one. */
  storyId?: number | null;
  /** Whether it is a debt, a promise or a goal. Left out, it stays as it is. */
  quest?: QuestKind | "";
}

/** The short account of a finished scene that stands in for its messages. */
export interface SceneNote {
  sceneId: number;
  storyId: number;
  storyTitle: string;
  sceneSeq: number;
  place: string;
  storyTime: string;
  text: string;
  edited: boolean;
  /** "missing" means no account exists yet, so the scene is still sent word for word. */
  status: "ready" | "writing" | "failed" | "missing";
  failure: Failure | null;
}

export interface MemoryView {
  world: { id: string; name: string };
  facts: Fact[];
  sceneNotes: SceneNote[];
  people: Person[];
  stories: { id: number; title: string }[];
}

export type MemoryShow = "true" | "ended" | "removed" | "all";

/** How note-taking went for the latest reply. */
export interface NotesStatus {
  /** "off" means the note-taker is switched off or has no AI to use. */
  state: "none" | "writing" | "done" | "failed" | "off";
  /** The notes kept from this reply. */
  facts: Fact[];
  /** Older notes this reply showed to be no longer true. */
  ended: Fact[];
  /** Notes thrown out, each with the reason, such as a quote that was not in the message. */
  rejected: { text: string; reason: string }[];
  failure: Failure | null;
  model: string;
  costUsd: number | null;
  /** Finished scenes that have no account yet, so they are still sent word for word. */
  scenesWaiting: number;
}

/**
 * The half-written line the server keeps for a story. `rev` goes up by one
 * with every change and never goes back; 0 means nothing was ever kept.
 */
export interface KeptDraft {
  text: string;
  note: string;
  rev: number;
}

/**
 * A run of turns that Undo took off a story and that play then moved on from,
 * which the story can be swapped over to. `id` 0 is the one left most recently.
 */
export interface OtherTelling {
  id: number;
  /** How many exchanges come back with it. */
  turns: number;
  /** How many other things come back with it: a roll, someone arriving. */
  events: number;
  /** The start of its first line, cut short. Empty when it holds no words. */
  begins: string;
  /** When it was left. */
  leftAt: string;
}

/**
 * What a story's screen says when it is opened after hours away. Every part is
 * something the app already keeps and shows on a page of its own.
 */
export interface LeftOff {
  /** When the newest line of the story was written. */
  at: string;
  /** The scene before the one the story is in, and the account kept of it. Null when there is none yet. */
  before: { place: string; text: string } | null;
  /** How each open quest stands, a handful at most. */
  quests: string[];
  /** How many more are open than are named. */
  moreQuests: number;
}

/** What the end of the last scene did, as far as the player may know. */
export interface SinceScene {
  /** Story hours from where that scene began to where the new one opens. Null when either is words. */
  hours: number | null;
  /** Whether its account has been written. */
  account: boolean;
  /** People who moved on to another phase as it ended. */
  turned: { personId: number; phase: string }[];
  /** What has happened elsewhere, has reached the player's character, and is still to be told. */
  news: { what: string; where: string; how: string }[];
  moreNews: number;
}

/** What Undo took off a story: what the player had written, to be put back on the line, and the words of what came off. */
export interface TakenBack {
  text: string;
  note: string;
  took: string;
}

export interface PlayState {
  /** The dungeon the party is in, or those it could go into. Null in a world that is not played the Full way. */
  dungeon: DungeonView | null;
  world: { id: string; name: string };
  story: { id: number; title: string; playerId: number; opening: string };
  scenes: Scene[];
  scene: Scene;
  /** When the next scene would open, worked out by the app. */
  nextSceneAt: string;
  cast: CastMember[];
  people: Person[];
  places: Place[];
  messages: StoryMessage[];
  live: LiveInfo | null;
  canUndo: boolean;
  /** Whether what Undo last took off can be put back: true only while nothing else has happened since. */
  canRedo: boolean;
  /**
   * The tellings this story can be swapped over to, the one left most recently
   * first. Always empty while keeping them is switched off in Settings.
   */
  tellings: OtherTelling[];
  /** The line being written, as the server keeps it, so that it follows you from one device to the next. */
  draft: KeptDraft;
  /** Where the story was left, for a screen opened after hours away. Null while that is switched off in Settings. */
  leftOff: LeftOff | null;
  /** Message id of the latest narrator reply, if any. */
  lastNarratorId: number | null;
  /**
   * Whether the latest reply can get another version. False once the scene it was
   * written in has ended, because the narrator would now be told about the new scene.
   */
  canRewrite: boolean;
  /** Note-taking for the latest reply. */
  notes: NotesStatus;
  /** The conditions people in this world are under. Sealed ones are never in this list. */
  conditions: Condition[];
  /** The phases people in this world have, and where each stands. Sealed ones are never in this list. */
  arcs: Arc[];
  /** What people hide and what they say instead, with what the story has shown them saying. Sealed ones are never in this list. */
  covers: Cover[];
  /** How many quests are open in this story, and which ones the story has shown over and is asking about. */
  quests: QuestsNow;
  /**
   * Set when the story has come to another day since this scene began, with
   * both times in words. The screen offers to end the scene.
   */
  moved: { from: string; to: string } | null;
  /** What the end of the last scene did. Null once something has been written in the new one. Nothing sealed is in it or counted in it. */
  sinceScene: SinceScene | null;
  /** How many big changes in the world are waiting for your answer before they reach this story. */
  changes: number;
  /** Where the two heads stand in this story. */
  heads: HeadsNow;
  /** Evil's bargain in this story. */
  bargain: BargainNow;
  /**
   * Every reply on this screen in which a head's doing was shown, and the words that
   * showed it, so that a screen can tell which part of the story a head caused. Never
   * anything sealed, and never words that are not in the reply as it now reads.
   */
  marks: HeadMark[];
  /** The tracker's scene view: how things stand where the story is. Null when the tracker is switched off. */
  now: SceneNow | null;
  /** Sheets and a waiting roll, in a world played by the rule book. Null or left out in every other world. */
  rulebook?: RulebookPlay | null;
  /** The pictures under replies, kept and on their way. */
  pictures: ScenePictures;
}

/** The Quests page of one story. */
export interface QuestsView {
  world: { id: string; name: string };
  story: { id: number; title: string; playerId: number; opening: string };
  people: Person[];
  /** Every quest of the story, open and closed, oldest first. */
  quests: Quest[];
  /** The ones the story has shown over, waiting for a yes or a no. */
  asking: QuestsNow["asking"];
}

/** What the narrator was sent for one reply, in a form a person can read. */
export interface PromptView {
  /** What the app cut from the beginning of this reply. Known only while the request is in the prompt log. */
  cut?: string[];
  connectionName: string;
  model: string;
  system: { label: string; text: string; cached: boolean }[];
  messages: { role: "user" | "assistant"; parts: { label: string; text: string; cached: boolean }[] }[];
}

export type StreamEvent =
  | { type: "start"; messageId: number; variantId: number; text: string; thinking?: string; follows?: number }
  | { type: "delta"; text: string }
  /** The next piece of the narrator's thinking. Sent only when Settings says to show it. */
  | { type: "thinking"; text: string }
  | { type: "end"; ok: boolean }
  | { type: "idle" }
  /** Note-taking started, finished or failed: the screen should fetch the story again. */
  | { type: "notes" };
