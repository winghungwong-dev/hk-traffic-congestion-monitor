import type {
  CorridorHistoryResponse,
  CorridorSnapshot,
  HistoryPoint,
  TrafficSummaryResponse,
} from '../types/traffic';
import {
  buildStandaloneFallbackSummary,
  classifyStatus,
  computeCongestionScore,
} from './congestionEngine';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const DEFAULT_REFRESH_MS = Number(import.meta.env.VITE_REFRESH_INTERVAL_MS ?? '120000');

async function fetchJsonIfValid<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('json')) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Fetches Hong Kong traffic telemetry with automatic environment detection:
 * 1. Live Fastify backend API (`/api/traffic/summary` or `VITE_API_BASE_URL`)
 * 2. GitHub Pages live-polled TDAS snapshot (`./data/traffic-summary.json`)
 * 3. Full 18-corridor HKT rush-hour fallback when completely offline
 */
export async function fetchTrafficSummary(): Promise<TrafficSummaryResponse> {
  const apiData = await fetchJsonIfValid<TrafficSummaryResponse>(
    `${API_BASE}/api/traffic/summary`
  );
  if (apiData && Array.isArray(apiData.corridors) && apiData.corridors.length > 0) {
    return apiData;
  }

  const base = import.meta.env.BASE_URL || '/';
  const staticSnapshot = await fetchJsonIfValid<TrafficSummaryResponse>(
    `${base}data/traffic-summary.json?t=${Date.now()}`
  );
  if (
    staticSnapshot &&
    Array.isArray(staticSnapshot.corridors) &&
    staticSnapshot.corridors.length > 0
  ) {
    return staticSnapshot;
  }

  return buildStandaloneFallbackSummary(
    Number.isFinite(DEFAULT_REFRESH_MS) ? DEFAULT_REFRESH_MS : 120_000
  );
}

export async function triggerManualRefresh(): Promise<void> {
  try {
    await fetch(`${API_BASE}/api/traffic/poll`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
  } catch {
    // Expected on static GitHub Pages deployments without a Fastify backend
  }
}

export async function fetchCorridorHistory(
  corridor: CorridorSnapshot,
  hours = 6
): Promise<CorridorHistoryResponse> {
  const apiHistory = await fetchJsonIfValid<CorridorHistoryResponse>(
    `${API_BASE}/api/traffic/corridors/${encodeURIComponent(corridor.id)}/history?hours=${hours}`
  );
  if (apiHistory && Array.isArray(apiHistory.points)) {
    return apiHistory;
  }

  // Check rolling 24h history JSON published alongside GitHub Pages
  const base = import.meta.env.BASE_URL || '/';
  const staticHistoryMap = await fetchJsonIfValid<Record<string, HistoryPoint[]>>(
    `${base}data/traffic-history.json?t=${Date.now()}`
  );
  const rawPoints = staticHistoryMap?.[corridor.id];
  if (Array.isArray(rawPoints) && rawPoints.length > 0) {
    const cutoff = Date.now() - hours * 3_600_000;
    const filtered = rawPoints.filter((pt) => Date.parse(pt.capturedAt) >= cutoff);
    return {
      corridor,
      hours,
      points: filtered.length >= 2 ? filtered : rawPoints.slice(-12),
    };
  }

  // Synthesize a local fallback curve when offline
  const nowMs = Date.now();
  const points: HistoryPoint[] = Array.from({ length: 8 }, (_, idx) => {
    const offsetMinutes = (7 - idx) * 15;
    const wave = Math.sin(idx * 0.9) * 5.5;
    const speed =
      Math.round(
        Math.max(10, Math.min(corridor.speedLimitKmh, corridor.currentSpeedKmh + wave)) * 10
      ) / 10;
    return {
      capturedAt: new Date(nowMs - offsetMinutes * 60_000).toISOString(),
      speedKmh: speed,
      congestionIndex: computeCongestionScore(speed, corridor.freeFlowSpeedKmh),
      status: classifyStatus(speed, corridor.freeFlowSpeedKmh),
      journeyTimeMin: Math.round((corridor.lengthKm / speed) * 60 * 10) / 10,
    };
  });

  return { corridor, hours, points };
}
