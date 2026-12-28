import type {
  CongestionStatus,
  CorridorSnapshot,
  Locale,
  RegionCode,
  RegionFilter,
  SortKey,
  TrafficSummaryResponse,
} from '../types/traffic';

export interface StatusMeta {
  labelEn: string;
  labelZh: string;
  hex: string;
  badgeClass: string;
  dotClass: string;
  barClass: string;
}

export const STATUS_META: Record<CongestionStatus, StatusMeta> = {
  SMOOTH: {
    labelEn: 'Smooth',
    labelZh: '暢順',
    hex: '#10b981',
    badgeClass:
      'bg-emerald-500/12 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
    dotClass: 'bg-emerald-500',
    barClass: 'bg-emerald-500',
  },
  SLOW: {
    labelEn: 'Slow',
    labelZh: '緩慢',
    hex: '#f59e0b',
    badgeClass:
      'bg-amber-500/15 text-amber-800 ring-1 ring-inset ring-amber-600/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25',
    dotClass: 'bg-amber-500',
    barClass: 'bg-amber-500',
  },
  CONGESTED: {
    labelEn: 'Congested',
    labelZh: '擠塞',
    hex: '#ef4444',
    badgeClass:
      'bg-red-500/12 text-red-700 ring-1 ring-inset ring-red-600/25 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/25',
    dotClass: 'bg-red-500',
    barClass: 'bg-red-500',
  },
  SEVERE: {
    labelEn: 'Severe',
    labelZh: '嚴重擠塞',
    hex: '#b91c1c',
    badgeClass:
      'bg-rose-700/15 text-rose-800 ring-1 ring-inset ring-rose-700/30 dark:bg-rose-600/20 dark:text-rose-200 dark:ring-rose-400/30',
    dotClass: 'bg-rose-700',
    barClass: 'bg-rose-700',
  },
};

export const REGION_LABELS: Record<RegionFilter, { en: string; zh: string }> = {
  ALL: { en: 'All Hong Kong', zh: '全港幹道' },
  TUNNELS: { en: 'Harbour Tunnels', zh: '過海隧道' },
  HKI: { en: 'HK Island', zh: '香港島' },
  KLN: { en: 'Kowloon', zh: '九龍' },
  NT: { en: 'New Territories', zh: '新界' },
};

export function classifyStatus(
  currentSpeedKmh: number,
  freeFlowSpeedKmh: number
): CongestionStatus {
  const ratio = freeFlowSpeedKmh > 0 ? currentSpeedKmh / freeFlowSpeedKmh : 1;
  if (currentSpeedKmh <= 15 || ratio < 0.32) return 'SEVERE';
  if (currentSpeedKmh <= 28 || ratio < 0.52) return 'CONGESTED';
  if (ratio < 0.76) return 'SLOW';
  return 'SMOOTH';
}

export function computeCongestionScore(
  currentSpeedKmh: number,
  freeFlowSpeedKmh: number
): number {
  if (freeFlowSpeedKmh <= 0) return 0;
  const clamped = Math.max(0, Math.min(currentSpeedKmh, freeFlowSpeedKmh));
  return Math.round((1 - clamped / freeFlowSpeedKmh) * 100);
}

export function computeSpeedRatioPercent(
  currentSpeedKmh: number,
  freeFlowSpeedKmh: number
): number {
  if (freeFlowSpeedKmh <= 0) return 100;
  return Math.round(Math.max(0, Math.min(100, (currentSpeedKmh / freeFlowSpeedKmh) * 100)));
}

export function filterAndSortCorridors(
  corridors: CorridorSnapshot[],
  options: {
    region: RegionFilter;
    status: 'ALL' | CongestionStatus;
    search: string;
    sortBy: SortKey;
    locale: Locale;
  }
): CorridorSnapshot[] {
  const query = options.search.trim().toLowerCase();

  const filtered = corridors.filter((corridor) => {
    if (options.region !== 'ALL' && corridor.region !== options.region) {
      return false;
    }
    if (options.status !== 'ALL' && corridor.status !== options.status) {
      return false;
    }
    if (query.length > 0) {
      const hay = [
        corridor.nameEn,
        corridor.nameZh,
        corridor.routeBadge,
        corridor.directionEn,
        corridor.directionZh,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (options.sortBy) {
      case 'speed':
        return a.currentSpeedKmh - b.currentSpeedKmh;
      case 'delay':
        return b.delayMin - a.delayMin || b.congestionIndex - a.congestionIndex;
      case 'name': {
        const aName = options.locale === 'zh' ? a.nameZh : a.nameEn;
        const bName = options.locale === 'zh' ? b.nameZh : b.nameEn;
        return aName.localeCompare(bName);
      }
      case 'congestion':
      default:
        return b.congestionIndex - a.congestionIndex || a.currentSpeedKmh - b.currentSpeedKmh;
    }
  });
}

export function formatHongKongTime(isoOrDate: string | Date, includeSeconds = false): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: false,
  }).format(date);
}

