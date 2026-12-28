import type { CongestionStatus, TrendDirection } from '../types/traffic.js';

/**
 * Computes a normalized congestion index (0 = free flow, 100 = gridlock)
 * from observed speed and free-flow reference speed.
 */
export function computeCongestionIndex(
  currentSpeedKmh: number,
  freeFlowSpeedKmh: number
): number {
  if (freeFlowSpeedKmh <= 0) return 0;
  const clampedSpeed = Math.max(0, Math.min(currentSpeedKmh, freeFlowSpeedKmh));
  const ratio = 1 - clampedSpeed / freeFlowSpeedKmh;
  return Math.round(Math.max(0, Math.min(100, ratio * 100)));
}

/**
 * Classifies traffic state aligned with Hong Kong Transport Department
 * Traffic Speed Map thresholds (Green / Amber / Red + Severe).
 */
export function classifyCongestionStatus(
  currentSpeedKmh: number,
  freeFlowSpeedKmh: number
): CongestionStatus {
  const ratio = freeFlowSpeedKmh > 0 ? currentSpeedKmh / freeFlowSpeedKmh : 1;

  if (currentSpeedKmh <= 15 || ratio < 0.32) {
    return 'SEVERE';
  }
  if (currentSpeedKmh <= 28 || ratio < 0.52) {
    return 'CONGESTED';
  }
  if (ratio < 0.76) {
    return 'SLOW';
  }
  return 'SMOOTH';
}

export function computeJourneyMinutes(lengthKm: number, speedKmh: number): number {
  const safeSpeed = Math.max(5, speedKmh);
  return Math.round((lengthKm / safeSpeed) * 60 * 10) / 10;
}

export function computeTrend(
  currentSpeedKmh: number,
  previousSpeedKmh: number | null
): { trend: TrendDirection; deltaSpeedKmh: number } {
  if (previousSpeedKmh === null) {
    return { trend: 'stable', deltaSpeedKmh: 0 };
  }
  const delta = Math.round((currentSpeedKmh - previousSpeedKmh) * 10) / 10;
  if (delta >= 2.5) {
    return { trend: 'improving', deltaSpeedKmh: delta };
  }
  if (delta <= -2.5) {
    return { trend: 'worsening', deltaSpeedKmh: delta };
  }
  return { trend: 'stable', deltaSpeedKmh: delta };
}

/**
 * Computes an overall Hong Kong network health score (100 = completely free-flowing).
 */
export function computeNetworkHealthScore(congestionIndices: number[]): number {
  if (congestionIndices.length === 0) return 100;
  const avgCongestion =
    congestionIndices.reduce((acc, value) => acc + value, 0) / congestionIndices.length;
  return Math.round(Math.max(0, Math.min(100, 100 - avgCongestion)));
}
