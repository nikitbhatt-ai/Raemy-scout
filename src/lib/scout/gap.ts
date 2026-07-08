import type { GapPriority, HoursJson, HoursPeriod } from '../../types/scout';

export interface GapResult {
  weekend_status: string;
  gap_priority: GapPriority | null;
}

const SUNDAY = 0;
const SATURDAY = 6;
const SIX_PM_MINUTES = 18 * 60;

/**
 * After-hours gap calculator — pure, no AI.
 *
 * Rules (in priority order), per the brief:
 *   high : closed both Saturday and Sunday (i.e. weekday-only)
 *   med  : closed Sunday, OR closes by 6pm on the days it is open
 *   low  : open 7 days (and not closing early)
 *
 * Anything else (e.g. open weekends but closed a weekday, open late) falls
 * through to "med" as a moderate default. Returns unknown/null when there is
 * no usable hours data.
 */
export function computeGap(hours: HoursJson | null | undefined): GapResult {
  const periods = hours?.periods ?? [];
  const openDays = openDaySet(periods);

  if (openDays.size === 0) {
    return { weekend_status: 'unknown', gap_priority: null };
  }

  const openSat = openDays.has(SATURDAY);
  const openSun = openDays.has(SUNDAY);

  // high — weekday-only / closed both weekend days
  if (!openSat && !openSun) {
    return { weekend_status: 'closed_weekends', gap_priority: 'high' };
  }

  const open7Days = openDays.size >= 7;
  const closesEarly = closesBySixPm(periods);

  // low — open 7 days and not closing early
  if (open7Days && !closesEarly) {
    return { weekend_status: 'open_7_days', gap_priority: 'low' };
  }

  // med — closed Sunday (but open Saturday)
  if (!openSun) {
    return { weekend_status: 'closed_sunday', gap_priority: 'med' };
  }

  // med — closes by 6pm on the days it's open
  if (closesEarly) {
    return { weekend_status: 'closes_by_6pm', gap_priority: 'med' };
  }

  // Open weekends but not a full 7 days, decent hours — moderate gap.
  return { weekend_status: 'partial_week', gap_priority: 'med' };
}

/** Days (0-6) that have at least one opening period. */
function openDaySet(periods: HoursPeriod[]): Set<number> {
  const days = new Set<number>();
  for (const period of periods) {
    if (period.open && typeof period.open.day === 'number') {
      days.add(period.open.day);
    }
  }
  return days;
}

/**
 * True if the business closes at or before 6pm on every day it is open.
 * A missing `close` (open 24h / overnight) counts as NOT closing early.
 * Periods with no close time are treated as open-late.
 */
function closesBySixPm(periods: HoursPeriod[]): boolean {
  const closeByDay = new Map<number, number>();
  let sawAnyClose = false;

  for (const period of periods) {
    if (!period.close) {
      // Open-ended / 24h period → not early.
      return false;
    }
    sawAnyClose = true;
    const day = period.open.day;
    const closeMinutes = period.close.hour * 60 + period.close.minute;
    // Track the latest close time seen for each day.
    const existing = closeByDay.get(day);
    if (existing == null || closeMinutes > existing) {
      closeByDay.set(day, closeMinutes);
    }
  }

  if (!sawAnyClose) return false;
  for (const minutes of closeByDay.values()) {
    if (minutes > SIX_PM_MINUTES) return false;
  }
  return true;
}
