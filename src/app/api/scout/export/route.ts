import { getSupabase } from '../../../../lib/supabase';
import { toCsv, EXPORT_COLUMNS } from '../../../../lib/scout/csv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/scout/export?area=Austin,%20TX
 * Returns the enriched prospect list for an area as CSV.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const area = searchParams.get('area');

  if (!area || !area.trim()) {
    return new Response(JSON.stringify({ error: '`area` query param is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('prospects')
    .select(EXPORT_COLUMNS.join(','))
    .eq('area', area.trim())
    .order('gap_priority', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const csv = toCsv((data ?? []) as unknown as Record<string, unknown>[]);
  const filename = `scout-${area.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
