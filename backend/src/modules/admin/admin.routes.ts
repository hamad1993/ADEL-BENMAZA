import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { MilevRepository } from '../../database/types.js';
import { validateBody } from '../../middleware/validate.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';

const updateSystemConfigSchema = z
  .object({
    maintenanceMode: z.boolean().optional(),
    dailyBonusMilev: z.number().positive().max(1000).optional(),
    dailyBonusXp: z.number().int().positive().max(5000).optional(),
    referralRewardMilev: z.number().positive().max(1000).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one configuration field must be provided.',
  });

const updateUserRoleSchema = z
  .object({
    role: z.enum(['pioneer', 'admin']),
  })
  .strict();

const issueRecoveryCodeSchema = z
  .object({
    targetUserIdOrTelegramId: z.string().trim().min(1).max(128),
  })
  .strict();

const userIdParamSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{3,128}$/);

export function createAdminRouter(deps: {
  repo: MilevRepository;
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  requireCsrf: RequestHandler;
  onRoleUpdated?: (firebaseUid: string, role: 'pioneer' | 'admin') => Promise<void>;
}): Router {
  const router = Router();

  router.get('/config', deps.requireAuth, deps.requireAdmin, async (_req, res, next) => {
    try {
      if (!deps.repo.getSystemConfig) {
        throw new NotFoundError('FEATURE_UNAVAILABLE', 'System config is not supported on this store.');
      }
      const systemConfig = await deps.repo.getSystemConfig();
      res.status(200).json({ config: systemConfig });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/config',
    deps.requireAuth,
    deps.requireAdmin,
    deps.requireCsrf,
    validateBody(updateSystemConfigSchema),
    async (req, res, next) => {
      try {
        if (!deps.repo.updateSystemConfig) {
          throw new NotFoundError(
            'FEATURE_UNAVAILABLE',
            'System config updates are not supported on this store.'
          );
        }
        const patch = req.body as z.infer<typeof updateSystemConfigSchema>;
        const systemConfig = await deps.repo.updateSystemConfig(req.auth!.user.id, patch);
        res.status(200).json({ config: systemConfig });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/users/:userId/role',
    deps.requireAuth,
    deps.requireAdmin,
    deps.requireCsrf,
    validateBody(updateUserRoleSchema),
    async (req, res, next) => {
      try {
        if (!deps.repo.updateUserRole) {
          throw new NotFoundError(
            'FEATURE_UNAVAILABLE',
            'User role management is not supported on this store.'
          );
        }
        const parsedId = userIdParamSchema.safeParse(req.params.userId);
        if (!parsedId.success) {
          throw new BadRequestError('INVALID_USER_ID', 'Invalid target user identifier.');
        }
        const { role } = req.body as z.infer<typeof updateUserRoleSchema>;
        const updatedUser = await deps.repo.updateUserRole(
          req.auth!.user.id,
          parsedId.data,
          role
        );
        if (updatedUser.firebaseUid && deps.onRoleUpdated) {
          await deps.onRoleUpdated(updatedUser.firebaseUid, role).catch(() => {
            // Do not fail DB role persistence if Firebase custom claim sync fails transiently
          });
        }
        res.status(200).json({ user: updatedUser });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/legacy-recovery-codes',
    deps.requireAuth,
    deps.requireAdmin,
    deps.requireCsrf,
    validateBody(issueRecoveryCodeSchema),
    async (req, res, next) => {
      try {
        if (!deps.repo.issueLegacyRecoveryCode) {
          throw new NotFoundError(
            'FEATURE_UNAVAILABLE',
            'Legacy recovery code issuance is not supported on this store.'
          );
        }
        const { targetUserIdOrTelegramId } = req.body as z.infer<typeof issueRecoveryCodeSchema>;
        const issued = await deps.repo.issueLegacyRecoveryCode(
          req.auth!.user.id,
          targetUserIdOrTelegramId
        );
        res.status(201).json(issued);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/audit-logs', deps.requireAuth, deps.requireAdmin, async (_req, res, next) => {
    try {
      const items = deps.repo.listAuditLogs ? await deps.repo.listAuditLogs(50) : [];
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

