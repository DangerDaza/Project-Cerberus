// Tags in the cast panel: what each person is under, giving one, and ending
// one. The player reads "tag" for Cerberus's own and "condition" for the rule
// book's, which sit in the same list; the code calls both conditions. The panel never says which condition is acting and which is
// waiting, for anyone: that would give away a sealed one that outranks them.

import { useEffect, useState, type FormEvent } from "react";
import {
  RANK_LABEL,
  RANK_ORDER,
  STARTER_CONDITIONS,
  type Condition,
  type ConditionCard,
  type ConditionInput,
  type ConditionRank,
  type Seen,
} from "../../shared/rules.ts";
import { BOOK_CONDITIONS, EXHAUSTION_MAX, bookCondition, effectWords, tiredSpeed } from "../../shared/rulebook-play.ts";
import { speedOf } from "../../shared/between.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { Person } from "../../shared/types.ts";
import { cx } from "../lib.ts";
import { useRulebook } from "../rulebook/Check.tsx";
import { Button, Field, Modal, Notice, ToldPick } from "../ui.tsx";

export interface ConditionActions {
  give: (personId: number, input: ConditionInput) => Promise<boolean>;
  end: (conditionId: number, reason: string) => Promise<boolean>;
  remove: (conditionId: number) => Promise<boolean>;
  /** The tags of this world to pick from. Left out, the set every world starts with is offered. */
  cards?: () => Promise<readonly ConditionCard[]>;
  /** What the page said when the last thing asked of it was refused. A dialog covers the page's own notice, so the dialog says it too. */
  said?: string | null;
}

/** What the button and its dialog call what can be given: by the rule book, its conditions are on the same list. */
const givenHere = (byBook: boolean): string => (byBook ? "tag or condition" : "tag");

const OWN = "Your own";
/** In front of the name of one of the rule book's conditions in the list, so that it is never taken for a starter card of the same name. */
const BOOK = "book:";

const STRENGTH: Record<"temporary" | "always", Record<1 | 2 | 3, string>> = {
  temporary: { 1: "Mild", 2: "Strong", 3: "Close to all they can think about" },
  always: { 1: "Often", 2: "Nearly always", 3: "Always" },
};

const SEEN_LABEL: Record<Seen, string> = {
  open: "Open: everyone can know",
  hidden: "Hidden from your character, but not from you",
  sealed: "Sealed from you as well",
};

const SEALED_WORDS =
  "Once given, it will not be shown, counted or listed anywhere, and it cannot be ended or taken away from this screen. Only the story can end it.";

/** The chips under one person's name, and the button that gives a new one. */
export function ConditionChips({
  person,
  isPlayer,
  conditions,
  busy,
  actions,
}: {
  person: Person;
  isPlayer: boolean;
  conditions: Condition[];
  busy: boolean;
  actions: ConditionActions;
}) {
  const [giving, setGiving] = useState(false);
  const noun = givenHere(useRulebook() !== null);
  const [open, setOpen] = useState<Condition | null>(null);

  return (
    <div className="conditions">
      <Chips conditions={conditions} onOpen={setOpen} />
      <button type="button" className="condition condition-add" disabled={busy} onClick={() => setGiving(true)} aria-label={`Give ${person.name} a ${noun}`}>
        + Tag
      </button>
      {giving && <GiveCondition person={person} isPlayer={isPlayer} onClose={() => setGiving(false)} conditions={conditions} actions={actions} />}
      {open && <ConditionDetails person={person} condition={open} onClose={() => setOpen(null)} actions={actions} />}
    </div>
  );
}

/** What someone is under, each a word to press to read it, end it or take it away. */
function Chips({ conditions, onOpen }: { conditions: Condition[]; onOpen: (c: Condition) => void }) {
  return conditions.map((c) => (
    <button
      key={c.id}
      type="button"
      className={cx("condition", `condition-${c.rank}`)}
      onClick={() => onOpen(c)}
      title={c.seen === "hidden" ? `${c.name}. Your character does not know this.` : c.name}
    >
      {c.name}
      {c.seen === "hidden" && <span className="condition-mark" aria-label="Your character does not know this" />}
    </button>
  ));
}

