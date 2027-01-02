// What somebody whom the app plays does against what goes on by itself (docs/rulebook.md R264): a fire on them or on a
// friend, a wound that bleeds on, a sleep that shaking ends, an enemy whose wounds close while it lies there, and a
// place where it hurts to be.
//
// think.ts weighs all a turn could hold. These are a part of it, and go through what their buttons use.

import { attacksOf, averageOf, type Attack, type DamagePart } from "../../shared/rulebook-attack.ts";
import { bindWorth, dangerOf, dealt, freeWorth, lossOf, ROUNDS_AHEAD, stopWorth, type Blow, type Choice, type Weighed } from "../../shared/rulebook-choose.ts";
import { areaOf } from "../../shared/rulebook-area.ts";
import type { Fighter } from "../../shared/rulebook-fight.ts";
import { onFire } from "../../shared/rulebook-fire.ts";
import type { Standing } from "../../shared/rulebook-full.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { Stand } from "../../shared/rulebook-map.ts";
import { sleepOf } from "../../shared/rulebook-mind.ts";
import { bestOf, readMultiattack } from "../../shared/rulebook-multiattack.ts";
import { chanceOf, planCheck, type Sheet } from "../../shared/rulebook-play.ts";
import { concentrationDc } from "../../shared/rulebook-spells.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { attacksWith, type Cost } from "../../shared/rulebook-turn.ts";
import { woundOn } from "../../shared/rulebook-wound.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { bestWay, grab } from "./grapple.ts";
import { castingNow } from "./hold.ts";
import { rollLean } from "./lean.ts";
import { linesNow } from "./stance.ts";
import { burntNow } from "./traits.ts";
import type { Soak } from "./unsafe.ts";

/** What the turn knows already, and how it weighs (think.ts). */
export interface Knows {
  world: WorldDb;
  storyId: number;
  me: Fighter;
  fighters: readonly Fighter[];
  /** Everybody of their side who is here and not dead, themselves among them, and everybody against them who stands. */
  friends: readonly Fighter[];
  enemies: readonly Fighter[];
  here: readonly number[];
  lasting: readonly Given[];
  standing: (x: number) => Standing;
  sheet: (x: number) => Sheet;
  max: (x: number) => number;
  ac: (x: number) => number;
  conditions: (x: number) => string[];
  weigh: (x: number) => Weighed;
  acts: (x: number) => boolean;
  /** What damage comes to on somebody, behind what their sheet halves, doubles or keeps off. */
  takenOf: (parts: readonly DamagePart[], at: number) => number;
  /** The rounds the fight is likely to go on. */
  rounds: number;
  free: (costs: readonly Cost[]) => boolean;
  /** Whether they get to somebody with their hands at all, and going there. */
  handy: (x: number) => boolean;
  goTo: (x: number) => void;
  /** An animal, or a thing with no mind: it sees to itself, if to anybody. */
  dull: boolean;
  add: (d: Choice & { run: () => string | void }) => void;
}

/** What somebody would deal in a turn if nothing kept them from it, whoever it is at: for one who lies there, or sleeps. */
export function mightOf(k: Knows, x: number): number {
  const sheet = k.sheet(x);
  const all = attacksOf(sheet);
  const worth = (a: Attack): number => a.damage.reduce((n, d) => n + averageOf(d), 0) * 0.6;
  const ways = bestOf(readMultiattack(sheet.multiattack, sheet.attacks ?? []), (name) => ((a) => (a ? worth(a) : 0))(all.find((a) => a.name === name)));
  const multi = ways.reduce((n, name) => n + worth(all.find((a) => a.name === name) ?? all[0]!), 0);
  return Math.max(multi, ...all.map((a) => worth(a) * attacksWith(sheet, a)), sheet.casting ? 3 + sheet.casting.level * 0.8 : 0);
}

/** Whoever fights by them does not wait for them: an action of theirs is a turn of theirs. */
const FOR_A_FRIEND = 0.8;

/** Everything of the kind that an action does now. */
export function helps(k: Knows): void {
  const { world, storyId, me, lasting } = k;
  const id = me.personId;
  const who = { id, name: me.name };
  if (!k.free(["action"])) return;
  for (const f of k.friends) {
    const own = f.personId === id;
    if ((k.dull && !own) || !k.handy(f.personId)) continue;
    const w = k.weigh(f.personId);
    // Whoever can see to it themselves is helped only where the one who helps has nothing better to do.
    const share = own ? 1 : k.acts(f.personId) ? FOR_A_FRIEND : 1;
    if (onFire(lasting, f.personId)) {
      const fire = lasting.filter((g) => g.what === "burning" && g.personId === f.personId);
      const deals = fire.reduce((n, g) => n + (g.starts ? k.takenOf([{ ...g.starts, plus: g.starts.plus ?? 0, kind: g.starts.kind as DamagePart["kind"] }], f.personId) : 0), 0);
      // Rolling on the ground leaves them Prone, for whoever comes at them before their next turn.
      const prone = own && !k.conditions(id).some((c) => c.trim().toLowerCase() === "prone") ? 0.25 * dealt(w.incoming) : 0;
      k.add({ key: `douse/${f.personId}`, worth: stopWorth(w, deals, k.rounds) * share - prone, takes: "action", says: own ? `${me.name} has to get the fire out.` : `${me.name} goes to put out the fire on ${f.name}.`, run: () => {
        k.goTo(f.personId);
        grab(world, storyId, { personId: id, targetId: f.personId, does: "douse" }, { writing: false });
      } });
    }
    const wound = woundOn(lasting, f.personId);
    if (wound?.starts && w.hp > 0 && !(k.dull && own)) {
      const deals = k.takenOf([{ ...wound.starts, plus: wound.starts.plus ?? 0, kind: "" }], f.personId);
      const chance = bestWay(world, storyId, who, "check", wound.stanch ?? 0, "", wound.by, [{ ability: "wis", skill: "medicine" }]).chance;
      k.add({ key: `stanch/${f.personId}`, worth: chance * stopWorth(w, deals, k.rounds) * share, takes: "action", says: own ? `${me.name} presses a hand on the wound: it will not stop bleeding by itself.` : `${me.name} goes to close the wound ${f.name} is bleeding from.`, run: () => {
        k.goTo(f.personId);
        grab(world, storyId, { personId: id, targetId: f.personId, does: "stanch" }, { writing: false });
      } });
    }
    if (!own && w.hp > 0 && sleepOf(lasting, f.personId)) {
      const worth = freeWorth({ restrained: false, grip: 0.5 * dealt(w.incoming), danger: 0.6 * dangerOf(w), loss: lossOf({ output: mightOf(k, f.personId) }), better: 0.5 * mightOf(k, f.personId) });
      k.add({ key: `wake/${f.personId}`, worth, takes: "action", says: `${me.name} goes to shake ${f.name} awake.`, run: () => {
        k.goTo(f.personId);
        grab(world, storyId, { personId: id, targetId: f.personId, does: "wake" }, { writing: false });
      } });
    }
  }
}

