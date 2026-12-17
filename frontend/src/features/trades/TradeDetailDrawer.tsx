import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ApiError } from '@/lib/api-client';
import { deleteTradeImage, uploadTradeImage } from './images.service';
import type { Trade, TradeImage } from './trades.types';

interface TradeDetailDrawerProps {
  trade: Trade;
  onClose: () => void;
  onEdit: (trade: Trade) => void;
  onDelete: (trade: Trade) => void;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtPnl(pnl: string | null, currency: string): string {
  if (pnl === null) return '—';
  const num = Number(pnl);
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(2)} ${currency}`;
}

export function TradeDetailDrawer({ trade, onClose, onEdit, onDelete }: TradeDetailDrawerProps) {
  const [images, setImages] = useState<TradeImage[]>(trade.images ?? []);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<TradeImage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setImages(trade.images ?? []);
    setUploadError(null);
  }, [trade]);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setUploadError(null);
    try {
      const created = await uploadTradeImage(trade.id, file);
      setImages((prev) => [...prev, created]);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Failed to upload screenshot');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteImage(img: TradeImage) {
    const ok = window.confirm(`Remove screenshot "${img.originalFilename ?? 'image'}"?`);
    if (!ok) return;
    setUploadError(null);
    try {
      await deleteTradeImage(img.id);
      setImages((prev) => prev.filter((i) => i.id !== img.id));
      if (lightboxImage?.id === img.id) setLightboxImage(null);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Failed to delete screenshot');
    }
  }

  const pnlNum = trade.pnl !== null ? Number(trade.pnl) : null;
  const hasStructuredNotes = Boolean(
    trade.beforeTradeNotes || trade.duringTradeNotes || trade.afterTradeNotes,
  );
  const beforeNote = hasStructuredNotes
    ? trade.beforeTradeNotes
    : trade.outcome === 'OPEN'
      ? trade.notes
      : null;
  const duringNote = hasStructuredNotes ? trade.duringTradeNotes : null;
  const afterNote = hasStructuredNotes
    ? trade.afterTradeNotes
    : trade.outcome !== 'OPEN'
      ? trade.notes
      : null;

  const noteSections = [
    {
      step: '1',
      title: 'Before Trade',
      subtitle: 'Pre-trade plan',
      badgeCls: 'bg-dark-primary-container text-dark-on-primary-container',
      value: beforeNote,
      emptyText: 'No before-trade notes recorded.',
    },
    {
      step: '2',
      title: 'During Trade',
      subtitle: 'In-trade management',
      badgeCls: 'bg-dark-tertiary-container text-dark-on-tertiary-container',
      value: duringNote,
      emptyText: 'No during-trade notes recorded.',
    },
    {
      step: '3',
      title: 'After Trade',
      subtitle: 'Post-trade review',
      badgeCls: 'bg-win-container text-on-win-container',
      value: afterNote,
      emptyText: 'No after-trade notes recorded.',
    },
  ] as const;

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label={`${trade.instrument} trade details`}
      >
        <div className="flex h-full w-full max-w-md flex-col border-l border-dark-outline-variant/60 bg-dark-surface-container-lowest p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4 border-b border-dark-outline-variant/50 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-xl font-semibold text-dark-on-surface">
                  {trade.instrument}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    trade.direction === 'BUY'
                      ? 'bg-win-container text-on-win-container'
                      : 'bg-loss-container text-on-loss-container'
                  }`}
                >
                  {trade.direction}
                </span>
                <span className="rounded-full bg-dark-surface-container px-2.5 py-0.5 text-xs font-medium text-dark-on-surface-variant">
                  {trade.outcome}
                </span>
              </div>
              <p className="mt-1 text-xs text-dark-on-surface-variant">
                {trade.accountName ? `${trade.accountName} · ` : ''}
                {trade.strategy || 'No strategy'} {trade.tradingSession ? `· ${trade.tradingSession}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail panel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto py-5">
            <div className="rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low p-4">
              <span className="text-xs text-dark-on-surface-variant">Realized P&amp;L</span>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  pnlNum === null
                    ? 'text-dark-on-surface-variant'
                    : pnlNum > 0
                      ? 'text-win'
                      : pnlNum < 0
                        ? 'text-loss'
                        : 'text-dark-on-surface'
                }`}
              >
                {fmtPnl(trade.pnl, trade.currency)}
              </p>
              {trade.riskReward && (
                <p className="mt-1 font-mono text-xs text-dark-on-surface-variant tabular-nums">
                  Realized R: {Number(trade.riskReward) > 0 ? '+' : ''}
                  {Number(trade.riskReward).toFixed(2)}R
                </p>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[
                ['Entry Price', trade.entryPrice ?? '—'],
                ['Exit Price', trade.exitPrice ?? '—'],
                ['Stop Loss', trade.stopLoss ?? '—'],
                ['Take Profit', trade.takeProfit ?? '—'],
                ['Position Size', trade.positionSize ?? '—'],
                ['Currency', trade.currency],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl border border-dark-outline-variant/50 bg-dark-surface-container-low/60 px-3.5 py-2.5"
                >
                  <dt className="text-xs text-dark-on-surface-variant">{label}</dt>
                  <dd className="mt-0.5 font-mono text-sm font-medium text-dark-on-surface tabular-nums">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="space-y-2 rounded-xl border border-dark-outline-variant/50 bg-dark-surface-container-low/60 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-dark-on-surface-variant">Entry Time</span>
                <span className="font-mono text-dark-on-surface tabular-nums">{fmtDate(trade.entryTime)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-dark-on-surface-variant">Exit Time</span>
                <span className="font-mono text-dark-on-surface tabular-nums">{fmtDate(trade.exitTime)}</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-medium text-dark-on-surface-variant">Trade Comment Notes</h3>
              {noteSections.map((sec) => (
                <div
                  key={sec.step}
                  className="rounded-xl border border-dark-outline-variant/50 bg-dark-surface-container-low/60 p-3.5"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${sec.badgeCls}`}
                      >
                        {sec.step}
                      </span>
                      <span className="text-xs font-semibold text-dark-on-surface">{sec.title}</span>
                    </div>
                    <span className="text-[11px] text-dark-on-surface-variant">{sec.subtitle}</span>
                  </div>
                  <div className="text-sm leading-relaxed whitespace-pre-wrap text-dark-on-surface">
                    {sec.value || <span className="text-xs text-dark-outline">{sec.emptyText}</span>}
                  </div>
                </div>
              ))}
            </div>

            {/* Chart Snapshots (Screenshots) Section */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-medium text-dark-on-surface-variant">
                  Chart Snapshots ({images.length})
                </h3>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-full border border-dark-outline-variant bg-dark-surface-container-low px-3 py-1 text-xs font-medium text-dark-on-surface transition-colors hover:border-dark-primary hover:text-dark-primary disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]">add_photo_alternate</span>
                  {uploading ? 'Uploading…' : 'Upload'}
                </button>
              </div>

              {uploadError && (
                <div className="mb-2 rounded-lg border border-loss/40 bg-loss-container/40 px-3 py-2 text-xs text-on-loss-container">
                  {uploadError}
                </div>
              )}

              {images.length === 0 ? (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-dark-outline-variant/80 bg-dark-surface-container-low/40 px-4 py-6 text-xs text-dark-on-surface-variant transition-colors hover:border-dark-primary hover:text-dark-on-surface"
                >
                  <span className="material-symbols-outlined text-[24px] text-dark-outline">
                    image
                  </span>
                  <span>Attach a chart screenshot (PNG, JPG, WebP · max 5 MB)</span>
                </button>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {images.map((img) => (
                    <div
                      key={img.id}
                      className="group relative overflow-hidden rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxImage(img)}
                        className="block w-full text-left"
                      >
                        <img
                          src={img.url}
                          alt={img.originalFilename ?? `${trade.instrument} chart snapshot`}
                          className="h-40 w-full object-cover"
                        />
                        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-dark-on-surface/90 px-2.5 py-1 text-xs font-medium text-dark-background">
                          <span className="material-symbols-outlined text-[14px]">zoom_in</span>
                          View Chart
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteImage(img)}
                        aria-label="Delete screenshot"
                        className="absolute top-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-dark-background/80 text-dark-on-surface-variant transition-colors hover:bg-loss-container hover:text-on-loss-container"
                      >
                        <span className="material-symbols-outlined text-[16px]">delete</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-dark-outline-variant/50 pt-4">
            <button
              type="button"
              onClick={() => onDelete(trade)}
              className="inline-flex items-center gap-1.5 rounded-full border border-loss/40 px-4 py-2 text-sm font-medium text-loss transition-colors hover:bg-loss-container/40"
            >
              <span className="material-symbols-outlined text-[18px]">delete</span>
              Delete
            </button>
            <button
              type="button"
              onClick={() => onEdit(trade)}
              className="inline-flex items-center gap-1.5 rounded-full bg-dark-primary px-5 py-2 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
            >
              <span className="material-symbols-outlined text-[18px]">edit</span>
              Edit trade
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Chart Snapshot Lightbox (matching UI.zip) */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Chart Snapshot"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl border border-dark-outline-variant/80 bg-dark-surface-container-lowest p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-headline text-lg font-semibold text-dark-on-surface">
                  {trade.instrument} · {trade.direction}
                </h3>
                <p className="text-xs text-dark-on-surface-variant">
                  {lightboxImage.originalFilename ?? 'Chart Snapshot'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close chart preview"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.originalFilename ?? 'Trade chart snapshot'}
              className="max-h-[75vh] w-full rounded-xl border border-dark-outline-variant/60 bg-dark-background object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}
