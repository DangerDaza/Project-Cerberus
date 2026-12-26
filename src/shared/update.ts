// Updating Cerberus from its Settings page, as the screen is told about it.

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
