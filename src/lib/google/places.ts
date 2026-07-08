import { requireEnv } from '../env';
import type { HoursJson } from '../../types/scout';

const PLACES_BASE = 'https://places.googleapis.com/v1';

/** Minimal shape we consume from a Places (New) Text Search result. */
export interface PlaceSearchResult {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  primaryType?: string;
  types?: string[];
}

/** Minimal shape we consume from a Places (New) Place Details result. */
export interface PlaceDetails {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  primaryType?: string;
  types?: string[];
  regularOpeningHours?: {
    weekdayDescriptions?: string[];
    periods?: HoursJson['periods'];
  };
}

const SEARCH_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.rating',
  'places.userRatingCount',
  'places.primaryType',
  'places.types',
  'nextPageToken',
].join(',');

const DETAILS_FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'nationalPhoneNumber',
  'internationalPhoneNumber',
  'websiteUri',
  'rating',
  'userRatingCount',
  'primaryType',
  'types',
  'regularOpeningHours',
].join(',');

/** Single page of a Text Search call. */
async function textSearchPage(
  textQuery: string,
  pageToken?: string,
): Promise<{ places: PlaceSearchResult[]; nextPageToken?: string }> {
  const res = await fetch(`${PLACES_BASE}/places:searchText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': requireEnv('GOOGLE_PLACES_API_KEY'),
      'X-Goog-FieldMask': SEARCH_FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery,
      ...(pageToken ? { pageToken } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Places Text Search failed (${res.status}): ${body.slice(0, 400)}`);
  }

  const json = (await res.json()) as {
    places?: PlaceSearchResult[];
    nextPageToken?: string;
  };
  return { places: json.places ?? [], nextPageToken: json.nextPageToken };
}

/**
 * Paginates Text Search until `limit` results are collected or results run out.
 * Uses the official Places API (New) — never scrapes Google Maps HTML.
 */
export async function textSearch(
  textQuery: string,
  limit: number,
): Promise<PlaceSearchResult[]> {
  const collected: PlaceSearchResult[] = [];
  let pageToken: string | undefined;
  const maxPages = 5; // Places New tops out at ~3 pages (20 each); guard anyway.

  for (let page = 0; page < maxPages && collected.length < limit; page++) {
    const { places, nextPageToken } = await textSearchPage(textQuery, pageToken);
    collected.push(...places);
    if (!nextPageToken) break;
    pageToken = nextPageToken;
    // Next-page tokens can need a moment to become valid.
    await sleep(2000);
  }

  return collected.slice(0, limit);
}

/** Fetches full Place Details (phone, website, hours) for a place id. */
export async function placeDetails(placeId: string): Promise<PlaceDetails> {
  const res = await fetch(`${PLACES_BASE}/places/${encodeURIComponent(placeId)}`, {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': requireEnv('GOOGLE_PLACES_API_KEY'),
      'X-Goog-FieldMask': DETAILS_FIELD_MASK,
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Places Details failed (${res.status}): ${body.slice(0, 400)}`);
  }

  return (await res.json()) as PlaceDetails;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
