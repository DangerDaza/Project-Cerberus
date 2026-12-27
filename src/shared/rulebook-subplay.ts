// What a subclass a world made for itself does in play. The subclass is data (rulebook-subclass.ts); this file is all
// there is that reads it: what it counts, what of it can be used now, and what goes with an attack or a check.
//
// Everything of it that is named beside the book's own things begins with "own-", so that nothing of a file can stand
// in for something the book has: a count called "rage" in a file is "own-rage" here.

import { AFTER_REROLL, rerollAsks, rerollOf, type ActionDef, type Ask, type ClassState, type Resource, type SaveAsk, type UseEffect, type UseInput, type UseNow, type UsePerson, type UsesView } from "./rulebook-classes.ts";
import { BEGUN, DID, SPARED, TURNED } from "./rulebook-hits.ts";
import type { Ability } from "./rulebook.ts";
import { abilityModifier, SKILLS, type RollLean, type SkillId } from "./rulebook-play.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import type { DamageType } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { Apart } from "./rulebook-tell.ts";
import { numOf, type Away, type Beside, type Dice, type NumState, type OwnSubclass, type Price, type SubCheck, type SubFeature, type SubGives, type SubHit, type SubSave, type SubStrike, type SubState, type SubUse, type Takes } from "./rulebook-subclass.ts";

export const OWN = "own-";
/** Whether the free die is taken first and not only when none is left. */
export const SPARE = "own-spare";
/** Before the id of something that is to be added to the next Initiative: a fight can begin at the narrator's word, with no moment to ask. */
export const READY = "own-ready-";

type Of = Pick<ClassState, "cls" | "level" | "own" | "scores" | "proficiency" | "picks">;

const levelOf = (s: Pick<ClassState, "level">): number => Math.min(20, Math.max(1, Math.trunc(s.level)));

/** The subclass of the world's own someone has, once they are of the level that brings one. */
export function ownOf(s: Of | null | undefined): OwnSubclass | null {
  if (!s?.own || levelOf(s) < 3 || s.cls.trim().toLowerCase().replace(/^class:/, "") !== s.own.cls) return null;
  return s.own;
}
export const numbersOf = (s: Of): NumState => ({ level: levelOf(s), proficiency: s.proficiency, scores: s.scores });

/** The features their level has brought. */
export const ownFeatures = (s: Of): SubFeature[] => (ownOf(s)?.features ?? []).filter((f) => f.level <= levelOf(s));

const gather = <T>(s: Of, get: (f: SubFeature) => T[] | undefined): { x: T; feature: string }[] => ownFeatures(s).flatMap((f) => (get(f) ?? []).map((x) => ({ x, feature: f.name })));

/** The id something counted has beside the book's own: "own-focus" for one of the subclass's, and as it is for one of the class's. */
const countId = (own: OwnSubclass, id: string): string => (own.features.some((f) => f.counts?.some((c) => c.id === id)) ? `${OWN}${id}` : id);
const stateId = (own: OwnSubclass, id: string): string => (own.features.some((f) => f.states?.some((c) => c.id === id)) ? `${OWN}${id}` : id);

/** What the subclass counts, with how many they have at their level. */
export function ownResources(s: Of): Resource[] {
  const n = numbersOf(s);
  return gather(s, (f) => f.counts)
    .map(({ x, feature }): Resource => ({ id: `${OWN}${x.id}`, name: x.name, feature, max: numOf(x.max, n), unit: x.unit, back: x.short !== undefined && n.level >= x.short ? ("short" as const) : x.back, ...(x.with ? { with: stateId(ownOf(s)!, x.with) } : {}) }))
    .filter((r) => r.max > 0);
}

/** What of the subclass lasts for a while, by the id it is switched on with. */
export function ownStates(s: Of | null | undefined): Record<string, { name: string; ends: SubState["ends"]; with?: string; out?: true; group?: string }> {
  const own = ownOf(s);
  if (!s || !own) return {};
  const out: ReturnType<typeof ownStates> = Object.fromEntries(gather(s, (f) => f.states).map(({ x }) => [`${OWN}${x.id}`, { name: x.name, ends: x.ends, ...(x.with ? { with: stateId(own, x.with) } : {}), ...(x.bound ? { out: true as const } : {}), ...(x.group ? { group: x.group } : {}) }]));
  for (const { x } of gather(s, (f) => f.checks)) if (x.initiative) out[`${READY}${x.id}`] = { name: `${x.name}, ready for the next fight`, ends: [] };
  if (spareOf(s)) out[SPARE] = { name: `${own.spare!.name} first`, ends: [] };
  return out;
}

/** What is switched on now and gives something: Resistance, Speed, Armor Class. */
export function ownGiven(s: Of | null | undefined, on: readonly string[]): { resist: DamageType[]; speed: number; ac: number; acLeast: number } {
  const out = { resist: [] as DamageType[], speed: 0, ac: 0, acLeast: 0 };
  if (!s || !ownOf(s)) return out;
  const n = numbersOf(s);
  for (const { x } of gather(s, (f) => f.states)) {
    if (!on.includes(`${OWN}${x.id}`)) continue;
    out.resist.push(...(x.resist ?? []));
    out.speed += numOf(x.speed, n);
    out.ac += numOf(x.ac, n);
  }
  for (const { x } of gather(s, (f) => f.whiles)) {
    if (!there(s, on, x)) continue;
    out.acLeast = Math.max(out.acLeast, numOf(x.acLeast, n));
    out.resist.push(...(x.resist ?? []));
    out.speed += numOf(x.speed, n);
    out.ac += numOf(x.ac, n);
  }
  return out;
}

/** One roll, as what may help it has to know it. */
export interface LeanAt {
  kind: "check" | "save" | "initiative";
  ability: Ability;
  skill?: SkillId | "";
  /** The conditions a saving throw is to avoid or end, by key. */
  against?: readonly string[];
  /** Whoever cast the spell it is against. */
  by?: number;
  /** Against a spell, or to keep one they concentrate on. */
  spell?: boolean;
  holds?: boolean;
  /** What it would deal. */
  kinds?: readonly string[];
}

