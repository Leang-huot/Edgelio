import { Prisma, type DailyJournal } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError, notFound } from '../../utils/app-error.js';

const conflict = (code: string, message: string) => new AppError(409, code, message);
import {
  addCalendarDays,
  formatUtcDateColumn,
  parseDateKeyToUtcDate,
  safeTimezone,
  toUserDateKey,
  wideUtcWindowForDateKey,
} from '../../utils/timezone.js';
import * as repo from './daily-journals.repository.js';
import type {
  CreateNoTradeDayInput,
  DailyActivityType,
  ListDailyJournalsQuery,
  NoTradeReason,
  StreakQuery,
  UpdateDailyJournalInput,
} from './daily-journals.schemas.js';

export interface SerializedDailyJournal {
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
  today: string; // YYYY-MM-DD in user's timezone
  timezone: string;
  todayStatus: 'TRADE' | 'NO_TRADE' | 'NONE';
  history: StreakHistoryDay[];
}

export function serializeDailyJournal(row: DailyJournal): SerializedDailyJournal {
  return {
    id: row.id,
    activityDate: formatUtcDateColumn(row.activityDate),
    activityType: row.activityType as DailyActivityType,
    reason: (row.reason as NoTradeReason | null) ?? null,
    reflection: row.reflection,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function hasTradesOnUserDate(userId: string, dateKey: string, tz: string): Promise<boolean> {
  const { wideStart, wideEnd } = wideUtcWindowForDateKey(dateKey);
  const candidates = await repo.findUserTradesInWindow(userId, wideStart, wideEnd);
  return candidates.some((t) => toUserDateKey(t.entryTime, tz) === dateKey);
}

export async function createNoTradeDay(
  userId: string,
  userTimezone: string,
  input: CreateNoTradeDayInput,
  now: Date = new Date(),
): Promise<SerializedDailyJournal> {
  const tz = safeTimezone(userTimezone);
  const todayKey = toUserDateKey(now, tz);
  const dateKey = input.activityDate ?? todayKey;

  if (dateKey > todayKey) {
    throw new AppError(422, 'FUTURE_ACTIVITY_DATE', 'Cannot log a No Trade Day for a future date', [
      { field: 'activityDate', message: `activityDate cannot be later than today (${todayKey})` },
    ]);
  }

  const activityDate = parseDateKeyToUtcDate(dateKey);
  const existing = await repo.findDailyJournalByDate(userId, activityDate);
  if (existing) {
    if (existing.activityType === 'TRADE') {
      throw conflict('TRADE_ALREADY_RECORDED', 'Trading activity is already recorded for this date');
    }
    throw conflict('DAILY_JOURNAL_EXISTS', 'A No Trade Day entry already exists for this date');
  }

  // Global check across all accounts owned by the user: if trades exist on this date, it is already a trade day.
  if (await hasTradesOnUserDate(userId, dateKey, tz)) {
    throw conflict(
      'TRADE_ALREADY_RECORDED',
      'Cannot log a No Trade Day because one or more trades are already recorded on this date',
    );
  }

  try {
    const created = await repo.createDailyJournal({
      userId,
      activityDate,
      activityType: 'NO_TRADE',
      reason: input.reason,
      reflection: input.reflection ?? null,
    });
    return serializeDailyJournal(created);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('DAILY_JOURNAL_EXISTS', 'A daily journal entry already exists for this date');
    }
    throw err;
  }
}

export async function updateDailyJournal(
  userId: string,
  journalId: string,
  input: UpdateDailyJournalInput,
): Promise<SerializedDailyJournal> {
  const existing = await repo.findUserDailyJournalById(userId, journalId);
  if (!existing) throw notFound('Daily journal entry');

  if (existing.activityType === 'TRADE' && input.reason !== undefined) {
    throw new AppError(
      422,
      'BUSINESS_RULE_VIOLATION',
      'Cannot assign a No Trade Day reason to a date with recorded trades',
      [{ field: 'reason', message: 'reason is only valid for NO_TRADE entries' }],
    );
  }

  const updated = await repo.updateUserDailyJournal(userId, journalId, {
    ...(input.reason !== undefined ? { reason: input.reason } : {}),
    ...(input.reflection !== undefined ? { reflection: input.reflection } : {}),
  });
  if (!updated) throw notFound('Daily journal entry');
  return serializeDailyJournal(updated);
}

export async function deleteDailyJournal(userId: string, journalId: string): Promise<void> {
  const deleted = await repo.deleteUserDailyJournal(userId, journalId);
  if (!deleted) throw notFound('Daily journal entry');
}

export async function listDailyJournals(
  userId: string,
  query: ListDailyJournalsQuery,
): Promise<SerializedDailyJournal[]> {
  if (query.from && query.to && query.to < query.from) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid fields', [
      { field: 'to', message: 'to must not be earlier than from' },
    ]);
  }
  const rows = await repo.listUserDailyJournals(userId, {
    from: query.from ? parseDateKeyToUtcDate(query.from) : undefined,
    to: query.to ? parseDateKeyToUtcDate(query.to) : undefined,
  });
  return rows.map(serializeDailyJournal);
}

