// Turns a saved connection into something that can write.

import type { ConnectionRow } from "../db/appdb.ts";
import { AnthropicConnector } from "./anthropic.ts";
import { OpenAiConnector } from "./openai.ts";
import { StandinConnector } from "./standin.ts";
import type { AiRequest, Connector } from "./types.ts";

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

export function makeConnector(row: ConnectionRow): Connector {
  const connector = build(row);
  const watch = watcher;
  if (!watch) return connector;
  return {
    name: connector.name,
    stream: (req, onEvent) => {
      watch(req, row.name);
      return connector.stream(req, onEvent);
    },
    listModels: () => connector.listModels(),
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
