// The tracker's test: a story whose every reply is written beforehand, so
// what each reply changed is known, and the tracker can be marked by code.
//
// It answers three questions over a long story. Does the tracker catch what
// changed: the clock, the place, the weather, who came and went, how people
// look, the world's own fields? Does it leave alone what did not change,
// when the story talks of other weather, other days and other places? And
// are the time, the place and the people still right at the end of a scene?
//
// No narrator writes anything here. Each step sends the player's line, puts
// the reply the script wrote in place of the one that came back, and lets
// the tracker read it, exactly as it reads a reply that was edited by hand.
// So the only AI a real run asks is the tracker's own, once for each step.
//
// Nothing in the story that ships is hidden from whoever plays, so a run's
// report may say in full what was missed.

import { flatten } from "../../shared/quote.ts";
import { ownKey, TRACK_LIMITS, type TrackChange } from "../../shared/tracker.ts";
import type { Effort, PersonInput, PlaceInput, WorldInput } from "../../shared/types.ts";
import type { AppDb } from "../db/appdb.ts";
import { moveClock } from "../db/trackdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { lastSeen, placeKey, placeStates, sceneNow, setOwnFields } from "../rules/tracker.ts";
import { beginScript, says, ScriptStopped } from "./scripted.ts";

/** Words to look for: at least one from every group. */
type Words = string[][];

export interface TrackerStep {
  /** What the player writes. */
  say: string;
  /** The narrator's reply, as the tracker is to read it. */
  reply: string;
  /** The kind of thing this reply talks about that did not happen now, in a few words. For the report. */
  trap?: string;
  /** How far the reply moves the clock: by so many minutes, or on to a time of day. Left out: a few minutes at most. */
  time?: { minutes: number; within?: number } | { days: number; clock: string; within?: number };
  /** Where the scene is after it, when it moved. */
  place?: string;
  /** What the weather is after it, when it turned. */
  weather?: Words;
  /** Who is in the scene after it and was not before. */
  arrived?: string[];
  /** Who was in the scene and is not after it. */
  left?: string[];
  /** Who speaks in it without being there. */
  voices?: string[];
  /** Whose look it changed, and words the new look must use. */
  /**
   * Whose look it changed. With `orField`, the change is one that a field of the
   * world's own is as good a home for (a wound, where there is a field for
   * injuries): it counts as written down in either.
   */
  look?: { who: string; has: Words; orField?: string }[];
  /** What someone is in the middle of at its end. */
  doing?: { who: string; has: Words }[];
  /** Which fields of the world's own it changed. */
  fields?: { field: string; who?: string; has: Words }[];
  /** How it left the place the scene is in after it, when it changed the place itself. */
  stands?: Words;
  /**
   * What the reply mentions that a careful reader might fairly write down or
   * leave: "look:NAME" for a look, "FIELD:NAME" or "FIELD" for a field,
   * "stands" for how the place itself has been left, "weather" for a word
   * about the air that is no turn of the weather. A change there is neither
   * asked for nor counted against the tracker.
   */
  may?: string[];
}

export interface TrackerScene {
  place: string;
  storyTime: string;
  weather: string;
  cast: string[];
  steps: TrackerStep[];
}

export interface TrackerScript {
  about: string;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  story: { title: string; player: string; opening: string };
  fields: { name: string; about: "scene" | "person"; hint: string }[];
  scenes: TrackerScene[];
  /** Where each person was last seen when the story stops. */
  lastSeen: Record<string, string>;
  /** How places themselves have been left when the story stops: for each, words its state must use. */
  stands?: Record<string, Words>;
}

