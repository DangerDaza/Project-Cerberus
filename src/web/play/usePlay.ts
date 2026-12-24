// Keeps the play screen in step with the server: the saved story, and the
// reply being written right now.
//
// The story comes from ordinary requests. The words of a reply in progress
// come only from the stream, in order, so nothing is ever shown twice or
// missed, even if the connection drops and comes back half way through.

import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveInfo, PlayState, StreamEvent } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";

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
  clearNotice: () => void;
  reload: () => Promise<void>;
  /** Run something that answers with the story as it now stands. True if it worked. */
  act: (request: () => Promise<PlayState>) => Promise<boolean>;
  undo: () => Promise<{ text: string; note: string } | null>;
  stop: () => void;
}

export function usePlay(worldId: string, storyId: number): PlayHandle {
  const [state, setState] = useState<PlayState | null>(null);
  const [live, setLive] = useState<LiveInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);

  // Answers can arrive out of order. Each request takes a number when it is
  // sent, and an answer is only used if nothing newer has been used already.
  const sent = useRef(0);
  const used = useRef(0);
  const stateRef = useRef<PlayState | null>(null);
  const liveRef = useRef<LiveInfo | null>(null);
  liveRef.current = live;

  const use = useCallback((n: number, next: PlayState): void => {
    if (n <= used.current) return;
    used.current = n;
    stateRef.current = next;
    setState(next);
    if (!next.live) setLive(null);
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    const n = ++sent.current;
    try {
      use(n, await api.story(worldId, storyId));
      setLoadError(null);
    } catch (err) {
      if (stateRef.current) setNotice(messageOf(err));
      else setLoadError(messageOf(err));
    }
  }, [worldId, storyId, use]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // The stream of the reply being written.
  useEffect(() => {
    const source = new EventSource(api.streamUrl(worldId, storyId));
    let pending = "";
    let frame = 0;
    const flush = (): void => {
      frame = 0;
      if (!pending) return;
      const add = pending;
      pending = "";
      setLive((l) => (l ? { ...l, text: l.text + add } : l));
    };

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (e: MessageEvent<string>) => {
      let event: StreamEvent;
      try {
        event = JSON.parse(e.data) as StreamEvent;
      } catch {
        return;
      }
      setConnected(true);
      if (event.type === "start") {
        pending = "";
        setLive({ messageId: event.messageId, variantId: event.variantId, text: event.text });
        // A reply this screen did not ask for, for example one started in another tab.
        if (!stateRef.current?.messages.some((m) => m.id === event.messageId)) void reload();
      } else if (event.type === "delta") {
        pending += event.text;
        // Many small pieces arrive each second; draw them at most once per frame.
        if (!frame) frame = requestAnimationFrame(flush);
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
    return () => {
      source.close();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [worldId, storyId, reload]);

  const act = useCallback(
    async (request: () => Promise<PlayState>): Promise<boolean> => {
      const n = ++sent.current;
      try {
        use(n, await request());
        setNotice(null);
        return true;
      } catch (err) {
        setNotice(messageOf(err));
        return false;
      }
    },
    [use],
  );

  const undo = useCallback(async (): Promise<{ text: string; note: string } | null> => {
    const n = ++sent.current;
    try {
      const result = await api.undo(worldId, storyId);
      use(n, result.state);
      setNotice(null);
      return result.restored;
    } catch (err) {
      setNotice(messageOf(err));
      return null;
    }
  }, [worldId, storyId, use]);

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
    clearNotice: useCallback(() => setNotice(null), []),
    reload,
    act,
    undo,
    stop,
  };
}
