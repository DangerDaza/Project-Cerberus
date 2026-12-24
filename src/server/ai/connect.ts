// Turns a saved connection into something that can write.

import type { ConnectionRow } from "../db/appdb.ts";
import { AnthropicConnector } from "./anthropic.ts";
import { OpenAiConnector } from "./openai.ts";
import { StandinConnector } from "./standin.ts";
import type { Connector } from "./types.ts";

export function makeConnector(row: ConnectionRow): Connector {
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
