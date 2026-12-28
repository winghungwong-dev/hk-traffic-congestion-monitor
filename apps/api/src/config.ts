import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../../data/traffic.db');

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
  HISTORY_RETENTION_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  TDAS_SPEEDMAP_URL: z
    .string()
    .url()
    .default('https://resource.data.one.gov.hk/td/speedmap.xml'),
  TDAS_IRN_SPEED_URL: z
    .string()
    .url()
    .default('https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml'),
  TDAS_JOURNEY_TIME_URL: z
    .string()
    .url()
    .default('https://resource.data.one.gov.hk/td/journeytime.xml'),
  CSDI_ROAD_NETWORK_URL: z.string().optional().default(''),
  CSDI_CACHE_TTL_MS: z.coerce.number().int().min(30_000).default(900_000),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:8080'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = {
  ...parsed.data,
  SQLITE_DB_PATH: path.resolve(parsed.data.SQLITE_DB_PATH),
  CORS_ORIGINS: parsed.data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export type AppConfig = typeof config;
