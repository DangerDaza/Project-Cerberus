// What you were writing, kept per story.
//
// It is kept on this device until it is sent or wiped out by hand, so it
// outlives a refresh and closing the window: a line half written when Cerberus
// is shut is there the next day. It is also handed to the server a moment
// after you stop typing, and the server hands it to every screen that opens
// the story, so a line begun on the PC is on the phone when you pick it up.
// Which of the two is believed when they differ is in `draft.ts`.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeptDraft } from "../../shared/types.ts";
import { api } from "../api.ts";
import type { Draft } from "./Composer.tsx";
import { arrived, heldFrom, restFor, saved, toKeep, typed, type Held } from "./draft.ts";

function read(key: string): Held {
  try {
    return heldFrom(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return heldFrom(null);
  }
}

/**
 * The line of one story. `kept` is the server's copy, as the story last
 * arrived with it; null until the story has been fetched.
 */
export function useDraft(worldId: string, storyId: number, kept: KeptDraft | null): [Draft, (next: Draft) => void] {
  const key = `cerberus.draft.${worldId}.${storyId}`;
  const [held, setHeld] = useState<Held>(() => read(key));
  // The line as it stands this instant, for what runs between two draws.
  const now = useRef(held);

  const hold = useCallback(
    (next: Held): void => {
      if (next === now.current) return;
      now.current = next;
      setHeld(next);
      try {
        const keep = toKeep(next);
        if (keep) localStorage.setItem(key, JSON.stringify(keep));
        else localStorage.removeItem(key);
      } catch {
        // Storage can be full or switched off. The draft still works for this visit.
      }
    },
    [key],
  );

  // Going up to the server: one request at a time, so an older line can never
  // land on a newer one, and the newest words are what the last request carries.
  const timer = useRef<number | undefined>(undefined);
  const going = useRef(false);
  const left = useRef(false);
  /** Asked to go while a request was on its way: should that one fail, it is tried once more. */
  const again = useRef(false);

  const goUp = useCallback(
    (leaving = false): void => {
      window.clearTimeout(timer.current);
      timer.current = undefined;
      const sent = now.current;
      if (!sent.unsent) return;
      if (going.current) {
        again.current = true;
        return;
      }
      going.current = true;
      again.current = false;
      api
        .keepDraft(worldId, storyId, sent.text, sent.note, leaving)
        .then((answer) => {
          going.current = false;
          hold(saved(now.current, sent, answer));
          // Typed on while that was on its way: the rest follows, by its own timer if one is set.
          if (now.current.unsent && !left.current && timer.current === undefined) goUp();
        })
        .catch(() => {
          // No connection, or the server is busy. It stays marked as not sent, and
          // goes with the next change, the next time the story arrives, or when the
          // connection is back. When one of those came while this was still failing, it goes now.
          going.current = false;
          if (again.current && !left.current && timer.current === undefined) goUp();
        });
    },
    [worldId, storyId, hold],
  );

  const rest = useCallback(
    (ms: number): void => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => goUp(), ms);
    },
    [goUp],
  );

  const set = useCallback(
    (next: Draft): void => {
      const after = typed(now.current, next);
      if (after === now.current) return;
      hold(after);
      rest(restFor(after));
    },
    [hold, rest],
  );

  // The story arrived, and the server's copy of the line with it.
  useEffect(() => {
    if (!kept) return;
    const after = arrived(now.current, kept);
    hold(after);
    if (after.unsent && timer.current === undefined) goUp();
  }, [kept, hold, goUp]);

  // A line resting on its way up goes at once when the page is put away, and
  // one that could not go is tried again when the page or the connection is back.
  useEffect(() => {
    left.current = false;
    const onSeen = (): void => goUp(document.hidden);
    const onHide = (): void => goUp(true);
    const onBack = (): void => goUp();
    document.addEventListener("visibilitychange", onSeen);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("online", onBack);
    return () => {
      document.removeEventListener("visibilitychange", onSeen);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("online", onBack);
      // Leaving the story: what was resting goes now.
      left.current = true;
      goUp(true);
    };
  }, [goUp]);

  const draft = useMemo<Draft>(() => ({ text: held.text, note: held.note }), [held.text, held.note]);
  return [draft, set];
}
