// The line you write on. It has no box: it is the next line of the story,
// with the same mark in the margin that your earlier lines have. Under it, in
// one quiet row, is everything that can be done next. In the Doom Scroll it is
// a box that stays at the bottom of the window, and the row stands above it.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { fitHeight } from "../lib.ts";
import { Button, Modal } from "../ui.tsx";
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
  inBox = false,
  over,
  faces,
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
  /** The Doom Scroll: a box that stays at the bottom of the window, with Send beside it. The words stand above it, in the story. */
  inBox?: boolean;
  /** Drawn over the box's corner: the way back to the newest words. */
  over?: ReactNode;
  /** Drawn on top of the box: who is in the scene, on a narrow screen. */
  faces?: ReactNode;
}) {
  // The note line shows whenever it has been opened or there is a note in it,
  // so a note that comes back from Undo or a failed send is never hidden.
  const [noteOpened, setNoteOpened] = useState(false);
  const noteOpen = noteOpened || draft.note !== "";
  // Ideas for what to do next: asked for, then shown on a page over the story until one is picked or it is closed.
  const [ideas, setIdeas] = useState<{ list: string[] } | { error: string } | "asking" | null>(null);
  // Which asking the page is waiting for. An answer to one that was closed is let go, so no page opens by itself.
  const asking = useRef(0);
  // The idea put on the line last. Picking another in its place swaps them; words of your own are kept.
  const put = useRef<string | null>(null);
  function closeIdeas(): void {
    asking.current++;
    setIdeas(null);
  }
  useEffect(() => {
    if (busy) closeIdeas();
  }, [busy]);
  async function askIdeas(): Promise<void> {
    if (!onIdeas) return;
    const mine = ++asking.current;
    setIdeas("asking");
    let came: { list: string[] } | { error: string };
    try {
      came = { list: await onIdeas() };
    } catch (err) {
      came = { error: err instanceof Error ? err.message : "The ideas could not be written." };
    }
    if (asking.current === mine) setIdeas(came);
  }
  function pick(idea: string): void {
    const own = draft.text === put.current ? "" : draft.text.trimEnd();
    put.current = own === "" ? idea : null;
    onDraft({ ...draft, text: own === "" ? idea : `${own} ${idea}` });
    closeIdeas();
    requestAnimationFrame(() => box.current?.focus());
  }
  // While you write on a phone, the faces over the box make room. They come back a moment after you leave the line,
  // not at once: the press that left it would find its button moved from under the finger.
  const [typing, setTyping] = useState(false);
  const typed = useRef(0);
  useEffect(() => () => window.clearTimeout(typed.current), []);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const noteBox = useRef<HTMLInputElement>(null);
  const way = useComfort().way;

  // The line grows with what is written on it.
  useLayoutEffect(() => {
    if (box.current) fitHeight(box.current, inBox ? 2 : 0);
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
  const sender = busy ? (
    <Button look={inBox ? "default" : "quiet"} small onClick={onStop}>
      Stop
    </Button>
  ) : (
    <Button look={inBox ? "primary" : "quiet"} small onClick={send} disabled={!canSend} title="Enter sends. Shift+Enter starts a new line.">
      Send
    </Button>
  );
  const next = (
      <div className="next" role="group" aria-label="What to do next">
        <span className="next-group">
          {!inBox && sender}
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
            <Button look="quiet" small aria-haspopup="dialog" onClick={() => void askIdeas()} disabled={busy}>
              Ideas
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
      {(!way || inBox) && next}

      <div className="dock" data-typing={typing ? "" : undefined}>
        {over}
        {faces}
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
            onFocus={() => {
              window.clearTimeout(typed.current);
              setTyping(true);
            }}
            onBlur={() => {
              typed.current = window.setTimeout(() => setTyping(false), 400);
            }}
            placeholder={inBox ? `Write as ${playerName}` : " "}
            aria-label={`What ${playerName} does or says`}
            rows={1}
          />
          {inBox ? sender : <span className="caret" aria-hidden="true" />}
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
      </div>

      {way && !inBox && next}

      {ideas !== null && (
        <Modal title="Ideas" x onClose={closeIdeas}>
          {ideas === "asking" ? (
            <p className="ideas-head" role="status">
              Thinking of ideas…
            </p>
          ) : "error" in ideas ? (
            <p className="ideas-head" role="alert">
              {ideas.error}
            </p>
          ) : (
            <>
              <p className="ideas-head">Press one to put it in your message. Nothing is sent until you send it.</p>
              <div className="ideas" role="group" aria-label="Ideas for what to do next">
                {ideas.list.map((idea) => (
                  <button key={idea} type="button" className="idea" onClick={() => pick(idea)}>
                    {idea}
                  </button>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
