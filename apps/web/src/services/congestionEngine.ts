import { HK_CORRIDORS, type CorridorCatalogItem } from '../data/hkCorridors.ts';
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

function getHongKongHourDecimal(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour + minute / 60;
}

export function simulateHktCorridorSpeed(corridor: CorridorCatalogItem, date: Date): number {
  const hktHour = getHongKongHourDecimal(date);
  const amPeak = Math.exp(-Math.pow((hktHour - 8.6) / 1.15, 2));
  const pmPeak = Math.exp(-Math.pow((hktHour - 18.4) / 1.3, 2));
  const midday = 0.25 * Math.exp(-Math.pow((hktHour - 13.0) / 2.2, 2));

  const bottleneckBias: Record<string, number> = {
    'cht-northbound': 0.56,
    'ehc-northbound': 0.42,
    'whc-northbound': 0.24,
    'gloucester-connaught': 0.48,
    'lion-rock-tunnel': 0.46,
    'lung-cheung-road': 0.44,
    'tuen-mun-road': 0.43,
    'tolo-highway': 0.36,
    'aberdeen-tunnel': 0.4,
    'princess-margaret-road': 0.38,
  };

  const bias = bottleneckBias[corridor.id] ?? 0.28;
  let hash = 0;
  for (let i = 0; i < corridor.id.length; i += 1) {
    hash = (hash * 31 + corridor.id.charCodeAt(i)) >>> 0;
  }
  const timePhase = Math.floor(date.getTime() / 120_000);
  const ripple = Math.sin((hash % 97) * 0.37 + timePhase * 0.45) * 0.08;
  const peakFactor = Math.max(amPeak, pmPeak, midday);
  const load = Math.max(0.05, Math.min(0.84, bias * (0.38 + 0.95 * peakFactor) + ripple));

  return (
    Math.round(
      Math.max(10, Math.min(corridor.speedLimitKmh, corridor.freeFlowSpeedKmh * (1 - load))) * 10
    ) / 10
  );
}

/**
 * Generates a full 18-corridor HKT rush-hour fallback summary when offline
 * or before the first live snapshot resolves.
 */
export function buildStandaloneFallbackSummary(
  pollIntervalMs = 120_000
): TrafficSummaryResponse {
  const now = new Date();
  const prevTime = new Date(now.getTime() - 10 * 60_000);
  const updatedAt = now.toISOString();
  const nextPollAt = new Date(now.getTime() + pollIntervalMs).toISOString();

  const corridors: CorridorSnapshot[] = HK_CORRIDORS.map((item) => {
    const currentSpeedKmh = simulateHktCorridorSpeed(item, now);
    const prevSpeedKmh = simulateHktCorridorSpeed(item, prevTime);
    const deltaSpeedKmh = Math.round((currentSpeedKmh - prevSpeedKmh) * 10) / 10;
    const congestionIndex = computeCongestionScore(currentSpeedKmh, item.freeFlowSpeedKmh);
    const status = classifyStatus(currentSpeedKmh, item.freeFlowSpeedKmh);
    const freeFlowTimeMin = Math.round((item.lengthKm / item.freeFlowSpeedKmh) * 60 * 10) / 10;
    const journeyTimeMin = Math.round((item.lengthKm / currentSpeedKmh) * 60 * 10) / 10;
    const delayMin = Math.max(0, Math.round((journeyTimeMin - freeFlowTimeMin) * 10) / 10);
    const trend =
      deltaSpeedKmh >= 2.5 ? 'improving' : deltaSpeedKmh <= -2.5 ? 'worsening' : 'stable';

    return {
      id: item.id,
      routeBadge: item.routeBadge,
      nameEn: item.nameEn,
      nameZh: item.nameZh,
      directionEn: item.directionEn,
      directionZh: item.directionZh,
      region: item.region,
      isHarbourCrossing: item.isHarbourCrossing,
      lengthKm: item.lengthKm,
      speedLimitKmh: item.speedLimitKmh,
      freeFlowSpeedKmh: item.freeFlowSpeedKmh,
      currentSpeedKmh,
      congestionIndex,
      status,
      freeFlowTimeMin,
      journeyTimeMin,
      delayMin,
      trend,
      deltaSpeedKmh,
      tdLinkIds: item.tdLinkIds,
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
