// The narrator's thinking, kept with the reply it was done for.
//
// It is kept only when Settings says to show it, and never for a story that is
// sealed. Nothing the app sends an AI is ever read from here, so a reply's
// thinking goes no further than the screen.

import { cleanThinking, type ThinkingSettings } from "../shared/thinking.ts";
import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";

const KIND = "thought";
const KEY = "thinking";

interface ThoughtBody {
  messageId: number;
  variantId: number;
  text: string;
}

export function getThinking(app: AppDb): ThinkingSettings {
  return cleanThinking(app.getSetting<unknown>(KEY, {}));
}

export function setThinking(app: AppDb, next: ThinkingSettings): void {
  app.setSetting(KEY, cleanThinking(next));
}

export function keepThought(world: WorldDb, storyId: number, turnId: number, body: ThoughtBody): void {
  if (!body.text.trim() || world.getStory(storyId)?.sealed === 1) return;
  world.rules.open.add({ kind: KIND, storyId, turnId, body: { ...body, text: body.text.trim() } });
}

/** What was thought before one version of a reply, or nothing when none was kept. */
export function thoughtOf(world: WorldDb, storyId: number, messageId: number, variantId: number): string {
  const message = world.getMessage(messageId);
  if (!message || message.story_id !== storyId) throw new UserError("That reply doesn't exist.", 404);
  return (
    world.rules.open
      .list<ThoughtBody>(KIND, { storyId, ...(message.turn_id === null ? {} : { turnId: message.turn_id }) })
      .find((e) => e.body.messageId === messageId && e.body.variantId === variantId)?.body.text ?? ""
  );
}
