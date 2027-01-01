// The addresses of the prompt log.

import type { Hono } from "hono";
import type { LogLine, LogView } from "../shared/promptlog.ts";
import type { AppDb } from "./db/appdb.ts";
import type { Worlds } from "./db/worlds.ts";
import { UserError } from "./errors.ts";
import { LOG_KEEPS, type PromptLog } from "./promptlog.ts";

const KEY = "promptlog.on";
export const getLogging = (app: AppDb): boolean => app.getSetting<boolean>(KEY, true) === true;

export function promptLogRoutes(hono: Hono, d: { log: PromptLog | undefined; app: AppDb; worlds: Worlds }): void {
  /** The line with its world and story named, or nothing when either is deleted. */
  const named = <T extends LogLine>(line: T): T | null => {
    if (line.worldId === null) return line;
    const world = d.worlds.get(line.worldId);
    if (!world) return null;
    const story = line.storyId === null ? null : world.getStory(line.storyId);
    if (line.storyId !== null && story?.sealed !== 0) return null;
    return { ...line, worldName: world.getMeta("name"), storyTitle: story?.title ?? "" };
  };
  const view = async (): Promise<LogView> => ({
    on: getLogging(d.app),
    keeps: LOG_KEEPS,
    lines: ((await d.log?.list()) ?? []).map(named).filter((l) => l !== null),
  });

  hono.get("/api/prompt-log", async (c) => c.json(await view()));

  hono.get("/api/prompt-log/:id", async (c) => {
    const entry = await d.log?.get(c.req.param("id"));
    const shown = entry ? named(entry) : null;
    if (!shown) throw new UserError("That request is no longer in the log. Only the newest ones are kept.", 404);
    return c.json(shown);
  });

  hono.put("/api/prompt-log", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { on?: unknown };
    if (typeof b.on !== "boolean") throw new UserError("Say whether the log is on.");
    d.app.setSetting(KEY, b.on);
    return c.json(await view());
  });

  hono.delete("/api/prompt-log", async (c) => {
    await d.log?.forget();
    return c.json(await view());
  });
}
