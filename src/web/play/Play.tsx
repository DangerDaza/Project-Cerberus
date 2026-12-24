// The play screen: the scene on the left, the story in the middle, the facts
// about each reply on the right.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.ts";
import { Brand, go, href, PageError, useApp } from "../App.tsx";
import { cx } from "../lib.ts";
import { Button, Icon, IconButton, Loading, Notice } from "../ui.tsx";
import { Composer, type Draft } from "./Composer.tsx";
import { ReplyPanel } from "./ReplyPanel.tsx";
import { ScenePanel, type SceneActions } from "./ScenePanel.tsx";
import { Transcript, type TranscriptActions } from "./Transcript.tsx";
import { usePlay } from "./usePlay.ts";

const EMPTY: Draft = { text: "", note: "" };

/** What you were writing survives a refresh, per story, until the tab is closed. */
function useDraft(worldId: string, storyId: number): [Draft, (next: Draft) => void] {
  const key = `cerberus.draft.${worldId}.${storyId}`;
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Partial<Draft> | null;
      return { text: typeof saved?.text === "string" ? saved.text : "", note: typeof saved?.note === "string" ? saved.note : "" };
    } catch {
      return EMPTY;
    }
  });
  const set = useCallback(
    (next: Draft): void => {
      setDraft(next);
      try {
        if (next.text || next.note) sessionStorage.setItem(key, JSON.stringify(next));
        else sessionStorage.removeItem(key);
      } catch {
        // Storage can be full or switched off. The draft still works for this visit.
      }
    },
    [key],
  );
  return [draft, set];
}

