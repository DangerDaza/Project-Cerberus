// Turns a saved connection into something that can write.

import type { ConnectionRow } from "../db/appdb.ts";
import { AnthropicConnector } from "./anthropic.ts";
import { OpenAiConnector } from "./openai.ts";
import { StandinConnector } from "./standin.ts";
import { AiError, type AiRequest, type Connector, type LogAs } from "./types.ts";
import type { Came } from "../promptlog.ts";

/**
 * A test tool may watch what every job is sent. What a reply was really sent
 * is saved nowhere when it holds something sealed, so this is the only way a
 * test can check that the narrator was never told what is really so. The
 * watcher is handed the request and keeps what it likes in memory; the app
 * itself never sets one.
 */
let watcher: ((req: AiRequest, connection: string) => void) | null = null;

export function watchRequests(fn: ((req: AiRequest, connection: string) => void) | null): void {
  watcher = fn;
}

/** Keeps every request that asks to be logged, with what came back: the prompt log, set when the app starts. */
type KeepRequest = (log: LogAs, req: AiRequest, connection: string, came: Came) => void;
let keeper: KeepRequest | null = null;

export function keepRequests(fn: KeepRequest | null): void {
  keeper = fn;
}

/** Put in place of a key wherever one turns up in text that is about to be shown or saved. */
export const KEY_HIDDEN = "[key hidden]";

/**
 * When a service refuses a request, its error message can repeat the key it
 * was sent. That message is shown on the screen and saved with the reply, so
 * the key is taken out of it first.
 */
export function hideKey(text: string, key: string): string {
  return key.length >= 4 && text.includes(key) ? text.split(key).join(KEY_HIDDEN) : text;
}

function withoutKey(err: unknown, key: string): unknown {
  if (err instanceof AiError) {
    const f = err.failure;
    const hidden = {
      ...f,
      title: hideKey(f.title, key),
      detail: hideKey(f.detail, key),
      raw: hideKey(f.raw, key),
      tryThis: f.tryThis.map((t) => hideKey(t, key)),
    };
    return JSON.stringify(hidden) === JSON.stringify(f) ? err : new AiError(hidden);
  }
  if (err instanceof Error && err.message.includes(key)) {
    const clean = new Error(hideKey(err.message, key));
    clean.name = err.name;
    return clean;
  }
  return err;
}

export function makeConnector(row: ConnectionRow): Connector {
  const connector = build(row);
  const watch = watcher;
  const key = row.api_key;
  const guarded = async <T>(run: () => Promise<T>): Promise<T> => {
    if (key.length < 4) return run();
    try {
      return await run();
    } catch (err) {
      throw withoutKey(err, key);
    }
  };
  return {
    name: connector.name,
    stream: (req, onEvent) => {
      watch?.(req, row.name);
      const log = req.log;
      const keep = log ? keeper : null;
      const began = Date.now();
      // What has come so far, so that a reply that is stopped half-way is logged with the half that came.
      let text = "";
      const done = (came: Pick<Came, "text" | "result" | "problem">): void => keep?.(log!, req, row.name, { ...came, text: hideKey(came.text, key), ms: Date.now() - began });
      return guarded(async () => {
        const result = await connector.stream(req, (e) => {
          if (keep && e.type === "text") text += e.text;
          onEvent(e);
        });
        const clean = result.problemDetail && key.length >= 4 ? { ...result, problemDetail: hideKey(result.problemDetail, key) } : result;
        const called = clean.called ? `\n\n[Called ${clean.called.name}: ${JSON.stringify([clean.called.input, ...(clean.called.more ?? [])])}]` : "";
        done({ text: `${clean.text}${called}`.trimStart(), result: clean, problem: clean.problem === "refusal" ? "The AI declined." : clean.problem === "cut_off" ? "It hit its length limit." : "" });
        return clean;
      }).catch((err: unknown) => {
        done({ text, result: null, problem: err instanceof AiError ? err.failure.title : "It failed." });
        throw err;
      });
    },
    listModels: () => guarded(() => connector.listModels()),
  };
}

function build(row: ConnectionRow): Connector {
  switch (row.kind) {
    case "anthropic":
      return new AnthropicConnector({
        name: row.name,
        baseUrl: row.base_url,
        apiKey: row.api_key,
        // Only Anthropic's own address is known to understand the fallback field.
        refusalFallback: row.refusal_fallback === 1 && row.base_url.trim() === "",
      });
    case "openai":
      return new OpenAiConnector({ name: row.name, baseUrl: row.base_url, apiKey: row.api_key });
    case "standin":
      return new StandinConnector(row.name);
  }
}

/** The model a job should ask for: its own choice, or the connection's default. */
export function resolveModel(row: ConnectionRow, jobModel: string): string {
  const fallback = row.kind === "standin" ? "stand-in" : row.kind === "anthropic" ? "claude-opus-5-6" : "";
  return jobModel.trim() || row.default_model.trim() || fallback;
}
