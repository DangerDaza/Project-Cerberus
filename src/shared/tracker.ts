// The tracker: where a story stands right now, and where the world does.
//
// It is one record with two views. The scene view sits with the story: the
// time, the place, the weather, who is here and how each of them is. The
// world view is a page of its own: where everyone was last seen, how each
// place stands, which plots are moving and what news has come in.
//
// Nothing in here is sealed. What the app hides from whoever is playing never
// reaches either view.

import type { MovedLine, PlotState } from "./world.ts";

/** The three facts of a scene that the tracker moves. */
export const SCENE_FACTS = ["time", "place", "weather"] as const;
export type SceneFact = (typeof SCENE_FACTS)[number];

/** The lines the tracker keeps about each person in a scene. Only what can be seen from outside. */
export const PERSON_LINES = ["doing", "look", "seems"] as const;
export type PersonLine = (typeof PERSON_LINES)[number];

/**
 * How a place itself has been left: a broken window, a flooded cellar. It is
 * kept for the place, not for a scene, so it is still so when a story comes
 * back there. This is the name it goes by where lines are kept.
 */
export const PLACE_STATE = "stands";
export const PLACE_STATE_LABEL = "Its state";

export const FACT_LABEL: Record<SceneFact, string> = { time: "Time", place: "Place", weather: "Weather" };
export const LINE_LABEL: Record<PersonLine, string> = { doing: "Doing", look: "Looks", seems: "Seems" };

export const TRACK_LIMITS = {
  /** Letters in a line about a person. */
  line: 160,
  place: 80,
  weather: 80,
  /** Letters in the line about how a place itself stands. */
  stands: 160,
  /** Story minutes a reply may take without a line of the story that says so. */
  quietMinutes: 15,
  /** The longest one reply may move the clock, in days. */
  days: 366,
};

/** A field of your own for the tracker to keep, beside the ones it always keeps. */
export interface OwnField {
  id: number;
  /** What it is called on the screen and to the tracker: "Moon", "Wounds". */
  name: string;
  /** Kept once for the scene, or once for each person in it. */
  about: "scene" | "person";
  /** What belongs in it, in a few words, for the tracker to go by. */
  hint: string;
}

export const OWN_FIELD_LIMITS = { fields: 8, name: 30, hint: 160 };

/** The name a field of your own goes by where lines are kept. */
export const ownKey = (id: number): string => `x${id}`;

/** Who set something: the tracker from a reply, whoever is playing, or the scene before. */
export type TrackOrigin = "tracker" | "hand" | "carried";

/** One thing the tracker holds, with where it came from. */
export interface TrackedValue {
  text: string;
  origin: TrackOrigin;
  /** Fixed by hand: the tracker leaves it alone until it is let go. */
  locked: boolean;
  /** The line of the story that showed it, when the tracker read it. */
  quote: string;
}

/** How one person in the scene is right now. */
export interface PersonNow {
  personId: number;
  name: string;
  present: boolean;
  /** True for whoever is being played: the tracker keeps no lines about them. */
  player: boolean;
  lines: Partial<Record<PersonLine, TrackedValue>>;
  /** Their part of each field of your own that is kept per person, by the field's key. */
  own: Record<string, TrackedValue>;
  /** Set when the tracker read them coming or going, with the line that showed it. */
  moved: { here: boolean; quote: string } | null;
}

/** One change the tracker made from a reply, in words. */
export interface TrackChange {
  /** "Time", "Place", "Weather", or a person's name. */
  about: string;
  text: string;
  quote: string;
}

/** What became of the tracker's reading of the newest reply. */
export interface TrackRead {
  /**
   * "read": it was read; `changes` says what it changed, which may be nothing.
   * "none": there is no reading of it, or not yet.
   */
  state: "read" | "none";
  changes: TrackChange[];
  /** What it reported and the app did not believe, and why. */
  rejected: { text: string; reason: string; quote?: string }[];
}

/** Replies of the scene that have their notes and that the tracker has not read. */
export interface TrackBehind {
  /** How many there are. */
  unread: number;
  /** While they are being read: how many there were when the reading began, and how many it has been through. */
  reading: { of: number; done: number } | null;
  /** Why the last go at reading them stopped short, in words. Empty when it did not. */
  said: string;
}

