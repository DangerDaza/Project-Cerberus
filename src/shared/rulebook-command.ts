// Command, held by the app (docs/rulebook.md R104). spells/spell-descriptions/command: "The target must succeed on a
// Wisdom saving throw or follow the command on its next turn." The word is chosen with the casting. Whoever fails
// the saving throw waits for their next turn with it, and that turn is held to the word: nothing of it is theirs to
// choose, and the move a word asks for is made by the app (src/server/rulebook/command.ts).
//
// Nothing here rolls a die or reads a story: it is the five words and what is said of each.

import type { Leaves } from "./rulebook-leaves.ts";

/** The book's five commands, in its own order. */
export const COMMANDS = ["Approach", "Drop", "Flee", "Grovel", "Halt"] as const;
/**
 * Two more that no caster says, which Confusion has a turn held to the same way (src/shared/rulebook-mind.ts): they
 * wander off, or strike at whoever is near.
 */
const MUDDLED = ["Wander", "Lash"] as const;
export type CommandWord = (typeof COMMANDS)[number] | (typeof MUDDLED)[number];

/** One of the five, however it was written; nothing for any other word. */
export const commandWord = (word: unknown): CommandWord | undefined => (typeof word === "string" ? [...COMMANDS, ...MUDDLED].find((c) => c.toLowerCase() === word.trim().toLowerCase()) : undefined);

/** Whether the word has them move, and whether they take the Dash action for it. */
export const COMMAND_MOVES: Readonly<Record<CommandWord, { moves: boolean; dash: boolean }>> = {
  Approach: { moves: true, dash: false },
  Drop: { moves: false, dash: false },
  Flee: { moves: true, dash: true },
  Grovel: { moves: false, dash: false },
  Halt: { moves: false, dash: false },
  Wander: { moves: true, dash: false },
  Lash: { moves: false, dash: false },
};

/** What the turn of someone who follows each word holds. */
const HOLDS: Readonly<Record<CommandWord, string>> = {
  Approach: "They move toward whoever commanded them by the shortest way, and the turn ends once they are within 5 feet.",
  Drop: "They drop whatever they are holding, and the turn ends.",
  Flee: "They spend the turn moving away from whoever commanded them by the fastest way they have.",
  Grovel: "They are Prone, and the turn ends.",
  Halt: "They do not move, and take no action or Bonus Action.",
  Wander: "They wander off as far as their feet take them, and take no action.",
  Lash: "They do not move, and strike once at somebody within their reach, whoever it is.",
};

/** What the turn holds for a word, or nothing for a word that is none of the five. */
export const commandHolds = (word: string | undefined): string => {
  const w = commandWord(word);
  return w ? HOLDS[w] : "";
};

/**
 * What a casting leaves on whoever fails the saving throw: the word waits for their next turn, and is on them for
 * that turn and no longer. Without a word it is the same, for the form to speak of before one is chosen.
 */
export function commandLeaves(word?: string): Leaves[] {
  const said = commandWord(word);
  const w = said ? { word: said } : {};
  return [{ what: "commanded", until: "their-start", ...w, after: [{ what: "commanded", until: "turn", ...w }] }];
}

/** What the form is told the app keeps of Command, before a word is chosen. */
export const COMMAND_KEEPS =
  "On a failed saving throw: the target follows the word on their next turn, and the app holds that turn to it. Nothing else fits in it but a Reaction. " +
  "Approach: they move up to the caster, and the turn ends. Drop: they drop what they hold, and the turn ends. " +
  "Flee: they spend the turn moving away with the Dash action. Grovel: they are Prone, and the turn ends. Halt: they do not move, and take no action or Bonus Action. " +
  "Whoever they move away from may make an Opportunity Attack. " +
  "The move goes through what is on its way: out of a spell's area they stand in, and into one whoever commanded them stands in, with the saving throw and the damage that asks.";

export const COMMAND = "Command";
/** The same for a turn something else holds: a suggestion, somebody who rules them, a panic, a muddle. */
const heldTo = (word: string | undefined): string => {
  const w = commandWord(word);
  if (w === "Approach") return "They go to whoever draws them by the shortest way, until they are within 5 feet.";
  return w === "Flee" ? "They go away from the caster as far as they can, with the Dash action." : w ? HOLDS[w] : "";
};
const BRIEF: Readonly<Record<CommandWord, string>> = { Approach: "goes to whoever draws them", Drop: "drops what they hold", Flee: "runs from the caster", Grovel: "lies down", Halt: "stands still", Wander: "wanders off", Lash: "strikes at whoever is near" };
/** The line that says what they did in such a turn. */
function ownWords(word: CommandWord, name: string, caster: string, how: Obeyed): string {
  const went = `${how.feet ?? 0} feet${COMMAND_MOVES[word].dash && how.dash !== false ? " with the Dash action" : ""}`;
  if (COMMAND_MOVES[word].moves && how.held) return `${name} ${how.held}, and goes nowhere.`;
  if (word === "Wander") return `${name} wanders off, ${went}.`;
  if (word === "Lash") return how.gone ? `${name} strikes about them, but nobody is within their reach.` : `${name} strikes at whoever is near.`;
  if (word === "Flee") return `${name} goes away from ${caster}, ${went}.`;
  if (word === "Approach") return how.gone ? `${name} has nobody to go to.` : how.beside ? `${name} is within 5 feet of ${caster} already.` : how.way ? `${name} moves toward ${caster}.` : `${name} moves up to ${caster}.`;
  return `${name} stands where they are, and does nothing this turn.`;
}

