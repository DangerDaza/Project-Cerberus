// One Cerberus per data folder.
//
// Two copies working on the same worlds at once would each write over what
// the other had just saved. So a running Cerberus leaves a small note in its
// data folder saying which port it answers on, and anything about to start
// another one looks for that note first and asks the port whether the same
// Cerberus is still there.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface RunningNote {
  /** Made up afresh at every start, so a note left by a crash is never taken for a live one. */
  instance: string;
  port: number;
  pid: number;
  since: string;
}

const FILE = "running.json";

export function readRunning(dataDir: string): RunningNote | null {
  try {
    const note = JSON.parse(readFileSync(join(dataDir, FILE), "utf8")) as Partial<RunningNote>;
    if (typeof note.instance !== "string" || !note.instance) return null;
    if (typeof note.port !== "number" || !Number.isInteger(note.port) || note.port <= 0 || note.port > 65535) return null;
    return { instance: note.instance, port: note.port, pid: Number(note.pid) || 0, since: String(note.since ?? "") };
  } catch {
    return null;
  }
}

export function writeRunning(dataDir: string, note: RunningNote): void {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, FILE), `${JSON.stringify(note, null, 2)}\n`);
}

/** Takes the note away, but only if it is still this Cerberus's own. */
export function clearRunning(dataDir: string, instance: string): void {
  if (readRunning(dataDir)?.instance !== instance) return;
  try {
    rmSync(join(dataDir, FILE), { force: true });
  } catch {
    // A note that cannot be removed is found to be stale by the next start.
  }
}

async function ask(port: number, path: string, timeoutMs: number): Promise<unknown> {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!reply.ok) return null;
    return (await reply.json()) as unknown;
  } catch {
    return null;
  }
}

/** True when some Cerberus, of any age, answers on this port of this PC. */
export async function cerberusAnswers(port: number, timeoutMs = 800): Promise<boolean> {
  const body = await ask(port, "/api/state", timeoutMs);
  return typeof body === "object" && body !== null && "narrator" in body;
}

/** The instance of the Cerberus answering on this port, or "" when none says. */
export async function instanceAt(port: number, timeoutMs = 800): Promise<string> {
  const body = await ask(port, "/api/services", timeoutMs);
  if (typeof body !== "object" || body === null) return "";
  const instance = (body as { instance?: unknown }).instance;
  return typeof instance === "string" ? instance : "";
}

/**
 * The port of the Cerberus that already works on this data folder, or 0 when
 * there is none. A note whose Cerberus no longer answers is ignored.
 */
export async function alreadyRunning(dataDir: string, timeoutMs = 800): Promise<number> {
  const note = readRunning(dataDir);
  if (!note) return 0;
  return (await instanceAt(note.port, timeoutMs)) === note.instance ? note.port : 0;
}
