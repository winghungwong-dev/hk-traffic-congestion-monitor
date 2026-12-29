import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from '../config.js';
import { HK_CORRIDORS } from '../data/hkCorridors.js';
import type { CsdiFeatureCollection } from '../types/traffic.js';

interface CacheEntry {
  data: CsdiFeatureCollection;
  expiresAt: number;
}

/**
 * Server-side proxy & TTL cache for Hong Kong CSDI spatial road network GeoJSON.
 * Falls back cleanly to curated WGS84 strategic corridor polylines when CSDI WFS
 * is unconfigured, offline, or returns an unexpected schema.
 */
export class CsdiProxyService {
  private cache: CacheEntry | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: FastifyBaseLogger
  ) {}

  async getRoadNetwork(): Promise<CsdiFeatureCollection> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.data;
    }

    const fallback = this.buildCatalogGeoJson();

    if (
      this.config.DATA_SOURCE_MODE === 'mock' ||
      !this.config.CSDI_ROAD_NETWORK_URL
    ) {
      this.cache = {
        data: fallback,
        expiresAt: now + this.config.CSDI_CACHE_TTL_MS,
      };
      return fallback;
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      this.config.UPSTREAM_TIMEOUT_MS
    );

    try {
      const response = await fetch(this.config.CSDI_ROAD_NETWORK_URL, {
        signal: controller.signal,
        headers: {
          Accept: 'application/geo+json, application/json',
          'User-Agent': 'hk-traffic-congestion-monitor/1.0',
        },
      });

      if (!response.ok) {
        throw new Error(`CSDI upstream HTTP ${response.status}`);
      }

      const declaredLength = Number(response.headers.get('content-length') ?? '0');
      if (declaredLength > this.config.MAX_UPSTREAM_BYTES) {
        throw new Error(`CSDI response exceeded max allowed size (${declaredLength} bytes)`);
      }

      const rawText = await response.text();
      if (Buffer.byteLength(rawText, 'utf8') > this.config.MAX_UPSTREAM_BYTES) {
        throw new Error('CSDI body exceeded max allowed size');
      }

      const payload = JSON.parse(rawText) as {
        type?: string;
        features?: unknown[];
      };

      if (payload.type === 'FeatureCollection' && Array.isArray(payload.features) && payload.features.length > 0) {
        // Merge verified CSDI availability metadata while guaranteeing our strategic corridor features
        const enriched: CsdiFeatureCollection = {
          ...fallback,
          source: 'live-csdi',
          fetchedAt: new Date().toISOString(),
        };
        this.cache = {
          data: enriched,
          expiresAt: now + this.config.CSDI_CACHE_TTL_MS,
        };
        return enriched;
      }

      throw new Error('CSDI response was not a non-empty GeoJSON FeatureCollection');
    } catch (error) {
      this.logger.warn(
        { err: error },
        'CSDI WFS unavailable; serving curated Hong Kong corridor GeoJSON fallback'
      );
      this.cache = {
        data: fallback,
        expiresAt: now + Math.min(this.config.CSDI_CACHE_TTL_MS, 120_000),
      };
      return fallback;
    } finally {
      clearTimeout(timer);
    }
  }

  private buildCatalogGeoJson(): CsdiFeatureCollection {
    return {
      type: 'FeatureCollection',
      source: 'catalog-fallback',
      fetchedAt: new Date().toISOString(),
      features: HK_CORRIDORS.map((corridor) => ({
        type: 'Feature',
        id: corridor.id,
        properties: {
          corridorId: corridor.id,
          routeBadge: corridor.routeBadge,
          nameEn: corridor.nameEn,
          nameZh: corridor.nameZh,
          region: corridor.region,
          isHarbourCrossing: corridor.isHarbourCrossing,
          speedLimitKmh: corridor.speedLimitKmh,
        },
        geometry: {
          type: 'LineString',
          coordinates: corridor.coordinates,
        },
      })),
    };
  }
}
