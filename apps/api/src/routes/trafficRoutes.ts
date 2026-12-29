import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { TrafficDatabase } from '../db/database.js';
import type { CsdiProxyService } from '../services/csdiProxy.js';
import type { TrafficPollerService } from '../services/tdasPoller.js';
import type { CongestionStatus, RegionCode } from '../types/traffic.js';

interface RouteDeps {
  config: AppConfig;
  db: TrafficDatabase;
  poller: TrafficPollerService;
  csdi: CsdiProxyService;
}

const VALID_REGIONS = new Set<RegionCode>(['HKI', 'KLN', 'NT', 'TUNNELS']);
const VALID_STATUSES = new Set<CongestionStatus>([
  'SMOOTH',
  'SLOW',
  'CONGESTED',
  'SEVERE',
]);
const CORRIDOR_ID_PATTERN = /^[a-z0-9-]{1,64}$/;
const MIN_MANUAL_POLL_COOLDOWN_MS = 15_000;

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function registerTrafficRoutes(
  app: FastifyInstance,
  deps: RouteDeps
): void {
  const { config, db, poller, csdi } = deps;
  let lastManualPollMs = 0;

  app.get('/api/health', async (_request, reply) => {
    const dbHealthy = db.ping();
    const lastPoll = db.getLastPollRun();
    const statusCode = dbHealthy ? 200 : 503;

    return reply.code(statusCode).send({
      status: dbHealthy ? 'ok' : 'degraded',
      service: 'hk-traffic-api',
      uptimeSec: Math.round(process.uptime()),
      dataSourceMode: config.DATA_SOURCE_MODE,
      pollIntervalMs: config.POLL_INTERVAL_MS,
      database: dbHealthy ? 'connected' : 'error',
      lastPoll,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/traffic/summary', async (_request, reply) => {
    const summary = poller.getSummary() ?? (await poller.pollOnce());
    reply.header('Cache-Control', 'public, max-age=15');
    return summary;
  });

  app.get<{
    Querystring: { region?: string; status?: string; q?: string };
  }>('/api/traffic/corridors', async (request) => {
    const summary = poller.getSummary() ?? (await poller.pollOnce());
    const { region, status, q } = request.query;

    let corridors = summary.corridors;

    if (region && VALID_REGIONS.has(region.toUpperCase() as RegionCode)) {
      const regionUpper = region.toUpperCase() as RegionCode;
      corridors = corridors.filter((c) => c.region === regionUpper);
    }

    if (status && VALID_STATUSES.has(status.toUpperCase() as CongestionStatus)) {
      const statusUpper = status.toUpperCase() as CongestionStatus;
      corridors = corridors.filter((c) => c.status === statusUpper);
    }

    if (typeof q === 'string' && q.trim().length > 0) {
      const trimmed = q.trim().slice(0, 80);
      const query = trimmed.toLowerCase();
      corridors = corridors.filter(
        (c) =>
          c.nameEn.toLowerCase().includes(query) ||
          c.nameZh.includes(trimmed) ||
          c.routeBadge.toLowerCase().includes(query) ||
          c.directionEn.toLowerCase().includes(query)
      );
    }

    return {
      updatedAt: summary.updatedAt,
      source: summary.source,
      count: corridors.length,
      corridors,
    };
  });

  app.get<{
    Params: { id: string };
    Querystring: { hours?: string };
  }>('/api/traffic/corridors/:id/history', async (request, reply) => {
    const corridorId = request.params.id;
    if (!CORRIDOR_ID_PATTERN.test(corridorId)) {
      return reply.code(400).send({
        error: 'Invalid corridor identifier',
      });
    }

    const summary = poller.getSummary() ?? (await poller.pollOnce());
    const corridor = summary.corridors.find((c) => c.id === corridorId);

    if (!corridor) {
      return reply.code(404).send({
        error: 'Corridor not found',
        corridorId,
      });
    }

    const parsedHours = Number(request.query.hours ?? 6);
    const hours = Number.isFinite(parsedHours)
      ? Math.max(1, Math.min(24, Math.round(parsedHours)))
      : 6;

    const history = db.getCorridorHistory(corridor.id, hours);

    return {
      corridor,
      hours,
      points: history,
    };
  });

  app.get('/api/traffic/csdi/network', async (_request, reply) => {
    const geoJson = await csdi.getRoadNetwork();
    reply.header('Cache-Control', 'public, max-age=300');
    return geoJson;
  });

  app.post(
    '/api/traffic/poll',
    {
      config: {
        rateLimit: {
          max: 6,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      if (config.POLL_API_KEY) {
        const headerKey =
          typeof request.headers['x-api-key'] === 'string'
            ? request.headers['x-api-key']
            : typeof request.headers.authorization === 'string' &&
                request.headers.authorization.startsWith('Bearer ')
              ? request.headers.authorization.slice(7).trim()
              : '';

        if (!headerKey || !timingSafeTokenMatch(headerKey, config.POLL_API_KEY)) {
          return reply.code(401).send({ error: 'Unauthorized poll trigger' });
        }
      }

      const now = Date.now();
      if (now - lastManualPollMs < MIN_MANUAL_POLL_COOLDOWN_MS) {
        const current = poller.getSummary();
        return reply.code(200).send({
          refreshed: false,
          throttled: true,
          updatedAt: current?.updatedAt ?? new Date(now).toISOString(),
          source: current?.source ?? 'simulated-fallback',
          corridors: current?.totalCorridors ?? 0,
        });
      }

      lastManualPollMs = now;
      const summary = await poller.pollOnce();
      return {
        refreshed: true,
        updatedAt: summary.updatedAt,
        source: summary.source,
        corridors: summary.totalCorridors,
      };
    }
  );
}