export function formatHongKongDateShort(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(date);
}

/**
 * Generates a self-contained fallback summary when the web PWA is opened standalone
 * without a reachable backend API (e.g. offline mode or static preview).
 */
export function buildStandaloneFallbackSummary(
  pollIntervalMs = 120_000
): TrafficSummaryResponse {
  const now = new Date();
  const updatedAt = now.toISOString();
  const nextPollAt = new Date(now.getTime() + pollIntervalMs).toISOString();

  const presets: Array<{
    id: string;
    routeBadge: string;
    nameEn: string;
    nameZh: string;
    directionEn: string;
    directionZh: string;
    region: RegionCode;
    isHarbourCrossing: boolean;
    lengthKm: number;
    speedLimitKmh: number;
    freeFlowSpeedKmh: number;
    currentSpeedKmh: number;
    deltaSpeedKmh: number;
  }> = [
    {
      id: 'cht-northbound',
      routeBadge: 'Route 1',
      nameEn: 'Cross-Harbour Tunnel (Hung Hom)',
      nameZh: '紅磡海底隧道',
      directionEn: 'Causeway Bay → Hung Hom',
      directionZh: '銅鑼灣 → 紅磡',
      region: 'TUNNELS',
      isHarbourCrossing: true,
      lengthKm: 2.8,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 58,
      currentSpeedKmh: 21.5,
      deltaSpeedKmh: -3.2,
    },
    {
      id: 'ehc-northbound',
      routeBadge: 'Route 2',
      nameEn: 'Eastern Harbour Crossing',
      nameZh: '東區海底隧道',
      directionEn: 'Quarry Bay → Lam Tin',
      directionZh: '鰂魚涌 → 藍田',
      region: 'TUNNELS',
      isHarbourCrossing: true,
      lengthKm: 3.4,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 64,
      currentSpeedKmh: 38.4,
      deltaSpeedKmh: 1.4,
    },
    {
      id: 'whc-northbound',
      routeBadge: 'Route 3',
      nameEn: 'Western Harbour Crossing',
      nameZh: '西區海底隧道',
      directionEn: 'Sai Ying Pun → West Kowloon',
      directionZh: '西營盤 → 西九龍',
      region: 'TUNNELS',
      isHarbourCrossing: true,
      lengthKm: 3.2,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 68,
      currentSpeedKmh: 56.2,
      deltaSpeedKmh: 2.8,
    },
    {
      id: 'iec-westbound',
      routeBadge: 'Route 4',
      nameEn: 'Island Eastern Corridor',
      nameZh: '東區走廊',
      directionEn: 'Chai Wan → Causeway Bay',
      directionZh: '柴灣 → 銅鑼灣',
      region: 'HKI',
      isHarbourCrossing: false,
      lengthKm: 9.2,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 68,
      currentSpeedKmh: 54.8,
      deltaSpeedKmh: 0.9,
    },
    {
      id: 'gloucester-connaught',
      routeBadge: 'Route 4',
      nameEn: 'Gloucester Rd & Connaught Rd Central',
      nameZh: '告士打道及干諾道中',
      directionEn: 'Causeway Bay → Sheung Wan',
      directionZh: '銅鑼灣 → 上環',
      region: 'HKI',
      isHarbourCrossing: false,
      lengthKm: 4.6,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 52,
      currentSpeedKmh: 26.0,
      deltaSpeedKmh: -2.9,
    },
    {
      id: 'lung-cheung-road',
      routeBadge: 'Route 7',
      nameEn: 'Lung Cheung Road',
      nameZh: '龍翔道',
      directionEn: 'Kwun Tong → Kwai Chung',
      directionZh: '觀塘 → 葵涌',
      region: 'KLN',
      isHarbourCrossing: false,
      lengthKm: 8.8,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 58,
      currentSpeedKmh: 33.2,
      deltaSpeedKmh: -1.1,
    },
    {
      id: 'west-kowloon-highway',
      routeBadge: 'Route 3',
      nameEn: 'West Kowloon Highway',
      nameZh: '西九龍公路',
      directionEn: 'West Kowloon → Mei Foo / Tsing Yi',
      directionZh: '西九龍 → 美孚／青衣',
      region: 'KLN',
      isHarbourCrossing: false,
      lengthKm: 6.4,
      speedLimitKmh: 100,
      freeFlowSpeedKmh: 90,
      currentSpeedKmh: 79.5,
      deltaSpeedKmh: 3.1,
    },
    {
      id: 'lion-rock-tunnel',
      routeBadge: 'Route 1',
      nameEn: 'Lion Rock Tunnel',
      nameZh: '獅子山隧道',
      directionEn: 'Sha Tin → Kowloon Tong',
      directionZh: '沙田 → 九龍塘',
      region: 'NT',
      isHarbourCrossing: false,
      lengthKm: 4.6,
      speedLimitKmh: 70,
      freeFlowSpeedKmh: 60,
      currentSpeedKmh: 27.4,
      deltaSpeedKmh: -4.0,
    },
    {
      id: 'tolo-highway',
      routeBadge: 'Route 9',
      nameEn: 'Tolo Highway',
      nameZh: '吐露港公路',
      directionEn: 'Tai Po → Sha Tin',
      directionZh: '大埔 → 沙田',
      region: 'NT',
      isHarbourCrossing: false,
      lengthKm: 11.4,
      speedLimitKmh: 100,
      freeFlowSpeedKmh: 92,
      currentSpeedKmh: 62.0,
      deltaSpeedKmh: 0.4,
    },
    {
      id: 'tuen-mun-road',
      routeBadge: 'Route 9',
      nameEn: 'Tuen Mun Road',
      nameZh: '屯門公路',
      directionEn: 'Tuen Mun → Tsuen Wan',
      directionZh: '屯門 → 荃灣',
      region: 'NT',
      isHarbourCrossing: false,
      lengthKm: 18.2,
      speedLimitKmh: 80,
      freeFlowSpeedKmh: 74,
      currentSpeedKmh: 46.5,
      deltaSpeedKmh: 1.8,
    },
  ];

  const corridors: CorridorSnapshot[] = presets.map((item) => {
    const congestionIndex = computeCongestionScore(
      item.currentSpeedKmh,
      item.freeFlowSpeedKmh
    );
    const status = classifyStatus(item.currentSpeedKmh, item.freeFlowSpeedKmh);
    const freeFlowTimeMin = Math.round((item.lengthKm / item.freeFlowSpeedKmh) * 60 * 10) / 10;
    const journeyTimeMin = Math.round((item.lengthKm / item.currentSpeedKmh) * 60 * 10) / 10;
    const delayMin = Math.max(0, Math.round((journeyTimeMin - freeFlowTimeMin) * 10) / 10);
    const trend =
      item.deltaSpeedKmh >= 2.5
        ? 'improving'
        : item.deltaSpeedKmh <= -2.5
          ? 'worsening'
          : 'stable';

    return {
      ...item,
      congestionIndex,
      status,
      freeFlowTimeMin,
      journeyTimeMin,
      delayMin,
      trend,
      tdLinkIds: [],
      source: 'offline-cache',
      capturedAt: updatedAt,
    };
  });

  const avgSpeedKmh =
    Math.round(
      (corridors.reduce((acc, c) => acc + c.currentSpeedKmh, 0) / corridors.length) * 10
    ) / 10;
  const avgCongestion =
    corridors.reduce((acc, c) => acc + c.congestionIndex, 0) / corridors.length;
  const fastestHarbourCrossing =
    corridors
      .filter((c) => c.isHarbourCrossing)
      .sort((a, b) => a.journeyTimeMin - b.journeyTimeMin)[0] ?? null;

  const regionCodes: RegionCode[] = ['TUNNELS', 'HKI', 'KLN', 'NT'];
  const regions = regionCodes.map((region) => {
    const group = corridors.filter((c) => c.region === region);
    const rAvgSpeed =
      group.length > 0
        ? Math.round(
            (group.reduce((acc, c) => acc + c.currentSpeedKmh, 0) / group.length) * 10
          ) / 10
        : 0;
    const rAvgFreeFlow =
      group.length > 0
        ? group.reduce((acc, c) => acc + c.freeFlowSpeedKmh, 0) / group.length
        : 60;
    return {
      region,
      corridorCount: group.length,
      avgSpeedKmh: rAvgSpeed,
      avgCongestionIndex:
        group.length > 0
          ? Math.round(
              group.reduce((acc, c) => acc + c.congestionIndex, 0) / group.length
            )
          : 0,
      congestedCount: group.filter(
        (c) => c.status === 'CONGESTED' || c.status === 'SEVERE'
      ).length,
      status: classifyStatus(rAvgSpeed, rAvgFreeFlow),
    };
  });

  return {
    updatedAt,
    nextPollAt,
    pollIntervalMs,
    source: 'offline-cache',
    networkHealthScore: Math.round(100 - avgCongestion),
    avgSpeedKmh,
    activeBottlenecks: corridors.filter(
      (c) => c.status === 'CONGESTED' || c.status === 'SEVERE'
    ).length,
    totalCorridors: corridors.length,
    fastestHarbourCrossing,
    regions,
    corridors,
  };
}
