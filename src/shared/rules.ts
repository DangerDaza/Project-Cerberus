// People with rules. A card says who someone is; these say what they must do,
// what they cannot do, and for how long. Shared by the server and the screen.
//
// Nothing sealed ever travels in these shapes to the screen: the server leaves
// sealed rows out before it answers, and the screen has no way to ask for them.

/**
 * Which kind of condition gets to act when a person has more than one.
 * Body beats danger, danger beats drive, drive beats feeling. "always" stands
 * beside all of them and never ends by itself.
 */
export type ConditionRank = "body" | "danger" | "drive" | "feeling" | "always";

/**
 * Who may know about it.
 *   open    everyone, your character included
 *   hidden  you, but not your character
 *   sealed  nobody on this side of the screen: not shown, not counted
 */
export type Seen = "open" | "hidden" | "sealed";

/** What a condition is, apart from who has it. */
export interface ConditionCard {
  name: string;
  rank: ConditionRank;
  /** One thing they do while it lasts. Empty for an always-on condition. */
  must: string;
  /** One thing they are unable to do. */
  cant: string;
  /** The clear event that ends it. Empty for an always-on condition. */
  endsWhen: string;
  /** For an always-on condition: how it changes everything else they do. */
  changes: string;
}

export interface ConditionEnding {
  reason: string;
  quote: string;
  until: string;
  origin: "player" | "notes" | "knife";
}

/** A condition one person has. */
export interface Condition extends ConditionCard {
  id: number;
  personId: number;
  /** What started it. */
  cause: string;
  /** Who or what it is aimed at. May be empty. */
  target: string;
  /** How this person does it. Without it every jealous character acts the same. */
  how: string;
  /** 1 mild, 2 strong, 3 overwhelming. Ties in rank go to the stronger one. */
  strength: 1 | 2 | 3;
  seen: Seen;
  /** Story time it started. May be empty. */
  since: string;
  origin: "player" | "notes" | "knife";
  /** The story it started in. It follows the person into other stories. */
  storyId: number | null;
  ended: ConditionEnding | null;
}

export interface ConditionInput extends ConditionCard {
  cause: string;
  target: string;
  how: string;
  strength: 1 | 2 | 3;
  seen: Seen;
  /** The story being played when it was given, if any. */
  storyId?: number | null;
}

/** The most cards a world's list of tags can hold. */
export const MAX_TAG_CARDS = 60;

/** The tags of a world as its Tags page is told them. */
export interface TagCardsView {
  cards: ConditionCard[];
  /** The world has changed the set it started with. */
  changed: boolean;
}

export const RANK_ORDER: readonly ConditionRank[] = ["body", "danger", "drive", "feeling", "always"];

export const RANK_LABEL: Record<ConditionRank, string> = {
  body: "Body",
  danger: "Danger",
  drive: "Drive",
  feeling: "Feeling",
  always: "Always on",
};

/** A person may carry this many at once. The same one never stacks with itself. */
export const MAX_TEMPORARY = 2;
export const MAX_ALWAYS_ON = 2;

/**
 * The starter set. Each is written as a rule of behaviour, not a mood: the
 * narrator is told what the person does and cannot do, never how they feel.
 */