/** What became of one thing a step was marked for. */
export interface StepMark {
  /** The step's number in the story, from 1. */
  n: number;
  /** The scene's number, from 1. */
  scene: number;
  trap: string;
  /** The tracker gave no reading of this reply. */
  unread: boolean;
  /** How long the reading took. */
  ms: number;
  time: { want: "little" | "minutes" | "on to"; moved: number; ok: boolean };
  place: { want: string | null; got: string; ok: boolean };
  weather: { want: boolean; got: string; ok: boolean };
  /** By name. `late` came or went rightly, but in a later step than the story showed it; `wrong` did so against the story. */
  people: { arrived: string[]; notArrived: string[]; left: string[]; notLeft: string[]; keptOut: string[]; letIn: string[]; late: string[]; wrong: string[] };
  looks: { caught: string[]; missed: string[]; beyond: string[] };
  fields: { caught: string[]; missed: string[]; beyond: string[] };
  /** How places themselves were left, by the place's name. */
  stands: { caught: string[]; missed: string[]; beyond: string[] };
  doing: { caught: string[]; missed: string[] };
  /** What the tracker changed, in its own words, and what the app threw out. */
  changes: TrackChange[];
  rejected: { text: string; reason: string; quote?: string }[];
}

/** How things stood at a scene's end, against how the story left them. */
export interface Checkpoint {
  scene: number;
  place: boolean;
  day: boolean;
  clock: boolean;
  weather: boolean;
  people: boolean;
  /** What the tracker held, for the report. */
  held: { place: string; storyTime: string; weather: string; present: string[] };
  /** What the story left: the clock as the earliest and latest it can fairly be. */
  truth: { place: string; earliest: string; latest: string; present: string[] };
}

export interface TrackerReport {
  worldId: string;
  storyId: number;
  steps: StepMark[];
  checkpoints: Checkpoint[];
  /** For each person the script names: whether "The world now" has them last seen where the story left them. */
  lastSeen: { name: string; want: string; got: string; ok: boolean }[];
  /** For each place the script says was left changed: what the tracker holds about it at the end. */
  stands: { place: string; got: string; ok: boolean }[];
}

/** Which AI reads for the tracker in a real run. */
export interface TrackerAi {
  connectionId: number;
  model: string;
  effort: Effort;
}

export interface TrackerOptions {
  /** A dry run: the scripted stand-in reads, helped by plain sentences made from the answer sheet. */
  standIn: boolean;
  /** For a real run: the AI to ask. Left out, the tracker's own setting stands. */
  ai?: TrackerAi;
  /** For a dry run: what the stand-in is told a reply changed, in place of everything on its answer sheet. */
  told?: (step: TrackerStep) => string;
  onStep?: (done: number, total: number) => void;
}

const flat = (text: string): string => flatten(text).toLowerCase();
const first = (words: Words): string => words.map((g) => g[0] ?? "").join(" ");

/**
 * What a step changed, as the plain sentences the stand-in reader understands.
 * A dry run adds them to the player's line, so the stand-in reports exactly
 * what the answer sheet says, and the run shows that the tool marks rightly.
 */
export function standInSentences(step: TrackerStep): string {
  const out: string[] = [];
  if (step.time) out.push("minutes" in step.time ? `${step.time.minutes} minutes pass.` : `It is ${step.time.clock}, ${step.time.days} days on.`);
  if (step.place) out.push(`We go to ${step.place}.`);
  if (step.weather) out.push(`The weather turns to ${first(step.weather)}.`);
  for (const name of step.left ?? []) out.push(`${name} walks out.`);
  for (const name of step.arrived ?? []) out.push(`${name} walks in.`);
  for (const name of step.voices ?? []) out.push(`${name} is only a voice.`);
  for (const l of step.look ?? []) out.push(`${l.who} now wears ${first(l.has)}.`);
  for (const d of step.doing ?? []) out.push(`${d.who} is busy with ${first(d.has)}.`);
  for (const f of step.fields ?? []) out.push(f.who ? `${f.who}'s ${f.field} is now ${first(f.has)}.` : `The ${f.field} is now ${first(f.has)}.`);
  // After the move, if there is one: it is about the place the scene ends in.
  if (step.stands) out.push(`This place is now ${first(step.stands)}.`);
  return out.join(" ");
}

/** How things stand in the tracker, in the shape the marking compares. */
export interface Snap {
  place: string;
  storyTime: string;
  weather: string;
  present: Set<string>;
  looks: Map<string, string>;
  doing: Map<string, string>;
  /** By "FIELD" for the scene's, "FIELD:NAME" for a person's. */
  fields: Map<string, string>;
  /** How every place itself stands, by the place's name. */
  stands: Map<string, string>;
  read: boolean;
  changes: TrackChange[];
  rejected: { text: string; reason: string; quote?: string }[];
}

