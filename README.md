# Hong Kong Major Roads Traffic Congestion Monitor (`hk-traffic-congestion-monitor`)

A production-ready, zero-secret full-stack monorepo for monitoring real-time traffic congestion across Hong Kong's major strategic routes (Routes 1–10) and Cross-Harbour Tunnels (CHT, EHC, WHC).

Built as a bilingual (**English / 繁體中文**) Progressive Web App (`apps/web`) backed by a lightweight Node.js 20 TypeScript Fastify proxy, XML poller, and SQLite WAL history store (`apps/api`), engineered to run out of the box on a laptop, home NAS (Synology / Unraid / QNAP), Raspberry Pi, or cloud Linux VM.

---

## Architecture

```mermaid
flowchart LR
  subgraph External["Hong Kong Open Data (HKSAR)"]
    TDAS["Transport Dept TDAS XML\n(speedmap.xml, journeytime.xml)"]
    CSDI["CSDI Spatial Portal\n(WFS Centerline GeoJSON)"]
  end

  subgraph Docker["Docker Compose / NAS / VM"]
    Web["apps/web (Nginx Unprivileged :8080)\nReact 18 + Vite + Tailwind PWA"]
    API["apps/api (Node 20 Alpine :3001)\nFastify Proxy + Poller"]
    DB[("data/traffic.db\nSQLite WAL (24h History)")]
  end

  TDAS -->|Poll every 2 min| API
  CSDI -->|TTL Cached Proxy| API
  API <--> DB
  Web -->|/api/* reverse proxy| API
```

### Repository Layout

```text
hk-traffic-congestion-monitor/
├── .github/
│   └── workflows/
│       ├── ci.yml                  # Lint, typecheck, build, test, & Compose validation
│       └── docker-publish.yml      # Multi-arch (amd64/arm64) GHCR publish on main/tag
├── apps/
│   ├── web/                        # React + TypeScript + Vite + Tailwind (PWA)
│   │   ├── src/
│   │   │   ├── components/         # HeaderBar, NetworkOverview, HongKongMap,
│   │   │   │                       # HarbourTunnelCompare, CorridorTable, CorridorDetailDialog
│   │   │   ├── services/           # csdiService.ts, tdasService.ts, congestionEngine.ts
│   │   │   └── App.tsx
│   │   ├── public/
│   │   │   ├── manifest.webmanifest
│   │   │   ├── sw.js
│   │   │   └── icons/icon.svg
│   │   ├── Dockerfile              # Multi-stage build -> nginx-unprivileged:1.27-alpine
│   │   ├── nginx.conf.template     # SPA fallback + /api reverse proxy + gzip
│   │   ├── package.json
│   │   └── .env.example
│   └── api/                        # Node.js 20 + TS + Fastify Proxy & Poller
│       ├── src/
│       │   ├── data/hkCorridors.ts # 18 curated HK strategic corridors & harbour tunnels
│       │   ├── db/database.ts      # SQLite WAL snapshot & retention store
│       │   ├── routes/             # REST endpoints (/api/health, /summary, /history, /csdi)
│       │   ├── services/           # tdasPoller.ts, csdiProxy.ts, congestionMath.ts
│       │   └── index.ts
│       ├── Dockerfile              # Multi-stage Alpine, non-root user (UID 1001)
│       ├── package.json
│       └── .env.example
├── data/                           # Gitignored runtime SQLite/cache (.gitkeep tracked)
├── docker-compose.yml              # Full-stack local / NAS / VM build & run
├── docker-compose.prod.yml         # Pulls prebuilt GHCR multi-arch images
├── .env.example                    # Root environment template
├── .gitignore
├── LICENSE                         # MIT
└── README.md
```

---

## Quick Start

### Option 1: Docker Compose (Recommended — Local / NAS / Linux VM)

```bash
git clone https://github.com/<your-username>/hk-traffic-congestion-monitor.git
cd hk-traffic-congestion-monitor

# Optional: customize ports or data source mode (defaults work out of the box)
cp .env.example .env

# Build and start both API and Web PWA
docker compose up -d --build
```

Open **http://localhost:8080** in your browser.
Health checks are exposed at `http://localhost:8080/healthz` (Web) and `http://localhost:3001/api/health` (API).

> **Zero-config resilience**: `DATA_SOURCE_MODE` defaults to `auto`. The API polls the official Hong Kong Transport Department TDAS XML feeds every 2 minutes, persists readings to `./data/traffic.db`, and automatically falls back to a time-of-day HKT (UTC+8) rush-hour model if government upstream endpoints are temporarily unreachable or firewalled.

