import { STATUS_META } from '../services/congestionEngine';
import type { CorridorSnapshot, Locale } from '../types/traffic';

interface HarbourTunnelCompareProps {
  corridors: CorridorSnapshot[];
  locale: Locale;
  onSelectCorridor: (corridor: CorridorSnapshot) => void;
}

export function HarbourTunnelCompare({
  corridors,
  locale,
  onSelectCorridor,
}: HarbourTunnelCompareProps) {
  const tunnels = corridors
    .filter((c) => c.isHarbourCrossing)
    .sort((a, b) => a.journeyTimeMin - b.journeyTimeMin);

  if (tunnels.length === 0) return null;

  const fastestId = tunnels[0]?.id;

  return (
    <section
      aria-label={locale === 'zh' ? '三條過海隧道比較' : 'Cross-Harbour Tunnel Comparison'}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-dark-card"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {locale === 'zh' ? '過海隧道實時比較' : 'Cross-Harbour Tunnels'}
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '按預計時間排序' : 'Sorted by journey time'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {tunnels.map((tunnel) => {
          const meta = STATUS_META[tunnel.status];
          const isFastest = tunnel.id === fastestId;

          return (
            <button
              key={tunnel.id}
              type="button"
              onClick={() => onSelectCorridor(tunnel)}
              className="group flex flex-col justify-between rounded-lg border border-slate-200/90 bg-slate-50/70 p-3 text-left transition hover:border-slate-400 hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/50 dark:hover:border-slate-500 dark:hover:bg-slate-800/70"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {tunnel.routeBadge}
                    </span>
                    {isFastest && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {locale === 'zh' ? '最快' : 'Fastest'}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {locale === 'zh' ? tunnel.nameZh : tunnel.nameEn.split(' (')[0]}
                  </p>
                </div>
                <span
                  className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`}
                  title={locale === 'zh' ? meta.labelZh : meta.labelEn}
                />
              </div>

              <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                <div>
                  <span className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    {tunnel.journeyTimeMin.toFixed(1)}
                  </span>
                  <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">
                    min
                  </span>
                </div>
                <div className="text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                  {tunnel.currentSpeedKmh.toFixed(0)} km/h
                  {tunnel.delayMin > 0 && (
                    <span className="ml-1.5 text-amber-600 dark:text-amber-400">
                      +{tunnel.delayMin.toFixed(1)}m
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
