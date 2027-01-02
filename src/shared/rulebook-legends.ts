// A stat block's Legendary Actions (docs/rulebook.md R252): what a dragon, a lich and the like do right after somebody
// else's turn. "Immediately after another creature's turn, the dragon can expend a use to take one of the following
// actions. The dragon regains all expended uses at the start of each of its turns." Each is read into what it lets them
// do: so much of their Speed, one attack, one spell, one action of theirs, or a saving throw of its own. The line that
// says which one they take carries that, and for as long as it is the last word their turn holds this and nothing else
// (src/shared/rulebook-turn.ts). Pure.

import { limitOf, words, type ActWords } from "./rulebook-actwords.ts";
import type { Act } from "./rulebook-acts.ts";
import { applyFight, type FightEvent, type FightState } from "./rulebook-fight.ts";

/** One of them, read. */
export interface Legend {
  name: string;
  /** "The dragon can't take this action again until the start of its next turn." */
  once?: true;
  /** The share of their Speed they may go for it. */
  part?: number;
  /** "without provoking Opportunity Attacks". */
  quiet?: true;
  /** Or as far as they may teleport. `after`: what the action asks of others is done to whoever is near the space they leave. */
  lands?: { feet: number; after?: true };
  /** One attack, with one of these. */
  blows?: string[];
  /** One spell, cast at this level where the words say one. */
  casts?: { spell: string; level?: number; self?: true };
  /** One of their own actions, by its name. `feeds`: what they regain with it. `holds`: only while somebody is Charmed or Grappled by them. */
  uses?: { act: string; feeds?: { count: number; sides: number }; holds?: true };
  /** Or what it asks of somebody by itself. */
  act?: Act;
  /** "while it is underwater": nothing of it anywhere else. */
  wet?: true;
  /** "The kraken then moves up to its Speed", printed under what becomes of whoever fails: the way off comes after that, and for nothing else. */
  flees?: true;
  /** Or Temporary Hit Points and a better Armor Class until their next turn is over, for one creature so many feet away at the most. */
  shields?: { feet: number; gains: { count: number; sides: number }; ac: number };
  text: string;
}

/** How many uses they have, and how many in their lair. */
export interface LegendUses {
  times: number;
  lair?: number;
}

/** What a line keeps of one they take: what their turn holds for it. */
export interface LegendDone {
  personId: number;
  who: string;
  name: string;
  /** Whose turn is over, and what was to be said as it passed. */
  after: number;
  note?: string;
  guards?: { personId: number; who: string }[];
  part?: number;
  quiet?: true;
  /** They are off with all of their Speed once somebody has failed on it. */
  flees?: true;
  /** How many feet away they may appear. */
  lands?: number;
  blow?: string;
  spell?: string;
  /** The action they use for it. */
  act?: string;
  feeds?: { count: number; sides: number };
}

const IT = "[\\w ]+?";
const ONCE = new RegExp(` ?The ${IT} can't take this action again until the start of its next turn\\.`);