/** Why others have Disadvantage on a saving throw against what someone does, one that deals these. */
export const ownBurdens = (s: Of | null | undefined, on: readonly string[], kinds: readonly string[], spell = false): string[] =>
  s && ownOf(s) ? gather(s, (f) => f.whiles).flatMap(({ x, feature }) => (x.burdens && there(s, on, x) && (x.burdens === "all" || (x.burdens === "spells" ? spell : x.burdens.some((k) => kinds.includes(k)))) ? [`${feature}: Disadvantage.`] : [])) : [];

/** What the subclass does for one roll, each with the name of its feature. */
export function ownLeans(s: Of | null | undefined, on: readonly string[], at: LeanAt): RollLean {
  const out: RollLean = { better: [], worse: [], extra: [] };
  if (!s || !ownOf(s)) return out;
  const n = numbersOf(s);
  for (const { x, feature } of gather(s, (f) => f.leans)) {
    if (x.kind !== at.kind || !there(s, on, x)) continue;
    if (x.abilities && !x.abilities.includes(at.ability)) continue;
    if (x.skills && !x.skills.some((k) => k === at.skill)) continue;
    // Any one of what it is against will do.
    if ((x.against || x.spells || x.holds) && !(x.against?.some((c) => at.against?.includes(c)) || (x.spells && at.spell) || (x.holds && at.holds))) continue;
    if (x.better) out.better.push(`${feature}: Advantage.`);
    const plus = numOf(x.plus, n);
    if (plus !== 0) out.extra.push({ amount: plus, why: `${feature}: ${plus < 0 ? "\u2212" : "+"}${Math.abs(plus)}.` });
    if (x.floor !== undefined && x.floor > (out.floor?.at ?? 0)) out.floor = { at: x.floor, name: feature };
  }
  return out;
}

/** What of the subclass gives an attack roll of theirs Advantage. `opening`: the first round is on, and the target has not had a turn. */
export const ownAims = (s: Of | null | undefined, on: readonly string[], at: { opening: boolean }): string[] =>
  s && ownOf(s) ? gather(s, (f) => f.aims).flatMap(({ x, feature }) => (there(s, on, x) && (!x.opening || at.opening) ? [`${feature}: Advantage.`] : [])) : [];

/** An attack of the subclass's own that takes a Bonus Action, by its name. */
export const ownBonusStrike = (s: Of | null | undefined, attack: string): SubStrike | undefined => (s && ownOf(s) ? gather(s, (f) => f.gives?.strikes).find((g) => g.x.bonus && g.x.name.toLowerCase() === attack.toLowerCase())?.x : undefined);

/** An attack the subclass gives that waits for something that is not on, with what it waits for, or nothing. */
export function strikeWaits(s: Of | null | undefined, on: readonly string[], attack: string): string {
  const own = ownOf(s);
  if (!s || !own) return "";
  const x = gather(s, (f) => f.gives?.strikes).find((g) => g.x.name.toLowerCase() === attack.toLowerCase())?.x;
  return x?.on && !on.includes(stateId(own, x.on)) ? (own.features.flatMap((f) => f.states ?? []).find((st) => st.id === x.on)?.name ?? x.on) : "";
}

/** What someone does now to the attacks of others in a fight, by standing beside whoever attacks or is attacked, each with its name. */
export function ownBeside(s: Of | null | undefined, on: readonly string[]): { beside: Beside; name: string }[] {
  if (!s || !ownOf(s)) return [];
  return [
    ...gather(s, (f) => f.states).flatMap(({ x }) => (x.beside && on.includes(`${OWN}${x.id}`) ? [{ beside: x.beside, name: x.name }] : [])),
    ...gather(s, (f) => f.whiles).flatMap(({ x, feature }) => (x.beside && there(s, on, x) ? [{ beside: x.beside, name: feature }] : [])),
  ];
}

/** Whether the subclass lets a cantrip take the place of one attack. */
export const ownCantrip = (s: Of | null | undefined): boolean => !!s && !!ownOf(s) && ownFeatures(s).some((f) => f.gives?.cantrip);

/** How many attacks a spell can take the place of, and of which level at most, or nothing. */
export const ownWarcast = (s: Of | null | undefined): { attacks: number; most: number } | undefined => (s && ownOf(s) ? ownFeatures(s).flatMap((f) => (f.gives?.warcast ? [f.gives.warcast] : [])).at(-1) : undefined);
/** Whether Steady Aim leaves them their movement. */
export const ownSteady = (s: Of | null | undefined): boolean => !!s && !!ownOf(s) && ownFeatures(s).some((f) => f.gives?.steady);

/** How many attacks the subclass gives with one Attack action, when it says. */
export const ownAttacks = (s: Of | null | undefined): number => (s && ownOf(s) ? Math.max(1, ...ownFeatures(s).map((f) => numOf(f.gives?.attacks, numbersOf(s)))) : 1);

/** The free die in place of one that is counted, from the level that brings it. */
function spareOf(s: Of): { id: string; sides: number; name: string } | null {
  const spare = ownOf(s)?.spare;
  return spare && levelOf(s) >= spare.from ? { id: `${OWN}${spare.id}`, sides: spare.sides, name: spare.name } : null;
}

/** Whether something is theirs now: chosen, begun, and not for a later level. */
function there(s: Of, on: readonly string[], x: { pick?: string; on?: string; not?: readonly string[]; from?: number; below?: number }): boolean {
  const own = ownOf(s)!;
  if (x.from !== undefined && levelOf(s) < x.from) return false;
  if (x.below !== undefined && levelOf(s) >= x.below) return false;
  if (x.on && !on.includes(stateId(own, x.on))) return false;
  if ((x.not ?? []).some((id) => on.includes(stateId(own, id)))) return false;
  if (x.pick) {
    const [pick, option] = x.pick.split(":");
    if (!(s.picks?.[`${OWN}${pick}`] ?? []).includes(option!)) return false;
  }
  return true;
}

