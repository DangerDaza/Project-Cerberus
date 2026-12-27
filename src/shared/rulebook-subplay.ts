// What a subclass a world made for itself does in play. The subclass is data (rulebook-subclass.ts); this file is all
// there is that reads it: what it counts, what of it can be used now, and what goes with an attack or a check.
//
// Everything of it that is named beside the book's own things begins with "own-", so that nothing of a file can stand
// in for something the book has: a count called "rage" in a file is "own-rage" here.

import type { ActionDef, Ask, ClassState, Resource, SaveAsk, UseEffect, UseNow, UsePerson, UsesView } from "./rulebook-classes.ts";
import { SPARED } from "./rulebook-hits.ts";
import { abilityModifier, SKILLS, type SkillId } from "./rulebook-play.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import type { DamageType } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import { numOf, type Dice, type NumState, type OwnSubclass, type Price, type SubCheck, type SubFeature, type SubGives, type SubHit, type SubSave, type SubState, type SubUse, type Takes } from "./rulebook-subclass.ts";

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
    .map(({ x, feature }): Resource => ({ id: `${OWN}${x.id}`, name: x.name, feature, max: numOf(x.max, n), unit: x.unit, back: x.back }))
    .filter((r) => r.max > 0);
}

/** What of the subclass lasts for a while, by the id it is switched on with. */
export function ownStates(s: Of | null | undefined): Record<string, { name: string; ends: SubState["ends"]; with?: string }> {
  const own = ownOf(s);
  if (!s || !own) return {};
  const out: ReturnType<typeof ownStates> = Object.fromEntries(gather(s, (f) => f.states).map(({ x }) => [`${OWN}${x.id}`, { name: x.name, ends: x.ends, ...(x.with ? { with: x.with } : {}) }]));
  for (const { x } of gather(s, (f) => f.checks)) if (x.initiative) out[`${READY}${x.id}`] = { name: `${x.name}, ready for the next fight`, ends: [] };
  if (spareOf(s)) out[SPARE] = { name: `${own.spare!.name} first`, ends: [] };
  return out;
}

/** What is switched on now and gives something: Resistance, Speed, Armor Class. */
export function ownGiven(s: Of | null | undefined, on: readonly string[]): { resist: DamageType[]; speed: number; ac: number } {
  const out = { resist: [] as DamageType[], speed: 0, ac: 0 };
  if (!s || !ownOf(s)) return out;
  const n = numbersOf(s);
  for (const { x } of gather(s, (f) => f.states)) {
    if (!on.includes(`${OWN}${x.id}`)) continue;
    out.resist.push(...(x.resist ?? []));
    out.speed += numOf(x.speed, n);
    out.ac += numOf(x.ac, n);
  }
  return out;
}

/** How many attacks the subclass gives with one Attack action, when it says. */
export const ownAttacks = (s: Of | null | undefined): number => (s && ownOf(s) ? Math.max(1, ...ownFeatures(s).map((f) => numOf(f.gives?.attacks, numbersOf(s)))) : 1);

/** The free die in place of one that is counted, from the level that brings it. */
function spareOf(s: Of): { id: string; sides: number; name: string } | null {
  const spare = ownOf(s)?.spare;
  return spare && levelOf(s) >= spare.from ? { id: `${OWN}${spare.id}`, sides: spare.sides, name: spare.name } : null;
}

/** Whether something is theirs now: chosen, begun, and not for a later level. */
function there(s: Of, on: readonly string[], x: { pick?: string; on?: string; from?: number }): boolean {
  const own = ownOf(s)!;
  if (x.from !== undefined && levelOf(s) < x.from) return false;
  if (x.on && !on.includes(stateId(own, x.on))) return false;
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
}

/** How something is paid for now: with what is counted, or with the free die once a turn. */
function payFor(s: Of, purse: Purse, price: Price | undefined, rolls: boolean): Paid {
  if (!price) return {};
  const cost = { id: countId(ownOf(s)!, price.id), by: numOf(price.by, numbersOf(s)) };
  const spare = spareOf(s);
  if (rolls && spare?.id === cost.id && !purse.spared && ((purse.left[cost.id] ?? 0) < cost.by || purse.on.includes(SPARE))) return { spared: true, sides: spare.sides };
  return { cost };
}

