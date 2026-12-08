import { z } from 'zod';
import {
  BadRequestError,
  MethodNotAllowedError,
  NotFoundError,
} from '../../backend/src/utils/errors.js';
import {
  assertAdminAuth,
  assertCookieCsrfIfApplicable,
  authenticateServerlessRequest,
} from '../_lib/auth.js';
import { getServerlessRuntime } from '../_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  getRouteSegments,
  readJsonBody,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/http.js';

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

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  applySecurityHeaders(res);

  try {
    const runtime = await getServerlessRuntime();
    if (applyCorsAndPreflight(req, res, runtime.config)) {
      return;
    }

    const segments = getRouteSegments(req, '/api/admin');

    // GET / PATCH /api/admin/config
    if (segments.length === 1 && segments[0] === 'config') {
      const auth = await authenticateServerlessRequest(req, runtime);
      assertAdminAuth(auth);

      if (req.method === 'GET') {
        if (!runtime.repo.getSystemConfig) {
          throw new NotFoundError(
            'FEATURE_UNAVAILABLE',
            'System config is not supported on this store.'
          );
        }
        const config = await runtime.repo.getSystemConfig();
        sendJson(res, 200, { config });
        return;
      }

      if (req.method === 'PATCH') {
        assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);
        if (!runtime.repo.updateSystemConfig) {
          throw new NotFoundError(
            'FEATURE_UNAVAILABLE',
            'System config updates are not supported on this store.'
          );
        }
        const patch = await readJsonBody(req, updateSystemConfigSchema);
        const config = await runtime.repo.updateSystemConfig(auth.user.id, patch);
        sendJson(res, 200, { config });
        return;
      }

      throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
    }

    // PATCH /api/admin/users/:userId/role
    if (segments.length === 3 && segments[0] === 'users' && segments[2] === 'role') {
      if (req.method !== 'PATCH') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertAdminAuth(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      if (!runtime.repo.updateUserRole) {
        throw new NotFoundError(
          'FEATURE_UNAVAILABLE',
          'User role management is not supported on this store.'
        );
      }

      const parsedId = userIdParamSchema.safeParse(segments[1]);
      if (!parsedId.success) {
        throw new BadRequestError('INVALID_USER_ID', 'Invalid target user identifier.');
      }

      const { role } = await readJsonBody(req, updateUserRoleSchema);
      const updatedUser = await runtime.repo.updateUserRole(auth.user.id, parsedId.data, role);
      if (updatedUser.firebaseUid && runtime.setCustomClaims) {
        await runtime.setCustomClaims(updatedUser.firebaseUid, role).catch(() => {
          // Non-fatal custom claim sync retryable later
        });
      }

      sendJson(res, 200, { user: updatedUser });
      return;
    }

    // POST /api/admin/legacy-recovery-codes
    if (segments.length === 1 && segments[0] === 'legacy-recovery-codes') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertAdminAuth(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      if (!runtime.repo.issueLegacyRecoveryCode) {
        throw new NotFoundError(
          'FEATURE_UNAVAILABLE',
          'Legacy recovery code issuance is not supported on this store.'
        );
      }

      const { targetUserIdOrTelegramId } = await readJsonBody(req, issueRecoveryCodeSchema);
      const issued = await runtime.repo.issueLegacyRecoveryCode(
        auth.user.id,
        targetUserIdOrTelegramId
      );
      sendJson(res, 201, issued);
      return;
    }

    // GET /api/admin/audit-logs
    if (segments.length === 1 && segments[0] === 'audit-logs') {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertAdminAuth(auth);
      const items = runtime.repo.listAuditLogs ? await runtime.repo.listAuditLogs(50) : [];
      sendJson(res, 200, { items });
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Admin endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
