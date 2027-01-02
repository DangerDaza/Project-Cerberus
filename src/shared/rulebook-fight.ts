// Playing by the rule book, the Full way: a fight. The rules, with no screen
// and no server in them.
//
// "The game organizes combat into a cycle of rounds and turns. A round
// represents about 6 seconds in the game world. During a round, each
// participant in a battle takes a turn. The order of turns is determined at
// the beginning of combat when everyone rolls Initiative."
// (playing-the-game/combat/the-order-of-combat)
//
// As with Hit Points, nothing about a fight is stored beside the story. Each
// thing that happens (it begins, the turn passes, someone joins or is out of
// it, it ends) is one dice line, and whose turn it is now is read back from
// those lines in order. Undo takes the newest line off and the fight stands
// as it did before it.

import { ATTACK_EFFECTS } from "./rulebook-attack.ts";
import { featureOf, hasFeature, withLuck } from "./rulebook-features.ts";
import type { LegendDone } from "./rulebook-legends.ts";
import type { LightPick } from "./rulebook-lit.ts";
import { BOOK_EFFECTS, bookCondition, type RollMode } from "./rulebook-play.ts";

/** Which side someone fights on, seen from the player's own character. */
export type Side = "with" | "against";

export const SIDES: readonly { id: Side; label: string }[] = [
  { id: "with", label: "With you" },
  { id: "against", label: "Against you" },
];

/** The most people one fight holds. */
export const FIGHTERS_MOST = 24;

/** One person in a fight, with the Initiative they rolled. */
export interface Fighter {
  personId: number;
  /** Their name when they rolled. */
  name: string;
  side: Side;
  /** Whether they are the player's own character. */
  own: boolean;
  /** The d20s thrown, in order: two with Advantage or Disadvantage. */
  dice: number[];
  mode: RollMode;
  /** The Initiative bonus on their sheet. */
  bonus: number;
  /** What Exhaustion took off. 0 or more. */
  penalty: number;
  /** Their Initiative: "A combatant's check total is called their Initiative count". */
  total: number;
  surprised: boolean;
  /** They have a second turn in the first round, at 10 less: a Thief's Reflexes. */
  twice?: true;
  /** They act in this person's turn and have none of their own, unless that person is kept from acting: a companion. */
  of?: number;
  /** They rolled nothing and act on their own turn, right after this person's: a spirit a spell called, or the other half of an ooze. */
  after?: number;
  /** They came apart from whoever they act after. */
  half?: true;
  /** Each thing that changed the roll, in plain words, for the screen. */
  because: string[];
}

// ---- rolling Initiative --------------------------------------------------------------------

export interface InitiativePlan {
  bonus: number;
  penalty: number;
  mode: RollMode;
  because: string[];
  /** Luck: a 1 on the d20 is rolled again. */
  lucky: boolean;
}

/**
 * The Initiative roll for one person: "they make a Dexterity check that
 * determines their place in the Initiative order"
 * (playing-the-game/combat/the-order-of-combat/initiative). `bonus` is the
 * Initiative bonus on their sheet, which is their Dexterity modifier unless
 * the sheet or a stat block says more.
 *
 * - Surprised: "that combatant has Disadvantage on their Initiative roll".
 * - Incapacitated: "If you're Incapacitated when you roll Initiative, you have
 *   Disadvantage on the roll" (rules-glossary/rules-definitions/incapacitated-condition).
 *   Paralyzed, Petrified, Stunned and Unconscious each say "You have the
 *   Incapacitated condition", so they count too.
 * - Invisible: "If you're Invisible when you roll Initiative, you have
 *   Advantage on the roll" (rules-glossary/rules-definitions/invisible-condition).
 * - It is an ability check, so whatever a condition does to every ability
 *   check counts: Poisoned's Disadvantage, Frightened's (what they fear is
 *   taken to be in sight when a fight starts), and Exhaustion's 2 off the
 *   roll for each level.
 */
