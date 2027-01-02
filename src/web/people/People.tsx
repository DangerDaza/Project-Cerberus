// Everyone in a world, as a wall of portraits: press one and their page opens.
// It does the work of the Character Workshop in the owner's own extension.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { isOnlyEnemy, keptNote, withoutEnemies } from "../../shared/enemies.ts";
import type { RulebookWorldView } from "../../shared/rulebook-play.ts";
import { hasExtras } from "../../shared/personfile.ts";
import { readCardFile, type CardRead } from "../../shared/stcard.ts";
import type { Person, WorldDetail } from "../../shared/types.ts";
import { href } from "../App.tsx";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete, DeletedList } from "../deleting.tsx";
import { loreApi } from "../lore/api.ts";
import { takeNewCharacter } from "../newCharacter.ts";
import { Face, shrinkPicture } from "../pictures.tsx";
import { PersonGoods } from "../rulebook/Goods.tsx";
import { SHEET_TO_OPEN, SheetForm, SheetLines, classLine } from "../rulebook/WorldRulebook.tsx";
import { Button, Notice } from "../ui.tsx";
import { personColour, usePeopleColour } from "./ColourPick.tsx";
import { PERSON_TABS, PersonForm, type PersonTab } from "./PersonForm.tsx";
import { peopleShown, type Whose } from "./shown.ts";

const WHOSE: [Whose, string][] = [
  ["all", "Everyone"],
  ["player", "You can play"],
  ["cast", "The narrator plays"],
];

/** Words an address may use for a tab, beside the tab's own. */
const TAB_WORDS: Record<string, PersonTab> = { relationships: "between", reputation: "word", knives: "secrets", told: "memory" };

/** Who the address names, and at which tab: `…/people/<their number>/<tab>`. */
export function personInAddress(hash: string): { id: number; tab: PersonTab | undefined; told: boolean } | null {
  const found = /\/people\/(\d+)(?:\/([a-z]+))?/.exec(hash);
  if (!found) return null;
  const word = found[2] ?? "";
  const tab = TAB_WORDS[word] ?? PERSON_TABS.find((t) => t === word);
  return { id: Number(found[1]), tab, told: word === "told" };
}