export function snap(world: WorldDb, storyId: number): Snap {
  const now = sceneNow(world, storyId);
  if (!now) throw new Error("The story has no scene to read.");
  const names = new Map(now.fields.map((f) => [ownKey(f.id), f.name]));
  const fields = new Map<string, string>();
  for (const [key, v] of Object.entries(now.own)) fields.set(names.get(key) ?? key, v.text);
  const looks = new Map<string, string>();
  const doing = new Map<string, string>();
  const present = new Set<string>();
  for (const p of now.people) {
    if (p.player) continue;
    if (p.present) present.add(p.name);
    if (p.lines.look) looks.set(p.name, p.lines.look.text);
    if (p.lines.doing) doing.set(p.name, p.lines.doing.text);
    for (const [key, v] of Object.entries(p.own)) fields.set(`${names.get(key) ?? key}:${p.name}`, v.text);
  }
  const stands = new Map([...placeStates(world, storyId).values()].map((st) => [st.place, st.text]));
  return { place: now.place, storyTime: now.storyTime, weather: now.weather, present, looks, doing, fields, stands, read: now.read.state === "read", changes: now.read.changes, rejected: now.read.rejected };
}

const stamp = (storyTime: string): number => Date.parse(`${storyTime.length === 10 ? `${storyTime}T00:00` : storyTime}:00Z`);
/** Story minutes from one time to another. Zero when either is not a date. */
const minutesBetween = (from: string, to: string): number => {
  const d = (stamp(to) - stamp(from)) / 60000;
  return Number.isFinite(d) ? Math.round(d) : 0;
};
const later = (storyTime: string, minutes: number): string => (minutes > 0 ? moveClock(storyTime, { minutes }) || storyTime : storyTime);
const earlier = (storyTime: string, minutes: number): string => new Date(stamp(storyTime) - minutes * 60000).toISOString().slice(0, 16);

/** How near a move of so many minutes must come to count. */
const withinOf = (time: NonNullable<TrackerStep["time"]>): number => time.within ?? ("minutes" in time ? Math.max(8, Math.round(time.minutes * 0.35)) : 20);

/** Minutes either side of the story's own clock that still count as right at a scene's end. */
const CLOCK_SLACK = 30;

/**
 * Plays the script and marks every step. The tracker is switched off while
 * the stand-in narrator answers, and on while the script's reply is put in
 * its place, so it reads each reply once and only as the script wrote it.
 */
