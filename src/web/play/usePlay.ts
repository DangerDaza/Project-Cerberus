// Keeps the play screen in step with the server: the saved story, and the
// reply being written right now.
//
// The story comes from ordinary requests. The words of a reply in progress
// come from the stream, in order, or, where no stream gets through, from
// asking for all the words so far. Either way nothing is ever shown twice or
// missed, even if the connection drops and comes back half way through.

import { useCallback, useEffect, useRef, useState } from "react";
import { keepSame } from "../../shared/keep.ts";
import type { LiveInfo, PlayState, StreamEvent, TakenBack } from "../../shared/types.ts";
import type { AskedReply } from "../../shared/voice.ts";
import { api, ApiError, messageOf } from "../api.ts";
import { takeBegunHere } from "../voice/byItself.ts";

/** How long a newly opened stream gets to say its first words before the screen asks instead. */
const STREAM_PROOF_MS = 3000;
/** How often the screen asks while a reply is being written, while notes are being taken, and otherwise. */
const ASK_WRITING_MS = 700;
const ASK_NOTES_MS = 1500;
const ASK_IDLE_MS = 4000;
/** How long it waits before asking again after getting no answer. */
const ASK_LOST_MS = 3000;
/** The server says something on an open stream at least every 20 seconds. Silent for this long, the stream is taken for dead. */
const STREAM_SILENT_MS = 50_000;

export interface PlayHandle {
  state: PlayState | null;
  /** The reply being written, with its words so far. */
  live: LiveInfo | null;
  /** True from the moment something is sent until the reply is saved. */
  busy: boolean;
  /** Set when the story could not be loaded at all. */
  loadError: string | null;
  /** Something the player tried that did not work, to show briefly. */
  notice: string | null;
  /** False while the screen has lost touch with the server. */
  connected: boolean;
  /**
   * The newest reply this screen itself asked for: by sending a line, asking
   * for another version, or beginning the story. A reply started on another
   * device is never one. Reading aloud by itself goes by it.
   */
  asked: AskedReply | null;
  clearNotice: () => void;
  reload: () => Promise<void>;
  /** Run something that answers with the story as it now stands. True if it worked. */
  act: (request: () => Promise<PlayState>) => Promise<boolean>;
  /** Takes back the last thing that happened or, given a line, that line and everything below it. */
  /** `from` is the line Delete was pressed on. `since` is one that nothing before it is to come off. */
  undo: (from?: number, since?: number) => Promise<TakenBack | null>;
  /** Puts back what Undo last took off. Answers with what Undo had handed to the line. */
  redo: () => Promise<{ text: string; note: string } | null>;
  stop: () => void;
}

