import { Router } from 'express';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env';
import type { RedisManager } from '../config/redis';
import { createAuthController } from '../controllers/auth.controller';
import { createLeadController } from '../controllers/lead.controller';
import { createUserController } from '../controllers/user.controller';
import { createAuthMiddleware } from '../middlewares/auth.middleware';
import { createAuthRateLimiter } from '../middlewares/rateLimit.middleware';
import type { ModelsRegistry } from '../models';
import { createAuthService } from '../services/auth.service';
import { createLeadService } from '../services/lead.service';
import { createAuthRouter } from './auth.routes';
import { createLeadRouter } from './lead.routes';
import { createUserRouter } from './user.routes';

export interface ApiV1RouterDependencies {
  readonly env: AppEnv;
  readonly models: ModelsRegistry;
  readonly redis: RedisManager;
  readonly logger?: Logger;
}

export function createApiV1Router(deps: ApiV1RouterDependencies): Router {
  const router = Router();

  const authenticate = createAuthMiddleware(deps.env.JWT_ACCESS_SECRET);
  const authRateLimiter = createAuthRateLimiter({
    redis: deps.redis,
    enabled: deps.env.RATE_LIMIT_ENABLED,
    logger: deps.logger,
  });

  const authService = createAuthService({
    models: deps.models,
    env: deps.env,
    logger: deps.logger,
  });

  const authController = createAuthController({
    authService,
    cookieSecure: deps.env.COOKIE_SECURE,
  });

  const userController = createUserController(authService);
  const leadService = createLeadService(deps.models);
  const leadController = createLeadController(leadService);

  router.use(
    '/auth',
    createAuthRouter({
      controller: authController,
      authenticate,
      authRateLimiter,
    }),
  );

  router.use(
    '/users',
    createUserRouter({
      controller: userController,
      authenticate,
    }),
  );

  router.use(
    '/leads',
    createLeadRouter({
      controller: leadController,
      authenticate,
    }),
  );

  return router;
}

