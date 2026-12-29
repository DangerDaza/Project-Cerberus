// Updating Cerberus from its Settings page, as the screen is told about it.

/**
 * The mark of a Cerberus whose branch can be switched from a device that signed in. Before a phone moves
 * Cerberus to another branch, the server reads this file as that branch has it and looks for this name:
 * a branch without it could not be left again from the phone.
 */
export const SWITCH_FROM_AWAY = 1;

/**
 * The branches a player has a use for, with a name that says what each is. Every piece of work once had a
 * branch of its own, and a list of them all buries these. The list in Settings shows these alone, and the
 * rest behind a tick box. The first is the one that is played, and the one a version that cannot start is
 * left for.
 */
export const BRANCHES_IN_USE: readonly { name: string; label: string }[] = [{ name: "Graph-Database", label: "Main version" }];

/**
 * Branches nothing is added to any more, by a name that warns of it. They stay behind the tick box: the
 * worlds played since are not in them.
 */
const LEFT_BEHIND: readonly { name: string; label: string }[] = [{ name: "claude/step-7-new-front-end", label: "Old version, before the graph database" }];

/** A branch by the name a player knows it by, or its own name when it has no other. */
export function branchLabel(name: string): string {
  return [...BRANCHES_IN_USE, ...LEFT_BEHIND].find((b) => b.name === name)?.label ?? name;
}

/**
 * The branches to offer for a switch: those in use, in their own order. All of them when asked for, and
 * when this copy has none of those in use (a copy fetched from somewhere else).
 */
export function branchesOffered(all: string[], current: string, everything: boolean): string[] {
  const others = all.filter((b) => b !== current);
  const known = BRANCHES_IN_USE.map((b) => b.name).filter((n) => others.includes(n));
  return everything || !BRANCHES_IN_USE.some((b) => all.includes(b.name)) ? others : known;
}

/** What is known of a branch before switching to it. */
export interface BranchCheck {
  /** True when that branch's Cerberus can itself switch branches from a device that signed in. */
  back: boolean;
}

export interface UpdateView {
  /** False when this copy cannot update itself. `why` then says so in a sentence. */
  can: boolean;
  why: string;
  /** The branch in use. Empty when this copy stands on one fixed version and follows no branch. */
  branch: string;
  /** The version in use: its short number, when it was made (an ISO time) and its one line. */
  commit: string;
  when: string;
  subject: string;
  /** Every branch there is to switch to, the one in use first. */
  branches: string[];
  /** How many changes wait on the branch in use. Null until it has been looked for, or when it cannot be told. */
  behind: number | null;
  /** The one-line descriptions of the newest changes that wait, newest first. */
  news: string[];
  /** When updates were last looked for since Cerberus started, as an ISO time. */
  looked: string | null;
  /** Files of Cerberus's own that were changed on this PC. An update would write over them, so it refuses. */
  changed: string[];
  /** True when the code on this PC is newer than the Cerberus that is running: it has to start over. */
  waiting: boolean;
  /** True when Cerberus can start itself over (its own window). False in a console and a browser. */
  canRestart: boolean;
}
