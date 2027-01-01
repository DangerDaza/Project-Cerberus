// The subclasses a world has beside the one the rule book prints for each class: the part of the world's Rule book page
// that brings them in and saves them as files, and the question that takes one, in the steps that make a character, in
// going up a level and on a sheet. The app ships none.

import { isMulti } from "../../shared/rulebook-multi.ts";
import { sheetAs } from "../../shared/rulebook-played.ts";
import { originOf } from "../../shared/rulebook-levels.ts";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { SUBCLASS_LEVEL, classKeyOf, subclassOf } from "../../shared/rulebook-classes.ts";
import { CLASS_KEYS } from "../../shared/rulebook-classkeys.ts";
import { takeSubclass, takenOf, type Character, type Taken } from "../../shared/rulebook-levels.ts";
import type { MakerBook } from "../../shared/rulebook-maker.ts";
import type { RulebookWorldView, Sheet } from "../../shared/rulebook-play.ts";
import { SUBCLASSES_MOST, subclassFile, subclassFileName, type OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { canUntickPath, type PathHold } from "../../shared/rulebook-path-swap.ts";
import { pathAsks, pathOpen } from "../../shared/rulebook-subpath.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Field, Modal, Notice, ToldPick } from "../ui.tsx";
import { ClassPicks } from "./ClassPicks.tsx";
import { useBookWithFeats } from "./worldFeats.ts";

const upper = (word: string): string => `${word[0]!.toUpperCase()}${word.slice(1)}`;
const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

/** The world's own subclasses of one class. */
export const subclassesFor = (all: readonly OwnSubclass[], cls: string): OwnSubclass[] => all.filter((s) => s.cls === classKeyOf(cls));

/** Hands one to the browser as a file. */
function saveFile(s: OwnSubclass): void {
  const url = URL.createObjectURL(new Blob([subclassFile(s)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = subclassFileName(s);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function SubclassesSection({ worldId, subclasses, onChanged }: { worldId: string; subclasses: OwnSubclass[]; onChanged: (view: RulebookWorldView) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<OwnSubclass | null>(null);
  const [asking, setAsking] = useState<OwnSubclass | null>(null);

  async function bring(picked: File[]): Promise<void> {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const files = await Promise.all(picked.map(async (f) => ({ name: f.name, text: await f.text() })));
      const view = await api.importSubclasses(worldId, files);
      onChanged(view);
      setDone(`${files.length === 1 ? "The subclass is" : `${files.length} subclasses are`} in this world.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section" data-own-subclasses>
      <div className="section-head">
        <h3>Subclasses of this world</h3>
        <Button small disabled={busy || subclasses.length >= SUBCLASSES_MOST} onClick={() => file.current?.click()} data-own-subclass-import>
          Bring in files
        </Button>
        <input
          ref={file}
          type="file"
          className="sr-only"
          aria-label="Subclass files"
          accept=".json,application/json"
          multiple
          tabIndex={-1}
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            if (picked.length > 0) void bring(picked);
          }}
        />
      </div>
      <p className="muted">
        The rule book prints one subclass for each class. A world can have others, each from a file of its own. From level {SUBCLASS_LEVEL} they are offered beside the
        book's wherever a character of that class is made, goes up a level or has a sheet. Several files can be brought in at once, and one this world has already is
        replaced by the new file.
      </p>
      {error && <Notice>{error}</Notice>}
      {done && !error && <Notice kind="ok">{done}</Notice>}
      {subclasses.length === 0 ? (
        <div className="empty">
          <p>This world has only the rule book's subclasses.</p>
        </div>
      ) : (
        CLASS_KEYS.filter((key) => subclasses.some((s) => s.cls === key)).map((key) => (
          <div key={key} className="field" role="group" aria-label={upper(key)}>
            <span className="field-label">{upper(key)}</span>
            <div className="card-list">
              {subclassesFor(subclasses, key).map((s) => (
                <button key={s.id} type="button" className="list-row" data-own-subclass={s.id} onClick={() => setOpen(s)}>
                  <div className="list-row-main">
                    <div className="list-row-title">{s.name}</div>
                    {s.about && <div className="list-row-sub">{s.about}</div>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))
      )}
      {open && !asking && (
        <Modal
          title={`${open.name}, ${aOr(upper(open.cls))}'s subclass`}
          onClose={() => setOpen(null)}
          footer={
            <>
              <Button onClick={() => setOpen(null)}>Close</Button>
              <Button look="primary" onClick={() => saveFile(open)} data-own-subclass-save>
                Save as a file
              </Button>
              <Button onClick={() => setAsking(open)} data-own-subclass-remove>
                Take it out of this world
              </Button>
            </>
          }
        >
          {open.about && <p>{open.about}</p>}
          <SubclassFeatures own={open} />
        </Modal>
      )}
      {asking && (
        <ConfirmDelete
          title={`Take ${asking.name} out of this world?`}
          word="Take it out"
          onKeep={() => setAsking(null)}
          onDelete={async () => {
            onChanged(await api.removeSubclass(worldId, asking.id));
            setAsking(null);
            setOpen(null);
            setDone(null);
          }}
        >
          <p>
            Whoever has it plays without its features until it is brought in again. Their sheet remembers that they took it, and what they chose. Save it as a file first if
            you have none.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}

/** Every feature of one, for reading. */
export function SubclassFeatures({ own }: { own: OwnSubclass }) {
  return (
    <div className="sheet-gives" data-own-subclass-features>
      <ul>
        {own.features.map((f) => (
          <li key={`${f.level}-${f.name}`}>
            <b>{f.name}</b> <span className="fine">Level {f.level}.</span>
            <span className="gives-does">{f.does}</span>
            {(f.picks ?? []).map((p) => (
              <ul key={p.id}>
                {p.options.map((o) => (
                  <li key={o.id}>
                    <b>{o.name}</b> <span className="gives-does">{o.does}</span>
                  </li>
                ))}
              </ul>
            ))}
            {f.yours && <span className="gives-does fine">Left to you: {f.yours}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What a subclass is and what it gives, level by level: said beside its name, before it is taken. */
const subclassWords = (s: OwnSubclass): ReactNode => (
  <>
    {s.about}
    {s.features.map((f) => (
      <span className="told-line" key={`${f.level}/${f.name}`}>
        <b>
          Level {f.level}, {f.name}.
        </b>{" "}
        {f.does}
      </span>
    ))}
  </>
);

/**
 * Which subclass they have, and what it lets them choose. Where the world has none of its own for the class it is the
 * one tick the book leaves. `printed` is the name of the book's, or null where it cannot be taken by itself.
 */
export function SubclassPicks({
  cls,
  printed,
  subclasses,
  taken,
  sheet,
  spells,
  onChange,
  held,
  mark,
}: {
  cls: Pick<ClassEntry, "id" | "name">;
  printed: string | null;
  subclasses: readonly OwnSubclass[];
  taken: Taken;
  /** Their level and scores, for how much there is to choose. */
  sheet: Pick<Sheet, "scores" | "proficiency" | "character">;
  spells: readonly SpellEntry[];
  onChange: (next: Taken) => void;
  /** For someone whose subclass is saved: what of it stays, now or with the level they are going up to. Left out while someone is being made. */
  held?: { hold: PathHold; phase: "now" | "rising" } | undefined;
  /** Where the question stands: "maker", "level" or "sheet". */
  mark: string;
}) {
  const list = subclassesFor(subclasses, cls.id);
  const { own, path } = taken;
  const asks = own ? pathAsks(own, sheet, { spells }) : [];
  if (list.length === 0 && !path) {
    if (printed === null) return null;
    return (
      <label className="check">
        <input type="checkbox" checked={taken.printed} onChange={(e) => onChange({ printed: e.target.checked })} {...{ [`data-${mark}-subclass`]: "" }} />
        <span>
          Their subclass is the {printed}
          <span className="field-hint">The one subclass the rule book prints for {aOr(cls.name)}. Its features come with each level, and what it lets them use is under Features while playing.</span>
        </span>
      </label>
    );
  }
  const lost = path && !own;
  // The subclass itself is chosen once. One this world no longer has holds nobody.
  const kept = held && own && own.id === held.hold.id ? held : undefined;
  const heldOf = (id: string) => kept?.hold.picks[id.slice("own-".length)];
  return (
    <div className="field" role="group" aria-label="Subclass" data-subclass-picks={mark}>
      <ToldPick
        label="Their subclass"
        hint={kept ? "Chosen once: it stays as saved, unless they are made anew from their class." : "Its features come with each level, and what it lets them use is under Features while playing."}
        disabled={!!kept}
        // Chosen for good, the others are not there to be read past.
        options={[
          { id: "", name: "Not chosen yet" },
          ...(printed !== null ? [{ id: "printed", name: printed, about: "The one the rule book prints for the class." }] : []),
          ...(lost ? [{ id: path.id, name: "One this world no longer has" }] : []),
          ...list.map((s) => ({ id: s.id, name: s.name, about: subclassWords(s) })),
        ].filter((o) => !kept || o.id === path?.id)}
        value={path ? path.id : taken.printed ? "printed" : ""}
        onPick={(id) => {
          const next = list.find((s) => s.id === id);
          onChange(next ? { printed: false, own: next, path: { id: next.id, picks: next.id === path?.id ? path.picks : {} } } : { printed: id === "printed" });
        }}
        data-subclass-choose=""
      />
      {lost && <p className="muted">This world no longer has the subclass they took. Its features come back when its file is brought in again, on the world's Rule book page.</p>}
      {own && path && (
        <ClassPicks
          picks={asks.map((a) => ({ ...a, id: `own-${a.id}`, told: a.id !== "cantrips" && a.id !== "spells" }))}
          answers={Object.fromEntries(asks.map((a) => [`own-${a.id}`, path.picks[a.id] ?? []]))}
          held={
            kept && {
              stays: (id, option) => !canUntickPath(heldOf(id), kept.phase, path.picks[id.slice("own-".length)] ?? [], option),
              says: (id) => heldOf(id)?.[kept.phase === "now" ? "says" : "saysRising"],
            }
          }
          onChange={(next) => onChange({ printed: false, own, path: { id: path.id, picks: { ...path.picks, ...Object.fromEntries(asks.map((a) => [a.id, next[`own-${a.id}`] ?? []])) } } })}
        />
      )}
    </div>
  );
}

/** The same on the sheet of someone who is made already, once the world has a subclass for their class: folded when everything is chosen. */
export function SubclassOnSheet({
  subclasses,
  sheet: whole,
  cls,
  classes,
  background,
  species,
  full,
  held,
  onChange,
  onPicks,
}: {
  subclasses: OwnSubclass[];
  /** The sheet as the boxes hold it, or null while one of them holds no number. */
  sheet: Sheet | null;
  /** The class whose subclass it is. */
  cls: ClassEntry;
  /** The classes of the book, where those beside it are found. */
  classes: readonly ClassEntry[];
  background: BackgroundEntry | null;
  species: SpeciesEntry | null;
  full: boolean;
  /** What of the subclass they saved stays. */
  held?: { hold: PathHold; phase: "now" | "rising" } | undefined;
  /** Another subclass: the whole sheet, as the book's one may leave it. */
  onChange: (sheet: Sheet) => void;
  /** Only what it lets them choose. */
  onPicks: (character: Character) => void;
}) {
  // Somebody of several classes is seen here as one of this class alone.
  const sheet = useMemo(() => whole && sheetAs(whole, cls.id), [whole, cls.id]);
  const character = sheet?.character;
  const taken = takenOf(character);
  const [loaded, setBook] = useState<MakerBook | null>(null);
  const book = useBookWithFeats(loaded);
  const [error, setError] = useState<string | null>(null);
  const shown = !!character && character.level >= SUBCLASS_LEVEL && (subclassesFor(subclasses, cls.id).length > 0 || !!character.path);
  useEffect(() => {
    if (!shown || book) return;
    let gone = false;
    Promise.all([api.rulebookEntries("armor"), api.rulebookEntries("weapon"), api.rulebookEntries("spell")])
      .then(([armor, weapons, spells]) => {
        if (!gone)
          setBook({
            armor: armor.filter((e): e is ArmorEntry => e.kind === "armor"),
            weapons: weapons.filter((e): e is WeaponEntry => e.kind === "weapon"),
            spells: spells.filter((e): e is SpellEntry => e.kind === "spell"),
          });
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [shown, book]);
  const still = useMemo(() => (sheet && taken.own ? pathOpen(taken.own, sheet) : []), [sheet, taken.own]);
  const none = !taken.path && !taken.printed;
  // Open while something waits to be chosen when the sheet opens, and then as the player leaves it.
  const [open, setOpen] = useState(() => none || still.length > 0);
  if (!shown || !sheet || !character || !whole) return null;
  const printed = subclassOf(cls.id)?.name ?? null;
  return (
    <details className="sheet-gives sheet-born" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-sheet-subclass>
      <summary>
        <span className="field-label">{isMulti(whole.character) ? `Subclass as ${aOr(cls.name)}` : "Subclass"}</span>
        <span className="fine" data-subclass-sum>
          {taken.own?.name ?? (taken.printed ? printed : taken.path ? "One this world no longer has" : "Not chosen yet")}
          {still.length > 0 ? `. Still to choose: ${still.join(", ")}` : ""}
        </span>
      </summary>
      {error && <Notice>{error}</Notice>}
      {!book && !error && <p className="muted">Opening the rule book...</p>}
      {book && (
        <SubclassPicks
          cls={cls}
          printed={character.choices ? printed : null}
          subclasses={subclasses}
          taken={taken}
          sheet={sheet}
          spells={book.spells}
          onChange={(next) => {
            const origin = originOf(whole.character!, classes, background, species, book);
            if (!origin) return;
            const after = takeSubclass(whole, origin, next, full, cls.id);
            // The boxes are left alone while only an answer changes.
            if (next.path && next.path.id === taken.path?.id) onPicks(after.character!);
            else onChange(after);
          }}
          held={held}
          mark="sheet"
        />
      )}
      {taken.own && <p className="fine">Numbers it gives, such as Hit Points or Speed, are added when the sheet is played. The boxes below keep the numbers without it.</p>}
    </details>
  );
}