/** The scene view: how things stand where the story is. */
export interface SceneNow {
  sceneId: number;
  seq: number;
  place: string;
  /** Story time as "YYYY-MM-DDTHH:MM", or words, or empty. */
  storyTime: string;
  weather: string;
  /** For each fact the tracker has moved since it was last set by hand: the line that showed the newest move. */
  moved: Partial<Record<SceneFact, string>>;
  /** The facts fixed by hand. */
  locked: SceneFact[];
  /** The fields of your own, in their order. */
  fields: OwnField[];
  /** What each field of your own that is kept for the scene holds, by the field's key. */
  own: Record<string, TrackedValue>;
  /** How the place the scene is in has itself been left, when the story has shown that. */
  stands: TrackedValue | null;
  /** Everyone in the scene, those present first. */
  people: PersonNow[];
  read: TrackRead;
  behind: TrackBehind;
}

/** Where someone was last seen. */
export interface Sighting {
  personId: number;
  name: string;
  place: string;
  /** Story time they were last seen there. */
  when: string;
  /** True while they are in a scene that is still going on. */
  there: boolean;
  /** What they were doing when last seen, if the tracker has it. */
  doing: string;
  /** The story that saw them, by title. Empty when it is this one. */
  story: string;
}

/** How one place stands. */
export interface PlaceNow {
  name: string;
  area: string;
  /** How the place itself has been left, when a story has shown that. Empty when nothing has. */
  state: string;
  /** Who was last seen here. */
  people: Sighting[];
  /** The newest things that have happened here and that this story knows of. */
  lately: { what: string; when: string }[];
}

/** Where a plot stands, without what it will do next. */
export interface PlotNow {
  id: number;
  title: string;
  where: string;
  done: number;
  steps: number;
  state: PlotState;
  /** Story time its next step is due, or empty. */
  next: string;
}

/** The world view of one story. */
export interface WorldNow {
  world: { id: string; name: string };
  story: { id: number; title: string };
  here: SceneNow;
  /** The part of the world the story is in, or empty when its place is on no list. */
  area: string;
  /** Places in the same part of the world, the scene's own first. */
  near: PlaceNow[];
  /** Places anywhere else. */
  far: PlaceNow[];
  /** People last seen somewhere that is on no list of places. */
  elsewhere: Sighting[];
  /** People the world has who have not been seen in any story yet. */
  unseen: string[];
  plots: PlotNow[];
  news: MovedLine[];
}

/** A change made by hand to the scene view. */
export interface LineInput {
  /** Whose line. Left out for a field of your own that is kept for the scene. */
  personId?: number;
  /** "doing", "look", "seems", or the key of a field of your own. */
  line: string;
  text: string;
}

export interface LockInput {
  /** A fact of the scene, a line about a person, or the key of a field of your own. */
  what: string;
  /** Whose line, for a line about a person. */
  personId?: number;
  locked: boolean;
}

/** One change the tracker wrote down, as the page of how things came to be shows it. */
export interface PastStep {
  /** The message of the story the change belongs to, to go to. Null where no line shows it. */
  messageId: number | null;
  /** The number of the scene it happened in. */
  scene: number;
  /** The story time it happened at, or empty. */
  when: string;
  /** What it became. Empty when the line was cleared. */
  text: string;
  /** The words of the story that showed it. Empty for a change made by hand. */
  quote: string;
  by: TrackOrigin;
}

/** One line that was kept, and every change of it, newest first. */
export interface PastLine {
  /** "look", "seems", the key of a field of your own, or "here" for comings and goings. */
  key: string;
  label: string;
  steps: PastStep[];
}

/**
 * How each person and place of a story came to be as they are. Only what
 * this story's own replies showed and what was set by hand in it: every step
 * is something the player has already read on the story's own page.
 */
export interface TrackHistory {
  /** False when the page is switched off: nothing else is filled in then. */
  on: boolean;
  people: { personId: number; name: string; lines: PastLine[] }[];
  places: { name: string; steps: PastStep[] }[];
  /** Fields of your own that are kept for the scene. */
  scene: PastLine[];
}
