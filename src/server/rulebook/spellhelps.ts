// The spells whose good is not in the dice they throw, as somebody whom the app plays weighs them (docs/rulebook.md
// R265): what keeps a friend standing, what takes a condition off one, what holds ground against enemies, and what goes
// with a blow that has just landed. think.ts weighs the ones that hurt, heal or bind by themselves.

import { attacksOf, averageOf, type DamagePart } from "../../shared/rulebook-attack.ts";
import { armorNamed } from "../../shared/rulebook-armor.ts";
import { bindWorth, dangerOf, dealt, fellChance, healWorth, harmWorth, lossOf, steadyWorth, type Weighed } from "../../shared/rulebook-choose.ts";
import type { Fighter } from "../../shared/rulebook-fight.ts";
import { onFire } from "../../shared/rulebook-fire.ts";
import { heartenedBy } from "../../shared/rulebook-held.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { hitFor, onHit, onHitDamage, wrongHit } from "../../shared/rulebook-on-hit.ts";
import { abilityModifier, chanceOf, planCheck } from "../../shared/rulebook-play.ts";
import { conditionWord, spellEnds } from "../../shared/rulebook-restore.ts";
import { isRevivify } from "../../shared/rulebook-revive.ts";
import { isSpare } from "../../shared/rulebook-spare.ts";
import { spellLeaves, type SpellLeaves } from "../../shared/rulebook-spell-leaves.ts";
import type { Ability } from "../../shared/rulebook.ts";
import type { CastRequest, CastingView, SpellView } from "../../shared/rulebook-spells.ts";
import { heldNow } from "./hold.ts";
import { mightOf, type Knows } from "./helps.ts";
import { rollLean } from "./lean.ts";
import { linesNow } from "./stance.ts";

/** One casting of it that could be worth something. */
export interface Casting {
  /** What it is, for the key: whom it is for. */
  key: string;
  targets: number[];
  worth: number;
  says: string;
  more?: Partial<CastRequest>;
  /** It is done before the action and costs the turn nothing else. */
  first?: true;
}

/** What they ask of the map and of the turn about a spell. */
export interface Aims {
  spot: (x: number) => boolean;
  /** Whom its area catches, aimed at somebody: null where it cannot be laid, and nothing where there is no map. */
  caught: (x: number) => number[] | null | undefined;
  /** Whoever of theirs stands by somebody, where there is no map to say what an area catches. */
  beside: (x: number) => number[];
  /** Whoever stands near enough to them for what is about them. */
  around: (feet: number) => number[];
  /** What everybody against them deals in a round. */
  foesDeal: number;
  sideDeals: number;
}

/** Temporary Hit Points last through this much of what comes, and no more than it: a share of what they come to. */
const TEMP_SHARE = 0.3;
/** What Armor Class one higher turns aside of what comes at them. */
const AC_SHARE = 0.08;
/** What a saving throw somebody makes again every round is likely to have ended by itself. */
const ENDS_SOON: ReadonlySet<string> = new Set(["turn", "start", "end", "their-start", "their-end"]);

/** How much less likely they go down with this many Hit Points more before the next blows, and what that is worth. */
export const spares = (w: Weighed, more: number): number => Math.max(0, dangerOf(w) - fellChance(w.hp + more, w.incoming)) * lossOf(w) + more * (w.hp * 2 <= w.max ? TEMP_SHARE : dealt(w.incoming) > 1 ? TEMP_SHARE / 2 : 0.05);

/** How much of what the enemies deal is of these kinds of damage. */
function shareOf(k: Knows, x: number, kinds: readonly string[]): number {
  let all = 0;
  let of = 0;
  for (const f of k.enemies) {
    for (const a of k.sheet(f.personId).attacks ?? []) {
      for (const d of a.damage) {
        const n = k.takenOf([d as DamagePart], x);
        all += n;
        if (kinds.includes(d.kind)) of += n;
      }
    }
  }
  return all > 0 ? of / all : 0;
}