export interface Purse {
  /** What is left of each counted thing. */
  left: Readonly<Record<string, number>>;
  on: readonly string[];
  /** The free die of this turn has been had. */
  spared?: boolean;
}

/** The same, from what the play screen is told of someone's features. */
export const purseOf = (view: Pick<UsesView, "counted" | "on" | "used"> | undefined): Purse => ({
  left: Object.fromEntries((view?.counted ?? []).map((c) => [c.id, c.left])),
  on: (view?.on ?? []).map((o) => o.id),
  ...(view?.used?.includes(SPARED) ? { spared: true } : {}),
});

interface Paid {
  cost?: { id: string; by: number };
  /** The die is the free one. */
  spared?: true;
  sides?: number;
  /** A spell slot of this level at least. */
  slot?: number;
}

/** How something is paid for now: with what is counted, or with the free die once a turn. */
function payFor(s: Of, purse: Purse, price: Price | undefined, rolls: boolean): Paid {
  if (!price) return {};
  const cost = { id: countId(ownOf(s)!, price.id), by: numOf(price.by, numbersOf(s)) };
  const spare = spareOf(s);
  if (rolls && spare?.id === cost.id && !purse.spared && ((purse.left[cost.id] ?? 0) < cost.by || purse.on.includes(SPARE))) return { spared: true, sides: spare.sides };
  if (price.or && (purse.left[cost.id] ?? 0) < cost.by) {
    const by = numOf(price.or.by, numbersOf(s));
    return price.or.id === "slot" ? { slot: by } : { cost: { id: countId(ownOf(s)!, price.or.id), by } };
  }
  return { cost };
}

/** The lowest slot left of a level or higher. */
const slotFrom = (slots: UseNow["slots"], level: number): UseNow["slots"][number] | undefined => [...slots].sort((a, b) => a.level - b.level).find((x) => x.level >= level && x.left > 0);

/** How many of a price they may spend at once. */
const mostOf = (s: Of, now: Pick<UseNow, "left">, price: Price, cost: { id: string; by: number }): number => Math.max(cost.by, Math.min(numOf(price.most, numbersOf(s)), now.left[cost.id] ?? 0));

const partOf = (s: Of, d: Dice, sides?: number): { count: number; sides: number; plus: number } => {
  const n = numbersOf(s);
  return { count: Math.max(0, numOf(d.count, n)), sides: sides ?? numOf(d.sides, n), plus: numOf(d.plus, n) };
};
const sum = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
/** "1d8 + 3" */
const shape = (d: { count: number; sides: number; plus: number }): string => [d.count > 0 ? `${d.count}d${d.sides}` : "", d.plus !== 0 || d.count === 0 ? String(Math.abs(d.plus)) : ""].filter((x) => x !== "").join(d.plus < 0 ? " \u2212 " : " + ");

export const dcOf = (s: Of, save: SubSave): number => 8 + s.proficiency + Math.max(...save.dc.map((a) => abilityModifier(s.scores[a])));

/** What something of the subclass gives to someone, as the line keeps it. */
export function givenBy(s: Of, by: number, from: string, g: SubGives, to: { personId: number; name: string }, rolled: number, dice?: { count: number; sides: number; plus: number }, save?: SubSave): Given {
  const amount = g.amount === undefined ? undefined : g.amount === "roll" ? rolled : numOf(g.amount, numbersOf(s));
  // Read by the same rules as a class's own: a saving throw each turn, and what ends it early.
  const early = { ...(g.repeats && save ? { save: { ability: save.ability, dc: dcOf(s, save) } } : {}), ...(g.hurt ? { hurt: true as const } : {}), ...(g.bound ? { bound: true as const } : {}), ...(g.alone ? { alone: true as const } : {}) };
  return { what: g.what, personId: to.personId, who: to.name, by, source: from, until: g.until, ...early, ...(amount === undefined ? {} : { amount }), ...(g.dice && dice ? { dice } : {}) };
}

// ---- used by pressing it -----------------------------------------------------------------------

const TAKES_WORDS: Readonly<Record<Takes, string>> = {
  action: "An action",
  magic: "A Magic action",
  bonus: "A Bonus Action",
  reaction: "A Reaction",
  attack: "One attack of the Attack action",
  strike: "One of their Unarmed Strikes this turn",
  free: "No action",
};

const named = (text: string, who: string, target: string): string => text.replaceAll("{who}", who).replaceAll("{target}", target);