export function People({
  world,
  storyId = null,
  onChange,
  onWorld,
}: {
  world: WorldDetail;
  /** The story this page lies over, when it was opened from inside one: a character's page then speaks of that story. */
  storyId?: number | null;
  onChange: () => void;
  onWorld: (w: WorldDetail) => void;
}) {
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  /** Where their page opens, when an address asked for a tab. */
  const [openAt, setOpenAt] = useState<{ tab: PersonTab | undefined; told: boolean } | null>(null);
  // An address that names a character opens their page, at the tab it names. The address is left as it is
  // afterwards: Back closes the page, and a second Back leaves, as for any page that was opened by a press.
  const people = useRef(world.people);
  people.current = world.people;
  useEffect(() => {
    const read = (): void => {
      const named = personInAddress(window.location.hash);
      const person = named && people.current.find((p) => p.id === named.id);
      if (!named || !person) return;
      setOpenAt({ tab: named.tab, told: named.told });
      setEditing(person);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [world.id]);
  const [deleting, setDeleting] = useState<Person | null>(null);
  /** The new person is meant to be played: the form says so before anything is typed. */
  const [toPlay, setToPlay] = useState(false);
  // Come here by "New character": the form is open from the start.
  useEffect(() => {
    if (!takeNewCharacter(world.id)) return;
    setToPlay(true);
    setEditing("new");
  }, [world.id]);
  // A SillyTavern character card that has been read and waits in the form. Nothing is saved until Save is pressed.
  const [card, setCard] = useState<{ read: CardRead; picture: Blob | undefined; file: File } | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  // What became of the lorebook a card carried, once its person was saved.
  const [cardBook, setCardBook] = useState<{ text: string; bookId: number | null } | null>(null);
  const [reading, setReading] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  // In a world played by the rule book, a person's class, level and sheet are on their own page here.
  const [book, setBook] = useState<RulebookWorldView | null>(null);
  const [sheetOf, setSheetOf] = useState<Person | null>(null);
  /** Their sheet opens on the pages that make a character: they are to be given a class. */
  const [making, setMaking] = useState(false);
  const openSheetOf = (person: Person): void => {
    setMaking(false);
    setSheetOf(person);
  };
  const giveClass = (person: Person): void => {
    setMaking(true);
    setSheetOf(person);
  };
  const [goodsOf, setGoodsOf] = useState<Person | null>(null);
  useEffect(() => {
    let gone = false;
    void api
      .worldRulebook(world.id)
      .then((view) => {
        if (!gone) setBook(view);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [world.id]);
  const played = book !== null && book.setting.mode !== "off" ? book : null;
  // The play screen's Experience part leads here with someone's sheet to open.
  useEffect(() => {
    if (!played) return;
    const wanted = Number(window.sessionStorage.getItem(SHEET_TO_OPEN) ?? "");
    if (!wanted) return;
    window.sessionStorage.removeItem(SHEET_TO_OPEN);
    const person = world.people.find((p) => p.id === wanted);
    if (!person) return;
    // Their page is behind it, on the tab the sheet belongs to, so that closing the sheet shows what it says now.
    setEditing(person);
    openSheetOf(person);
  }, [played, world.people]);
  /** The Attributes tab of their page, in a world played by the rule book. */
  const attributes = (person: Person | "new"): ReactNode =>
    !played ? undefined : person === "new" ? (
      <p className="muted" data-person-class>
        This world is played by the rule book. Save them first: their class and level come next.
      </p>
    ) : (
      <div className="field person-class" data-person-class>
        <span className="field-label">Class and level</span>
        <span data-person-class-words>
          {classLine(played.sheets[person.id]) || (played.sheets[person.id] ? "A sheet with no class." : "No class yet.")}
        </span>
        <SheetLines person={person} view={played} />
        <div className="row">
          {classLine(played.sheets[person.id]) ? (
            <Button onClick={() => openSheetOf(person)} data-person-class-open data-sheet-of={person.name}>
              Class and sheet
            </Button>
          ) : (
            <>
              <Button onClick={() => giveClass(person)} data-person-class-open>
                Give them a class
              </Button>
              <Button onClick={() => openSheetOf(person)} data-sheet-of={person.name}>
                Their sheet
              </Button>
            </>
          )}
          <Button onClick={() => setGoodsOf(person)} data-goods-of={person.name}>
            Belongings
          </Button>
        </div>
      </div>
    );

  async function chooseCard(file: File | undefined): Promise<void> {
    if (!file) return;
    setReading(true);
    setCardError(null);
    try {
      const found = readCardFile(new Uint8Array(await file.arrayBuffer()));
      if (!found.ok) {
        setCardError(found.why);
        return;
      }
      const said = [...found.card.said];
      if (world.people.some((p) => p.name.toLowerCase() === found.card.person.name.toLowerCase())) {
        said.unshift(`This world already has someone called ${found.card.person.name}. Saving makes a second person of that name; it does not change the first.`);
      }
      // The card's picture is the character's picture. One that cannot be made small is left out, and the person still comes in.
      let picture: Blob | undefined;
      if (found.picture) {
        try {
          picture = await shrinkPicture(file);
        } catch {
          said.push("The card's picture could not be read as a picture, so they come in without one.");
        }
      }
      setCard({ read: { ...found.card, said }, picture, file });
    } catch (err) {
      setCardError(messageOf(err));
    } finally {
      setReading(false);
      if (chooser.current) chooser.current.value = "";
    }
  }

  const folk = withoutEnemies(world.people);
  const enemies = world.people.filter(isOnlyEnemy);
  const [keeping, setKeeping] = useState<number | null>(null);
  const [keepError, setKeepError] = useState<string | null>(null);
  async function keep(p: Person): Promise<void> {
    setKeeping(p.id);
    setKeepError(null);
    try {
      onWorld(await api.updatePerson(world.id, p.id, { ...p, privateNotes: keptNote(p.privateNotes) }));
    } catch (err) {
      setKeepError(messageOf(err));
    } finally {
      setKeeping(null);
    }
  }

  const colours = usePeopleColour();
  const [find, setFind] = useState("");
  const [whose, setWhose] = useState<Whose>("all");
  const shown = peopleShown(folk, find, whose);
  const findId = useId();

  /** One portrait on the wall. An enemy out of a fight has a button under it, to be put with everyone else. */
  const tile = (p: Person, enemy = false): ReactNode => (
    <li key={p.id} className="person-tile" data-person-row={p.name}>
      <button type="button" className="person-open" onClick={() => setEditing(p)}>
        <Face worldId={world.id} person={p} name={p.name} />
        {colours.on && <span className="person-dot" style={personColour(colours.of(p))} data-dot={p.name} />}
        <span className="person-words">
          <span className="person-name">{p.name}</span>{" "}
          <span className="person-line">{(played && classLine(played.sheets[p.id])) || p.summary || "No description yet."}</span>
        </span>
      </button>
      {enemy && (
        <Button small onClick={() => void keep(p)} disabled={keeping !== null} aria-label={`Keep ${p.name} in Characters`} data-keep={p.name}>
          Keep in Characters
        </Button>
      )}
    </li>
  );

  return (
    <section className="section">
      <div className="section-head">
        <h3>Everyone in this world</h3>
        <div className="row">
          <Button onClick={() => chooser.current?.click()} disabled={reading}>
            {reading ? "Reading the card…" : "Bring in a character"}
          </Button>
        </div>
        <input
          ref={chooser}
          type="file"
          // The last few can't be read. They can be chosen so that the reason is said, and not left for the person to guess.
          accept=".png,.json,image/png,application/json,.charx,.byaf,.yaml,.yml,.webp,.jpg,.jpeg"
          hidden
          aria-label="A character's file, from Cerberus or SillyTavern"
          onChange={(e) => void chooseCard(e.target.files?.[0])}
        />
      </div>
      {cardError && <Notice onDismiss={() => setCardError(null)}>{cardError}</Notice>}
      {cardBook && (
        <p className="fine" data-card-book role="status">
          {cardBook.text}{" "}
          {cardBook.bookId !== null && (
            <a href={href.lore(world.id, cardBook.bookId)}>
              Open it
            </a>
          )}
        </p>
      )}
      {folk.length > 0 && (
        <div className="people-bar">
          <label htmlFor={findId} className="sr-only">
            Find someone
          </label>
          <input id={findId} type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find someone" autoComplete="off" />
          <div className="people-whose" role="group" aria-label="Who is shown">
            {WHOSE.map(([id, word]) => (
              <button key={id} type="button" aria-pressed={whose === id} onClick={() => setWhose(id)}>
                {word}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="people-wall" data-people data-in-colour={colours.on ? "" : undefined}>
        <li className="person-tile">
          <button
            type="button"
            className="person-open person-new"
            onClick={() => {
              setToPlay(false);
              setEditing("new");
            }}
          >
            <span className="person-plus" aria-hidden="true">
              +
            </span>
            Add a character
          </button>
        </li>
        {shown.map((p) => tile(p))}
      </ul>
      {folk.length === 0 ? (
        <p className="muted">Nobody lives here yet. Add the character you'll play, and whoever they'll meet first.</p>
      ) : (
        shown.length === 0 && (
          <p className="muted" role="status">
            Nobody here matches that.
          </p>
        )
      )}
      {enemies.length > 0 && (
        <details className="section quest-closed" data-enemies>
          <summary>Enemies from fights ({enemies.length})</summary>
          <p className="fine">Made by the app so a fight has their numbers. They are left out of the lists you pick people from. Keep one who has come to matter, and they join everyone above.</p>
          {keepError && <Notice onDismiss={() => setKeepError(null)}>{keepError}</Notice>}
          <ul className="people-wall" data-in-colour={colours.on ? "" : undefined}>{enemies.map((p) => tile(p, true))}</ul>
        </details>
      )}
      {editing && (
        <PersonForm
          key={editing === "new" ? "new" : `${editing.id}:${openAt?.tab ?? ""}`}
          worldId={world.id}
          world={world}
          storyId={storyId}
          existing={editing === "new" ? undefined : editing}
          preset={editing === "new" && toPlay ? { role: "player" } : undefined}
          attributes={attributes(editing)}
          startAt={sheetOf !== null && editing !== "new" ? "attributes" : openAt?.tab}
          told={openAt?.told}
          onClose={() => {
            setEditing(null);
            setOpenAt(null);
          }}
          onSaved={(person) => {
            // A new character you can play, in a world played by the rule book: their class is asked next.
            const next = editing === "new" && played && person.role === "player" ? person : null;
            setEditing(null);
            setOpenAt(null);
            onChange();
            if (next) giveClass(next);
          }}
          onDelete={
            editing === "new"
              ? undefined
              : () => {
                  setDeleting(editing);
                  setEditing(null);
                }
          }
        />
      )}
      {goodsOf && <PersonGoods worldId={world.id} person={goodsOf} onClose={() => setGoodsOf(null)} />}
      {sheetOf && played && (
        <SheetForm
          worldId={world.id}
          person={sheetOf}
          existing={played.sheets[sheetOf.id]}
          own={played.species}
          subclasses={played.subclasses}
          backgrounds={played.backgrounds}
          feats={played.feats}
          full={played.setting.mode === "full"}
          rested={played.rested?.[sheetOf.id]}
          hold={played.holds?.[sheetOf.id]}
          pickHold={played.picksHeld?.[sheetOf.id]}
          pathHold={played.pathsHeld?.[sheetOf.id]}
          classHolds={played.classHolds?.[sheetOf.id]}
          make={making}
          onClose={() => setSheetOf(null)}
          onSaved={(next) => {
            setBook(next);
            setSheetOf(null);
          }}
        />
      )}
      <DeletedList title="Deleted people" word="Put them back" things={world.deleted.people} onPutBack={async (id) => onWorld(await api.restorePerson(world.id, id))} />
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          word="Delete this person"
          onKeep={() => setDeleting(null)}
          onDelete={async () => {
            const w = await api.deletePerson(world.id, deleting.id);
            setDeleting(null);
            onWorld(w);
          }}
        >
          <p>
            {deleting.name} leaves this world's people, and any scene they are in. The narrator is no longer told about them, and they can't be brought into a story.
          </p>
          <p>
            They are not destroyed. <b>Put them back</b>, under the list of people, brings them back as they were, in the scenes they were in.
          </p>
          <p>What stories already say about {deleting.name} stays as it is written.</p>
        </ConfirmDelete>
      )}
      {card && (
        <PersonForm
          worldId={world.id}
          preset={card.read.person}
          presetPicture={card.picture}
          said={[
            ...(card.read.own ? ["Everything on their pages is filled in from the file. Nothing is saved until you press Save."] : ["This is what the card says, laid out as a person. Nothing is saved until you press Save. How they look, how they talk, what they want and what they will not do are left for you: a card keeps all of that in one description, which is under Anything else the narrator should know."]),
            ...card.read.said,
          ]}
          onClose={() => setCard(null)}
          onSaved={(person) => {
            const { file, read } = card;
            setCard(null);
            onChange();
            if (hasExtras(read.own)) {
              void api
                .keepExtras(world.id, person.id, read.own)
                .then(({ missed }) => {
                  if (missed.length > 0) setCardError(`${person.name} is saved, but not all of the file could be kept. ${missed.join(" ")}`);
                })
                .catch((err: unknown) => setCardError(`${person.name} is saved, but the rest of the file could not be kept. ${messageOf(err)}`));
            }
            if (read.bookEntries === 0) return;
            // The card's lorebook comes in with them, as a book of its own in use for them.
            setCardBook(null);
            void loreApi
              .importFile(world.id, file, person.id)
              .then((got) => {
                const n = got.book.entries.length;
                setCardBook({ text: `The card's lorebook came in too: “${got.book.book.name}”, ${n} ${n === 1 ? "entry" : "entries"}, in use for ${person.name}.`, bookId: got.book.book.id });
              })
              .catch((err: unknown) => {
                setCardBook({ text: `${person.name} is saved. The card's lorebook could not be brought in: ${messageOf(err)} You can bring the same file in on the Lorebooks page.`, bookId: null });
              });
          }}
        />
      )}
    </section>
  );
}