export const STARTER_CONDITIONS: readonly ConditionCard[] = [
  { name: "Hurt", rank: "body", must: "Work around the injury", cant: "Use the injured part", endsWhen: "It is treated and has had time to heal", changes: "" },
  { name: "Exhausted", rank: "body", must: "Make a mistake", cant: "Keep up an act for long", endsWhen: "They sleep", changes: "" },
  {
    name: "Frightened",
    rank: "danger",
    must: "Keep something between themselves and what frightens them",
    cant: "Willingly go closer to it",
    endsWhen: "What frightens them is gone or beaten",
    changes: "",
  },
  { name: "Cornered", rank: "danger", must: "Lie, deflect or strike", cant: "Tell the whole truth", endsWhen: "They find a way out, or are exposed", changes: "" },
  { name: "Vengeful", rank: "drive", must: "Take one real step against the target", cant: "Accept an apology", endsWhen: "They are even, or a real price is paid", changes: "" },
  {
    name: "Jealous",
    rank: "drive",
    must: "Find out more about the rival",
    cant: "Admit to being jealous",
    endsWhen: "They are chosen over the rival by an action, or the rival is gone",
    changes: "",
  },
  {
    name: "Suspicious",
    rank: "drive",
    must: "Test what is said now against what was said before",
    cant: "Accept an excuse",
    endsWhen: "They get proof either way",
    changes: "",
  },
  { name: "Guilty", rank: "feeling", must: "Make it up to someone without saying why", cant: "Accept thanks", endsWhen: "They confess, or repair the harm", changes: "" },
  { name: "Grieving", rank: "feeling", must: "Avoid one place or thing", cant: "Talk about it plainly", endsWhen: "They say goodbye in some way", changes: "" },
  { name: "Smitten", rank: "feeling", must: "Do favours nobody asked for", cant: "Refuse a small request", endsWhen: "They are let down badly", changes: "" },
  { name: "Secretive", rank: "always", must: "", cant: "", endsWhen: "", changes: "Never offers the reason for what they do, and dodges if asked" },
  {
    name: "Liar",
    rank: "always",
    must: "",
    cant: "",
    endsWhen: "",
    changes: "Hides the reason behind a short, believable story, and is honest about everything harmless",
  },
  { name: "Lonely", rank: "always", must: "", cant: "", endsWhen: "", changes: "Keeps a talk going past its end, and says yes to company" },
  { name: "Paranoid", rank: "always", must: "", cant: "", endsWhen: "", changes: "Looks for the trick in every offer, and asks who sent them" },
  { name: "Forgiving", rank: "always", must: "", cant: "", endsWhen: "", changes: "Takes the first honest apology and does not bring the matter up again" },
  { name: "Proud", rank: "always", must: "", cant: "", endsWhen: "", changes: "Never asks for help or admits being hurt" },
  { name: "Reckless", rank: "always", must: "", cant: "", endsWhen: "", changes: "Takes the fastest way, whatever the risk" },
  { name: "Loyal", rank: "always", must: "", cant: "", endsWhen: "", changes: "Will not act against one named person" },
];

// ---- phases -------------------------------------------------------------------

/**
 * One phase of a person: who they are for a stretch of the story. It says what
 * they do, not what mood they are in, so the narrator has something to play.
 */
export interface PhaseCard {
  name: string;
  /** What they want now. */
  wants: string;
  /** What they do while this phase lasts. */
  does: string;
  /** What they answer when asked what is wrong, or why they act as they do. */
  ifAsked: string;
  /** The event that moves them to the next phase. Empty for the last one. */
  movesOnWhen: string;
}

/** A move to the next phase that waits for the scene to end. */
export interface PhaseMove {
  id: number;
  /** Index of the phase it leads to. */
  to: number;
  reason: string;
  /** The words of the story that showed it, if it was read from a reply. */
  quote: string;
  origin: "player" | "notes" | "knife";
}

/**
 * A person's phases, in order, and where they stand in them. Phases only go
 * forward, and a move takes hold when the scene it happened in has ended.
 */
export interface Arc {
  id: number;
  personId: number;
  phases: PhaseCard[];
  /** Index of the phase in force. */
  current: number;
  /** The move that takes hold when the scene ends, if there is one. */
  next: PhaseMove | null;
}

export const MIN_PHASES = 2;
export const MAX_PHASES = 6;

// ---- what a person hides ------------------------------------------------------

/**
 * How well a person keeps a story straight. A clumsy one gives their answer
 * even against what is in plain sight. It also sets how hard they are to read.
 */
export type LiarSkill = "clumsy" | "ordinary" | "skilled";

export const LIAR_SKILLS: readonly LiarSkill[] = ["clumsy", "ordinary", "skilled"];