export function Play({ worldId, storyId }: { worldId: string; storyId: number }) {
  const { refreshApp } = useApp();
  const play = usePlay(worldId, storyId);
  const { state, live, busy, act } = play;
  const [draft, setDraft] = useDraft(worldId, storyId);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [drawer, setDrawer] = useState<"left" | "right" | null>(null);
  const [newFace, setNewFace] = useState<string | null>(null);

  // Stay at the newest words unless the player has scrolled up to read.
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [away, setAway] = useState(false);
  const toBottom = useCallback((smooth: boolean): void => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "instant" });
  }, []);
  useLayoutEffect(() => {
    if (stick.current) toBottom(false);
  }, [state, live?.text, toBottom]);

  // The running total in the side panel changes when a reply finishes.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) void refreshApp();
    wasBusy.current = busy;
  }, [busy, refreshApp]);

  useEffect(() => {
    if (state) document.title = `${state.story.title} · Cerberus`;
    return () => {
      document.title = "Cerberus";
    };
  }, [state]);

  const draftRef = useRef(draft);
  draftRef.current = draft;

  const send = useCallback((): void => {
    const { text, note } = draftRef.current;
    stick.current = true;
    void act(() => api.send(worldId, storyId, text, note)).then((ok) => {
      if (ok) setDraft(EMPTY);
    });
  }, [act, worldId, storyId, setDraft]);

  const transcriptActions = useMemo<TranscriptActions>(
    () => ({
      regenerate: () => {
        stick.current = true;
        void act(() => api.regenerate(worldId, storyId));
      },
      continueStory: () => {
        stick.current = true;
        const note = draftRef.current.note;
        void act(() => api.continueStory(worldId, storyId, note)).then((ok) => {
          if (ok && note) setDraft({ ...draftRef.current, note: "" });
        });
      },
      undo: () => {
        void play.undo().then((restored) => {
          // Hand back what was written, unless something newer is already in the box.
          if (restored && (restored.text || restored.note) && !draftRef.current.text) {
            setDraft({ text: restored.text, note: restored.note || draftRef.current.note });
          }
        });
      },
      saveEdit: (messageId, text) => act(() => api.editMessage(worldId, storyId, messageId, text)),
      chooseVersion: (messageId, index) => void act(() => api.chooseVersion(worldId, storyId, messageId, index)),
      select: (messageId) => {
        setSelectedId(messageId);
        setDrawer("right");
      },
      addNewFace: (name) => setNewFace(name),
    }),
    // `play.undo` and `act` keep their identity, so this object does too.
    [act, play.undo, worldId, storyId, setDraft],
  );

  const sceneActions = useMemo<SceneActions>(
    () => ({
      updateScene: (scene) => act(() => api.updateScene(worldId, storyId, scene)),
      setCast: (member) => act(() => api.setCast(worldId, storyId, member)),
      endScene: (scene, castIds) => {
        stick.current = true;
        return act(() => api.endScene(worldId, storyId, scene, castIds));
      },
      reload: play.reload,
      conditions: {
        give: (personId, input) => act(() => api.giveCondition(worldId, personId, { ...input, storyId }).then(() => api.story(worldId, storyId))),
        end: (conditionId, reason) => act(() => api.endCondition(worldId, conditionId, reason, storyId).then(() => api.story(worldId, storyId))),
        remove: (conditionId) => act(() => api.removeCondition(worldId, conditionId).then(() => api.story(worldId, storyId))),
      },
      phases: {
        write: (personId, phases) => act(() => api.setPhases(worldId, personId, phases).then(() => api.story(worldId, storyId))),
        clear: (personId) => act(() => api.removePhases(worldId, personId).then(() => api.story(worldId, storyId))),
        moveOn: (arcId) => act(() => api.moveOn(worldId, storyId, arcId).then(() => api.story(worldId, storyId))),
        stay: (arcId) => act(() => api.stayPut(worldId, arcId).then(() => api.story(worldId, storyId))),
      },
      covers: {
        write: (personId, covers, skill) => act(() => api.setCovers(worldId, personId, covers, skill).then(() => api.story(worldId, storyId))),
        out: (coverId, reason) => act(() => api.truthOut(worldId, storyId, coverId, reason).then(() => api.story(worldId, storyId))),
        backIn: (coverId) => act(() => api.truthBackIn(worldId, coverId).then(() => api.story(worldId, storyId))),
      },
    }),
    [act, play.reload, worldId, storyId],
  );

  if (play.loadError) {
    return (
      <>
        <header className="topbar">
          <Brand />
        </header>
        <PageError message={play.loadError} onRetry={() => void play.reload()} />
      </>
    );
  }
  if (!state) {
    return (
      <>
        <header className="topbar">
          <Brand />
        </header>
        <Loading what="the story" />
      </>
    );
  }

  const playerName = state.people.find((p) => p.id === state.story.playerId)?.name ?? "your character";
  const shown = state.messages.find((m) => m.id === (selectedId ?? state.lastNarratorId)) ?? null;
  const shownIsLatest = shown?.id === state.lastNarratorId;

  return (
    <div className="play">
      <header className="topbar">
        <IconButton
          icon="pin"
          label="Scene and cast"
          className="drawer-toggle drawer-toggle-left"
          aria-expanded={drawer === "left"}
          onClick={() => setDrawer(drawer === "left" ? null : "left")}
        />
        <Brand />
        <nav className="crumbs grow" aria-label="Where you are">
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
          <a href={href.world(state.world.id)}>{state.world.name}</a>
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
          <strong>{state.story.title}</strong>
        </nav>
        <a className="icon-btn" href={href.heard(state.world.id, state.story.id)} aria-label="What you have heard" title="What you have heard">
          <Icon name="quote" />
        </a>
        <IconButton
          icon="info"
          label="Facts about the reply"
          className="drawer-toggle drawer-toggle-right"
          aria-expanded={drawer === "right"}
          onClick={() => setDrawer(drawer === "right" ? null : "right")}
        />
        <IconButton icon="settings" label="Settings" onClick={() => go(href.settings())} />
      </header>

      <div className="play-body">
        <aside className={cx("side", "side-left", drawer === "left" && "open")} aria-label="Scene and cast">
          <ScenePanel state={state} busy={busy} actions={sceneActions} newFace={newFace} onNewFaceDone={() => setNewFace(null)} />
        </aside>

        <main className="story-col">
          <div
            className="transcript"
            ref={scroller}
            onScroll={(e) => {
              const el = e.currentTarget;
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              stick.current = atBottom;
              setAway(!atBottom);
            }}
          >
            {!play.connected && (
              <div className="banner" role="status" style={{ marginBottom: "1rem" }}>
                Lost touch with Cerberus. Trying again…
              </div>
            )}
            <Transcript state={state} live={live} busy={busy} selectedId={selectedId} actions={transcriptActions} />
          </div>

          <div style={{ position: "relative" }}>
            {away && busy && (
              <Button
                small
                className="jump"
                onClick={() => {
                  stick.current = true;
                  toBottom(true);
                }}
              >
                Jump to the newest words
              </Button>
            )}
            <Composer
              draft={draft}
              onDraft={setDraft}
              busy={busy}
              onSend={send}
              onStop={play.stop}
              onRoll={(label, sides, bonus) => {
                stick.current = true;
                return act(() => api.dice(worldId, storyId, label, sides, bonus));
              }}
              playerName={playerName}
            />
          </div>
        </main>

        <aside className={cx("side", "side-right", drawer === "right" && "open")} aria-label="Facts about the reply">
          <ReplyPanel
            worldId={worldId}
            storyId={storyId}
            message={shown}
            isLatest={shownIsLatest}
            writing={busy}
            notes={state.notes}
            onRetryNotes={() => void act(() => api.retryNotes(worldId, storyId))}
          />
        </aside>
        <button
          type="button"
          className={cx("scrim", drawer !== null && "open")}
          aria-label="Close the side panel"
          onClick={() => setDrawer(null)}
        />
      </div>

      {play.notice && (
        <div className="toasts">
          <Notice onDismiss={play.clearNotice}>{play.notice}</Notice>
        </div>
      )}
    </div>
  );
}