/** Everything the subclass lets someone use, in the shape the class's own uses have. */
export function ownActions(s: ClassState, now: UseNow, auto = false): ActionDef[] {
  const own = ownOf(s);
  if (!own) return [];
  const out: ActionDef[] = [];
  for (const { x, feature } of gather(s, (f) => f.uses)) {
    if ((x.auto !== undefined) !== auto || !there(s, now.on, x)) continue;
    const paid = payFor(s, now, x.cost, x.roll !== undefined);
    const slot = paid.slot === undefined ? undefined : slotFrom(now.slots, paid.slot);
    out.push({
      id: `${OWN}${x.id}`,
      name: x.name,
      feature,
      has: () => true,
      ...(paid.cost ? { cost: paid.cost } : {}),
      says: () => `${TAKES_WORDS[x.takes]}: ${x.says}${paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : slot ? ` It takes a level ${slot.level} spell slot now.` : x.cost?.or && paid.cost && paid.cost.id !== countId(own, x.cost.id) ? ` It takes ${paid.cost.by} ${countName(s, paid.cost.id)} now.` : ""}`,
      asks: () => [...asksOf(s, x, now), ...(x.cost?.most !== undefined && paid.cost ? [{ kind: "amount" as const, label: "How many are spent", min: paid.cost.by, max: mostOf(s, now, x.cost, paid.cost), start: paid.cost.by }] : []), ...(x.again === undefined ? [] : rerollAsks())],
      blocked: () => (paid.slot !== undefined && !slot ? `Nothing is left to pay for it, and no spell slot of level ${paid.slot} or higher.` : blockedBy(s, own, x, now)),
      run: ({ input, roll }) => runUse(s, own, x, now, paid, input, roll),
    });
  }
  if (auto) return out;
  for (const { x, feature } of gather(s, (f) => f.checks)) {
    if (!x.initiative || !there(s, now.on, x)) continue;
    const id = `${READY}${x.id}`;
    const on = now.on.includes(id);
    out.push({
      id: on ? `${id}-end` : id,
      name: on ? `${x.name}: not for the next fight` : `${x.name}: with the next Initiative`,
      feature,
      has: () => true,
      says: () => (on ? "No action: nothing is added when the next fight begins." : "No action: added to their Initiative when the next fight begins, and paid for then."),
      run: () => ({ ...(on ? { off: id } : { on: id }), line: on ? `${now.who} lets their guard down.` : `${now.who} is ready for trouble.` }),
    });
  }
  const spare = spareOf(s);
  if (spare) {
    const first = now.on.includes(SPARE);
    out.push({
      id: first ? `${SPARE}-end` : SPARE,
      name: first ? `${spare.name}: only when none is left` : `${spare.name}: take the free die first`,
      feature: spare.name,
      has: () => true,
      says: () => (first ? `No action: the free d${spare.sides} is taken only when nothing is left to spend.` : `No action: once a turn the free d${spare.sides} is rolled and nothing is spent, whatever is left.`),
      run: () => ({ ...(first ? { off: SPARE } : { on: SPARE }), line: `${now.who} ${first ? "gives all they have again" : "holds something back"}.` }),
    });
  }
  return out;
}

/** What a use divides when no die decides it, so that the player can say who gets how much. */
const fixedShare = (s: Of, x: SubUse): number => {
  if (!x.share || !x.roll) return 0;
  const p = partOf(s, x.roll);
  return p.count === 0 ? p.plus * (x.roll.times ?? 1) : 0;
};

function asksOf(s: Of, x: SubUse, now: UseNow): Ask[] {
  const fixed = fixedShare(s, x);
  const asks: Ask[] = [];
  const who = x.who ?? "self";
  if (x.share && fixed) asks.push({ kind: "share", label: x.does === "heal" ? "Hit Points for each" : "Temporary Hit Points for each", total: fixed });
  else if (who === "many") asks.push({ kind: "targets", label: "Who it is used on" });
  else if (x.answers && who !== "self") {
    // Only whoever that blow hurt.
    const hurt = now.people.filter((p) => answered(x, p, now)).map((p) => p.personId);
    asks.push({ kind: "target", label: "Who it is used on", self: hurt.includes(now.personId), others: true, only: hurt });
  } else if (who !== "self") asks.push({ kind: "target", label: x.orders ? "Who strikes" : "Who it is used on", self: who === "any", others: true });
  if (x.orders) asks.push({ kind: "choice", label: "Whom they strike", options: now.people.filter((p) => p.personId !== now.personId && !p.down).map((p) => ({ id: String(p.personId), name: p.name })) });
  else if (x.lifts && !x.lifts.all) asks.push({ kind: "choice", label: "What it ends", options: [{ id: "none", name: "Nothing" }, ...x.lifts.what.map((k) => ({ id: k, name: k[0]!.toUpperCase() + k.slice(1) }))] });
  else if (x.kinds && x.kinds.length > 1) asks.push({ kind: "choice", label: "The damage type", options: x.kinds.map((k) => ({ id: k, name: k })) });
  return asks;
}

/** Whether someone has just been hurt in the way a use answers, and may be the one it is used on. */
function answered(x: SubUse, p: UsePerson, now: UseNow): boolean {
  const who = x.who ?? "self";
  const self = p.personId === now.personId;
  if (who === "self" ? !self : who !== "any" && self) return false;
  const blow = self ? (now.blow ?? p.blow) : p.blow;
  const rolled = x.does === "miss" || x.does === "armor" || x.does === "again";
  return !!blow && (!rolled || blow.how !== undefined) && (x.answers !== "melee" || blow.how === "melee") && (x.does !== "stand" || p.down);
}

/** Whether a check of theirs has just failed, and a use that adds to it can be used on them. */
const mendable = (x: SubUse, p: UsePerson, now: UseNow): boolean => {
  const self = p.personId === now.personId;
  return ((x.who ?? "self") === "self" ? self : x.who === "any" || !self) && !!(p.failed ?? (self ? now.failed : undefined));
};

/** Who is elsewhere after something, as the line keeps it. */
export const awayOf = (a: Away, by: number, target: number): Apart[] => (a === "self" ? [{ personId: by }] : [{ personId: target, ...(a === "drawn" ? { near: by } : {}) }]);

/** Whether what something follows was used once more this turn than the thing itself. */
function followed(own: OwnSubclass, x: { id: string; follows: string }, used: readonly string[] = [], turned = false): boolean {
  const first = own.features.some((f) => [...(f.uses ?? []), ...(f.hits ?? [])].some((u) => u.id === x.follows)) ? `${OWN}${x.follows}${turned ? TURNED : ""}` : `${DID}${x.follows}`;
  const times = (id: string): number => used.filter((u) => u === id).length;
  return times(first) > times(`${OWN}${x.id}`);
}

