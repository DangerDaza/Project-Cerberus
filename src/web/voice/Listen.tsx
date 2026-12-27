// The play button, at the corner of every line of a reply.
//
// A press reads the reply aloud from that line to its end. The line being
// read has a stop button instead, and stays bright while the rest of the
// story dims. The button is there before voices are set up too: a press then
// says what is missing and leads to where it is put right.
//
// A press always shows, at the button itself. The button gives under the
// finger; a ring turns round it for as long as the voice is on its way; and
// whatever there is to say (what is missing, why the reading ended) is said
// at the top of the line, beside the button, because the foot of a long line
// is off the screen of a phone.
//
// Two things more, each off until it is switched on in Settings. A new reply
// is read by itself once it is written, on the screen that asked for it and
// on no other. And a press reads on past the end of a reply, through the
// replies after it, to the story's newest words.

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { parseBlocks, type Block } from "../../shared/blocks.ts";
import { lettersOf, readFrom, readsByItself, replyAfter, type AskedReply, type ReadableMessage } from "../../shared/voice.ts";
import { useSettingsHref } from "../App.tsx";
import { Button, Notice } from "../ui.tsx";
import { allowance, asked as replies, limitSentence } from "./byItself.ts";
import { reader, type ReplyPart } from "./player.ts";
import { useVoices } from "./store.ts";
import { lessMotionNow } from "../comfort.ts";

interface Scope {
  worldId: string;
  storyId: number;
  speed: number;
  /** Why nothing can be read yet, in a sentence. Null when a press would be read. */
  missing: string | null;
  /** With reading on switched on: the reply read after the one given. */
  next: ((after: number) => ReplyPart | null) | undefined;
}

/** How long the play button shows a press at the least, so that a quick tap is seen. */
const PRESS_SHOWS_MS = 200;

/** Null where there is nothing to press: this is not a story, or it is not known yet how voices stand. */
const ReadingContext = createContext<Scope | null>(null);

/**
 * Goes around a story's words. Inside it, lines can be listened to. Reading
 * ends when the story is left, and when a new reply starts being written.
 */
