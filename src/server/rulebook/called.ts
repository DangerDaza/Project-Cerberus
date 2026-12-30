// Playing by the rule book, the Full way: a spirit that a spell of the world's own calls (docs/rulebook.md R200).
//
// The spirit is a person of the world, like a familiar (familiar.ts): made at the first casting, and given a new sheet
// at each one after that. It is on its caller's side, acts right after them, and is gone when it is down or the spell ends.

import { abilityModifier, type CalledOf, type Sheet } from "../../shared/rulebook-play.ts";
import type { Attack } from "../../shared/rulebook-attack.ts";
import { applyEvent, type BookEvent, type Standing } from "../../shared/rulebook-full.ts";
import type { Called, CalledForm } from "../../shared/rulebook-own-spell.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { setPresent } from "./companion.ts";
import { fightDo, fightNow } from "./fight.ts";
import { standingIn } from "./full.ts";
import { calledLinks, setSheet } from "./light.ts";

/** A spirit's sheet, cast with this spell slot by somebody with this spell attack bonus and Proficiency Bonus. */
export function calledSheet(c: Called, form: CalledForm, at: { level: number; slot: number; attack: number; proficiency: number; of: number; spell: string }): Sheet {
  const attacks: Attack[] = form.attacks.map((a) => ({ name: a.name, reach: a.reach, span: a.span, bonus: at.attack, damage: [{ count: a.dice.count, sides: a.dice.sides, plus: a.plus + at.slot, kind: a.kind }], rider: a.rider ?? "" }));
  const swings = Math.floor(at.slot / 2);
  const names = attacks.map((a) => a.name);
  const NUMBERS = ["", "one", "two", "three", "four"];
  return {
    called: { of: at.of, spell: at.spell },
    scores: c.scores,
    proficiency: at.proficiency,
    skills: [],
    expertise: [],
    saves: [],
    tools: [],
    kind: c.kind,
    size: c.size,
    vitals: {
      hpMax: c.hp + c.hpMore * Math.max(0, at.slot - at.level) + (form.hp ?? 0),
      ac: c.ac + at.slot + (form.ac ?? 0),
      speed: c.speed + (form.speed ?? 0),
      initiative: abilityModifier(c.scores.dex),
      resist: form.resist ?? [],
      immune: form.immune ?? [],
      vulnerable: [],
      deathSaves: false,
      ...(form.proof?.length ? { proof: form.proof } : {}),
    },
    attacks,
    ...(swings > 1 && names[0] ? { multiattack: `The ${c.name.toLowerCase()} makes ${NUMBERS[swings]} ${names[0]} attacks.` } : {}),
  } as Sheet;
}

export interface SpiritCame {
  id: number;
  name: string;
  book?: BookEvent;
  stood?: { before: Standing; after: Standing; max: number };
}

/** The spirit takes the form asked for. Nothing is put in the scene here: `spiritArrives` does that after the casting's line. */
export function callSpirit(world: WorldDb, storyId: number, holder: { id: number; name: string }, spell: string, c: Called, form: string, at: { level: number; slot: number; attack: number; proficiency: number }): SpiritCame {
  const which = c.forms.find((f) => f.name === form) ?? c.forms[0];
  if (!which) throw new UserError(`${spell} says nothing of what it calls.`, 409);
  const mine = [...calledLinks(world)].find(([, link]: [number, CalledOf]) => link.of === holder.id && link.spell === spell)?.[0];
  const summary = `A spirit ${holder.name} called with magic: ${c.name}${c.forms.length > 1 ? `, ${which.name}` : ""}. It fights beside ${holder.name} and does as they say.`;
  let person = mine === undefined ? undefined : world.getPerson(mine);
  if (person) world.updatePerson(person.id, { name: person.name, role: person.role, summary, look: person.look, voice: person.voice, sampleLines: person.sampleLines, want: person.want, refuses: person.refuses, notes: person.notes, privateNotes: person.privateNotes });
  else {
    const taken = new Set(world.listPeople().map((p) => p.name));
    const base = `${holder.name}'s ${c.name}`;
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    person = world.createPerson({ name, role: "cast", summary, look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: `Serves ${holder.name} and does as they say.`, privateNotes: `The spirit ${holder.name} calls with ${spell}. Each casting writes its sheet anew.` });
  }
  setSheet(world, person.id, calledSheet(c, which, { ...at, of: holder.id, spell }));
  const { standing: before, max } = standingIn(world, storyId, person.id);
  const whole = before.state === "up" && before.hp === max && before.temp === 0;
  const book: BookEvent | undefined = whole ? undefined : { type: before.state === "dead" ? "revive" : "set", personId: person.id, who: person.name, hp: max, max };
  return { id: person.id, name: person.name, ...(book ? { book, stood: { before, after: applyEvent(before, book), max } } : {}) };
}

/** It is in the scene, and in the fight that is on, on its caller's side and right after them. */
export function spiritArrives(world: WorldDb, storyId: number, holder: { id: number }, came: { id: number; name: string }, opts: { writing: boolean }): void {
  setPresent(world, storyId, came, true);
  const fight = fightNow(world, storyId);
  const side = fight?.fighters.find((f) => f.personId === holder.id)?.side;
  if (side && !fight!.fighters.some((f) => f.personId === came.id)) fightDo(world, storyId, { do: "join", fighter: { personId: came.id, side, surprised: false } }, opts);
}
