import 'dotenv/config';
import { createApp } from './app';
import { EnvValidationError, loadEnv } from './config/env';
import { createRedisManager } from './config/redis';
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
  const redis = createRedisManager({ redisUrl: env.REDIS_URL, logger });

  const redisConnected = await redis.connect();
  if (!redisConnected) {
    logger.warn(
      { redis: redis.getDiagnostics() },
      'Starting LeadPulse API with Redis unavailable (degraded mode — caching/Redis rate-limit store inactive until Redis starts)',
    );
  }

  const app = createApp({ env, redis, logger });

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
      void redis.disconnect().finally(() => {
        logger.info('Server and Redis connections closed cleanly');
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();

