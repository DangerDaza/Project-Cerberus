// "Listen", at the corner of every line of a reply.
//
// A press reads the reply aloud from that line to its end. The line being
// read says "Stop" instead, and stays bright while the rest of the story
// dims. The word is only there while voices are switched on and the Narrator
// has a voice.
//
// Two things more, each off until it is switched on in Settings. A new reply
// is read by itself once it is written, on the screen that asked for it and
// on no other. And Listen reads on past the end of a reply, through the
// replies after it, to the story's newest words.

import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { parseBlocks, type Block } from "../../shared/blocks.ts";
import { lettersOf, readFrom, readsByItself, replyAfter, type AskedReply, type ReadableMessage } from "../../shared/voice.ts";
import { Notice, WordButton } from "../ui.tsx";
import { allowance, asked as replies, limitSentence } from "./byItself.ts";
import { reader, type ReplyPart } from "./player.ts";
import { useVoices } from "./store.ts";
import { lessMotionNow } from "../comfort.ts";

interface Scope {
  worldId: string;
  storyId: number;
  speed: number;
  /** With reading on switched on: the reply read after the one given. */
  next: ((after: number) => ReplyPart | null) | undefined;
}

/** Null wherever nothing can be read aloud: voices are off, not set up, or this is not a story. */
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
  const scope = useMemo<Scope | null>(
    () => (ready ? { worldId, storyId, speed, next: readOn ? (after) => replyAfter(story.current.messages, after, story.current.names) : undefined } : null),
    [ready, readOn, worldId, storyId, speed],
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
  const known = voices !== null;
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
 * the reply's number, the row carries the word that reads from it.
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
  const can = scope !== null && listen !== undefined;
  const speaking = useSyncExternalStore(reader.subscribe, () => {
    const r = reader.now();
    return can && r.what === "story" && r.messageId === listen && r.block !== null && blocks.includes(r.block);
  });
  const first = blocks[0] ?? 0;

  return (
    <div className={className} data-speaker={speaker} data-drawn={drawn} data-speaking={speaking ? "" : undefined}>
      {children}
      {can && (
        <WordButton
          className="listen"
          word={speaking ? "Stop" : "Listen"}
          label={speaking ? "Stop reading aloud" : "Listen from here"}
          data-on={speaking ? "" : undefined}
          onClick={() => {
            if (speaking) reader.stop();
            else reader.listen({ worldId: scope.worldId, storyId: scope.storyId, messageId: listen, blocks: readFrom(all, first), speed: scope.speed, next: scope.next });
          }}
        />
      )}
    </div>
  );
}

/** Why reading aloud ended early, when it did. */
export function ReadingNotice() {
  const error = useSyncExternalStore(reader.subscribe, () => reader.now().error);
  if (!error) return null;
  return (
    <div className="listen-notice">
      <Notice onDismiss={reader.dismiss}>{error}</Notice>
    </div>
  );
}
