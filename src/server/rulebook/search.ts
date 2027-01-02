// The Search action against somebody hidden, in a fight of a world played the Full way (src/shared/rulebook-search.ts,
// docs/rulebook.md R202).
//
// It is one dice line, made of the same parts as the Hide action's (hide.ts): whose check it was, the action it cost,
// and whom it found. It is asked for as one more thing done with the hands, so the line is made again, mended and taken
// back as those are.

import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { saveTotal, useSaveLine, type UseRoll } from "../../shared/rulebook-classes.ts";
import { dimWhy } from "../../shared/rulebook-lit.ts";
import { ABILITY_NAME, bookCondition } from "../../shared/rulebook-play.ts";
import { SEARCH, SEARCH_ID, searchCame, searchNobody, searchTries, type Hider, type SearchView } from "../../shared/rulebook-search.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, requireFull, sceneIds, standingNow } from "./full.ts";
import { bestWay, roll, type RollWay } from "./grapple.ts";
import { countedConditions } from "./light.ts";
import { lightSeen } from "./lit.ts";
import { pay, stanceNow, turnLeftNow } from "./stance.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** "a Wisdom (Perception) check". It is made with the ears as well as the eyes, so it does not fail for want of sight. */
const WAY: readonly RollWay[] = [{ ability: "wis", skill: "perception" }];

/** The enemies hidden from somebody in the fight now, the easiest to find first. Empty when there is none, or no fight they are in. */
export function hiddenFrom(world: WorldDb, storyId: number, personId: number): Hider[] {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  const hidden = stanceNow(world, storyId).hidden;
  if (side === undefined || hidden.size === 0) return [];
  const events = bookEvents(world, storyId);
  return fighters
    .flatMap((f) => {
      const dc = hidden.get(f.personId);
      return dc === undefined || f.side === side || standingNow(world, storyId, f.personId, events).state === "dead" ? [] : [{ personId: f.personId, name: f.name, dc }];
    })
    .sort((a, b) => a.dc - b.dc);
}

/**
 * What the light makes of a search (docs/rulebook.md R244): "You have Disadvantage on Wisdom (Perception) checks to see
 * something in a Lightly Obscured space" (rules-glossary/rules-definitions/lightly-obscured). In the dark it is no
 * easier. One check is held against everybody hidden, so it is made so where the light hides every one of them.
 */
function dimly(world: WorldDb, storyId: number, personId: number, hiders: readonly Hider[]): string[] {
  const lost = hiders.filter((h) => ["dim", "dark"].includes(lightSeen(world, storyId, personId, h.personId) ?? ""));
  return hiders.length > 0 && lost.length === hiders.length ? [dimWhy(lost.map((h) => h.name))] : [];
}

/** Why somebody cannot take the Search action, apart from what their turn holds. Empty when they can. */
export function cannotSearch(world: WorldDb, storyId: number, person: { id: number; name: string }): string {
  const state = standingNow(world, storyId, person.id).state;
  if (state !== "up") return `${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`;
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) return `${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`;
  // A companion does only what it is told in its holder's turn, and what it can be told is under "Features".
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  if (holder) return `${person.name} does only what ${holder.name} can tell it to, and this is none of it.`;
  return hiddenFrom(world, storyId, person.id).length === 0 ? searchNobody(person.name) : "";
}

/**
 * Whom somebody could find by searching now, each with how likely it is. Undefined when they could find nobody. Whether
 * their turn still holds an action is not asked here. For the fight's screen, and for whoever picks a turn for them.
 */
export function searchView(world: WorldDb, storyId: number, personId: number): SearchView | undefined {
  const person = world.getPerson(personId);
  if (!person || cannotSearch(world, storyId, person) !== "") return undefined;
  const hiders = hiddenFrom(world, storyId, personId);
  const worse = dimly(world, storyId, personId, hiders);
  return { personId, whom: hiders.map((h) => ({ ...h, chance: bestWay(world, storyId, person, "check", h.dc, "", personId, WAY, worse).chance })) };
}

/**
 * Somebody takes the Search action, for whoever is hidden from them: one Wisdom (Perception) check, held against the
 * total each of them hid with. `{ personId, does: "search" }`: who searches.
 */
export function searchOut(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  if (!scene || !person) throw new UserError("Say who searches.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  // Without turns nobody is hidden by the app's count: outside a fight a check is rolled as any other.
  if (!(fightNow(world, storyId)?.fighters ?? []).some((f) => f.personId === person.id)) throw new UserError(`${person.name} is not in a fight. Outside one, tell it in the story, and a check settles it.`, 409);
  const why = cannotSearch(world, storyId, person);
  if (why) throw new UserError(why, 409);

  beginRoll("grab", raw);
  const hiders = hiddenFrom(world, storyId, person.id);
  // The action Haste gives is not for this: it is for "the Attack (one attack only), Dash, Disengage, Hide, or Utilize".
  const paid = pay(world, storyId, person, "action");
  const check = roll(world, storyId, person, "check", hiders[0]!.dc, "", person.id, WAY, dimly(world, storyId, person.id, hiders));
  // A check that fails without a roll finds nobody, whatever it is held against.
  const total = check.dice.length === 0 ? Number.NEGATIVE_INFINITY : saveTotal(check);
  const found = hiders.filter((h) => total >= h.dc);
  const missed = hiders.filter((h) => total < h.dc);
  const use: UseRoll = { personId: person.id, who: person.name, action: SEARCH_ID, name: SEARCH, what: SEARCH, spent: [], notes: [], saves: [check], ...(found.length > 0 ? { found: found.map((h) => ({ personId: h.personId, who: h.name })) } : {}) };
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid };
  const text = `${searchTries(person.name)} ${useSaveLine(check, ABILITY_NAME[check.ability])} ${searchCame(person.name, found.map((h) => h.name), missed.map((h) => h.name))}`;
  writeRoll(world, { storyId, sceneId: scene.id, text, data });
  return data;
}
