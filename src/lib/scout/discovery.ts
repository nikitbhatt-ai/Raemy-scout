import { getSupabase } from '../supabase';
import { textSearch, placeDetails, type PlaceDetails } from '../google/places';
import { computeGap } from './gap';
import type { HoursJson, ProspectDiscovery } from '../../types/scout';

const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

/**
 * Discovery: Text Search for the query, then Place Details for phone/website/hours.
 * Place Details are cached in places_cache to respect rate limits and avoid
 * re-billing on re-runs. Returns discovery-shaped prospect drafts.
 */
export async function discoverProspects(params: {
  query: string;
  area: string;
  limit: number;
}): Promise<ProspectDiscovery[]> {
  const { query, area, limit } = params;
  const textQuery = `${query} ${area}`.trim();

  const results = await textSearch(textQuery, limit);
  const drafts: ProspectDiscovery[] = [];

  for (const result of results) {
    const details = await getCachedDetails(result.id);
    drafts.push(toProspectDiscovery(details, result, area, query));
  }

  return drafts;
}

/** Reads cached Place Details or fetches + caches them. */
async function getCachedDetails(placeId: string): Promise<PlaceDetails> {
  const supabase = getSupabase();

  const { data: cached } = await supabase
    .from('places_cache')
    .select('raw, fetched_at')
    .eq('place_id', placeId)
    .maybeSingle();

  if (cached?.raw && cached.fetched_at) {
    const age = Date.now() - new Date(cached.fetched_at).getTime();
    if (age < CACHE_TTL_MS) {
      return cached.raw as PlaceDetails;
    }
  }

  const details = await placeDetails(placeId);
  await supabase
    .from('places_cache')
    .upsert(
      { place_id: placeId, raw: details, fetched_at: new Date().toISOString() },
      { onConflict: 'place_id' },
    );
  return details;
}

/** Maps a Places result into the prospects discovery shape (incl. gap calc). */
function toProspectDiscovery(
  details: PlaceDetails,
  search: { displayName?: { text?: string }; rating?: number; userRatingCount?: number },
  area: string,
  query: string,
): ProspectDiscovery {
  const hours: HoursJson | null = details.regularOpeningHours
    ? {
        weekdayDescriptions: details.regularOpeningHours.weekdayDescriptions,
        periods: details.regularOpeningHours.periods,
      }
    : null;

  const gap = computeGap(hours);

  return {
    place_id: details.id,
    name: details.displayName?.text ?? search.displayName?.text ?? 'Unknown',
    area,
    phone: details.nationalPhoneNumber ?? details.internationalPhoneNumber ?? null,
    website: details.websiteUri ?? null,
    rating: details.rating ?? search.rating ?? null,
    rating_count: details.userRatingCount ?? search.userRatingCount ?? null,
    hours_json: hours,
    weekend_status: gap.weekend_status,
    gap_priority: gap.gap_priority,
    sub_vertical: details.primaryType ?? query,
    source: 'google_places',
  };
}
