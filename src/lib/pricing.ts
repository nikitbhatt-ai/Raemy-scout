/**
 * Per-model pricing in USD per 1M tokens. Used by runAgent() to compute the
 * dollar cost of each call for usage_log and cost-cap enforcement.
 */
export interface ModelPrice {
  input: number; // USD / 1M input tokens
  output: number; // USD / 1M output tokens
}

export const MODEL_PRICING: Record<string, ModelPrice> = {
  'claude-haiku-4-5': { input: 1.0, output: 5.0 },
  'claude-sonnet-5': { input: 3.0, output: 15.0 },
  'claude-opus-4-8': { input: 5.0, output: 25.0 },
};

export interface TokenUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** Computes USD cost for a call from its token usage. */
export function computeCostUsd(model: string, usage: TokenUsage): number {
  const price = MODEL_PRICING[model];
  if (!price) {
    // Unknown model: record zero rather than guess a price.
    return 0;
  }
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cacheCreate = usage.cache_creation_input_tokens ?? 0;

  return (
    (input / 1_000_000) * price.input +
    (cacheRead / 1_000_000) * price.input * 0.1 +
    (cacheCreate / 1_000_000) * price.input * 1.25 +
    (output / 1_000_000) * price.output
  );
}
