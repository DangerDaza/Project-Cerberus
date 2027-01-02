// The two heads in Settings: what they have been doing in the story played
// last. Whether each acts and how often is SettingsHeads.tsx.

import { useCallback, useEffect, useState } from "react";
import type { PlayState } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { storyFor } from "../atlas/Atlas.tsx";
import { HeadsPanel } from "../play/HeadsPanel.tsx";
import { Loading, Notice } from "../ui.tsx";

/** How often a head that is thinking is looked at again. */
const LOOK_AGAIN_MS = 2000;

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

  if (!worldId || none || !(app.evil.enabled || app.chaos.enabled)) return null;
  if (error) return <Notice>{error}</Notice>;
  if (!state) return open ? <Loading what="what the heads are doing" /> : null;
  return <HeadsPanel worldId={worldId} storyId={state.story.id} title={state.story.title} heads={state.heads} bargain={state.bargain} act={act} />;
}
