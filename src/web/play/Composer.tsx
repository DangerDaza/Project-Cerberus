// The box you write in, with the private note, the dice and Send.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button, Field, IconButton } from "../ui.tsx";

export interface Draft {
  text: string;
  note: string;
}

const DICE = [4, 6, 8, 10, 12, 20, 100];

export function Composer({
  draft,
  onDraft,
  busy,
  onSend,
  onStop,
  onRoll,
  playerName,
}: {
  draft: Draft;
  onDraft: (next: Draft) => void;
  busy: boolean;
  onSend: () => void;
  onStop: () => void;
  onRoll: (label: string, sides: number, bonus: number) => Promise<boolean>;
  playerName: string;
}) {
  // The note box shows whenever it has been opened or there is a note in it,
  // so a note that comes back from Undo or a failed send is never hidden.
  const [noteOpened, setNoteOpened] = useState(false);
  const noteOpen = noteOpened || draft.note !== "";
  const [diceOpen, setDiceOpen] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const noteBox = useRef<HTMLInputElement>(null);

  // Grow with what is written, up to the limit set in the stylesheet.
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
    // The note belonged to that message, so its box closes once the message has gone.
    setNoteOpened(false);
  }

  return (
    <div className="composer-wrap">
      <div className="composer">
        {diceOpen && (
          <DicePopover
            onClose={() => setDiceOpen(false)}
            onRoll={async (label, sides, bonus) => {
              if (await onRoll(label, sides, bonus)) setDiceOpen(false);
            }}
          />
        )}
        <div className="composer-box">
          <textarea
            ref={box}
            value={draft.text}
            onChange={(e) => onDraft({ ...draft, text: e.target.value })}
            onKeyDown={onKeyDown}
            placeholder={`What does ${playerName} do or say?`}
            aria-label={`What ${playerName} does or says`}
            rows={2}
          />
          {noteOpen && (
            <div className="composer-note">
              <span className="sr-only" id="note-label">
                Private note to the narrator
              </span>
              <input
                ref={noteBox}
                type="text"
                value={draft.note}
                onChange={(e) => onDraft({ ...draft, note: e.target.value })}
                onKeyDown={onKeyDown}
                placeholder="Only the narrator reads this. It shapes the next reply and is never part of the story."
                aria-labelledby="note-label"
                maxLength={4000}
              />
              <IconButton
                icon="close"
                label="Remove the private note"
                onClick={() => {
                  onDraft({ ...draft, note: "" });
                  setNoteOpened(false);
                }}
              />
            </div>
          )}
          <div className="composer-bar">
            <Button
              look="quiet"
              small
              icon="lock"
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
            <Button look="quiet" small icon="dice" aria-pressed={diceOpen} onClick={() => setDiceOpen(!diceOpen)} disabled={busy}>
              Dice
            </Button>
            <span className="grow" />
            <span className="composer-hint">Enter sends · Shift+Enter for a new line</span>
            {busy ? (
              <Button look="danger" icon="stop" onClick={onStop}>
                Stop
              </Button>
            ) : (
              <Button look="primary" icon="send" onClick={send} disabled={!canSend}>
                Send
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function DicePopover({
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
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    const onDown = (e: MouseEvent): void => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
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
      <div className="row">
        <div style={{ width: "9.5rem" }}>
          <Field label="Add or take away">
            <input type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} min={-1000} max={1000} step={1} />
          </Field>
        </div>
        <span className="grow" />
        <Button look="primary" icon="dice" type="submit" disabled={rolling} style={{ alignSelf: "flex-end" }}>
          Roll d{sides}
        </Button>
      </div>
      <p className="fine">The app rolls, not the AI. The result goes into the story and the narrator has to work with it.</p>
    </form>
  );
}