export function ReadingScope({
  worldId,
  storyId,
  busy,
  messages,
  names,
  asked,
  children,
}: {
  worldId: string;
  storyId: number;
  busy: boolean;
  /** The story's lines as they are on screen. */
  messages: readonly ReadableMessage[];
  /** The names of the world's people: the same list the story's rows are split by, so a paragraph's number means the same here. */
  names: readonly string[];
  /** The newest reply this screen itself asked for. */
  asked: AskedReply | null;
  children: ReactNode;
}) {
  const voices = useVoices();
  const ready = voices?.ready === true;
  const speed = voices?.job.speed ?? 1;
  const auto = ready && voices?.job.auto === true;
  const limit = voices?.job.autoLimit ?? 0;
  const readOn = ready && voices?.job.readOn === true;

  // Reading on asks for the next reply while the last paragraph of this one
  // plays, which may be long after the press. It is answered from the story
  // as it stands then.
  const story = useRef({ messages, names });
  story.current = { messages, names };
  const known = voices !== null;
  const missing = ready ? null : voices?.job.enabled ? voices.missing : "Reading aloud is not switched on yet.";
  const scope = useMemo<Scope | null>(
    () => (known ? { worldId, storyId, speed, missing, next: readOn ? (after) => replyAfter(story.current.messages, after, story.current.names) : undefined } : null),
    [known, missing, readOn, worldId, storyId, speed],
  );

  // A browser lets a page make sound by itself only once a press has made
  // some. So, with reading by itself switched on, the first press or key on
  // this page plays a moment of nothing.
  useEffect(() => {
    if (!auto) return;
    const onPress = (): void => reader.ready();
    window.addEventListener("click", onPress, true);
    window.addEventListener("keydown", onPress, true);
    return () => {
      window.removeEventListener("click", onPress, true);
      window.removeEventListener("keydown", onPress, true);
    };
  }, [auto]);

  // A reply this screen asked for is settled once: read, or left alone for
  // good. Switching reading by itself on later never reads one from before.
  useEffect(() => {
    // Until it is known how voices stand, nothing is settled either way.
    if (!asked || !known) return;
    const key = `${worldId}/${storyId}/${asked.messageId}:${asked.variantId}`;
    if (replies.isSettled(key)) return;
    const what = readsByItself(asked, messages, busy);
    if (what === "wait") return;
    replies.settle(key);
    if (what !== "read" || !auto) return;
    const message = messages.find((m) => m.id === asked.messageId);
    if (!message) return;
    const blocks = parseBlocks(message.text, { knownNames: names });
    const which = readFrom(blocks, 0);
    if (which.length === 0) return;
    // A reply is read whole or not at all, so a visit never ends mid-sentence because of the limit.
    if (!allowance.room(lettersOf(blocks, which), limit)) {
      if (allowance.tellOnce()) reader.tell(limitSentence(limit));
      return;
    }
    reader.listen({
      worldId,
      storyId,
      messageId: message.id,
      blocks: which,
      speed,
      byItself: true,
      // What counts is what was asked of the voice service: a reading stopped early counts only as far as it got.
      asking: (_reply, block) => allowance.count(lettersOf(blocks, [block])),
    });
  }, [asked, known, messages, busy, auto, limit, names, worldId, storyId, speed]);

  // The page follows the reading down the story, a row at a time, for as long
  // as the row read before was in view. Someone who has scrolled away to read
  // something else is left where they are.
  useEffect(() => {
    let at: string | null = null;
    return reader.subscribe(() => {
      const r = reader.now();
      const next = r.what === "story" ? `${r.messageId}:${r.block}` : null;
      if (next === at) return;
      const started = at === null;
      at = next;
      // Looked at now, before the page is drawn again: this is still the row read until this moment.
      const old = document.querySelector<HTMLElement>(".beat[data-speaking]");
      if (next === null || started || !old || !inView(old)) return;
      requestAnimationFrame(() => {
        const row = document.querySelector<HTMLElement>(".beat[data-speaking]");
        if (!row || row === old || wholeInView(row)) return;
        row.scrollIntoView({ block: "nearest", behavior: lessMotionNow() ? "auto" : "smooth" });
      });
    });
  }, []);

  useEffect(
    () => () => {
      if (reader.now().what === "story") reader.stop();
      // A sentence that belongs to a line of this story does not follow to the next page.
      if (reader.now().errorAt !== null) reader.dismiss();
    },
    [worldId, storyId],
  );
  useEffect(() => {
    if ((busy || !ready) && reader.now().what === "story") reader.stop();
  }, [busy, ready]);

  return <ReadingContext.Provider value={scope}>{children}</ReadingContext.Provider>;
}

/** True when any of it is on the screen. */
function inView(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
}

/** True when all of it is on the screen, or it fills the screen. */
function wholeInView(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  return (box.top >= 0 && box.bottom <= window.innerHeight) || (box.top <= 0 && box.bottom >= window.innerHeight);
}

/** True while a reply of the story on screen is being read aloud. */
export function useReadingAloud(): boolean {
  return useSyncExternalStore(reader.subscribe, () => reader.now().what === "story");
}

/**
 * One row of a reply: narration, or one person speaking. With `listen` set to
 * the reply's number, the row carries the button that reads from it.
 */
