// Where the app window keeps things on this PC.

import { join, resolve } from "node:path";

export interface Places {
  /** The folder the code is in. */
  root: string;
  /** Worlds and settings. The same folder start.bat uses, so both show the same worlds. */
  dataDir: string;
  /** The window's own files: its size and place, and what its page engine keeps. */
  profile: string;
  /** What the hidden parts said. There is no console to read it in. */
  logFile: string;
}

/**
 * Run from a copy of the code, everything stays in that copy's `data` folder.
 * Installed, the program's own folder cannot be written to, so everything
 * goes in the user's app data folder instead.
 */
export function placesFor(input: {
  root: string;
  packaged: boolean;
  appData: string;
  env: Record<string, string | undefined>;
}): Places {
  const dataDir = input.env.CERBERUS_DATA
    ? resolve(input.env.CERBERUS_DATA)
    : input.packaged
      ? join(input.appData, "Cerberus")
      : join(input.root, "data");
  return {
    root: input.root,
    dataDir,
    profile: join(dataDir, "window"),
    logFile: join(dataDir, "logs", "cerberus.log"),
  };
}
