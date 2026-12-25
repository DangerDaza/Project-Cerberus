// What the hidden parts say goes to a file, since no console shows it.

import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";

/** Past this size the file is set aside as ".old" and a new one is begun. */
const FULL_BYTES = 1024 * 1024;
const KEPT_LINES = 200;

export interface Log {
  readonly file: string;
  /** Takes whatever a part printed, whole lines or not. */
  write(chunk: string | Uint8Array): void;
  /** One line of the window's own. */
  say(line: string): void;
  /** The newest lines, oldest first, for the page that says something went wrong. */
  tail(count: number): string[];
}

export function openLog(file: string): Log {
  const lines: string[] = [];
  let rest = "";
  let ok = true;

  try {
    mkdirSync(dirname(file), { recursive: true });
    if (statSync(file).size > FULL_BYTES) renameSync(file, `${file}.old`);
  } catch {
    // No file yet, or it could not be set aside. Either way, carry on.
  }

  const keep = (line: string): void => {
    const stamped = `${new Date().toISOString()} ${line}`;
    lines.push(line);
    if (lines.length > KEPT_LINES) lines.splice(0, lines.length - KEPT_LINES);
    if (!ok) return;
    try {
      appendFileSync(file, `${stamped}\n`);
    } catch {
      // A log that cannot be written must never stop the app.
      ok = false;
    }
  };

  return {
    file,
    write(chunk) {
      rest += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      const parts = rest.split(/\r?\n/);
      rest = parts.pop() ?? "";
      for (const line of parts) if (line.trim()) keep(line);
    },
    say(line) {
      keep(line);
    },
    tail(count) {
      return lines.slice(-count);
    },
  };
}
