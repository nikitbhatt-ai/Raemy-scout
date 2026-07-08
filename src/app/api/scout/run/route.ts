import { NextResponse } from 'next/server';
import { runScout } from '../../../../lib/scout/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // allow long pulls on Vercel

const MAX_LIMIT = 200;

/**
 * POST /api/scout/run
 * Body: { query: string, area: string, limit?: number, costCapUsd?: number }
 * Runs discovery then enrichment and writes prospects.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { query, area, limit, costCapUsd } = (body ?? {}) as {
    query?: unknown;
    area?: unknown;
    limit?: unknown;
    costCapUsd?: unknown;
  };

  if (typeof query !== 'string' || !query.trim()) {
    return NextResponse.json({ error: '`query` is required' }, { status: 400 });
  }
  if (typeof area !== 'string' || !area.trim()) {
    return NextResponse.json({ error: '`area` is required' }, { status: 400 });
  }

  const parsedLimit =
    typeof limit === 'number' && Number.isFinite(limit)
      ? Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT)
      : 20;
  const parsedCap =
    typeof costCapUsd === 'number' && Number.isFinite(costCapUsd) && costCapUsd > 0
      ? costCapUsd
      : undefined;

  try {
    const summary = await runScout({
      query: query.trim(),
      area: area.trim(),
      limit: parsedLimit,
      costCapUsd: parsedCap,
    });
    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
