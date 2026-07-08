import { getSupabase } from '../supabase';
import type { ProspectDiscovery, ProspectEnrichment } from '../../types/scout';

/**
 * Upserts discovery results keyed on Google place_id.
 *
 * Only discovery-owned columns are written, so re-running discovery never
 * clobbers enrichment fields (owner_name, email, ...) on an existing row —
 * and the place_id unique constraint means re-runs never create duplicates.
 */
export async function upsertProspects(rows: ProspectDiscovery[]): Promise<number> {
  if (rows.length === 0) return 0;
  const supabase = getSupabase();
  const { error, count } = await supabase
    .from('prospects')
    .upsert(rows, { onConflict: 'place_id', ignoreDuplicates: false, count: 'exact' });
  if (error) throw new Error(`prospects upsert failed: ${error.message}`);
  return count ?? rows.length;
}

/** Writes enrichment fields for a single prospect (by place_id). */
export async function updateEnrichment(
  placeId: string,
  enrichment: ProspectEnrichment,
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from('prospects')
    .update({
      owner_name: enrichment.owner_name,
      email: enrichment.email,
      instagram_handle: enrichment.instagram_handle,
      enrichment_confidence: enrichment.enrichment_confidence,
    })
    .eq('place_id', placeId);
  if (error) throw new Error(`prospects enrichment update failed: ${error.message}`);
}