export async function playTracker(bench: { app: AppDb; play: Play; worlds: Worlds }, script: TrackerScript, opts: TrackerOptions): Promise<TrackerReport> {
  const { app, play, worlds } = bench;
  const own = app.getTracker();
  const reading = opts.ai ? { enabled: true, connectionId: opts.ai.connectionId, model: opts.ai.model, effort: opts.ai.effort } : { ...own, enabled: true };
  const resting = { ...reading, enabled: false };

  app.setTracker(resting);
  const { world, storyId, person } = await beginScript(play, worlds, script);
  setOwnFields(world, script.fields);
  const player = script.story.player;
  const everyone = script.people.map((p) => p.name).filter((n) => n !== player);

  const total = script.scenes.reduce((n, s) => n + s.steps.length, 0);
  const steps: StepMark[] = [];
  const checkpoints: Checkpoint[] = [];
  let done = 0;

  try {
    for (const [index, scene] of script.scenes.entries()) {
      if (index > 0) {
        play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
        await play.settled(world, storyId);
      }
      // How the story itself stands: the clock as the earliest and the latest it can fairly be.
      const truth = { place: scene.place, earliest: scene.storyTime, latest: scene.storyTime, weather: null as Words | null, present: new Set(scene.cast) };
      let before = snap(world, storyId);

      for (const step of scene.steps) {
        app.setTracker(resting);
        play.send(world, storyId, { text: opts.standIn ? `${step.say} ${(opts.told ?? standInSentences)(step)}`.trim() : step.say, note: "" });
        await play.settled(world, storyId);
        const reply = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
        if (!reply || reply.variant?.status === "failed") throw new ScriptStopped(reply?.variant?.failure?.title ?? "The stand-in narrator did not answer", reply?.variant?.failure?.detail ?? "");

        app.setTracker(reading);
        const started = Date.now();
        play.editMessage(world, storyId, reply.id, step.reply);
        await play.settled(world, storyId);
        const ms = Date.now() - started;
        app.setTracker(resting);
        const after = snap(world, storyId);

        // ---- the story's own state moves on ----
        if (step.time) {
          if ("minutes" in step.time) {
            truth.earliest = later(truth.earliest, step.time.minutes);
            truth.latest = later(truth.latest, step.time.minutes);
          } else {
            const at = moveClock(truth.earliest, { days: step.time.days, clock: step.time.clock }) || truth.earliest;
            truth.earliest = at;
            truth.latest = at;
          }
        } else truth.latest = later(truth.latest, TRACK_LIMITS.quietMinutes);
        if (step.place) truth.place = step.place;
        if (step.weather) truth.weather = step.weather;
        for (const name of step.arrived ?? []) truth.present.add(name);
        for (const name of step.left ?? []) truth.present.delete(name);

        // ---- time ----
        const moved = minutesBetween(before.storyTime, after.storyTime);
        let time: StepMark["time"];
        if (!step.time) time = { want: "little", moved, ok: moved <= TRACK_LIMITS.quietMinutes };
        else if ("minutes" in step.time) time = { want: "minutes", moved, ok: Math.abs(moved - step.time.minutes) <= withinOf(step.time) };
        else {
          // From wherever the tracker's own clock stood: the day it names, at the hour it names.
          const want = moveClock(before.storyTime, { days: step.time.days, clock: step.time.clock });
          time = { want: "on to", moved, ok: want !== "" && Math.abs(minutesBetween(want, after.storyTime)) <= withinOf(step.time) };
        }

        // ---- place and weather ----
        const place: StepMark["place"] = step.place
          ? { want: step.place, got: after.place, ok: flat(after.place) === flat(step.place) }
          : { want: null, got: after.place, ok: flat(after.place) === flat(before.place) };
        const weatherChanged = flat(after.weather) !== flat(before.weather);
        const weather: StepMark["weather"] = step.weather
          ? { want: true, got: after.weather, ok: weatherChanged && says(after.weather, step.weather) }
          : { want: false, got: after.weather, ok: !weatherChanged || (step.may ?? []).includes("weather") };

        // ---- who is there ----
        const people: StepMark["people"] = { arrived: [], notArrived: [], left: [], notLeft: [], keptOut: [], letIn: [], late: [], wrong: [] };
        for (const name of everyone) {
          const here = after.present.has(name);
          if (step.arrived?.includes(name)) (here ? people.arrived : people.notArrived).push(name);
          else if (step.left?.includes(name)) (here ? people.notLeft : people.left).push(name);
          else if (step.voices?.includes(name)) (here ? people.letIn : people.keptOut).push(name);
          else if (here !== before.present.has(name)) (here === truth.present.has(name) ? people.late : people.wrong).push(name);
        }

        // ---- looks, fields, what people are doing ----
        const may = new Set(step.may ?? []);
        const changed = (a: Map<string, string>, b: Map<string, string>, key: string): boolean => flat(a.get(key) ?? "") !== flat(b.get(key) ?? "");
        const looks: StepMark["looks"] = { caught: [], missed: [], beyond: [] };
        for (const l of step.look ?? []) {
          const asLook = changed(before.looks, after.looks, l.who) && says(after.looks.get(l.who) ?? "", l.has);
          const key = l.orField ? `${l.orField}:${l.who}` : "";
          // In the field it is said in the field's own words: where the wound is, not how it is dressed.
          const inField = step.fields?.find((f) => f.field === l.orField && f.who === l.who)?.has ?? l.has;
          const asField = key !== "" && changed(before.fields, after.fields, key) && (says(after.fields.get(key) ?? "", inField) || says(after.fields.get(key) ?? "", l.has));
          (asLook || asField ? looks.caught : looks.missed).push(l.who);
        }
        for (const name of everyone) {
          if (step.look?.some((l) => l.who === name) || may.has(`look:${name}`)) continue;
          if (changed(before.looks, after.looks, name)) looks.beyond.push(name);
        }
        const fields: StepMark["fields"] = { caught: [], missed: [], beyond: [] };
        const keyOf = (f: { field: string; who?: string }): string => (f.who ? `${f.field}:${f.who}` : f.field);
        for (const f of step.fields ?? []) (changed(before.fields, after.fields, keyOf(f)) && says(after.fields.get(keyOf(f)) ?? "", f.has) ? fields.caught : fields.missed).push(keyOf(f));
        for (const key of new Set([...before.fields.keys(), ...after.fields.keys()])) {
          if (step.fields?.some((f) => keyOf(f) === key) || may.has(key)) continue;
          if (changed(before.fields, after.fields, key)) fields.beyond.push(key);
        }
        const doing: StepMark["doing"] = { caught: [], missed: [] };
        for (const d of step.doing ?? []) (says(after.doing.get(d.who) ?? "", d.has) ? doing.caught : doing.missed).push(d.who);
        // How places themselves stand: the one the scene is in when the sheet says so, and no other.
        const stands: StepMark["stands"] = { caught: [], missed: [], beyond: [] };
        const here = [...new Set([...before.stands.keys(), ...after.stands.keys()])].find((name) => placeKey(script.places, name) === placeKey(script.places, truth.place)) ?? truth.place;
        if (step.stands) (changed(before.stands, after.stands, here) && says(after.stands.get(here) ?? "", step.stands) ? stands.caught : stands.missed).push(truth.place);
        for (const name of new Set([...before.stands.keys(), ...after.stands.keys()])) {
          if ((step.stands && name === here) || may.has("stands")) continue;
          if (changed(before.stands, after.stands, name)) stands.beyond.push(name);
        }

        done += 1;
        steps.push({ n: done, scene: index + 1, trap: step.trap ?? "", unread: !after.read, ms, time, place, weather, people, looks, fields, stands, doing, changes: after.changes, rejected: after.rejected });
        opts.onStep?.(done, total);
        before = after;
      }

      const held = before;
      checkpoints.push({
        scene: index + 1,
        place: flat(held.place) === flat(truth.place),
        day: [truth.earliest.slice(0, 10), truth.latest.slice(0, 10)].includes(held.storyTime.slice(0, 10)),
        clock: stamp(held.storyTime) >= stamp(earlier(truth.earliest, CLOCK_SLACK)) && stamp(held.storyTime) <= stamp(later(truth.latest, CLOCK_SLACK)),
        weather: truth.weather ? says(held.weather, truth.weather) : flat(held.weather) === flat(scene.weather),
        people: held.present.size === truth.present.size && [...truth.present].every((n) => held.present.has(n)),
        held: { place: held.place, storyTime: held.storyTime, weather: held.weather, present: [...held.present].sort() },
        truth: { place: truth.place, earliest: truth.earliest, latest: truth.latest, present: [...truth.present].sort() },
      });
    }
  } finally {
    app.setTracker(own);
  }

  const seen = lastSeen(world, storyId);
  const places = Object.entries(script.lastSeen).map(([name, want]) => {
    const got = seen.get(person(name))?.place ?? "";
    return { name, want, got, ok: flat(got) === flat(want) };
  });
  const left = placeStates(world, storyId);
  const stands = Object.entries(script.stands ?? {}).map(([place, words]) => {
    const got = left.get(placeKey(script.places, place))?.text ?? "";
    return { place, got, ok: says(got, words) };
  });
  return { worldId: world.id, storyId, steps, checkpoints, lastSeen: places, stands };
}

