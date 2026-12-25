// Settings on the command line.
//
// A shortcut cannot set the environment the way a console can, and a
// shortcut is how Cerberus is opened with no console at all. So the few
// settings that decide which Cerberus this is (its ports and its folder) can
// also be written after the program's name, and the shortcut carries them.

const NAMES: ReadonlyArray<readonly [flag: string, setting: string]> = [
  ["--cerberus-port=", "CERBERUS_PORT"],
  ["--cerberus-outside-port=", "CERBERUS_OUTSIDE_PORT"],
  ["--cerberus-data=", "CERBERUS_DATA"],
];

/** Reads the settings written on a command line. Anything else on it is left alone. */
export function settingsFromArgs(argv: readonly string[]): Record<string, string> {
  const found: Record<string, string> = {};
  for (const arg of argv) {
    for (const [flag, setting] of NAMES) {
      if (arg.startsWith(flag) && arg.length > flag.length) found[setting] = arg.slice(flag.length);
    }
  }
  return found;
}

/** The same settings as words for a command line, for whichever of them are set. */
export function argsFromSettings(env: Readonly<Record<string, string | undefined>>): string[] {
  const args: string[] = [];
  for (const [flag, setting] of NAMES) {
    const value = env[setting];
    if (value) args.push(`${flag}${value}`);
  }
  return args;
}
