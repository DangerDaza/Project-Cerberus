// The line you write on. It has no box: it is the next line of the story,
// with the same mark in the margin that your earlier lines have. Under it, in
// one quiet row, is everything that can be done next.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Button } from "../ui.tsx";
import { useComfort } from "../comfort.ts";

export interface Draft {
  text: string;
  note: string;
}

export function Composer({
  ref,
  draft,
  onDraft,
  busy,
  onSend,
  onStop,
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
  /** Asks for ideas of what to do next. Left out when ideas are switched off. */
  onIdeas?: () => Promise<string[]>;
  playerName: string;
  /** What can be done to the story as it stands (another version, undo), as words for the row. */
  children?: ReactNode;
  /** What can be rolled: Roll, and what the rule book adds to it (an attack, a fight). */
  rolls?: ReactNode;
}) {
  // The note line shows whenever it has been opened or there is a note in it,
  // so a note that comes back from Undo or a failed send is never hidden.
  const [noteOpened, setNoteOpened] = useState(false);
  const noteOpen = noteOpened || draft.note !== "";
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
        <span className="next-group">{rolls}</span>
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

      {way && next}
    </div>
  );
}