const partOf = (s: Of, d: Dice, sides?: number): { count: number; sides: number; plus: number } => {
  const n = numbersOf(s);
  return { count: Math.max(0, numOf(d.count, n)), sides: sides ?? numOf(d.sides, n), plus: numOf(d.plus, n) };
};
const sum = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
/** "1d8 + 3" */
const shape = (d: { count: number; sides: number; plus: number }): string => [d.count > 0 ? `${d.count}d${d.sides}` : "", d.plus !== 0 || d.count === 0 ? String(Math.abs(d.plus)) : ""].filter((x) => x !== "").join(d.plus < 0 ? " \u2212 " : " + ");

export const dcOf = (s: Of, save: SubSave): number => 8 + s.proficiency + Math.max(...save.dc.map((a) => abilityModifier(s.scores[a])));

/** What something of the subclass gives to someone, as the line keeps it. */
export function givenBy(s: Of, by: number, from: string, g: SubGives, to: { personId: number; name: string }, rolled: number, dice?: { count: number; sides: number; plus: number }): Given {
  const amount = g.amount === undefined ? undefined : g.amount === "roll" ? rolled : numOf(g.amount, numbersOf(s));
  return { what: g.what, personId: to.personId, who: to.name, by, source: from, until: g.until, ...(amount === undefined ? {} : { amount }), ...(g.dice && dice ? { dice } : {}) };
}

// ---- used by pressing it -----------------------------------------------------------------------

const TAKES_WORDS: Readonly<Record<Takes, string>> = {
  action: "An action",
  magic: "A Magic action",
  bonus: "A Bonus Action",
  reaction: "A Reaction",
  attack: "One attack of the Attack action",
  free: "No action",
};

const named = (text: string, who: string, target: string): string => text.replaceAll("{who}", who).replaceAll("{target}", target);