function blockedBy(s: ClassState, own: OwnSubclass, x: SubUse, now: UseNow): string {
  if (x.answers && !now.people.some((p) => answered(x, p, now))) {
    if ((x.who ?? "self") !== "self") return "Nobody it could be used on has just been hurt that way.";
    return now.blow ? "What hurt them was no melee attack." : "Nothing has just hurt them.";
  }
  if (x.mends && !now.people.some((p) => mendable(x, p, now))) return "It answers an ability check that has just failed, and the last thing rolled was no such check.";
  if (x.cost?.and && (now.left[countId(own, x.cost.and.id)] ?? 0) < numOf(x.cost.and.by, numbersOf(s))) return `Nothing is left of ${countName(s, countId(own, x.cost.and.id))}.`;
  if (x.foe && now.blow?.by === null) return "Nobody is named who dealt that blow.";
  if (x.mine && now.fight && !now.fight.mine) return "It is only for their own turn.";
  if (x.fresh && now.fight && !now.used?.includes(`${BEGUN}${stateId(own, x.on!)}`)) return "It goes with the turn that began it, and that is over.";
  if (x.follows && now.fight) {
    if (!followed(own, { id: x.id, follows: x.follows }, now.used)) return "It goes with something else they use in the same turn, and that has not been used.";
  }
  if (x.after && now.fight && !now.casts?.some((c) => (!x.after!.slot || c.slot) && (!x.after!.schools || x.after!.schools.includes(c.school)) && (!x.after!.spells || x.after!.spells.some((n) => n.toLowerCase() === c.spell.toLowerCase())))) return "It follows a spell of theirs in the same turn, and none that will do has been cast.";
  if (x.passes && !now.did?.some((d) => d.what === x.passes && now.people.some((p) => p.personId === d.personId && p.down))) return "It goes on to someone else only when whoever has it is down.";
  if (x.once && now.used?.includes(`${OWN}${x.id}`)) return "It is once a turn, and this turn has had it.";
  if (x.starts && now.on.includes(stateId(own, x.starts))) return "It is on already.";
  if (x.stops && !now.on.includes(stateId(own, x.stops))) return "It is not on.";
  if (x.back) {
    const id = countId(own, x.back.id);
    const most = ownResources(s).find((r) => r.id === id)?.max;
    if (most !== undefined && (now.left[id] ?? 0) >= most) return "None of it is spent.";
  }
  return "";
}

/** What damage does to someone besides the plain, as a sentence. */
function defenceWords(p: UsePerson): string {
  const d = p.defences;
  const parts = [["Immune to", d?.immune], ["Resistant to", d?.resist], ["Vulnerable to", d?.vulnerable]] as const;
  const said = parts.flatMap(([word, kinds]) => (kinds && kinds.length > 0 ? [`${word} ${kinds.join(", ")}.`] : []));
  return `${p.name}: ${said.length > 0 ? said.join(" ") : "no Immunities, Resistances or Vulnerabilities."}`;
}