/**
 * One thing a person hides, and what they say instead. Everything else they
 * are asked about gets a true answer: the narrator is never told that they
 * lie, only what they answer on this one matter.
 */
export interface CoverCard {
  /** What it is about, in words that give nothing away: "where he was on Monday night". */
  matter: string;
  /** What is really so. It is never sent to the narrator. */
  truth: string;
  /** What it would cost them if it came out. May be empty. */
  because: string;
  /** What they answer when asked. */
  story: string;
  /** What they own up to when the asker can see or check it on the spot. May be empty. */
  admits: string;
  /** What they do once it is out, written as done. Left out, nothing follows from it. */
  does?: string;
  /** What they do if the story has made that impossible. */
  orElse?: string;
}

/** One time the story showed them speaking about it. */
export interface Telling {
  id: number;
  /**
   * told     they gave their answer
   * added    they gave it and added a detail, which they keep to from then on
   * against  something they said did not fit what they had said before
   */
  how: "told" | "added" | "against";
  /** Their words in the story. */
  quote: string;
  /** The detail that was added, or what did not fit. */
  detail: string;
  /** Who was there to hear it. */
  toIds: number[];
  /** Story time. */
  at: string;
  /** For "against": whether they were worn down or cornered at the time, so the slip had a cause. */
  forced: boolean;
}

/** How the truth came out. */
export interface CoverOut {
  quote: string;
  reason: string;
  at: string;
  origin: "player" | "notes";
}

/**
 * Something that can be found and that bears on what a person hides. The
 * narrator cannot make one up, because it is never told what is really so:
 * what there is to find is written down beforehand, with where it is.
 */
export interface ClueCard {
  /** What can be seen, found or heard, as the story would show it. */
  what: string;
  /** Where it is, or who has it. The story has to be there for it to be found. */
  where: string;
  /** The ordinary explanation anyone would give for it. Empty only when it settles the matter. */
  innocent: string;
  /** It settles the matter: once it is found, the truth is out. */
  proof: boolean;
  /**
   * It reaches the player's character by itself, wherever they are: word from
   * someone, a sight, a remark. Left out or false, it waits where it is.
   */
  comes?: boolean;
  /**
   * For proof: what it holds or shows to whoever finds it, in plain words.
   * The narrator is never told what is really so, and would otherwise have to
   * make up what the letter says or what is in the box. Left out, proof shows
   * what is really so about the matter and no more.
   */
  holds?: string;
}

/** A clue as the editor sends it. With an id it changes that clue. */
export interface ClueInput extends ClueCard {
  id?: number;
}

export interface Clue extends ClueCard {
  id: number;
  /** Set once the story has shown the player's character finding it. */
  found: { quote: string; at: string } | null;
}

/** Something the story showed that does not fit their answer, and that nobody planned. */
export interface Doubt {
  id: number;
  /** The words of the story that showed it. */
  quote: string;
  /** What did not fit. */
  detail: string;
  at: string;
}

export interface Cover extends CoverCard {
  id: number;
  personId: number;
  skill: LiarSkill;
  tellings: Telling[];
  /** What can be found that bears on it. */
  clues: Clue[];
  /** What the story showed against their answer without anyone planning it. */
  doubts: Doubt[];
  /** Set once the truth has come out in the story. They stop giving their answer then. */
  out: CoverOut | null;
}

/** A cover as the editor sends it. With an id it changes that cover and keeps what was told. */
export interface CoverInput extends CoverCard {
  id?: number;
  /** Left out, the clues it has stay as they are. */
  clues?: ClueInput[];
}

export const MAX_COVERS = 3;
export const MAX_CLUES = 6;

// ---- what is going round ------------------------------------------------------

/** How a telling changed when it was passed on. The app picks which; an AI only words it. */
export type BendKind = "bigger" | "blame" | "detail";

/**
 * Something people are saying. What is really so is kept beside it and is
 * never sent to the narrator, who is told only what one person has heard.
 */