export function planInitiative(
  bonus: number,
  conditionNames: readonly string[],
  opts: { surprised: boolean; features?: readonly string[]; /** What else gives it Advantage, each with why. */ better?: readonly string[]; /** Armour worn without training, in words (rulebook-armor.ts). */ untrained?: string },
): InitiativePlan {
  const because: string[] = [...(opts.better ?? [])];
  let better = because.length > 0;
  // "you have Advantage on Initiative rolls": the Barbarian's Feral Instinct and the Champion's Remarkable Athlete.
  for (const id of ["feral-instinct", "remarkable-athlete"] as const) {
    if (!hasFeature(opts.features, id)) continue;
    better = true;
    because.push(`${featureOf(id)?.name}: Advantage on Initiative.`);
  }
  let worse = false;
  let penalty = 0;
  let helpless = false;
  if (opts.surprised) {
    worse = true;
    because.push("Surprised: Disadvantage.");
  }
  // Initiative is a Dexterity check: armour worn without training gives it Disadvantage (src/shared/rulebook-armor.ts).
  if (opts.untrained) {
    worse = true;
    because.push(`${opts.untrained}: Disadvantage on every roll made with Strength or Dexterity.`);
  }
  for (const name of conditionNames) {
    const found = bookCondition(name);
    if (!found) continue;
    const check = BOOK_EFFECTS[found.key] ?? {};
    const shown = name.trim();
    if (found.key === "invisible") {
      better = true;
      because.push(`${shown}: Advantage on Initiative.`);
    }
    if (ATTACK_EFFECTS[found.key]?.noAction && !helpless) {
      // Counted once, however many conditions leave them Incapacitated.
      helpless = true;
      worse = true;
      because.push(`${shown}: they are Incapacitated, so Disadvantage on Initiative.`);
    }
    if (check.checks === "disadvantage" || check.checks === "disadvantage-in-sight") {
      worse = true;
      because.push(`${shown}: Disadvantage on ability checks.`);
    }
    if (check.offPerLevel) {
      penalty += check.offPerLevel * found.level;
      because.push(`${shown}: ${check.offPerLevel * found.level} off the roll.`);
    }
  }
  const mode: RollMode = better && worse ? "normal" : better ? "advantage" : worse ? "disadvantage" : "normal";
  if (better && worse) because.push("Advantage and Disadvantage cancel: one die.");
  return { bonus, penalty, mode, because, lucky: hasFeature(opts.features, "luck") };
}

/** Throw the dice an Initiative plan calls for. `d20` is handed in, so the server's die is the only one thrown. */
export function throwInitiative(plan: InitiativePlan, d20: () => number): { dice: number[]; used: number; total: number; notes: string[] } {
  const notes: string[] = [];
  const die = withLuck(d20, plan.lucky, notes);
  const dice = plan.mode === "normal" ? [die()] : [die(), die()];
  const used = plan.mode === "advantage" ? Math.max(...dice) : plan.mode === "disadvantage" ? Math.min(...dice) : dice[0]!;
  return { dice, used, total: used + plan.bonus - plan.penalty, notes };
}

/**
 * "The GM ranks the combatants, from highest to lowest Initiative. This is the
 * order in which they act during each round."
 *
 * On a tie the book has people decide ("the GM decides the order among tied
 * monsters, and the players decide the order among tied characters"). Here
 * the app is the one who decides, the same way every time: the higher
 * Initiative bonus goes first, then the player's own character, then the
 * order they were named in.
 */
export function orderFighters(list: readonly Fighter[]): Fighter[] {
  const led = (f: Fighter): boolean => f.of !== undefined && list.some((x) => x.personId === f.of);
  // A companion stands right after whoever it belongs to, whatever the numbers say.
  const next = (f: Fighter): boolean => f.after !== undefined && list.some((x) => x.personId === f.after);
  return ranked(list.filter((f) => !led(f) && !next(f))).flatMap((f) => [f, ...list.filter((x) => led(x) && x.of === f.personId), ...list.filter((x) => next(x) && x.after === f.personId)]);
}

function ranked(list: readonly Fighter[]): Fighter[] {
  return list
    .map((f, i) => ({ f, i }))
    .sort((a, b) => b.f.total - a.f.total || b.f.bonus - a.f.bonus || Number(b.f.own) - Number(a.f.own) || a.i - b.i)
    .map((x) => x.f);
}

// ---- what happens in a fight ---------------------------------------------------------------

/** Why someone in the order takes no turn. */
export type NoTurn = "dead" | "down" | "gone";

export interface Skipped {
  personId: number;
  who: string;
  why: NoTurn;
}

