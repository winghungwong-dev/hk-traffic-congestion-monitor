import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  formatHongKongTime,
  STATUS_META,
} from '../services/congestionEngine';
import { fetchCorridorHistory } from '../services/tdasService';
import type { CorridorSnapshot, HistoryPoint, Locale } from '../types/traffic';

interface CorridorDetailDialogProps {
  corridor: CorridorSnapshot | null;
  locale: Locale;
  onClose: () => void;
}

export function CorridorDetailDialog({
  corridor,
  locale,
  onClose,
}: CorridorDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [hours, setHours] = useState<number>(6);
  const [points, setPoints] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (corridor) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [corridor]);

  useEffect(() => {
    if (!corridor) return;
    let cancelled = false;
    setLoading(true);

    fetchCorridorHistory(corridor, hours)
      .then((res) => {
        if (!cancelled) {
          setPoints(res.points);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [corridor, hours]);

  const meta = corridor ? STATUS_META[corridor.status] : STATUS_META.SMOOTH;

  // Build SVG polyline path for speed history chart
  const chartW = 520;
  const chartH = 140;
  const maxSpeed = corridor ? Math.max(corridor.speedLimitKmh, 80) : 100;

  const polyline =
    points.length > 1
      ? points
          .map((pt, idx) => {
            const x = (idx / (points.length - 1)) * chartW;
            const y = chartH - (Math.min(pt.speedKmh, maxSpeed) / maxSpeed) * (chartH - 16) - 8;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        // Light-dismiss when clicking on backdrop outside dialog box
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      aria-labelledby="corridor-dialog-title"
      className="corridor-dialog m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-surface-dark-card dark:text-slate-100"
    >
      {corridor && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {corridor.routeBadge}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                  {locale === 'zh' ? meta.labelZh : meta.labelEn}
                </span>
              </div>
              <h3
                id="corridor-dialog-title"
                className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-50"
              >
                {locale === 'zh' ? corridor.nameZh : corridor.nameEn}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {locale === 'zh' ? corridor.directionZh : corridor.directionEn} ·{' '}
                {corridor.lengthKm} km · {locale === 'zh' ? '車速限制' : 'Limit'}{' '}
                {corridor.speedLimitKmh} km/h
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={locale === 'zh' ? '關閉' : 'Close dialog'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'zh' ? '現時車速' : 'Current Speed'}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                {corridor.currentSpeedKmh.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-400">km/h</span>
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'zh' ? '擠塞指數' : 'Congestion Index'}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                {corridor.congestionIndex}
                <span className="text-xs font-normal text-slate-400"> / 100</span>
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {locale === 'zh' ? '預計行車時間' : 'Journey Time'}
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                {corridor.journeyTimeMin.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-400">min</span>
              </p>
            </div>
          </div>

          {/* SQLite Historical Speed Trend */}
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {locale === 'zh' ? '車速歷史走勢 (HKT)' : 'Speed Trend History (HKT)'}
              </h4>
              <div className="flex gap-1">
                {[1, 6, 24].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHours(h)}
                    className={`rounded px-2 py-0.5 font-mono text-xs font-medium ${
                      hours === h
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {h}h
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              {loading ? (
                <div className="flex h-[140px] items-center justify-center text-xs text-slate-400">
                  {locale === 'zh' ? '載入歷史記錄…' : 'Loading history…'}
                </div>
              ) : points.length < 2 ? (
                <div className="flex h-[140px] items-center justify-center text-xs text-slate-400">
                  {locale === 'zh' ? '暫無足夠數據點' : 'Not enough history samples yet'}
                </div>
              ) : (
                <>
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="h-36 w-full overflow-visible"
                    role="img"
                    aria-label="Corridor speed history sparkline"
                  >
                    {/* Free-flow reference line */}
                    <line
                      x1="0"
                      x2={chartW}
                      y1={
                        chartH -
                        (Math.min(corridor.freeFlowSpeedKmh, maxSpeed) / maxSpeed) *
                          (chartH - 16) -
                        8
                      }
                      y2={
                        chartH -
                        (Math.min(corridor.freeFlowSpeedKmh, maxSpeed) / maxSpeed) *
                          (chartH - 16) -
                        8
                      }
                      stroke="currentColor"
                      strokeDasharray="4 4"
                      className="text-slate-300 dark:text-slate-700"
                    />
                    <polyline
                      fill="none"
                      stroke={meta.hex}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polyline}
                    />
                  </svg>
                  <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{formatHongKongTime(points[0]!.capturedAt)}</span>
                    <span>
                      {locale === 'zh' ? '參考暢順車速 ' : 'Free-flow '}
                      {corridor.freeFlowSpeedKmh} km/h
                    </span>
                    <span>
                      {formatHongKongTime(points[points.length - 1]!.capturedAt)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {corridor.tdLinkIds.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>TDAS Link IDs: {corridor.tdLinkIds.join(', ')}</span>
              <span>
                {locale === 'zh' ? '最後採樣 ' : 'Captured '}
                {formatHongKongTime(corridor.capturedAt, true)} HKT
              </span>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
