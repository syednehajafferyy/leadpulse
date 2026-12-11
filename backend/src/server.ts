import 'dotenv/config';
import { createApp } from './app';
import { EnvValidationError, loadEnv } from './config/env';
import { disconnectPrisma, getPrismaClient } from './config/prisma';
import { createRedisManager } from './config/redis';
import { createModels } from './models';
import { createV1Routers } from './routes';
import { assertAllowedDatabaseTarget } from './utils/dbSafety';
import { createLogger } from './utils/logger';

async function bootstrap(): Promise<void> {
  let env;
  try {
    env = loadEnv(process.env);
  } catch (err: unknown) {
    if (err instanceof EnvValidationError) {
      // Fail fast at boot with crisp, non-secret validation diagnostics
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const logger = createLogger({ level: env.LOG_LEVEL });

  if (env.NODE_ENV !== 'production') {
    const target = assertAllowedDatabaseTarget(env.DATABASE_URL);
    logger.info(
      { host: target.host, port: target.port, database: target.database, schema: target.schema },
      'Verified allowed local PostgreSQL database target',
    );
  }

  const prisma = getPrismaClient(env.DATABASE_URL);
  const models = createModels(prisma);
  const redis = createRedisManager({ redisUrl: env.REDIS_URL, logger });

  const redisConnected = await redis.connect();
  if (!redisConnected) {
    logger.warn(
      { redis: redis.getDiagnostics() },
      'Starting LeadPulse API with Redis unavailable (degraded mode — caching/Redis rate-limit store inactive until Redis starts)',
    );
  }

  const { apiRouter, webhookRouter } = createV1Routers({ env, models, redis, logger });
  const app = createApp({ env, redis, logger, webhookRouter, apiRouter });

  const server = app.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        nodeEnv: env.NODE_ENV,
        redisAvailable: redis.isReady(),
        integrations: env.integrations,
      },
      `LeadPulse API listening on http://127.0.0.1:${env.PORT}`,
    );
  });

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(() => {
      void Promise.all([
        redis.disconnect(),
        disconnectPrisma(prisma, logger),
      ]).finally(() => {
        logger.info('Server, database, and Redis connections closed cleanly');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
