import { Router, type RequestHandler } from 'express';
import type { LeadController } from '../controllers/lead.controller';
import { authorizeRoles } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createLeadBodySchema,
  leadIdParamsSchema,
  listLeadsQuerySchema,
  updateLeadBodySchema,
} from '../schemas/lead.schema';
import { asyncHandler } from '../utils/asyncHandler';

export interface LeadRouterDependencies {
  readonly controller: LeadController;
  readonly authenticate: RequestHandler;
}

export function createLeadRouter(deps: LeadRouterDependencies): Router {
  const router = Router();

  router.use(deps.authenticate);

  router.get(
    '/',
    authorizeRoles('ADMIN', 'MANAGER', 'AGENT'),
    validate({ query: listLeadsQuerySchema }),
    asyncHandler(deps.controller.list),
  );

  router.post(
    '/',
    authorizeRoles('ADMIN', 'MANAGER'),
    validate({ body: createLeadBodySchema }),
    asyncHandler(deps.controller.create),
  );

  router.get(
    '/:id',
    authorizeRoles('ADMIN', 'MANAGER', 'AGENT'),
    validate({ params: leadIdParamsSchema }),
    asyncHandler(deps.controller.getById),
  );

  router.patch(
    '/:id',
    authorizeRoles('ADMIN', 'MANAGER'),
    validate({ params: leadIdParamsSchema, body: updateLeadBodySchema }),
    asyncHandler(deps.controller.update),
  );

  router.delete(
    '/:id',
    authorizeRoles('ADMIN'),
    validate({ params: leadIdParamsSchema }),
    asyncHandler(deps.controller.remove),
  );

  return router;
}