/** What stands over them in a stat block, as their sheet keeps it: how many uses, for a name, and the rule of it. */
export function legendUsesIn(intro: string | undefined): ActWords | undefined {
  const m = /^(Legendary Action Uses: [^.]+)\. (Immediately after another creature's turn, .+)$/.exec(words(intro ?? ""));
  return m && legendUsesOf(m[1]!) ? { name: m[1]!, text: m[2]!, legend: true } : undefined;
}

/** Reads how many uses they have out of "Legendary Action Uses: 3 (4 in Lair)". */
export function legendUsesOf(name: string): LegendUses | undefined {
  const m = /^Legendary Action Uses: (\d)(?: \((\d) in Lair\))?$/.exec(words(name));
  return m ? { times: Number(m[1]), ...(m[2] ? { lair: Number(m[2]) } : {}) } : undefined;
}

/** Reads one Legendary Action, or nothing where the app cannot do all of it. `asks`: how an action of a stat block is read. */
export function readLegend(raw: ActWords, asks: (act: ActWords) => Act | undefined): Legend | undefined {
  const text = words(raw.text);
  const name = limitOf(raw.name).name;
  const once = ONCE.test(text);
  const base = { name, ...(once ? { once: true as const } : {}), text };
  const said = text.replace(ONCE, "").replace(/ ?Failure or Success:$/, "").trim();
  let m = new RegExp(`^The ${IT} (?:moves up to half its Speed( without provoking Opportunity Attacks)?, and it |can teleport up to (\\d+) feet to an unoccupied space it can see, and it )?makes one (.+?) attack\\.$`).exec(said);
  if (m) {
    const moves = / moves up to half its Speed/.test(said);
    return { ...base, ...(moves ? { part: 1 / 2 } : {}), ...(m[1] ? { quiet: true as const } : {}), ...(m[2] ? { lands: { feet: Number(m[2]) } } : {}), blows: m[3]!.split(" or ") };
  }
  m = new RegExp(`^The ${IT} (?:uses Spellcasting to cast|casts) ([A-Z][\\w' ]+?)(?: \\(level (\\d) version\\))?( on itself)?(?:, using the same spellcasting ability as Spellcasting|, requiring no (?:spell|Material) components and using \\w+ as the spellcasting ability \\(spell save DC \\d+\\))?(, and it can fly up to half its Fly Speed)?\\.$`).exec(said);
  if (m) return { ...base, ...(m[4] ? { part: 1 / 2 } : {}), casts: { spell: m[1]!, ...(m[2] ? { level: Number(m[2]) } : {}), ...(m[3] ? { self: true as const } : {}) } };
  m = new RegExp(`^(?:If the ${IT} has at least one creature (Charmed or Grappled), it|The ${IT}) uses ([A-Z][\\w' ]+?)(?: and regains \\d+ \\((\\d+)d(\\d+)\\) Hit Points)?\\.$`).exec(said);
  if (m) return { ...base, uses: { act: m[2]!, ...(m[3] ? { feeds: { count: Number(m[3]), sides: Number(m[4]) } } : {}), ...(m[1] ? { holds: true as const } : {}) } };
  // What no saving throw is asked for happens to whoever is near.
  const near = (feet: string): Pick<Act, "name" | "ability" | "dc" | "sure" | "who" | "leaves" | "half" | "yours" | "text"> => ({
    name, ability: "con", dc: 0, sure: true, who: { is: "area", area: { shape: "emanation", feet: Number(feet), self: true }, most: null }, leaves: [], half: false, yours: "", text,
  });
  m = new RegExp(`^The ${IT} teleports up to (\\d+) feet to an unoccupied space it can see, and each creature within (\\d+) feet of the space it left takes \\d+ \\((\\d+)d(\\d+)\\) (\\w+) damage\\.$`).exec(said);
  if (m) return { ...base, lands: { feet: Number(m[1]), after: true }, act: { ...near(m[2]!), damage: [{ count: Number(m[3]), sides: Number(m[4]), plus: 0, kind: m[5] as never }] } };
  m = new RegExp(`^The ${IT} moves up to its Speed\\. At the end of this movement, the ${IT} creates an instantaneous shock wave in a (\\d+)-foot Emanation originating from itself\\. Creatures in that area lose Concentration and, if (\\w+) or smaller, have the Prone condition\\.$`).exec(said);
  if (m) return { ...base, part: 1, act: { ...near(m[1]!), damage: [], prone: { size: m[2]!.toLowerCase() as never }, breaks: true } };
  m = new RegExp(`^The ${IT} targets itself or one creature it can see within (\\d+) feet of itself\\. The target gains \\d+ \\((\\d+)d(\\d+)\\) Temporary Hit Points, and its AC increases by (\\d+) until the end of the ${IT}'s next turn\\.$`).exec(said);
  if (m) return { ...base, shields: { feet: Number(m[1]), gains: { count: Number(m[2]), sides: Number(m[3]) }, ac: Number(m[4]) } };
  // "each creature in a 10-foot Emanation originating from the solar at its destination space"
  m = new RegExp(`^The ${IT} teleports up to (\\d+) feet to an unoccupied space it can see\\. (.+)$`).exec(said);
  // "each creature in a 15-foot Emanation originating from the kraken while it is underwater", and off once it is done.
  const wet = new RegExp(`( originating from the ${IT}) while it is underwater\\.`);
  const flees = new RegExp(`^(.+ Failure: .+?\\.) The ${IT} then moves up to its Speed\\.$`);
  const act = asks({ name: raw.name, text: m ? m[2]!.replace(" at its destination space", "") : said.replace(flees, "$1").replace(wet, "$1.") });
  return act && { ...base, ...(m ? { lands: { feet: Number(m[1]) } } : {}), act, ...(wet.test(said) ? { wet: true as const } : {}), ...(flees.test(said) ? { flees: true as const } : {}) };
}

/** What their sheet says of it: how many uses, and each one the app plays. */
export function legendsIn(acts: readonly ActWords[] | undefined, asks: (act: ActWords) => Act | undefined): { uses: LegendUses; all: Legend[] } | undefined {
  const mine = (acts ?? []).filter((a) => a.legend);
  const uses = mine.flatMap((a) => legendUsesOf(a.name) ?? [])[0];
  const all = mine.flatMap((a) => (legendUsesOf(a.name) ? [] : (readLegend(a, asks) ?? [])));
  return uses && all.length > 0 ? { uses, all } : undefined;
}

/** Each way of taking one, as the line of it would keep it: one with this attack or that is two. */
export function waysOfLegend(l: Legend): Pick<LegendDone, "name" | "part" | "quiet" | "flees" | "lands" | "blow" | "spell" | "act" | "feeds">[] {
  const base = { name: l.name, ...(l.part ? { part: l.part } : {}), ...(l.quiet ? { quiet: true as const } : {}), ...(l.lands ? { lands: l.lands.feet } : {}) };
  if (l.blows) return l.blows.map((blow) => ({ ...base, blow }));
  if (l.casts) return [{ ...base, spell: l.casts.spell }];
  if (l.uses) return [{ ...base, act: l.uses.act, ...(l.uses.feeds ? { feeds: l.uses.feeds } : {}) }];
  return [{ ...base, ...(l.flees ? { flees: true as const } : {}), act: l.name }];
}

/** What the line of one says: "Legendary Action. Adult Red Dragon uses Pounce." */
export const legendSays = (who: string, name: string): string => `Legendary Action. ${who} uses ${name}.`;

interface Line {
  fight?: FightEvent;
  legend?: LegendDone;
}

/** Whether a line of a fight hands the turn on, or ends the fight. */
const passes = (f: FightEvent): boolean => f.type === "start" || f.type === "end" || f.type === "turn" || (f.type === "leave" && (f.over || f.next !== ""));

/**
 * The fight as one more line leaves it. For as long as somebody's Legendary Action is the last word they have the turn,
 * and `legend` keeps whose turn it came after: a line that hands the turn on ends that, as it ends anybody's turn.
 */
export function fightAfter(state: FightState | null, l: Line | null | undefined): FightState | null {
  if (!l) return state;
  let now = state;
  if (l.fight) {
    now = applyFight(now, l.fight);
    if (state?.legend && now && !passes(l.fight)) now = { ...now, turn: state.legend.personId, legend: state.legend };
  }
  return l.legend && now ? { ...now, turn: l.legend.personId, legend: l.legend } : now;
}

/** The fight that is on after these lines. */
export const fightIn = (lines: readonly (Line | null)[]): FightState | null => lines.reduce<FightState | null>(fightAfter, null);

/**
 * What they have taken: since their own last turn began, by name; and who has had one since the last turn passed.
 */
export function legendsTaken(lines: readonly (Line | null)[], personId: number): { names: string[]; now: boolean } {
  let names: string[] = [];
  let now = false;
  for (const l of lines) {
    const f = l?.fight;
    if (f && passes(f)) {
      now = false;
      // "The dragon regains all expended uses at the start of each of its turns": a turn that is passed over is one.
      if (f.type === "start" || f.type === "end" || ((f.type === "turn" || f.type === "leave") && (f.turn === personId || f.skipped.some((s) => s.personId === personId)))) names = [];
    }
    if (l?.legend?.personId === personId) {
      names = [...names, l.legend.name];
      now = true;
    }
  }
  return { names, now };
}