### Option 2: Prebuilt GHCR Images (Zero-Build NAS / Low-RAM VM Deployment)

Once GitHub Actions has published images to GitHub Container Registry (`ghcr.io`):

```bash
cp .env.example .env
# Edit .env and set GHCR_OWNER=<your-github-username> (lowercase)

docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Both `api` and `web` images are built for **`linux/amd64`** and **`linux/arm64`** (Synology DS920+/DS923+, Raspberry Pi 4/5, Apple Silicon, Oracle Cloud ARM).

### Option 3: Local Development (Node.js 20+)

```bash
npm install

# Run API (port 3001) and Web (port 5173 with /api proxy) in two terminals:
npm run dev:api
npm run dev:web
```

Validation commands across the entire monorepo:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `WEB_PORT` | `8080` | Host port mapped to Nginx PWA container |
| `API_PORT` | `3001` | Host port mapped to Fastify API container |
| `DATA_SOURCE_MODE` | `auto` | `auto` (live TDAS with simulated fallback), `live` (strict live XML), or `mock` (offline HKT simulation) |
| `POLL_INTERVAL_MS` | `120000` | Background TDAS poll cadence in ms (matches TD 2-minute updates) |
| `HISTORY_RETENTION_HOURS` | `24` | Hours of SQLite speed snapshots retained before automatic pruning |
| `SQLITE_DB_PATH` | `/app/data/traffic.db` | SQLite database file path (`../../data/traffic.db` in local dev) |
| `TDAS_SPEEDMAP_URL` | `https://resource.data.one.gov.hk/td/speedmap.xml` | Transport Department Traffic Speed Map XML endpoint |
| `TDAS_JOURNEY_TIME_URL` | `https://resource.data.one.gov.hk/td/journeytime.xml` | Transport Department Journey Time Indicator XML endpoint |
| `CSDI_ROAD_NETWORK_URL` | CSDI WFS endpoint | Optional CSDI GeoJSON road network WFS URL |
| `CORS_ORIGIN` | `http://localhost:5173,http://localhost:8080` | Comma-separated allowed CORS origins (or `*`) |
| `VITE_API_BASE_URL` | `""` | Leave empty behind Nginx/Vite proxy; set full API origin for standalone static web deploys |

---

## iPhone (iOS Safari) & Surface Duo / Dual-Screen Notes

### iPhone / iOS Safari PWA Setup
1. Serve the dashboard over **HTTPS** on your LAN or reverse proxy (e.g., Tailscale HTTPS, Cloudflare Tunnel, Caddy, or Synology Reverse Proxy) so iOS enables full Service Worker caching.
2. Open the site in **Safari**, tap **Share** → **Add to Home Screen**.
3. The app launches in standalone mode (`display: standalone`) with:
   - `viewport-fit=cover` and CSS `env(safe-area-inset-*)` padding so the sticky header and footer clear the Dynamic Island / notch and Home Indicator.
   - Automatic light/dark status bar tinting via `<meta name="theme-color" media="(prefers-color-scheme: ...)">`.
   - 40–44px minimum interactive touch targets and wide SVG hit strokes on the Hong Kong corridor map for reliable one-handed tapping.
   - Network-first caching in `public/sw.js` so the last known traffic snapshot loads immediately in MTR tunnels or weak reception zones.

### Surface Duo / Foldable Dual-Screen Notes
- `apps/web/src/index.css` includes CSS Viewport Segments media queries (`@media (horizontal-viewport-segments: 2)` and `env(viewport-segment-width 0 0)`).
- When spanned across both screens in **Microsoft Edge / Chrome** on Surface Duo or Android foldables:
  - **Left pane**: Interactive Hong Kong Corridor Telemetry Map + Cross-Harbour Tunnel Comparison.
  - **Right pane**: Searchable, sortable Corridor Telemetry Table.
  - The center hinge gap is computed dynamically (`env(viewport-segment-left 1 0) - env(viewport-segment-right 0 0)`) so no road badge or table column is hidden beneath the hinge.
- App shortcuts in `public/manifest.webmanifest` allow direct launch into `/?region=TUNNELS` or `/?region=NT`.

---

## API Swap & Data Source Customization Guide

The backend isolates data ingestion behind the `TrafficProvider` interface in [`apps/api/src/services/tdasPoller.ts`](apps/api/src/services/tdasPoller.ts), making it straightforward to swap or extend traffic data sources without touching the frontend or SQLite schema.

