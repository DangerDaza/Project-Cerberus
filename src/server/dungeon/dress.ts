// What a made dungeon is called from room to room, and what there is to find in it, written to fit the story
// (docs/decisions.md Du17).
//
// The plan is the app's own (src/shared/dungeon-make.ts): the rooms, the doors, who waits where, every trap, and what
// each find is worth. One request by the narrator's AI gives all of that words of this story as soon as the story comes
// to the place. What can be used of the answer is laid over the plan, piece by piece; the plan's own words stay for
// the rest, so a dungeon can be walked with no answer at all.

import { dressed, noWords, type DungeonWords } from "../../shared/dungeon-make.ts";
import { roomAt, type Dungeon } from "../../shared/dungeon.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { logAs } from "../promptlog.ts";
import { useOf } from "../used.ts";
import { callOf, keepWords, planOf } from "./places.ts";

const DRESS_MS = 90_000;
const NAME_MOST = 44;
const FOUND_MOST = 420;
const TELLS_MOST = 360;
const COMES_MOST = 320;

export const DRESS_RULES_LABEL = "The rules for making a dungeon fit the story";

export const DRESS_RULES = `The people of a story have come to a dungeon. The app has laid it out: the rooms, what stands in each, who waits there and what can be found. You make it a place of this story, by giving each part of it its name and its words. You are given the plan with plain words in it. Write better ones.

- Make it one place with one past. Who built it, who came after, and what happened there shows in the rooms, a little in each, and it comes together by the last one. It has to do with why the people of the story have come.
- Keep what the plan says is so. A room keeps what stands in it. A thing stays what it is: a crate stays a crate, a fire stays a fire, but whose it was and what is in it is yours. What is found in it is fixed, and your words must fit it. Who waits stays what it is.
- Add no door, no way out, no trap, no person who could be spoken to, and nothing else that could be taken or used.
- A room's name is two to five words that begin with "the", as somebody would say it: the salt store, the room of bells.
- found: what is seen and heard from the doorway, in one or two short sentences, at most 40 words. Never say that somebody waits there, or what is hidden.
- A thing's name is one to five words that begin with "the" or "a".
- tells: what is seen when that thing is looked at closely, in one to three short sentences, at most 45 words. It names what is found there, when something is. A thing that holds the key says that the key is there, by the name you gave it. Where nothing is found, it tells something worth knowing about the place.
- comes: how those who wait there come at the party, in one or two short sentences, at most 35 words. Nobody is hurt in it yet.
- key: what the key is called, two to four words that begin with "the". prize: the one thing in the last chest besides the coins, two to five words that begin with "a" or "the". When they came for a thing that can be carried, the prize is that thing. It is no weapon or armour and has no magic that helps in a fight.
- Nothing here says what the player's character thinks, feels or does. Write plainly, in the present tense.

Answer with JSON and nothing else:

{"key": "the ...", "prize": "a ...", "rooms": [{"id": "r1", "name": "the ...", "found": "..."}], "things": [{"id": "t1", "name": "the ...", "tells": "..."}], "foes": [{"room": "r2", "comes": "..."}]}

Every id in the plan has its line. A thing the plan gives no tells for gets a name and nothing else.`;

export interface DressAsk {
  d: Dungeon;
  style: string;
  lately: readonly string[];
}

const clip = (text: string, most: number): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > most ? `${t.slice(0, most - 1).trimEnd()}…` : t;
};

export function buildDressPrompt({ d, style, lately }: DressAsk): Prompt {
  const rooms = d.rooms.map((r) => {
    const foes = d.foes.find((f) => f.room === r.id);
    const ways = d.ways.filter((w) => w.joins.includes(r.id)).map((w) => `${w.joins.find((j) => j !== r.id)}${w.door ? ` through ${d.doors.find((x) => x.id === w.door)!.name}` : ""}`);
    return [
      `${r.id}: ${r.name}. ${r.found}`,
      `  leads to ${ways.join(", ")}`,
      ...d.things.filter((t) => t.id !== d.out && roomAt(d, t)?.id === r.id).map((t) => `  ${t.id}, ${t.look}: ${t.name}.${t.act ? ` tells: ${t.act.tells}${t.act.finds ? ` Found there: ${t.act.finds}.` : ""}${t.act.gives ? " It holds the key." : ""}` : " No tells."}`),
      ...(foes ? [`  who waits: ${[...new Set(foes.groups.flat().map((f) => f.look))].join(" or ")}. comes: ${foes.comes}`] : []),
    ].join("\n");
  });
  const key = d.doors.find((x) => x.needs);
  const text = [
    `# The place\n${d.name}. ${d.about}`,
    `It is ${d.stone === "cave" ? "a cave or something dug into the earth" : "built of stone"}. They come in at ${d.rooms[0]!.id}.${key ? ` ${key.name} is locked, and ${key.needs} opens it.` : ""}`,
    style.trim() ? `# How the story is written\n${clip(style, 1500)}` : "",
    lately.length > 0 ? `# The story just before, newest last\n${lately.map((l) => clip(l, 1500)).join("\n\n")}` : "",
    `# The plan\n${rooms.join("\n")}`,
    "Write it.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: DRESS_RULES_LABEL, text: edited("dungeonDress", DRESS_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The place", text }] }] };
}

