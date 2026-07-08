export type GapPriority = 'high' | 'med' | 'low';

export type ProspectStatus =
  | 'new'
  | 'contacted'
  | 'replied'
  | 'booked'
  | 'dead';

export type EnrichmentConfidence = 'high' | 'medium' | 'low';

/**
 * Normalized opening hours we persist to prospects.hours_json.
 * `periods` mirrors the Google Places (New) `regularOpeningHours.periods` shape
 * we depend on; `weekdayDescriptions` is kept for human readability.
 */
export interface HoursJson {
  weekdayDescriptions?: string[];
  periods?: HoursPeriod[];
}

export interface HoursPeriod {
  open: HoursPoint;
  close?: HoursPoint;
}

export interface HoursPoint {
  day: number; // 0 = Sunday ... 6 = Saturday
  hour: number;
  minute: number;
}

/** Discovery-owned fields (everything we learn from Google Places). */
export interface ProspectDiscovery {
  place_id: string;
  name: string;
  area: string;
  phone: string | null;
  website: string | null;
  rating: number | null;
  rating_count: number | null;
  hours_json: HoursJson | null;
  weekend_status: string | null;
  gap_priority: GapPriority | null;
  sub_vertical: string | null;
  source: string;
}

/** Enrichment-owned fields (extracted from the website by Haiku). */
export interface ProspectEnrichment {
  owner_name: string | null;
  email: string | null;
  instagram_handle: string | null;
  enrichment_confidence: EnrichmentConfidence | null;
}
