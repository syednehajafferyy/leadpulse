import { Router } from 'express';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env';
import type { RedisManager } from '../config/redis';
import { createAuditController } from '../controllers/audit.controller';
import { createAuthController } from '../controllers/auth.controller';
import { createLeadController } from '../controllers/lead.controller';
import { createUserController } from '../controllers/user.controller';
import { createAuthMiddleware } from '../middlewares/auth.middleware';
import {
  createAuditRateLimiter,
  createAuthRateLimiter,
} from '../middlewares/rateLimit.middleware';
import type { ModelsRegistry } from '../models';
import {
  createAuditEngineService,
  type AuditEngineDependencies,
} from '../services/auditEngine.service';
import { createAuthService } from '../services/auth.service';
import { createLeadService } from '../services/lead.service';
import { createAuthRouter } from './auth.routes';
import { createLeadRouter } from './lead.routes';
import { createUserRouter } from './user.routes';

export interface AuditEngineOverrides {
  readonly dnsLookup?: AuditEngineDependencies['dnsLookup'];
  readonly domainProbe?: AuditEngineDependencies['domainProbe'];
  readonly pageSpeedClient?: AuditEngineDependencies['pageSpeedClient'];
}

export interface ApiV1RouterDependencies {
  readonly env: AppEnv;
  readonly models: ModelsRegistry;
  readonly redis: RedisManager;
  readonly logger?: Logger;
  readonly auditOverrides?: AuditEngineOverrides;
}

export function createApiV1Router(deps: ApiV1RouterDependencies): Router {
  const router = Router();

  const authenticate = createAuthMiddleware(deps.env.JWT_ACCESS_SECRET);
  const authRateLimiter = createAuthRateLimiter({
    redis: deps.redis,
    enabled: deps.env.RATE_LIMIT_ENABLED,
    logger: deps.logger,
  });
  const auditRateLimiter = createAuditRateLimiter({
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

  const auditEngineService = createAuditEngineService({
    models: deps.models,
    redis: deps.redis,
    env: deps.env,
    logger: deps.logger,
    dnsLookup: deps.auditOverrides?.dnsLookup,
    domainProbe: deps.auditOverrides?.domainProbe,
    pageSpeedClient: deps.auditOverrides?.pageSpeedClient,
  });
  const auditController = createAuditController(auditEngineService);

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
      auditController,
      authenticate,
      auditRateLimiter,
    }),
  );

  return router;
}
