import { XMLParser } from 'fast-xml-parser';
import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from '../config.js';
import { HK_CORRIDORS } from '../data/hkCorridors.js';
import type { SnapshotInsertRow, TrafficDatabase } from '../db/database.js';
import type {
  CorridorDefinition,
  CorridorSnapshot,
  DataSourceOrigin,
  RegionCode,
  RegionSummary,
  TrafficSummaryResponse,
} from '../types/traffic.js';
import {
  classifyCongestionStatus,
  computeCongestionIndex,
  computeJourneyMinutes,
  computeNetworkHealthScore,
  computeTrend,
} from './congestionMath.js';

export interface SpeedObservation {
  speedKmh: number;
  journeyTimeMin?: number;
}

/**
 * Pluggable traffic provider contract — swap TDAS for custom providers
 * (TomTom, HERE, Google Routes, or private telemetry) by implementing this interface.
 */
export interface TrafficProvider {
  readonly name: string;
  fetchObservations(): Promise<{
    observations: Map<string, SpeedObservation>;
    recordsParsed: number;
    source: DataSourceOrigin;
  }>;
}

interface ParsedSpeedmapNode {
  LINK_ID?: string | number;
  REGION?: string;
  ROAD_TYPE?: string;
  TRAFFIC_SPEED?: string | number;
  ROAD_SATURATION_LEVEL?: string;
}

interface ParsedJourneyNode {
  DESTINATION_ID?: string;
  JOURNEY_DATA?: string | number;
  COLOUR_ID?: string | number;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: true,
  trimValues: true,
  processEntities: false,
  allowBooleanAttributes: false,
});

function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function getHongKongHourDecimal(date: Date): number {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour + minute / 60;
}

