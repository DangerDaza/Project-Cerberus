// What keeps a condition off someone in a story (docs/rulebook.md R94). src/shared/rulebook-proof.ts says which
// feature keeps what off whom; this reads who is raging, who is down and which spell is held on whom, and answers
// the three places that ask: the conditions that count for a roll (countedConditions in light.ts), the cards the
// narrator is told, and a card that is about to be given.

import { classStateOf, levelIn } from "../../shared/rulebook-classes.ts";
import { heldProof } from "../../shared/rulebook-held.ts";
import { bookCondition, incapacitated } from "../../shared/rulebook-play.ts";
import type { Leaves } from "../../shared/rulebook-leaves.ts";
import { cardName, classProof, ragesMindless, refusal, sheetProof, type Proof } from "../../shared/rulebook-proof.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { standingIn } from "./full.ts";
import { heldNow } from "./hold.ts";
import { selfIn } from "./curses.ts";
import { allConditions, getSetting, sheetOf } from "./light.ts";
import { usesNow } from "./used.ts";
import { auraProof } from "../../shared/rulebook-aura.ts";
import { aurasNow } from "./aura.ts";
import { sheetIn } from "./shape.ts";
import { aKind, kindOf } from "../../shared/rulebook-kind.ts";
import { GUARDED_OFF, GUARD_OFF, lastingGuard } from "../../shared/rulebook-lasting.ts";
import { unboundOf } from "../../shared/rulebook-wards.ts";
import { lastingNow } from "./stance.ts";

/**
 * Everything someone is proof against in a story now. `raw` is every condition on them, by its card's name, before
 * any is left out: a Paladin who has the Incapacitated condition has no aura up.
 */
export function proofNow(world: WorldDb, storyId: number, personId: number, raw: readonly string[]): Proof[] {
  if (getSetting(world).mode !== "full") return [];
  // Heroism: "immune to the Frightened condition" for as long as it is held on them. The card waits it out.
  const out: Proof[] = heldProof(heldNow(world, storyId), personId).map((key) => ({ key, by: "Heroism", when: "while the spell is held on them", own: false }));
  // Calm Emotions: "The creature has Immunity to the Charmed and Frightened conditions until the spell ends. If the
  // creature was already Charmed or Frightened, those conditions are suppressed for the duration."
  const calm = lastingNow(world, storyId).find((g) => g.what === "calmed" && g.personId === personId);
  if (calm) out.push(...GUARD_OFF.map((key) => ({ key, by: calm.source, when: "until the spell ends", own: false })));
  // spells/spell-descriptions/freedom-of-movement: "spells and other magical effects can neither reduce the target's Speed
  // nor cause the target to have the Paralyzed or Restrained conditions."
  const free = unboundOf(lastingNow(world, storyId), personId);
  if (free) out.push(...["paralyzed", "restrained"].map((key) => ({ key, by: free.source, when: "until the spell ends", own: false })));
  // Aura of Courage, Aura of Devotion: "You and your allies have Immunity ... while in your Aura of Protection." The
  // Paladin's own is their class's, below; this is for whoever stands in it. Theirs waits too: "If a
  // Frightened ally enters the aura, that condition has no effect on that ally while there."
  out.push(...auraProof(aurasNow(world, storyId), personId));
  // A stat block's own: "Immunities Poison; Exhaustion, Poisoned". In a Beast's form, the Beast's.
  out.push(...sheetProof(sheetIn(world, storyId, personId).vitals?.proof));
  const cls = classStateOf(selfIn(world, storyId, personId));
  if (!cls) return out;
  // Asked only of those it can matter to: each reads the story's lines.
  const on = ragesMindless(cls) ? (usesNow(world, storyId, personId)?.state.on ?? []) : [];
  const helpless = levelIn(cls, "paladin") > 0 && (incapacitated(raw) || standingIn(world, storyId, personId).standing.state !== "up");
  return [...out, ...classProof(cls, on, helpless)];
}

/** The same, read from the story. */
export const proofOf = (world: WorldDb, storyId: number, personId: number): Proof[] =>
  proofNow(
    world,
    storyId,
    personId,
    allConditions(world, storyId, personId).map((c) => c.name),
  );