/**
 * Computes the user's global Trading Consistency Streak across ALL trading accounts + No Trade Days.
 * Rules:
 *  - Any recorded trade (WIN, LOSS, BREAKEVEN, or OPEN) qualifies its local date.
 *  - A confirmed No Trade Day qualifies its date.
 *  - Multiple trades and/or a journal record on the same date count as ONE qualifying day.
 *  - Streaks are global per user across all trading accounts.
 */
export async function getConsistencyStreak(
  userId: string,
  userTimezone: string,
  query: StreakQuery,
  now: Date = new Date(),
): Promise<StreakSummary> {
  const tz = safeTimezone(userTimezone);
  const todayKey = toUserDateKey(now, tz);

  const [trades, journals] = await Promise.all([
    repo.findAllUserTradeEntryTimes(userId),
    repo.listUserDailyJournals(userId),
  ]);

  const tradeCountByDate = new Map<string, number>();
  for (const t of trades) {
    const key = toUserDateKey(t.entryTime, tz);
    tradeCountByDate.set(key, (tradeCountByDate.get(key) ?? 0) + 1);
  }

  const journalByDate = new Map<string, DailyJournal>();
  for (const j of journals) {
    journalByDate.set(formatUtcDateColumn(j.activityDate), j);
  }

  const qualifyingSet = new Set<string>();
  for (const d of tradeCountByDate.keys()) {
    if (d <= todayKey) qualifyingSet.add(d);
  }
  for (const d of journalByDate.keys()) {
    if (d <= todayKey) qualifyingSet.add(d);
  }

  // Classify each qualifying date (TRADE takes precedence if trades exist on that date).
  let totalTradeDays = 0;
  let totalNoTradeDays = 0;
  for (const d of qualifyingSet) {
    const count = tradeCountByDate.get(d) ?? 0;
    const j = journalByDate.get(d);
    if (count > 0 || j?.activityType === 'TRADE') {
      totalTradeDays++;
    } else if (j?.activityType === 'NO_TRADE') {
      totalNoTradeDays++;
    }
  }

  // Current streak: consecutive days ending today, or ending yesterday if today isn't logged yet.
  let currentStreak = 0;
  let cursor = qualifyingSet.has(todayKey) ? todayKey : addCalendarDays(todayKey, -1);
  while (qualifyingSet.has(cursor)) {
    currentStreak++;
    cursor = addCalendarDays(cursor, -1);
  }

  // Longest streak across all historical qualifying dates.
  const sortedDates = [...qualifyingSet].sort();
  let longestStreak = 0;
  let run = 0;
  let prevDate: string | null = null;
  for (const d of sortedDates) {
    if (prevDate !== null && addCalendarDays(prevDate, 1) === d) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDate = d;
  }

  const todayTrades = tradeCountByDate.get(todayKey) ?? 0;
  const todayJournal = journalByDate.get(todayKey);
  const todayStatus: 'TRADE' | 'NO_TRADE' | 'NONE' =
    todayTrades > 0 || todayJournal?.activityType === 'TRADE'
      ? 'TRADE'
      : todayJournal?.activityType === 'NO_TRADE'
        ? 'NO_TRADE'
        : 'NONE';

  // Recent N-day timeline (newest first: today -> today - (historyDays - 1)).
  const history: StreakHistoryDay[] = [];
  for (let i = 0; i < query.historyDays; i++) {
    const date = addCalendarDays(todayKey, -i);
    const tradeCount = tradeCountByDate.get(date) ?? 0;
    const journal = journalByDate.get(date);
    const activityType: DailyActivityType | null =
      tradeCount > 0 || journal?.activityType === 'TRADE'
        ? 'TRADE'
        : journal?.activityType === 'NO_TRADE'
          ? 'NO_TRADE'
          : null;

    history.push({
      date,
      qualified: activityType !== null,
      activityType,
      tradeCount,
      journalId: journal?.id ?? null,
      reason: activityType === 'NO_TRADE' ? ((journal?.reason as NoTradeReason | null) ?? null) : null,
      reflection: journal?.reflection ?? null,
    });
  }

  return {
    currentStreak,
    longestStreak,
    totalQualifyingDays: qualifyingSet.size,
    totalTradeDays,
    totalNoTradeDays,
    today: todayKey,
    timezone: tz,
    todayStatus,
    history,
  };
}

/**
 * Reconciles an existing NO_TRADE daily_journals entry when a trade is subsequently recorded
 * or moved onto that date, preventing duplicate/conflicting daily records while preserving reflection.
 */
export async function reconcileTradeWithDailyJournal(
  userId: string,
  entryTime: Date,
  userTimezone?: string,
): Promise<void> {
  let tz = userTimezone;
  if (!tz) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    tz = user?.timezone ?? 'UTC';
  }
  const dateKey = toUserDateKey(entryTime, safeTimezone(tz));
  await repo.promoteNoTradeJournalToTrade(userId, parseDateKeyToUtcDate(dateKey));
}