/** One thing that happened in a fight, kept with the dice line that says it. */
export type FightEvent =
  /** It begins: everyone has rolled, and the first turn is `turn`'s. */
  | {
      type: "start";
      fighters: Fighter[];
      turn: number;
      skipped: Skipped[];
      /** Set when the narrator called it: the number of the call it answers. */
      called?: number;
      /** What the narrator said it is: "an ambush at the ford". */
      why?: string;
      /** It is fought in the lair of whoever in it has one (docs/rulebook.md R251). */
      lair?: true;
    }
  /** The turn passes to `turn`, for the second time this round when `again`. `fresh` when that began a new round. `note` says why the one before did nothing, when the app played them. */
  | { type: "turn"; turn: number; who: string; round: number; fresh: boolean; skipped: Skipped[]; note: string; again?: true; /** The companions of whoever had the turn before that were told nothing in it: they do no more than guard themselves. */ guards?: { personId: number; who: string }[]; /** What getting up from the ground takes, in feet, for whoever goes by wings: half of what they have on their feet, and not of what they fly (docs/rulebook.md R236). */ rises?: { personId: number; feet: number }[] }
  /** Someone joins a fight that is on, with their own roll. */
  | { type: "join"; fighter: Fighter }
  /** Someone is out of it: fled, yielded, taken away. `turn` and `round` are how it stands afterwards; `over` when that left nobody to fight, `ran` when they turned their back and ran. */
  | { type: "leave"; personId: number; who: string; turn: number; round: number; fresh: boolean; next: string; skipped: Skipped[]; over: boolean; again?: true; ran?: true }
  /** Someone in it is on the other side from now on: they were set down wrong, or they turned. */
  | { type: "side"; personId: number; who: string; side: Side }
  /** It is over. `summary` stands for the whole fight from then on: the narrator is given it in place of every line since the start. */
  | { type: "end"; outcome?: Outcome; summary?: string };

/** How a fight came out, seen from the player's side. */
export type Outcome = "won" | "lost" | "fled" | "talked" | "stopped";

export const OUTCOMES: readonly { id: Outcome; label: string }[] = [
  { id: "won", label: "We won" },
  { id: "lost", label: "We lost" },
  { id: "fled", label: "We got away" },
  { id: "talked", label: "We talked it down" },
  { id: "stopped", label: "It just stopped" },
];

/** Something said in the middle of a fight: the player's one line, and what those beside them answered. */
export interface FightTalk {
  who: string;
  you: string;
  answers: FightAnswer[];
}

export interface FightAnswer {
  personId: number;
  who: string;
  says: string;
  /** Whom they will go for from now on, because they were told to and agreed. */
  targetId?: number;
}

/** The most letters one line of the player's may have in a fight. */
export const TALK_MOST = 160;

/** A fight as it stands. */
export interface FightState {
  round: number;
  /** Whose turn it is: a person's id. */
  turn: number;
  /** It is their second turn of the first round: a Thief's Reflexes. */
  again?: true;
  /** They have it for a Legendary Action alone, which comes after somebody else's turn (src/shared/rulebook-legends.ts). */
  legend?: LegendDone;
  /** Everyone in it, in the order they act. */
  fighters: Fighter[];
  /** It is fought in the lair of whoever in it has one. */
  lair?: true;
}

const lairOf = (s: FightState): { lair?: true } => (s.lair ? { lair: true } : {});

/** What one event does to a fight. Pure, so a story's lines can be replayed in order. */
export function applyFight(state: FightState | null, e: FightEvent): FightState | null {
  switch (e.type) {
    case "start":
      return { round: 1, turn: e.turn, fighters: e.fighters, ...(e.lair ? { lair: true as const } : {}) };
    case "turn":
      return state ? { round: e.round, turn: e.turn, ...(e.again ? { again: true as const } : {}), ...lairOf(state), fighters: state.fighters } : null;
    case "join":
      return state ? { ...state, fighters: orderFighters([...state.fighters.filter((f) => f.personId !== e.fighter.personId), e.fighter]) } : null;
    case "leave":
      if (!state || e.over) return null;
      return { round: e.round, turn: e.turn, ...(e.again ? { again: true as const } : {}), ...lairOf(state), fighters: state.fighters.filter((f) => f.personId !== e.personId && f.of !== e.personId) };
    case "side":
      return state ? { ...state, fighters: state.fighters.map((f) => (f.personId === e.personId || f.of === e.personId ? { ...f, side: e.side } : f)) } : null;
    case "end":
      return null;
  }
}

/**
 * Reads the lines of a story in order and answers, for one that begins a turn, everyone whose turn begins: whoever has
 * it, and the companions who act in it. Nothing for any other line.
 */