function hashCorridorSeed(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Generates realistic Hong Kong diurnal rush-hour speeds (AM peak 07:45–09:45 HKT,
 * PM peak 17:30–19:45 HKT) when upstream TDAS feeds are unreachable or mock mode is selected.
 */
function simulateCorridorSpeed(corridor: CorridorDefinition, now: Date): number {
  const hktHour = getHongKongHourDecimal(now);
  const amPeak = Math.exp(-Math.pow((hktHour - 8.6) / 1.15, 2));
  const pmPeak = Math.exp(-Math.pow((hktHour - 18.4) / 1.3, 2));
  const middayWave = 0.25 * Math.exp(-Math.pow((hktHour - 13.0) / 2.2, 2));

  // Classic HK bottlenecks experience heavier load during peak hours
  const bottleneckBias: Record<string, number> = {
    'cht-northbound': 0.56,
    'ehc-northbound': 0.42,
    'whc-northbound': 0.24,
    'gloucester-connaught': 0.48,
    'lion-rock-tunnel': 0.46,
    'lung-cheung-road': 0.44,
    'tuen-mun-road': 0.43,
    'tolo-highway': 0.36,
    'aberdeen-tunnel': 0.40,
    'princess-margaret-road': 0.38,
  };

  const bias = bottleneckBias[corridor.id] ?? 0.28;
  const seed = hashCorridorSeed(corridor.id);
  const timePhase = Math.floor(now.getTime() / 120_000);
  const ripple = Math.sin((seed % 97) * 0.37 + timePhase * 0.45) * 0.08;

  const peakFactor = Math.max(amPeak, pmPeak, middayWave);
  const load = Math.max(0.05, Math.min(0.84, bias * (0.38 + 0.95 * peakFactor) + ripple));
  const speed = corridor.freeFlowSpeedKmh * (1 - load);

  return Math.round(Math.max(10, Math.min(corridor.speedLimitKmh, speed)) * 10) / 10;
}

export class HkTdasProvider implements TrafficProvider {
  readonly name = 'hk-tdas-xml';

  constructor(
    private readonly config: AppConfig,
    private readonly logger: FastifyBaseLogger
  ) {}

  private async fetchXmlText(url: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.UPSTREAM_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'hk-traffic-congestion-monitor/1.0 (+https://data.gov.hk)',
          Accept: 'application/xml, text/xml, */*',
        },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }
      const declaredLength = Number(response.headers.get('content-length') ?? '0');
      if (declaredLength > this.config.MAX_UPSTREAM_BYTES) {
        throw new Error(`Upstream XML exceeded max allowed size (${declaredLength} bytes)`);
      }
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > this.config.MAX_UPSTREAM_BYTES) {
        throw new Error('Upstream XML body exceeded max allowed size');
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchObservations(): Promise<{
    observations: Map<string, SpeedObservation>;
    recordsParsed: number;
    source: DataSourceOrigin;
  }> {
    const observations = new Map<string, SpeedObservation>();

    if (this.config.DATA_SOURCE_MODE === 'mock') {
      const now = new Date();
      for (const corridor of HK_CORRIDORS) {
        observations.set(corridor.id, {
          speedKmh: simulateCorridorSpeed(corridor, now),
        });
      }
      return {
        observations,
        recordsParsed: HK_CORRIDORS.length,
        source: 'mock',
      };
    }

    try {
      const [speedXmlResult, journeyXmlResult] = await Promise.allSettled([
        this.fetchXmlText(this.config.TDAS_SPEEDMAP_URL),
        this.fetchXmlText(this.config.TDAS_JOURNEY_TIME_URL),
      ]);

      const linkSpeedMap = new Map<string, number>();
      const regionSpeedBuckets = new Map<string, number[]>();
      let parsedRecords = 0;

      if (speedXmlResult.status === 'fulfilled') {
        const parsed = xmlParser.parse(speedXmlResult.value) as {
          jtis_speedlist?: { jtis_speedmap?: ParsedSpeedmapNode | ParsedSpeedmapNode[] };
          speedlist?: { speedmap?: ParsedSpeedmapNode | ParsedSpeedmapNode[] };
        };

        const nodes = [
          ...toArray(parsed.jtis_speedlist?.jtis_speedmap),
          ...toArray(parsed.speedlist?.speedmap),
        ];

        for (const node of nodes) {
          const speed = Number(node.TRAFFIC_SPEED);
          if (!Number.isFinite(speed) || speed <= 0 || speed > 140) continue;
          parsedRecords += 1;

          if (node.LINK_ID !== undefined) {
            linkSpeedMap.set(String(node.LINK_ID).trim(), speed);
          }

          if (node.REGION) {
            const regionKey = String(node.REGION).toUpperCase();
            const bucket = regionSpeedBuckets.get(regionKey) ?? [];
            bucket.push(speed);
            regionSpeedBuckets.set(regionKey, bucket);
          }
        }
      }

      const jtisJourneyMap = new Map<string, number>();
      if (journeyXmlResult.status === 'fulfilled') {
        const parsed = xmlParser.parse(journeyXmlResult.value) as {
          jtis_journey_list?: { jtis_journey_time?: ParsedJourneyNode | ParsedJourneyNode[] };
        };
        const journeyNodes = toArray(parsed.jtis_journey_list?.jtis_journey_time);
        for (const node of journeyNodes) {
          const dest = node.DESTINATION_ID?.trim().toUpperCase();
          const mins = Number(node.JOURNEY_DATA);
          if (dest && Number.isFinite(mins) && mins > 0 && mins < 180) {
            const existing = jtisJourneyMap.get(dest);
            jtisJourneyMap.set(dest, existing === undefined ? mins : Math.min(existing, mins));
          }
        }
      }

      if (parsedRecords === 0) {
        throw new Error('Upstream TDAS XML returned zero valid speed records');
      }

      const regionKeyMap: Record<RegionCode, string[]> = {
        HKI: ['HK', 'HKI', 'HONG KONG'],
        KLN: ['K', 'KLN', 'KOWLOON'],
        NT: ['TM', 'ST', 'NT', 'NEW TERRITORIES'],
        TUNNELS: ['HK', 'K'],
      };

      const now = new Date();
      for (const corridor of HK_CORRIDORS) {
        const matchedSpeeds = corridor.tdLinkIds
          .map((linkId) => linkSpeedMap.get(linkId))
          .filter((value): value is number => value !== undefined);

        let speedKmh: number;
        if (matchedSpeeds.length > 0) {
          const sum = matchedSpeeds.reduce((acc, s) => acc + s, 0);
          speedKmh = Math.round((sum / matchedSpeeds.length) * 10) / 10;
        } else {
          // Aggregate matching TDAS region speed modulated by corridor free-flow ratio
          const regionPool: number[] = [];
          for (const key of regionKeyMap[corridor.region]) {
            const bucket = regionSpeedBuckets.get(key);
            if (bucket) regionPool.push(...bucket);
          }
          if (regionPool.length > 0) {
            const avgRegion =
              regionPool.reduce((acc, s) => acc + s, 0) / regionPool.length;
            const ratio = Math.max(0.2, Math.min(1.0, avgRegion / 55));
            speedKmh = Math.round(
              Math.max(10, Math.min(corridor.speedLimitKmh, corridor.freeFlowSpeedKmh * ratio)) * 10
            ) / 10;
          } else {
            speedKmh = simulateCorridorSpeed(corridor, now);
          }
        }

        const jtisMinutes = corridor.jtisCode
          ? jtisJourneyMap.get(corridor.jtisCode)
          : undefined;

        observations.set(corridor.id, {
          speedKmh,
          journeyTimeMin: jtisMinutes,
        });
      }

      return {
        observations,
        recordsParsed: parsedRecords,
        source: 'live-tdas',
      };
    } catch (error) {
      if (this.config.DATA_SOURCE_MODE === 'live') {
        throw error;
      }

      this.logger.warn(
        { err: error },
        'TDAS upstream unavailable; using HKT rush-hour simulated fallback'
      );

      const now = new Date();
      for (const corridor of HK_CORRIDORS) {
        observations.set(corridor.id, {
          speedKmh: simulateCorridorSpeed(corridor, now),
        });
      }

      return {
        observations,
        recordsParsed: HK_CORRIDORS.length,
        source: 'simulated-fallback',
      };
    }
  }
}

