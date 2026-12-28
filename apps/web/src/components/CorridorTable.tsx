import { ArrowDownRight, ArrowUpRight, Minus, Search } from 'lucide-react';
import {
  computeSpeedRatioPercent,
  STATUS_META,
} from '../services/congestionEngine';
import type {
  CongestionStatus,
  CorridorSnapshot,
  Locale,
  SortKey,
} from '../types/traffic';

interface CorridorTableProps {
  corridors: CorridorSnapshot[];
  search: string;
  statusFilter: 'ALL' | CongestionStatus;
  sortBy: SortKey;
  locale: Locale;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (status: 'ALL' | CongestionStatus) => void;
  onSortChange: (sort: SortKey) => void;
  onSelectCorridor: (corridor: CorridorSnapshot) => void;
}

export function CorridorTable({
  corridors,
  search,
  statusFilter,
  sortBy,
  locale,
  onSearchChange,
  onStatusFilterChange,
  onSortChange,
  onSelectCorridor,
}: CorridorTableProps) {
  return (
    <section
      aria-label={locale === 'zh' ? '主要幹道實時車速列表' : 'Major Roads Telemetry Table'}
      className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-surface-dark-card"
    >
      <div className="border-b border-slate-200 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {locale === 'zh' ? '幹道擠塞詳情' : 'Corridor Telemetry'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {locale === 'zh'
                ? `顯示 ${corridors.length} 條路段`
                : `Showing ${corridors.length} corridors`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400" />
              <input
                id="input-search-corridors"
                type="search"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  locale === 'zh' ? '搜尋道路或幹線…' : 'Search road or route…'
                }
                className="h-9 w-44 rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-52"
              />
            </label>

            <select
              id="select-status-filter"
              aria-label={locale === 'zh' ? '按狀態篩選' : 'Filter by congestion status'}
              value={statusFilter}
              onChange={(e) =>
                onStatusFilterChange(e.target.value as 'ALL' | CongestionStatus)
              }
              className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="ALL">{locale === 'zh' ? '全部狀態' : 'All statuses'}</option>
              <option value="SEVERE">{locale === 'zh' ? '嚴重擠塞' : 'Severe'}</option>
              <option value="CONGESTED">{locale === 'zh' ? '擠塞' : 'Congested'}</option>
              <option value="SLOW">{locale === 'zh' ? '緩慢' : 'Slow'}</option>
              <option value="SMOOTH">{locale === 'zh' ? '暢順' : 'Smooth'}</option>
            </select>

            <select
              id="select-sort-corridors"
              aria-label={locale === 'zh' ? '排序方式' : 'Sort corridors'}
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortKey)}
              className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="congestion">
                {locale === 'zh' ? '按擠塞程度' : 'Most congested'}
              </option>
              <option value="speed">{locale === 'zh' ? '按最低車速' : 'Slowest speed'}</option>
              <option value="delay">{locale === 'zh' ? '按延誤時間' : 'Longest delay'}</option>
              <option value="name">{locale === 'zh' ? '按道路名稱' : 'Road name'}</option>
            </select>
          </div>
        </div>
      </div>

      {corridors.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {locale === 'zh'
            ? '找不到符合篩選條件的幹道。'
            : 'No corridors match the active filters.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                <th scope="col" className="px-4 py-2.5">
                  {locale === 'zh' ? '主要幹道' : 'Corridor'}
                </th>
                <th scope="col" className="px-3 py-2.5">
                  {locale === 'zh' ? '狀態' : 'Status'}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  {locale === 'zh' ? '車速' : 'Speed'}
                </th>
                <th scope="col" className="hidden px-3 py-2.5 sm:table-cell">
                  {locale === 'zh' ? '流暢度' : 'Flow'}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  {locale === 'zh' ? '行車時間' : 'Est. Time'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {corridors.map((corridor) => {
                const meta = STATUS_META[corridor.status];
                const flowPct = computeSpeedRatioPercent(
                  corridor.currentSpeedKmh,
                  corridor.freeFlowSpeedKmh
                );

                return (
                  <tr
                    key={corridor.id}
                    onClick={() => onSelectCorridor(corridor)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectCorridor(corridor);
                      }
                    }}
                    className="cursor-pointer transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none dark:hover:bg-slate-800/50 dark:focus:bg-slate-800/50"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {corridor.routeBadge}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {locale === 'zh' ? corridor.nameZh : corridor.nameEn}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {locale === 'zh' ? corridor.directionZh : corridor.directionEn}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                        {locale === 'zh' ? meta.labelZh : meta.labelEn}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        <span>{corridor.currentSpeedKmh.toFixed(1)}</span>
                        <span className="text-[11px] font-normal text-slate-400">km/h</span>
                      </div>
                      <div className="flex items-center justify-end gap-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {corridor.trend === 'improving' && (
                          <ArrowUpRight className="h-3 w-3 text-emerald-500" />
                        )}
                        {corridor.trend === 'worsening' && (
                          <ArrowDownRight className="h-3 w-3 text-red-500" />
                        )}
                        {corridor.trend === 'stable' && (
                          <Minus className="h-3 w-3 text-slate-400" />
                        )}
                        <span>
                          {corridor.deltaSpeedKmh > 0 ? '+' : ''}
                          {corridor.deltaSpeedKmh.toFixed(1)}
                        </span>
                      </div>
                    </td>

                    <td className="hidden w-32 px-3 py-3 sm:table-cell">
                      <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        <span>{flowPct}%</span>
                        <span>CI {corridor.congestionIndex}</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all ${meta.barClass}`}
                          style={{ width: `${flowPct}%` }}
                        />
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {corridor.journeyTimeMin.toFixed(1)} min
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {corridor.delayMin > 0
                          ? `+${corridor.delayMin.toFixed(1)}m ${locale === 'zh' ? '延誤' : 'delay'}`
                          : locale === 'zh'
                            ? '正常車程'
                            : 'On time'}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
