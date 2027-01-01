// The prompt log: every request to an AI, kept as it was sent, with the answer
// as it came.
//
// What goes in is decided where a request is made: one that says nothing of
// the log is not in it. That way round, because some requests must leave no
// trace. The keeper's, a Knife's hand and the grapevine work in silence
// (used.ts): that they ran at all would give something away. A story nobody
// may read yet is left out whole, and a part of a prompt that holds something
// sealed is kept only as the screen may see it. The page says so once, always
// in the same words, and never that it happened here.
//
// Each request is a small file of its own beside the worlds, not in them, so
// a world stays small and a downloaded backup holds none of this. The newest
// few hundred are kept.

import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import type { LogLine, LoggedRequest } from "../shared/promptlog.ts";
import type { AiRequest, AiResult, LogAs, Prompt } from "./ai/types.ts";
import type { WorldDb } from "./db/worlddb.ts";

const pack = promisify(gzip);
const unpack = promisify(gunzip);

export const LOG_KEEPS = 300;
const NAME = /^(\d{13}-\d{6})\.json\.gz$/;

/** How a request about a world is logged, or nothing at all for a story nobody may read. */
export function logAs(world: WorldDb | null, storyId: number | null, job: LogAs["job"], more: Omit<LogAs, "job" | "worldId" | "storyId"> = {}): { log?: LogAs } {
  if (world && storyId !== null && world.getStory(storyId)?.sealed !== 0) return {};
  return { log: { job, worldId: world?.id ?? null, storyId, ...more } };
}

/** A prompt as the log may hold it: what is sealed in a part is gone from it. */
function asShown(prompt: Prompt): Pick<LoggedRequest, "system" | "messages"> {
  const parts = (from: Prompt["system"]): LoggedRequest["system"] =>
    from.filter((p) => p.shown !== "").map((p) => ({ label: p.label, text: p.shown ?? p.text, cached: p.cache === true }));
  return {
    system: parts(prompt.system),
    messages: prompt.messages.map((m) => ({ role: m.role, parts: parts(m.parts) })).filter((m) => m.parts.length > 0),
  };
}

export interface Came {
  /** The words that had come when it ended, however it ended. */
  text: string;
  result: AiResult | null;
  problem: string;
  ms: number;
}

/** One finished request in the shape it is kept in. */
export function entryOf(log: LogAs, req: AiRequest, connectionName: string, came: Came, id: string, at: string): LoggedRequest {
  const words = log.words !== false;
  const held = asShown(log.shown ?? req.prompt);
  const all = [...held.system, ...held.messages.flatMap((m) => m.parts)];
  const answer = words ? (log.answer?.(came.text) ?? came.text) : "";
  const cut = words ? (log.cuts?.(came.text) ?? []) : [];
  return {
    id,
    at,
    job: log.job,
    worldId: log.worldId,
    storyId: log.storyId,
    worldName: "",
    storyTitle: "",
    connectionName,
    model: came.result?.model || req.model,
    ok: came.result !== null && came.result.problem === null,
    sent: words ? all.reduce((n, p) => n + p.text.length, 0) : 0,
    came: answer.length,
    usage: came.result?.usage ?? null,
    ms: came.ms,
    cuts: cut.length,
    words,
    messageId: log.messageId ?? null,
    variantId: log.variantId ?? null,
    system: words ? held.system : [],
    messages: words ? held.messages : [],
    tools: words ? (req.tools ?? []).map((t) => t.name) : [],
    answer,
    stopReason: came.result?.stopReason ?? "",
    problem: came.problem,
    cut,
    leftOut: words ? (log.leftOut ?? []) : [],
  };
}

const lineOf = (e: LoggedRequest): LogLine => ({
  id: e.id, at: e.at, job: e.job, worldId: e.worldId, storyId: e.storyId, worldName: "", storyTitle: "", connectionName: e.connectionName,
  model: e.model, ok: e.ok, sent: e.sent, came: e.came, usage: e.usage, ms: e.ms, cuts: e.cuts,
});

