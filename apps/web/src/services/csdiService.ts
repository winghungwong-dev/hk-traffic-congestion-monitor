import type { CsdiFeatureCollection } from '../types/traffic';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const DIRECT_CSDI_URL = (import.meta.env.VITE_CSDI_DIRECT_URL ?? '').trim();

let cachedNetwork: CsdiFeatureCollection | null = null;

/**
 * Curated WGS84 polyline fallback used when running the static PWA standalone
 * without the Fastify backend proxy or direct CSDI WFS access.
 */
const FALLBACK_CSDI_NETWORK: CsdiFeatureCollection = {
  type: 'FeatureCollection',
  source: 'catalog-fallback',
  fetchedAt: new Date(0).toISOString(),
  features: [
    {
      type: 'Feature',
      id: 'cht-northbound',
      properties: {
        corridorId: 'cht-northbound',
        routeBadge: 'Route 1',
        nameEn: 'Cross-Harbour Tunnel (Hung Hom)',
        nameZh: '紅磡海底隧道',
        region: 'TUNNELS',
        isHarbourCrossing: true,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.1818, 22.2804],
          [114.1812, 22.2908],
          [114.1806, 22.3025],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'ehc-northbound',
      properties: {
        corridorId: 'ehc-northbound',
        routeBadge: 'Route 2',
        nameEn: 'Eastern Harbour Crossing',
        nameZh: '東區海底隧道',
        region: 'TUNNELS',
        isHarbourCrossing: true,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.2128, 22.2874],
          [114.2225, 22.2952],
          [114.2334, 22.3036],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'whc-northbound',
      properties: {
        corridorId: 'whc-northbound',
        routeBadge: 'Route 3',
        nameEn: 'Western Harbour Crossing',
        nameZh: '西區海底隧道',
        region: 'TUNNELS',
        isHarbourCrossing: true,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.1445, 22.2886],
          [114.1518, 22.2974],
          [114.1586, 22.3065],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'iec-westbound',
      properties: {
        corridorId: 'iec-westbound',
        routeBadge: 'Route 4',
        nameEn: 'Island Eastern Corridor',
        nameZh: '東區走廊',
        region: 'HKI',
        isHarbourCrossing: false,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.2385, 22.2662],
          [114.2254, 22.2812],
          [114.2055, 22.2914],
          [114.1865, 22.2838],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'gloucester-connaught',
      properties: {
        corridorId: 'gloucester-connaught',
        routeBadge: 'Route 4',
        nameEn: 'Gloucester Rd & Connaught Rd Central',
        nameZh: '告士打道及干諾道中',
        region: 'HKI',
        isHarbourCrossing: false,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.1856, 22.2818],
          [114.1732, 22.2798],
          [114.1592, 22.2835],
          [114.1482, 22.2876],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'lung-cheung-road',
      properties: {
        corridorId: 'lung-cheung-road',
        routeBadge: 'Route 7',
        nameEn: 'Lung Cheung Road',
        nameZh: '龍翔道',
        region: 'KLN',
        isHarbourCrossing: false,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.2072, 22.3352],
          [114.1912, 22.3422],
          [114.1714, 22.3435],
          [114.1482, 22.3408],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'west-kowloon-highway',
      properties: {
        corridorId: 'west-kowloon-highway',
        routeBadge: 'Route 3',
        nameEn: 'West Kowloon Highway',
        nameZh: '西九龍公路',
        region: 'KLN',
        isHarbourCrossing: false,
        speedLimitKmh: 100,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.1588, 22.3075],
          [114.1558, 22.3204],
          [114.1476, 22.3318],
          [114.1325, 22.3428],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'lion-rock-tunnel',
      properties: {
        corridorId: 'lion-rock-tunnel',
        routeBadge: 'Route 1',
        nameEn: 'Lion Rock Tunnel',
        nameZh: '獅子山隧道',
        region: 'NT',
        isHarbourCrossing: false,
        speedLimitKmh: 70,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.1862, 22.3742],
          [114.1804, 22.3578],
          [114.1782, 22.3428],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'tolo-highway',
      properties: {
        corridorId: 'tolo-highway',
        routeBadge: 'Route 9',
        nameEn: 'Tolo Highway',
        nameZh: '吐露港公路',
        region: 'NT',
        isHarbourCrossing: false,
        speedLimitKmh: 100,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [114.1712, 22.4468],
          [114.2016, 22.4265],
          [114.2108, 22.4044],
          [114.1984, 22.3848],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'tuen-mun-road',
      properties: {
        corridorId: 'tuen-mun-road',
        routeBadge: 'Route 9',
        nameEn: 'Tuen Mun Road',
        nameZh: '屯門公路',
        region: 'NT',
        isHarbourCrossing: false,
        speedLimitKmh: 80,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [113.9768, 22.3924],
          [114.0225, 22.3665],
          [114.0695, 22.3698],
          [114.1128, 22.3712],
        ],
      },
    },
  ],
};

/**
 * Retrieves Hong Kong strategic road corridor GeoJSON geometry via the backend
 * CSDI proxy (`/api/traffic/csdi/network`), with optional direct endpoint override
 * and offline fallback.
 */
export async function fetchCsdiRoadNetwork(
  forceRefresh = false
): Promise<CsdiFeatureCollection> {
  if (cachedNetwork && !forceRefresh) {
    return cachedNetwork;
  }

  const endpoint = DIRECT_CSDI_URL || `${API_BASE}/api/traffic/csdi/network`;

  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json, application/geo+json' },
    });
    if (!response.ok) {
      throw new Error(`CSDI proxy responded with HTTP ${response.status}`);
    }
    const payload = (await response.json()) as CsdiFeatureCollection;
    if (payload.type === 'FeatureCollection' && Array.isArray(payload.features)) {
      cachedNetwork = payload;
      return payload;
    }
    throw new Error('Unexpected CSDI GeoJSON schema');
  } catch {
    return {
      ...FALLBACK_CSDI_NETWORK,
      fetchedAt: new Date().toISOString(),
    };
  }
}
