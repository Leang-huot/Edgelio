import { useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api-client';
import { createNoTradeDay, updateDailyJournal } from './daily-journal.service';
import {
  getNoTradeReasonLabel,
  NO_TRADE_REASON_OPTIONS,
  type DailyJournalEntry,
  type NoTradeReason,
} from './daily-journal.types';

interface NoTradeDayModalProps {
  /** Existing entry when editing a previously logged No Trade Day. */
  entry?: DailyJournalEntry | null;
  /** Default `YYYY-MM-DD` date (e.g. selected calendar day or today in user's timezone). */
  initialDate: string;
  /** Today's `YYYY-MM-DD` in user's timezone (used as max selectable date). */
  maxDate: string;
  timezone: string;
  onClose: () => void;
  onSaved: (saved: DailyJournalEntry) => Promise<void> | void;
}

export function NoTradeDayModal({
  entry,
  initialDate,
  maxDate,
  timezone,
  onClose,
  onSaved,
}: NoTradeDayModalProps) {
  const isEdit = Boolean(entry);
  const [activityDate, setActivityDate] = useState(entry?.activityDate ?? initialDate);
  const [reason, setReason] = useState<NoTradeReason>(entry?.reason ?? 'NO_VALID_SETUP');
  const [reflection, setReflection] = useState(entry?.reflection ?? '');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmedEntry, setConfirmedEntry] = useState<DailyJournalEntry | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    if (!activityDate || !/^\d{4}-\d{2}-\d{2}$/.test(activityDate)) {
      setFieldErrors({ activityDate: 'Please select a valid date' });
      return;
    }
    if (activityDate > maxDate) {
      setFieldErrors({ activityDate: `Date cannot be later than today (${maxDate})` });
      return;
    }

    setSubmitting(true);
    try {
      const trimmedReflection = reflection.trim() ? reflection.trim() : null;
      const saved =
        isEdit && entry
          ? await updateDailyJournal(entry.id, {
              ...(entry.activityType === 'NO_TRADE' ? { reason } : {}),
              reflection: trimmedReflection,
            })
          : await createNoTradeDay({
              activityDate,
              reason,
              reflection: trimmedReflection,
            });

      setConfirmedEntry(saved);
      await onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const mapped: Record<string, string> = {};
        for (const d of err.details) {
          if (d.field) mapped[d.field] = d.message;
        }
        setFieldErrors(mapped);
      } else {
        setError('Failed to save No Trade Day. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    'w-full rounded-xl border border-dark-outline-variant bg-dark-surface-container-low px-3 py-2 text-sm text-dark-on-surface placeholder-dark-outline transition-colors focus:border-dark-primary focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="no-trade-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-dark-outline-variant/80 bg-dark-surface-container-lowest p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-dark-outline-variant/50 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-dark-tertiary-container text-dark-on-tertiary-container">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                local_fire_department
              </span>
            </div>
            <div>
              <h2 id="no-trade-modal-title" className="font-headline text-xl font-semibold text-dark-on-surface">
                {confirmedEntry
                  ? 'No Trade Day Confirmed'
                  : isEdit
                    ? `Edit Journal · ${entry?.activityDate}`
                    : 'Log No Trade Day'}
              </h2>
              <p className="mt-0.5 text-xs text-dark-on-surface-variant">
                Discipline counts — protect capital and keep your global consistency streak alive ({timezone}).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-dark-surface-container-low text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {confirmedEntry ? (
          <div className="space-y-5">
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-win/40 bg-win-container/30 p-4 text-on-win-container"
            >
              <span className="material-symbols-outlined mt-0.5 text-[22px] text-win" aria-hidden="true">
                check_circle
              </span>
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-dark-on-surface">
                  Saved for <span className="font-mono">{confirmedEntry.activityDate}</span>
                </p>
                {confirmedEntry.reason && (
                  <p className="text-xs text-dark-on-surface-variant">
                    Reason: <span className="font-medium text-dark-on-surface">{getNoTradeReasonLabel(confirmedEntry.reason)}</span>
                  </p>
                )}
                {confirmedEntry.reflection && (
                  <p className="mt-2 rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low/80 p-3 text-xs whitespace-pre-wrap text-dark-on-surface">
                    {confirmedEntry.reflection}
                  </p>
                )}
                <p className="pt-1 text-xs text-win">
                  This day now qualifies toward your Global Trading Consistency Streak.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full bg-dark-primary px-5 py-2 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
              >
                <span className="material-symbols-outlined text-[18px]">done</span>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-xl border border-loss/40 bg-loss-container/40 px-3.5 py-2.5 text-sm text-on-loss-container"
              >
                <span className="material-symbols-outlined mt-0.5 text-[18px] text-loss">error</span>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {!isEdit && (
                <div>
                  <label
                    htmlFor="no-trade-date"
                    className="mb-1 block text-xs font-medium text-dark-on-surface-variant"
                  >
                    Activity Date *
                  </label>
                  <input
                    id="no-trade-date"
                    type="date"
                    required
                    max={maxDate}
                    value={activityDate}
                    onChange={(e) => setActivityDate(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                  {fieldErrors.activityDate && (
                    <p className="mt-1 text-xs text-loss">{fieldErrors.activityDate}</p>
                  )}
                </div>
              )}

              {(!isEdit || entry?.activityType === 'NO_TRADE') && (
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-dark-on-surface-variant">
                    Reason for Not Trading *
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {NO_TRADE_REASON_OPTIONS.map((opt) => {
                      const active = reason === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setReason(opt.value)}
                          aria-pressed={active}
                          className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-dark-primary bg-dark-primary-container/30 text-dark-on-surface'
                              : 'border-dark-outline-variant/70 bg-dark-surface-container-low text-dark-on-surface-variant hover:border-dark-outline hover:text-dark-on-surface'
                          }`}
                        >
                          <span
                            className={`material-symbols-outlined mt-0.5 text-[18px] ${
                              active ? 'text-dark-primary' : 'text-dark-outline'
                            }`}
                            aria-hidden="true"
                          >
                            {opt.icon}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-dark-on-surface">{opt.label}</p>
                            <p className="mt-0.5 text-[11px] text-dark-on-surface-variant">{opt.description}</p>
                          </div>
                          {active && (
                            <span className="material-symbols-outlined text-[18px] text-dark-primary" aria-hidden="true">
                              check_circle
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {fieldErrors.reason && <p className="mt-1 text-xs text-loss">{fieldErrors.reason}</p>}
                </div>
              )}

              <div>
                <label
                  htmlFor="no-trade-reflection"
                  className="mb-1 block text-xs font-medium text-dark-on-surface-variant"
                >
                  Daily Reflection <span className="text-dark-outline">(optional)</span>
                </label>
                <textarea
                  id="no-trade-reflection"
                  rows={3}
                  maxLength={5000}
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                  placeholder="What did the market show today? How was your patience and discipline?"
                  className={inputCls}
                />
                {fieldErrors.reflection && (
                  <p className="mt-1 text-xs text-loss">{fieldErrors.reflection}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-dark-outline-variant/50 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full border border-dark-outline-variant px-4 py-2 text-sm font-medium text-dark-on-surface-variant transition-colors hover:bg-dark-surface-container-low hover:text-dark-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-dark-primary px-5 py-2 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px]">check</span>
                  {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Confirm No Trade Day'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