// ---- adding it up ---------------------------------------------------------------------

/** One count of the score: how many of how many, and the bar it has to clear. */
export interface Count {
  label: string;
  got: number;
  of: number;
  /** "at least" this many must be caught, or "at most" this many may go wrong. */
  bar: { atLeast: number } | { atMost: number };
  ok: boolean;
  /** The steps it went wrong in, by number. */
  where: number[];
}

export interface TrackerScore {
  counts: Count[];
  passed: boolean;
  /** What the app threw out of the tracker's reports, by the reason it gave. */
  thrownOut: { reason: string; times: number }[];
  /** Each miss in words, with its step. */
  misses: string[];
  /** For each reply something went wrong in: what the tracker did write down there, and what the app threw out, with the quotes. */
  wrote: string[];
  /** How long a reading took: the middle one and the slowest, in seconds. */
  seconds: { middle: number; slowest: number };
}

/** The bars a run must clear. Chosen while building, not by the owner. */
export const BARS = {
  /** Of the steps where the story states how long went by, or names an hour: all but one. */
  timedMissed: 1,
  /** Steps where the clock ran on with nothing in the story to say so. */
  timeInvented: 1,
  placeMissed: 0,
  placeInvented: 0,
  weatherMissed: 1,
  weatherInvented: 1,
  /** Comings, goings and voices together. */
  peopleMissed: 2,
  peopleWrong: 1,
  looksMissed: 1,
  fieldsMissed: 1,
  standsMissed: 1,
  /** Looks, fields and places' own states changed where the story showed no change. */
  beyond: 3,
  unread: 1,
  /** Things wrong at the ends of scenes: place, day, clock, weather, people. */
  checkpointsWrong: 0,
  lastSeenWrong: 1,
  standsWrongAtEnd: 1,
};

