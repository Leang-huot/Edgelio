import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useAccounts } from '@/features/accounts/AccountContext';
import { ApiError } from '@/lib/api-client';
import { deleteTradeImage } from './images.service';
import { getTrade } from './trades.service';
import type {
  CreateTradePayload,
  Trade,
  TradeDirection,
  TradeImage,
  TradeOutcome,
} from './trades.types';

interface TradeFormModalProps {
  trade?: Trade | null;
  onClose: () => void;
  onSave: (payload: CreateTradePayload, tradeId: string | undefined, files: File[]) => Promise<void>;
}

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nowDatetimeLocal(): string {
  return toDatetimeLocal(new Date().toISOString());
}

function fromDatetimeLocal(local: string): string | null {
  if (!local.trim()) return null;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function resolveInitialNoteSections(trade?: Trade | null) {
  if (!trade) {
    return { before: '', during: '', after: '' };
  }
  const hasStructured = Boolean(
    trade.beforeTradeNotes || trade.duringTradeNotes || trade.afterTradeNotes,
  );
  if (hasStructured) {
    return {
      before: trade.beforeTradeNotes ?? '',
      during: trade.duringTradeNotes ?? '',
      after: trade.afterTradeNotes ?? '',
    };
  }
  if (trade.notes) {
    return trade.outcome === 'OPEN'
      ? { before: trade.notes, during: '', after: '' }
      : { before: '', during: '', after: trade.notes };
  }
  return { before: '', during: '', after: '' };
}

const SESSIONS = ['', 'ASIAN', 'LONDON', 'NEWYORK'];

export function TradeFormModal({ trade, onClose, onSave }: TradeFormModalProps) {
  const isEdit = Boolean(trade);
  const { accounts, activeAccountId } = useAccounts();
  const initialNotes = resolveInitialNoteSections(trade);

  const [accountId, setAccountId] = useState(trade?.accountId ?? activeAccountId ?? '');
  const [instrument, setInstrument] = useState(trade?.instrument ?? '');
  const [direction, setDirection] = useState<TradeDirection>(trade?.direction ?? 'BUY');
  const [outcome, setOutcome] = useState<TradeOutcome>(trade?.outcome ?? 'OPEN');
  const [entryPrice, setEntryPrice] = useState(trade?.entryPrice ?? '');
  const [exitPrice, setExitPrice] = useState(trade?.exitPrice ?? '');
  const [stopLoss, setStopLoss] = useState(trade?.stopLoss ?? '');
  const [takeProfit, setTakeProfit] = useState(trade?.takeProfit ?? '');
  const [positionSize, setPositionSize] = useState(trade?.positionSize ?? '');
  const [pnl, setPnl] = useState(trade?.pnl ?? '');
  const [riskReward, setRiskReward] = useState(trade?.riskReward ?? '');
  const [entryTime, setEntryTime] = useState(trade ? toDatetimeLocal(trade.entryTime) : nowDatetimeLocal());
  const [exitTime, setExitTime] = useState(toDatetimeLocal(trade?.exitTime));
  const [tradingSession, setTradingSession] = useState(trade?.tradingSession ?? '');
  const [strategy, setStrategy] = useState(trade?.strategy ?? '');
  const [beforeTradeNotes, setBeforeTradeNotes] = useState(initialNotes.before);
  const [duringTradeNotes, setDuringTradeNotes] = useState(initialNotes.during);
  const [afterTradeNotes, setAfterTradeNotes] = useState(initialNotes.after);
  const [existingImages, setExistingImages] = useState<TradeImage[]>(trade?.images ?? []);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isClosed = outcome !== 'OPEN';

  useEffect(() => {
    if (!trade?.id) return;
    if (trade.images) {
      setExistingImages(trade.images);
      return;
    }
    let active = true;
    getTrade(trade.id)
      .then((detail) => {
        if (active && detail.images) setExistingImages(detail.images);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [trade]);

  async function handleDeleteExistingImage(img: TradeImage) {
    const ok = window.confirm(`Remove screenshot "${img.originalFilename ?? 'image'}"?`);
    if (!ok) return;
    try {
      await deleteTradeImage(img.id);
      setExistingImages((prev) => prev.filter((i) => i.id !== img.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete screenshot');
    }
  }

  function handleFilePick(e: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length > 0) {
      setQueuedFiles((prev) => [...prev, ...picked]);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsedEntry = fromDatetimeLocal(entryTime);
    if (!parsedEntry) {
      setFieldErrors({ entryTime: 'Valid entry time is required' });
      return;
    }

    let normalizedPnl = pnl.trim() ? pnl.trim() : null;
    if (normalizedPnl !== null) {
      const n = Number(normalizedPnl);
      if (outcome === 'LOSS' && n > 0) normalizedPnl = `-${normalizedPnl.replace(/^\+/, '')}`;
      else if (outcome === 'WIN' && n < 0) normalizedPnl = normalizedPnl.replace(/^-/, '');
    }

    const payload: CreateTradePayload = {
      ...(accountId ? { accountId } : {}),
      instrument: instrument.trim().toUpperCase(),
      direction,
      outcome,
      entryPrice: entryPrice.trim() ? entryPrice.trim() : null,
      exitPrice: exitPrice.trim() ? exitPrice.trim() : null,
      stopLoss: stopLoss.trim() ? stopLoss.trim() : null,
      takeProfit: takeProfit.trim() ? takeProfit.trim() : null,
      positionSize: positionSize.trim() ? positionSize.trim() : null,
      pnl: normalizedPnl,
      riskReward: riskReward.trim() ? riskReward.trim() : null,
      entryTime: parsedEntry,
      exitTime: fromDatetimeLocal(exitTime),
      tradingSession: tradingSession.trim() ? tradingSession.trim() : null,
      strategy: strategy.trim() ? strategy.trim() : null,
      notes: null,
      beforeTradeNotes: beforeTradeNotes.trim() ? beforeTradeNotes.trim() : null,
      duringTradeNotes: duringTradeNotes.trim() ? duringTradeNotes.trim() : null,
      afterTradeNotes: afterTradeNotes.trim() ? afterTradeNotes.trim() : null,
    };

    setSubmitting(true);
    try {
      await onSave(payload, trade?.id, queuedFiles);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const mapped: Record<string, string> = {};
        for (const d of err.details) {
          if (d.field) mapped[d.field] = d.message;
        }
        setFieldErrors(mapped);
      } else {
        setError('Failed to save trade. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    'w-full rounded-xl border border-dark-outline-variant bg-dark-surface-container-low px-3 py-2 text-sm text-dark-on-surface placeholder-dark-outline transition-colors focus:border-dark-primary focus:outline-none';
  const monoInputCls = `${inputCls} font-mono tabular-nums`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-dark-outline-variant/80 bg-dark-surface-container-lowest p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between border-b border-dark-outline-variant/50 pb-4">
          <div>
            <h2 id="trade-modal-title" className="font-headline text-xl font-semibold text-dark-on-surface">
              {isEdit ? `Edit ${trade?.instrument} Trade` : 'Log New Trade'}
            </h2>
            <p className="mt-0.5 text-xs text-dark-on-surface-variant">
              {isClosed
                ? 'Closed trades require exit time and realized P&L. Price fields are optional.'
                : 'Prices, position size, stop loss, and take profit are all optional.'}
            </p>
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
          {accounts.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Trading Account *
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                required
                className={inputCls}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency}){acc.broker ? ` · ${acc.broker}` : ''}
                  </option>
                ))}
              </select>
              {fieldErrors.accountId && <p className="mt-1 text-xs text-loss">{fieldErrors.accountId}</p>}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Instrument *
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
                placeholder="XAUUSD"
                className={`${inputCls} font-mono uppercase`}
              />
              {fieldErrors.instrument && <p className="mt-1 text-xs text-loss">{fieldErrors.instrument}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Direction *
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-dark-surface-container-low p-1">
                {(['BUY', 'SELL'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setDirection(dir)}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      direction === dir
                        ? dir === 'BUY'
                          ? 'bg-win-container text-on-win-container'
                          : 'bg-loss-container text-on-loss-container'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {dir}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Outcome *
              </label>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as TradeOutcome)}
                className={inputCls}
              >
                <option value="OPEN">OPEN</option>
                <option value="WIN">WIN</option>
                <option value="LOSS">LOSS</option>
                <option value="BREAKEVEN">BREAKEVEN</option>
              </select>
              {fieldErrors.outcome && <p className="mt-1 text-xs text-loss">{fieldErrors.outcome}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Entry Price
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder="2650.50"
                className={monoInputCls}
              />
              {fieldErrors.entryPrice && <p className="mt-1 text-xs text-loss">{fieldErrors.entryPrice}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Exit Price
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={exitPrice}
                onChange={(e) => setExitPrice(e.target.value)}
                placeholder="2660.50"
                className={monoInputCls}
              />
              {fieldErrors.exitPrice && <p className="mt-1 text-xs text-loss">{fieldErrors.exitPrice}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Position Size
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={positionSize}
                onChange={(e) => setPositionSize(e.target.value)}
                placeholder="0.10"
                className={monoInputCls}
              />
              {fieldErrors.positionSize && <p className="mt-1 text-xs text-loss">{fieldErrors.positionSize}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">Stop Loss</label>
              <input
                type="text"
                inputMode="decimal"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="2645.50"
                className={monoInputCls}
              />
              {fieldErrors.stopLoss && <p className="mt-1 text-xs text-loss">{fieldErrors.stopLoss}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">Take Profit</label>
              <input
                type="text"
                inputMode="decimal"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder="2665.50"
                className={monoInputCls}
              />
              {fieldErrors.takeProfit && <p className="mt-1 text-xs text-loss">{fieldErrors.takeProfit}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Realized P&amp;L {isClosed && <span className="text-dark-primary">*</span>}
              </label>
              <input
                type="text"
                inputMode="decimal"
                required={isClosed}
                value={pnl}
                onChange={(e) => setPnl(e.target.value)}
                placeholder="100.00"
                className={monoInputCls}
              />
              {fieldErrors.pnl && <p className="mt-1 text-xs text-loss">{fieldErrors.pnl}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Risk / Reward (R)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={riskReward}
                onChange={(e) => setRiskReward(e.target.value)}
                placeholder="2.00"
                className={monoInputCls}
              />
              {fieldErrors.riskReward && <p className="mt-1 text-xs text-loss">{fieldErrors.riskReward}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Entry Time *
              </label>
              <input
                type="datetime-local"
                required
                value={entryTime}
                onChange={(e) => setEntryTime(e.target.value)}
                className={monoInputCls}
              />
              {fieldErrors.entryTime && <p className="mt-1 text-xs text-loss">{fieldErrors.entryTime}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">
                Exit Time {isClosed && <span className="text-dark-primary">*</span>}
              </label>
              <input
                type="datetime-local"
                required={isClosed}
                value={exitTime}
                onChange={(e) => setExitTime(e.target.value)}
                className={monoInputCls}
              />
              {fieldErrors.exitTime && <p className="mt-1 text-xs text-loss">{fieldErrors.exitTime}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">Session</label>
              <select
                value={SESSIONS.includes(tradingSession) ? tradingSession : ''}
                onChange={(e) => setTradingSession(e.target.value)}
                className={inputCls}
              >
                <option value="">None</option>
                <option value="ASIAN">ASIAN</option>
                <option value="LONDON">LONDON</option>
                <option value="NEWYORK">NEWYORK</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-dark-on-surface-variant">Strategy</label>
              <input
                type="text"
                maxLength={100}
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                placeholder="Liquidity Sweep"
                className={inputCls}
              />
              {fieldErrors.strategy && <p className="mt-1 text-xs text-loss">{fieldErrors.strategy}</p>}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-low/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-dark-on-surface uppercase">
                Trade Comment Notes
              </span>
              <span className="text-[11px] text-dark-on-surface-variant">3 stages · optional</span>
            </div>

            <div>
              <label
                htmlFor="before-trade-notes"
                className="mb-1.5 flex items-center gap-2 text-xs font-medium text-dark-on-surface"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-dark-primary-container text-[11px] font-semibold text-dark-on-primary-container">
                  1
                </span>
                <span>Before Trade</span>
                <span className="text-[11px] font-normal text-dark-on-surface-variant">
                  · Pre-trade plan &amp; setup
                </span>
              </label>
              <textarea
                id="before-trade-notes"
                rows={2}
                maxLength={10000}
                value={beforeTradeNotes}
                onChange={(e) => setBeforeTradeNotes(e.target.value)}
                placeholder="Setup rationale, market bias, confluences, and entry plan…"
                className={inputCls}
              />
              {fieldErrors.beforeTradeNotes && (
                <p className="mt-1 text-xs text-loss">{fieldErrors.beforeTradeNotes}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="during-trade-notes"
                className="mb-1.5 flex items-center gap-2 text-xs font-medium text-dark-on-surface"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-dark-tertiary-container text-[11px] font-semibold text-dark-on-tertiary-container">
                  2
                </span>
                <span>During Trade</span>
                <span className="text-[11px] font-normal text-dark-on-surface-variant">
                  · Execution &amp; management
                </span>
              </label>
              <textarea
                id="during-trade-notes"
                rows={2}
                maxLength={10000}
                value={duringTradeNotes}
                onChange={(e) => setDuringTradeNotes(e.target.value)}
                placeholder="Live execution notes, stop/target adjustments, and emotions while in trade…"
                className={inputCls}
              />
              {fieldErrors.duringTradeNotes && (
                <p className="mt-1 text-xs text-loss">{fieldErrors.duringTradeNotes}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="after-trade-notes"
                className="mb-1.5 flex items-center gap-2 text-xs font-medium text-dark-on-surface"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-win-container text-[11px] font-semibold text-on-win-container">
                  3
                </span>
                <span>After Trade</span>
                <span className="text-[11px] font-normal text-dark-on-surface-variant">
                  · Post-trade review &amp; lessons
                </span>
              </label>
              <textarea
                id="after-trade-notes"
                rows={2}
                maxLength={10000}
                value={afterTradeNotes}
                onChange={(e) => setAfterTradeNotes(e.target.value)}
                placeholder="Post-trade review, what went well or wrong, and key takeaways…"
                className={inputCls}
              />
              {fieldErrors.afterTradeNotes && (
                <p className="mt-1 text-xs text-loss">{fieldErrors.afterTradeNotes}</p>
              )}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="block text-xs font-medium text-dark-on-surface-variant">
                Chart Screenshots <span className="text-dark-outline">(optional · PNG, JPG, WebP, max 5 MB)</span>
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handleFilePick}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-full border border-dark-outline-variant bg-dark-surface-container-low px-3 py-1 text-xs font-medium text-dark-on-surface transition-colors hover:border-dark-primary hover:text-dark-primary"
              >
                <span className="material-symbols-outlined text-[15px]">add_photo_alternate</span>
                Add Screenshot
              </button>
            </div>

            {existingImages.length > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {existingImages.map((img) => (
                  <div
                    key={img.id}
                    className="group relative overflow-hidden rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low"
                  >
                    <a href={img.url} target="_blank" rel="noreferrer" className="block">
                      <img
                        src={img.url}
                        alt={img.originalFilename ?? 'Saved screenshot'}
                        className="h-24 w-full object-cover"
                      />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteExistingImage(img)}
                      aria-label={`Remove ${img.originalFilename ?? 'screenshot'}`}
                      className="absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-dark-background/80 text-dark-on-surface-variant transition-colors hover:bg-loss-container hover:text-on-loss-container"
                    >
                      <span className="material-symbols-outlined text-[14px]">delete</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {queuedFiles.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-dark-outline-variant/80 bg-dark-surface-container-low/40 px-4 py-3 text-xs text-dark-on-surface-variant transition-colors hover:border-dark-primary hover:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[18px] text-dark-outline">image</span>
                Click to attach chart screenshot(s)
              </button>
            ) : (
              <ul className="space-y-1.5">
                {queuedFiles.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low px-3 py-2 text-xs"
                  >
                    <span className="truncate font-mono text-dark-on-surface">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="ml-2 text-dark-on-surface-variant hover:text-loss"
                      aria-label={`Remove ${f.name}`}
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  </li>
                ))}
              </ul>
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
              {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create trade'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