/**
 * What keeps somebody from gaining a condition from one creature, whatever else they are proof against: Protection
 * from Evil and Good, "The target also can't be possessed by or gain the Charmed or Frightened conditions from them."
 * It is asked of whoever would leave it, by their kind; one already on them stays as it is.
 */
export function guardProof(world: WorldDb, storyId: number, personId: number, by: number | undefined): Proof[] {
  if (by === undefined || by === personId || getSetting(world).mode !== "full") return [];
  const lasting = lastingNow(world, storyId);
  if (!lasting.some((g) => g.what === "guarded" && g.personId === personId)) return [];
  const kind = kindOf(sheetIn(world, storyId, by));
  const guard = lastingGuard(lasting, personId, kind);
  return guard && kind ? GUARDED_OFF.map((key) => ({ key, by: guard.source, when: `by ${aKind(kind)}`, own: false })) : [];
}

/**
 * What keeps one condition off someone now, or nothing: asked before a blow, a grip or a shove would leave it on them.
 * `by`: who would leave it, where that is known.
 */
export const keptOff = (world: WorldDb, storyId: number, personId: number, key: string, by?: number): Proof | undefined =>
  [...proofOf(world, storyId, personId), ...guardProof(world, storyId, personId, by)].find((p) => p.key === key);

/** The sentence for it: "Walter Brask cannot be Grappled: Immunity." */
export const keptOffWhy = (who: string, key: string, p: Proof): string => refusal(who, cardName(key), p);

/**
 * Whether a card takes hold of whoever it is on, for what the narrator is told: a raging Berserker is not played as
 * frightened. Asked once for a request; each person is read once.
 */
export function takesHold(world: WorldDb, storyId: number): (c: { personId: number; name: string }) => boolean {
  if (getSetting(world).mode !== "full") return () => true;
  const known = new Map<number, string[]>();
  return (c) => {
    const key = bookCondition(c.name)?.key;
    if (!key) return true;
    if (!known.has(c.personId)) known.set(c.personId, proofOf(world, storyId, c.personId).map((p) => p.key));
    return !known.get(c.personId)!.includes(key);
  };
}

/**
 * What a line of a fight would leave on someone, without what they are proof against as the line is written: that
 * does not take hold of them, now or once the proof is over, and neither does what rides on it. `said` is why, a
 * sentence for each condition kept off.
 */
export function heldOff(world: WorldDb, storyId: number, person: { id: number; name: string }, leaves: readonly Leaves[], by?: number): { leaves: readonly Leaves[]; said: string[] } {
  if (leaves.length === 0 || getSetting(world).mode !== "full") return { leaves, said: [] };
  const proof = [...proofOf(world, storyId, person.id), ...guardProof(world, storyId, person.id, by)];
  const off = (key: string | undefined): Proof | undefined => (key === undefined ? undefined : proof.find((p) => p.key === key));
  const kept = leaves.filter((l) => !off(l.what) && !off(l.with));
  if (kept.length === leaves.length) return { leaves, said: [] };
  return { leaves: kept, said: leaves.flatMap((l) => (off(l.what) ? [refusal(person.name, cardName(l.what), off(l.what)!)] : [])) };
}

/**
 * Why a card is not given someone, or nothing. Only the book's "Immunity" of their own refuses a card: under a spell
 * held on them it is given and waits. With no story, nobody is raging and nobody is down.
 */
export function cardRefused(world: WorldDb, storyId: number | null, personId: number, name: string): string {
  if (getSetting(world).mode !== "full") return "";
  const key = bookCondition(name)?.key;
  const person = world.getPerson(personId);
  if (!key || !person) return "";
  const proof = storyId === null ? [...sheetProof(sheetOf(world, personId).vitals?.proof), ...classProof(classStateOf(sheetOf(world, personId)), [], false)] : proofOf(world, storyId, personId);
  const found = proof.find((p) => p.own && p.key === key);
  return found ? refusal(person.name, cardName(key), found) : "";
}
