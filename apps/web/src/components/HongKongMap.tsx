import { useMemo } from 'react';
import { REGION_LABELS, STATUS_META } from '../services/congestionEngine';
import type {
  CorridorSnapshot,
  CsdiFeatureCollection,
  Locale,
  RegionFilter,
} from '../types/traffic';

interface HongKongMapProps {
  network: CsdiFeatureCollection | null;
  corridors: CorridorSnapshot[];
  selectedRegion: RegionFilter;
  selectedCorridorId: string | null;
  locale: Locale;
  onSelectRegion: (region: RegionFilter) => void;
  onSelectCorridor: (corridor: CorridorSnapshot) => void;
}

// WGS84 bounding box covering Hong Kong strategic road network
const BOUNDS = {
  minLng: 113.91,
  maxLng: 114.29,
  minLat: 22.22,
  maxLat: 22.47,
};

const SVG_W = 640;
const SVG_H = 420;

const REGION_VIEWBOX: Record<RegionFilter, string> = {
  ALL: `0 0 ${SVG_W} ${SVG_H}`,
  TUNNELS: '355 242 225 148',
  HKI: '355 268 245 150',
  KLN: '340 175 275 170',
  NT: '10 10 620 340',
};

function projectPoint([lng, lat]: [number, number]): [number, number] {
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * SVG_W;
  const y = ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * SVG_H;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function toPolylinePoints(coords: [number, number][]): string {
  return coords.map((pt) => projectPoint(pt).join(',')).join(' ');
}

const HK_ISLAND_LAND = toPolylinePoints([
  [114.122, 22.282],
  [114.152, 22.29],
  [114.188, 22.287],
  [114.228, 22.289],
  [114.254, 22.264],
  [114.242, 22.228],
  [114.198, 22.222],
  [114.154, 22.242],
  [114.126, 22.264],
]);

const KOWLOON_NT_LAND = toPolylinePoints([
  [113.92, 22.465],
  [114.285, 22.465],
  [114.285, 22.305],
  [114.242, 22.294],
  [114.212, 22.305],
  [114.184, 22.297],
  [114.166, 22.295],
  [114.148, 22.316],
  [114.118, 22.354],
  [114.065, 22.362],
  [114.008, 22.36],
  [113.945, 22.382],
  [113.92, 22.42],
]);

const LANTAU_LAND = toPolylinePoints([
  [113.915, 22.296],
  [113.975, 22.326],
  [114.048, 22.342],
  [114.054, 22.302],
  [114.018, 22.256],
  [113.942, 22.242],
  [113.915, 22.265],
]);

const REGION_FILTERS: RegionFilter[] = ['ALL', 'TUNNELS', 'HKI', 'KLN', 'NT'];

const SHORT_TUNNEL_LABEL: Record<string, { en: string; zh: string }> = {
  'cht-northbound': { en: 'CHT', zh: '紅隧' },
  'ehc-northbound': { en: 'EHC', zh: '東隧' },
  'whc-northbound': { en: 'WHC', zh: '西隧' },
};

export function HongKongMap({
  network,
  corridors,
  selectedRegion,
  selectedCorridorId,
  locale,
  onSelectRegion,
  onSelectCorridor,
}: HongKongMapProps) {
  const corridorById = useMemo(() => {
    const map = new Map<string, CorridorSnapshot>();
    for (const c of corridors) {
      map.set(c.id, c);
    }
    return map;
  }, [corridors]);

  const features = network?.features ?? [];
  const isZoomed = selectedRegion !== 'ALL' && selectedRegion !== 'NT';

  return (
    <section
      aria-label={locale === 'zh' ? '香港幹道分佈圖' : 'Hong Kong Corridor Map'}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-dark-card"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {locale === 'zh' ? '主要幹道即時路況圖' : 'Strategic Corridor Telemetry Map'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {locale === 'zh'
              ? '按區域縮放或點擊幹道查看 24 小時車速走勢'
              : 'Focus a region or click any corridor for 24h speed history'}
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {(['SMOOTH', 'SLOW', 'CONGESTED', 'SEVERE'] as const).map((status) => (
            <span key={status} className="inline-flex items-center gap-1">
              <span className={`h-2 w-2 rounded-full ${STATUS_META[status].dotClass}`} />
              {locale === 'zh' ? STATUS_META[status].labelZh : STATUS_META[status].labelEn}
            </span>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Region filter">
        {REGION_FILTERS.map((region) => {
          const active = selectedRegion === region;
          return (
            <button
              key={region}
              type="button"
              onClick={() => onSelectRegion(region)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {locale === 'zh' ? REGION_LABELS[region].zh : REGION_LABELS[region].en}
            </button>
          );
        })}
      </div>

      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-sky-50/70 dark:border-slate-800 dark:bg-slate-950">
        <svg
          viewBox={REGION_VIEWBOX[selectedRegion]}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Hong Kong strategic road network congestion map"
        >
          {/* Landmasses */}
          <polygon
            points={KOWLOON_NT_LAND}
            className="fill-slate-200/80 stroke-slate-300 dark:fill-slate-800/80 dark:stroke-slate-700"
            strokeWidth={isZoomed ? '0.8' : '1.2'}
          />
          <polygon
            points={HK_ISLAND_LAND}
            className="fill-slate-200/90 stroke-slate-300 dark:fill-slate-800/90 dark:stroke-slate-700"
            strokeWidth={isZoomed ? '0.8' : '1.2'}
          />
          <polygon
            points={LANTAU_LAND}
            className="fill-slate-200/75 stroke-slate-300 dark:fill-slate-800/75 dark:stroke-slate-700"
            strokeWidth={isZoomed ? '0.8' : '1.2'}
          />

          {/* Geographic orientation labels */}
          <text
            x="452"
            y="145"
            className="fill-slate-500/70 text-[10px] font-semibold uppercase tracking-widest dark:fill-slate-400/60"
          >
            {locale === 'zh' ? '新界' : 'New Territories'}
          </text>
          <text
            x="412"
            y="258"
            className="fill-slate-500/75 text-[9px] font-semibold uppercase tracking-widest dark:fill-slate-400/65"
          >
            {locale === 'zh' ? '九龍' : 'Kowloon'}
          </text>
          <text
            x="426"
            y="356"
            className="fill-slate-500/75 text-[9px] font-semibold uppercase tracking-widest dark:fill-slate-400/65"
          >
            {locale === 'zh' ? '香港島' : 'HK Island'}
          </text>
          <text
            x="92"
            y="344"
            className="fill-slate-500/70 text-[10px] font-semibold uppercase tracking-widest dark:fill-slate-400/60"
          >
            {locale === 'zh' ? '大嶼山' : 'Lantau'}
          </text>
          <text
            x="382"
            y="302"
            className="fill-sky-700/60 text-[7.5px] font-medium italic dark:fill-sky-400/50"
          >
            Victoria Harbour
          </text>

          {/* Strategic Road Corridors from CSDI GeoJSON */}
          {features.map((feature) => {
            const corridor = corridorById.get(feature.properties.corridorId);
            if (!corridor) return null;

            const isFilteredOut =
              selectedRegion !== 'ALL' && corridor.region !== selectedRegion;
            const isSelected = selectedCorridorId === corridor.id;
            const color = STATUS_META[corridor.status].hex;
            const points = toPolylinePoints(feature.geometry.coordinates);
            const midCoord =
              feature.geometry.coordinates[
                Math.floor(feature.geometry.coordinates.length / 2)
              ];
            const [midX, midY] = midCoord ? projectPoint(midCoord) : [0, 0];
            const tunnelLabel = SHORT_TUNNEL_LABEL[corridor.id];
            const strokeScale = isZoomed ? 0.65 : 1;

            return (
              <g
                key={feature.id}
                role="button"
                tabIndex={0}
                aria-label={`${corridor.nameEn}: ${corridor.currentSpeedKmh} km/h`}
                onClick={() => onSelectCorridor(corridor)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCorridor(corridor);
                  }
                }}
                className="cursor-pointer focus:outline-none"
                style={{ opacity: isFilteredOut ? 0.2 : 1 }}
              >
                <polyline
                  points={points}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18 * strokeScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={points}
                  fill="none"
                  stroke={isSelected ? '#0f172a' : 'rgba(255,255,255,0.7)'}
                  strokeWidth={(isSelected ? 10 : 7) * strokeScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={points}
                  fill="none"
                  stroke={color}
                  strokeWidth={(isSelected ? 6 : 4.2) * strokeScale}
                  strokeDasharray={corridor.isHarbourCrossing ? '5 2.5' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {(corridor.isHarbourCrossing || isSelected) && midCoord && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <circle
                      r={(isSelected ? 6.5 : 4.5) * strokeScale}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth={1.5 * strokeScale}
                    />
                    {tunnelLabel && (isZoomed || isSelected) && (
                      <g transform={`translate(${6 * strokeScale}, ${-6 * strokeScale})`}>
                        <rect
                          x="0"
                          y="-9"
                          width={isZoomed ? 46 : 56}
                          height="13"
                          rx="3"
                          fill="#0f172a"
                          fillOpacity="0.86"
                        />
                        <text
                          x="4"
                          y="0"
                          fill="#f8fafc"
                          fontSize={isZoomed ? '6.5' : '7.5'}
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {locale === 'zh' ? tunnelLabel.zh : tunnelLabel.en}{' '}
                          {Math.round(corridor.currentSpeedKmh)}
                        </text>
                      </g>
                    )}
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between border-t border-slate-200/80 bg-white/80 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          <span>
            {network?.source === 'live-csdi'
              ? 'CSDI GeoJSON (Live)'
              : 'CSDI Corridor Geometry (WGS84)'}
          </span>
          <span className="tabular-nums">
            {features.length} {locale === 'zh' ? '條幹線' : 'corridors plotted'}
          </span>
        </div>
      </div>
    </section>
  );
}
