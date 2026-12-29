import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../../data/traffic.db');

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

const httpsUrlSchema = z
  .string()
  .url()
  .refine(isHttpsUrl, {
    message: 'Upstream traffic feed URLs must use HTTPS',
  });

const optionalHttpsUrlSchema = z
  .string()
  .optional()
  .default('')
  .refine((value) => value === '' || isHttpsUrl(value), {
    message: 'CSDI_ROAD_NETWORK_URL must be empty or a valid HTTPS URL',
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  SQLITE_DB_PATH: z.string().default(DEFAULT_DB_PATH),
  DATA_SOURCE_MODE: z.enum(['auto', 'live', 'mock']).default('auto'),
  POLL_INTERVAL_MS: z.coerce.number().int().min(15_000).default(120_000),
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(2_000).max(30_000).default(10_000),
  MAX_UPSTREAM_BYTES: z.coerce
    .number()
    .int()
    .min(65_536)
    .max(20 * 1024 * 1024)
    .default(5 * 1024 * 1024),
  HISTORY_RETENTION_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  TDAS_SPEEDMAP_URL: httpsUrlSchema.default(
    'https://resource.data.one.gov.hk/td/speedmap.xml'
  ),
  TDAS_IRN_SPEED_URL: httpsUrlSchema.default(
    'https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml'
  ),
  TDAS_JOURNEY_TIME_URL: httpsUrlSchema.default(
    'https://resource.data.one.gov.hk/td/journeytime.xml'
  ),
  CSDI_ROAD_NETWORK_URL: optionalHttpsUrlSchema,
  CSDI_CACHE_TTL_MS: z.coerce.number().int().min(30_000).default(900_000),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:8080'),
  /**
   * Reverse proxy trust policy for Fastify (`false` | `loopback` | hop count e.g. `1`).
   * Avoid `true` when exposed directly to the internet to prevent X-Forwarded-For spoofing.
   */
  TRUST_PROXY: z.string().default('loopback'),
  /** Optional shared token required for POST /api/traffic/poll (`x-api-key` or Bearer) */
  POLL_API_KEY: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

function parseTrustProxy(raw: string): boolean | string | string[] {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (lower === '' || lower === 'false' || lower === '0') return false;
  if (lower === 'true') return 'loopback';
  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts : (parts[0] ?? false);
}

export const config = {
  ...parsed.data,
  SQLITE_DB_PATH: path.resolve(parsed.data.SQLITE_DB_PATH),
  TRUST_PROXY_VALUE: parseTrustProxy(parsed.data.TRUST_PROXY),
  CORS_ORIGINS: parsed.data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export type AppConfig = typeof config;
