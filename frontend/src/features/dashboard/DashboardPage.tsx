import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAccounts } from '@/features/accounts/AccountContext';
import {
  getOverview,
  getPerformance,
  type AnalyticsOverview,
  type AnalyticsPeriod,
  type PerformancePoint,
} from '@/features/analytics/analytics.service';
import { useAuth } from '@/features/auth/AuthContext';
import { ConsistencyStreakCard } from '@/features/daily-journal/ConsistencyStreakCard';
import { getConsistencyStreak } from '@/features/daily-journal/daily-journal.service';
import {
  getNoTradeReasonLabel,
  toTimezoneDateKey,
  type DailyJournalEntry,
  type StreakSummary,
} from '@/features/daily-journal/daily-journal.types';
import { NoTradeDayModal } from '@/features/daily-journal/NoTradeDayModal';
import { listTrades } from '@/features/trades/trades.service';
import type { Trade } from '@/features/trades/trades.types';
import { ApiError } from '@/lib/api-client';

type RangePreset = 'all' | '30d' | 'month';

interface DashboardPageProps {
  onOpenTrades: () => void;
  onOpenCalendar: () => void;
}

function rangeBounds(preset: RangePreset): { from?: string; to?: string } {
  const now = new Date();
  if (preset === 'all') return {};
  if (preset === '30d') {
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString() };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from: start.toISOString(), to: end.toISOString() };
}

