// How each person and place of a story came to be as they are.
//
// The tracker copies nothing into the scene: it keeps every change it read,
// with the words that showed it and the message they are in (see trackdb.ts).
// So the past of a line is already there, and this only lays it out. No AI is
// asked anything.
//
// One rule decides what is on it: only what THIS story wrote down. Every step
// is a change one of this story's own replies showed, with words of that
// reply, or one that was made by hand in it. Whoever plays has read every one
// of those lines already. So nothing of another story is here, not even how
// another story left a place (which "The world now" does show, once this
// story's clock has reached it): a line from a story this one has not been in
// would be a line its player has not read. A story nobody may read yet has no
// history at all. A reply that was undone, or swapped for another version,
// takes its steps with it, like everything else the tracker read in it.

import { flatten } from "../../shared/quote.ts";
import { LINE_LABEL, ownKey, type PastLine, type PastStep, type PersonLine, type TrackHistory } from "../../shared/tracker.ts";
import type { Entry } from "../db/rulesdb.ts";
import type { TrackBody } from "../db/trackdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { findPlace } from "./happenings.ts";
import { ownFields, placeKey } from "./tracker.ts";

/** What someone is in the middle of changes with nearly every reply, and is over as soon as it is read: it has no past worth a page. */
const MOMENTARY = new Set<string>(["doing"]);

const EMPTY: Omit<TrackHistory, "on"> = { people: [], places: [], scene: [] };

/** The newest step of a list of lines, as a place in the story, for putting the busiest first. */
const newest = (lines: PastLine[]): number => Math.max(0, ...lines.flatMap((l) => l.steps.map((s) => s.messageId ?? 0)));

export function trackHistory(world: WorldDb, storyId: number): Omit<TrackHistory, "on"> {
  const story = world.getStory(storyId);
  if (!story || story.sealed === 1) return EMPTY;
  const places = world.listPlaces();
  const deletedPlaces = new Set(world.listDeleted().places.map((p) => flatten(p.name)));
  const fields = new Map(ownFields(world).map((f) => [ownKey(f.id), f]));

  const rows = new Map<number, ReturnType<WorldDb["rawScene"]>>();
  const rowOf = (sceneId: number) => {
    if (!rows.has(sceneId)) rows.set(sceneId, world.rawScene(sceneId));
    return rows.get(sceneId);
  };
  const stepOf = (e: { body: { sceneId: number; at: number; messageId: number | null; quote: string } }, text: string, by: PastStep["by"]): PastStep | null => {
    const row = rowOf(e.body.sceneId);
    if (!row) return null;
    return { messageId: e.body.messageId, scene: row.seq, when: world.track.clockAt(storyId, row.id, row, e.body.at), text: text.trim(), quote: e.body.quote, by };
  };

  /**
   * The changes of one kept line, walked as the tracker itself reads them: a
   * reading does not touch a line that is fixed by hand, and words that only
   * say again what stood (a look carried into the next scene) are no change.
   * A line about a person or a scene is kept scene by scene, so one fixed by
   * hand stays fixed into the next scene only where it was carried there;
   * how a place stands is kept for the place, whatever the scene.
   */
  const walk = (entries: Entry<TrackBody>[], sceneByScene: boolean): PastStep[] => {
    const steps: PastStep[] = [];
    let text = "";
    let locked = false;
    let sceneId = -1;
    for (const e of entries) {
      if (sceneByScene && e.body.sceneId !== sceneId) {
        sceneId = e.body.sceneId;
        locked = false;
      }
      const byHand = e.body.origin === "hand";
      if (!byHand && locked) continue;
      locked = byHand ? e.body.lock === "on" : false;
      if (flatten(e.body.value) === flatten(text)) continue;
      const step = stepOf(e, e.body.value, e.body.origin);
      if (!step) continue;
      text = e.body.value;
      steps.push(step);
    }
    return steps.reverse();
  };

  const past = world.track.past(storyId);

  // ---- people, and the scene's own fields ----
  const byLine = new Map<string, { personId: number | null; field: string; entries: Entry<TrackBody>[] }>();
  for (const e of past.lines) {
    if (MOMENTARY.has(e.body.field)) continue;
    const key = `${e.personId ?? ""}|${e.body.field}`;
    const have = byLine.get(key);
    if (have) have.entries.push(e);
    else byLine.set(key, { personId: e.personId, field: e.body.field, entries: [e] });
  }
  const labelOf = (field: string, forPerson: boolean): string | null => {
    if (field in LINE_LABEL) return forPerson ? LINE_LABEL[field as PersonLine] : null;
    const own = fields.get(field);
    // A field that was taken off the list is not shown, whatever was kept in it.
    return own && (own.about === "person") === forPerson ? own.name : null;
  };
  const ofPerson = new Map<number, PastLine[]>();
  const scene: PastLine[] = [];
  for (const line of byLine.values()) {
    const label = labelOf(line.field, line.personId !== null);
    if (!label) continue;
    const steps = walk(line.entries, true);
    if (steps.length === 0) continue;
    const made: PastLine = { key: line.field, label, steps };
    if (line.personId === null) scene.push(made);
    else ofPerson.set(line.personId, [...(ofPerson.get(line.personId) ?? []), made]);
  }

  // ---- who came and went, as the story showed it ----
  const moves = new Map<number, PastStep[]>();
  for (const e of past.here) {
    if (e.personId === null) continue;
    const step = stepOf(e, e.body.apart ? "Only heard, not in the scene" : e.body.here ? "Came in" : "Left", "tracker");
    if (step) moves.set(e.personId, [step, ...(moves.get(e.personId) ?? [])]);
  }
  for (const [personId, steps] of moves) ofPerson.set(personId, [...(ofPerson.get(personId) ?? []), { key: "here", label: "Came and went", steps }]);

  const people: TrackHistory["people"] = [];
  for (const [personId, lines] of ofPerson) {
    // Someone who was deleted is on none of the tracker's pages, and comes back to them when put back.
    const person = world.getPerson(personId);
    if (!person || personId === story.player_id) continue;
    people.push({ personId, name: person.name, lines });
  }
  people.sort((a, b) => newest(b.lines) - newest(a.lines) || a.name.localeCompare(b.name));

  // ---- how places themselves were left, by this story alone ----
  const byPlace = new Map<string, { name: string; entries: Entry<TrackBody>[] }>();
  for (const e of world.track.stands(storyId)) {
    const said = e.body.place ?? "";
    const key = placeKey(places, said);
    const listed = findPlace(places, said);
    // A place that was deleted from the world's list stays off this page too.
    if (!listed && deletedPlaces.has(key)) continue;
    const have = byPlace.get(key);
    if (have) have.entries.push(e);
    else byPlace.set(key, { name: listed?.name ?? said.trim(), entries: [e] });
  }
  const placesOut: TrackHistory["places"] = [];
  for (const place of byPlace.values()) {
    const steps = walk(place.entries, false);
    if (steps.length > 0) placesOut.push({ name: place.name, steps });
  }
  placesOut.sort((a, b) => (b.steps[0]?.messageId ?? 0) - (a.steps[0]?.messageId ?? 0) || a.name.localeCompare(b.name));

  scene.sort((a, b) => a.label.localeCompare(b.label));
  return { people, places: placesOut, scene };
}
