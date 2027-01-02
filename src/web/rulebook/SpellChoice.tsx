// What a spell's words have its caster choose, on the spell form and under the fight's buttons: a skill, a damage type,
// an ability, or the creature somebody becomes (docs/rulebook.md R289). A creature is listed with its Challenge Rating,
// and only those none of the ones picked is too low for.

import type { ReactNode } from "react";
import type { SpellView } from "../../shared/rulebook-spells.ts";
import { ratingValue } from "../../shared/rulebook-polymorph.ts";

type Choice = NonNullable<SpellView["choice"]>;

/** What can be chosen for these, by its place in the list. */
const open = (choice: Choice, aimed: readonly number[]): number[] => {
  const most = Math.min(...aimed.map((id) => choice.limits?.[id] ?? Infinity));
  return choice.options.flatMap((_, i) => (choice.ratings && ratingValue(choice.ratings[i]!) > most ? [] : [i]));
};

/** What was chosen, when it can be chosen for these; nothing otherwise. */
export const choiceFor = (choice: Choice | undefined, chosen: string, aimed: readonly number[]): string =>
  choice && open(choice, aimed).some((i) => choice.options[i] === chosen) ? chosen : "";

/** The forms of their own that some of those picked were given, as a casting asks for them. */
export function choicesFor(choice: Choice | undefined, each: Readonly<Record<number, string>>, aimed: readonly number[]): { choices?: Record<number, string> } {
  if (!choice?.each) return {};
  const own = aimed.flatMap((id) => (choiceFor(choice, each[id] ?? "", [id]) ? [[id, each[id]!] as const] : []));
  return own.length > 0 ? { choices: Object.fromEntries(own) } : {};
}

const optionsOf = (choice: Choice, aimed: readonly number[]): ReactNode =>
  open(choice, aimed).map((i) => (
    <option key={choice.options[i]} value={choice.options[i]}>
      {choice.options[i]}
      {choice.ratings ? ` (CR ${choice.ratings[i]})` : ""}
    </option>
  ));

export function ChoiceSelect({ choice, value, onChange, aimed, empty, label }: { choice: Choice; value: string; onChange: (to: string) => void; aimed: readonly number[]; empty: string; label?: string }) {
  return (
    <select {...(label ? { "aria-label": label } : {})} value={value} onChange={(e) => onChange(e.target.value)} data-cast-choice>
      <option value="">{choice.none ?? empty}</option>
      {optionsOf(choice, aimed)}
    </select>
  );
}

/** Animal Shapes: with two or more picked, each can be given a form of their own. */
export function EachChoice({ choice, each, onChange, aimed, nameOf }: { choice: Choice; each: Readonly<Record<number, string>>; onChange: (to: Record<number, string>) => void; aimed: readonly number[]; nameOf: (id: number) => string }) {
  if (!choice.each || aimed.length < 2) return null;
  return (
    <>
      {aimed.map((id) => (
        <select key={id} aria-label={`The ${choice.what} ${nameOf(id)} takes`} value={choiceFor(choice, each[id] ?? "", [id])} onChange={(e) => onChange({ ...each, [id]: e.target.value })} data-cast-choice-of={nameOf(id)}>
          <option value="">{nameOf(id)}: the same</option>
          {optionsOf(choice, [id])}
        </select>
      ))}
    </>
  );
}
