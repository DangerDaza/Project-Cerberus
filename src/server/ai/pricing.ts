// Rough cost of a reply at Anthropic's public API prices (US dollars per
// million tokens). An estimate only: a subscription or a proxy is billed
// differently, and other services are not listed at all.
// Prices as listed by Anthropic on 10 December 2026; cache rates from
// https://platform.claude.com/docs/en/build-with-claude/prompt-caching

import type { Usage } from "../../shared/types.ts";

interface Price {
  input: number;
  output: number;
  /** Cached re-reads cost this fraction of the normal input price. */
  cacheRead: number;
}

/** Writing to the 5-minute cache costs 1.25 times the normal input price. */
const CACHE_WRITE = 1.25;

const PRICES: [prefix: string, price: Price][] = [
  ["claude-fable-5-2", { input: 8, output: 40, cacheRead: 0.025 }],
  ["claude-mythos-5-2", { input: 8, output: 40, cacheRead: 0.025 }],
  ["claude-fable-5-1", { input: 10, output: 50, cacheRead: 0.025 }],
  ["claude-fable-5", { input: 10, output: 50, cacheRead: 0.1 }],
  ["claude-opus-5-6", { input: 4, output: 20, cacheRead: 0.05 }],
  ["claude-opus-5-5", { input: 4, output: 20, cacheRead: 0.05 }],
  ["claude-opus-5", { input: 5, output: 25, cacheRead: 0.1 }],
  ["claude-opus-4-8", { input: 5, output: 25, cacheRead: 0.1 }],
  ["claude-opus-4-7", { input: 5, output: 25, cacheRead: 0.1 }],
  ["claude-opus-4-6", { input: 5, output: 25, cacheRead: 0.1 }],
  ["claude-sonnet-5-6", { input: 2, output: 10, cacheRead: 0.05 }],
  ["claude-sonnet-5-5", { input: 2, output: 10, cacheRead: 0.05 }],
  ["claude-sonnet-5", { input: 2, output: 10, cacheRead: 0.1 }],
  ["claude-sonnet-4-6", { input: 3, output: 15, cacheRead: 0.1 }],
  ["claude-haiku-5-5", { input: 0.1, output: 0.5, cacheRead: 0.1 }],
  ["claude-haiku-4-5", { input: 1, output: 5, cacheRead: 0.1 }],
];

/** Estimated cost in US dollars, or null when the model's price is not known. */
export function estimateCostUsd(model: string, usage: Usage | null): number | null {
  if (!usage) return null;
  const price = PRICES.find(([prefix]) => model.startsWith(prefix))?.[1];
  if (!price) return null;
  const perToken = 1 / 1_000_000;
  return (
    usage.inputTokens * price.input * perToken +
    usage.cacheWriteTokens * price.input * CACHE_WRITE * perToken +
    usage.cacheReadTokens * price.input * price.cacheRead * perToken +
    usage.outputTokens * price.output * perToken
  );
}
