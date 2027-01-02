// Whoever changes shape by a stat block's own Shape-Shift: lycanthropes, a Doppelganger, an Imp, a Mimic, a Vampire
// (docs/rulebook.md R274). A Druid's Wild Shape and the spells that turn somebody into a beast are others
// (rulebook-shape.ts).
//
// What changes is little, and the book says it: "Its game statistics, other than its size, are the same in each form."
// So a form is a size, a Speed where it has one of its own, and what can be done in it at all: "Bite (Wolf or Hybrid Form
// Only)". Which form somebody is in is what the last line of it left on them, and with none they are in their true form.
//
// Pure.

import { words, type ActWords } from "./rulebook-actwords.ts";
import { DAMAGE_TYPES, type FlySpeed, type Vitals } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { CreatureSize, Sheet } from "./rulebook-play.ts";

export interface Form {
  /** What it is known by on the line, and what is chosen: "wolf", "hybrid", "humanoid-small". */
  id: string;
  /** The word a stat block marks with it: "Wolf or Hybrid Form Only". */
  tag: string;
  /** "a wolf", "half wolf, half human", for the line, the button and the narrator. */
  as: string;
  /** The size it has, where that is another than theirs. */
  size?: CreatureSize;
  /** Its own Speeds. Nothing said of them: what they have anyway. */
  speed?: number;
  fly?: FlySpeed;
  swim?: number;
  /** It has no wings: "its Fly Speed is available only in its true form". */
  grounded?: true;
  /** Their Multiattack is for another form. */
  single?: true;
  /** "While in bat form, the vampire can't speak." */
  mute?: true;
  /** "the vampire can't take any actions, speak, or manipulate objects", and "has Resistance to all damage". */
  mist?: true;
}

export interface Shift {
  name: string;
  bonus?: true;
  /** What they can become. */
  forms: readonly Form[];
  /** What they return to. */
  own: Form;
  /** The form they are in when nothing was said of one: their own, or for a Mimic the thing it looks like. */
  begins: string;
  /** "If the vampire isn't in sunlight or running water". */
  shaded?: true;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";
const SIZE = "Tiny|Small|Medium|Large|Huge|Gargantuan";
const WEARS = "Any equipment it is wearing or carrying isn[\u2019']t transformed\\.";
const sizeOf = (word: string): CreatureSize => word.toLowerCase() as CreatureSize;
const a = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
const OWN: Form = { id: "own", tag: "true", as: "what they truly are" };
const people = (grounded?: true): Form[] =>
  (["medium", "small"] as const).map((size) => ({ id: size === "small" ? "humanoid-small" : "humanoid", tag: "humanoid", as: size === "small" ? "a small person" : "a person", size, ...(grounded ? { grounded } : {}) }));

type Read = Pick<Shift, "forms" | "own"> & Partial<Pick<Shift, "begins" | "shaded">>;

const READS: readonly { says: RegExp; reads: (m: RegExpExecArray) => Read | undefined }[] = [
  // monsters-a-z/werewolf and the other lycanthropes
  {
    says: new RegExp(`^The ${IT} shape-shifts into an? (${SIZE}) (\\w+)-humanoid hybrid(?: form)? or an? (${SIZE}) (\\w+), or it returns to its true humanoid form\\. Its game statistics, other than its size, are the same in each form\\. ${WEARS}$`),
    reads: (m) =>
      m[2] !== m[4]
        ? undefined
        : {
            forms: [
              { id: "hybrid", tag: "hybrid", as: `half ${m[2]}, half human`, size: sizeOf(m[1]!) },
              { id: m[4]!, tag: m[4]!, as: a(m[4]!), size: sizeOf(m[3]!) },
            ],
            own: { id: "humanoid", tag: "humanoid", as: "a person" },
          },
  },
  // monsters-a-z/doppelganger, monsters-a-z/succubus, monsters-a-z/night-hag, and one that can be a giant besides
  {
    says: new RegExp(
      `^The ${IT} shape-shifts into a (?:Medium or Small|Small or Medium) Humanoid( or a (${SIZE}) Giant)?, or it returns to its true form\\. (?:Its game statistics, other than its size, are the same in each form|Other than its size, its game statistics are the same in each form|Its game statistics are the same in each form, except (its Fly Speed is available only in its true form))\\. ${WEARS}$`,
    ),
    reads: (m) => ({ forms: [...people(m[3] ? true : undefined), ...(m[1] ? [{ id: "giant", tag: "giant", as: "a giant", size: sizeOf(m[2]!) }] : [])], own: OWN }),
  },
  // monsters-a-z/imp, monsters-a-z/quasit
  {
    says: new RegExp(`^The ${IT} shape-shifts to resemble (.+), or it returns to its true form\\. Its game statistics are the same in each form, except for its Speed\\. ${WEARS}$`),
    reads: (m) => {
      const each = /^(?:or )?an? (\w+) \((?:Speed )?(\d+) ft\.(?:, (Fly|Climb|Swim) (\d+) ft\.)?\)$/;
      const forms = m[1]!.split(/(?<=\)),? /).map((said): Form | undefined => {
        const f = each.exec(said);
        return f ? { id: f[1]!, tag: f[1]!, as: a(f[1]!), speed: Number(f[2]), ...(f[3] === "Fly" ? { fly: { feet: Number(f[4]) } } : { grounded: true as const }), ...(f[3] === "Swim" ? { swim: Number(f[4]) } : {}) } : undefined;
      });
      return forms.every((f): f is Form => f !== undefined) ? { forms, own: OWN } : undefined;
    },
  },
  // monsters-a-z/mimic
  {
    says: new RegExp(`^The ${IT} shape-shifts to resemble a Medium or Small object while retaining its game statistics, or it returns to its true blob form\\. ${WEARS}$`),
    reads: () => ({
      forms: [
        { id: "object", tag: "object", as: "a thing that nobody would look at twice", size: "medium" },
        { id: "object-small", tag: "object", as: "a small thing that nobody would look at twice", size: "small" },
      ],
      own: { id: "blob", tag: "blob", as: "a shapeless thing" },
      begins: "object",
    }),
  },
  // monsters-a-z/vampire
  {
    says: new RegExp(
      `^If the (${IT}) isn[\u2019']t in sunlight or running water, it shape-shifts into a (${SIZE}) bat \\(Speed (\\d+) ft\\., Fly Speed (\\d+) ft\\.\\) or a (${SIZE}) cloud of mist \\(Speed (\\d+) ft\\., Fly Speed (\\d+) ft\\. \\[hover\\]\\), or it returns to its \\1 form\\. Anything it is wearing transforms with it\\. While in bat form, .+ While in mist form, the \\1 can[\u2019']t take any actions, speak, or manipulate objects\\. .+ It has Resistance to all damage, except the damage it takes from sunlight\\.$`,
    ),
    reads: (m) => ({
      forms: [
        { id: "bat", tag: "bat", as: "a bat", size: sizeOf(m[2]!), speed: Number(m[3]), fly: { feet: Number(m[4]) }, single: true, mute: true },
        { id: "mist", tag: "mist", as: "a cloud of mist", size: sizeOf(m[5]!), speed: Number(m[6]), fly: { feet: Number(m[7]), hover: true }, single: true, mute: true, mist: true },
      ],
      own: { ...OWN, tag: m[1]! },
      shaded: true,
    }),
  },
];

