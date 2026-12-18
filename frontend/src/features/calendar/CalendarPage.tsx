import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccounts } from '@/features/accounts/AccountContext';
import { getPerformance, type PerformancePoint } from '@/features/analytics/analytics.service';
import { useAuth } from '@/features/auth/AuthContext';
import {
  deleteDailyJournal,
  getConsistencyStreak,
  listDailyJournals,
} from '@/features/daily-journal/daily-journal.service';
import {
  getNoTradeReasonLabel,
  getNoTradeReasonShortLabel,
  toTimezoneDateKey,
  type DailyJournalEntry,
  type StreakSummary,
} from '@/features/daily-journal/daily-journal.types';
import { NoTradeDayModal } from '@/features/daily-journal/NoTradeDayModal';
import { uploadTradeImage } from '@/features/trades/images.service';
import { TradeDetailDrawer } from '@/features/trades/TradeDetailDrawer';
import { TradeFormModal } from '@/features/trades/TradeFormModal';
import * as tradesService from '@/features/trades/trades.service';
import type { CreateTradePayload, Trade } from '@/features/trades/trades.types';
import { ApiError } from '@/lib/api-client';

type CalendarTab = 'daily' | 'monthly';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function utcDateKey(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function currencySymbol(code: string): string {
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  return `${code} `;
}

function fmtMoney(amount: number, code: string, showPlus = false): string {
  const sym = currencySymbol(code);
  const abs = Math.abs(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (amount < 0) return `-${sym}${abs}`;
  if (amount > 0 && showPlus) return `+${sym}${abs}`;
  return `${sym}${abs}`;
}

function fmtShortTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface CalendarDayCell {
  date: Date;
  key: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isSaturday: boolean;
}

interface CalendarWeekRow {
  weekIndex: number;
  label: string;
  isOverflowMonth: boolean;
  days: CalendarDayCell[];
  weekPnl: number;
  weekTrades: number;
}

export function CalendarPage() {
  const { user } = useAuth();
  const { activeAccountId, loading: accountsLoading } = useAccounts();
  const now = new Date();
  const userTimezone = user?.timezone ?? 'UTC';
  const todayKey = toTimezoneDateKey(now, userTimezone);

  const [tab, setTab] = useState<CalendarTab>('daily');
  const [year, setYear] = useState(() => Number(todayKey.slice(0, 4)));
  const [monthIdx, setMonthIdx] = useState(() => Number(todayKey.slice(5, 7)) - 1); // 0..11

  const [dailyBuckets, setDailyBuckets] = useState<PerformancePoint[]>([]);
  const [monthlyBuckets, setMonthlyBuckets] = useState<PerformancePoint[]>([]);
  const [monthTrades, setMonthTrades] = useState<Trade[]>([]);
  const [journalEntries, setJournalEntries] = useState<DailyJournalEntry[]>([]);
  const [streak, setStreak] = useState<StreakSummary | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [noTradeModalState, setNoTradeModalState] = useState<{
    date: string;
    entry?: DailyJournalEntry | null;
  } | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);

  // Compute the full 6-week (42-day) grid bounds (Monday-start) so leading/trailing days also have accurate weekly totals.
  const gridBounds = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(year, monthIdx, 1));
    const firstDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
    const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;
    const gridStart = new Date(Date.UTC(year, monthIdx, 1 - leadingBlanks));
    const gridEnd = new Date(Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth(), gridStart.getUTCDate() + 42));
    return { gridStart, gridEnd };
  }, [year, monthIdx]);

  useEffect(() => {
    setSelectedDay(null);
    setSelectedTrade(null);
  }, [activeAccountId]);

  const loadData = useCallback(async () => {
    if (accountsLoading || !activeAccountId) return;
    setLoading(true);
    setError(null);
    try {
      if (tab === 'daily') {
        const monthFrom = new Date(Date.UTC(year, monthIdx, 1) - 14 * 3600_000).toISOString();
        const monthTo = new Date(Date.UTC(year, monthIdx + 1, 1) + 14 * 3600_000).toISOString();
        const [perf, tradesRes, journalsRes, streakRes] = await Promise.all([
          getPerformance({
            period: 'day',
            from: new Date(gridBounds.gridStart.getTime() - 14 * 3600_000).toISOString(),
            to: new Date(gridBounds.gridEnd.getTime() + 14 * 3600_000).toISOString(),
            accountId: activeAccountId,
          }),
          tradesService.listTrades({
            from: monthFrom,
            to: monthTo,
            accountId: activeAccountId,
            limit: 100,
            sort: 'entryTime:desc',
          }),
          listDailyJournals({
            from: utcDateKey(gridBounds.gridStart),
            to: utcDateKey(gridBounds.gridEnd),
          }),
          getConsistencyStreak(30),
        ]);
        setDailyBuckets(perf.data);
        setCurrency(perf.meta.currency);
        const monthPrefix = `${year}-${pad2(monthIdx + 1)}-`;
        setMonthTrades(
          tradesRes.data.filter((t) => toTimezoneDateKey(t.entryTime, perf.meta.timezone).startsWith(monthPrefix)),
        );
        setJournalEntries(journalsRes);
        setStreak(streakRes);
      } else {
        const from = new Date(Date.UTC(year, 0, 1) - 14 * 3600_000).toISOString();
        const to = new Date(Date.UTC(year + 1, 0, 1) + 14 * 3600_000).toISOString();
        const [perf, streakRes] = await Promise.all([
          getPerformance({
            period: 'month',
            from,
            to,
            accountId: activeAccountId,
          }),
          getConsistencyStreak(30),
        ]);
        setMonthlyBuckets(perf.data);
        setCurrency(perf.meta.currency);
        setStreak(streakRes);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load calendar data');
    } finally {
      setLoading(false);
    }
  }, [tab, year, monthIdx, gridBounds, activeAccountId, accountsLoading]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const dailyMap = useMemo(() => {
    const map = new Map<string, PerformancePoint>();
    for (const p of dailyBuckets) {
      map.set(p.periodStart.slice(0, 10), p);
    }
    return map;
  }, [dailyBuckets]);

  const journalMap = useMemo(() => {
    const map = new Map<string, DailyJournalEntry>();
    for (const j of journalEntries) {
      map.set(j.activityDate, j);
    }
    return map;
  }, [journalEntries]);

  const monthlyMap = useMemo(() => {
    const map = new Map<number, PerformancePoint>();
    for (const p of monthlyBuckets) {
      const m = Number(p.periodStart.slice(5, 7)) - 1;
      map.set(m, p);
    }
    return map;
  }, [monthlyBuckets]);

  // Build 6 weeks x 7 days (Mo..Su), computing per-week P&L & trade count for the Saturday column.
  const weeks = useMemo<CalendarWeekRow[]>(() => {
    const rows: CalendarWeekRow[] = [];
    let currentMonthWeekNum = 0;

    for (let w = 0; w < 6; w++) {
      const days: CalendarDayCell[] = [];
      let weekPnl = 0;
      let weekTrades = 0;

      for (let d = 0; d < 7; d++) {
        const date = new Date(
          Date.UTC(
            gridBounds.gridStart.getUTCFullYear(),
            gridBounds.gridStart.getUTCMonth(),
            gridBounds.gridStart.getUTCDate() + w * 7 + d,
          ),
        );
        const key = utcDateKey(date);
        const inCurrentMonth = date.getUTCFullYear() === year && date.getUTCMonth() === monthIdx;
        const bucket = dailyMap.get(key);
        if (bucket && inCurrentMonth) {
          weekPnl += Number(bucket.netPnl);
          weekTrades += bucket.totalTrades;
        }
        days.push({
          date,
          key,
          day: date.getUTCDate(),
          inCurrentMonth,
          isToday: key === todayKey,
          isSaturday: d === 5,
        });
      }

      const hasCurrentMonthDay = days.some((c) => c.inCurrentMonth);
      let label: string;
      if (hasCurrentMonthDay) {
        currentMonthWeekNum++;
        label = `Week ${currentMonthWeekNum}`;
      } else {
        label = 'Week 1';
      }

      rows.push({
        weekIndex: w,
        label,
        isOverflowMonth: !hasCurrentMonthDay,
        days,
        weekPnl,
        weekTrades,
      });
    }
    return rows;
  }, [gridBounds, year, monthIdx, dailyMap, todayKey]);

  const monthlyPnl = useMemo(() => {
    let total = 0;
    const prefix = `${year}-${pad2(monthIdx + 1)}-`;
    for (const b of dailyBuckets) {
      if (b.periodStart.startsWith(prefix)) {
        total += Number(b.netPnl);
      }
    }
    return total;
  }, [dailyBuckets, year, monthIdx]);

  const visibleTrades = useMemo(() => {
    if (!selectedDay) return monthTrades;
    return monthTrades.filter((t) => toTimezoneDateKey(t.entryTime, userTimezone) === selectedDay);
  }, [monthTrades, selectedDay, userTimezone]);

  const selectedDayJournal = selectedDay ? (journalMap.get(selectedDay) ?? null) : null;

  function stepMonth(delta: number) {
    const next = new Date(Date.UTC(year, monthIdx + delta, 1));
    setYear(next.getUTCFullYear());
    setMonthIdx(next.getUTCMonth());
    setSelectedDay(null);
  }

  function jumpToday() {
    setYear(Number(todayKey.slice(0, 4)));
    setMonthIdx(Number(todayKey.slice(5, 7)) - 1);
    setSelectedDay(null);
  }

  async function handleDeleteJournalEntry(entry: DailyJournalEntry) {
    const ok = window.confirm(`Remove No Trade Day record for ${entry.activityDate}?`);
    if (!ok) return;
    try {
      await deleteDailyJournal(entry.id);
      setConfirmationMsg(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove daily journal entry');
    }
  }

  async function handleSaveTrade(
    payload: CreateTradePayload,
    tradeId: string | undefined,
    files: File[],
  ): Promise<void> {
    const saved = tradeId
      ? await tradesService.updateTrade(tradeId, payload)
      : await tradesService.createTrade(payload);

    for (const file of files) {
      await uploadTradeImage(saved.id, file);
    }

    if (selectedTrade?.id === saved.id) {
      const refreshed = await tradesService.getTrade(saved.id);
      setSelectedTrade(refreshed);
    }
    await loadData();
  }

  async function handleDeleteTrade(trade: Trade) {
    const ok = window.confirm(`Delete ${trade.instrument} (${trade.direction}) trade?`);
    if (!ok) return;
    await tradesService.deleteTrade(trade.id);
    setSelectedTrade(null);
    await loadData();
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Top Bar: Title + Streak Pill + No Trade Day Action + Daily/Monthly View Toggle */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-headline text-2xl font-semibold tracking-tight text-dark-on-surface">
              Trading Calendar
            </h1>
            {streak && (
              <span className="inline-flex items-center gap-1 rounded-full border border-dark-tertiary/40 bg-dark-tertiary-container/40 px-2.5 py-0.5 text-xs font-semibold text-dark-on-tertiary-container">
                <span className="material-symbols-outlined text-[15px] text-dark-tertiary" aria-hidden="true">
                  local_fire_department
                </span>
                {streak.currentStreak}d Streak
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-dark-on-surface-variant">
            Click any day to inspect trades or No Trade Day reflections. Weekly totals appear in the Saturday column.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              setNoTradeModalState({
                date: selectedDay && selectedDay <= todayKey ? selectedDay : todayKey,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-dark-tertiary/50 bg-dark-tertiary-container/30 px-3.5 py-1.5 text-xs font-semibold text-dark-on-tertiary-container transition-colors hover:bg-dark-tertiary-container/60"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              shield
            </span>
            No Trade Day
          </button>

          <div
            role="tablist"
            aria-label="Calendar granularity"
            className="inline-flex rounded-full border border-dark-outline-variant/60 bg-dark-surface-container-low p-1 text-xs font-medium"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'daily'}
              onClick={() => setTab('daily')}
              className={`rounded-full px-4 py-1.5 transition-colors ${
                tab === 'daily'
                  ? 'bg-dark-surface-container-lowest text-dark-on-surface shadow-sm'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              Daily Calendar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'monthly'}
              onClick={() => setTab('monthly')}
              className={`rounded-full px-4 py-1.5 transition-colors ${
                tab === 'monthly'
                  ? 'bg-dark-surface-container-lowest text-dark-on-surface shadow-sm'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              Monthly Summary
            </button>
          </div>
        </div>
      </section>

      {confirmationMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-win/40 bg-win-container/30 px-4 py-3 text-sm text-on-win-container"
        >
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-win" aria-hidden="true">
              check_circle
            </span>
            <span>{confirmationMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmationMsg(null)}
            aria-label="Dismiss confirmation"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-dark-on-surface-variant hover:text-dark-on-surface"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-loss/40 bg-loss-container/40 px-4 py-3 text-sm text-on-loss-container">
          {error}
        </div>
      )}

      {tab === 'daily' ? (
        <>
          {/* Main Calendar Card (TopstepX-inspired layout) */}
          <section className="rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-5 shadow-sm">
            {/* Centered Monthly P/L Header */}
            <div className="mb-4 text-center">
              <p className="font-headline text-base font-semibold text-dark-on-surface">
                Monthly P/L:{' '}
                <span
                  className={`font-mono tabular-nums ${
                    monthlyPnl > 0 ? 'text-win' : monthlyPnl < 0 ? 'text-loss' : 'text-dark-on-surface'
                  }`}
                >
                  {fmtMoney(monthlyPnl, currency)}
                </span>
              </p>
            </div>

            {/* Month Controls Row */}
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  aria-label="Previous month"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-dark-outline-variant/60 bg-dark-surface-container-low text-dark-on-surface-variant transition-colors hover:bg-dark-surface-container hover:text-dark-on-surface"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                </button>
                <span className="min-w-[88px] text-center text-sm font-medium text-dark-on-surface">
                  {SHORT_MONTHS[monthIdx]} {year}
                </span>
                <button
                  type="button"
                  onClick={() => stepMonth(1)}
                  aria-label="Next month"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-dark-outline-variant/60 bg-dark-surface-container-low text-dark-on-surface-variant transition-colors hover:bg-dark-surface-container hover:text-dark-on-surface"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                </button>
              </div>

              <button
                type="button"
                onClick={jumpToday}
                className="rounded-md border border-dark-outline-variant/70 bg-dark-surface-container px-3.5 py-1.5 text-xs font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container-high"
              >
                Today
              </button>
            </div>

            {/* Weekday Header Row */}
            <div className="mb-2 grid grid-cols-7 text-center text-xs font-medium text-dark-on-surface-variant">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            {/* 6x7 Unified Bordered Calendar Grid */}
            {loading ? (
              <div className="py-24 text-center text-sm text-dark-on-surface-variant">Loading calendar…</div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-dark-outline-variant/60">
                {weeks.map((week) => (
                  <div
                    key={week.weekIndex}
                    className="grid grid-cols-7 divide-x divide-dark-outline-variant/50 border-b border-dark-outline-variant/50 last:border-b-0"
                  >
                    {week.days.map((cell) => {
                      const bucket = cell.inCurrentMonth ? dailyMap.get(cell.key) : undefined;
                      const journal = cell.inCurrentMonth ? journalMap.get(cell.key) : undefined;
                      const isNoTradeCell = journal?.activityType === 'NO_TRADE';
                      const dayPnl = bucket ? Number(bucket.netPnl) : null;
                      const isSelected = selectedDay === cell.key;

                      // Background tint for active trading days, completed No Trade Days, or dimmed overflow cells
                      let cellBg = cell.inCurrentMonth
                        ? 'bg-dark-background/70 hover:bg-dark-surface-container-low/80'
                        : 'bg-dark-background/40';

                      if (cell.inCurrentMonth && !cell.isSaturday) {
                        if (bucket) {
                          if (dayPnl! > 0) cellBg = 'bg-win-container/30 hover:bg-win-container/40';
                          else if (dayPnl! < 0) cellBg = 'bg-loss-container/30 hover:bg-loss-container/40';
                          else cellBg = 'bg-dark-surface-container/60 hover:bg-dark-surface-container';
                        } else if (isNoTradeCell) {
                          cellBg = 'bg-dark-tertiary-container/25 hover:bg-dark-tertiary-container/35';
                        }
                      }

                      const highlightRing = isSelected
                        ? 'ring-2 ring-inset ring-dark-primary'
                        : cell.isToday
                          ? 'ring-1 ring-inset ring-sky-400/90'
                          : '';

                      return (
                        <button
                          key={cell.key}
                          type="button"
                          disabled={!cell.inCurrentMonth}
                          onClick={() => {
                            if (!cell.inCurrentMonth) return;
                            setSelectedDay((prev) => (prev === cell.key ? null : cell.key));
                          }}
                          className={`flex min-h-[86px] flex-col items-center justify-between px-1.5 py-2 text-center transition-colors disabled:cursor-default ${cellBg} ${highlightRing}`}
                        >
                          {/* Centered Day Number (+ compact No Trade indicator on Saturday if logged) */}
                          <div className="flex items-center gap-1">
                            <span
                              className={`font-mono text-xs tabular-nums ${
                                cell.inCurrentMonth
                                  ? cell.isToday
                                    ? 'font-semibold text-sky-300'
                                  : 'text-dark-on-surface-variant'
                                  : 'text-dark-outline/40'
                              }`}
                            >
                              {cell.day}
                            </span>
                            {cell.isSaturday && isNoTradeCell && (
                              <span
                                title={`No Trade Day: ${getNoTradeReasonLabel(journal.reason)}`}
                                className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-dark-tertiary-container text-dark-tertiary"
                              >
                                <span className="material-symbols-outlined text-[11px]" aria-hidden="true">
                                  shield
                                </span>
                              </span>
                            )}
                          </div>

                          {/* Saturday Column: Weekly Summary (matching TopstepX reference) */}
                          {cell.isSaturday ? (
                            <div
                              className={`flex flex-col items-center ${
                                week.isOverflowMonth ? 'opacity-35' : ''
                              }`}
                            >
                              <span className="text-[11px] font-medium text-dark-on-surface-variant">
                                {week.label}
                              </span>
                              <span
                                className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                                  week.weekPnl > 0
                                    ? 'text-win'
                                    : week.weekPnl < 0
                                      ? 'text-loss'
                                      : 'text-dark-on-surface'
                                }`}
                              >
                                {fmtMoney(week.weekPnl, currency)}
                              </span>
                              <span className="text-[11px] text-dark-on-surface-variant tabular-nums">
                                {week.weekTrades} {week.weekTrades === 1 ? 'trade' : 'trades'}
                              </span>
                            </div>
                          ) : bucket ? (
                            <div className="flex flex-col items-center">
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums ${
                                  dayPnl! > 0
                                    ? 'text-win'
                                    : dayPnl! < 0
                                      ? 'text-loss'
                                      : 'text-dark-on-surface'
                                }`}
                              >
                                {fmtMoney(dayPnl!, currency, true)}
                              </span>
                              <span className="text-[11px] text-dark-on-surface-variant tabular-nums">
                                {bucket.totalTrades} {bucket.totalTrades === 1 ? 'trade' : 'trades'}
                              </span>
                            </div>
                          ) : isNoTradeCell ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-dark-tertiary-container/80 px-2 py-0.5 text-[10px] font-semibold text-dark-on-tertiary-container">
                                <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                                  shield
                                </span>
                                No Trade
                              </span>
                              <span className="max-w-full truncate text-[10px] text-dark-on-surface-variant">
                                {getNoTradeReasonShortLabel(journal.reason)}
                              </span>
                            </div>
                          ) : (
                            <span className="h-4" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Bottom Trades Panel (matching TopstepX's Trades table under the calendar) */}
          <section className="overflow-hidden rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-dark-outline-variant/50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-sm font-semibold text-dark-on-surface">
                  {selectedDay ? `Trades on ${selectedDay}` : `Trades — ${FULL_MONTHS[monthIdx]} ${year}`}
                </h2>
                <span className="rounded-full bg-dark-surface-container px-2 py-0.5 font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                  {visibleTrades.length}
                </span>
              </div>

              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-xs font-medium text-dark-primary hover:underline"
                >
                  Show full month
                </button>
              )}
            </header>

            {selectedDayJournal && (
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dark-outline-variant/40 bg-dark-surface-container-low/60 px-5 py-3.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedDayJournal.activityType === 'NO_TRADE' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-dark-tertiary-container px-2.5 py-0.5 text-xs font-semibold text-dark-on-tertiary-container">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          shield
                        </span>
                        No Trade Day · {getNoTradeReasonLabel(selectedDayJournal.reason)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-win-container/70 px-2.5 py-0.5 text-xs font-semibold text-on-win-container">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          check_circle
                        </span>
                        Daily Reflection (Trade Day)
                      </span>
                    )}
                  </div>
                  {selectedDayJournal.reflection ? (
                    <p className="text-xs leading-relaxed whitespace-pre-wrap text-dark-on-surface">
                      {selectedDayJournal.reflection}
                    </p>
                  ) : (
                    <p className="text-xs text-dark-outline">No reflection recorded for this day.</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setNoTradeModalState({
                        date: selectedDayJournal.activityDate,
                        entry: selectedDayJournal,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-dark-outline-variant px-2.5 py-1 text-xs font-medium text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
                  >
                    <span className="material-symbols-outlined text-[14px]">edit</span>
                    Edit
                  </button>
                  {selectedDayJournal.activityType === 'NO_TRADE' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteJournalEntry(selectedDayJournal)}
                      className="inline-flex items-center gap-1 rounded-full border border-loss/40 px-2.5 py-1 text-xs font-medium text-loss transition-colors hover:bg-loss-container/40"
                    >
                      <span className="material-symbols-outlined text-[14px]">delete</span>
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-dark-outline-variant/40 text-dark-on-surface-variant">
                    <th className="px-4 py-2.5 font-medium">Instrument</th>
                    <th className="px-4 py-2.5 font-medium">Direction</th>
                    <th className="px-4 py-2.5 text-right font-medium">Size</th>
                    <th className="px-4 py-2.5 font-medium">Entry Time</th>
                    <th className="px-4 py-2.5 font-medium">Exit Time</th>
                    <th className="px-4 py-2.5 text-right font-medium">Entry Price</th>
                    <th className="px-4 py-2.5 text-right font-medium">Exit Price</th>
                    <th className="px-4 py-2.5 text-right font-medium">P&amp;L</th>
                    <th className="px-4 py-2.5 font-medium">Strategy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-outline-variant/30">
                  {visibleTrades.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-dark-on-surface-variant">
                        <p>
                          {selectedDay
                            ? selectedDayJournal?.activityType === 'NO_TRADE'
                              ? `Confirmed No Trade Day (${getNoTradeReasonLabel(selectedDayJournal.reason)}).`
                              : 'No trades logged on this date.'
                            : 'No trades logged in this month.'}
                        </p>
                        {selectedDay && !selectedDayJournal && selectedDay <= todayKey && (
                          <button
                            type="button"
                            onClick={() => setNoTradeModalState({ date: selectedDay })}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-dark-tertiary/50 bg-dark-tertiary-container/30 px-3.5 py-1.5 text-xs font-semibold text-dark-on-tertiary-container transition-colors hover:bg-dark-tertiary-container/60"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              shield
                            </span>
                            Log No Trade Day for {selectedDay}
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    visibleTrades.map((t) => {
                      const pnl = t.pnl !== null ? Number(t.pnl) : null;
                      return (
                        <tr
                          key={t.id}
                          onClick={async () => {
                            try {
                              setSelectedTrade(await tradesService.getTrade(t.id));
                            } catch {
                              setSelectedTrade(t);
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-dark-surface-container-low/80"
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-dark-on-surface">
                            {t.instrument}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                t.direction === 'BUY'
                                  ? 'bg-win-container/60 text-win'
                                  : 'bg-loss-container/60 text-loss'
                              }`}
                            >
                              {t.direction}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-dark-on-surface-variant tabular-nums">
                            {t.positionSize ?? '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-dark-on-surface-variant tabular-nums">
                            {fmtShortTime(t.entryTime)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-dark-on-surface-variant tabular-nums">
                            {fmtShortTime(t.exitTime)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-dark-on-surface tabular-nums">
                            {t.entryPrice ?? '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-dark-on-surface-variant tabular-nums">
                            {t.exitPrice ?? '—'}
                          </td>
                          <td
                            className={`whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                              pnl === null
                                ? 'text-dark-on-surface-variant'
                                : pnl > 0
                                  ? 'text-win'
                                  : pnl < 0
                                    ? 'text-loss'
                                    : 'text-dark-on-surface'
                            }`}
                          >
                            {pnl === null ? t.outcome : fmtMoney(pnl, t.currency, true)}
                          </td>
                          <td className="max-w-[160px] truncate px-4 py-2.5 text-dark-on-surface-variant">
                            {t.strategy ?? '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        /* Monthly Yearly Grid */
        <section className="flex flex-col gap-5">
          <div className="flex items-center justify-between rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest px-5 py-4 shadow-sm">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setYear((y) => y - 1)}
                aria-label="Previous year"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-dark-outline-variant/60 bg-dark-surface-container-low text-dark-on-surface-variant hover:bg-dark-surface-container hover:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
              </button>
              <h2 className="min-w-[70px] text-center font-headline text-lg font-semibold text-dark-on-surface">
                {year}
              </h2>
              <button
                type="button"
                onClick={() => setYear((y) => y + 1)}
                aria-label="Next year"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-dark-outline-variant/60 bg-dark-surface-container-low text-dark-on-surface-variant hover:bg-dark-surface-container hover:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </button>
            </div>
            <p className="text-xs text-dark-on-surface-variant">Click a month to inspect its daily calendar</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FULL_MONTHS.map((name, idx) => {
              const b = monthlyMap.get(idx);
              const pnl = b ? Number(b.netPnl) : null;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setMonthIdx(idx);
                    setTab('daily');
                    setSelectedDay(null);
                  }}
                  className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 text-left transition-colors ${
                    b
                      ? pnl! > 0
                        ? 'border-win/40 bg-win-container/20 hover:border-win'
                        : pnl! < 0
                          ? 'border-loss/40 bg-loss-container/20 hover:border-loss'
                          : 'border-dark-outline-variant/60 bg-dark-surface-container-lowest hover:border-dark-primary'
                      : 'border-dark-outline-variant/40 bg-dark-surface-container-lowest/60 hover:border-dark-outline'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-headline text-base font-semibold text-dark-on-surface">{name}</span>
                    {b && (
                      <span className="rounded-full bg-dark-surface-container px-2.5 py-0.5 font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                        {b.wins}W / {b.losses}L
                      </span>
                    )}
                  </div>
                  <div>
                    <p
                      className={`font-mono text-2xl font-semibold tabular-nums ${
                        pnl === null
                          ? 'text-dark-outline'
                          : pnl > 0
                            ? 'text-win'
                            : pnl < 0
                              ? 'text-loss'
                              : 'text-dark-on-surface'
                      }`}
                    >
                      {pnl === null ? '—' : fmtMoney(pnl, currency, true)}
                    </p>
                    <p className="mt-1 text-xs text-dark-on-surface-variant">
                      {b ? `${b.totalTrades} ${b.totalTrades === 1 ? 'trade' : 'trades'}` : 'No trades'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {noTradeModalState && (
        <NoTradeDayModal
          entry={noTradeModalState.entry}
          initialDate={noTradeModalState.date}
          maxDate={todayKey}
          timezone={streak?.timezone ?? userTimezone}
          onClose={() => setNoTradeModalState(null)}
          onSaved={async (saved) => {
            await loadData();
            setConfirmationMsg(
              `Saved daily journal for ${saved.activityDate}${saved.reason ? ` (${getNoTradeReasonLabel(saved.reason)})` : ''}.`,
            );
          }}
        />
      )}

      {editingTrade && (
        <TradeFormModal
          trade={editingTrade}
          onClose={() => setEditingTrade(null)}
          onSave={handleSaveTrade}
        />
      )}

      {selectedTrade && (
        <TradeDetailDrawer
          trade={selectedTrade}
          onClose={() => setSelectedTrade(null)}
          onEdit={(t) => setEditingTrade(t)}
          onDelete={handleDeleteTrade}
        />
      )}
    </div>
  );
}
