import { STATUS_META } from '../services/congestionEngine';
import type { Locale, TrafficSummaryResponse } from '../types/traffic';

interface NetworkOverviewProps {
  summary: TrafficSummaryResponse;
  locale: Locale;
}

export function NetworkOverview({ summary, locale }: NetworkOverviewProps) {
  const fastest = summary.fastestHarbourCrossing;

  const healthColor =
    summary.networkHealthScore >= 75
      ? 'text-emerald-600 dark:text-emerald-400'
      : summary.networkHealthScore >= 55
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';

  return (
    <section
      aria-label={locale === 'zh' ? '全港交通概覽' : 'Hong Kong Network Overview'}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-dark-card">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '路網暢通指數' : 'Network Health'}
        </p>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span className={`font-mono text-2xl font-semibold tabular-nums ${healthColor}`}>
            {summary.networkHealthScore}
          </span>
          <span className="text-xs text-slate-400">/ 100</span>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {locale === 'zh'
            ? `涵蓋 ${summary.totalCorridors} 條主要幹道`
            : `Across ${summary.totalCorridors} strategic routes`}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-dark-card">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '平均行車速度' : 'Avg Arterial Speed'}
        </p>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {summary.avgSpeedKmh.toFixed(1)}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">km/h</span>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '每 2 分鐘同步 TDAS' : '2-min TDAS telemetry cadence'}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-dark-card">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '擠塞路段' : 'Active Bottlenecks'}
        </p>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span
            className={`font-mono text-2xl font-semibold tabular-nums ${
              summary.activeBottlenecks > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.activeBottlenecks}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            / {summary.totalCorridors}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '擠塞或嚴重擠塞狀態' : 'Congested or severe status'}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-dark-card">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {locale === 'zh' ? '最快過海隧道' : 'Fastest Harbour Tunnel'}
        </p>
        {fastest ? (
          <>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="truncate text-base font-semibold text-slate-900 dark:text-slate-50">
                {locale === 'zh' ? fastest.nameZh : fastest.nameEn.split(' (')[0]}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                {fastest.journeyTimeMin.toFixed(1)} min
              </span>
              <span
                className={`inline-block h-2 w-2 rounded-full ${STATUS_META[fastest.status].dotClass}`}
              />
              <span className="tabular-nums">{fastest.currentSpeedKmh.toFixed(0)} km/h</span>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-400">—</p>
        )}
      </div>
    </section>
  );
}