function runUse(s: ClassState, own: OwnSubclass, x: SubUse, now: UseNow, paid: Paid, input: UseInput, roll: (sides: number) => number): ReturnType<ActionDef["run"]> {
  const n = numbersOf(s);
  const find = (id: number | undefined): UsePerson | undefined => now.people.find((p) => p.personId === id);
  const self = find(now.personId)!;
  const who = x.who ?? "self";
  const fixed = fixedShare(s, x);
  const parts = fixed ? (input.share ?? []).filter((y) => y.amount > 0) : [];
  if (parts.reduce((t, y) => t + y.amount, 0) > fixed) return { problem: `There are ${fixed} Hit Points to divide, and more were given.` };
  const targets = who === "self" ? [self] : who === "many" ? (fixed ? parts.map((y) => y.personId) : (input.targets ?? [])).map(find).filter((p): p is UsePerson => !!p && (p.personId !== now.personId || x.share === true) && !p.dead) : [find(input.target)].filter((p): p is UsePerson => !!p);
  if (targets.length === 0) return { problem: "Say who it is used on." };
  if (x.answers && !targets.every((t) => answered(x, t, now))) return { problem: `Nothing of that kind has just hurt ${targets[0]!.name}.` };
  if ((x.does === "raise") !== targets[0]!.dead && (x.does === "raise" || !x.answers)) return { problem: x.does === "raise" ? `${targets[0]!.name} is not dead.` : `${targets[0]!.name} is dead.` };
  if (who === "other" && targets[0]!.personId === now.personId) return { problem: "It is used on somebody else." };
  // Of a pool that several can be spent of at once, each one spent throws the dice again.
  const times = x.cost?.most !== undefined && paid.cost ? (input.amount ?? paid.cost.by) : 1;
  if (x.cost?.most !== undefined && paid.cost && (!Number.isInteger(times) || times < paid.cost.by || times > mostOf(s, now, x.cost, paid.cost))) return { problem: `Say how many are spent: from ${paid.cost.by} to ${mostOf(s, now, x.cost, paid.cost)}.` };
  const one = x.roll ? partOf(s, x.roll, paid.sides) : undefined;
  const part = one && { ...one, count: one.count * times, ...(x.cost?.points ? { plus: one.plus * times } : {}) };
  const again = x.again === undefined ? null : rerollOf(input);
  if (x.again !== undefined && !again) return { problem: "Say which saving throw failed, and its DC: a number from 1 to 40." };
  // Dice that wait for an attack are thrown with its damage.
  const waits = x.orders === true || (x.gives ?? []).some((g) => g.dice);
  const dice = part && !waits ? Array.from({ length: part.count }, () => roll(part.sides)) : [];
  const total = part && !waits ? Math.max(0, sum(dice) + part.plus) * (x.roll!.times ?? 1) : 0;
  const kind = x.kinds ? (x.kinds.find((k) => k === input.choice) ?? x.kinds[0]!) : "";
  const effects: UseEffect[] = [];
  const saves: SaveAsk[] = [];
  const gives: Given[] = [];
  const away: Apart[] = [];
  const given = (g: SubGives, t: UsePerson): Given => ({ ...givenBy(s, now.personId, x.name, g, g.to === "self" ? self : t, total, part, x.save), ...(x.passes === g.what ? { passed: true as const } : {}) });
  for (const t of targets) {
    if (x.does === "heal" || x.does === "temp") {
      // Divided: as the player says when nothing is rolled, and evenly when dice decide, what is left over going to the first.
      const at = targets.indexOf(t);
      const amount = !x.share ? total : fixed ? parts[at]!.amount : Math.floor(total / targets.length) + (at < total % targets.length ? 1 : 0);
      effects.push({ type: x.does, target: t.personId, amount });
    }
    if (x.does === "stand") effects.push({ type: "stand", target: t.personId, amount: Math.max(1, total) });
    if (x.does === "raise") effects.push({ type: "stand", target: t.personId, amount: Math.max(1, total) });
    if (x.does === "less") effects.push({ type: "less", target: t.personId, amount: total });
    if (x.does === "miss" || x.does === "armor" || x.does === "again" || x.does === "half") effects.push({ type: "turn", target: t.personId, how: x.does, amount: total });
    if (x.does === "harm" && !x.save) effects.push({ type: "harm", target: t.personId, amount: total, kind, ...(x.pierces ? { pierces: true as const } : {}) });
    if (x.away && !x.save) away.push(...awayOf(x.away, now.personId, t.personId));
    if (x.save) {
      const failing = (x.gives ?? []).filter((g) => !g.always).map((g) => given(g, t));
      saves.push({
        target: t.personId,
        ability: x.save.ability,
        dc: dcOf(s, x.save),
        fail: x.save.fail,
        pass: x.save.pass,
        ...(x.does === "harm" ? { damage: { amount: total, kind, onPass: x.save.half ? ("half" as const) : ("none" as const) } } : {}),
        ...(failing.length > 0 ? { gives: failing, against: failing.map((g) => g.what) } : {}),
        ...(x.away ? { away: awayOf(x.away, now.personId, t.personId) } : {}),
      });
    }
    for (const g of x.gives ?? []) {
      if ((x.save && !g.always) || (g.to === "self" && t !== targets[0])) continue;
      gives.push(given(g, t));
    }
  }
  if (again) {
    const plus = numOf(x.again, n);
    saves.push({ target: now.personId, ability: again.ability, dc: again.dc, fail: "fails it again", pass: "holds after all", ...(plus > 0 ? { plus: { amount: plus, why: `${x.name}: ${plus} more.` } } : {}) });
  }
  let orders: { ally: number; target: number; dice: { count: number; sides: number; plus: number }; source: string } | undefined;
  let line = named(x.line, now.who, targets.map((t) => (t === self ? "themself" : t.name)).join(", "));
  if (x.orders) {
    const at = find(Number(input.choice));
    if (!at || at.personId === targets[0]!.personId || at.personId === now.personId) return { problem: "Say whom they are to strike." };
    orders = { ally: targets[0]!.personId, target: at.personId, dice: part ?? { count: 0, sides: 0, plus: 0 }, source: x.name };
    line = line.replaceAll("{enemy}", at.name);
  }
  const slot = paid.slot === undefined ? undefined : slotFrom(now.slots, paid.slot);
  if (x.mends) {
    const failed = targets[0]!.failed ?? (targets[0] === self ? now.failed : undefined);
    if (!failed) return { problem: `No check of ${targets[0]!.name}'s has just failed.` };
    const made = total >= failed.short;
    const pays = made || x.mends === "spent";
    return {
      line: `${line} ${made ? `So ${failed.what} that failed succeeds after all.` : `Still, ${failed.what} fails.`}`,
      spent: pays && paid.cost ? [paid.cost] : [],
      ...(slot && pays ? { slots: [{ level: slot.level, by: 1, ...(slot.pact ? { pact: true as const } : {}) }] } : {}),
      dice,
      sides: part!.sides,
      plus: part!.plus,
      total,
      notes: [`${x.name}: ${shape(part!)} = ${total}, and the check was ${failed.short} short.${pays ? "" : " Nothing is spent."}`],
    };
  }
  const row = x.table ? (x.table.find((t) => total <= t.to) ?? x.table.at(-1)!) : null;
  if (row) line = `${line} ${named(row.says, now.who, targets[0]!.name)}`;
  const lifts = x.lifts ? (x.lifts.all ? x.lifts.what : x.lifts.what.filter((w) => w === input.choice)) : [];
  const foe = x.foe && now.blow && now.blow.by !== null ? { target: now.blow.by, name: now.blow.byName } : null;
  const spent = [...(paid.cost ? [{ ...paid.cost, by: x.cost?.most === undefined ? paid.cost.by : times }] : []), ...(x.cost?.and ? [{ id: countId(own, x.cost.and.id), by: numOf(x.cost.and.by, n) }] : []), ...(x.back ? [{ id: countId(own, x.back.id), by: -numOf(x.back.by, n) }] : [])];
  return {
    line,
    spent,
    ...(slot ? { slots: [{ level: slot.level, by: 1, ...(slot.pact ? { pact: true as const } : {}) }] } : {}),
    ...(paid.spared ? { spared: true as const } : {}),
    ...(x.answers ? { answered: true as const, ...(targets[0] === self ? {} : { answeredFor: targets[0]!.personId }) } : {}),
    ...(x.starts || row?.starts ? { on: stateId(own, x.starts ?? row!.starts!) } : {}),
    ...(lifts.length > 0 ? { lifts: targets.map((t) => ({ target: t.personId, what: [...lifts] })) } : {}),
    ...(x.stops ? { off: stateId(own, x.stops) } : {}),
    ...(dice.length > 0 ? { dice, sides: part!.sides, plus: part!.plus, total } : {}),
    ...(x.turn?.disengage ? { what: "Disengage" } : {}),
    ...(x.turn ? { turn: { ...(x.turn.dash ? { dash: true } : {}), ...(x.turn.feet ? { feet: x.turn.feet } : {}), ...(x.turn.action || x.turn.attacks || x.turn.strikes || x.turn.quick ? { gives: { ...(x.turn.quick ? { quick: true } : {}), ...(x.turn.action ? { action: x.turn.action } : {}), ...(x.turn.attacks ? { attacks: x.turn.attacks } : {}), ...(x.turn.strikes ? { strikes: x.turn.strikes } : {}) } } : {}) } } : {}),
    ...(gives.length > 0 ? { given: gives } : {}),
    ...(away.length > 0 ? { away: [...new Map(away.map((a) => [a.personId, a])).values()] } : {}),
    ...(orders ? { orders } : {}),
    ...(foe ? { foe: { target: foe.target, ...(x.foe!.back ? { back: x.foe!.back } : {}), ...(x.foe!.save ? { save: { target: foe.target, ability: x.foe!.save.ability, dc: dcOf(s, x.foe!.save), fail: x.foe!.save.fail, pass: x.foe!.save.pass } } : {}), ...(x.foe!.save && !x.foe!.back ? { guards: true as const } : {}) } } : {}),
    effects,
    saves,
    notes: again ? [AFTER_REROLL] : x.tells ? targets.map(defenceWords) : dice.length > 0 ? [`${x.name}: ${shape(part!)}, ${dice.join(" + ")}${part!.plus ? ` ${part!.plus < 0 ? "\u2212" : "+"} ${Math.abs(part!.plus)}` : ""}${x.roll!.times ? `, ${x.roll!.times} times over` : ""} = ${total}.`] : [],
  };
}