function ConditionDetails({
  person,
  condition: c,
  onClose,
  actions,
}: {
  person: Person;
  condition: Condition;
  onClose: () => void;
  actions: ConditionActions;
}) {
  const [busy, setBusy] = useState(false);
  const always = c.rank === "always";
  // In a world played by the rule book, one of the book's conditions also changes rolls.
  const book = useRulebook();
  const noun = book && bookCondition(c.name) ? "condition" : "tag";
  const onRolls = book ? effectWords(bookCondition(c.name)?.key ?? "") : "";
  // Played the Full way the app counts Speed as well, and Exhaustion takes 5 feet off it for each level.
  const read = book?.mode === "full" ? bookCondition(c.name) : undefined;
  const onSpeed = read?.key === "exhaustion" ? tiredSpeed(read.level) : "";
  const run = (work: () => Promise<boolean>): void => {
    setBusy(true);
    void work().then((ok) => {
      if (ok) onClose();
      else setBusy(false);
    });
  };

  return (
    <Modal
      title={`${person.name} is ${c.name}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => run(() => actions.remove(c.id))} disabled={busy}>
            Take it away
          </Button>
          {!always && (
            <Button look="primary" onClick={() => run(() => actions.end(c.id, ""))} disabled={busy}>
              End it now
            </Button>
          )}
        </>
      }
    >
      <dl className="facts-list">
        <dt>Kind</dt>
        <dd>{RANK_LABEL[c.rank]}</dd>
        {c.must && (
          <>
            <dt>Must</dt>
            <dd>{c.must}</dd>
          </>
        )}
        {c.cant && (
          <>
            <dt>Can't</dt>
            <dd>{c.cant}</dd>
          </>
        )}
        {c.changes && (
          <>
            <dt>What it changes</dt>
            <dd>{c.changes}</dd>
          </>
        )}
        {c.endsWhen && (
          <>
            <dt>Ends when</dt>
            <dd>{c.endsWhen}</dd>
          </>
        )}
        {onRolls && (
          <>
            <dt>On rolls</dt>
            <dd>{onRolls}</dd>
          </>
        )}
        {onSpeed && (
          <>
            <dt>On Speed</dt>
            <dd data-condition-speed>{onSpeed}</dd>
          </>
        )}
        {c.target && (
          <>
            <dt>About</dt>
            <dd>{c.target}</dd>
          </>
        )}
        {c.how && (
          <>
            <dt>How {person.name} does it</dt>
            <dd>{c.how}</dd>
          </>
        )}
        {c.cause && (
          <>
            <dt>What started it</dt>
            <dd>{c.origin === "notes" ? `"${c.cause}"` : c.cause}</dd>
          </>
        )}
        <dt>How strong</dt>
        <dd>{STRENGTH[always ? "always" : "temporary"][c.strength]}</dd>
        <dt>Who knows</dt>
        <dd>{SEEN_LABEL[c.seen]}</dd>
        {c.since && (
          <>
            <dt>Since</dt>
            <dd>{formatStoryTime(c.since)}</dd>
          </>
        )}
      </dl>
      <p className="fine">
        {always
          ? `An always-on ${noun} never ends by itself. Take it away to remove it.`
          : "The note-taker ends it when the story shows its ending. End it now if that has happened and was missed. Take it away if it should never have been given."}
      </p>
    </Modal>
  );
}

/** What a condition makes someone do, in a line: said beside its name, before it is picked. */
/** What a card does, in one line. */
export const cardWords = (c: ConditionCard): string =>
  [
    ["Must", c.must],
    ["Can't", c.cant],
    ["Changes", c.changes],
    ["Ends when", c.endsWhen],
  ]
    .filter(([, words]) => words)
    .map(([label, words]) => `${label}: ${words!.replace(/\.$/, "")}.`)
    .join(" ")
    .concat(speedOf(c.name) ? ` On their numbers with others: ${speedOf(c.name)!.words}` : "");

function GiveCondition({
  person,
  isPlayer,
  onClose,
  conditions,
  actions,
}: {
  person: Person;
  isPlayer: boolean;
  onClose: () => void;
  /** What they have now, as the panel shows it: a sealed one is never among them. */
  conditions: Condition[];
  /** What the page `said` is shown here once this form's own card has been refused. */
  actions: ConditionActions;
}) {
  // The app never decides how your own character feels: only the body.
  // The tags as this world has them: its own words for one it changed, and the ones it wrote.
  const [worldCards, setWorldCards] = useState<readonly ConditionCard[]>(STARTER_CONDITIONS);
  const read = actions.cards;
  useEffect(() => {
    let gone = false;
    void read?.().then((c) => !gone && setWorldCards(c), () => undefined);
    return () => {
      gone = true;
    };
    // Read once, as the dialog opens.
  }, []);
  const cards = worldCards.filter((c) => !isPlayer || c.rank === "body");
  const ranks = RANK_ORDER.filter((r) => !isPlayer || r === "body");
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState<Condition | null>(null);
  const [own, setOwn] = useState<ConditionCard>({ name: "", rank: ranks[0] ?? "feeling", must: "", cant: "", endsWhen: "", changes: "" });
  const [target, setTarget] = useState("");
  const [cause, setCause] = useState("");
  const [how, setHow] = useState("");
  const [strength, setStrength] = useState<1 | 2 | 3 | null>(null);
  const [seen, setSeen] = useState<Seen>("open");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  // In a world played by the rule book, the book's fifteen conditions are cards of their own, and they change rolls.
  const book = useRulebook();
  const bookCards = book ? BOOK_CONDITIONS.filter((c) => !isPlayer || c.rank === "body") : [];
  const [exhaustion, setExhaustion] = useState(1);
  const fromBook = picked?.startsWith(BOOK) ? bookCards.find((c) => c.name === picked.slice(BOOK.length)) : undefined;
  const leveled = fromBook?.name === "Exhaustion";

  const card: ConditionCard | undefined = fromBook
    ? { ...fromBook, name: leveled && exhaustion > 1 ? `Exhaustion ${exhaustion}` : fromBook.name }
    : picked === OWN
      ? own
      : cards.find((c) => c.name === picked);
  const always = card?.rank === "always";
  // An always-on condition starts at "always"; the rest start at "strong".
  const level = strength ?? (always ? 3 : 2);

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!card) return;
    setBusy(true);
    setRefused(false);
    void actions.give(person.id, { ...card, target, cause, how, strength: level, seen }).then((ok) => {
      if (ok) onClose();
      else {
        setBusy(false);
        setRefused(true);
      }
    });
  }

  return (
    <Modal
      wide
      title={`Give ${person.name} a ${givenHere(book !== null)}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="give-condition-form" disabled={busy || !card}>
            Give it
          </Button>
        </>
      }
    >
      <form id="give-condition-form" className="form" onSubmit={submit}>
        <p className="muted">
          A tag is a rule of behaviour, not a mood. The narrator is told what {person.name} must do and cannot do, never the
          name of the tag or the reason for it.
          {isPlayer && " For a character you play, only what is of the body can be given: the app does not decide how you feel."}
        </p>
        {conditions.length > 0 && (
          <div className="field" role="group" aria-label={`${person.name} has now`}>
            <span className="field-label">{person.name} has now</span>
            <span className="conditions-now">
              <Chips conditions={conditions} onOpen={setOpen} />
            </span>
            <span className="field-hint">Press one to end it or take it away.</span>
          </div>
        )}
        <ToldPick
          label={book ? "Tag or condition" : "Tag"}
          hint="Press the one you picked again to unpick it."
          options={[
            ...ranks.flatMap((rank) => cards.filter((c) => c.rank === rank).map((c) => ({ id: c.name, name: c.name, about: cardWords(c), under: RANK_LABEL[rank] }))),
            ...bookCards.map((c) => ({
              id: `${BOOK}${c.name}`,
              name: c.name,
              about: `${cardWords(c)} On rolls: ${effectWords(c.name.toLowerCase()) || "nothing, in this way of playing. The narrator is still told what they cannot do."}${c.name === "Exhaustion" && book?.mode === "full" ? ` ${tiredSpeed()}` : ""}`,
              under: "Conditions, from the rule book",
            })),
            { id: OWN, name: OWN, about: "One you write yourself, in the boxes that come up under this list.", under: "None of these" },
          ]}
          value={picked}
          onPick={setPicked}
          onUnpick={() => setPicked(null)}
        />
        {leveled && (
          <Field label="Level" hint="Each level takes 2 off every d20 roll they make.">
            <select value={exhaustion} onChange={(e) => setExhaustion(Number(e.target.value))}>
              {Array.from({ length: EXHAUSTION_MAX }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
        )}

        {picked === OWN && (
          <>
            <div className="row">
              <Field label="Name">
                <input type="text" value={own.name} onChange={(e) => setOwn({ ...own, name: e.target.value })} maxLength={40} required />
              </Field>
              <Field label="Kind" hint="Body acts before danger, danger before drive, drive before feeling.">
                <select value={own.rank} onChange={(e) => setOwn({ ...own, rank: e.target.value as ConditionRank })}>
                  {ranks.map((r) => (
                    <option key={r} value={r}>
                      {RANK_LABEL[r]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {own.rank === "always" ? (
              <Field label="What it changes" hint="How it colours everything else they do.">
                <input type="text" value={own.changes} onChange={(e) => setOwn({ ...own, changes: e.target.value })} maxLength={240} />
              </Field>
            ) : (
              <>
                <Field label="Must" hint="One thing they do while it lasts.">
                  <input type="text" value={own.must} onChange={(e) => setOwn({ ...own, must: e.target.value })} maxLength={200} />
                </Field>
                <Field label="Can't" hint="One thing they are unable to do.">
                  <input type="text" value={own.cant} onChange={(e) => setOwn({ ...own, cant: e.target.value })} maxLength={200} />
                </Field>
                <Field label="Ends when" hint="A clear event the story can show.">
                  <input type="text" value={own.endsWhen} onChange={(e) => setOwn({ ...own, endsWhen: e.target.value })} maxLength={200} />
                </Field>
              </>
            )}
          </>
        )}

        <Field label="About whom or what" hint="The rival, the target, the injured part. Leave empty if it has none.">
          <input type="text" value={target} onChange={(e) => setTarget(e.target.value)} maxLength={160} />
        </Field>
        <Field label={`How ${person.name} does it`} hint="One line. Without it, every jealous person acts the same.">
          <input type="text" value={how} onChange={(e) => setHow(e.target.value)} maxLength={240} />
        </Field>
        <Field label="What started it" hint="For your own record. The narrator is not told.">
          <input type="text" value={cause} onChange={(e) => setCause(e.target.value)} maxLength={300} />
        </Field>
        <div className="row">
          <Field label="How strong">
            <select value={level} onChange={(e) => setStrength(Number(e.target.value) as 1 | 2 | 3)}>
              {([1, 2, 3] as const).map((n) => (
                <option key={n} value={n}>
                  {STRENGTH[always ? "always" : "temporary"][n]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <ToldPick
          label="Who knows"
          options={(["open", "hidden", "sealed"] as const).map((s) => ({ id: s, name: SEEN_LABEL[s], ...(s === "sealed" ? { about: SEALED_WORDS } : {}) }))}
          value={seen}
          onPick={setSeen}
        />
        {refused && actions.said && <Notice>{actions.said}</Notice>}
      </form>
      {open && <ConditionDetails person={person} condition={open} onClose={() => setOpen(null)} actions={actions} />}
    </Modal>
  );
}
