import { numberEnv } from '../env';
import { getRunSpendUsd, CostCapExceededError } from '../runAgent';
import { discoverProspects } from './discovery';
import { upsertProspects, updateEnrichment } from './dedupe';
import { scrapeSite } from './scrape';
import { prospectEnricher } from './enrich';

const ENRICH_DELAY_MS = 400; // polite pacing between site fetches

export interface RunScoutParams {
  query: string;
  area: string;
  limit: number;
  /** Overrides SCOUT_RUN_COST_CAP_USD for this run. */
  costCapUsd?: number;
  /** Overrides SCOUT_ENRICH_MODEL. Keep this a small/cheap model (Haiku). */
  model?: string;
  /** Optional stable run identifier (defaults to a timestamped one). */
  runRef?: string;
}

export interface RunScoutSummary {
  runRef: string;
  query: string;
  area: string;
  discovered: number;
  upserted: number;
  enrichmentAttempted: number;
  enrichmentSucceeded: number;
  skippedNoWebsite: number;
  costCapReached: boolean;
  costUsd: number;
}

/**
 * Full pipeline: discovery -> dedupe/upsert -> enrichment. Writes prospects.
 * Anthropic spend is capped via runAgent(); when the cap is hit, enrichment
 * stops gracefully and the run returns what it completed.
 */
export async function runScout(params: RunScoutParams): Promise<RunScoutSummary> {
  const { query, area, limit } = params;
  const model = params.model ?? process.env.SCOUT_ENRICH_MODEL ?? 'claude-haiku-4-5';
  const costCapUsd = params.costCapUsd ?? numberEnv('SCOUT_RUN_COST_CAP_USD', 2.0);
  const runRef = params.runRef ?? `scout_${slug(area)}_${Date.now()}`;

  // 1. Discovery
  const discovered = await discoverProspects({ query, area, limit });

  // 2. Dedupe / upsert (keyed on place_id)
  const upserted = await upsertProspects(discovered);

  // 3. Enrichment
  let enrichmentAttempted = 0;
  let enrichmentSucceeded = 0;
  let skippedNoWebsite = 0;
  let costCapReached = false;

  for (const prospect of discovered) {
    if (!prospect.website) {
      skippedNoWebsite++;
      continue;
    }

    try {
      const scraped = await scrapeSite(prospect.website);
      if (!scraped) continue; // blocked / no usable text — skip.

      enrichmentAttempted++;
      const enrichment = await prospectEnricher({
        text: scraped.text,
        runRef,
        costCapUsd,
        model,
      });
      await updateEnrichment(prospect.place_id, enrichment);
      if (
        enrichment.owner_name ||
        enrichment.email ||
        enrichment.instagram_handle
      ) {
        enrichmentSucceeded++;
      }
    } catch (err) {
      if (err instanceof CostCapExceededError) {
        costCapReached = true;
        break; // stop the run cleanly at the cap.
      }
      throw err;
    }

    await sleep(ENRICH_DELAY_MS);
  }

  const costUsd = await getRunSpendUsd(runRef);

  return {
    runRef,
    query,
    area,
    discovered: discovered.length,
    upserted,
    enrichmentAttempted,
    enrichmentSucceeded,
    skippedNoWebsite,
    costCapReached,
    costUsd,
  };
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
