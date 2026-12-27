// What a line of a fight leaves on somebody until a turn comes round: a condition, more Armor Class, an opening for the
// next attack. Nothing of it is kept anywhere else. It is read back from the lines, so Undo takes it back with them.

/** The rule book's conditions, by the key the app knows each by, and what is no condition but lasts all the same. */
export const GIVEN_CONDITIONS = ["blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "poisoned", "prone", "restrained", "stunned", "unconscious"] as const;
export const GIVEN_IDS = [
  ...GIVEN_CONDITIONS,
  /** Armor Class and Speed, by an amount. */
  "ac",
  "speed",
  /** Their attack rolls against anyone but whoever did it have Disadvantage. */
  "goaded",
  /** The next attack roll against them by anyone but whoever did it has Advantage. */
  "open",
  /** The next attack roll against them by whoever did it has Advantage. */
  "feinted",
  /** Their next melee attack that hits deals more. */
  "more",
  /** Their next attack roll has Disadvantage, or Advantage. */
  "hindered",
  "helped",
  /** They can take no Reaction. */
  "no-reaction",
  /** All their attack rolls have Advantage, and all their saving throws. */
  "bold",
  "blessed",
  /** All attack rolls against them by whoever did it have Advantage. */
  "sworn",
  /** Their next saving throw against a spell of whoever did it has Disadvantage. */
  "cursed",
] as const;
export type GivenId = (typeof GIVEN_IDS)[number];
export type GivenCondition = (typeof GIVEN_CONDITIONS)[number];

/**
 * When it ends:
 * - turn: with the turn it is given in.
 * - start, end: as the next turn of whoever did it begins, or ends.
 * - their-start, their-end: as the next turn of whoever has it begins, or ends.
 * - fight: with the fight.
 */
export const UNTILS = ["turn", "start", "end", "their-start", "their-end", "fight"] as const;
export type Until = (typeof UNTILS)[number];

/** One thing given, as the line keeps it. */
export interface Given {
  what: GivenId;
  personId: number;
  who: string;
  by: number;
  /** The name of what gave it, for the reason beside a roll. */
  source: string;
  until: Until;
  amount?: number;
  /** Dice the attack it waits for deals besides on a hit, thrown when it hits. */
  dice?: { count: number; sides: number; plus: number };
}

interface Kept extends Given {
  /** For what ends with a turn: that turn has begun. */
  begun: boolean;
}

export interface LastingLine {
  gives?: readonly Given[];
  fight?: { type: string; turn?: number; next?: string; over?: boolean };
  attack?: { personId?: number; targetId?: number; how?: string; hit?: boolean };
  cast?: { personId: number; results: readonly { targetId: number; attack?: unknown; save?: unknown }[] };
}

/** Everything given in a fight that still lasts, the oldest first. */
export function lastingOf(lines: readonly (LastingLine | null)[]): Given[] {
  let on: Kept[] = [];
  let turn: number | undefined;
  // Without a fight there are no turns for anything to end with: what a line did there is for the story to tell.
  let fighting = false;
  for (const l of lines) {
    if (!l) continue;
    const f = l.fight;
    if (f?.type === "start" || f?.type === "end" || (f?.type === "leave" && f.over)) on = [];
    if (f?.type === "start") fighting = true;
    if (f?.type === "end" || (f?.type === "leave" && f.over)) fighting = false;
    if (f?.turn !== undefined && (f.type === "start" || f.type === "turn" || (f.type === "leave" && f.next !== ""))) {
      turn = f.turn;
      on = on.filter((g) => {
        const whose = g.until === "their-start" || g.until === "their-end" ? g.personId : g.by;
        // Whoever is Prone gets up as their own turn begins, as the app has everyone do.
        if (g.what === "prone" && g.personId === turn) return false;
        if (g.until === "fight") return true;
        if (g.until === "turn") return false;
        if (g.until === "start" || g.until === "their-start") return whose !== turn;
        if (g.begun) return false;
        if (whose === turn) g.begun = true;
        return true;
      });
    }
    // An attack roll uses up what was waiting for it.
    const by = l.attack?.personId ?? l.cast?.personId;
    const struck = l.attack ? [l.attack.targetId] : (l.cast?.results ?? []).filter((r) => r.attack).map((r) => r.targetId);
    if (by !== undefined && struck.length > 0) {
      on = on.filter((g) => {
        if (g.what === "hindered" || g.what === "helped") return g.personId !== by;
        if (g.what === "more") return !(g.personId === by && l.attack?.how === "melee" && l.attack.hit);
        if (g.what === "feinted") return !(g.by === by && struck.includes(g.personId));
        if (g.what === "open") return !(g.by !== by && struck.includes(g.personId));
        return true;
      });
    }
    if (l.cast) on = on.filter((g) => !(g.what === "cursed" && g.by === l.cast!.personId && l.cast!.results.some((r) => r.targetId === g.personId && r.save)));
    // The same thing given again by the same person takes the place of the first.
    if (fighting) for (const g of l.gives ?? []) on = [...on.filter((x) => !(x.what === g.what && x.personId === g.personId && x.by === g.by)), { ...g, begun: false }];
  }
  return on.map(({ begun: _begun, ...g }) => g);
}

/** What of it an attack roll gains or loses, each with why. */
export function lastingLean(on: readonly Given[], by: number, target: number, targetName: string): { better: string[]; worse: string[] } {
  const better: string[] = [];
  const worse: string[] = [];
  for (const g of on) {
    if (g.what === "helped" && g.personId === by) better.push(`${g.source}: Advantage.`);
    if (g.what === "open" && g.personId === target && g.by !== by) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "bold" && g.personId === by) better.push(`${g.source}: Advantage.`);
    if (g.what === "sworn" && g.personId === target && g.by === by) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "feinted" && g.personId === target && g.by === by) better.push(`${g.source}: Advantage against ${targetName}.`);
    if (g.what === "hindered" && g.personId === by) worse.push(`${g.source}: Disadvantage.`);
    if (g.what === "goaded" && g.personId === by && g.by !== target) worse.push(`${g.source}: Disadvantage against anyone but whoever goaded them.`);
  }
  return { better, worse };
}

