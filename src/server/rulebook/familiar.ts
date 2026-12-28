// Playing by the rule book, the Full way: a familiar (docs/rulebook.md R91, src/shared/rulebook-familiar.ts).
//
// A familiar is a person of the world. The casting that calls it makes that person the first time and gives the same
// one a new form after that ("You can't have more than one familiar at a time"); its sheet is the stat block of the
// form, with one line that says whose it is. Coming into the scene is the same "cast" line as for anyone, and joining
// a fight is the same dice line, so Undo takes each back as it would for anyone.

import { classStateOf } from "../../shared/rulebook-classes.ts";
import { familiarName, familiarSummary, hasInvestment, type FamiliarForm } from "../../shared/rulebook-familiar.ts";
import { spiritKind } from "../../shared/rulebook-kind.ts";
import { applyEvent, type BookEvent, type Standing } from "../../shared/rulebook-full.ts";
import type { FamiliarOf } from "../../shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../shared/rulebook-sheet.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { setPresent } from "./companion.ts";
import { fightDo, fightNow } from "./fight.ts";
import { sceneIds, standingIn } from "./full.ts";
import { srd } from "./library.ts";
import { familiarLinks, setSheet, sheetOf } from "./light.ts";

/** The person in the world who is someone's familiar, or nothing. */
export function familiarOf(world: WorldDb, holderId: number): { personId: number; name: string; link: FamiliarOf } | null {
  for (const [personId, link] of familiarLinks(world)) {
    const person = link.of === holderId ? world.getPerson(personId) : undefined;
    if (person) return { personId, name: person.name, link };
  }
  return null;
}

/** Who came with a casting, and what the line that says so needs of them. */
export interface FamiliarCame {
  id: number;
  name: string;
  form: string;
  /**
   * How it came. "changed": they had it with them in another form ("you instead cause it to adopt a new eligible
   * form"). "back": it was gone, struck down or sent away, and is there again ("It reappears after you cast this spell
   * again"). "same": it was with them, in this very form.
   */
  how: "new" | "changed" | "back" | "same";
  /** What brings it to the Hit Points of its form, when it was not at them. */
  book?: BookEvent;
  stood?: { before: Standing; after: Standing; max: number };
}

/**
 * Someone's familiar takes the form asked for: the person is made the first time, and has a new sheet after that.
 * Nothing is put in the scene here; `familiarArrives` does that once the casting's own line is written.
 */
export function makeFamiliar(world: WorldDb, storyId: number, holder: { id: number; name: string }, form: FamiliarForm, opts: { fey?: boolean } = {}): FamiliarCame {
  const view = srd().entry(form.id);
  if (!view || view.entry.kind !== "creature") throw new UserError(`The rule book has no stat block for ${form.name}.`, 404);
  const numbers = sheetFromStatBlock(view.entry, view.statBlock).sheet;
  const had = familiarOf(world, holder.id);
  // "it is a Celestial, Fey, or Fiend (your choice) instead of a Beast": the one its sheet's page says, in whatever
  // form it comes, and a Fey where nothing says. A Druid's Wild Companion "is Fey".
  const kind = opts.fey ? "Fey" : ((had && spiritKind(sheetOf(world, had.personId).kind)) ?? "Fey");
  // Struck down it is in no scene (full.ts), so one look says whether it was with them.
  const here = !!had && sceneIds(world, storyId).includes(had.personId);
  const summary = familiarSummary(form.name, holder.name);
  let person = had ? world.getPerson(had.personId) : undefined;
  if (person) {
    // The same spirit in another shape: what the player wrote of it stays, and only the line that says what it looks like is written anew.
    world.updatePerson(person.id, { name: person.name, role: person.role, summary, look: person.look, voice: person.voice, sampleLines: person.sampleLines, want: person.want, refuses: person.refuses, notes: person.notes, privateNotes: person.privateNotes });
  } else {
    const taken = new Set(world.listPeople().map((p) => p.name));
    let name = familiarName(holder.name);
    for (let n = 2; taken.has(name); n++) name = `${familiarName(holder.name)} ${n}`;
    person = world.createPerson({
      name,
      role: "cast",
      summary,
      look: "",
      voice: "",
      sampleLines: "",
      want: "",
      refuses: "",
      notes: `Serves ${holder.name} and does as they say.`,
      // Where it came from is the player's to know. The narrator is told the line of plain words above and no word of the game.
      privateNotes: `The familiar ${holder.name} called with Find Familiar. Its sheet is the stat block of the form it has, and changes when it is given another.`,
    });
  }
  // classes/warlock/eldritch-invocation-options/investment-of-the-chain-master: "When you cast Find Familiar, you
  // infuse the summoned familiar with a measure of your eldritch power". So the sheet says whether this casting did.
  const invested = hasInvestment(classStateOf(sheetOf(world, holder.id)));
  setSheet(world, person.id, { ...numbers, kind, familiar: { of: holder.id, form: form.id, ...(opts.fey ? { fey: true } : {}), ...(invested ? { invested: true } : {}) } });
  // It comes at the Hit Points of its form, however it was when it was last here.
  const { standing: before, max } = standingIn(world, storyId, person.id);
  const whole = before.state === "up" && before.hp === max && before.temp === 0;
  const book: BookEvent | undefined = whole ? undefined : { type: before.state === "dead" ? "revive" : "set", personId: person.id, who: person.name, hp: max, max };
  return {
    id: person.id,
    name: person.name,
    form: form.name,
    how: !had ? "new" : !here ? "back" : had.link.form !== form.id ? "changed" : "same",
    ...(book ? { book, stood: { before, after: applyEvent(before, book), max } } : {}),
  };
}

/** The familiar is in the scene, and in the fight that is on, on the side of whoever it serves, with an Initiative of its own. */
export function familiarArrives(world: WorldDb, storyId: number, holder: { id: number }, came: { id: number; name: string }, opts: { writing: boolean }): void {
  setPresent(world, storyId, came, true);
  const fight = fightNow(world, storyId);
  if (!fight || fight.fighters.some((f) => f.personId === came.id)) return;
  // spells/spell-descriptions/find-familiar: "The familiar is an ally to you and your allies. It rolls its own Initiative and acts on its own turn."
  const side = fight.fighters.find((f) => f.personId === holder.id)?.side;
  if (side) fightDo(world, storyId, { do: "join", fighter: { personId: came.id, side, surprised: false } }, opts);
}

/**
 * The familiar someone called with Wild Companion, when it is in the scene: "the familiar is Fey and disappears when you
 * finish a Long Rest." The rest's line says it fades, and `feyLeaves` takes it out of the scene once that line is written.
 */
export function feyHere(world: WorldDb, storyId: number, holderId: number): { id: number; name: string } | null {
  const mine = familiarOf(world, holderId);
  return mine?.link.fey && sceneIds(world, storyId).includes(mine.personId) ? { id: mine.personId, name: mine.name } : null;
}

export function feyLeaves(world: WorldDb, storyId: number, gone: { id: number; name: string }): void {
  setPresent(world, storyId, gone, false);
}