/** Everything the subclass lets someone use, in the shape the class's own uses have. */
export function ownActions(s: ClassState, now: UseNow): ActionDef[] {
  const own = ownOf(s);
  if (!own) return [];
  const out: ActionDef[] = [];
  for (const { x, feature } of gather(s, (f) => f.uses)) {
    if (!there(s, now.on, x)) continue;
    const paid = payFor(s, now, x.cost, x.roll !== undefined);
    out.push({
      id: `${OWN}${x.id}`,
      name: x.name,
      feature,
      has: () => true,
      ...(paid.cost ? { cost: paid.cost } : {}),
      says: () => `${TAKES_WORDS[x.takes]}: ${x.says}${paid.spared ? ` ${spareOf(s)!.name}: a d${paid.sides}, and nothing is spent.` : ""}`,
      asks: () => asksOf(x, now),
      blocked: () => blockedBy(s, own, x, now),
      run: ({ input, roll }) => runUse(s, own, x, now, paid, input, roll),
    });
  }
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

function asksOf(x: SubUse, now: UseNow): Ask[] {
  const asks: Ask[] = [];
  const who = x.who ?? "self";
  if (who === "many") asks.push({ kind: "targets", label: "Who it is used on" });
  else if (who !== "self") asks.push({ kind: "target", label: x.orders ? "Who strikes" : "Who it is used on", self: who === "any", others: true });
  if (x.orders) asks.push({ kind: "choice", label: "Whom they strike", options: now.people.filter((p) => p.personId !== now.personId && !p.down).map((p) => ({ id: String(p.personId), name: p.name })) });
  else if (x.kinds && x.kinds.length > 1) asks.push({ kind: "choice", label: "The damage type", options: x.kinds.map((k) => ({ id: k, name: k })) });
  return asks;
}

function blockedBy(s: ClassState, own: OwnSubclass, x: SubUse, now: UseNow): string {
  if (x.answers && !now.blow) return "Nothing has just hurt them.";
  if (x.answers === "melee" && now.blow?.how !== "melee") return "What hurt them was no melee attack.";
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

function runUse(s: ClassState, own: OwnSubclass, x: SubUse, now: UseNow, paid: Paid, input: { target?: number; targets?: number[]; choice?: string }, roll: (sides: number) => number): ReturnType<ActionDef["run"]> {
  const n = numbersOf(s);
  const find = (id: number | undefined): UsePerson | undefined => now.people.find((p) => p.personId === id);
  const self = find(now.personId)!;
  const who = x.who ?? "self";
  const targets = who === "self" ? [self] : who === "many" ? (input.targets ?? []).map(find).filter((p): p is UsePerson => !!p && p.personId !== now.personId && !p.dead) : [find(input.target)].filter((p): p is UsePerson => !!p);
  if (targets.length === 0) return { problem: "Say who it is used on." };
  if (who === "other" && targets[0]!.personId === now.personId) return { problem: "It is used on somebody else." };
  const part = x.roll ? partOf(s, x.roll, paid.sides) : undefined;
  // Dice that wait for an attack are thrown with its damage.
  const waits = x.orders === true || (x.gives ?? []).some((g) => g.dice);
  const dice = part && !waits ? Array.from({ length: part.count }, () => roll(part.sides)) : [];
  const total = part && !waits ? Math.max(0, sum(dice) + part.plus) : 0;
  const kind = x.kinds ? (x.kinds.find((k) => k === input.choice) ?? x.kinds[0]!) : "";
  const effects: UseEffect[] = [];
  const saves: SaveAsk[] = [];
  const gives: Given[] = [];
  const given = (g: SubGives, t: UsePerson): Given => givenBy(s, now.personId, x.name, g, g.to === "self" ? self : t, total, part);
  for (const t of targets) {
    if (x.does === "heal" || x.does === "temp") effects.push({ type: x.does, target: t.personId, amount: total });
    if (x.does === "less") effects.push({ type: "less", target: t.personId, amount: total });
    if (x.does === "harm" && !x.save) effects.push({ type: "harm", target: t.personId, amount: total, kind });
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
      });
    }
    for (const g of x.gives ?? []) {
      if ((x.save && !g.always) || (g.to === "self" && t !== targets[0])) continue;
      gives.push(given(g, t));
    }
  }
  let orders: { ally: number; target: number; dice: { count: number; sides: number; plus: number }; source: string } | undefined;
  let line = named(x.line, now.who, targets.map((t) => (t === self ? "themself" : t.name)).join(", "));
  if (x.orders) {
    const at = find(Number(input.choice));
    if (!at || at.personId === targets[0]!.personId || at.personId === now.personId) return { problem: "Say whom they are to strike." };
    orders = { ally: targets[0]!.personId, target: at.personId, dice: part ?? { count: 0, sides: 0, plus: 0 }, source: x.name };
    line = line.replaceAll("{enemy}", at.name);
  }
  const spent = [...(paid.cost ? [paid.cost] : []), ...(x.back ? [{ id: countId(own, x.back.id), by: -numOf(x.back.by, n) }] : [])];
  return {
    line,
    spent,
    ...(paid.spared ? { spared: true as const } : {}),
    ...(x.answers ? { answered: true as const } : {}),
    ...(x.starts ? { on: stateId(own, x.starts) } : {}),
    ...(x.stops ? { off: stateId(own, x.stops) } : {}),
    ...(dice.length > 0 ? { dice, sides: part!.sides, plus: part!.plus, total } : {}),
    ...(x.turn?.disengage ? { what: "Disengage" } : {}),
    ...(x.turn ? { turn: { ...(x.turn.dash ? { dash: true } : {}), ...(x.turn.feet ? { feet: x.turn.feet } : {}), ...(x.turn.action || x.turn.attacks ? { gives: { ...(x.turn.action ? { action: x.turn.action } : {}), ...(x.turn.attacks ? { attacks: x.turn.attacks } : {}) } } : {}) } } : {}),
    ...(gives.length > 0 ? { gives } : {}),
    ...(orders ? { orders } : {}),
    effects,
    saves,
    notes: x.tells ? targets.map(defenceWords) : dice.length > 0 ? [`${x.name}: ${shape(part!)}, ${dice.join(" + ")}${part!.plus ? ` ${part!.plus < 0 ? "\u2212" : "+"} ${Math.abs(part!.plus)}` : ""} = ${total}.`] : [],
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
}

export interface OwnScene {
  how: "melee" | "ranged";
  /** An Unarmed Strike and no weapon. */
  bare: boolean;
  /** What was used since this turn began, by tick. */
  used?: readonly string[];
}

const fits = (s: Of, purse: Purse, x: SubHit, scene: OwnScene): boolean =>
  there(s, purse.on, x) && (!x.reach || x.reach === scene.how) && (!x.with || (x.with === "unarmed") === scene.bare) && !(x.once && scene.used?.includes(`${OWN}${x.id}`));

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
      start: false,
      when: x.when,
      ...(x.kinds && x.kinds.length > 1 ? { kinds: x.kinds } : {}),
      ...(x.second ? { second: true as const } : {}),
    });
  }
  return out;
}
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
      why.push(`${x.name} was left out: ${x.once && scene.used?.includes(id) ? "it is once a turn, and this turn has had it" : "it does not go with this attack"}.`);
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
