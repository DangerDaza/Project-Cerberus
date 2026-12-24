// Types shared by the server and the screen. Nothing here may import from
// either side, so both can depend on it.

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
export type ReplyLength = "short" | "medium" | "long";

/** Which AI does the narrator's job, and how. Other jobs arrive in later steps. */
export interface NarratorJob {
  connectionId: number | null;
  /** Empty means "use the connection's default model". */
  model: string;
  effort: Effort;
  replyLength: ReplyLength;
}

export interface AppState {
  version: string;
  connections: ConnectionInfo[];
  narrator: NarratorJob;
  lastPlayed: { worldId: string; storyId: number } | null;
  totalCostUsd: number;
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
}

export type PersonInput = Omit<Person, "id">;

export interface Place {
  id: number;
  name: string;
  description: string;
}

export type PlaceInput = Omit<Place, "id">;

export interface StorySummary {
  id: number;
  title: string;
  playerId: number;
  createdAt: string;
  lastPlayedAt: string | null;
  sceneCount: number;
  replyCount: number;
}

export interface World {
  id: string;
  name: string;
  premise: string;
  /** How the narrator should write in this world. */
  style: string;
  people: Person[];
  places: Place[];
  stories: StorySummary[];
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
}

export interface WorldInput {
  name: string;
  premise: string;
  style: string;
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
}

export type MessageRole = "player" | "narrator" | "event";
export type EventKind = "scene" | "cast" | "dice";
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
}

export interface PlayState {
  world: { id: string; name: string };
  story: { id: number; title: string; playerId: number; opening: string };
  scenes: Scene[];
  scene: Scene;
  cast: CastMember[];
  people: Person[];
  places: Place[];
  messages: StoryMessage[];
  live: LiveInfo | null;
  canUndo: boolean;
  /** Message id of the latest narrator reply, if any. */
  lastNarratorId: number | null;
  /**
   * Whether the latest reply can get another version. False once the scene it was
   * written in has ended, because the narrator would now be told about the new scene.
   */
  canRewrite: boolean;
}

/** What the narrator was sent for one reply, in a form a person can read. */
export interface PromptView {
  connectionName: string;
  model: string;
  system: { label: string; text: string; cached: boolean }[];
  messages: { role: "user" | "assistant"; parts: { label: string; text: string; cached: boolean }[] }[];
}

export type StreamEvent =
  | { type: "start"; messageId: number; variantId: number; text: string }
  | { type: "delta"; text: string }
  | { type: "end"; ok: boolean }
  | { type: "idle" };