### 1. Switching Between TDAS Endpoints (DATA.GOV.HK)
Update `.env` without rebuilding code:
- **Classic Strategic Speed Map**: `TDAS_SPEEDMAP_URL=https://resource.data.one.gov.hk/td/speedmap.xml`
- **Processed Road Network Segments (IRN)**: `TDAS_IRN_SPEED_URL=https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml`
- **Journey Time Indicators**: `TDAS_JOURNEY_TIME_URL=https://resource.data.one.gov.hk/td/journeytime.xml`

### 2. Swapping in a Third-Party Traffic Provider (TomTom / HERE / Google Routes / Custom)
1. Create a new provider in `apps/api/src/services/customProvider.ts` implementing `TrafficProvider`:

```ts
import type { SpeedObservation, TrafficProvider } from './tdasPoller.js';

export class CustomTrafficProvider implements TrafficProvider {
  readonly name = 'custom-provider';

  async fetchObservations() {
    const observations = new Map<string, SpeedObservation>();
    // Fetch from your provider and populate corridorId -> { speedKmh, journeyTimeMin }
    return {
      observations,
      recordsParsed: observations.size,
      source: 'live-tdas' as const,
    };
  }
}
```

2. Wire your provider into [`apps/api/src/index.ts`](apps/api/src/index.ts) in place of `new HkTdasProvider(config, app.log)`.
3. Keep API keys strictly in `.env` (never commit secrets); validate them via Zod in [`apps/api/src/config.ts`](apps/api/src/config.ts).

### 3. CSDI Spatial Basemap / GeoJSON Note (2027 Domain Migration)
- The CSDI proxy ([`apps/api/src/services/csdiProxy.ts`](apps/api/src/services/csdiProxy.ts)) uses `portal.csdi.gov.hk` rather than the legacy `mapapi.geodata.gov.hk` domain scheduled for deprecation on **15 March 2027**.
- To swap in custom corridor polylines or add new Hong Kong roads (e.g., Central Kowloon Route), add entries to [`apps/api/src/data/hkCorridors.ts`](apps/api/src/data/hkCorridors.ts).

### 4. Standalone Frontend-Only Hosting (GitHub Pages / Cloudflare Pages)
If you deploy `apps/web` as a standalone static site:
- Set `VITE_API_BASE_URL=https://your-api-domain.example.com` at build time (and add your frontend origin to `CORS_ORIGIN` on the API).
- If no backend API is configured, `tdasService.ts` and `csdiService.ts` automatically fall back to built-in offline demo data so the static UI remains functional.

---

## REST API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health, SQLite connectivity, active mode, and last poll metrics |
| `GET` | `/api/traffic/summary` | Full network health score, regional stats, tunnel comparison, and all corridors |
| `GET` | `/api/traffic/corridors?region=&status=&q=` | Filtered corridor telemetry list |
| `GET` | `/api/traffic/corridors/:id/history?hours=6` | Time-series SQLite history (`1`–`24` hours) for a specific corridor |
| `GET` | `/api/traffic/csdi/network` | Proxied & cached CSDI GeoJSON `FeatureCollection` |
| `POST` | `/api/traffic/poll` | Triggers an immediate upstream poll (rate-limited to 6 req/min) |

---

## GitHub Actions & GHCR Publishing

- **CI (`.github/workflows/ci.yml`)**: Automatically runs ESLint, TypeScript typechecking, production builds, unit tests, and `docker compose config` validation on every push and pull request to `main`.
- **Docker Publish (`.github/workflows/docker-publish.yml`)**: Builds and pushes multi-architecture (`linux/amd64`, `linux/arm64`) images to `ghcr.io/<owner>/hk-traffic-congestion-monitor-api` and `ghcr.io/<owner>/hk-traffic-congestion-monitor-web` on pushes to `main` and semver tags (`v1.0.0`), with build provenance attestation.
- After pushing to GitHub, ensure **Settings → Actions → General → Workflow permissions** allows **Read and write permissions** (or rely on the workflow's scoped `packages: write` token).

---

## Attribution & License

- Traffic speed and journey time telemetry schema aligned with **Transport Department, Government of the Hong Kong Special Administrative Region** via [DATA.GOV.HK](https://data.gov.hk/) and the [CSDI Portal](https://portal.csdi.gov.hk/).
- Released under the [MIT License](LICENSE).