export function usePlay(worldId: string, storyId: number): PlayHandle {
  const [state, setState] = useState<PlayState | null>(null);
  const [live, setLive] = useState<LiveInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [asked, setAsked] = useState<AskedReply | null>(null);

  // Answers can arrive out of order. Each request takes a number when it is
  // sent, and an answer is only used if nothing newer has been used already.
  const sent = useRef(0);
  const used = useRef(0);
  const stateRef = useRef<PlayState | null>(null);
  const liveRef = useRef<LiveInfo | null>(null);
  liveRef.current = live;

  const use = useCallback((n: number, next: PlayState): boolean => {
    if (n <= used.current) return false;
    used.current = n;
    // A story comes whole every time. Whatever in it says what it said before is kept
    // as the very thing held before, so that only what changed is drawn again.
    const kept = keepSame(stateRef.current, next);
    stateRef.current = kept;
    setState(kept);
    if (!next.live) setLive(null);
    return true;
  }, []);

  const again = useRef<number | undefined>(undefined);
  const gone = useRef(false);

  const reload = useCallback(async (): Promise<void> => {
    const n = ++sent.current;
    window.clearTimeout(again.current);
    try {
      const next = await api.story(worldId, storyId);
      use(n, next);
      setLoadError(null);
      // A story this screen has just begun: its opening is a reply this screen asked for.
      if (takeBegunHere(worldId, storyId)) {
        const opening = next.messages.find((m) => m.id === next.lastNarratorId);
        if (next.live) setAsked({ messageId: next.live.messageId, variantId: next.live.variantId });
        else if (opening?.variant) setAsked({ messageId: opening.id, variantId: opening.variant.id });
      }
    } catch (err) {
      const unreachable = err instanceof ApiError && err.status === 0;
      // With the story already on screen, "lost touch, trying again" says it, and goes
      // by itself when Cerberus answers. A notice beside it would say the same thing
      // twice, and would stay after it stopped being true.
      if (!stateRef.current) setLoadError(messageOf(err));
      else if (!unreachable) setNotice(messageOf(err));
      // The server could not be reached at all, as when a phone has no signal for
      // a moment. What it missed may be the end of a reply, so it keeps trying.
      if (unreachable && !gone.current) {
        setConnected(false);
        window.clearTimeout(again.current);
        again.current = window.setTimeout(() => void reload(), ASK_LOST_MS);
      }
    }
  }, [worldId, storyId, use]);

  useEffect(() => {
    gone.current = false;
    void reload();
    return () => {
      gone.current = true;
      window.clearTimeout(again.current);
    };
  }, [reload]);

  // Keeping up with the reply being written.
  //
  // The best way is a stream: the server sends each word as it is written.
  // Some paths between a device and the PC do not let a stream through
  // (Cloudflare's free tunnel is one), and a phone that locks its screen cuts
  // the stream off. The reply itself is written on the PC whatever happens
  // here. So when the stream is silent, the screen asks instead: every moment
  // or so it fetches the reply's words so far, and a number that moves when
  // the saved story has changed.
  useEffect(() => {
    let closed = false;
    let source: EventSource | null = null;
    let asking = false;
    let proof: number | undefined;
    let asker: number | undefined;
    let stamp: number | null = null;
    let fetchedFor: number | null = null;
    let heard = Date.now();
    let pending = "";
    let frame = 0;

    const flush = (): void => {
      frame = 0;
      if (!pending) return;
      const add = pending;
      pending = "";
      setLive((l) => (l ? { ...l, text: l.text + add } : l));
    };

    const onEvent = (event: StreamEvent): void => {
      if (event.type === "start") {
        pending = "";
        setLive({ messageId: event.messageId, variantId: event.variantId, text: event.text, ...(event.thinking ? { thinking: event.thinking } : {}), ...(event.follows ? { follows: event.follows } : {}) });
        // A reply this screen did not ask for, for example one started in another tab.
        if (!stateRef.current?.messages.some((m) => m.id === event.messageId)) void reload();
      } else if (event.type === "delta") {
        pending += event.text;
        // Many small pieces arrive each second; draw them at most once per frame.
        if (!frame) frame = requestAnimationFrame(flush);
      } else if (event.type === "thinking") {
        const add = event.text;
        setLive((l) => (l ? { ...l, thinking: (l.thinking ?? "") + add } : l));
      } else if (event.type === "end") {
        flush();
        void reload();
      } else if (event.type === "notes") {
        // The notes of a reply were written, or failed. The story itself did not change.
        void reload();
      } else if (event.type === "idle") {
        if (liveRef.current || stateRef.current?.live) void reload();
      }
    };

    const stopAsking = (): void => {
      asking = false;
      window.clearTimeout(asker);
    };

    const ask = async (): Promise<void> => {
      if (closed || !asking) return;
      let wait = ASK_IDLE_MS;
      try {
        const now = await api.live(worldId, storyId);
        if (closed || !asking) return;
        setConnected(true);
        if (now.live) {
          // All the words so far come each time, so nothing can be shown twice or missed.
          pending = "";
          setLive(now.live);
          if (fetchedFor !== now.live.messageId && !stateRef.current?.messages.some((m) => m.id === now.live?.messageId)) {
            fetchedFor = now.live.messageId;
            void reload();
          }
          wait = ASK_WRITING_MS;
        }
        if (stamp !== null && now.stamp !== stamp) void reload();
        else if (!now.live && (liveRef.current || stateRef.current?.live)) void reload();
        stamp = now.stamp;
        if (!now.live && (stateRef.current?.notes.state === "writing" || stateRef.current?.heads.working)) wait = ASK_NOTES_MS;
      } catch {
        if (closed || !asking) return;
        setConnected(false);
        wait = ASK_LOST_MS;
      }
      // A hidden page asks nothing. It starts again the moment it is looked at.
      if (!document.hidden) asker = window.setTimeout(() => void ask(), wait);
    };

    const startAsking = (): void => {
      if (closed || asking) return;
      asking = true;
      // A stream that never spoke is closed, so it does not sit open for nothing.
      source?.close();
      source = null;
      void ask();
    };

    const openStream = (): void => {
      window.clearTimeout(proof);
      source?.close();
      const s = new EventSource(api.streamUrl(worldId, storyId));
      source = s;
      heard = Date.now();
      let spoken = false;
      // The server says where the story stands the moment a stream opens.
      // If nothing has come by now, something on the way is holding it back.
      proof = window.setTimeout(() => {
        if (!spoken && source === s) startAsking();
      }, STREAM_PROOF_MS);
      // A quiet line the server sends now and then, to show the stream is alive.
      s.addEventListener("ping", () => {
        if (source === s) heard = Date.now();
      });
      s.onmessage = (e: MessageEvent<string>) => {
        if (source !== s) return;
        heard = Date.now();
        let event: StreamEvent;
        try {
          event = JSON.parse(e.data) as StreamEvent;
        } catch {
          return;
        }
        // Whenever a stream begins or begins again, its first words are the whole
        // reply so far, so it is safe to go back to listening at that moment.
        if (!spoken || asking) {
          spoken = true;
          window.clearTimeout(proof);
          stopAsking();
        }
        setConnected(true);
        onEvent(event);
      };
      s.onerror = () => {
        if (source !== s) return;
        // The browser tries a broken stream again by itself, and until it is back the screen asks.
        // An answer that is no stream at all is never tried again, so that one is let go.
        if (s.readyState === EventSource.CLOSED) {
          startAsking();
        } else if (!asking) {
          asking = true;
          void ask();
        }
      };
    };

    // A phone that was locked, a tab that was in the background, or a device
    // that had no signal comes back to a stream that may have died quietly.
    // Fetch the story and listen afresh.
    const onVisible = (): void => {
      if (document.hidden || closed) return;
      void reload();
      stopAsking();
      openStream();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("online", onVisible);

    // A stream can die without the browser noticing. One that has said nothing
    // for longer than the server ever stays silent is opened afresh.
    const watch = window.setInterval(() => {
      if (!document.hidden && source && !asking && Date.now() - heard > STREAM_SILENT_MS) {
        void reload();
        openStream();
      }
    }, 10_000);

    openStream();

    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("online", onVisible);
      window.clearInterval(watch);
      window.clearTimeout(proof);
      stopAsking();
      source?.close();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [worldId, storyId, reload]);

  // A reply that went on by itself from a roll belongs to the one this screen asked for.
  const now = live ?? state?.live ?? null;
  const follows = now?.follows;
  const nowId = now?.messageId;
  const nowVariant = now?.variantId;
  useEffect(() => {
    if (follows === undefined || nowId === undefined || nowVariant === undefined) return;
    setAsked((was) => (was?.messageId === follows ? { messageId: nowId, variantId: nowVariant, from: was.from ?? was.messageId } : was));
  }, [follows, nowId, nowVariant]);

  const act = useCallback(
    async (request: () => Promise<PlayState>): Promise<boolean> => {
      const n = ++sent.current;
      // A reply already being written when this was pressed was asked for elsewhere.
      const before = (stateRef.current?.live ?? liveRef.current)?.variantId ?? null;
      try {
        const next = await request();
        // An answer that a later look at the story overtook is not shown, and that look may have
        // been answered before this change was made. The story is read once more, so that
        // whatever is pressed next counts from the change and not from before it.
        if (!use(n, next)) await reload();
        if (next.live && next.live.variantId !== before) setAsked({ messageId: next.live.messageId, variantId: next.live.variantId });
        setNotice(null);
        return true;
      } catch (err) {
        setNotice(messageOf(err));
        return false;
      }
    },
    [use, reload],
  );

  const undo = useCallback(async (from?: number, since?: number): Promise<TakenBack | null> => {
    const n = ++sent.current;
    try {
      const result = from === undefined ? await api.undo(worldId, storyId, since) : await api.cut(worldId, storyId, from);
      if (!use(n, result.state)) await reload();
      setNotice(null);
      return result.restored;
    } catch (err) {
      setNotice(messageOf(err));
      return null;
    }
  }, [worldId, storyId, use, reload]);

  const redo = useCallback(async (): Promise<{ text: string; note: string } | null> => {
    const n = ++sent.current;
    try {
      const result = await api.redo(worldId, storyId);
      if (!use(n, result.state)) await reload();
      setNotice(null);
      return result.line;
    } catch (err) {
      setNotice(messageOf(err));
      // Something else happened to the story in between: show it as it stands.
      void reload();
      return null;
    }
  }, [worldId, storyId, use, reload]);

  const stop = useCallback((): void => {
    api.stop(worldId, storyId).catch((err: unknown) => setNotice(messageOf(err)));
  }, [worldId, storyId]);

  return {
    state,
    live,
    busy: live !== null || (state?.live ?? null) !== null,
    loadError,
    notice,
    connected,
    asked,
    clearNotice: useCallback(() => setNotice(null), []),
    reload,
    act,
    undo,
    redo,
    stop,
  };
}