/** Reads a Shape-Shift, or nothing for any other action. */
export function readShift(act: ActWords): Shift | undefined {
  if (act.reaction || act.trait || act.legend) return undefined;
  const text = words(act.text);
  for (const { says, reads } of READS) {
    const m = says.exec(text);
    const read = m && reads(m);
    if (read) return { name: words(act.name), ...(act.bonus ? { bonus: true as const } : {}), begins: read.own.id, ...read, text };
  }
  return undefined;
}

const known = new Map<string, Shift | undefined>();
/** The Shape-Shift an action is, read once for each: a fight asks often, and nearly nothing is one. */
function shiftIn(act: ActWords): Shift | undefined {
  if (!act.text.includes("shape-shifts") || act.reaction || act.trait || act.legend) return undefined;
  const key = `${act.bonus ? "bonus/" : ""}${act.name}/${act.text}`;
  if (!known.has(key)) known.set(key, readShift(act));
  return known.get(key);
}
/** That of a sheet: nobody has two. */
export function shiftOf(sheet: { acts?: readonly ActWords[] } | undefined): Shift | undefined {
  for (const act of sheet?.acts ?? []) {
    const shift = shiftIn(act);
    if (shift) return shift;
  }
  return undefined;
}

export const formsOf = (shift: Shift): Form[] => [...shift.forms, shift.own];
/** The form somebody is in now, by what lasts on them. */
export function formNow(shift: Shift, on: readonly Given[], personId: number): Form {
  const id = on.findLast((g) => g.what === "formed" && g.personId === personId && g.source === shift.name)?.word ?? shift.begins;
  return formsOf(shift).find((f) => f.id === id) ?? shift.own;
}

const ONLY = /\((\w+(?: or \w+)*) Form Only\)/;
/** Whether something of theirs can be done in a form: "Bite (Wolf or Hybrid Form Only)" as a wolf, and not as a person. */
export const fitsForm = (name: string, form: Pick<Form, "tag">): boolean => ((m) => !m || m[1]!.toLowerCase().split(" or ").includes(form.tag))(ONLY.exec(name));

/** Their sheet in the form they are in now: what it has a Speed for, and how large they are and what they can do in it. */
export function inForm(sheet: Sheet, on: readonly Given[], personId: number): Sheet {
  const shift = shiftOf(sheet);
  return shift ? asForm(sheet, shift, formNow(shift, on, personId)) : sheet;
}