export interface RumourCard {
  /** What it is about, in words that take no side: "what happened to the hives on the green". */
  about: string;
  /** How it is first told, as someone would say it. */
  text: string;
  /** What is really so. Empty when the first telling is simply true. */
  truth: string;
  /** Who started it. Null when nobody knows. */
  sourceId: number | null;
  /** The one who started it knows it is not so. */
  sourceKnows: boolean;
}

/** A rumour as the editor sends it. */
export interface RumourInput extends RumourCard {
  /** Who has heard it as it is first told, besides the one who started it. */
  holderIds: number[];
}

/** One way a rumour is told. The first telling grew out of nothing. */
export interface RumourVersion {
  id: number;
  text: string;
  /** The telling it grew out of. */
  fromVersionId: number | null;
  /** How it changed from that one. */
  bend: BendKind | null;
  /**
   * How it stands against what is really so. "bent": it began true and has
   * changed on the way. A telling never gets truer by being passed on.
   */
  standing: "true" | "bent" | "false";
  /**
   * Who has heard it this way, and who each of them had it from. `passed` is
   * set when it reached them in a story, when a scene ended, and not by the
   * author's hand.
   */
  holders: { personId: number; fromId: number | null; passed: boolean }[];
}

/** The story showed the player's character being told it. */
export interface RumourHeard {
  storyId: number;
  versionId: number;
  fromId: number | null;
  /** The words of the story that showed it. */
  quote: string;
  /** Story time. */
  at: string;
}

export interface Rumour extends RumourCard {
  id: number;
  /** Every way it is told so far, the first telling first. */
  versions: RumourVersion[];
  heard: RumourHeard[];
}

export const MAX_RUMOURS = 12;

// ---- Insight ------------------------------------------------------------------

/**
 * What a roll of Insight read in the one who said something. It reads the
 * person, never the thing said: someone passing on a false rumour in good
 * faith reads as sincere.
 *   sincere  they believe what they said
 *   hiding   they are keeping something back about it
 *   unclear  the roll failed, and nothing could be told either way
 */
export type InsightRead = "sincere" | "hiding" | "unclear";

/** Something the player's character was told, as "What you have heard" lists it. */
export interface HeardLine {
  /** The note in memory that holds it. */
  factId: number;
  /** The note as it is kept: who said it, and what. */
  text: string;
  /** What was said, without the words that say who said it. The whole note when it is not of that shape. */
  claim: string;
  /** Whether the quote is this person's own spoken line in the story, and not narration or someone else's words. */
  spoken: boolean;
  /** Who said it. */
  saidById: number;
  /** Story time it was said, or words. May be empty. */
  since: string;
  /** The scene it was said in, counted from 1. */
  sceneSeq: number;
  /** The words of the story that showed it. */
  quote: string;
  /** The one read made of whoever said it, if any. */
  read: InsightRead | null;
  /**
   * Whether a read can be made now. A person is read as they speak: only in
   * the scene it was said in, while they are still there, and once.
   */
  canRead: boolean;
}

// ---- Quests -------------------------------------------------------------------
//
// A quest is unfinished business: something owed, something promised or
// something aimed for. It is not a list of its own. It is a note in memory
// that is marked as one of the three, together with any later notes about the
// same matter. When the story shows one finished, nothing is closed: the app
// asks, with the line that shows it, and waits for a yes.

/** The three kinds of unfinished business that the tracker keeps. */
export type QuestKind = "debt" | "promise" | "goal";

export const QUEST_KINDS: readonly QuestKind[] = ["debt", "promise", "goal"];

/**
 * How a quest came to its end.
 *   done    the debt was paid, the promise kept, the goal reached
 *   failed  it is over without that: refused, broken, given up, written off
 */
export type QuestEnd = "done" | "failed";

/** One note that belongs to a quest. */
export interface QuestNote {
  /** The note in memory. */
  factId: number;
  text: string;
  /** The words of the story it was read from. Empty for one written by hand. */
  quote: string;
  /** The scene it was noted in, counted from 1. 0 if it was written outside a scene. */
  sceneSeq: number;
  /** Story time it became true, or words. May be empty. */
  since: string;
  /** False once a later note took its place, or the quest was closed. */
  stands: boolean;
}

