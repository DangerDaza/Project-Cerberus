// Keeping newcomers: the switch, and the work after a reply. Who counts as a
// newcomer, what they are dealt and what is asked of the AI are in newcomers.ts.
//
// On unless it is switched off in Settings. With it off nothing here runs and no AI
// is asked anything. With it on, the work is done in the background after a
// reply and never holds one up. A card that could not be written is tried
// once more after a later reply, and then left: the stranger stays a stranger.

import { logAs } from "../promptlog.ts";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { CastEventData, Person } from "../../shared/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { useOf, type Keep } from "../used.ts";
import { buildNewcomerPrompt, dealWant, passagesOf, readNewcomer, toKeep, type Dealt, type Dice, type NewcomerCard } from "./newcomers.ts";

export const getNewcomers = (app: AppDb): boolean => app.getSetting<boolean>("newcomers.on", true) === true;
export const setNewcomers = (app: AppDb, on: boolean): void => app.setSetting("newcomers.on", on);

const TRIES = 2;
const realDice: Dice = (n) => Math.floor(Math.random() * n);

/** Asks an AI for a newcomer's card. Null when nothing is set up, the AI declined, or the answer could not be read. */
export async function writeCard(app: AppDb, ask: Parameters<typeof buildNewcomerPrompt>[0], keep?: Keep): Promise<NewcomerCard | null> {
  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const connectionId = notes.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) return null;
  const model = resolveModel(row, notes.model.trim() || (connectionId === narrator.connectionId ? narrator.model : ""));
  const used = useOf(keep);
  const result = await makeConnector(row)
    .stream({ prompt: buildNewcomerPrompt(ask), model, effort: notes.effort, maxTokens: 1500, signal: new AbortController().signal, options: aiOptions("noteTaker"), ...(keep ? logAs(keep.world, keep.storyId, "newcomers") : {}) }, () => {})
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  const card = result.problem === "refusal" ? null : readNewcomer(result.text, ask.dealt, ask.passages);
  used(card !== null, result.model || model, result.usage);
  return card;
}

const busy = new Set<string>();

/**
 * After a reply: anyone the narrator made up who has now spoken in two
 * replies of this story is given a card, added to the world's people and put
 * in the scene. Resolves when it is done and never throws. Gives back the
 * people it kept.
 */
export async function keepNewcomers(app: AppDb, world: WorldDb, storyId: number, dice: Dice = realDice): Promise<Person[]> {
  const kept: Person[] = [];
  try {
    const story = world.getStory(storyId);
    // A story the app plays by itself is sealed: nobody it makes up may show on the list of people.
    if (!story || story.sealed) return kept;
    const replies = world
      .listMessages(storyId)
      .filter((m) => m.role === "narrator" && m.text.trim())
      .map((m) => m.text);
    // Someone the player deleted is no stranger. Making them again would undo the deleting, and putting
    // the first one back would then leave two people of one name.
    const known = [...world.listPeople(), ...world.listDeleted().people];
    for (const stranger of toKeep(replies, known)) {
      const key = `${world.id}:${stranger.name.toLowerCase()}`;
      const triesKey = `newcomer.tries.${stranger.name.toLowerCase()}`;
      const tries = Number(world.getMeta(triesKey) || "0");
      if (busy.has(key) || tries >= TRIES) continue;
      busy.add(key);
      try {
        world.setMeta(triesKey, String(tries + 1));
        const scene = world.currentScene(storyId);
        const presentIds = scene
          ? world
              .listCast(scene.id)
              .filter((c) => c.present)
              .map((c) => c.personId)
          : [];
        const dealt: Dealt | null = dealWant(withoutEnemies(world.listPeople()), { playerId: story.player_id, presentIds }, dice);
        const card = await writeCard(app, { name: stranger.name, passages: passagesOf(replies, stranger.name), dealt, premise: world.getMeta("premise") }, { world, storyId, as: "newcomers" });
        if (!card) continue;
        // Someone may have added them by hand while the card was being written.
        if (world.listPeople().some((p) => p.name.toLowerCase() === stranger.name.toLowerCase())) continue;
        const person = world.createPerson({
          name: stranger.name,
          role: "cast",
          // A summary the passages did not bear out was thrown away; the plain fact of where they were met stands in.
          summary: card.summary || `${stranger.name}, met in the story "${story.title}".`,
          look: card.look,
          voice: card.voice,
          sampleLines: "",
          want: card.want,
          refuses: card.refuses,
          notes: "",
          privateNotes: `Brought into the story "${story.title}" by the narrator, and kept by the app as a person of this world. Who they are, how they look and how they talk were written from what the story showed.${
            card.want && dealt ? ` What they want was dealt by the app (it hangs on ${dealt.onName}) and only put into words by the AI.` : ""
          } Change anything you like.`,
        });
        world.setMeta(triesKey, "");
        kept.push(person);
        const now = world.currentScene(storyId);
        if (now && !world.getCastMember(now.id, person.id)?.present) {
          world.setCastMember(now.id, person.id, true, "");
          // Shown in the story, like someone brought in by hand: the player should see that the world gained a person.
          const data: CastEventData = { personId: person.id, present: true, before: null, auto: false };
          world.addMessage({ storyId, sceneId: now.id, turnId: null, role: "event", kind: "cast", text: `${person.name} is now one of this world's people, and is in the scene.`, data });
        }
      } catch (err) {
        console.error(`${stranger.name} could not be kept as a person:`, err instanceof Error ? err.message : err);
      } finally {
        busy.delete(key);
      }
    }
  } catch (err) {
    console.error("Newcomers could not be looked for:", err);
  }
  return kept;
}
