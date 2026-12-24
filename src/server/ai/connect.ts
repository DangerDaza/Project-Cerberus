// Turns a saved connection into something that can write.

import type { ConnectionRow } from "../db/appdb.ts";
import { AnthropicConnector } from "./anthropic.ts";
import { OpenAiConnector } from "./openai.ts";
import { StandinConnector } from "./standin.ts";
import { AiError, type AiRequest, type Connector } from "./types.ts";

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
      return guarded(async () => {
        const result = await connector.stream(req, onEvent);
        return result.problemDetail && key.length >= 4
          ? { ...result, problemDetail: hideKey(result.problemDetail, key) }
          : result;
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
