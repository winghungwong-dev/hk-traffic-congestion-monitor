import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { config } from './config.js';
import { TrafficDatabase } from './db/database.js';
import { registerTrafficRoutes } from './routes/trafficRoutes.js';
import { CsdiProxyService } from './services/csdiProxy.js';
import { HkTdasProvider, TrafficPollerService } from './services/tdasPoller.js';

async function bootstrap(): Promise<void> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers["x-api-key"]'],
    },
    trustProxy: config.TRUST_PROXY_VALUE,
    bodyLimit: 16_384,
    connectionTimeout: 15_000,
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    hsts: config.NODE_ENV === 'production',
  });

  await app.register(cors, {
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'Authorization', 'X-API-Key'],
    origin: (origin, cb) => {
      if (!origin || config.CORS_ORIGINS.includes('*')) {
        cb(null, true);
        return;
      }
      cb(null, config.CORS_ORIGINS.includes(origin));
    },
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  const db = new TrafficDatabase(config.SQLITE_DB_PATH);
  const provider = new HkTdasProvider(config, app.log);
  const poller = new TrafficPollerService(config, db, provider, app.log);
  const csdi = new CsdiProxyService(config, app.log);

  registerTrafficRoutes(app, { config, db, poller, csdi });

  await poller.start();

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Shutting down HK Traffic API gracefully');
    poller.stop();
    await app.close();
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(
    {
      host: config.HOST,
      port: config.PORT,
      mode: config.DATA_SOURCE_MODE,
      dbPath: config.SQLITE_DB_PATH,
    },
    'HK Traffic Congestion Monitor API listening'
  );
}

bootstrap().catch((error) => {
  console.error('Fatal API startup error:', error);
  process.exit(1);
});