/** What can be used of an answer. Whatever is missing, too long or for no part of the plan is left out. */
export function readDress(answer: string, d: Dungeon): DungeonWords {
  const out = noWords();
  const tidy = (v: unknown, most: number): string => {
    const t = typeof v === "string" ? v.replace(/[<>*[\]{}]/g, "").replace(/\s+/g, " ").trim() : "";
    return t.length <= most ? t : "";
  };
  /** A name as it stands inside a sentence: a small "the" or "a" in front, and no full stop. */
  const named = (v: unknown): string => tidy(v, NAME_MOST).replace(/\.$/, "").replace(/^(?:The|An?)\s/, (w) => w.toLowerCase());
  const carried = (v: unknown): string => {
    const n = named(v);
    // As it goes into Belongings, where a comma begins the next thing and a number is how many.
    return /^(?:the|an?) [^,;:()\d+]+$/.test(n) ? n : "";
  };
  const key = carried(/"key"\s*:\s*"([^"]*)"/.exec(answer)?.[1]);
  const prize = carried(/"prize"\s*:\s*"([^"]*)"/.exec(answer)?.[1]);
  if (key) out.key = key;
  if (prize) out.prize = prize;
  const names = new Set<string>();
  // Each piece by itself: an answer that was cut off still gives all it got to.
  for (const [raw] of answer.matchAll(/\{[^{}]*\}/g)) {
    let v: Record<string, unknown>;
    try {
      v = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      continue;
    }
    const comes = tidy(v.comes, COMES_MOST);
    if (comes && d.foes.some((f) => f.room === v.room)) out.foes[v.room as string] = { comes };
    const name = named(v.name);
    if (!name || typeof v.id !== "string" || v.id === d.out) continue;
    const found = tidy(v.found, FOUND_MOST);
    if (found && !names.has(name) && d.rooms.some((r) => r.id === v.id)) {
      names.add(name);
      out.rooms[v.id] = { name, found };
    }
    const thing = d.things.find((t) => t.id === v.id);
    let tells = tidy(v.tells, TELLS_MOST);
    // Whoever finds the key has to be told so.
    const opens = thing?.act?.gives && (out.key ?? thing.act.gives);
    if (tells && opens && !tells.toLowerCase().includes(opens.split(" ").at(-1)!.toLowerCase())) tells += ` Under it lies ${opens}.`;
    // Its words and its name go together: one without the other may not fit.
    if (thing && (tells || !thing.act)) out.things[v.id] = { name, tells: thing.act ? tells : "" };
  }
  return out;
}

const running = new Map<string, Promise<void>>();
const tried = new Map<string, number>();

/** Has the words of a made dungeon written, if they are not there yet. It is over when they are kept, or will not come, and it never fails. Null when there is nothing to wait for. */
export function dressPlace(app: AppDb, world: WorldDb, storyId: number, id: string): Promise<void> | null {
  const key = `${world.id}/${id}`;
  const on = running.get(key);
  if (on) return on;
  const kept = callOf(world, id);
  const times = tried.get(key) ?? 0;
  if (!kept || kept.words || times > 1) return null;
  tried.set(key, times + 1);
  const work = write(app, world, storyId, id)
    // The world may have been closed meanwhile. The plan's own words are the worst that comes of it.
    .catch(() => {})
    .finally(() => running.delete(key));
  running.set(key, work);
  return work;
}

/** Written by the narrator's own AI: it is the story that is told here. */
async function write(app: AppDb, world: WorldDb, storyId: number, id: string): Promise<void> {
  const d = planOf(world, id);
  const job = app.getNarrator();
  const row = job.connectionId === null ? undefined : app.getConnection(job.connectionId);
  if (!row || !d) return;
  const model = resolveModel(row, job.model);
  const used = useOf({ world, storyId, as: "dungeons" });
  const lately = world.listMessages(storyId).filter((m) => m.role !== "event" && m.text.trim()).slice(-6).map((m) => m.text);
  const result = await makeConnector(row)
    .stream({ prompt: buildDressPrompt({ d, style: world.getMeta("style"), lately }), model, effort: "low", maxTokens: 6000, signal: AbortSignal.timeout(DRESS_MS), options: aiOptions("narrator"), ...logAs(world, storyId, "dungeons") }, () => {})
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const cost = estimateCostUsd(result.model || model, result.usage);
  if (cost) app.addCost(cost);
  const words = result.problem === "refusal" ? noWords() : readDress(result.text, d);
  const good = Object.keys(words.rooms).length > 0;
  used(good, result.model || model, result.usage);
  if (good && dressed(d, words)) keepWords(world, id, words);
}