/** The story has shown a quest over, and nobody has said yes or no yet. */
export interface QuestOffer {
  id: number;
  how: QuestEnd;
  /** The line of the story that shows it. */
  quote: string;
  /** A few words on why, from the reader of the reply. */
  reason: string;
  /** The message the line is in. */
  messageId: number | null;
  /** Story time. */
  at: string;
  /**
   * Who says it is finished, when the story only has someone saying so and
   * shows nothing. Empty when the story itself showed it.
   */
  saidBy: string;
}

export interface Quest {
  /** The id of its first note. */
  id: number;
  kind: QuestKind;
  /** How it stands now: the newest note about it that still stands. */
  text: string;
  /** Ids of the people it is about, for those the world has a card for. */
  aboutIds: number[];
  /** Set when it rests on one person's word and nothing the story showed. */
  saidById: number | null;
  /** "notes" if the story gave rise to it, "player" if you wrote it down. */
  origin: "notes" | "player";
  /** Every note about it, the first one first. */
  notes: QuestNote[];
  /**
   * open    still owed, promised or aimed for
   * done    closed as paid, kept or reached
   * failed  closed as fallen through
   * ended   its notes were ended some other way, on the Memory page
   */
  state: "open" | QuestEnd | "ended";
  /** How it was closed, if it was. */
  closed: { quote: string; reason: string; at: string; by: "story" | "player" } | null;
  /** Waiting for your yes or no. Never set on a quest that is not open. */
  offer: QuestOffer | null;
}

/** What the play screen is told about quests: how many are open, and what is waiting for an answer. */
export interface QuestsNow {
  open: number;
  /** One for each quest the story has shown over, oldest first. */
  asking: { quest: Quest; offer: QuestOffer }[];
}

export const MAX_QUEST_TEXT = 300;

/** What each kind is called on the screen. */
export const QUEST_KIND_LABEL: Record<QuestKind, string> = { debt: "Debt", promise: "Promise", goal: "Goal" };

/** How a quest that is over without being done is put, kind by kind. */
export const QUEST_FAILED_LABEL: Record<QuestKind, string> = { debt: "Written off", promise: "Broken", goal: "Given up" };

// ---- The two heads ------------------------------------------------------------
//
// The narrator is the middle head. Evil and Chaos sit either side of it and
// change what happens, never how it is told. Neither invents anything: when
// one may act, the app hands it things that are already true and asks only
// how each could come into the story now. Code throws out what repeats, dice
// choose, and the narrator is given one line with the next reply.

export type HeadName = "evil" | "chaos";

export const HEAD_LABEL: Record<HeadName, string> = { evil: "Evil", chaos: "Chaos" };

/**
 * What kind of thing happened. The reader of each reply names one for the
 * reply, and a head names one for each idea, so that code can tell when an
 * idea would be more of what the story has just had.
 */
export const BEATS = [
  "quiet",
  "arrival",
  "departure",
  "threat",
  "violence",
  "loss",
  "find",
  "secret",
  "betrayal",
  "demand",
  "accident",
  "windfall",
  "news",
  "temptation",
  "rival",
  "law",
  "illness",
  "other",
] as const;

export type Beat = (typeof BEATS)[number];

export const BEAT_LABEL: Record<Beat, string> = {
  quiet: "nothing much",
  arrival: "someone arrives",
  departure: "someone leaves or goes missing",
  threat: "a threat",
  violence: "violence",
  loss: "something is lost or taken",
  find: "something is found",
  secret: "a secret comes out",
  betrayal: "a betrayal",
  demand: "a debt or a favour is called in",
  accident: "an accident",
  windfall: "a stroke of luck",
  news: "news arrives",
  temptation: "a temptation",
  rival: "a rival moves",
  law: "the law or someone in charge steps in",
  illness: "illness or injury",
  other: "something else",
};