export function turnTakers(): (f: { type: string; turn?: number; next?: string; over?: boolean; personId?: number; fighters?: readonly Pick<Fighter, "personId" | "of">[]; fighter?: Pick<Fighter, "personId" | "of"> } | undefined) => number[] {
  const of = new Map<number, number>();
  return (f) => {
    if (!f) return [];
    if (f.type === "start" || f.type === "end" || f.over) of.clear();
    for (const x of [...(f.fighters ?? []), ...(f.fighter ? [f.fighter] : [])]) if (x.of !== undefined) of.set(x.personId, x.of);
    if (f.type === "leave") for (const [who, whose] of of) if (who === f.personId || whose === f.personId) of.delete(who);
    if (f.turn === undefined || !(f.type === "start" || f.type === "turn" || (f.type === "leave" && f.next !== ""))) return [];
    return [f.turn, ...[...of].flatMap(([who, whose]) => (whose === f.turn ? [who] : []))];
  };
}

/** The companions who act in someone's turn. */
export const ledBy = (state: Pick<FightState, "fighters">, personId: number): Fighter[] => state.fighters.filter((f) => f.of === personId);

/** The side each person was last on, in the order the fights were fought. The player's own character is left out: they are always on their own. */
export function sidesTaken(events: readonly FightEvent[]): Record<number, Side> {
  const out: Record<number, Side> = {};
  for (const e of events) {
    const joined = e.type === "start" ? e.fighters : e.type === "join" ? [e.fighter] : [];
    for (const f of joined) if (!f.own) out[f.personId] = f.side;
    if (e.type === "side") out[e.personId] = e.side;
  }
  return out;
}

/**
 * The side someone is put on before the player has said: the one they last
 * fought on, else against for an opponent out of the rule book (a sheet with
 * a Challenge Rating), else beside the player for someone made as a character,
 * with a class. Nothing is known of anyone else: they are on no side until the
 * player says, for a friend taken for an enemy is struck at.
 */
export function sideGuess(sheet: { challenge?: unknown; character?: unknown } | undefined, last: Side | undefined): Side | undefined {
  if (last) return last;
  if (sheet?.challenge) return "against";
  return sheet?.character ? "with" : undefined;
}

/** The fight a story's events leave on, or null when none is. */
export function fightOf(events: readonly FightEvent[]): FightState | null {
  let state: FightState | null = null;
  for (const e of events) state = applyFight(state, e);
  return state;
}

/**
 * Who takes the next turn. "Each participant in the battle takes a turn in
 * Initiative order. When everyone involved in the combat has had a turn, the
 * round ends." Going past the end of the order begins a new round.
 *
 * `noTurn` says why someone takes none: the dead, those who are down and not
 * making Death Saving Throws, and those no longer in the scene are passed
 * over, and named. Someone dying is not passed over: "Whenever you start your
 * turn with 0 Hit Points, you must make a Death Saving Throw"
 * (playing-the-game/damage-and-healing/dropping-to-0-hit-points/death-saving-throws).
 *
 * `from` is the place in the order of whoever had the turn, or -1 as a fight
 * begins. The answer is undefined when nobody in the order can take a turn.
 */
export function nextUp(
  fighters: readonly Fighter[],
  from: number,
  round: number,
  /** "led": they act in somebody else's turn, and are passed over without a word. */
  noTurn: (personId: number) => NoTurn | "led" | "",
  again = false,
): { turn: number; who: string; round: number; fresh: boolean; skipped: Skipped[]; again?: true } | undefined {
  const now = turnsOf(fighters, round);
  const at = from < 0 ? -1 : now.findIndex((t) => t.f === fighters[from] && t.again === again);
  const rest = now.slice(at + 1).map((t) => ({ ...t, fresh: false }));
  const next = from < 0 ? [] : turnsOf(fighters, round + 1).map((t) => ({ ...t, fresh: true }));
  const skipped: Skipped[] = [];
  for (const t of [...rest, ...next]) {
    const why = noTurn(t.f.personId);
    if (why === "") return { turn: t.f.personId, who: t.f.name, round: t.fresh ? round + 1 : round, fresh: t.fresh, skipped, ...(t.again ? { again: true as const } : {}) };
    if (why !== "led" && !skipped.some((s) => s.personId === t.f.personId)) skipped.push({ personId: t.f.personId, who: t.f.name, why });
  }
  return undefined;
}

/**
 * The turns of one round, in order. In the first, a Thief's Reflexes give a
 * second: "You take your first turn at your normal Initiative and your second
 * turn at your Initiative minus 10."
 */