export class TrafficPollerService {
  private latestSummary: TrafficSummaryResponse | null = null;
  private timer: NodeJS.Timeout | null = null;
  private isPolling = false;

  constructor(
    private readonly config: AppConfig,
    private readonly db: TrafficDatabase,
    private readonly provider: TrafficProvider,
    private readonly logger: FastifyBaseLogger
  ) {}

  async start(): Promise<void> {
    this.seedInitialHistoryIfEmpty();
    await this.pollOnce();

    this.timer = setInterval(() => {
      void this.pollOnce();
    }, this.config.POLL_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Seeds 6 historical points (every 10 minutes over the past hour) on a brand-new
   * SQLite database so sparklines render meaningful trends immediately on first boot.
   */
  private seedInitialHistoryIfEmpty(): void {
    const existing = this.db.getLatestSpeedMap();
    if (existing.size > 0) return;

    const nowMs = Date.now();
    const seedRows: SnapshotInsertRow[] = [];
    const source: DataSourceOrigin =
      this.config.DATA_SOURCE_MODE === 'mock' ? 'mock' : 'simulated-fallback';

    for (let step = 6; step >= 1; step -= 1) {
      const sampleDate = new Date(nowMs - step * 10 * 60_000);
      const capturedAt = sampleDate.toISOString();

      for (const corridor of HK_CORRIDORS) {
        const speedKmh = simulateCorridorSpeed(corridor, sampleDate);
        const congestionIndex = computeCongestionIndex(speedKmh, corridor.freeFlowSpeedKmh);
        const status = classifyCongestionStatus(speedKmh, corridor.freeFlowSpeedKmh);
        const journeyTimeMin = computeJourneyMinutes(corridor.lengthKm, speedKmh);

        seedRows.push({
          corridorId: corridor.id,
          speedKmh,
          congestionIndex,
          status,
          journeyTimeMin,
          source,
          capturedAt,
        });
      }
    }

    this.db.insertSnapshots(seedRows);
  }

  async pollOnce(): Promise<TrafficSummaryResponse> {
    if (this.isPolling && this.latestSummary) {
      return this.latestSummary;
    }

    this.isPolling = true;
    const startedAt = Date.now();
    const capturedAt = new Date().toISOString();

    try {
      const previousSpeeds = this.db.getLatestSpeedMap();
      const { observations, recordsParsed, source } =
        await this.provider.fetchObservations();

      const insertRows: SnapshotInsertRow[] = [];
      const snapshots: CorridorSnapshot[] = [];

      for (const corridor of HK_CORRIDORS) {
        const obs = observations.get(corridor.id);
        const currentSpeedKmh =
          obs?.speedKmh ?? simulateCorridorSpeed(corridor, new Date());
        const congestionIndex = computeCongestionIndex(
          currentSpeedKmh,
          corridor.freeFlowSpeedKmh
        );
        const status = classifyCongestionStatus(
          currentSpeedKmh,
          corridor.freeFlowSpeedKmh
        );
        const freeFlowTimeMin = computeJourneyMinutes(
          corridor.lengthKm,
          corridor.freeFlowSpeedKmh
        );
        const journeyTimeMin =
          obs?.journeyTimeMin ??
          computeJourneyMinutes(corridor.lengthKm, currentSpeedKmh);
        const delayMin = Math.max(
          0,
          Math.round((journeyTimeMin - freeFlowTimeMin) * 10) / 10
        );
        const prevSpeed = previousSpeeds.get(corridor.id) ?? null;
        const { trend, deltaSpeedKmh } = computeTrend(currentSpeedKmh, prevSpeed);

        insertRows.push({
          corridorId: corridor.id,
          speedKmh: currentSpeedKmh,
          congestionIndex,
          status,
          journeyTimeMin,
          source,
          capturedAt,
        });

        snapshots.push({
          id: corridor.id,
          routeBadge: corridor.routeBadge,
          nameEn: corridor.nameEn,
          nameZh: corridor.nameZh,
          directionEn: corridor.directionEn,
          directionZh: corridor.directionZh,
          region: corridor.region,
          isHarbourCrossing: corridor.isHarbourCrossing,
          lengthKm: corridor.lengthKm,
          speedLimitKmh: corridor.speedLimitKmh,
          freeFlowSpeedKmh: corridor.freeFlowSpeedKmh,
          currentSpeedKmh,
          congestionIndex,
          status,
          journeyTimeMin,
          freeFlowTimeMin,
          delayMin,
          trend,
          deltaSpeedKmh,
          tdLinkIds: corridor.tdLinkIds,
          source,
          capturedAt,
        });
      }

      this.db.insertSnapshots(insertRows);
      this.db.pruneOldSnapshots(this.config.HISTORY_RETENTION_HOURS);

      const latencyMs = Date.now() - startedAt;
      this.db.recordPollRun({
        source,
        recordsParsed,
        latencyMs,
        status: source === 'live-tdas' ? 'ok' : 'fallback',
        createdAt: capturedAt,
      });

      this.latestSummary = this.buildSummary(snapshots, source, capturedAt);
      this.logger.info(
        { source, recordsParsed, latencyMs, corridors: snapshots.length },
        'Traffic poll completed'
      );

      return this.latestSummary;
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      const message = error instanceof Error ? error.message : String(error);
      this.db.recordPollRun({
        source: 'live-tdas',
        recordsParsed: 0,
        latencyMs,
        status: 'error',
        errorMessage: message,
        createdAt: capturedAt,
      });
      this.logger.error({ err: error }, 'Traffic poll failed');
      throw error;
    } finally {
      this.isPolling = false;
    }
  }

  getSummary(): TrafficSummaryResponse | null {
    return this.latestSummary;
  }

  private buildSummary(
    corridors: CorridorSnapshot[],
    source: DataSourceOrigin,
    updatedAt: string
  ): TrafficSummaryResponse {
    const nextPollAt = new Date(
      Date.parse(updatedAt) + this.config.POLL_INTERVAL_MS
    ).toISOString();

    const avgSpeedKmh =
      corridors.length > 0
        ? Math.round(
            (corridors.reduce((acc, c) => acc + c.currentSpeedKmh, 0) / corridors.length) *
              10
          ) / 10
        : 0;

    const networkHealthScore = computeNetworkHealthScore(
      corridors.map((c) => c.congestionIndex)
    );

    const activeBottlenecks = corridors.filter(
      (c) => c.status === 'CONGESTED' || c.status === 'SEVERE'
    ).length;

    const harbourCrossings = corridors
      .filter((c) => c.isHarbourCrossing)
      .sort((a, b) => a.journeyTimeMin - b.journeyTimeMin);

    const fastestHarbourCrossing = harbourCrossings[0] ?? null;

    const regionOrder: RegionCode[] = ['TUNNELS', 'HKI', 'KLN', 'NT'];
    const regions: RegionSummary[] = regionOrder.map((region) => {
      const group = corridors.filter((c) => c.region === region);
      const count = group.length;
      const regionAvgSpeed =
        count > 0
          ? Math.round(
              (group.reduce((acc, c) => acc + c.currentSpeedKmh, 0) / count) * 10
            ) / 10
          : 0;
      const avgCongestionIndex =
        count > 0
          ? Math.round(
              group.reduce((acc, c) => acc + c.congestionIndex, 0) / count
            )
          : 0;
      const avgFreeFlow =
        count > 0
          ? group.reduce((acc, c) => acc + c.freeFlowSpeedKmh, 0) / count
          : 60;
      const congestedCount = group.filter(
        (c) => c.status === 'CONGESTED' || c.status === 'SEVERE'
      ).length;

      return {
        region,
        corridorCount: count,
        avgSpeedKmh: regionAvgSpeed,
        avgCongestionIndex,
        congestedCount,
        status: classifyCongestionStatus(regionAvgSpeed, avgFreeFlow),
      };
    });

    return {
      updatedAt,
      nextPollAt,
      pollIntervalMs: this.config.POLL_INTERVAL_MS,
      source,
      networkHealthScore,
      avgSpeedKmh,
      activeBottlenecks,
      totalCorridors: corridors.length,
      fastestHarbourCrossing,
      regions,
      corridors,
    };
  }
}
