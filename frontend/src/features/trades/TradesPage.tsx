import { useCallback, useEffect, useState } from 'react';
import { useAccounts } from '@/features/accounts/AccountContext';
import { getOverview, type AnalyticsOverview } from '@/features/analytics/analytics.service';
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
import { ApiError } from '@/lib/api-client';
import { uploadTradeImage } from './images.service';
import { TradeDetailDrawer } from './TradeDetailDrawer';
import { TradeFormModal } from './TradeFormModal';
import * as tradesService from './trades.service';
import type {
  CreateTradePayload,
  Trade,
  TradeListMeta,
  TradeOutcome,
  TradeSort,
} from './trades.types';

const PAGE_LIMIT = 15;

const OUTCOME_BADGE: Record<TradeOutcome, string> = {
  WIN: 'bg-win-container text-on-win-container',
  LOSS: 'bg-loss-container text-on-loss-container',
  BREAKEVEN: 'bg-dark-surface-container-high text-dark-on-surface-variant',
  OPEN: 'bg-dark-tertiary-container text-dark-on-tertiary-container',
};

function fmtEntryDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtPnl(pnl: string | null, currency: string): string {
  if (pnl === null) return '—';
  const n = Number(pnl);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(2)} ${currency}`;
}

export function TradesPage() {
  const { user } = useAuth();
  const { activeAccountId, activeAccount, loading: accountsLoading, refreshAccounts } = useAccounts();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [meta, setMeta] = useState<TradeListMeta>({ page: 1, limit: PAGE_LIMIT, total: 0 });
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [streak, setStreak] = useState<StreakSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [instrument, setInstrument] = useState('');
  const [outcome, setOutcome] = useState<TradeOutcome | ''>('');
  const [sort, setSort] = useState<TradeSort>('entryTime:desc');
  const [page, setPage] = useState(1);

  // Modals / Drawers
  const [formOpen, setFormOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
  const [noTradeModalDate, setNoTradeModalDate] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);

  const userTimezone = streak?.timezone ?? user?.timezone ?? 'UTC';
  const todayKey = streak?.today ?? toTimezoneDateKey(new Date(), userTimezone);

  // Reset pagination & open drawer when switching accounts.
  useEffect(() => {
    setPage(1);
    setSelectedTrade(null);
  }, [activeAccountId]);

  const loadTrades = useCallback(async () => {
    if (accountsLoading || !activeAccountId) return;
    setLoading(true);
    setError(null);
    try {
      const [res, ov, st] = await Promise.all([
        tradesService.listTrades({
          accountId: activeAccountId,
          instrument: instrument || undefined,
          outcome: outcome || undefined,
          sort,
          page,
          limit: PAGE_LIMIT,
        }),
        getOverview({ accountId: activeAccountId }),
        getConsistencyStreak(30),
      ]);
      setTrades(res.data);
      setMeta(res.meta);
      setOverview(ov);
      setStreak(st);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load trades');
    } finally {
      setLoading(false);
    }
  }, [activeAccountId, accountsLoading, instrument, outcome, sort, page]);

  useEffect(() => {
    loadTrades();
  }, [loadTrades]);

  const netPnlNum = overview ? Number(overview.netPnl) : 0;
  const currency = overview?.currency ?? activeAccount?.currency ?? trades[0]?.currency ?? 'USD';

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
    await Promise.all([loadTrades(), refreshAccounts()]);
  }

  async function handleDeleteTrade(trade: Trade) {
    const ok = window.confirm(`Delete ${trade.instrument} (${trade.direction}) trade? This cannot be undone.`);
    if (!ok) return;
    try {
      await tradesService.deleteTrade(trade.id);
      if (selectedTrade?.id === trade.id) setSelectedTrade(null);
      await Promise.all([loadTrades(), refreshAccounts()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete trade');
    }
  }

  async function handleViewTrade(trade: Trade) {
    try {
      const detail = await tradesService.getTrade(trade.id);
      setSelectedTrade(detail);
    } catch {
      setSelectedTrade(trade);
    }
  }

  async function handleNoTradeDaySaved(saved: DailyJournalEntry) {
    const updatedStreak = await getConsistencyStreak(30);
    setStreak(updatedStreak);
    setConfirmationMsg(
      `No Trade Day confirmed for ${saved.activityDate} (${getNoTradeReasonLabel(saved.reason)}) — Global streak: ${updatedStreak.currentStreak} ${updatedStreak.currentStreak === 1 ? 'day' : 'days'}.`,
    );
  }

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));

  return (
    <div className="flex flex-col gap-8">
      {/* Page Title & Primary Actions */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-semibold tracking-tight text-dark-on-surface">
            Trades Journal
          </h1>
          <p className="mt-1 text-sm text-dark-on-surface-variant">
            Log, review, and manage your trades with exact decimal precision.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setNoTradeModalDate(todayKey)}
            className="inline-flex items-center gap-2 rounded-full border border-dark-tertiary/50 bg-dark-tertiary-container/30 px-4 py-2.5 text-sm font-semibold text-dark-on-tertiary-container transition-colors hover:bg-dark-tertiary-container/60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              shield
            </span>
            No Trade Day
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTrade(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-dark-primary px-5 py-2.5 text-sm font-semibold text-dark-on-primary shadow-sm transition-opacity hover:opacity-90"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add
            </span>
            New Trade
          </button>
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

      {/* Global Consistency Streak Card + Streak History */}
      <ConsistencyStreakCard
        streak={streak}
        loading={loading && !streak}
        onLogNoTradeDay={(date) => setNoTradeModalDate(date ?? todayKey)}
      />

      {/* Hero KPI Strip (Live overall stats from /analytics/overview) */}
      <section aria-label="Overall summary metrics" className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-5 shadow-sm">
          <header className="flex items-center justify-between">
            <span className="text-xs font-medium text-dark-on-surface-variant">Total Win Rate</span>
            <span className="rounded-full bg-dark-surface-container px-2.5 py-0.5 font-mono text-xs text-dark-on-surface-variant tabular-nums">
              {overview ? `${overview.wins}W / ${overview.losses}L` : '—'}
            </span>
          </header>
          <p className="font-mono text-3xl font-semibold text-dark-on-surface tabular-nums">
            {overview?.winRate !== null && overview?.winRate !== undefined
              ? `${overview.winRate.toFixed(1)}%`
              : '—'}
          </p>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-5 shadow-sm">
          <header className="flex items-center justify-between">
            <span className="text-xs font-medium text-dark-on-surface-variant">Total Net P&amp;L</span>
            <span className="rounded-full bg-dark-surface-container px-2.5 py-0.5 font-mono text-xs text-dark-on-surface-variant">
              {currency}
            </span>
          </header>
          <p
            className={`font-mono text-3xl font-semibold tabular-nums ${
              netPnlNum > 0 ? 'text-win' : netPnlNum < 0 ? 'text-loss' : 'text-dark-on-surface'
            }`}
          >
            {netPnlNum > 0 ? '+' : ''}
            {netPnlNum.toFixed(2)}
          </p>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-5 shadow-sm">
          <header className="flex items-center justify-between">
            <span className="text-xs font-medium text-dark-on-surface-variant">Total Trades</span>
            <span className="material-symbols-outlined text-[18px] text-dark-primary" aria-hidden="true">
              receipt_long
            </span>
          </header>
          <p className="font-mono text-3xl font-semibold text-dark-on-surface tabular-nums">
            {overview?.totalTrades ?? meta.total}
          </p>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-5 shadow-sm">
          <header className="flex items-center justify-between">
            <span className="text-xs font-medium text-dark-on-surface-variant">Open Positions</span>
            <span className="rounded-full bg-dark-tertiary-container px-2.5 py-0.5 text-xs font-medium text-dark-on-tertiary-container">
              Active
            </span>
          </header>
          <p className="font-mono text-3xl font-semibold text-dark-on-surface tabular-nums">
            {overview?.openTrades ?? 0}
          </p>
        </article>
      </section>

      {/* Filter Bar + Trades Table Card */}
      <section className="overflow-hidden rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dark-outline-variant/50 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <span
                className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[18px] text-dark-outline"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                value={instrument}
                onChange={(e) => {
                  setInstrument(e.target.value);
                  setPage(1);
                }}
                placeholder="Instrument (e.g. XAUUSD)"
                className="w-52 rounded-full border border-dark-outline-variant bg-dark-surface-container-low py-1.5 pr-3.5 pl-9 font-mono text-xs text-dark-on-surface placeholder-dark-outline focus:border-dark-primary focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-full bg-dark-surface-container-low p-0.5 text-xs">
              {(['', 'OPEN', 'WIN', 'LOSS', 'BREAKEVEN'] as const).map((o) => (
                <button
                  key={o || 'ALL'}
                  type="button"
                  onClick={() => {
                    setOutcome(o);
                    setPage(1);
                  }}
                  className={`rounded-full px-3 py-1 font-medium transition-colors ${
                    outcome === o
                      ? 'bg-dark-surface-container-high text-dark-on-surface shadow-sm'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {o || 'All'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sort-trades" className="text-xs text-dark-on-surface-variant">
              Sort:
            </label>
            <select
              id="sort-trades"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as TradeSort);
                setPage(1);
              }}
              className="rounded-full border border-dark-outline-variant bg-dark-surface-container-low px-3 py-1.5 text-xs text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              <option value="entryTime:desc">Newest first</option>
              <option value="entryTime:asc">Oldest first</option>
              <option value="pnl:desc">Highest P&amp;L</option>
              <option value="pnl:asc">Lowest P&amp;L</option>
              <option value="instrument:asc">Instrument (A–Z)</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="m-4 rounded-xl border border-loss/40 bg-loss-container/40 px-4 py-3 text-sm text-on-loss-container">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-dark-outline-variant/50 text-xs font-medium text-dark-on-surface-variant">
                <th className="px-4 py-3">Entry Time</th>
                <th className="px-4 py-3">Instrument</th>
                <th className="px-4 py-3">Side</th>
                <th className="px-4 py-3 text-right">Entry</th>
                <th className="px-4 py-3 text-right">Exit</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3 text-right">P&amp;L</th>
                <th className="px-4 py-3 text-right">R:R</th>
                <th className="px-4 py-3">Strategy</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-outline-variant/30">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-sm text-dark-on-surface-variant">
                    Loading trades…
                  </td>
                </tr>
              ) : trades.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-14 text-center">
                    <span
                      className="material-symbols-outlined mb-2 block text-[32px] text-dark-outline"
                      aria-hidden="true"
                    >
                      candlestick_chart
                    </span>
                    <p className="text-sm font-medium text-dark-on-surface">No trades found</p>
                    <p className="mt-1 text-xs text-dark-on-surface-variant">
                      {instrument || outcome
                        ? 'Try clearing your active filters.'
                        : 'Click "New Trade" to log your first position.'}
                    </p>
                  </td>
                </tr>
              ) : (
                trades.map((t) => {
                  const pnlNum = t.pnl !== null ? Number(t.pnl) : null;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => handleViewTrade(t)}
                      className="cursor-pointer transition-colors hover:bg-dark-surface-container-low/80"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        {fmtEntryDate(t.entryTime)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-dark-on-surface">
                        {t.instrument}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                            t.direction === 'BUY'
                              ? 'bg-win-container/60 text-win'
                              : 'bg-loss-container/60 text-loss'
                          }`}
                        >
                          {t.direction}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-dark-on-surface tabular-nums">
                        {t.entryPrice ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        {t.exitPrice ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${OUTCOME_BADGE[t.outcome]}`}
                        >
                          {t.outcome}
                        </span>
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                          pnlNum === null
                            ? 'text-dark-on-surface-variant'
                            : pnlNum > 0
                              ? 'text-win'
                              : pnlNum < 0
                                ? 'text-loss'
                                : 'text-dark-on-surface'
                        }`}
                      >
                        {fmtPnl(t.pnl, t.currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        {t.riskReward !== null ? `${Number(t.riskReward).toFixed(2)}R` : '—'}
                      </td>
                      <td className="max-w-[160px] truncate px-4 py-3 text-xs text-dark-on-surface-variant">
                        {t.strategy ?? '—'}
                      </td>
                      <td
                        className="whitespace-nowrap px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTrade(t);
                              setFormOpen(true);
                            }}
                            aria-label={`Edit ${t.instrument}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-dark-on-surface-variant transition-colors hover:bg-dark-surface-container hover:text-dark-on-surface"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTrade(t)}
                            aria-label={`Delete ${t.instrument}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-dark-on-surface-variant transition-colors hover:bg-loss-container/50 hover:text-loss"
                          >
                            <span className="material-symbols-outlined text-[18px]">delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between border-t border-dark-outline-variant/50 px-4 py-3 text-xs text-dark-on-surface-variant">
          <span className="font-mono tabular-nums">
            Page {meta.page} of {totalPages} · {meta.total} total
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-full border border-dark-outline-variant px-3 py-1 font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container-low disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-full border border-dark-outline-variant px-3 py-1 font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container-low disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {formOpen && (
        <TradeFormModal
          trade={editingTrade}
          onClose={() => {
            setFormOpen(false);
            setEditingTrade(null);
          }}
          onSave={handleSaveTrade}
        />
      )}

      {noTradeModalDate && (
        <NoTradeDayModal
          initialDate={noTradeModalDate}
          maxDate={todayKey}
          timezone={userTimezone}
          onClose={() => setNoTradeModalDate(null)}
          onSaved={handleNoTradeDaySaved}
        />
      )}

      {selectedTrade && (
        <TradeDetailDrawer
          trade={selectedTrade}
          onClose={() => setSelectedTrade(null)}
          onEdit={(t) => {
            setEditingTrade(t);
            setFormOpen(true);
          }}
          onDelete={handleDeleteTrade}
        />
      )}
    </div>
  );
}