// ---- with an attack ----------------------------------------------------------------------------------

/** One tick beside an attack. */
export interface OwnTick {
  id: string;
  name: string;
  says: string;
  start: boolean;
  kinds?: readonly DamageType[];
  when: SubHit["when"];
  /** It strikes somebody else besides, who has to be named. */
  second?: true;
  /** It is part of something else they used, and takes no Reaction. */
  free?: true;
}

export interface OwnScene {
  how: "melee" | "ranged";
  /** An Unarmed Strike and no weapon. */
  bare: boolean;
  /** The weapon's own properties, for what goes only with some of them. */
  props?: readonly string[];
  /** It is their own turn, or no fight is on. */
  mine?: boolean;
  /** What was used since this turn began, by tick. */
  used?: readonly string[];
  /** The first round of a fight is on. */
  opening?: boolean;
  /** The attack's own name. */
  name?: string;
  /** The class's own ticks that go with it. Left out: it is not known yet. */
  ticked?: readonly string[];
  /** What they have done to the target that still lasts. */
  marks?: readonly string[];
  /** It is an Opportunity Attack. */
  flees?: boolean;
}

/** What of a subclass goes with an Opportunity Attack by itself. */
export const ownFlees = (s: ClassState | null, on: readonly string[]): string[] => (s && ownOf(s) ? gather(s, (f) => f.hits).flatMap(({ x }) => (x.flees && there(s, on, x) ? [`${OWN}${x.id}`] : [])) : []);

const goesWith = (s: Of, x: SubHit, scene: OwnScene): boolean =>
  (!x.ticks || !scene.ticked || x.ticks.some((t) => scene.ticked!.some((y) => y.split(":")[0] === t))) &&
  (!x.names || x.names.some((n) => n.toLowerCase() === scene.name?.toLowerCase())) &&
  (!x.marks || !scene.marks || scene.marks.includes(x.marks)) &&
  (!x.flees || scene.flees === true) &&
  (!x.follows || followed(ownOf(s)!, { id: x.id, follows: x.follows }, scene.used, true));

/** Whether something that is once a turn has been had this turn: itself, or another of its group that is once a turn too. */
const had = (s: Of, x: SubHit, used?: readonly string[]): boolean =>
  x.once === true && gather(s, (f) => f.hits).some(({ x: y }) => (y.id === x.id || (y.once === true && y.group !== undefined && y.group === x.group)) && used?.includes(`${OWN}${y.id}`) === true);

const fits = (s: Of, purse: Purse, x: SubHit, scene: OwnScene): boolean =>
  there(s, purse.on, x) && goesWith(s, x, scene) && (!x.reach || x.reach === scene.how) && (!x.with || (x.with === "unarmed") === scene.bare) && (!x.props || x.props.some((p) => scene.props?.includes(p))) && (!x.opening || scene.opening === true) && !(x.mine && scene.mine === false) && !had(s, x, scene.used);

/** Whether something can be paid for now. */
const pays = (purse: Purse, paid: Paid): boolean => !paid.cost || (purse.left[paid.cost.id] ?? 0) >= paid.cost.by;

/** The subclass's ticks for an attack, those they can pay for. */
export function ownTicks(s: ClassState | null, purse: Purse, scene: OwnScene): OwnTick[] {
  if (!s || !ownOf(s)) return [];
  const out: OwnTick[] = [];
  for (const { x } of gather(s, (f) => f.hits)) {
    if (!fits(s, purse, x, scene)) continue;
    const paid = payFor(s, purse, x.cost, x.roll !== undefined);
    if (!pays(purse, paid)) continue;
    const r = paid.cost ? resourceName(s, paid.cost.id) : "";
    out.push({
      id: `${OWN}${x.id}`,
      name: x.name,
      says: `${x.says}${paid.cost && r ? ` ${purse.left[paid.cost.id]} ${r} left.` : paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : ""}`,
      start: x.start === true,
      when: x.when,
      ...(x.kinds && x.kinds.length > 1 ? { kinds: x.kinds } : {}),
      ...(x.second ? { second: true as const } : {}),
      ...(x.follows ? { free: true as const } : {}),
    });
  }
  return out;
}
const countName = (s: Of, id: string): string => resourceName(s, id) || id.replaceAll("-", " ");
/** What happens by itself when something begins: the ids of the uses, in the order the features come. */
export const ownAuto = (s: Of | null | undefined, begun: string, on: readonly string[]): string[] => {
  const own = ownOf(s);
  return s && own ? gather(s, (f) => f.uses).flatMap(({ x }) => (x.auto !== undefined && stateId(own, x.auto) === begun && there(s, on, x) ? [`${OWN}${x.id}`] : [])) : [];
};
const resourceName = (s: Of, id: string): string => ownResources(s).find((r) => r.id === id)?.name ?? "";

/** One thing that goes with an attack, worked out and not yet paid for. */
export interface Rider {
  id: string;
  name: string;
  x: SubHit;
  cost?: { id: string; by: number };
  spared?: true;
  dice?: { count: number; sides: number; plus: number };
  kind: DamageType | "";
}

