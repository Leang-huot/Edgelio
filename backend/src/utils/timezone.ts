/**
 * Timezone-safe calendar date (`YYYY-MM-DD`) utilities.
 * Ensures daily journals, trades, and global consistency streaks share identical day boundaries
 * in each user's configured IANA timezone.
 */

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function safeTimezone(tz: string | null | undefined): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

/** Converts a UTC Date into `YYYY-MM-DD` in the specified IANA timezone. */
export function toUserDateKey(date: Date, timeZone: string): string {
  const tz = safeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')!.value;
  const month = parts.find((p) => p.type === 'month')!.value;
  const day = parts.find((p) => p.type === 'day')!.value;
  return `${year}-${month}-${day}`;
}

/** Validates a strict calendar `YYYY-MM-DD` string (rejecting non-existent dates like 2026-02-30). */
export function isValidDateKey(value: string): boolean {
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** Converts a validated `YYYY-MM-DD` string to a UTC midnight Date suitable for Prisma `@db.Date`. */
export function parseDateKeyToUtcDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

/** Formats a Prisma `@db.Date` Date back to `YYYY-MM-DD`. */
export function formatUtcDateColumn(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Pure calendar-day addition/subtraction on `YYYY-MM-DD` strings without DST drift. */
export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const m = DATE_KEY_RE.exec(dateKey);
  if (!m) throw new Error(`Invalid dateKey: ${dateKey}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Wide UTC search window covering all possible Earth timezones (UTC-12 to UTC+14) for a single
 * local calendar date `YYYY-MM-DD`, allowing indexed `entry_time` lookup before exact TZ filtering.
 */
export function wideUtcWindowForDateKey(dateKey: string): { wideStart: Date; wideEnd: Date } {
  const base = parseDateKeyToUtcDate(dateKey).getTime();
  const FOURTEEN_HOURS_MS = 14 * 60 * 60 * 1000;
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  return {
    wideStart: new Date(base - FOURTEEN_HOURS_MS),
    wideEnd: new Date(base + ONE_DAY_MS + FOURTEEN_HOURS_MS),
  };
}
