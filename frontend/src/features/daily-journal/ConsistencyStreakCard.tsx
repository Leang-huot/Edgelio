import { useState } from 'react';
import {
  getNoTradeReasonLabel,
  type StreakHistoryDay,
  type StreakSummary,
} from './daily-journal.types';

interface ConsistencyStreakCardProps {
  streak: StreakSummary | null;
  loading?: boolean;
  onLogNoTradeDay: (date?: string) => void;
}

function fmtHistoryDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function ConsistencyStreakCard({
  streak,
  loading,
  onLogNoTradeDay,
}: ConsistencyStreakCardProps) {
  const [historyExpanded, setHistoryExpanded] = useState(false);

  const recent14 = streak ? [...streak.history.slice(0, 14)].reverse() : [];
  const qualifyingHistory = streak ? streak.history.filter((d) => d.qualified) : [];

  return (
    <section
      aria-label="Global Trading Consistency Streak"
      className="rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Left: Streak Count & Global Badge */}
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              (streak?.currentStreak ?? 0) > 0
                ? 'bg-dark-tertiary-container text-dark-tertiary'
                : 'bg-dark-surface-container text-dark-outline'
            }`}
          >
            <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
              local_fire_department
            </span>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-lg font-semibold text-dark-on-surface">
                {loading
                  ? 'Loading streak…'
                  : `${streak?.currentStreak ?? 0} ${streak?.currentStreak === 1 ? 'Day' : 'Days'} Consistency Streak`}
              </h2>
              <span className="rounded-full bg-dark-surface-container px-2.5 py-0.5 text-[11px] font-medium text-dark-on-surface-variant">
                Global · All Accounts
              </span>
              {streak && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    streak.todayStatus === 'TRADE'
                      ? 'bg-win-container/70 text-on-win-container'
                      : streak.todayStatus === 'NO_TRADE'
                        ? 'bg-dark-tertiary-container/80 text-dark-on-tertiary-container'
                        : 'bg-dark-surface-container-high text-dark-on-surface-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                    {streak.todayStatus === 'NONE' ? 'schedule' : 'check_circle'}
                  </span>
                  {streak.todayStatus === 'TRADE'
                    ? 'Today: Trade Logged'
                    : streak.todayStatus === 'NO_TRADE'
                      ? 'Today: No Trade Day'
                      : 'Today: Not Logged Yet'}
                </span>
              )}
            </div>

            <p className="mt-1 text-xs text-dark-on-surface-variant">
              {streak ? (
                <>
                  Best streak:{' '}
                  <span className="font-mono font-semibold text-dark-on-surface tabular-nums">
                    {streak.longestStreak}d
                  </span>{' '}
                  · Active days:{' '}
                  <span className="font-mono text-dark-on-surface tabular-nums">
                    {streak.totalTradeDays} trade
                  </span>{' '}
                  +{' '}
                  <span className="font-mono text-dark-tertiary tabular-nums">
                    {streak.totalNoTradeDays} no-trade
                  </span>
                </>
              ) : (
                'Maintain your streak by logging trades or confirming disciplined No Trade Days.'
              )}
            </p>
          </div>
        </div>

        {/* Right: 14-day Mini Activity Strip + Actions */}
        <div className="flex flex-wrap items-center gap-3">
          {recent14.length > 0 && (
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1" aria-label="Last 14 days consistency strip">
                {recent14.map((day: StreakHistoryDay) => {
                  const boxCls =
                    day.activityType === 'TRADE'
                      ? 'bg-win border-win/60'
                      : day.activityType === 'NO_TRADE'
                        ? 'bg-dark-tertiary border-dark-tertiary/70'
                        : 'bg-dark-surface-container-high border-dark-outline-variant/60';
                  const tip =
                    day.activityType === 'TRADE'
                      ? `${day.date}: Trade Day (${day.tradeCount} ${day.tradeCount === 1 ? 'trade' : 'trades'})`
                      : day.activityType === 'NO_TRADE'
                        ? `${day.date}: No Trade Day — ${getNoTradeReasonLabel(day.reason)}`
                        : `${day.date}: No activity`;
                  return (
                    <span
                      key={day.date}
                      title={tip}
                      className={`h-3.5 w-3.5 rounded-xs border transition-transform hover:scale-125 ${boxCls}`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-2.5 text-[10px] text-dark-on-surface-variant">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-win" /> Trade
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-dark-tertiary" /> No Trade Day
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-dark-surface-container-high" /> Missed
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            {streak?.todayStatus === 'NONE' && (
              <button
                type="button"
                onClick={() => onLogNoTradeDay(streak.today)}
                className="inline-flex items-center gap-1.5 rounded-full border border-dark-tertiary/50 bg-dark-tertiary-container/40 px-3.5 py-1.5 text-xs font-semibold text-dark-on-tertiary-container transition-colors hover:bg-dark-tertiary-container/70"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  shield
                </span>
                No Trade Day
              </button>
            )}

            <button
              type="button"
              onClick={() => setHistoryExpanded((v) => !v)}
              aria-expanded={historyExpanded}
              className="inline-flex items-center gap-1 rounded-full border border-dark-outline-variant bg-dark-surface-container-low px-3 py-1.5 text-xs font-medium text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                history
              </span>
              Streak History
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                {historyExpanded ? 'expand_less' : 'expand_more'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Streak History Timeline showing both Trade Days & No Trade Days */}
      {historyExpanded && streak && (
        <div className="mt-4 border-t border-dark-outline-variant/50 pt-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wide text-dark-on-surface-variant uppercase">
              Recent Streak Activity (Last 30 Days)
            </h3>
            <span className="font-mono text-[11px] text-dark-on-surface-variant">
              Timezone: {streak.timezone}
            </span>
          </div>

          {qualifyingHistory.length === 0 ? (
            <p className="py-4 text-center text-xs text-dark-on-surface-variant">
              No qualifying days in the last 30 days yet. Log a trade or confirm a No Trade Day to start your streak!
            </p>
          ) : (
            <ul className="max-h-60 divide-y divide-dark-outline-variant/30 overflow-y-auto rounded-xl border border-dark-outline-variant/50 bg-dark-surface-container-low/50">
              {qualifyingHistory.map((item) => (
                <li
                  key={item.date}
                  className="flex flex-wrap items-start justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 font-mono text-xs font-medium text-dark-on-surface tabular-nums">
                      {fmtHistoryDate(item.date)}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.activityType === 'TRADE' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-win-container/60 px-2 py-0.5 text-[11px] font-semibold text-win">
                            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                              candlestick_chart
                            </span>
                            Trade Day ({item.tradeCount} {item.tradeCount === 1 ? 'trade' : 'trades'})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-dark-tertiary-container/70 px-2 py-0.5 text-[11px] font-semibold text-dark-on-tertiary-container">
                            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                              shield
                            </span>
                            No Trade Day · {getNoTradeReasonLabel(item.reason)}
                          </span>
                        )}
                      </div>
                      {item.reflection && (
                        <p className="mt-1 text-xs text-dark-on-surface-variant">{item.reflection}</p>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-dark-outline">{item.date}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
