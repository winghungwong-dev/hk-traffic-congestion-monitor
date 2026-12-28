export type RegionCode = 'HKI' | 'KLN' | 'NT' | 'TUNNELS';

export type CongestionStatus = 'SMOOTH' | 'SLOW' | 'CONGESTED' | 'SEVERE';

export type DataSourceOrigin = 'live-tdas' | 'simulated-fallback' | 'mock';

export type TrendDirection = 'improving' | 'stable' | 'worsening';

export interface CorridorDefinition {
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
  /** Official Hong Kong Transport Department speedmap / IRN link identifiers */
  tdLinkIds: string[];
  /** Official Journey Time Indication System (JTIS) destination code, if applicable */
  jtisCode?: string;
  /** WGS84 [lng, lat] polyline coordinates for map rendering & CSDI fallback */
  coordinates: [number, number][];
}

export interface CorridorSnapshot {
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
  congestionIndex: number;
  status: CongestionStatus;
  journeyTimeMin: number;
  freeFlowTimeMin: number;
  delayMin: number;
  trend: TrendDirection;
  deltaSpeedKmh: number;
  tdLinkIds: string[];
  source: DataSourceOrigin;
  capturedAt: string;
}

export interface HistoryPoint {
  capturedAt: string;
  speedKmh: number;
  congestionIndex: number;
  status: CongestionStatus;
  journeyTimeMin: number;
}

export interface RegionSummary {
  region: RegionCode;
  corridorCount: number;
  avgSpeedKmh: number;
  avgCongestionIndex: number;
  congestedCount: number;
  status: CongestionStatus;
}

export interface TrafficSummaryResponse {
  updatedAt: string;
  nextPollAt: string;
  pollIntervalMs: number;
  source: DataSourceOrigin;
  networkHealthScore: number;
  avgSpeedKmh: number;
  activeBottlenecks: number;
  totalCorridors: number;
  fastestHarbourCrossing: CorridorSnapshot | null;
  regions: RegionSummary[];
  corridors: CorridorSnapshot[];
}

export interface CsdiFeatureCollection {
  type: 'FeatureCollection';
  source: 'live-csdi' | 'catalog-fallback';
  fetchedAt: string;
  features: Array<{
    type: 'Feature';
    id: string;
    properties: {
      corridorId: string;
      routeBadge: string;
      nameEn: string;
      nameZh: string;
      region: RegionCode;
      isHarbourCrossing: boolean;
      speedLimitKmh: number;
    };
    geometry: {
      type: 'LineString';
      coordinates: [number, number][];
    };
  }>;
}
