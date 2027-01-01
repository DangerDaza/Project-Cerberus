// Asking for the opponents the story has shown, with the AI the app has set
// up. What is asked, and how the answer is read, is in fromstory.ts.
//
// The AI is the note-taker's (its connection and model, or the narrator's
// when it has none of its own): reading a passage for what it says is the
// note-taker's work. One request for each press of the button, and never
// one by itself. Nothing is written to the world or the story.

import { logAs } from "../promptlog.ts";
import type { CreatureEntry } from "../../shared/rulebook.ts";
import type { OpponentsFilled } from "../../shared/rulebook-encounter.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { Play } from "../play.ts";
import { useOf } from "../used.ts";
import { buildFillPrompt, readFill, type FillAsk } from "./fromstory.ts";
import { requireFull } from "./full.ts";
import type { Rulebook } from "./library.ts";

/** What the AI is told, from the story as the player's screen has it. */
export function fillAsk(play: Play, world: WorldDb, storyId: number): FillAsk {
  const state = play.getState(world, storyId);
  const name = (id: number): string => state.people.find((p) => p.id === id)?.name ?? "";
  return {
    player: name(state.story.playerId),
    present: state.cast
      .filter((c) => c.present && c.personId !== state.story.playerId)
      .map((c) => name(c.personId))
      .filter(Boolean),
    seen: state.messages
      .filter((m) => (m.role === "player" || m.role === "narrator") && m.text.trim())
      .map((m) => ({ from: m.role === "player" ? ("you" as const) : ("story" as const), text: m.text })),
  };
}

/** The AI that reads a passage for what it says: the note-taker's, or the narrator's where it has none of its own. Throws `none` when nothing is set up. */
export function storyReader(app: AppDb, none: string) {
  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const connectionId = notes.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) throw new UserError(none, 409);
  return { row, model: resolveModel(row, notes.model.trim() || (connectionId === narrator.connectionId ? narrator.model : "")), effort: notes.effort };
}

/**
 * Which of the book's stat blocks the latest of the story calls for, and how
 * many. Throws in plain words when the world is not played the Full way,
 * nothing is set up, or the AI gave nothing that could be read.
 */
export async function fillOpponents(app: AppDb, play: Play, world: WorldDb, storyId: number, book: Rulebook, signal?: AbortSignal): Promise<OpponentsFilled> {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (play.isWriting(world, storyId)) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  if (!world.currentScene(storyId)) throw new UserError("That story has no scene to bring anyone into.", 404);

  const { row, model, effort } = storyReader(app, "No AI is set up to read the story. Add a connection in Settings, or look the opponents up by name.");
  const creatures = book.ofKind("creature") as CreatureEntry[];
  const used = useOf({ world, storyId, as: "opponents" });
  const result = await makeConnector(row)
    .stream(
      { prompt: buildFillPrompt(fillAsk(play, world, storyId), creatures), model, effort, maxTokens: 2000, signal: signal ?? new AbortController().signal, options: aiOptions("noteTaker"), ...logAs(world, storyId, "opponents") },
      () => {},
    )
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  const filled = result.problem === "refusal" ? null : readFill(result.text, creatures);
  used(filled !== null, result.model || model, result.usage);
  if (result.problem === "refusal") throw new UserError("The AI declined to read this part of the story. Nothing was filled in. Look the opponents up by name instead.", 502);
  if (!filled) throw new UserError("The AI wrote nothing that could be read. Nothing was filled in. Try again, or look the opponents up by name.", 502);
  return filled;
}
