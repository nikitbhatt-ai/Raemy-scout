import Anthropic from '@anthropic-ai/sdk';
import { requireEnv } from './env';
import { getSupabase } from './supabase';
import { computeCostUsd, type TokenUsage } from './pricing';

let anthropic: Anthropic | null = null;
function getClient(): Anthropic {
  if (!anthropic) {
    anthropic = new Anthropic({ apiKey: requireEnv('ANTHROPIC_API_KEY') });
  }
  return anthropic;
}

/** Thrown when a run's cumulative Anthropic spend has hit its cap. */
export class CostCapExceededError extends Error {
  constructor(
    public readonly runRef: string,
    public readonly spentUsd: number,
    public readonly capUsd: number,
  ) {
    super(
      `Cost cap reached for run "${runRef}": spent $${spentUsd.toFixed(4)} >= cap $${capUsd.toFixed(2)}`,
    );
    this.name = 'CostCapExceededError';
  }
}

export interface RunAgentOptions {
  /** Logical agent name recorded in usage_log (e.g. "prospectEnricher"). */
  agentName: string;
  model: string;
  system?: string;
  prompt: string;
  maxTokens?: number;
  /** Groups model calls belonging to one pipeline run for cost tracking. */
  runRef: string;
  /** Hard USD cap on cumulative Anthropic spend for this runRef. */
  costCapUsd?: number;
}

export interface RunAgentResult {
  text: string;
  model: string;
  usage: TokenUsage;
  costUsd: number;
}

/** Sums the recorded Anthropic cost so far for a given run. */
export async function getRunSpendUsd(runRef: string): Promise<number> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('usage_log')
    .select('cost_usd')
    .eq('run_ref', runRef);
  if (error) throw new Error(`usage_log read failed: ${error.message}`);
  return (data ?? []).reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
}

/**
 * The single engine every model call in Scout goes through.
 * - Enforces a per-run cost cap BEFORE spending (throws CostCapExceededError).
 * - Logs tokens and dollar cost to usage_log AFTER each call.
 */
export async function runAgent(opts: RunAgentOptions): Promise<RunAgentResult> {
  const { agentName, model, system, prompt, runRef, costCapUsd } = opts;
  const maxTokens = opts.maxTokens ?? 512;

  if (costCapUsd != null) {
    const spent = await getRunSpendUsd(runRef);
    if (spent >= costCapUsd) {
      throw new CostCapExceededError(runRef, spent, costCapUsd);
    }
  }

  const message = await getClient().messages.create({
    model,
    max_tokens: maxTokens,
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content: prompt }],
  });

  const rawUsage = message.usage as {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
  const usage: TokenUsage = {
    input_tokens: rawUsage.input_tokens,
    output_tokens: rawUsage.output_tokens,
    cache_read_input_tokens: rawUsage.cache_read_input_tokens ?? 0,
    cache_creation_input_tokens: rawUsage.cache_creation_input_tokens ?? 0,
  };
  const costUsd = computeCostUsd(model, usage);

  const supabase = getSupabase();
  const { error } = await supabase.from('usage_log').insert({
    agent_name: agentName,
    model,
    input_tokens: usage.input_tokens ?? 0,
    output_tokens: usage.output_tokens ?? 0,
    cost_usd: costUsd,
    run_ref: runRef,
  });
  if (error) {
    // Surface logging failures loudly — cost tracking is a hard requirement.
    throw new Error(`usage_log write failed: ${error.message}`);
  }

  const text = message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');

  return { text, model, usage, costUsd };
}
