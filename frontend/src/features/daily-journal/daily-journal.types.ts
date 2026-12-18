export type NoTradeReason =
  | 'NO_VALID_SETUP'
  | 'POOR_MARKET_CONDITIONS'
  | 'RISK_LIMIT_REACHED'
  | 'MARKET_CLOSED'
  | 'OTHER';

export type DailyActivityType = 'NO_TRADE' | 'TRADE';

export interface NoTradeReasonOption {
  value: NoTradeReason;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
}

export const NO_TRADE_REASON_OPTIONS: readonly NoTradeReasonOption[] = [
  {
    value: 'NO_VALID_SETUP',
    label: 'No valid setup',
    shortLabel: 'No setup',
    description: 'Market opened, but my strategy criteria did not trigger.',
    icon: 'rule',
  },
  {
    value: 'POOR_MARKET_CONDITIONS',
    label: 'Poor market conditions',
    shortLabel: 'Poor conditions',
    description: 'Choppy price action, low liquidity, or high-impact news risk.',
    icon: 'air',
  },
  {
    value: 'RISK_LIMIT_REACHED',
    label: 'Risk limit reached',
    shortLabel: 'Risk limit',
    description: 'Stood aside to protect capital or respect weekly/daily risk rules.',
    icon: 'shield',
  },
  {
    value: 'MARKET_CLOSED',
    label: 'Market closed',
    shortLabel: 'Market closed',
    description: 'Weekend or exchange/bank holiday.',
    icon: 'event_busy',
  },
  {
    value: 'OTHER',
    label: 'Other',
    shortLabel: 'Other',
    description: 'Personal schedule, review day, or another planned reason.',
    icon: 'more_horiz',
  },
] as const;

export function getNoTradeReasonLabel(reason: NoTradeReason | null | undefined): string {
  if (!reason) return 'No Trade Day';
  return NO_TRADE_REASON_OPTIONS.find((o) => o.value === reason)?.label ?? reason;
}

export function getNoTradeReasonShortLabel(reason: NoTradeReason | null | undefined): string {
  if (!reason) return 'No Trade';
  return NO_TRADE_REASON_OPTIONS.find((o) => o.value === reason)?.shortLabel ?? 'No Trade';
}

export interface DailyJournalEntry {
  id: string;
  activityDate: string; // YYYY-MM-DD
  activityType: DailyActivityType;
  reason: NoTradeReason | null;
  reflection: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StreakHistoryDay {
  date: string; // YYYY-MM-DD
  qualified: boolean;
  activityType: DailyActivityType | null;
  tradeCount: number;
  journalId: string | null;
  reason: NoTradeReason | null;
  reflection: string | null;
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  totalQualifyingDays: number;
  totalTradeDays: number;
  totalNoTradeDays: number;
  today: string; // YYYY-MM-DD
  timezone: string;
  todayStatus: 'TRADE' | 'NO_TRADE' | 'NONE';
  history: StreakHistoryDay[];
}

export interface CreateNoTradeDayPayload {
  activityDate?: string;
  reason: NoTradeReason;
  reflection?: string | null;
}

export interface UpdateDailyJournalPayload {
  reason?: NoTradeReason;
  reflection?: string | null;
}

/** Converts a Date or ISO timestamp into `YYYY-MM-DD` in the user's configured IANA timezone. */
export function toTimezoneDateKey(input: Date | string, timeZone?: string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  let tz = timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
  } catch {
    tz = 'UTC';
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')!.value;
  const m = parts.find((p) => p.type === 'month')!.value;
  const day = parts.find((p) => p.type === 'day')!.value;
  return `${y}-${m}-${day}`;
}
