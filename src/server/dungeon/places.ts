// The dungeons of a story: those the narrator has brought it to, and where each one's plan is kept (docs/decisions.md
// Du15 and Du16).
//
// The narrator ends a reply with one line when the story comes to the way into such a place. Here the line is taken out
// of the reply, and a number is thrown that decides the plan (src/shared/dungeon-make.ts). A place the story has been to
// before is the same dungeon, as it was left. Going in is offered where the story stands at such a place, and nowhere else.

import { randomInt } from "node:crypto";
import { CRYPT } from "../../shared/dungeon-crypt.ts";
import { dressed, makeDungeon, noWords, readPlaceTag, withoutPlaceTag, type DungeonWords, type PlaceCall } from "../../shared/dungeon-make.ts";
import type { Dungeon, DungeonDeed } from "../../shared/dungeon.ts";
import { parseJson, type MessageRow, type WorldDb } from "../db/worlddb.ts";
import { fightNow } from "../rulebook/fight.ts";
import { getSetting } from "../rulebook/light.ts";

/** The narrator's line, as it is kept: which dungeon it means, and the version of the reply it stood in. */
const PLACE = "dungeon_place";
interface PlaceBody {
  dungeon: string;
  name: string;
  messageId: number;
  variantId: number;
}

/** What a made dungeon is made from. The plan itself is not kept: these always give the same one. */
interface KeptPlan {
  call: PlaceCall;
  seed: number;
  words?: DungeonWords;
}
const planKey = (id: string): string => `dungeon.plan.${id}`;
const plans = new Map<string, { raw: string; d: Dungeon }>();
const PLANS_MOST = 40;

/** A dungeon by its id, as this world has it. Nothing for an id nobody made. */
export function planOf(world: WorldDb, id: string): Dungeon | undefined {
  if (id === CRYPT.id) return CRYPT;
  const raw = world.getMeta(planKey(id));
  if (!raw) return undefined;
  const key = `${world.id}/${id}`;
  const had = plans.get(key);
  if (had?.raw === raw) return had.d;
  const kept = parseJson<KeptPlan>(raw);
  if (!kept) return undefined;
  const d = dressed(makeDungeon(id, kept.call, kept.seed), kept.words ?? noWords());
  plans.delete(key);
  plans.set(key, { raw, d });
  if (plans.size > PLANS_MOST) plans.delete(plans.keys().next().value!);
  return d;
}

/** The line a made dungeon came from, and whether anything was written for it yet. */
export const callOf = (world: WorldDb, id: string): KeptPlan | null => parseJson<KeptPlan>(world.getMeta(planKey(id)) || null);

export function keepWords(world: WorldDb, id: string, words: DungeonWords): void {
  const kept = callOf(world, id);
  if (kept) world.setMeta(planKey(id), JSON.stringify({ ...kept, words } satisfies KeptPlan));
}

const plain = (name: string): string => name.toLowerCase().replace(/^(?:the|an?)\s+/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const entersOf = (messages: readonly MessageRow[]): { id: string; sceneId: number | null }[] =>
  messages.flatMap((m) => {
    const deed = m.kind === "dungeon" ? parseJson<DungeonDeed>(m.data) : null;
    return deed?.do === "enter" ? [{ id: deed.dungeon, sceneId: m.scene_id }] : [];
  });

/** Every dungeon this story has come to, and whether its people stand at it now. The newest comes first. */
export function placesIn(world: WorldDb, storyId: number, messages: readonly MessageRow[] = world.listMessages(storyId)): { d: Dungeon; here: boolean; been: boolean }[] {
  const scene = world.currentScene(storyId)?.id;
  const byId = new Map(messages.map((m) => [m.id, m]));
  const told = world.rules.open.list<PlaceBody>(PLACE, { storyId }).flatMap((e) => {
    const m = byId.get(e.body.messageId);
    return m && m.active_variant_id === e.body.variantId ? [{ id: e.body.dungeon, sceneId: m.scene_id, at: m.id }] : [];
  });
  const entered = entersOf(messages);
  const all = [...entered.map((x) => ({ ...x, at: 0 })), ...told];
  return [...new Set(all.map((x) => x.id).reverse())].flatMap((id) => {
    const d = planOf(world, id);
    return d ? [{ d, here: all.some((x) => x.id === id && x.sceneId === scene), been: entered.some((x) => x.id === id) }] : [];
  });
}

/**
 * Takes the narrator's line out of a finished reply and keeps it, tied to that version of that reply. Answers with the
 * reply as it is saved, and the id of a dungeon that is new and has no words of its own yet. A reply that was stopped
 * or cut short brings nobody anywhere, and neither does one written in a fight or down in a dungeon.
 */
export function takePlace(world: WorldDb, storyId: number, reply: { turnId: number; messageId: number; variantId: number; status: string; text: string }, inside: boolean): { text: string; made?: string } {
  if (getSetting(world).mode !== "full" || (reply.status !== "done" && reply.status !== "stopped")) return { text: reply.text };
  const text = withoutPlaceTag(reply.text);
  if (text === reply.text.trimEnd()) return { text: reply.text };
  const call = world.getStory(storyId)?.sealed === 0 && reply.status === "done" && !inside && !fightNow(world, storyId) ? readPlaceTag(reply.text) : undefined;
  if (!call) return { text: text.trim() === "" ? reply.text : text };
  const known = placesIn(world, storyId).find((p) => plain(p.d.name) === plain(call.name));
  const dungeon = known?.d.id ?? `made-${randomInt(2 ** 47).toString(36)}`;
  if (!known) world.setMeta(planKey(dungeon), JSON.stringify({ call, seed: randomInt(2 ** 31) } satisfies KeptPlan));
  world.rules.open.add({ kind: PLACE, storyId, turnId: reply.turnId, body: { dungeon, name: call.name, messageId: reply.messageId, variantId: reply.variantId } satisfies PlaceBody });
  return { text, ...(known ? {} : { made: dungeon }) };
}

/** The standing passage on places that are walked on a map. Empty in a world that is not played the Full way. */
export const bookPartPlaces = (world: WorldDb): string => (getSetting(world).mode === "full" ? PLACES : "");

const PLACES = `Coming to a dungeon
Some places are not told but walked: the player moves through them on a map, room by room, and the app makes the rooms and everything in them. That is so for a crypt, a tomb, a ruin, a cave, a mine, a burrow, a robbers' hideout, and for any place like these with danger inside. When the story brings the player's character to the way into one, and they could go in now, end your reply with one line of exactly this form, on its own:
<dungeon name="The Salt Crypt" ground="crypt" who="dead" size="small">a priest's daughter went in two nights ago and has not come out</dungeon>
- name: what the story calls it. A place that has been named before keeps its name to the letter, and is then the same place, as it was left.
- ground: crypt for anything that was built. cave for bare rock and earth.
- who: who holds it now, whichever of these is nearest: dead, goblins, outlaws, beasts.
- size: small, middling or large. Take small unless the story has made more of it.
- Between the marks: why anyone would go in, in under twenty words. If there is something in there that they came for, name it.
Write up to the way in and stop there. Do not take anyone inside, and do not tell what is in there, even when the player writes that they go in: the line is how they go in. Write it again each time the story comes back to the way in.
Only a place they stand before gets the line. One that is only spoken of or seen far off does not, and neither does a house, a shop, a street or a cellar where nothing waits. Never write the line in a fight, or while they are in a dungeon.`;
