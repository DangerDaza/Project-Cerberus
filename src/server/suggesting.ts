// Asking for ideas of what to do next, with the AI the app has set up. What is asked, and how the answer is read, is in suggest.ts.

import { logAs } from "./promptlog.ts";
import { makeConnector, resolveModel } from "./ai/connect.ts";
import { aiOptions } from "./ai/inforce.ts";
import { estimateCostUsd } from "./ai/pricing.ts";
import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";
import type { Play } from "./play.ts";
import { buildSuggestPrompt, readIdeas, type SuggestAsk } from "./suggest.ts";
import { useOf } from "./used.ts";

export const getSuggest = (app: AppDb): boolean => app.getSetting<boolean>("suggest.on", false) === true;
export const setSuggest = (app: AppDb, on: boolean): void => app.setSetting("suggest.on", on);

/** What the AI is told, from the story as the player's screen has it. */
export function suggestAsk(play: Play, world: WorldDb, storyId: number): SuggestAsk {
  const state = play.getState(world, storyId);
  const person = world.getPerson(state.story.playerId);
  const name = (id: number): string => state.people.find((p) => p.id === id)?.name ?? "";
  return {
    name: person?.name ?? "",
    who: person?.summary ?? "",
    want: person?.want ?? "",
    refuses: person?.refuses ?? "",
    scene: {
      place: state.scene.place,
      storyTime: state.scene.storyTime,
      present: state.cast
        .filter((c) => c.present && c.personId !== state.story.playerId)
        .map((c) => name(c.personId))
        .filter(Boolean),
    },
    seen: state.messages
      // How a fight went is part of the story as the player has read it.
      .filter((m) => (m.role === "player" || m.role === "narrator" || (m.dice?.fight?.type === "end" && m.dice.fight.summary)) && m.text.trim())
      .map((m) => ({ from: m.role === "player" ? ("you" as const) : ("story" as const), text: m.text })),
  };
}

/** Three ideas for the player of a story. Throws in plain words when it is off, nothing is set up, or the AI gave nothing usable. */
export async function suggestMoves(app: AppDb, play: Play, world: WorldDb, storyId: number, signal?: AbortSignal): Promise<string[]> {
  if (!getSuggest(app)) throw new UserError("Ideas for what to do next are switched off. Switch them on in Settings.", 409);
  const own = app.getPretend();
  const narrator = app.getNarrator();
  const connectionId = own.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) throw new UserError("No AI is set up to write ideas. Add a connection in Settings.", 409);
  const model = resolveModel(row, own.model.trim() || (connectionId === narrator.connectionId ? narrator.model : ""));
  const ask = suggestAsk(play, world, storyId);
  const used = useOf({ world, storyId, as: "ideas" });
  const result = await makeConnector(row)
    .stream(
      { prompt: buildSuggestPrompt(ask), model, effort: own.effort, maxTokens: 1200, signal: signal ?? new AbortController().signal, options: aiOptions("pretend"), ...logAs(world, storyId, "ideas") },
      () => {},
    )
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  const ideas = result.problem === "refusal" ? [] : readIdeas(result.text, ask.scene.present);
  used(ideas.length > 0, result.model || model, result.usage);
  if (result.problem === "refusal") throw new UserError("The AI declined to write ideas for this moment.", 502);
  if (ideas.length === 0) throw new UserError("The AI wrote no ideas that could be read. Try again.", 502);
  return ideas;
}