export class PromptLog {
  private readonly dir: string;
  private readonly isOn: () => boolean;
  private readonly keeps: number;
  private count = 0;
  /** One thing at a time, in the order asked for. */
  private queue: Promise<unknown> = Promise.resolve();
  private known: Map<string, LogLine & { variantId: number | null }> | null = null;

  constructor(dir: string, isOn: () => boolean, keeps = LOG_KEEPS) {
    this.dir = dir;
    this.isOn = isOn;
    this.keeps = keeps;
  }

  private next<T>(work: () => Promise<T>): Promise<T> {
    const done = this.queue.then(work, work);
    this.queue = done.catch(() => {});
    return done;
  }

  /** Keeps one request. Returns at once and never throws: a log that can't be written must not stop the story. */
  add(log: LogAs, req: AiRequest, connectionName: string, came: Came): void {
    if (!this.isOn()) return;
    try {
      const now = new Date();
      this.count = (this.count + 1) % 1_000_000;
      const id = `${String(now.getTime()).padStart(13, "0")}-${String(this.count).padStart(6, "0")}`;
      const entry = entryOf(log, req, connectionName, came, id, now.toISOString());
      void this.next(async () => {
        const known = await this.read();
        await mkdir(this.dir, { recursive: true });
        await writeFile(this.file(id), await pack(JSON.stringify(entry)));
        known.set(id, { ...lineOf(entry), variantId: entry.variantId });
        const old = [...known.keys()].sort().slice(0, Math.max(0, known.size - this.keeps));
        for (const gone of old) await this.drop(known, gone);
      }).catch((err: unknown) => console.error("A request could not be written into the prompt log:", err instanceof Error ? err.message : err));
    } catch (err) {
      console.error("A request could not be written into the prompt log:", err instanceof Error ? err.message : err);
    }
  }

  private file(id: string): string {
    return join(this.dir, `${id}.json.gz`);
  }

  private async drop(known: NonNullable<PromptLog["known"]>, id: string): Promise<void> {
    await rm(this.file(id), { force: true });
    known.delete(id);
  }

  private async open(id: string): Promise<LoggedRequest | null> {
    if (!NAME.test(`${id}.json.gz`)) return null;
    try {
      return JSON.parse(String(await unpack(await readFile(this.file(id))))) as LoggedRequest;
    } catch {
      return null;
    }
  }

  /** What is on disk, read once. A file that can't be read is left out. */
  private async read(): Promise<NonNullable<PromptLog["known"]>> {
    if (this.known) return this.known;
    const known: NonNullable<PromptLog["known"]> = new Map();
    const names = await readdir(this.dir).catch(() => [] as string[]);
    for (const name of names.sort()) {
      const id = NAME.exec(name)?.[1];
      const entry = id ? await this.open(id) : null;
      if (entry) known.set(entry.id, { ...lineOf(entry), variantId: entry.variantId });
    }
    this.known = known;
    return known;
  }

  /** Every request kept, newest first. */
  list(): Promise<LogLine[]> {
    return this.next(async () => [...(await this.read()).values()].sort((a, b) => (a.id < b.id ? 1 : -1)).map(({ variantId: _, ...line }) => line));
  }

  get(id: string): Promise<LoggedRequest | null> {
    return this.next(() => this.open(id));
  }

  /** The request one version of a reply came from, while it is still kept. */
  forReply(worldId: string, storyId: number, variantId: number): Promise<LoggedRequest | null> {
    return this.next(async () => {
      const line = [...(await this.read()).values()].findLast((l) => l.job === "reply" && l.worldId === worldId && l.storyId === storyId && l.variantId === variantId);
      return line ? this.open(line.id) : null;
    });
  }

  /** Takes requests out for good: those of one world, or all of them. */
  forget(worldId?: string): Promise<void> {
    return this.next(async () => {
      const known = await this.read();
      for (const line of [...known.values()]) if (worldId === undefined || line.worldId === worldId) await this.drop(known, line.id);
    });
  }

  /** When everything asked for so far is done. */
  settled(): Promise<void> {
    return this.next(async () => {});
  }
}
