// The line you write on. It has no box: it is the next line of the story,
// with the same mark in the margin that your earlier lines have. Under it, in
// one quiet row, is everything that can be done next.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Button, Field } from "../ui.tsx";
import { useComfort } from "../comfort.ts";

export interface Draft {
  text: string;
  note: string;
}

const DICE = [4, 6, 8, 10, 12, 20, 100];

export function Composer({
  ref,
  draft,
  onDraft,
  busy,
  onSend,
  onStop,
  onRoll,
  onIdeas,
  playerName,
  rolls,
  children,
}: {
  /** The line itself, so the page can put the cursor on it. */
  ref?: Ref<HTMLTextAreaElement>;
  draft: Draft;
  onDraft: (next: Draft) => void;
  busy: boolean;
  onSend: () => void;
  onStop: () => void;
  onRoll: (label: string, sides: number, bonus: number) => Promise<boolean>;
  /** Asks for ideas of what to do next. Left out when ideas are switched off. */
  onIdeas?: () => Promise<string[]>;
  playerName: string;
  /** What can be done to the story as it stands (another version, undo), as words for the row. */
  children?: ReactNode;
  /** What the rule book adds to a roll (a check, an attack, a fight), as words that stand beside Dice. */
  rolls?: ReactNode;
}) {
  // The note line shows whenever it has been opened or there is a note in it,
  // so a note that comes back from Undo or a failed send is never hidden.
  const [noteOpened, setNoteOpened] = useState(false);
  const noteOpen = noteOpened || draft.note !== "";
  const [diceOpen, setDiceOpen] = useState(false);
  // Ideas for what to do next: asked for, then shown under the line until one is picked or the story moves on.
  const [ideas, setIdeas] = useState<{ list: string[] } | { error: string } | "asking" | null>(null);
  useEffect(() => {
    if (busy) setIdeas(null);
  }, [busy]);
  async function askIdeas(): Promise<void> {
    if (!onIdeas) return;
    if (ideas !== null && ideas !== "asking") {
      setIdeas(null);
      return;
    }
    setIdeas("asking");
    try {
      setIdeas({ list: await onIdeas() });
    } catch (err) {
      setIdeas({ error: err instanceof Error ? err.message : "The ideas could not be written." });
    }
  }
  const box = useRef<HTMLTextAreaElement | null>(null);
  const noteBox = useRef<HTMLInputElement>(null);
  const way = useComfort().way;

  // The line grows with what is written on it.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft.text]);

  const canSend = !busy && (draft.text.trim() !== "" || draft.note.trim() !== "");

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>): void {
    // Enter sends. Shift+Enter starts a new line. Never send half-typed text from an input method.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (canSend) send();
  }

  function send(): void {
    onSend();
    // The note belonged to that message, so its line closes once the message has gone.
    setNoteOpened(false);
  }

  /*
    Three groups, so that twelve words read as three things: what to do
    with the story as it stands, what to add to your own line, and what is
    rolled. The first keeps a row to itself.
  */
  const next = (
      <div className="next" role="group" aria-label="What to do next">
        <span className="next-group">
          {busy ? (
            <Button look="quiet" small onClick={onStop}>
              Stop
            </Button>
          ) : (
            <Button look="quiet" small onClick={send} disabled={!canSend} title="Enter sends. Shift+Enter starts a new line.">
              Send
            </Button>
          )}
          {children}
        </span>
        <span className="next-group">
          <Button
            look="quiet"
            small
            aria-pressed={noteOpen}
            onClick={() => {
              if (noteOpen && draft.note === "") setNoteOpened(false);
              else {
                setNoteOpened(true);
                requestAnimationFrame(() => noteBox.current?.focus());
              }
            }}
          >
            Private note to narrator
          </Button>
          {onIdeas && (
            <Button look="quiet" small aria-pressed={ideas !== null} onClick={() => void askIdeas()} disabled={busy || ideas === "asking"}>
              {ideas === "asking" ? "Thinking of ideas…" : "Ideas"}
            </Button>
          )}
        </span>
        <span className="next-group">
          <Button look="quiet" small aria-pressed={diceOpen} onClick={() => setDiceOpen(!diceOpen)} disabled={busy}>
            Dice
          </Button>
          {rolls}
        </span>
      </div>
  );

  return (
    <div className="composer" data-busy={busy ? "" : undefined}>
      {/*
        The words are drawn under the line. They stand before it in the page,
        so that Shift+Tab from the line reaches them while Tab turns to the
        story's other pages. With "find my way by keyboard" on (Settings,
        Comfort), Tab is left alone, and they stand where they are drawn.
      */}
      {!way && next}

      <div className="line">
        <textarea
          ref={(el) => {
            box.current = el;
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }}
          value={draft.text}
          onChange={(e) => onDraft({ ...draft, text: e.target.value })}
          onKeyDown={onKeyDown}
          placeholder=" "
          aria-label={`What ${playerName} does or says`}
          rows={1}
        />
        <span className="caret" aria-hidden="true" />
      </div>

      {noteOpen && (
        <div className="note-line">
          <label htmlFor="note-line">Private note to the narrator</label>
          <input
            id="note-line"
            ref={noteBox}
            type="text"
            value={draft.note}
            onChange={(e) => onDraft({ ...draft, note: e.target.value })}
            onKeyDown={onKeyDown}
            placeholder="Shapes the next reply. Never part of the story."
            maxLength={4000}
          />
          <Button
            look="quiet"
            small
            aria-label="Remove the private note"
            onClick={() => {
              onDraft({ ...draft, note: "" });
              setNoteOpened(false);
            }}
          >
            Remove
          </Button>
        </div>
      )}

      {ideas !== null && ideas !== "asking" && (
        <div className="ideas" role="group" aria-label="Ideas for what to do next">
          {"error" in ideas ? (
            <p className="ideas-none" role="alert">
              {ideas.error}
            </p>
          ) : (
            <>
              <p className="ideas-head">Press one to put it on your line. Nothing is sent until you send it.</p>
              {ideas.list.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  className="idea"
                  onClick={() => {
                    onDraft({ ...draft, text: idea });
                    setIdeas(null);
                    requestAnimationFrame(() => box.current?.focus());
                  }}
                >
                  {idea}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {diceOpen && (
        <DiceForm
          onClose={() => setDiceOpen(false)}
          onRoll={async (label, sides, bonus) => {
            if (await onRoll(label, sides, bonus)) setDiceOpen(false);
          }}
        />
      )}

      {way && next}
    </div>
  );
}

function DiceForm({
  onRoll,
  onClose,
}: {
  onRoll: (label: string, sides: number, bonus: number) => Promise<void>;
  onClose: () => void;
}) {
  const [label, setLabel] = useState("");
  const [sides, setSides] = useState(20);
  const [bonus, setBonus] = useState("0");
  const [rolling, setRolling] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <form
      ref={ref}
      className="popover form"
      aria-label="Roll dice"
      onSubmit={(e) => {
        e.preventDefault();
        setRolling(true);
        void onRoll(label, sides, Number.parseInt(bonus, 10) || 0).finally(() => setRolling(false));
      }}
    >
      <Field label="What is the roll for" hint="Optional. The narrator sees this with the result.">
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} placeholder="Listening at the wall" autoFocus />
      </Field>
      <div className="field">
        <span className="field-label" id="die-label">
          Which die
        </span>
        <div className="die-row" role="group" aria-labelledby="die-label">
          {DICE.map((d) => (
            <button key={d} type="button" className="die" aria-pressed={sides === d} onClick={() => setSides(d)}>
              d{d}
            </button>
          ))}
        </div>
      </div>
      <Field label="Add or take away">
        <input type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} min={-1000} max={1000} step={1} />
      </Field>
      <p className="fine">The app rolls, not the AI. The result goes into the story and the narrator has to work with it.</p>
      <div className="row">
        <Button look="primary" type="submit" disabled={rolling}>
          Roll d{sides}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