export function Beat({
  className,
  speaker,
  drawn,
  listen,
  all,
  blocks,
  children,
}: {
  className: string;
  speaker?: string;
  /** What kind of written thing this row is, when it is one: a message, a letter, a note, a sign. */
  drawn?: string;
  /** The reply this row is part of, when it can be read aloud. */
  listen?: number;
  /** Every paragraph of the reply. */
  all: readonly Block[];
  /** Which of them are in this row. */
  blocks: readonly number[];
  children: ReactNode;
}) {
  const scope = useContext(ReadingContext);
  const setUp = `${useSettingsHref()}/voices`;
  const can = scope !== null && listen !== undefined;
  // One of: nothing, "wait" (pressed, and the voice is on its way), "on" (it is being heard).
  const state = useSyncExternalStore(reader.subscribe, () => {
    const r = reader.now();
    if (!(can && r.what === "story" && r.messageId === listen && r.block !== null && blocks.includes(r.block))) return "";
    return r.waiting ? "wait" : "on";
  });
  const speaking = state !== "";
  // Why a reading that was begun with a press ended early, when it ended in this row.
  const failed = useSyncExternalStore(reader.subscribe, () => {
    const r = reader.now();
    return can && r.error !== null && r.errorAt !== null && r.errorAt.messageId === listen && blocks.includes(r.errorAt.block) ? r.error : null;
  });
  const first = blocks[0] ?? 0;
  // What a press that could not be read was answered with: what is missing before voices are set up, or that
  // there is nothing to read from here. It stays at the top of the row until the button is pressed again.
  const [told, setTold] = useState<"missing" | "nothing" | null>(null);
  const missing = can ? scope.missing : null;
  useEffect(() => {
    // Put right meanwhile: the sentence about it goes.
    if (missing === null) setTold((t) => (t === "missing" ? null : t));
  }, [missing]);
  const label = speaking ? "Stop reading aloud" : "Listen from here";

  // The button shows a press for as long as the finger or the mouse is down, and for a moment after, so that
  // the quickest tap is still seen. It is done here and not left to the browser, which on a touch screen
  // shows a press late or not at all.
  const [down, setDown] = useState(false);
  const pressed = useRef({ at: 0, timer: 0 });
  const release = (): void => {
    window.clearTimeout(pressed.current.timer);
    pressed.current.timer = window.setTimeout(() => setDown(false), Math.max(0, PRESS_SHOWS_MS - (Date.now() - pressed.current.at)));
  };
  useEffect(() => () => window.clearTimeout(pressed.current.timer), []);

  // A line the reading ended at may have left the screen by then: someone who pressed play and read on down
  // the story. The sentence is then said at the foot of the story, as it is for a reading nobody pressed for.
  const said = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (failed === null || !said.current) return;
    const box = said.current.getBoundingClientRect();
    if (box.bottom <= 0 || box.top >= window.innerHeight) reader.sayAtFoot();
  }, [failed]);

  return (
    <div className={className} data-speaker={speaker} data-drawn={drawn} data-speaking={speaking ? "" : undefined}>
      {can && failed !== null && (
        <div className="listen-said notice notice-error" role="alert" ref={said}>
          <div className="notice-text">{failed}</div>
          {/* Like the play button, it does not take the focus: see there. */}
          <Button look="quiet" small onMouseDown={(e) => e.preventDefault()} onClick={reader.dismiss}>
            Dismiss
          </Button>
        </div>
      )}
      {can && failed === null && told === "missing" && missing !== null && (
        <p className="listen-said listen-missing" role="status">
          {missing}{" "}
          <a href={setUp} onMouseDown={(e) => e.preventDefault()}>
            Set up a voice
          </a>
        </p>
      )}
      {can && failed === null && told === "nothing" && (
        <p className="listen-said listen-missing" role="status">
          There is nothing to read aloud from this line on.
        </p>
      )}
      {children}
      {can && (
        <button
          type="button"
          className="listen"
          aria-label={label}
          title={state === "wait" ? "Getting the voice. Press to stop." : label}
          aria-busy={state === "wait" ? true : undefined}
          data-on={speaking ? "" : undefined}
          data-wait={state === "wait" ? "" : undefined}
          data-down={down ? "" : undefined}
          onPointerDown={() => {
            window.clearTimeout(pressed.current.timer);
            pressed.current.at = Date.now();
            setDown(true);
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
          // A finger or a mouse does not move the focus here. On a phone that would bring out the reply's own
          // words under it, which pushes the story up from under the finger before the press has landed.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (scope.missing !== null) return setTold(told === "missing" ? null : "missing");
            if (speaking) return reader.stop();
            const from = readFrom(all, first);
            if (from.length === 0) return setTold(told === "nothing" ? null : "nothing");
            setTold(null);
            reader.listen({ worldId: scope.worldId, storyId: scope.storyId, messageId: listen, blocks: from, speed: scope.speed, next: scope.next });
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={speaking ? "M8 8h8v8H8z" : "M9.5 7.2v9.6L17 12z"} />
          </svg>
        </button>
      )}
    </div>
  );
}

/**
 * Why reading aloud ended early, when it did. A reading that a press began
 * says so at the line it had got to, so this stays silent for it.
 */
export function ReadingNotice() {
  const error = useSyncExternalStore(reader.subscribe, () => (reader.now().errorAt === null ? reader.now().error : null));
  if (!error) return null;
  return (
    <div className="listen-notice">
      <Notice onDismiss={reader.dismiss}>{error}</Notice>
    </div>
  );
}