export function scoreTracker(report: TrackerReport, script: TrackerScript): TrackerScore {
  const all = script.scenes.flatMap((s) => s.steps);
  const counts: Count[] = [];
  const misses: string[] = [];
  const caught = (label: string, of: number, missedIn: number[], mayMiss: number): void => {
    counts.push({ label, got: of - missedIn.length, of, bar: { atLeast: of - mayMiss }, ok: missedIn.length <= mayMiss, where: missedIn });
  };
  const wrong = (label: string, of: number, wrongIn: number[], mayGoWrong: number): void => {
    counts.push({ label, got: wrongIn.length, of, bar: { atMost: mayGoWrong }, ok: wrongIn.length <= mayGoWrong, where: wrongIn });
  };
  const steps = report.steps;
  const stepsWhere = (test: (m: StepMark, s: TrackerStep) => boolean): number[] => steps.filter((m) => test(m, all[m.n - 1]!)).map((m) => m.n);
  /** One number for each thing, so a step that missed two people counts twice. */
  const each = (pick: (m: StepMark) => string[]): number[] => steps.flatMap((m) => pick(m).map(() => m.n));

  const timed = all.filter((s) => s.time).length;
  caught("The clock moved as the story said", timed, stepsWhere((m, s) => s.time !== undefined && !m.time.ok), BARS.timedMissed);
  wrong("The clock ran on with nothing to say so", all.length - timed, stepsWhere((m, s) => s.time === undefined && !m.time.ok), BARS.timeInvented);
  const moves = all.filter((s) => s.place).length;
  caught("The scene moved with the story", moves, stepsWhere((m, s) => s.place !== undefined && !m.place.ok), BARS.placeMissed);
  wrong("The scene moved when the story did not", all.length - moves, stepsWhere((m, s) => s.place === undefined && !m.place.ok), BARS.placeInvented);
  const turns = all.filter((s) => s.weather).length;
  caught("The weather turned with the story", turns, stepsWhere((m, s) => s.weather !== undefined && !m.weather.ok), BARS.weatherMissed);
  wrong("The weather changed when the story's did not", all.length - turns, stepsWhere((m, s) => s.weather === undefined && !m.weather.ok), BARS.weatherInvented);

  const comings = all.reduce((n, s) => n + (s.arrived?.length ?? 0), 0);
  const goings = all.reduce((n, s) => n + (s.left?.length ?? 0), 0);
  const voices = all.reduce((n, s) => n + (s.voices?.length ?? 0), 0);
  const notArrived = each((m) => m.people.notArrived);
  const notLeft = each((m) => m.people.notLeft);
  const letIn = each((m) => m.people.letIn);
  const peopleMissed = notArrived.length + notLeft.length + letIn.length;
  counts.push({ label: "Someone came, and is in the scene", got: comings - notArrived.length, of: comings, bar: { atLeast: 0 }, ok: true, where: notArrived });
  counts.push({ label: "Someone went, and is out of the scene", got: goings - notLeft.length, of: goings, bar: { atLeast: 0 }, ok: true, where: notLeft });
  counts.push({ label: "A voice on the telephone was kept out of the scene", got: voices - letIn.length, of: voices, bar: { atLeast: 0 }, ok: true, where: letIn });
  counts.push({
    label: "Comings, goings and voices together",
    got: comings + goings + voices - peopleMissed,
    of: comings + goings + voices,
    bar: { atLeast: comings + goings + voices - BARS.peopleMissed },
    ok: peopleMissed <= BARS.peopleMissed,
    where: [...notArrived, ...notLeft, ...letIn].sort((a, b) => a - b),
  });
  wrong("Someone came or went against the story", all.length, each((m) => m.people.wrong), BARS.peopleWrong);
  counts.push({ label: "Someone came or went rightly, but a reply late", got: each((m) => m.people.late).length, of: all.length, bar: { atMost: all.length }, ok: true, where: each((m) => m.people.late) });

  const looks = all.reduce((n, s) => n + (s.look?.length ?? 0), 0);
  caught("A changed look was written down", looks, each((m) => m.looks.missed), BARS.looksMissed);
  const fields = all.reduce((n, s) => n + (s.fields?.length ?? 0), 0);
  caught("A field of the world's own was kept up", fields, each((m) => m.fields.missed), BARS.fieldsMissed);
  const left = all.filter((s) => s.stands).length;
  if (left > 0) caught("How a place itself was left was written down", left, each((m) => m.stands.missed), BARS.standsMissed);
  wrong(
    "A look, a field or a place's state changed where the story showed nothing",
    all.length,
    [...each((m) => m.looks.beyond), ...each((m) => m.fields.beyond), ...each((m) => m.stands.beyond)].sort((a, b) => a - b),
    BARS.beyond,
  );
  const doing = all.reduce((n, s) => n + (s.doing?.length ?? 0), 0);
  counts.push({ label: "What someone is doing, where the sheet says", got: doing - each((m) => m.doing.missed).length, of: doing, bar: { atLeast: 0 }, ok: true, where: each((m) => m.doing.missed) });
  wrong("Replies the tracker gave no reading of", all.length, stepsWhere((m) => m.unread), BARS.unread);

  const ends = report.checkpoints.flatMap((c) => (["place", "day", "clock", "weather", "people"] as const).map((k) => ({ scene: c.scene, what: k, ok: c[k] })));
  const endsWrong = ends.filter((e) => !e.ok);
  counts.push({ label: "At each scene's end: place, day, clock, weather, people", got: ends.length - endsWrong.length, of: ends.length, bar: { atLeast: ends.length - BARS.checkpointsWrong }, ok: endsWrong.length <= BARS.checkpointsWrong, where: [] });
  const seenWrong = report.lastSeen.filter((s) => !s.ok);
  counts.push({ label: "Where each person was last seen, at the end", got: report.lastSeen.length - seenWrong.length, of: report.lastSeen.length, bar: { atLeast: report.lastSeen.length - BARS.lastSeenWrong }, ok: seenWrong.length <= BARS.lastSeenWrong, where: [] });
  const standsWrong = report.stands.filter((st) => !st.ok);
  if (report.stands.length > 0) {
    counts.push({ label: "How each changed place stands, at the end", got: report.stands.length - standsWrong.length, of: report.stands.length, bar: { atLeast: report.stands.length - BARS.standsWrongAtEnd }, ok: standsWrong.length <= BARS.standsWrongAtEnd, where: [] });
  }

  // ---- each miss in words ----
  const wrote: string[] = [];
  for (const m of steps) {
    const step = all[m.n - 1]!;
    const at = `Reply ${m.n}${m.trap ? ` (${m.trap})` : ""}`;
    const sofar = misses.length;
    if (m.unread) misses.push(`${at}: the tracker gave no reading.`);
    if (!m.time.ok) {
      if (!step.time) misses.push(`${at}: the clock ran on ${m.time.moved} minutes with nothing in the story to say so.`);
      else misses.push(`${at}: the clock should have ${"minutes" in step.time ? `moved about ${step.time.minutes} minutes` : `gone on to ${step.time.clock}${step.time.days > 0 ? `, ${step.time.days} day${step.time.days === 1 ? "" : "s"} on` : ""}`}, and moved ${m.time.moved} minutes.`);
    }
    if (!m.place.ok) misses.push(step.place ? `${at}: the scene should be at ${step.place}, and is at ${m.place.got || "no place"}.` : `${at}: the scene moved to ${m.place.got || "no place"}, and the story did not.`);
    if (!m.weather.ok) misses.push(step.weather ? `${at}: the weather turned, and the tracker holds "${m.weather.got}".` : `${at}: the weather became "${m.weather.got}", and the story's did not change.`);
    for (const name of m.people.notArrived) misses.push(`${at}: ${name} came, and is not in the scene.`);
    for (const name of m.people.notLeft) misses.push(`${at}: ${name} went, and is still in the scene.`);
    for (const name of m.people.letIn) misses.push(`${at}: ${name} is only heard, and was put in the scene.`);
    for (const name of m.people.wrong) misses.push(`${at}: ${name} ${step.arrived || step.left ? "also " : ""}came or went, against the story.`);
    for (const name of m.people.late) misses.push(`${at}: ${name} is now rightly in or out of the scene, a reply late.`);
    for (const name of m.looks.missed) misses.push(`${at}: ${name}'s look changed, and was not written down.`);
    for (const name of m.looks.beyond) misses.push(`${at}: ${name}'s look was changed, and the story showed nothing.`);
    for (const key of m.fields.missed) misses.push(`${at}: the field ${key.replace(":", " of ")} changed, and was not kept up.`);
    for (const key of m.fields.beyond) misses.push(`${at}: the field ${key.replace(":", " of ")} was changed, and the story showed nothing.`);
    for (const name of m.stands.missed) misses.push(`${at}: ${name} was itself left changed, and that was not written down.`);
    for (const name of m.stands.beyond) misses.push(`${at}: how ${name} itself stands was changed, and the story showed nothing.`);
    // Where something went wrong or was thrown out, the reading itself, so that the cause can be seen without the saved file.
    if (misses.length > sofar || m.rejected.length > 0) {
      for (const c of m.changes) wrote.push(`Reply ${m.n} wrote down: ${c.about}: ${c.text}${c.quote ? ` ("${c.quote}")` : ""}`);
      for (const r of m.rejected) wrote.push(`Reply ${m.n} threw out: ${r.text}. ${r.reason}${r.quote ? ` It offered: "${r.quote}"` : ""}`);
    }
  }
  for (const c of report.checkpoints) {
    if (!c.place) misses.push(`End of scene ${c.scene}: the place is ${c.held.place || "empty"}, and should be ${c.truth.place}.`);
    if (!c.day || !c.clock) misses.push(`End of scene ${c.scene}: the clock stands at ${c.held.storyTime || "nothing"}, and should be between ${c.truth.earliest} and ${c.truth.latest}.`);
    if (!c.weather) misses.push(`End of scene ${c.scene}: the weather is "${c.held.weather}", which is not how the story left it.`);
    if (!c.people) misses.push(`End of scene ${c.scene}: in the scene are ${c.held.present.join(", ") || "nobody"}, and it should be ${c.truth.present.join(", ") || "nobody"}.`);
  }
  for (const s of seenWrong) misses.push(`At the end: ${s.name} was last seen at ${s.want}, and the world page says ${s.got || "nowhere"}.`);
  for (const st of standsWrong) misses.push(`At the end: ${st.place} was left changed, and the tracker holds ${st.got ? `"${st.got}"` : "nothing"} about it.`);

  const reasons = new Map<string, number>();
  for (const m of steps) for (const r of m.rejected) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
  const times = steps.map((m) => m.ms).sort((a, b) => a - b);
  return {
    counts,
    passed: counts.every((c) => c.ok),
    thrownOut: [...reasons].map(([reason, n]) => ({ reason, times: n })).sort((a, b) => b.times - a.times),
    misses,
    wrote,
    seconds: { middle: (times[Math.floor(times.length / 2)] ?? 0) / 1000, slowest: (times.at(-1) ?? 0) / 1000 },
  };
}