/**
 * What of the ticks goes with one attack that has come out as it has: those for a hit, or those for a miss. Of a group
 * only one goes with an attack, and one that has been had already (`groups`) keeps the others out.
 */
export function ridersOf(s: ClassState | null, purse: Purse, scene: OwnScene, ticked: readonly string[], when: SubHit["when"][], groups: readonly string[] = []): { riders: Rider[]; why: string[] } {
  const riders: Rider[] = [];
  const why: string[] = [];
  if (!s || !ownOf(s)) return { riders, why };
  const taken = new Set(groups);
  const left = { ...purse.left };
  let spared = purse.spared;
  for (const { x } of gather(s, (f) => f.hits)) {
    const id = `${OWN}${x.id}`;
    const tick = ticked.find((t) => t.split(":")[0] === id);
    if (!tick || !when.includes(x.when)) continue;
    if (!fits(s, purse, x, scene)) {
      why.push(`${x.name} was left out: ${had(s, x, scene.used) ? "it is once a turn, and this turn has had it" : "it does not go with this attack"}.`);
      continue;
    }
    if (x.group && taken.has(x.group)) {
      why.push(`${x.name} was left out: only one of them goes with an attack.`);
      continue;
    }
    const now = { left, on: purse.on, ...(spared ? { spared } : {}) };
    const paid = payFor(s, now, x.cost, x.roll !== undefined);
    if (!pays(now, paid)) {
      why.push(`${x.name} was left out: there is nothing left to pay for it.`);
      continue;
    }
    if (paid.cost) left[paid.cost.id] = (left[paid.cost.id] ?? 0) - paid.cost.by;
    if (paid.spared) spared = true;
    if (x.group) taken.add(x.group);
    const kinds = x.kinds ?? [];
    riders.push({ id, name: x.name, x, ...(paid.cost ? { cost: paid.cost } : {}), ...(paid.spared ? { spared: true as const } : {}), ...(x.roll ? { dice: partOf(s, x.roll, paid.sides) } : {}), kind: kinds.find((k) => k === tick.split(":")[1]) ?? kinds[0] ?? "" });
  }
  return { riders, why };
}

/** The damage a rider adds to a hit, of the attack's own type unless it has one. */
export const riderDamage = (r: Rider, own: DamageType | ""): DamagePart[] => (r.dice && !r.x.second ? [{ ...r.dice, kind: r.kind || own }] : []);
export const diceShape = shape;

/** Whether a tick is a blow made at once, outside their own attacks. */
export const isAnswer = (when: SubHit["when"]): boolean => when === "riposte" || when === "answer";
/** Whether someone can strike back at whoever just missed them, and has what it takes. */
export const strikesBack = (s: ClassState | null, purse: Purse): boolean => ownTicks(s, purse, { how: "melee", bare: false }).some((t) => t.when === "riposte");

// ---- with a check -------------------------------------------------------------------------------------

export interface OwnCheckTick {
  id: string;
  name: string;
  says: string;
}

const checksOf = (s: Of, purse: Purse, for_: { skill?: string; initiative?: boolean }): { x: SubCheck; paid: Paid }[] =>
  gather(s, (f) => f.checks)
    .filter(({ x }) => there(s, purse.on, x) && (for_.initiative ? x.initiative === true : x.skills.includes(for_.skill as SkillId)))
    .map(({ x }) => ({ x, paid: payFor(s, purse, x.cost, true) }))
    .filter(({ paid }) => pays(purse, paid));

/** What of the subclass can be added to a check with a skill, or to Initiative. */
export function ownChecks(s: ClassState | null, purse: Purse, for_: { skill?: string; initiative?: boolean }): OwnCheckTick[] {
  if (!s || !ownOf(s)) return [];
  return checksOf(s, purse, for_).map(({ x, paid }) => ({ id: `${OWN}${x.id}`, name: x.name, says: `${x.says}${paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : ""}` }));
}

/** What was kept ready for Initiative, by its tick, or nothing. */
export const readied = (on: readonly string[]): string | undefined => {
  const id = on.find((x) => x.startsWith(READY));
  return id && `${OWN}${id.slice(READY.length)}`;
};

/** The one that was asked for, and what it takes. */
export function ownCheck(s: ClassState | null, purse: Purse, for_: { skill?: string; initiative?: boolean }, id: string): { id: string; name: string; cost?: { id: string; by: number }; spared?: true; dice: { count: number; sides: number; plus: number } } | null {
  if (!s || !ownOf(s)) return null;
  const found = checksOf(s, purse, for_).find(({ x }) => `${OWN}${x.id}` === id);
  if (!found) return null;
  const { x, paid } = found;
  return { id, name: x.name, ...(paid.cost ? { cost: paid.cost } : {}), ...(paid.spared ? { spared: true as const } : {}), dice: partOf(s, x.roll, paid.sides) };
}

// ---- on a line of the story ------------------------------------------------------------------------------

/** What of a subclass went with an attack or a check, as the line keeps it. What is left is read back from `spent`. */
export interface OwnDone {
  personId: number;
  who: string;
  spent: { id: string; by: number }[];
  /** Something switched off by it: what was kept ready for Initiative. */
  off?: string;
  /** The free die of the turn was the one that was rolled. */
  spared?: true;
  done: { id: string; name: string; says: string; save?: { ability: string; dc: number; dice: number[]; bonus: number; success: boolean } }[];
}

export const skillName = (id: string): string => SKILLS.find((x) => x.id === id)?.name ?? id;

/** Whether a use of the subclass answers the blow that has just landed: it can be pressed by whoever that blow brought down, as the damage is not yet taken when it is used. */
export const ownAnswers = (s: Of | null | undefined, action: string): boolean => !!s && !!ownOf(s) && gather(s, (f) => f.uses).some(({ x }) => `${OWN}${x.id}` === action && x.answers !== undefined);
