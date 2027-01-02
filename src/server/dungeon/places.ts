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

/** For how many replies they still stand at the way in, when nobody goes in and the narrator does not bring them there anew. */
const STAYS = 4;

/** Every dungeon this story has come to, the newest first, and whether its people stand at the way into it now: that is never more than one. */
export function placesIn(world: WorldDb, storyId: number, messages: readonly MessageRow[] = world.listMessages(storyId)): { d: Dungeon; here: boolean; been: boolean }[] {
  const scene = world.currentScene(storyId)?.id;
  const told = new Map(world.rules.open.list<PlaceBody>(PLACE, { storyId }).map((e) => [`${e.body.messageId}/${e.body.variantId}`, e.body.dungeon]));
  const been = new Set<string>();
  const met = new Set<string>();
  /** Where they stand, and how many replies ago they came there or came out again. */
  let [at, since, inside] = ["", 0, ""];
  const come = (id: string): void => {
    met.delete(id);
    met.add(id);
    [at, since] = [id, 0];
  };
  for (const m of messages) {
    const deed = m.kind === "dungeon" ? parseJson<DungeonDeed>(m.data) : null;
    if (deed?.do === "enter") {
      been.add(deed.dungeon);
      come((inside = deed.dungeon));
    }
    if (deed?.do === "leave") {
      if (inside) come(inside);
      inside = "";
    }
    if (m.role === "narrator") {
      const id = told.get(`${m.id}/${m.active_variant_id}`);
      since++;
      if (id) come(id);
    }
    if (m.scene_id !== scene || since >= STAYS) at = "";
  }
  return [...met].reverse().flatMap((id) => {
    const d = planOf(world, id);
    return d ? [{ d, here: id === at, been: been.has(id) }] : [];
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
Write up to the way in and stop there. Do not take anyone inside, and do not tell what is in there, even when the player writes that they go in: the line is how they go in. Write it again each time the story comes back to the way in, and each time somebody means to go in.
Only a place they stand before gets the line. One that is only spoken of or seen far off does not, and neither does a house, a shop, a street or a cellar where nothing waits. Never write the line in a fight, or while they are in a dungeon.`;
