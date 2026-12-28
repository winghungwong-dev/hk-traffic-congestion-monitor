import { AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CorridorDetailDialog } from './components/CorridorDetailDialog';
import { CorridorTable } from './components/CorridorTable';
import { HarbourTunnelCompare } from './components/HarbourTunnelCompare';
import { HeaderBar } from './components/HeaderBar';
import { HongKongMap } from './components/HongKongMap';
import { NetworkOverview } from './components/NetworkOverview';
import {
  buildStandaloneFallbackSummary,
  filterAndSortCorridors,
  STATUS_META,
} from './services/congestionEngine';
import { fetchCsdiRoadNetwork } from './services/csdiService';
import { fetchTrafficSummary, triggerManualRefresh } from './services/tdasService';
import type {
  CongestionStatus,
  CorridorSnapshot,
  CsdiFeatureCollection,
  Locale,
  RegionFilter,
  SortKey,
  TrafficSummaryResponse,
} from './types/traffic';

function getInitialTheme(): 'light' | 'dark' {
  const saved = window.localStorage.getItem('hk-traffic-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialRegionFromUrl(): RegionFilter {
  const params = new URLSearchParams(window.location.search);
  const region = params.get('region')?.toUpperCase();
  if (region === 'TUNNELS' || region === 'HKI' || region === 'KLN' || region === 'NT') {
    return region;
  }
  return 'ALL';
}

export function App() {
  const [summary, setSummary] = useState<TrafficSummaryResponse>(() =>
    buildStandaloneFallbackSummary()
  );
  const [network, setNetwork] = useState<CsdiFeatureCollection | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(true);
  const [selectedRegion, setSelectedRegion] = useState<RegionFilter>(
    getInitialRegionFromUrl
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | CongestionStatus>('ALL');
  const [search, setSearch] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('congestion');
  const [selectedCorridorId, setSelectedCorridorId] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>(() => {
    const saved = window.localStorage.getItem('hk-traffic-locale');
    return saved === 'zh' ? 'zh' : 'en';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('hk-traffic-theme', theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem('hk-traffic-locale', locale);
    document.documentElement.lang = locale === 'zh' ? 'zh-Hant-HK' : 'en';
  }, [locale]);

  const loadData = useCallback(async (forcePoll = false) => {
    setIsRefreshing(true);
    try {
      if (forcePoll) {
        await triggerManualRefresh();
      }
      const [latestSummary, csdiGeo] = await Promise.all([
        fetchTrafficSummary(),
        fetchCsdiRoadNetwork(false),
      ]);
      setSummary(latestSummary);
      setNetwork(csdiGeo);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    const intervalMs = Math.max(60_000, Math.min(summary.pollIntervalMs || 120_000, 300_000));
    const id = window.setInterval(() => {
      void loadData(false);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [loadData, summary.pollIntervalMs]);

  const filteredCorridors = useMemo(
    () =>
      filterAndSortCorridors(summary.corridors, {
        region: selectedRegion,
        status: statusFilter,
        search,
        sortBy,
        locale,
      }),
    [summary.corridors, selectedRegion, statusFilter, search, sortBy, locale]
  );

  const bottleneckAlerts = useMemo(
    () =>
      summary.corridors
        .filter((c) => c.status === 'SEVERE' || c.status === 'CONGESTED')
        .sort((a, b) => b.congestionIndex - a.congestionIndex)
        .slice(0, 4),
    [summary.corridors]
  );

  const selectedCorridor: CorridorSnapshot | null = useMemo(() => {
    if (!selectedCorridorId) return null;
    return summary.corridors.find((c) => c.id === selectedCorridorId) ?? null;
  }, [selectedCorridorId, summary.corridors]);

  return (
    <div className="min-h-screen bg-surface-light text-slate-900 dark:bg-surface-dark dark:text-slate-100">
      <HeaderBar
        source={summary.source}
        updatedAt={summary.updatedAt}
        isRefreshing={isRefreshing}
        locale={locale}
        theme={theme}
        onRefresh={() => void loadData(true)}
        onToggleLocale={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        <NetworkOverview summary={summary} locale={locale} />

        {bottleneckAlerts.length > 0 && (
          <section
            aria-label={locale === 'zh' ? '重點擠塞提示' : 'Active Congestion Alerts'}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200/80 bg-red-50/70 px-3.5 py-2.5 text-xs dark:border-red-900/50 dark:bg-red-950/30"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {locale === 'zh' ? '擠塞路段：' : 'Bottlenecks:'}
            </span>
            {bottleneckAlerts.map((corridor) => (
              <button
                key={corridor.id}
                type="button"
                onClick={() => setSelectedCorridorId(corridor.id)}
                className="inline-flex items-center gap-1.5 rounded-md bg-white/90 px-2 py-1 font-medium text-slate-800 shadow-sm ring-1 ring-inset ring-red-200 transition hover:bg-white dark:bg-slate-900/90 dark:text-slate-100 dark:ring-red-800/60"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${STATUS_META[corridor.status].dotClass}`}
                />
                <span>
                  {locale === 'zh' ? corridor.nameZh : corridor.nameEn.split(' (')[0]}
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-red-600 dark:text-red-400">
                  {corridor.currentSpeedKmh.toFixed(0)} km/h
                </span>
              </button>
            ))}
          </section>
        )}

        {/* Dual-screen / Desktop split layout (Surface Duo hinge-aware via .duo-grid) */}
        <div className="duo-grid">
          <div className="space-y-5">
            <HongKongMap
              network={network}
              corridors={summary.corridors}
              selectedRegion={selectedRegion}
              selectedCorridorId={selectedCorridorId}
              locale={locale}
              onSelectRegion={setSelectedRegion}
              onSelectCorridor={(corridor) => setSelectedCorridorId(corridor.id)}
            />
            <HarbourTunnelCompare
              corridors={summary.corridors}
              locale={locale}
              onSelectCorridor={(corridor) => setSelectedCorridorId(corridor.id)}
            />
          </div>

          <CorridorTable
            corridors={filteredCorridors}
            search={search}
            statusFilter={statusFilter}
            sortBy={sortBy}
            locale={locale}
            onSearchChange={setSearch}
            onStatusFilterChange={setStatusFilter}
            onSortChange={setSortBy}
            onSelectCorridor={(corridor) => setSelectedCorridorId(corridor.id)}
          />
        </div>
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-8 pt-4 text-xs text-slate-500 dark:text-slate-400 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
          <p>
            {locale === 'zh'
              ? '資料來源：香港特別行政區政府運輸署（DATA.GOV.HK TDAS）及空間數據共享平台（CSDI）。'
              : 'Data attribution: Transport Department, HKSAR Government (DATA.GOV.HK TDAS) & CSDI Portal.'}
          </p>
          <p className="font-mono">hk-traffic-congestion-monitor</p>
        </div>
      </footer>

      <CorridorDetailDialog
        corridor={selectedCorridor}
        locale={locale}
        onClose={() => setSelectedCorridorId(null)}
      />
    </div>
  );
}

export default App;