/** What one of the spells that is for their own side is worth on somebody, by what it leaves there. */
export function keepsWorth(k: Knows, whats: readonly string[], x: number, leaves: SpellLeaves["leaves"], lasts: number, above: number): number {
  const w = k.weigh(x);
  const danger = dealt(w.incoming);
  const sheet = k.sheet(x);
  const amount = (what: string): number => ((l) => (typeof l?.amount === "number" ? l.amount + (l.amountMore ?? 0) * above : 0))(leaves.find((l) => l.what === what));
  // "Each target's Hit Point maximum and current Hit Points increase by 5": somebody who is down is up again with it.
  if (whats.includes("hp-max")) return w.hp <= 0 ? healWorth({ ...w, max: w.max + amount("hp-max") }, amount("hp-max")) : spares(w, amount("hp-max"));
  if (w.hp <= 0) return 0;
  const armor = (ac: number): number => (ac <= 0 ? 0 : AC_SHARE * ac * danger * lasts);
  if (whats.includes("ac-base")) return armorNamed(sheet.worn?.armor ?? "") ? 0 : armor(amount("ac-base") + abilityModifier(sheet.scores.dex) + (sheet.worn?.shield ? 2 : 0) - k.ac(x));
  if (whats.includes("ac-least")) return armor(amount("ac-least") - k.ac(x));
  // The action it gives is for one blow, or for running, hiding and the like: never for a spell.
  if (whats.includes("hasted")) return (Math.max(0, ...attacksOf(sheet).map((a) => a.damage.reduce((n, d) => n + averageOf(d), 0))) * 0.6 + AC_SHARE * amount("ac") * danger) * lasts;
  if (whats.includes("guarded") || whats.includes("shunned")) {
    const kinds = leaves.find((l) => l.what === "guarded" || l.what === "shunned")?.kinds ?? [];
    const of = k.enemies.filter((f) => kinds.includes(kindOf(k.sheet(f.personId)) ?? "")).length / Math.max(1, k.enemies.length);
    return 0.35 * danger * of * lasts;
  }
  if (whats.includes("deathward")) return 0.8 * dangerOf(w) * lossOf(w);
  if (whats.includes("blinks")) return 0.5 * danger * lasts;
  if (whats.includes("resists")) return 0.5 * danger * shareOf(k, x, leaves.find((l) => l.what === "resists")?.kinds ?? []) * lasts;
  // Whoever is warded is let be for as long as they do nothing to anybody: for one who is badly hurt, and not for themselves.
  if (whats.includes("warded")) return x === k.me.personId || w.hp * 2 > w.max ? 0 : 0.4 * (dangerOf(w) * lossOf(w) + danger);
  return 0;
}

