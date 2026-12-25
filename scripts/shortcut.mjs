// The shortcut that opens Cerberus with no console at all.
//
// Cerberus.bat has to show a console, because that is what a .bat is. It
// closes again after a moment, but it is still a second window. A shortcut
// that points straight at the window's own program shows nothing but the
// window. Windows only: elsewhere there is no console to be rid of.
//
// A shortcut holds whole paths, so it cannot come with the code. The starter
// makes it here, on this PC, each time it runs, so it always points at this
// copy and carries the settings this copy was started with.

import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const SHORTCUT = "Cerberus.lnk";

/** One word of a Windows command line, quoted when it has to be. */
export function quoted(word) {
  if (word.includes('"')) throw new Error(`A shortcut cannot carry a double quote: ${word}`);
  // A backslash just before the closing quote would be read as part of it.
  return /[\s]/.test(word) ? `"${word.replace(/\\+$/, "")}"` : word;
}

/** What the shortcut is made of. Kept apart from the making, so it can be tested anywhere. */
export function shortcutFor({ root, program, settings }) {
  return {
    file: join(root, SHORTCUT),
    target: program,
    args: [root, ...settings].map(quoted).join(" "),
    folder: root,
    icon: join(root, "assets", "icon.ico"),
  };
}

// The values go in by the environment, so no path is ever pasted into a command.
const MAKE = [
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:CERBERUS_LNK_FILE)",
  "$s.TargetPath = $env:CERBERUS_LNK_TARGET",
  "$s.Arguments = $env:CERBERUS_LNK_ARGS",
  "$s.WorkingDirectory = $env:CERBERUS_LNK_FOLDER",
  "$s.IconLocation = $env:CERBERUS_LNK_ICON",
  "$s.Description = 'Cerberus'",
  "$s.Save()",
].join("; ");

/** Makes or replaces the shortcut. Answers its path, or "" when it could not be made (never a reason to stop). */
export function makeShortcut(input) {
  if (process.platform !== "win32") return "";
  let made;
  try {
    made = shortcutFor(input);
  } catch {
    return "";
  }
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", MAKE], {
    stdio: "ignore",
    windowsHide: true,
    timeout: 20_000,
    env: {
      ...process.env,
      CERBERUS_LNK_FILE: made.file,
      CERBERUS_LNK_TARGET: made.target,
      CERBERUS_LNK_ARGS: made.args,
      CERBERUS_LNK_FOLDER: made.folder,
      CERBERUS_LNK_ICON: made.icon,
    },
  });
  return result.status === 0 ? made.file : "";
}
