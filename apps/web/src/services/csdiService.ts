import { HK_CORRIDORS } from '../data/hkCorridors';
import type { CsdiFeatureCollection } from '../types/traffic';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const DIRECT_CSDI_URL = (import.meta.env.VITE_CSDI_DIRECT_URL ?? '').trim();

let cachedNetwork: CsdiFeatureCollection | null = null;

function buildCatalogGeoJson(): CsdiFeatureCollection {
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

async function fetchJsonFeatureCollection(url: string): Promise<CsdiFeatureCollection | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json, application/geo+json' },
    });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('json')) return null;

    const payload = (await response.json()) as CsdiFeatureCollection;
    if (payload.type === 'FeatureCollection' && Array.isArray(payload.features) && payload.features.length > 0) {
      return payload;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Retrieves Hong Kong strategic road corridor GeoJSON geometry:
 * 1. Configured direct CSDI URL or backend proxy (`/api/traffic/csdi/network`)
 * 2. GitHub Pages build-time snapshot (`./data/csdi-network.json`)
 * 3. Full 18-corridor WGS84 fallback catalog
 */
export async function fetchCsdiRoadNetwork(
  forceRefresh = false
): Promise<CsdiFeatureCollection> {
  if (cachedNetwork && !forceRefresh) {
    return cachedNetwork;
  }

  const base = import.meta.env.BASE_URL || '/';
  const candidates = DIRECT_CSDI_URL
    ? [DIRECT_CSDI_URL]
    : [`${API_BASE}/api/traffic/csdi/network`, `${base}data/csdi-network.json`];

  for (const url of candidates) {
    const result = await fetchJsonFeatureCollection(url);
    if (result) {
      cachedNetwork = result;
      return result;
    }
  }

  const fallback = buildCatalogGeoJson();
  cachedNetwork = fallback;
  return fallback;
}
