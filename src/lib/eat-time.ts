/**
 * East Africa Time (Africa/Dar_es_Salaam, fixed UTC+03:00, no DST) helpers.
 *
 * All database timestamps are stored in UTC (`@db.Timestamptz(3)`). These pure
 * helpers compute EAT calendar boundaries as UTC `Date` instances for Prisma
 * queries and format UTC ISO timestamps for display in the Teacher Dashboard.
 */

export const DAR_ES_SALAAM_TZ = 'Africa/Dar_es_Salaam';

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface EatDashboardWindows {
  readonly now: Date;
  readonly todayStartUtc: Date;
  readonly todayEndUtc: Date;
  readonly upcomingEndUtc: Date;
  readonly weekStartUtc: Date;
  readonly weekEndUtc: Date;
  readonly todayHeaderLabel: string;
}

/**
 * Computes UTC boundaries aligned to midnight in Africa/Dar_es_Salaam (UTC+3).
 * Because EAT has no daylight saving transitions, offset arithmetic is exact.
 */
export function getEatDashboardWindows(now: Date = new Date()): EatDashboardWindows {
  const eatMs = now.getTime() + EAT_OFFSET_MS;
  const eatDate = new Date(eatMs);

  const year = eatDate.getUTCFullYear();
  const month = eatDate.getUTCMonth();
  const day = eatDate.getUTCDate();

  // Midnight EAT expressed in UTC
  const todayStartUtc = new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - EAT_OFFSET_MS);
  const todayEndUtc = new Date(todayStartUtc.getTime() + DAY_MS);
  const upcomingEndUtc = new Date(todayEndUtc.getTime() + 7 * DAY_MS);

  // ISO week (Monday 00:00 EAT -> next Monday 00:00 EAT)
  const eatDayOfWeek = eatDate.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysSinceMonday = (eatDayOfWeek + 6) % 7;
  const weekStartUtc = new Date(todayStartUtc.getTime() - daysSinceMonday * DAY_MS);
  const weekEndUtc = new Date(weekStartUtc.getTime() + 7 * DAY_MS);

  const todayHeaderLabel = new Intl.DateTimeFormat('en-TZ', {
    timeZone: DAR_ES_SALAAM_TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  return {
    now,
    todayStartUtc,
    todayEndUtc,
    upcomingEndUtc,
    weekStartUtc,
    weekEndUtc,
    todayHeaderLabel,
  };
}

const shortDateFormatter = new Intl.DateTimeFormat('en-TZ', {
  timeZone: DAR_ES_SALAAM_TZ,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});

const timeFormatter = new Intl.DateTimeFormat('en-TZ', {
  timeZone: DAR_ES_SALAAM_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatEatShortDate(iso: string): string {
  return shortDateFormatter.format(new Date(iso));
}

export function formatEatTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  return `${timeFormatter.format(start)} – ${timeFormatter.format(end)} EAT`;
}

export function formatEatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${shortDateFormatter.format(date)} · ${timeFormatter.format(date)} EAT`;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}
