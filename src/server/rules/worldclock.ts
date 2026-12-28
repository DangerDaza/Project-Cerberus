// The time of a world, worked out so that nobody is ever asked for it. Stories
// in a world reach each other in order, so each needs a date; a player has no
// way of knowing which one would be right. The app does.

import { addHours, FIRST_DAY, isLater, isStoryDate } from "../../shared/time.ts";
import type { SuggestedStory } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { listHappenings } from "./happenings.ts";
import { listPlots } from "./plots.ts";

/** The clocks of the stories that may be read, the one played last first. A sealed story's clock would give away how far it has come. */
function clocks(world: WorldDb): string[] {
  return world.listStories().map((s) => world.currentScene(s.id)?.storyTime ?? "").filter(isStoryDate);
}

const latest = (times: string[]): string | undefined => times.reduce<string | undefined>((a, b) => (a === undefined || isLater(b, a) ? b : a), undefined);

/**
 * When a new story starts: where the story that has come furthest stands, so
 * everything that has happened in the world has happened. In a world with no
 * story yet, what the world itself says: its ready-made story, the day after
 * the last thing on its record, or the day its first plot starts.
 */
export function newStoryClock(world: WorldDb): string {
  const furthest = latest(clocks(world));
  if (furthest) return furthest;
  const ready = parseJson<SuggestedStory>(world.getMeta("suggested_story") || null)?.scene.storyTime ?? "";
  if (isStoryDate(ready)) return ready;
  const happened = latest(listHappenings(world, world.rules.open).map((h) => h.when).filter(isStoryDate));
  if (happened) return addHours(happened, 24);
  const starts = listPlots(world).map((p) => p.starts).filter(isStoryDate);
  return starts.reduce<string | undefined>((a, b) => (a === undefined || isLater(a, b) ? b : a), undefined) ?? FIRST_DAY;
}

/** Where the world stands for whoever is writing something into it: the clock of the story they played last. */
export function worldStands(world: WorldDb): string {
  return clocks(world)[0] ?? newStoryClock(world);
}

/**
 * When a story's next scene opens. The tracker moves the clock as the story
 * tells it, so the next scene goes on from there. With nothing to move it the
 * clock would stand still for good, and the world with it: then a new scene is
 * a new morning.
 */
export function nextSceneClock(world: WorldDb, storyId: number, tracked: boolean): string {
  const now = world.currentScene(storyId)?.storyTime ?? "";
  if (!now.trim()) return newStoryClock(world);
  if (tracked || !isStoryDate(now)) return now;
  return `${addHours(now.slice(0, 10), 24).slice(0, 10)}T08:00`;
}
