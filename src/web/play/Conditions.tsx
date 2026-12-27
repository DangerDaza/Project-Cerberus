// Conditions in the cast panel: what each person is under, giving one, and
// ending one. The panel never says which condition is acting and which is
// waiting, for anyone: that would give away a sealed one that outranks them.

import { useState, type FormEvent } from "react";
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
import { BOOK_CONDITIONS, EXHAUSTION_MAX, bookCondition, effectWords } from "../../shared/rulebook-play.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { Person } from "../../shared/types.ts";
import { cx } from "../lib.ts";
import { useRulebook } from "../rulebook/Check.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";

export interface ConditionActions {
  give: (personId: number, input: ConditionInput) => Promise<boolean>;
  end: (conditionId: number, reason: string) => Promise<boolean>;
  remove: (conditionId: number) => Promise<boolean>;
  /** What the page said when the last thing asked of it was refused. A dialog covers the page's own notice, so the dialog says it too. */
  said?: string | null;
}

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
  const [open, setOpen] = useState<Condition | null>(null);

  return (
    <div className="conditions">
      {conditions.map((c) => (
        <button
          key={c.id}
          type="button"
          className={cx("condition", `condition-${c.rank}`)}
          onClick={() => setOpen(c)}
          title={c.seen === "hidden" ? `${c.name}. Your character does not know this.` : c.name}
        >
          {c.name}
          {c.seen === "hidden" && <span className="condition-mark" aria-label="Your character does not know this" />}
        </button>
      ))}
      <button type="button" className="condition condition-add" disabled={busy} onClick={() => setGiving(true)} aria-label={`Give ${person.name} a condition`}>
        + Condition
      </button>
      {giving && <GiveCondition person={person} isPlayer={isPlayer} onClose={() => setGiving(false)} onGive={actions.give} said={actions.said ?? null} />}
      {open && <ConditionDetails person={person} condition={open} onClose={() => setOpen(null)} actions={actions} />}
    </div>
  );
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
  const onRolls = book ? effectWords(bookCondition(c.name)?.key ?? "") : "";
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
          ? "An always-on condition never ends by itself. Take it away to remove it."
          : "The note-taker ends it when the story shows its ending. End it now if that has happened and was missed. Take it away if it should never have been given."}
      </p>
    </Modal>
  );
}

function GiveCondition({
  person,
  isPlayer,
  onClose,
  onGive,
  said,
}: {
  person: Person;
  isPlayer: boolean;
  onClose: () => void;
  onGive: (personId: number, input: ConditionInput) => Promise<boolean>;
  /** What the page said of a card that was not given: shown here once this form's own card has been refused. */
  said: string | null;
}) {
  // The app never decides how your own character feels: only the body.
  const cards = STARTER_CONDITIONS.filter((c) => !isPlayer || c.rank === "body");
  const ranks = RANK_ORDER.filter((r) => !isPlayer || r === "body");
  const [picked, setPicked] = useState<string>(cards[0]?.name ?? OWN);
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
  const fromBook = picked.startsWith(BOOK) ? bookCards.find((c) => c.name === picked.slice(BOOK.length)) : undefined;
  const leveled = fromBook?.name === "Exhaustion";

  const card: ConditionCard = fromBook
    ? { ...fromBook, name: leveled && exhaustion > 1 ? `Exhaustion ${exhaustion}` : fromBook.name }
    : picked === OWN
      ? own
      : (cards.find((c) => c.name === picked) ?? own);
  const always = card.rank === "always";
  // An always-on condition starts at "always"; the rest start at "strong".
  const level = strength ?? (always ? 3 : 2);

  function submit(e: FormEvent): void {
    e.preventDefault();
    setBusy(true);
    setRefused(false);
    void onGive(person.id, { ...card, target, cause, how, strength: level, seen }).then((ok) => {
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
      title={`Give ${person.name} a condition`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="give-condition-form" disabled={busy}>
            Give it
          </Button>
        </>
      }
    >
      <form id="give-condition-form" className="form" onSubmit={submit}>
        <p className="muted">
          A condition is a rule of behaviour, not a mood. The narrator is told what {person.name} must do and cannot do, never the
          name of the condition or the reason for it.
          {isPlayer && " For a character you play, only conditions of the body can be given: the app does not decide how you feel."}
        </p>
        <Field label="Condition">
          <select value={picked} onChange={(e) => setPicked(e.target.value)}>
            {ranks.map((rank) => (
              <optgroup key={rank} label={RANK_LABEL[rank]}>
                {cards
                  .filter((c) => c.rank === rank)
                  .map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
            {bookCards.length > 0 && (
              <optgroup label="From the rule book">
                {bookCards.map((c) => (
                  <option key={c.name} value={`${BOOK}${c.name}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
            <option value={OWN}>{OWN}</option>
          </select>
        </Field>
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

        {picked === OWN ? (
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
        ) : (
          <dl className="facts-list">
            {card.must && (
              <>
                <dt>Must</dt>
                <dd>{card.must}</dd>
              </>
            )}
            {card.cant && (
              <>
                <dt>Can't</dt>
                <dd>{card.cant}</dd>
              </>
            )}
            {card.changes && (
              <>
                <dt>What it changes</dt>
                <dd>{card.changes}</dd>
              </>
            )}
            {card.endsWhen && (
              <>
                <dt>Ends when</dt>
                <dd>{card.endsWhen}</dd>
              </>
            )}
            {fromBook && (
              <>
                <dt>On rolls</dt>
                <dd>{effectWords(fromBook.name.toLowerCase()) || "Nothing, in this way of playing. The narrator is still told what they cannot do."}</dd>
              </>
            )}
          </dl>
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
          <Field label="Who knows">
            <select value={seen} onChange={(e) => setSeen(e.target.value as Seen)}>
              {(["open", "hidden", "sealed"] as const).map((s) => (
                <option key={s} value={s}>
                  {SEEN_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {seen === "sealed" && (
          <p className="fine">
            Sealed means sealed from you too. Once given, it will not be shown, counted or listed anywhere, and it cannot be ended
            or taken away from this screen. Only the story can end it.
          </p>
        )}
        {refused && said && <Notice>{said}</Notice>}
      </form>
    </Modal>
  );
}
