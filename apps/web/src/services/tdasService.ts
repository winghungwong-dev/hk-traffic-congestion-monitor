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

export async function fetchTrafficSummary(): Promise<TrafficSummaryResponse> {
  try {
    const response = await fetch(`${API_BASE}/api/traffic/summary`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Traffic summary HTTP ${response.status}`);
    }
    return (await response.json()) as TrafficSummaryResponse;
  } catch {
    return buildStandaloneFallbackSummary(
      Number.isFinite(DEFAULT_REFRESH_MS) ? DEFAULT_REFRESH_MS : 120_000
    );
  }
}

export async function triggerManualRefresh(): Promise<void> {
  const response = await fetch(`${API_BASE}/api/traffic/poll`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Manual poll trigger HTTP ${response.status}`);
  }
}

export async function fetchCorridorHistory(
  corridor: CorridorSnapshot,
  hours = 6
): Promise<CorridorHistoryResponse> {
  try {
    const response = await fetch(
      `${API_BASE}/api/traffic/corridors/${encodeURIComponent(corridor.id)}/history?hours=${hours}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!response.ok) {
      throw new Error(`Corridor history HTTP ${response.status}`);
    }
    return (await response.json()) as CorridorHistoryResponse;
  } catch {
    // Synthesize a local 6-point fallback curve when running without backend API
    const nowMs = Date.now();
    const points: HistoryPoint[] = Array.from({ length: 8 }, (_, idx) => {
      const offsetMinutes = (7 - idx) * 15;
      const wave = Math.sin(idx * 0.9) * 5.5;
      const speed = Math.round(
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
}