/** Every casting of a spell that is worth weighing here. Nothing for a spell this file knows nothing of. */
export function castingsOf(k: Knows, s: SpellView, c: CastingView, level: number, a: Aims): Casting[] | undefined {
  const { me } = k;
  const id = me.personId;
  const lasts = Math.min(k.rounds, 3);
  const above = Math.max(0, level - s.level);
  const name = s.name;

  // "Choose a creature within range that has 0 Hit Points and isn't dead. The creature becomes Stable."
  if (isSpare(name)) {
    return k.friends.filter((f) => k.standing(f.personId).state === "dying" && !onFire(k.lasting, f.personId) && a.spot(f.personId)).map((f) => ({ key: String(f.personId), targets: [f.personId], worth: steadyWorth(k.weigh(f.personId)), says: `${me.name} reaches out to ${f.name}, who is dying.` }));
  }

  // Somebody who has just died is worth more than anybody who is only down. Whether it is soon enough, the app says.
  if (isRevivify(name)) {
    const dead = k.fighters.filter((f) => f.side === me.side && f.of === undefined && k.here.includes(f.personId) && k.standing(f.personId).state === "dead");
    return dead.filter((f) => a.spot(f.personId)).map((f) => ({ key: String(f.personId), targets: [f.personId], worth: 1.5 * lossOf({ output: mightOf(k, f.personId) }) + 6, says: `${me.name} will not let ${f.name} go.` }));
  }

  // What keeps a friend from fighting, and ends by itself only later.
  const ends = spellEnds(name);
  if (ends) {
    return k.friends.flatMap((f) => {
      if (k.standing(f.personId).hp <= 0 || !a.spot(f.personId)) return [];
      const has = k.conditions(f.personId).map((x) => x.trim().toLowerCase());
      const worst = ends.ends.filter((e) => has.includes(e)).map((e) => {
        const given = k.lasting.filter((g) => g.personId === f.personId && g.what === e);
        const soon = given.length > 0 && given.every((g) => ENDS_SOON.has(g.until));
        return { what: e as string, worth: bindWorth([e], { output: mightOf(k, f.personId) }, a.foesDeal) * (lasts / 2) * (soon ? 0.25 : given.some((g) => g.save !== undefined) ? 0.7 : 1) };
      }).sort((x, y) => y.worth - x.worth)[0];
      if (!worst || worst.worth <= 0) return [];
      return [{ key: String(f.personId), targets: [f.personId], worth: worst.worth, says: f.personId === id ? `${me.name} shakes it off: ${conditionWord(worst.what)} is no way to fight.` : `${me.name} frees ${f.name} of what ails them.`, ...(ends.ends.length > 1 ? { more: { choice: conditionWord(worst.what) } } : {}) }];
    });
  }

  // "You gain 2d4 + 4 Temporary Hit Points", and 5 more with each level above.
  if (name === "False Life") {
    const more = 9 + 5 * above - k.standing(id).temp;
    return more > 3 ? [{ key: "self", targets: [], worth: spares(k.weigh(id), more), says: `${me.name} makes ready with ${name}.` }] : [];
  }

  // Temporary Hit Points as each of their turns begins: for whoever is struck at most, who has it not.
  if (name === "Heroism") {
    const has = heldNow(k.world, k.storyId);
    const list = k.friends.filter((f) => k.standing(f.personId).hp > 0 && heartenedBy(has, f.personId).length === 0 && a.spot(f.personId));
    return list.map((f) => {
      const w = k.weigh(f.personId);
      const gains = Math.min(c.modifier, dealt(w.incoming));
      return { key: String(f.personId), targets: [f.personId], first: true as const, worth: gains * lasts * 0.7 + spares(w, c.modifier) * 0.5, says: `${me.name} puts heart into ${f.personId === id ? "themselves" : f.name}.` };
    }).sort((x, y) => y.worth - x.worth).slice(0, 1);
  }

  const leaves = spellLeaves(name);
  const ground = leaves?.area && leaves.leaves.find((l) => l.what === "within" && l.enters)?.enters;
  if (!leaves || !ground) return undefined;

  // ---- ground that is held against them (Web, Stinking Cloud, Spirit Guardians)

  const fails = (x: number): number => {
    const ability = ground.ability as Ability;
    const plan = planCheck(k.sheet(x), k.conditions(x), {
      kind: "save", ability, skill: "", tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, againstSpell: true,
      lean: rollLean(k.world, k.storyId, x, { kind: "save", ability, skill: "", by: id, spell: true }),
    });
    return 1 - chanceOf(plan, s.own?.dc ?? c.dc);
  };
  const whats = ground.leaves.map((l) => l.what as string);
  /** What a round in it is worth, for one of them. */
  const round = (x: number): number => {
    const chance = fails(x);
    const h = ground.hurts;
    const deals = h ? k.takenOf([{ count: h.count + (h.more ?? 0) * above, sides: h.sides, plus: h.plus ?? 0, kind: h.kind as DamagePart["kind"] }], x) * (h.half ? (1 + chance) / 2 : chance) : 0;
    const fresh = whats.filter((w) => !k.lasting.some((g) => g.personId === x && g.what === w));
    return harmWorth(k.weigh(x), deals > 0 ? [{ chance: 1, deals }] : []) + chance * bindWorth(fresh, k.weigh(x), a.sideDeals);
  };
  const foe = (x: number): boolean => k.enemies.some((f) => f.personId === x);
  // Around themselves it goes where they go, and is for whoever is against them.
  if (leaves.leaves.some((l) => l.what === "within" && l.around)) {
    const near = a.around(leaves.leaves.find((l) => l.around)?.out ?? 0).filter(foe);
    return near.length === 0 ? [] : [{ key: "self", targets: [], worth: near.reduce((n, x) => n + round(x), 0) * lasts * 0.7, says: `${me.name} calls up ${name}.` }];
  }
  return k.enemies.flatMap((f) => {
    if (!a.spot(f.personId)) return [];
    const caught = a.caught(f.personId);
    const mine = caught ? caught.filter((x) => !foe(x)) : a.beside(f.personId);
    if (caught === null || mine.length > 0) return [];
    const list = caught ? caught.filter(foe) : [f.personId];
    return [{ key: String(f.personId), targets: caught ? [f.personId] : list, worth: list.reduce((n, x) => n + round(x), 0) * (0.5 + lasts / 4), says: `${me.name} means to keep ${list.length > 1 ? "them" : f.name} from doing worse, with ${name}.` }];
  });
}

/** What goes with the blow of theirs that has just landed (a Paladin's Divine Smite): at whom, and what it adds. */
export function smiteAt(k: Knows, s: SpellView, level: number): { at: Fighter; worth: number } | undefined {
  const rule = onHit(s.name);
  if (!rule) return undefined;
  const found = hitFor(linesNow(k.world, k.storyId), k.me.personId);
  if (!("hit" in found) || wrongHit(s.name, rule, k.me.name, found.hit)) return undefined;
  const at = k.enemies.find((f) => f.personId === found.hit.targetId);
  if (!at) return undefined;
  const { parts } = onHitDamage(s.name, rule, { level: s.level, slot: level, target: at.name, kind: kindOf(k.sheet(at.personId)) });
  const twice = parts.map((p) => (found.hit.crit ? { ...p, count: p.count * 2 } : p));
  return { at, worth: harmWorth(k.weigh(at.personId), [{ chance: 1, deals: k.takenOf(twice, at.personId) }]) };
}