/** The same for one form of theirs, whichever they are in. */
export function asForm(sheet: Sheet, shift: Shift, form: Form): Sheet {
  const { vitals, multiattack, casting, ...rest } = sheet;
  const acts = (sheet.acts ?? []).filter((act) => shiftIn(act) !== undefined || ((act.trait || !form.mist) && fitsForm(act.name, form)));
  return {
    ...rest,
    ...(form.size ? { size: form.size } : {}),
    acts,
    attacks: form.mist ? [] : (sheet.attacks ?? []).filter((x) => fitsForm(x.name, form)),
    ...(multiattack !== undefined && !form.single ? { multiattack } : {}),
    ...(casting && !form.mist ? { casting } : {}),
    ...(vitals ? { vitals: formVitals(vitals, form) } : {}),
  };
}

function formVitals(vitals: Vitals, form: Form): Vitals {
  const { fly, swim: swam, ...rest } = vitals;
  const wings = form.fly ?? (form.grounded || form.speed !== undefined ? undefined : fly);
  // A form with Speeds of its own has those alone.
  const swim = form.swim ?? (form.speed !== undefined ? undefined : swam);
  return { ...rest, speed: form.speed ?? vitals.formSpeeds?.[form.tag] ?? vitals.speed, ...(wings ? { fly: wings } : {}), ...(swim ? { swim } : {}), ...(form.mist ? { resist: [...DAMAGE_TYPES] } : {}) };
}

/**
 * How much of what is theirs can be done in a form: attacks and actions, more than one blow with an action, and wings.
 * It is what an enemy changes shape for: a Werewolf has neither its Bite as a person nor its bow as a wolf.
 */
const openIn = (sheet: Sheet, shift: Shift, form: Form): number =>
  ((now) => (now.attacks ?? []).length + (now.acts ?? []).length + (now.multiattack ? 1 : 0) + (now.vitals?.fly ? 1 : 0))(asForm(sheet, shift, form));

/** The form in which more is open to them than in the one they are in, or nothing. `sheet`: their own, in no form. */
export function betterForm(sheet: Sheet, shift: Shift, now: Form): Form | undefined {
  const best = formsOf(shift).reduce((b, f) => (openIn(sheet, shift, f) > openIn(sheet, shift, b) ? f : b), now);
  return best.id === now.id ? undefined : best;
}

/** Why an attack that is theirs is not there in the form they are in, or nothing. `wanted`: its name in small letters. */
export function barredWhy(sheet: Sheet, on: readonly Given[], who: { id: number; name: string }, wanted: string): string {
  const shift = shiftOf(sheet);
  const now = shift && formNow(shift, on, who.id);
  const attack = (sheet.attacks ?? []).find((a) => a.name.toLowerCase() === wanted);
  return shift && now && attack ? `${who.name} has the shape of ${now.as} now, and no ${attack.name.replace(ONLY, "").trim()} in it. ${shift.name} comes first.` : "";
}

// ---- the line's words -----------------------------------------------------------------------------

export const shiftSays = (who: string, shift: Shift, to: Form): string => (to.id === shift.own.id && to.tag === "true" ? `${who} is back in their own shape.` : to.id === shift.own.id && to.tag === "humanoid" ? `${who} is a person again.` : to.id === "own" ? `${who} is back in their own shape.` : `${who} becomes ${to.as}.`);
/** What a choice of form is called: "Half wolf, half human (Large)". */
export const formTitle = (form: Form): string => `${form.as[0]!.toUpperCase()}${form.as.slice(1)}${form.size ? ` (${form.size[0]!.toUpperCase()}${form.size.slice(1)})` : ""}`;
/** What they can do in no other form, for a button. */
export const onlyIn = (sheet: Pick<Sheet, "attacks" | "acts">, form: Form): string[] => [...(sheet.attacks ?? []), ...(sheet.acts ?? [])].filter((x) => ONLY.test(x.name) && fitsForm(x.name, form)).map((x) => x.name.replace(/ \([^)]*\)$/, ""));

/** Why a Vampire that is mist does nothing with its action: "the vampire can't take any actions, speak, or manipulate objects". */
export const mistWhy = "As mist they can take no action. Shape-Shift gives them their own shape again.";
/** Why no spell that has to be spoken is cast by somebody who cannot speak in the form they are in, or nothing. */
export const muteWhy = (sheet: Pick<Sheet, "acts">, on: readonly Given[], personId: number, who: string): string =>
  ((shift) => ((now) => (now?.mute ? `${who} cannot speak as ${now.as}, and so casts no spell with a Verbal component.` : ""))(shift && formNow(shift, on, personId)))(shiftOf(sheet));
/** What the narrator is told of it for as long as it lasts. */
export const formTold = (g: Pick<Given, "as">): string => `has the shape of ${g.as ?? "something else"} now, and not their own`;