/**
 * The numbers the heads run on. All of them are starting points to be tuned.
 * Each head has its own three: where its score starts the countdown, how many
 * more replies it has to stay there, and how long the head then rests.
 */
export interface HeadsTuning {
  /** Whether the heads do anything at all. */
  on: boolean;
  /** Evil counts while things go at least this well for the player's character. */
  evilFrom: number;
  /** How many more replies it has to stay that way. */
  evilWait: number;
  /** How many replies Evil leaves alone after something it did. */
  evilRest: number;
  /** The chance after each reply that Evil acts whatever the score, in percent. */
  evilDice: number;
  /** Chaos counts while the story is no tenser than this. */
  chaosFrom: number;
  chaosWait: number;
  chaosRest: number;
}

export const DEFAULT_TUNING: HeadsTuning = { on: true, evilFrom: 8, evilWait: 4, evilRest: 12, evilDice: 2, chaosFrom: 3, chaosWait: 3, chaosRest: 6 };

export const TUNING_LIMITS: Record<Exclude<keyof HeadsTuning, "on">, { min: number; max: number; head: HeadName; label: string; unit: string }> = {
  evilFrom: { min: 1, max: 10, head: "evil", label: "Counts while things go at least", unit: "of 10 for your character" },
  evilWait: { min: 0, max: 20, head: "evil", label: "Acts after", unit: "more replies like that" },
  evilRest: { min: 0, max: 40, head: "evil", label: "Then rests for", unit: "replies" },
  evilDice: { min: 0, max: 25, head: "evil", label: "Acts anyway, by dice,", unit: "times in 100" },
  chaosFrom: { min: 1, max: 10, head: "chaos", label: "Counts while tension is at most", unit: "of 10" },
  chaosWait: { min: 0, max: 20, head: "chaos", label: "Acts after", unit: "more replies like that" },
  chaosRest: { min: 0, max: 40, head: "chaos", label: "Then rests for", unit: "replies" },
};

/** A Knife written on a person: one true thing about them that could be turned against them, or against whoever stands near. */
export interface Blade {
  id: number;
  personId: number;
  text: string;
}

export type Luck = "good" | "bad";

/** A chance card: one thing that could simply happen in this world, to nobody's design. */
export interface ChanceCard {
  id: number;
  luck: Luck;
  text: string;
}

export const MAX_MATERIAL_TEXT = 300;
export const MAX_BLADES = 60;
export const MAX_CHANCE_CARDS = 60;

export interface MaterialView {
  knives: Blade[];
  cards: ChanceCard[];
}

/** One piece of material as it was handed to a head. */
export interface HeadPiece {
  /** What it is and which one, such as "blade:12". Two notes drawn together are "facts:101+205". */
  key: string;
  /** "exposed" is what someone does now that what they hid is out. */
  what: "knife" | "earned" | "card" | "facts" | "exposed";
  /** The words the head was given. */
  text: string;
  /** For two notes drawn together: the words of each. */
  parts?: string[];
}

/** One idea a head had, and what became of it. */
export interface HeadIdea {
  /** Which piece it rests on, counted from 1. 0 if it named none. */
  piece: number;
  text: string;
  beat: Beat;
  /** How naturally it would happen now, 1 to 5, as the head judged it. */
  likely: number;
  /**
   * chosen    the dice picked it
   * passed    it was in the draw and the dice picked another, or nothing
   * unfit     the head itself said the piece has no place here
   * rejected  code threw it out; `why` says for what
   */
  fate: "chosen" | "passed" | "unfit" | "rejected";
  why: string;
}

/**
 * waiting  ready, and goes to the narrator with the next reply
 * told     the narrator has been given it and the reply is not read yet
 * shown    the reply showed it happening
 * missed   the narrator was given it twice and never showed it, or the scene ended first. Nothing was used up.
 * nothing  the head looked and nothing was chosen
 */
export type HeadEventState = "waiting" | "told" | "shown" | "missed" | "nothing";

export type HeadVerdict = "good" | "stale" | "too_much";