function turnsOf(fighters: readonly Fighter[], round: number): { f: Fighter; again: boolean }[] {
  const out = fighters.map((f) => ({ f, again: false, at: f.total }));
  if (round === 1) {
    for (const f of fighters.filter((x) => x.twice)) {
      const later = out.findIndex((t) => t.at < f.total - 10);
      out.splice(later < 0 ? out.length : later, 0, { f, again: true, at: f.total - 10 });
    }
  }
  return out.map(({ f, again }) => ({ f, again }));
}

/**
 * Whom someone the app plays goes for: whoever they agreed to go for when the
 * player told them to (`told`), else whoever on the other side struck at
 * them last, if that one is still standing, and otherwise the first of the
 * other side in the order who is. Undefined when nobody on the other side
 * stands. A simple rule on purpose: it is the same every time and can be
 * said in a sentence, and the player can always make the attack themselves.
 */
export function pickTarget(state: FightState, personId: number, standing: (personId: number) => boolean, lastStruckBy: number | null, told: number | null = null): Fighter | undefined {
  const me = state.fighters.find((f) => f.personId === personId);
  if (!me) return undefined;
  const others = state.fighters.filter((f) => f.side !== me.side && standing(f.personId));
  return others.find((f) => f.personId === told) ?? others.find((f) => f.personId === lastStruckBy) ?? others[0];
}

// ---- in words ------------------------------------------------------------------------------

export const turnOf = (name: string): string => `It is ${name}'s turn.`;

const SKIPPED: Record<NoTurn, string> = {
  dead: "is dead and takes no turn",
  down: "is down and takes no turn",
  gone: "is no longer here and takes no turn",
};

export const skippedWords = (list: readonly Skipped[]): string => list.map((s) => `${s.who} ${SKIPPED[s.why]}.`).join(" ");

const join = (...parts: string[]): string => parts.filter((p) => p !== "").join(" ");

/**
 * The line that goes into the story, and to the narrator. It names the order
 * and whose turn it is and holds no number but the round: the Initiative
 * each rolled is for the player, beside the line.
 */
export function fightLine(e: FightEvent): string {
  switch (e.type) {
    case "start": {
      const first = e.fighters.find((f) => f.personId === e.turn);
      return join(`A fight begins. They act in this order: ${e.fighters.map((f) => f.name).join(", then ")}.`, skippedWords(e.skipped), `Round 1. ${turnOf(first?.name ?? "nobody")}`);
    }
    case "turn":
      return join(e.note, ...(e.guards ?? []).map((g) => `${g.who} does no more than guard themselves.`), skippedWords(e.skipped), e.fresh ? `Round ${e.round} begins.` : "", e.again ? `${e.who} is quick enough to act a second time this round.` : "", turnOf(e.who));
    case "join":
      return `${e.fighter.name} joins the fight.`;
    case "leave":
      if (e.over) return `${e.who} is out of the fight. The fight is over.`;
      return join(`${e.who} is out of the fight.`, skippedWords(e.skipped), e.fresh ? `Round ${e.round} begins.` : "", e.next ? turnOf(e.next) : "");
    case "side":
      return e.side === "with" ? `${e.who} fights beside the player's character from here on.` : `${e.who} fights against the player's character from here on.`;
    case "end":
      return e.summary?.trim() || "The fight is over.";
  }
}

/** One person's Initiative roll with its numbers: "Sarah: d20 12 + 3 = 15". */
export function initiativeNumbers(f: Fighter): string {
  if (f.of !== undefined && f.dice.length === 0) return `${f.name}: none of their own`;
  if (f.after !== undefined && f.dice.length === 0) return `${f.name}: ${f.total}, as ${f.half ? "what it came apart from" : "whoever called it"}`;
  const used = f.mode === "advantage" ? Math.max(...f.dice) : f.mode === "disadvantage" ? Math.min(...f.dice) : (f.dice[0] ?? 0);
  const two = f.dice.length === 2 ? ` (the ${f.mode === "advantage" ? "higher" : "lower"} of ${f.dice[0]} and ${f.dice[1]})` : "";
  const net = f.bonus - f.penalty;
  const sign = net < 0 ? `- ${-net}` : `+ ${net}`;
  return `${f.name}: d20 ${used}${two} ${sign} = ${f.total}`;
}

/** The numbers beside a fight's line, for the player only. Empty when the line has none. */
export function fightNumbers(e: FightEvent): string {
  if (e.type === "start") return `Initiative. ${e.fighters.map(initiativeNumbers).join("; ")}.`;
  if (e.type === "join") return `Initiative. ${initiativeNumbers(e.fighter)}.`;
  return "";
}