function fmtShortDate(iso: string, period: AnalyticsPeriod): string {
  const d = new Date(iso);
  if (period === 'month') {
    return d.toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function DashboardPage({ onOpenTrades, onOpenCalendar }: DashboardPageProps) {
  const { user } = useAuth();
  const { activeAccountId, activeAccount, loading: accountsLoading } = useAccounts();
  const [preset, setPreset] = useState<RangePreset>('all');
  const [period, setPeriod] = useState<AnalyticsPeriod>('day');
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [series, setSeries] = useState<PerformancePoint[]>([]);
  const [recentTrades, setRecentTrades] = useState<Trade[]>([]);
  const [streak, setStreak] = useState<StreakSummary | null>(null);
  const [noTradeModalDate, setNoTradeModalDate] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const userTimezone = streak?.timezone ?? user?.timezone ?? 'UTC';
  const todayKey = streak?.today ?? toTimezoneDateKey(new Date(), userTimezone);

  useEffect(() => {
    if (accountsLoading || !activeAccountId) return;
    let active = true;
    setLoading(true);
    setError(null);
    const bounds = rangeBounds(preset);

    Promise.all([
      getOverview({ ...bounds, accountId: activeAccountId }),
      getPerformance({ period, ...bounds, accountId: activeAccountId }),
      listTrades({ limit: 5, sort: 'entryTime:desc', ...bounds, accountId: activeAccountId }),
      getConsistencyStreak(30),
    ])
      .then(([ov, perf, recent, st]) => {
        if (!active) return;
        setOverview(ov);
        setSeries(perf.data);
        setRecentTrades(recent.data);
        setStreak(st);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Failed to load analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [preset, period, activeAccountId, accountsLoading]);

  const chartData = useMemo(
    () =>
      series.map((p) => ({
        label: fmtShortDate(p.periodStart, period),
        periodStart: p.periodStart,
        netPnl: Number(p.netPnl),
        cumulativePnl: Number(p.cumulativePnl),
        trades: p.totalTrades,
      })),
    [series, period],
  );

  const netPnlNum = overview ? Number(overview.netPnl) : 0;
  const currency = overview?.currency ?? 'USD';

  return (
    <div className="flex flex-col gap-8">
      {/* Header & Range Switcher */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-semibold tracking-tight text-dark-on-surface">
            Trading Journal Overview
          </h1>
          <p className="mt-1 text-sm text-dark-on-surface-variant">
            {activeAccount
              ? `${activeAccount.name}${activeAccount.broker ? ` · ${activeAccount.broker}` : ''} (${activeAccount.currency})`
              : 'Performance summary, equity curve, and recent executions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full bg-dark-surface-container-lowest p-1 border border-dark-outline-variant/60 text-xs">
            {(
              [
                ['all', 'All Time'],
                ['30d', 'Last 30 Days'],
                ['month', 'This Month'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                  preset === key
                    ? 'bg-dark-surface-container-high text-dark-on-surface shadow-sm'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenCalendar}
            className="inline-flex items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-container-lowest px-4 py-2 text-xs font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container"
          >
            <span className="material-symbols-outlined text-[16px] text-dark-primary">calendar_month</span>
            Calendar
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-loss/40 bg-loss-container/40 px-4 py-3 text-sm text-on-loss-container">
          {error}
        </div>
      )}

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

      {/* Global Consistency Streak Card + Streak History */}
      <ConsistencyStreakCard
        streak={streak}
        loading={loading && !streak}
        onLogNoTradeDay={(date) => setNoTradeModalDate(date ?? todayKey)}
      />

      {/* Hero KPI Strip (4 Equal-Height Cards matching UI.zip) */}
      <section aria-label="Key trading metrics" className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-sm">
          <header className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-dark-on-surface-variant">Total Win Rate</span>
            <span className="rounded-full bg-dark-surface-container px-2.5 py-0.5 font-mono text-xs text-dark-on-surface-variant tabular-nums">
              {overview ? `${overview.wins}W / ${overview.losses}L` : '—'}
            </span>
          </header>
          <div>
            <p className="font-mono text-3xl font-semibold text-dark-on-surface tabular-nums">
              {loading ? '…' : overview?.winRate !== null && overview?.winRate !== undefined ? `${overview.winRate.toFixed(1)}%` : '—'}
            </p>
            <p className="mt-1 text-xs text-dark-on-surface-variant">
              Excludes {overview?.breakeven ?? 0} BE &amp; {overview?.openTrades ?? 0} open
            </p>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-sm">
          <header className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-dark-on-surface-variant">Net P&amp;L</span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-xs tabular-nums ${
                netPnlNum > 0
                  ? 'bg-win-container text-on-win-container'
                  : netPnlNum < 0
                    ? 'bg-loss-container text-on-loss-container'
                    : 'bg-dark-surface-container text-dark-on-surface-variant'
              }`}
            >
              {currency}
            </span>
          </header>
          <div>
            <p
              className={`font-mono text-3xl font-semibold tabular-nums ${
                netPnlNum > 0 ? 'text-win' : netPnlNum < 0 ? 'text-loss' : 'text-dark-on-surface'
              }`}
            >
              {loading ? '…' : `${netPnlNum > 0 ? '+' : ''}${netPnlNum.toFixed(2)}`}
            </p>
            <p className="mt-1 text-xs text-dark-on-surface-variant">Realized closed P&amp;L</p>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-sm">
          <header className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-dark-on-surface-variant">Profit Factor</span>
            <span className="material-symbols-outlined text-[18px] text-dark-primary">monitoring</span>
          </header>
          <div>
            <p className="font-mono text-3xl font-semibold text-dark-on-surface tabular-nums">
              {loading
                ? '…'
                : overview?.profitFactor !== null && overview?.profitFactor !== undefined
                  ? overview.profitFactor.toFixed(2)
                  : '—'}
            </p>
            <p className="mt-1 font-mono text-xs text-dark-on-surface-variant tabular-nums">
              Avg R: {overview?.avgRiskReward !== null && overview?.avgRiskReward !== undefined ? `${overview.avgRiskReward.toFixed(2)}R` : '—'}
            </p>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-sm">
          <header className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-dark-on-surface-variant">Total Trades</span>
            <span className="rounded-full bg-dark-tertiary-container px-2.5 py-0.5 text-xs font-medium text-dark-on-tertiary-container">
              {overview?.openTrades ?? 0} Open
            </span>
          </header>
          <div>
            <p className="font-mono text-3xl font-semibold text-dark-on-surface tabular-nums">
              {loading ? '…' : overview?.totalTrades ?? 0}
            </p>
            <p className="mt-1 text-xs text-dark-on-surface-variant">Logged in selected range</p>
          </div>
        </article>
      </section>

      {/* Charts Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Cumulative Equity Curve */}
        <article className="flex flex-col gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-sm">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-lg font-semibold text-dark-on-surface">Equity Curve</h2>
              <p className="text-xs text-dark-on-surface-variant">Cumulative P&amp;L ({currency})</p>
            </div>
            <div className="flex rounded-full bg-dark-surface-container-low p-0.5 text-xs">
              {(['day', 'week', 'month'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-full px-3 py-1 capitalize transition-colors ${
                    period === p
                      ? 'bg-dark-surface-container-high text-dark-on-surface'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </header>

          <div className="h-64 w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-dark-on-surface-variant">
                No performance data in this range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8B7CFF" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8B7CFF" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#2C3039" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" stroke="#737781" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#737781" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#181C24',
                      border: '1px solid #2C3039',
                      borderRadius: '12px',
                      color: '#EEF0FC',
                      fontSize: '12px',
                    }}
                    formatter={(value: number) => [`${value > 0 ? '+' : ''}${value.toFixed(2)} ${currency}`, 'Cumulative P&L']}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativePnl"
                    stroke="#8B7CFF"
                    strokeWidth={2}
                    fill="url(#equityGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        {/* Period P&L Bar Chart */}
        <article className="flex flex-col gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-sm">
          <header>
            <h2 className="font-headline text-lg font-semibold text-dark-on-surface">
              P&amp;L by {period === 'day' ? 'Day' : period === 'week' ? 'Week' : 'Month'}
            </h2>
            <p className="text-xs text-dark-on-surface-variant">Net realized return per bucket</p>
          </header>

          <div className="h-64 w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-dark-on-surface-variant">
                No performance data in this range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#2C3039" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" stroke="#737781" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#737781" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#181C24',
                      border: '1px solid #2C3039',
                      borderRadius: '12px',
                      color: '#EEF0FC',
                      fontSize: '12px',
                    }}
                    formatter={(value: number) => [`${value > 0 ? '+' : ''}${value.toFixed(2)} ${currency}`, 'Net P&L']}
                  />
                  <Bar dataKey="netPnl" radius={[6, 6, 0, 0]}>
                    {chartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.netPnl >= 0 ? '#4ADE80' : '#F87171'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      </section>

      {/* Recent Trades Preview */}
      <section className="overflow-hidden rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest shadow-sm">
        <header className="flex items-center justify-between border-b border-dark-outline-variant/50 px-6 py-4">
          <div>
            <h2 className="font-headline text-lg font-semibold text-dark-on-surface">Recent Trades</h2>
            <p className="text-xs text-dark-on-surface-variant">Latest 5 executions</p>
          </div>
          <button
            type="button"
            onClick={onOpenTrades}
            className="inline-flex items-center gap-1 text-xs font-medium text-dark-primary hover:underline"
          >
            View all trades
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </button>
        </header>

        {recentTrades.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-dark-on-surface-variant">
            No trades recorded in this range.
          </div>
        ) : (
          <ul className="divide-y divide-dark-outline-variant/30">
            {recentTrades.map((t) => {
              const pnl = t.pnl !== null ? Number(t.pnl) : null;
              return (
                <li
                  key={t.id}
                  onClick={onOpenTrades}
                  className="flex cursor-pointer items-center justify-between gap-4 px-6 py-3.5 transition-colors hover:bg-dark-surface-container-low/80"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                        t.direction === 'BUY' ? 'bg-win-container/60 text-win' : 'bg-loss-container/60 text-loss'
                      }`}
                    >
                      {t.direction}
                    </span>
                    <div>
                      <p className="font-mono text-sm font-semibold text-dark-on-surface">{t.instrument}</p>
                      <p className="text-xs text-dark-on-surface-variant">
                        {t.strategy ?? 'No strategy'} ·{' '}
                        {new Date(t.entryTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        pnl === null
                          ? 'text-dark-on-surface-variant'
                          : pnl > 0
                            ? 'text-win'
                            : pnl < 0
                              ? 'text-loss'
                              : 'text-dark-on-surface'
                      }`}
                    >
                      {pnl === null ? t.outcome : `${pnl > 0 ? '+' : ''}${pnl.toFixed(2)} ${t.currency}`}
                    </p>
                    {t.riskReward && (
                      <p className="font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        {Number(t.riskReward).toFixed(2)}R
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {noTradeModalDate && (
        <NoTradeDayModal
          initialDate={noTradeModalDate}
          maxDate={todayKey}
          timezone={userTimezone}
          onClose={() => setNoTradeModalDate(null)}
          onSaved={async (saved: DailyJournalEntry) => {
            const updated = await getConsistencyStreak(30);
            setStreak(updated);
            setConfirmationMsg(
              `No Trade Day confirmed for ${saved.activityDate} (${getNoTradeReasonLabel(saved.reason)}) — Global streak: ${updated.currentStreak} ${updated.currentStreak === 1 ? 'day' : 'days'}.`,
            );
          }}
        />
      )}
    </div>
  );
}
