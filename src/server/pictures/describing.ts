// Asking for a description to draw, with the AI the app has set up. What is asked, and how the answer is read, is in describe.ts.

import { logAs } from "../promptlog.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import { UserError } from "../errors.ts";
import { useOf, type Keep } from "../used.ts";
import { readWords } from "./describe.ts";

/** Asks for a description. Throws in plain words when there is no AI, it declined, or it wrote nothing. */
export async function describe(app: AppDb, prompt: Prompt, signal: AbortSignal, keep?: Keep): Promise<string> {
  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const connectionId = notes.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) throw new UserError("No AI is set up to describe the picture. Add a connection in Settings, or write the words yourself.", 409);
  const model = resolveModel(row, notes.model.trim() || (connectionId === narrator.connectionId ? narrator.model : ""));
  const used = useOf(keep);
  const result = await makeConnector(row)
    .stream({ prompt, model, effort: notes.effort, maxTokens: 1500, signal, options: aiOptions("noteTaker"), ...logAs(keep?.world ?? null, keep?.storyId ?? null, "pictures") }, () => {})
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  const words = result.problem === "refusal" ? "" : readWords(result.text);
  used(words !== "", result.model || model, result.usage);
  if (result.problem === "refusal") throw new UserError("The AI declined to describe this. You can write the words yourself.", 502);
  if (!words) throw new UserError("The AI wrote no description. Try again, or write the words yourself.", 502);
  return words;
}
