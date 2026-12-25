// "Listen", at the corner of every line of a reply.
//
// A press reads the reply aloud from that line to its end. The line being
// read says "Stop" instead, and stays bright while the rest of the story
// dims. The word is only there while voices are switched on and the Narrator
// has a voice.

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { Block } from "../../shared/blocks.ts";
import { readFrom } from "../../shared/voice.ts";
import { Notice, WordButton } from "../ui.tsx";
import { reader } from "./player.ts";
import { useVoices } from "./store.ts";

interface Scope {
  worldId: string;
  storyId: number;
  speed: number;
}

/** Null wherever nothing can be read aloud: voices are off, not set up, or this is not a story. */
const ReadingContext = createContext<Scope | null>(null);

/**
 * Goes around a story's words. Inside it, lines can be listened to. Reading
 * ends when the story is left, and when a new reply starts being written.
 */
export function ReadingScope({ worldId, storyId, busy, children }: { worldId: string; storyId: number; busy: boolean; children: ReactNode }) {
  const voices = useVoices();
  const ready = voices?.ready === true;
  const speed = voices?.job.speed ?? 1;
  const scope = useMemo<Scope | null>(() => (ready ? { worldId, storyId, speed } : null), [ready, worldId, storyId, speed]);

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
            else reader.listen({ worldId: scope.worldId, storyId: scope.storyId, messageId: listen, blocks: readFrom(all, first), speed: scope.speed });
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