/** What lasts on them, in a sentence: `waits` while the turn it is for has not begun. */
export const commandWords = (who: string, word: string | undefined, waits: boolean, source = COMMAND): string => source !== COMMAND ? `${who} has this turn held to one thing. ${heldTo(word)}`.trim() : `${who} follows the command ${commandWord(word) ?? "given"} ${waits ? "on their next turn" : "this turn"}. ${commandHolds(word)}`.trim();

/** The same in a few words, for a card. */
export const commandShort = (word: string | undefined, waits: boolean, source = COMMAND): string => source !== COMMAND ? BRIEF[commandWord(word) ?? "Halt"] : `told to ${(commandWord(word) ?? "obey").toLowerCase()}${waits ? " next turn" : ""}`;

/**
 * What has somebody run, and names only the Dash action and the move: "takes the Dash action and moves away from you" (Fear),
 * "must take the Dash action and move away from you" (Eyebite). Their Bonus Action is still theirs (docs/rulebook.md R280).
 */
const RUNS: ReadonlySet<string> = new Set(["Fear", "Eyebite"]);
export const onlyRuns = (source: string): boolean => RUNS.has(source);

/** Why the turn of someone who follows a command does not hold what was asked of it. */
export const commandWhy = (source: string, word: string | undefined): string => source !== COMMAND ? `${source}: nothing else fits in this turn but ${onlyRuns(source) ? "a Bonus Action and " : ""}a Reaction. ${heldTo(word)}`.trim() : `${source}: they follow the command ${commandWord(word) ?? "given"} this turn, and nothing else fits in it but a Reaction. ${commandHolds(word)}`.trim();

/** The same for the screen, in a few words. */
export const commandLeft = (source: string, word: string | undefined): string => source !== COMMAND ? `${source}: ${BRIEF[commandWord(word) ?? "Halt"]}, and nothing else this turn${onlyRuns(source) ? " but a Bonus Action" : ""}` : `${source}: the command ${commandWord(word) ?? "given"}, and nothing else this turn`;

/** How the app made the move of someone who follows a command. */
export interface Obeyed {
  /** The feet they moved, when the word has them move and they could. */
  feet?: number;
  /** For Flee: whether the Dash action was theirs to take for it. Not said: it was. */
  dash?: boolean;
  /** Why they could not move, when the word has them move: "is held by ..." */
  held?: string;
  /** For Approach: they were within 5 feet of whoever commanded them already. */
  beside?: boolean;
  /** For Approach: whoever commanded them is no longer in the fight to go to. */
  gone?: boolean;
  /** For Approach: a spell's area lies on the way, and whether they arrive is told by the lines that follow. */
  way?: boolean;
  /** For Drop: what the app knows they let go of, as a sentence (docs/rulebook.md R280). */
  drops?: string;
}

/** The line that says a command was followed, as the story keeps it. */
export function obeyWords(word: CommandWord, name: string, caster: string, how: Obeyed = {}, source = COMMAND): string {
  if (source !== COMMAND || word === "Wander" || word === "Lash") return ownWords(word, name, caster, how);
  const head = `${name} follows ${caster}'s command`;
  switch (word) {
    case "Halt":
      return `${head} to halt: they do not move, and take no action or Bonus Action.`;
    case "Grovel":
      return `${head} to grovel: they are Prone, and the turn ends.`;
    case "Drop":
      return `${head} to drop what they hold: it is on the ground, and the turn ends.${how.drops ? ` ${how.drops}` : ""}`;
    case "Flee":
      if (how.held) return `${head} to flee, but ${how.held}. They do nothing else, and the turn ends.`;
      return `${head} to flee: they spend the turn moving away from ${caster} as fast as they can, ${how.feet ?? 0} feet${how.dash === false ? "" : " with the Dash action"}.`;
    case "Approach":
      if (how.gone) return `${head} to approach, but ${caster} is no longer there to go to. They do nothing else, and the turn ends.`;
      if (how.beside) return `${head} to approach: they are within 5 feet of ${caster} already, and the turn ends.`;
      if (how.held) return `${head} to approach, but ${how.held}. They do nothing else, and the turn ends.`;
      if (how.way) return `${head} to approach: they move toward ${caster} by the shortest way.`;
      return `${head} to approach: they move up to ${caster} by the shortest way, and the turn ends.`;
  }
}

/** Under an approach through a spell's area: they got there. */
export const arrivesWords = (name: string, caster: string): string => `${name} is within 5 feet of ${caster}, and the turn ends.`;

/** And when the way did not let them: the lines before say why. */
export const fallsShortWords = (name: string, caster: string): string => `${name} does not reach ${caster} this turn, and the turn ends.`;

/** What the screen says over the buttons in the turn of someone who follows a command. `own`: the player's own character. */
export function commandHint(word: string | undefined, name: string, own: boolean, obeyed: boolean, source = COMMAND): string {
  const w = commandWord(word);
  if (source !== COMMAND) return obeyed ? `${source}: that was this turn. End it.` : `${source} holds this turn. ${heldTo(word)} End the turn: the app does it.`;
  const who = own ? "You were" : `${name} was`;
  if (obeyed) return `${who} told to ${(w ?? "obey").toLowerCase()}, and did. End the turn.`;
  const moves = w ? COMMAND_MOVES[w].moves : false;
  return `${who} told to ${(w ?? "obey").toLowerCase()}. End the turn${moves ? ": the app makes the move" : ""}.`;
}
