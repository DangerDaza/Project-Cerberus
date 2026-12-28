// "Species of this world", on a world's Rule book page: the species a world
// has that the rule book does not. Each has its own name and words, and for
// the rules plays as one of the book's species, or as none of them. The app
// ships none: whatever is here, the world's maker wrote.

import { useEffect, useState, type FormEvent } from "react";
import type { SpeciesEntry } from "../../shared/rulebook.ts";
import {
  OWN_ABOUT_MOST,
  OWN_NAME_MOST,
  OWN_SPECIES_MOST,
  OWN_SPEED_HIGH,
  OWN_SPEED_LOW,
  OWN_TRAITS_MOST,
  OWN_TRAIT_MOST,
  ownSpeciesWords,
  type OwnSpecies,
  type OwnSpeciesInput,
} from "../../shared/rulebook-levels.ts";
import type { RulebookWorldView } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";

/** "a Fighter", "an Elf". */
const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

export function OwnSpeciesSection({ worldId, species, onChanged }: { worldId: string; species: OwnSpecies[]; onChanged: (view: RulebookWorldView) => void }) {
  const [book, setBook] = useState<SpeciesEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The one being written: one of the list, or a new one. */
  const [editing, setEditing] = useState<OwnSpecies | "new" | null>(null);

  useEffect(() => {
    let gone = false;
    api
      .rulebookEntries("species")
      .then((entries) => {
        if (!gone) setBook(entries.filter((e): e is SpeciesEntry => e.kind === "species"));
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, []);

  /** Writes the whole list with one of them added, changed or left out. */
  const write = (next: OwnSpeciesInput[]): Promise<void> =>
    api.setOwnSpecies(worldId, next).then((view) => {
      onChanged(view);
      setEditing(null);
      setError(null);
    });

  return (
    <section className="section" data-own-species>
      <div className="section-head">
        <h3>Species of this world</h3>
        <Button small onClick={() => setEditing("new")} disabled={!book || species.length >= OWN_SPECIES_MOST} data-own-species-add>
          Add a species
        </Button>
      </div>
      <p className="muted">
        The rule book has nine species. A world can have others of its own. Each gets its own name and your words about what they are like, and for the
        rules it plays as one of the book's species, or as none of them. They are offered beside the book's nine wherever a character is made.
      </p>
      {error && <Notice>{error}</Notice>}
      {species.length === 0 ? (
        <div className="empty">
          <p>This world has only the rule book's species.</p>
        </div>
      ) : (
        <div className="card-list">
          {species.map((s) => (
            <button key={s.id} type="button" className="list-row" data-own-species-of={s.name} onClick={() => setEditing(s)}>
              <div className="list-row-main">
                <div className="list-row-title">{s.name}</div>
                {s.about && <div className="list-row-sub">{s.about}</div>}
                <div className="list-row-sub" data-own-species-rules>
                  {ownSpeciesWords(s, book ?? [])}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      {editing && book && (
        <SpeciesForm
          book={book}
          existing={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(one) => write(editing === "new" ? [...species, one] : species.map((s) => (s.id === editing.id ? { ...one, id: s.id } : s)))}
          onRemove={editing === "new" ? undefined : () => write(species.filter((s) => s.id !== editing.id))}
        />
      )}
    </section>
  );
}

function SpeciesForm({
  book,
  existing,
  onSave,
  onRemove,
  onClose,
}: {
  book: SpeciesEntry[];
  existing: OwnSpecies | null;
  onSave: (one: OwnSpeciesInput) => Promise<void>;
  onRemove?: () => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [about, setAbout] = useState(existing?.about ?? "");
  const [like, setLike] = useState(existing?.like ?? "");
  const [speed, setSpeed] = useState(existing?.speed === null || existing?.speed === undefined ? "" : String(existing.speed));
  const [traits, setTraits] = useState((existing?.traits ?? []).join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = book.find((s) => s.id === like);

  const run = (work: () => Promise<void>): void => {
    setBusy(true);
    work().catch((err: unknown) => {
      setError(messageOf(err));
      setBusy(false);
    });
  };

  function save(e: FormEvent): void {
    e.preventDefault();
    const feet = speed.trim();
    if (feet !== "" && !/^\d+$/.test(feet)) {
      setError(`Their speed should be a whole number of feet from ${OWN_SPEED_LOW} to ${OWN_SPEED_HIGH}, or left empty.`);
      return;
    }
    run(() =>
      onSave({
        name,
        about,
        like: like || null,
        speed: feet === "" ? null : Number(feet),
        traits: traits
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      }),
    );
  }

  return (
    <Modal
      title={existing ? existing.name : "A species of this world"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="own-species-form" disabled={busy}>
            Save
          </Button>
          {onRemove && (
            <TakeAway title={`Take ${existing?.name ?? "this species"} away?`} sure="What is written of it goes for good. Anyone made as one keeps their sheet." disabled={busy} onTake={() => run(onRemove)}>
              Take this species away
            </TakeAway>
          )}
        </>
      }
    >
      <form id="own-species-form" className="form" onSubmit={save}>
        {error && <Notice>{error}</Notice>}
        <Field label="What they are called" hint="As one of them is called: a Dwarf, an Elf.">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={OWN_NAME_MOST} required autoComplete="off" />
        </Field>
        <Field label="What they are like" hint="In your own words, for you to read when a character is made. It is not sent to the narrator: what the narrator should know belongs in the world's lore.">
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} maxLength={OWN_ABOUT_MOST} rows={3} />
        </Field>
        <Field
          label="For the rules, they play as"
          hint={
            base
              ? `A character of this species has what the rule book gives ${aOr(base.name)}: ${base.traits.join(", ")}, a speed of ${base.speed}.`
              : "None of the book's species: a speed, and nothing else the rules know. Everything else about them is yours to play."
          }
        >
          <select value={like} onChange={(e) => setLike(e.target.value)} data-own-species-like>
            <option value="">None of the rule book's species</option>
            {book.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Speed, in feet" hint={`Left empty: ${base ? `${base.speed}, as ${aOr(base.name)}` : "30 feet"}.`}>
          <input inputMode="numeric" value={speed} onChange={(e) => setSpeed(e.target.value)} autoComplete="off" />
        </Field>
        <Field
          label="Traits of their own"
          hint={`One to a line, ${OWN_TRAITS_MOST} at most, each up to ${OWN_TRAIT_MOST} letters. They are written under a character's sheet when one is made, for you to play: the app applies none of them to a roll.`}
        >
          <textarea value={traits} onChange={(e) => setTraits(e.target.value)} rows={4} />
        </Field>
        {existing && <p className="muted">A sheet already made as this species keeps its numbers. Taking the species away changes no sheet.</p>}
      </form>
    </Modal>
  );
}
