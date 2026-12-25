// A story as a file to keep.
//
// One address hands the whole story over as a Markdown document. It is made
// from the state the play screen is given (shared/storyfile.ts), so it holds
// what the player has already been shown and nothing else. Both doors may ask
// for it: it is the player's own story, the same words the screen shows.

import type { Context, Hono } from "hono";
import { storyAsMarkdown, storyFileName } from "../shared/storyfile.ts";
import type { WorldDb } from "./db/worlddb.ts";
import type { Play } from "./play.ts";

export interface StoryFileDeps {
  play: Play;
  /** The world an address names, or a refusal in plain words. */
  world: (c: Context) => WorldDb;
  /** A whole number from an address. */
  id: (c: Context, name: string) => number;
  /** The time the file is made. Tests set it. */
  now?: () => Date;
}

const two = (n: number): string => String(n).padStart(2, "0");

/** The PC's own time as "2026-03-03T19:40:00": the form notes apps read as a date and time. */
export function localStamp(d: Date): string {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/**
 * The header that names a download. The plain name is letters only, for
 * anything that reads nothing else; the full name rides beside it, written
 * the way RFC 5987 asks, for browsers that read it.
 */
export function downloadAs(name: string): string {
  const plain = name.replace(/[^A-Za-z0-9._-]/g, "-");
  const full = encodeURIComponent(name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${full}`;
}

export function storyFileRoutes(hono: Hono, d: StoryFileDeps): void {
  hono.get("/api/worlds/:world/stories/:story/file", (c) => {
    const state = d.play.getState(d.world(c), d.id(c, "story"));
    const file = storyAsMarkdown(state, { savedAt: localStamp((d.now ?? (() => new Date()))()) });
    return c.body(file, 200, {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": downloadAs(storyFileName(state.story.title)),
      "cache-control": "no-store",
    });
  });
}