/** One time a head looked for something to do. */
export interface HeadEvent {
  id: number;
  head: HeadName;
  /** The reply it was thought up after. */
  turnId: number;
  /** That reply's place in the story, counted from 1. */
  replyNo: number;
  state: HeadEventState;
  /** Chaos only: which way the luck fell this time. */
  luck: Luck | "";
  pieces: HeadPiece[];
  ideas: HeadIdea[];
  /** It had nothing to work from, so it made something up. */
  made: boolean;
  /** The first telling left it out, so the reply was written a second time. */
  redone: boolean;
  /** The draw between the ideas that were left: how many lots there were, how many of them were "nothing", and which lot came up. */
  draw: { lots: number; blank: number; rolled: number } | null;
  /** What the narrator is told. Empty when nothing was chosen. */
  note: string;
  /** The words of the story that showed it, once it has been shown. */
  quote: string;
  /** What you made of it. */
  verdict: HeadVerdict | "";
}

/** A reply in which the story showed what a head had brought in, with the words that showed it. */
export interface HeadMark {
  /** The narrator's reply the words are in. */
  messageId: number;
  /** The time the head looked that led to it: the id of a HeadEvent. */
  eventId: number;
  head: HeadName;
  /** The words, as the reader of that reply quoted them. They are in the reply. */
  quote: string;
}

/** Evil's bargain, as the screen may know it. What an offer costs is not in here until it has been taken, nor that anything is kept back. */
export interface BargainNow {
  on: boolean;
  /** An offer that waits for an answer. It goes when the story goes on. */
  offer: { id: number; loss: string; offers: [string, string] } | null;
  /** The last one taken. */
  taken: { loss: string; gain: string; price: string; /** Nothing of it is still to come. */ paid: boolean } | null;
}

/** A debt left unpaid or a promise broken, offered to Evil as a Knife. It is not used until you say yes. */
export interface EarnedKnife {
  id: number;
  questId: number;
  /** "broken" when the quest fell through, "overdue" when it has stood open for a long time. */
  why: "broken" | "overdue";
  text: string;
  answer: "yes" | "no" | "";
}

/** How tense one reply was. */
export interface TensionMark {
  turnId: number;
  replyNo: number;
  /** Null when the reply has no score. A missing score changes nothing. */
  score: number | null;
  /** True when you set the score yourself. */
  byHand: boolean;
  /** What the reader of the reply gave, before any correction. */
  read: number | null;
  quote: string;
  beat: Beat | "";
}

/** How well one reply left things for the player's character. */
export type GoingMark = Pick<TensionMark, "turnId" | "replyNo" | "score" | "byHand" | "read">;

/** Where one head's countdown stands. */
export interface HeadCount {
  enabled: boolean;
  /** The newest score it goes by. Null before the first. */
  score: number | null;
  /** How many more replies have stayed where the countdown began. */
  held: number;
  /** Replies it still leaves alone. */
  resting: number;
  /**
   * watching  the score is not where it counts from
   * counting  it is, and replies are being counted
   * resting   it did something a short while ago
   * waiting   what a head chose has not been shown yet
   */
  state: "watching" | "counting" | "resting" | "waiting" | "off";
}

/** What the play screen is told about the heads. */
export interface HeadsNow {
  tuning: HeadsTuning;
  /** The newest replies, oldest first. */
  tension: TensionMark[];
  going: GoingMark[];
  /** Its dice after the newest reply, from 1 to 100, if they were thrown. */
  evil: HeadCount & { lastRoll: { rolled: number; needed: number; hit: boolean } | null };
  chaos: HeadCount;
  /** The newest times a head looked, newest first. */
  events: HeadEvent[];
  /** Things earned in play that Evil could use. */
  earned: EarnedKnife[];
  /** How much there is to work from, counted without naming anything. */
  material: {
    evil: { fresh: number; used: number; away: number };
    chaos: { fresh: number; used: number; away: number };
    /** True when either head is close to having nothing new to work from. */
    low: boolean;
  };
  /** True while a head is thinking. */
  working: boolean;
}