/** Every reason an Initiative roll was moved, for the player only. */
export function fightBecause(e: FightEvent): string[] {
  const of = (f: Fighter): string[] => f.because.map((b) => `${f.name}: ${b}`);
  if (e.type === "start") return e.fighters.flatMap(of);
  if (e.type === "join") return of(e.fighter);
  return [];
}

/**
 * What the narrator is told before a reply while a fight is on: the round,
 * the order, whose turn it is. No Initiative numbers and nothing of Hit
 * Points; who is hurt is said by its own block.
 */
export function fightBlock(state: FightState): string {
  const now = state.fighters.find((f) => f.personId === state.turn);
  const order = state.fighters.map((f) => (f.of === undefined ? f.name : `${f.name} (in the same turn as ${state.fighters.find((x) => x.personId === f.of)?.name ?? "their own"})`)).join(", then ");
  // Who stands with whom, so that a companion is not written as an enemy.
  const own = state.fighters.find((f) => f.own);
  const beside = state.fighters.filter((f) => f.side === "with" && !f.own).map((f) => f.name);
  const against = state.fighters.filter((f) => f.side === "against").map((f) => f.name);
  const sides = own && against.length > 0 ? ` ${beside.length > 0 ? `${beside.join(" and ")} ${beside.length > 1 ? "fight" : "fights"} beside ${own.name}, against` : `${own.name} fights alone against`} ${against.join(" and ")}.` : "";
  return `<fight>\nA fight is on, round ${state.round}. They act in this order, one turn each in a round: ${order}. ${now ? `It is ${now.name}'s turn now.` : ""}${sides}\n</fight>`;
}

// ---- what the screen asks for --------------------------------------------------------------

export interface FighterInput {
  personId: number;
  side: Side;
  surprised: boolean;
}

export type FightRequest =
  /** `ground`: the ready-made map it is fought on (rulebook-grounds.ts). Left out or "none": on no map. `light`: how light it is there (rulebook-lit.ts), when it is not as the story has it. */
  | { do: "start"; fighters: FighterInput[]; ground?: string; light?: LightPick; lair?: true }
  /** The fight that is on goes onto a map, onto another, or on without one ("none"). */
  | { do: "map"; ground: string }
  /** How light it is where they fight. */
  | { do: "light"; light: LightPick }
  /** The turn passes to the next in the order. `personId`, here and in "play", is whose turn the screen takes it to be: refused when it has moved on since. */
  | { do: "next"; personId?: number }
  /** The app plays the turn of whoever has it (never the player's own character), then passes it on. */
  | { do: "play"; personId?: number }
  | { do: "join"; fighter: FighterInput }
  | { do: "leave"; personId: number }
  /** Someone in the fight is on the other side from now on. */
  | { do: "side"; personId: number; side: Side }
  | { do: "end" };

// ---- a fight that has been told in short ---------------------------------------------------

/** One line of a story, as far as folding a fight needs it. */
export interface FightLineOf {
  /** A new scene begins here. */
  scene: boolean;
  /** Null for anything but a dice line. */
  dice: { fight?: FightEvent } | null;
}

/**
 * The fights in a story that ended with a summary. From then on the summary
 * stands for the fight: `hidden` holds every dice line it stands for, and
 * `blows` the same lines by the line the summary is on, for whoever wants to
 * read them. A fight that is still on, or that ended without one, hides nothing.
 */
export function foldFights<T>(lines: readonly T[], read: (line: T) => FightLineOf): { hidden: Set<T>; blows: Map<T, T[]> } {
  const hidden = new Set<T>();
  const blows = new Map<T, T[]>();
  let open: T[] | null = null;
  for (const line of lines) {
    const { scene, dice } = read(line);
    if (scene) open = null;
    const fight = dice?.fight;
    if (fight?.type === "start") open = [];
    if (!dice || !open) continue;
    if (fight?.type === "end") {
      if (fight.summary) {
        for (const l of open) hidden.add(l);
        blows.set(line, open);
      }
      open = null;
      continue;
    }
    open.push(line);
    if (fight?.type === "leave" && fight.over) open = null;
  }
  return { hidden, blows };
}

/** What was said in a fight, as one line of the story. */
export const talkLine = (t: FightTalk): string => [`${t.who}: "${t.you}"`, ...t.answers.map((a) => `${a.who}: "${a.says}"`)].join(" ");
