import type { Request, Response } from 'express';
import { requireAuthUser } from '../middlewares/auth.middleware';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from '../middlewares/validate.middleware';
import { bulkAuditBodySchema, runAuditQuerySchema } from '../schemas/audit.schema';
import { leadIdParamsSchema } from '../schemas/lead.schema';
import type { AuditEngineService } from '../services/auditEngine.service';

export function createAuditController(auditEngineService: AuditEngineService) {
  return {
    runSingleAudit: async (req: Request, res: Response): Promise<void> => {
      const authUser = requireAuthUser(req);
      const params = getValidatedParams(req, leadIdParamsSchema);
      const query = getValidatedQuery(req, runAuditQuerySchema);

      const result = await auditEngineService.runSingleAudit(
        authUser,
        params.id,
        query.forceRefresh,
      );

      res.status(200).json({
        success: true,
        data: result,
      });
    },

    runBulkAudit: async (req: Request, res: Response): Promise<void> => {
      const authUser = requireAuthUser(req);
      const body = getValidatedBody(req, bulkAuditBodySchema);

      const summary = await auditEngineService.runBulkAudit(authUser, body);

      res.status(200).json({
        success: true,
        data: summary,
      });
    },
  };
}

export type AuditController = ReturnType<typeof createAuditController>;