/** What of it helps or hinders someone's saving throws, each with why. `caster`: whose spell it is against, when it is one. */
export const lastingSaves = (on: readonly Given[], personId: number, caster?: number): { better: string[]; worse: string[] } => ({
  better: on.filter((g) => g.what === "blessed" && g.personId === personId).map((g) => `${g.source}: Advantage.`),
  worse: on.filter((g) => g.what === "cursed" && g.personId === personId && g.by === caster).map((g) => `${g.source}: Disadvantage.`),
});

/** The conditions someone has from it. */
export const lastingConditions = (on: readonly Given[], personId: number): GivenCondition[] => [
  ...new Set(on.filter((g) => g.personId === personId).flatMap((g) => GIVEN_CONDITIONS.filter((c) => c === g.what))),
];
/** How much more, or less, Armor Class or Speed someone has from it. */
export const lastingAmount = (on: readonly Given[], personId: number, what: "ac" | "speed"): number => on.filter((g) => g.what === what && g.personId === personId).reduce((n, g) => n + (g.amount ?? 0), 0);

const WORDS: Readonly<Record<Exclude<GivenId, GivenCondition>, (g: Given) => string>> = {
  ac: (g) => `${g.who} has ${g.amount} more Armor Class`,
  speed: (g) => ((g.amount ?? 0) < 0 ? `${g.who} has ${-(g.amount ?? 0)} feet less Speed` : `${g.who} has ${g.amount} feet more Speed`),
  goaded: (g) => `${g.who} has Disadvantage on attacks against anyone but whoever goaded them`,
  open: (g) => `the next attack by somebody else against ${g.who} has Advantage`,
  feinted: (g) => `the next attack against ${g.who} by whoever feinted has Advantage`,
  more: (g) => `${g.who}'s next melee attack that hits deals more damage`,
  hindered: (g) => `${g.who}'s next attack has Disadvantage`,
  helped: (g) => `${g.who}'s next attack has Advantage`,
  "no-reaction": (g) => `${g.who} can take no Reaction`,
  bold: (g) => `${g.who} has Advantage on attacks`,
  blessed: (g) => `${g.who} has Advantage on saving throws`,
  cursed: (g) => `${g.who}'s next saving throw against a spell of whoever did it has Disadvantage`,
  sworn: (g) => `whoever swore it has Advantage on attacks against ${g.who}`,
};
const UNTIL_WORDS: Readonly<Record<Until, string>> = {
  turn: "until this turn ends",
  start: "until the next turn of whoever did it begins",
  end: "until the next turn of whoever did it ends",
  "their-start": "until their next turn begins",
  "their-end": "until their next turn ends",
  fight: "while the fight lasts",
};
/** One thing given, as a sentence for the player's screen. */
export function givenWords(g: Given): string {
  const condition = GIVEN_CONDITIONS.find((c) => c === g.what);
  const what = condition ? `${g.who} is ${condition[0]!.toUpperCase()}${condition.slice(1)}` : WORDS[g.what as Exclude<GivenId, GivenCondition>](g);
  const s = `${what} ${condition === "prone" ? "until their next turn begins" : UNTIL_WORDS[g.until]}.`;
  return s[0]!.toUpperCase() + s.slice(1);
}
