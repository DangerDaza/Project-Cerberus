// What a species lets its people choose: a giant's gift, a dragon, a lineage or
// a legacy, a Human's Origin feat. Asked in the steps that make a character,
// and on the sheet of one who is made already, where what was never chosen can
// be, and what was changes only as the book lets it (rulebook-born-swap.ts).
// The questions are in src/shared/rulebook-born.ts.

import { useEffect, useMemo, useState } from "react";
import { bornAnswer, bornAsks, bornOpen, bornWith, type Born, type BornAsk, type BornBook } from "../../shared/rulebook-born.ts";
import { elfCantrip, type BornKeep } from "../../shared/rulebook-born-swap.ts";
import { SKILLS, TOOLS } from "../../shared/rulebook-play.ts";
import { askedOf, ownOrigins, type FeatFrom } from "../../shared/rulebook-feats.ts";
import type { Character } from "../../shared/rulebook-levels.ts";
import type { SpellEntry } from "../../shared/rulebook.ts";
import { api, messageOf } from "../api.ts";
import { Notice } from "../ui.tsx";
import { ClassPicks, type PickReading } from "./ClassPicks.tsx";
import { useWorldFeats } from "./worldFeats.ts";
import type { OwnFeat } from "../../shared/rulebook-own-feat.ts";

const TRADES: BornBook["trades"] = [...SKILLS, ...TOOLS].map((t) => ({ id: t.id, name: t.name }));

interface Props {
  /** Which of the book's species counts for them. */
  kin: string | undefined;
  background: string | null;
  /** The skills and tools they have without this. */
  has: readonly string[];
  /** Those they have Expertise in without this. */
  expert?: readonly string[];
  born: Born | undefined;
  /** The questions are about a feat from this place, of this character, and not about the species. */
  feat?: { from: FeatFrom; character: Character; /** Their other classes, whose feats are taken too. */ beside?: readonly Character[] };
  /** The feats and spell lists other feats of theirs have taken. */
  taken?: BornBook["taken"];
  /** What of the answers saved cannot be changed now. Left out while someone is being made. */
  keeps?: Partial<Record<keyof Born, BornKeep>>;
  onChange: (born: Born | undefined) => void;
}

/** The questions of a species, and what is asked of them with the answers so far. */
export function bornQuestions({ kin, background, has, expert, born, feat, taken }: Omit<Props, "onChange" | "keeps">, spells: readonly SpellEntry[], own: readonly OwnFeat[] = []): BornAsk[] {
  if (feat) return askedOf(own.length > 0 ? { ...feat.character, ownFeats: own } : feat.character, kin, feat.from, { spells, trades: TRADES, has, ...(expert ? { expert } : {}) }, feat.beside);
  return bornAsks(kin, born, { spells, trades: TRADES, has, background, own: ownOrigins(own), ...(taken ? { taken } : {}) });
}

export function BornPicks({ spells, keeps, reading, onChange, ...props }: Props & { spells: readonly SpellEntry[]; reading?: PickReading }) {
  const { born } = props;
  const asks = bornQuestions(props, spells, useWorldFeats());
  // A High Elf who chose no cantrip has the book's own, and it is shown as theirs.
  const shown = (id: keyof Born): string[] => (id === "cantrip" ? [elfCantrip(born) ?? ""].filter(Boolean) : bornAnswer(born, id));
  return (
    <ClassPicks
      picks={asks.map((a) => ({ id: a.id, feature: a.label, says: a.hint ?? "", count: a.count, options: a.options }))}
      answers={Object.fromEntries(asks.map((a) => [a.id, shown(a.id)]))}
      held={keeps && { stays: (id: string, option) => keeps[id as keyof Born]?.keep.some((x) => x.toLowerCase() === option.toLowerCase()) ?? false, says: (id: string) => keeps[id as keyof Born]?.says }}
      reading={reading}
      onChange={(next) => {
        // One question is answered at a time, and an answer can take another question's answers away with it.
        const changed = asks.find((a) => (next[a.id] ?? []).join("\n") !== shown(a.id).join("\n"));
        if (changed) onChange(bornWith(born, changed, next[changed.id] ?? []));
      }}
    />
  );
}

/** The same on the sheet of someone who is made already: folded once everything is chosen. */
export function BornOnSheet({ title, mark = "species", ...props }: Props & { title: string; mark?: string }) {
  const [spells, setSpells] = useState<SpellEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const own = useWorldFeats();
  const asks = useMemo(() => bornQuestions(props, spells ?? [], own), [props, spells, own]);
  const wanted = asks.some((a) => a.id === "cantrip" || a.id === "spells" || a.id === "learned");
  useEffect(() => {
    if (!wanted || spells) return;
    let gone = false;
    api
      .rulebookEntries("spell")
      .then((list) => {
        if (!gone) setSpells(list.filter((e): e is SpellEntry => e.kind === "spell"));
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [wanted, spells]);
  // Open while something waits to be chosen when the sheet opens, and then as the player leaves it.
  const [open, setOpen] = useState(() => bornOpen(asks, props.born).length > 0);
  if (asks.length === 0) return null;
  const still = bornOpen(asks, props.born);
  const chosen = asks.flatMap((a) => a.options.filter((o) => bornAnswer(props.born, a.id).includes(o.id)).map((o) => o.name));
  return (
    <details className="sheet-gives sheet-born" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} {...(mark === "species" ? { "data-sheet-born": "" } : { "data-sheet-feat": mark })}>
      <summary>
        <span className="field-label">{title}</span>
        <span className="fine" data-born-sum>
          {still.length > 0 ? `Still to choose: ${still.join(", ")}` : chosen.join(", ")}
        </span>
      </summary>
      {error && <Notice>{error}</Notice>}
      {wanted && !spells && !error ? <p className="muted">Opening the rule book...</p> : <BornPicks {...props} spells={spells ?? []} />}
    </details>
  );
}
