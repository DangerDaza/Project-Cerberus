// The two heads in Settings: whether they are awake in this world, how often
// they act, and what they have been doing in the story played last.

import { useCallback, useEffect, useState } from "react";
import type { HeadsTuning } from "../../shared/rules.ts";
import type { PlayState } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { storyFor } from "../atlas/Atlas.tsx";
import { HeadsPanel, Tune } from "../play/HeadsPanel.tsx";
import { Loading, Notice } from "../ui.tsx";

/** How often a head that is thinking is looked at again. */
const LOOK_AGAIN_MS = 2000;

export function HeadsAwake() {
  const { app, setApp } = useApp();
  const [error, setError] = useState<string | null>(null);
  const tune = (change: Partial<HeadsTuning>): void => {
    setError(null);
    api.setTuning(change).then(setApp, (err: unknown) => setError(messageOf(err)));
  };
  const { on } = app.heads;
  return (
    <>
      {error && <Notice>{error}</Notice>}
      <label className="check head-switch">
        <input type="checkbox" checked={on} onChange={(e) => tune({ on: e.target.checked })} />
        <span>{on ? "Awake" : "Asleep"}</span>
      </label>
      {!on && (
        <div className="asleep">
          <div className="asleep-heads">
            <span className="asleep-head">Evil</span>
            <span className="asleep-head">Chaos</span>
          </div>
          <p>Both are asleep. The narrator works alone, so what you read is the plain AI.</p>
        </div>
      )}
      {on && <Tune key={JSON.stringify(app.heads)} tuning={app.heads} onChange={tune} />}
    </>
  );
}

/** What the heads are at in one story: the one Settings was opened from, or the one played last. */
export function HeadsInStory({ open }: { /** Whether this part of Settings is the one in sight. Nothing is asked for before it is. */ open: boolean }) {
  const { app } = useApp();
  const worldId = app.settingsOf;
  const [state, setState] = useState<PlayState | null>(null);
  const [none, setNone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = useCallback(async (request: () => Promise<PlayState>): Promise<boolean> => {
    try {
      setState(await request());
      setError(null);
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    }
  }, []);
  // Read again when a switch or a slider changes, since where each head stands is counted by them.
  const set = JSON.stringify(app.heads);
  useEffect(() => {
    if (!open || !worldId) return;
    void act(async () => {
      const story = storyFor(await api.world(worldId), null);
      if (story) return api.story(worldId, story.id);
      setNone(true);
      throw new Error("");
    });
  }, [open, worldId, set, act]);

  const storyId = state?.story.id;
  const thinking = open && state?.heads.working === true;
  useEffect(() => {
    if (!thinking || !worldId || storyId === undefined) return;
    const timer = window.setTimeout(() => void act(() => api.story(worldId, storyId)), LOOK_AGAIN_MS);
    return () => window.clearTimeout(timer);
  }, [thinking, worldId, storyId, state, act]);

  if (!worldId || none || !app.heads.on) return null;
  if (error) return <Notice>{error}</Notice>;
  if (!state) return open ? <Loading what="what the heads are doing" /> : null;
  return <HeadsPanel worldId={worldId} storyId={state.story.id} title={state.story.title} heads={state.heads} bargain={state.bargain} act={act} />;
}