// ---- an enemy that gets up again

/** An enemy that lies at 0 Hit Points and gets up again, unless the right thing gets to it first. */
export interface Lies {
  at: Fighter;
  /** What keeps it down. */
  stops: readonly string[];
  /** What keeping it down is worth. */
  worth: number;
}

/**
 * Whoever lies there with wounds that close (a Troll). Somebody knows it once they have seen it: its wounds closed by
 * themselves before in this fight. What has been done to it already since its last turn is not done again.
 */
export function liesThere(k: Knows): Lies[] {
  if (k.dull) return [];
  const lines = linesNow(k.world, k.storyId);
  const fight = lines.slice(lines.findLastIndex((l) => l.fight?.type === "start") + 1);
  return k.fighters.flatMap((f): Lies[] => {
    const regains = f.side !== k.me.side && k.here.includes(f.personId) ? traitOf(k.sheet(f.personId), "regains") : undefined;
    const s = regains?.does.lasts ? k.standing(f.personId) : undefined;
    if (!regains || !s || s.hp > 0 || s.state === "dead" || burntNow(k.world, k.storyId, f.personId)) return [];
    if (!fight.some((l) => l.began && l.book?.type === "heal" && l.book.personId === f.personId)) return [];
    return [{ at: f, stops: regains.does.stops, worth: regains.does.amount * 0.6 + mightOf(k, f.personId) * ROUNDS_AHEAD * 0.75 }];
  });
}

/** Whether damage is of a kind that keeps it down. */
export const keepsDown = (damage: readonly DamagePart[], lies: Lies): boolean => damage.some((d) => lies.stops.includes(d.kind));

// ---- an enemy that holds a spell on them

/** What breaking an enemy's Concentration is worth to them, by what it holds on them, and whom it holds. */
export interface Holds {
  worth: number;
  on: Fighter[];
}

/** What a spell of an enemy's that is held does to this side: somebody Paralyzed, lured by a song, caught in the webs. */
export function holdsOn(k: Knows, at: number, deals: number): Holds | undefined {
  if (k.dull) return undefined;
  const spell = castingNow(k.world, k.storyId, at).holding;
  if (!spell) return undefined;
  const on = k.friends.filter((f) => k.lasting.some((g) => g.personId === f.personId && g.by === at && g.source === spell));
  const worth = on.reduce((n, f) => {
    const whats = k.lasting.filter((g) => g.personId === f.personId && g.by === at && g.source === spell).map((g) => g.what as string);
    return n + bindWorth(whats, { output: mightOf(k, f.personId) }, deals);
  }, 0);
  return worth > 0 ? { worth, on } : undefined;
}

/** How likely these blows end what somebody holds: each that lands asks a Constitution saving throw of them. */
export function breaksIt(k: Knows, at: number, blows: readonly Blow[]): number {
  const sheet = k.sheet(at);
  const plan = planCheck(sheet, k.conditions(at), {
    kind: "save", ability: "con", skill: "", tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false,
    lean: rollLean(k.world, k.storyId, at, { kind: "save", ability: "con", holds: true }),
  });
  return 1 - blows.reduce((kept, b) => kept * (1 - b.chance * (1 - chanceOf(plan, concentrationDc(Math.round(b.deals))))), 1);
}

// ---- a place that hurts

/** What being there costs them until their next turn, by all that comes to them there. */
export function soakWorth(k: Knows, soaks: readonly Soak[], deals: number, there?: Stand): number {
  const id = k.me.personId;
  return soaks.reduce((sum, s) => {
    if (!s.at(there)) return sum;
    const all = k.takenOf(s.damage, id);
    const hurt = s.half ? all * (s.chance + (1 - s.chance) / 2) : all * s.chance;
    const fresh = s.leaves.filter((l) => !k.lasting.some((g) => g.personId === id && g.what === l) && !k.conditions(id).some((c) => c.trim().toLowerCase() === l));
    return sum + hurt + s.chance * bindWorth(fresh, { output: mightOf(k, id) }, deals);
  }, 0);
}

/** Why they go: what of it is there now. */
export function soaksSay(k: Knows, soaks: readonly Soak[], there?: Stand): string {
  const s = soaks.find((x) => x.at(there));
  const near = s?.of === undefined ? undefined : k.fighters.find((f) => f.personId === s.of);
  return near ? `${k.me.name} steps away from ${near.name}: it does harm only to be near.` : `${k.me.name} gets out of ${areaOf(s?.source ?? "")}.`;
}
