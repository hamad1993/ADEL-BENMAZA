import { z } from 'zod';
import { toPublicUser } from '../../backend/src/modules/auth/auth.routes.js';
import { updatePreferencesSchema } from '../../backend/src/modules/preferences/preferences.routes.js';
import { MethodNotAllowedError, NotFoundError } from '../../backend/src/utils/errors.js';
import {
  assertCookieCsrfIfApplicable,
  assertVerifiedEmail,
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

const transferBodySchema = z
  .object({
    recipient: z.string().trim().min(2).max(128),
    amount: z.number().finite().positive().max(1_000_000),
    idempotencyKey: z.string().trim().min(4).max(128),
  })
  .strict();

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

    const segments = getRouteSegments(req, '/api/users');
    const pathKey = segments.join('/');

    // GET /api/users/me
    if (pathKey === 'me') {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      const user = auth.user;
      const [preferences, rewardProgress, activity, balance, referralSummary] = await Promise.all([
        runtime.repo.getPreferences(user.id),
        runtime.repo.getRewardProgress(user.id),
        runtime.repo.listActivityForUser(user.id, 100),
        runtime.repo.getBalance ? runtime.repo.getBalance(user.id) : Promise.resolve(null),
        runtime.repo.getReferralSummary
          ? runtime.repo.getReferralSummary(user.id)
          : Promise.resolve(null),
      ]);

      sendJson(res, 200, {
        user: toPublicUser(user),
        preferences: {
          theme: preferences.theme,
          language: preferences.language,
          notificationsEnabled: preferences.notificationsEnabled,
          soundEnabled: preferences.soundEnabled,
          batterySaver: preferences.batterySaver,
          hideBalances: preferences.hideBalances,
          updatedAt: preferences.updatedAt,
        },
        summary: {
          xp: rewardProgress.xp,
          streakDays: rewardProgress.streakDays,
          actionsCount: activity.length,
          ...(balance ? { milevBalance: balance.milevBalance } : {}),
          ...(referralSummary ? { referralCode: referralSummary.referralCode } : {}),
        },
      });
      return;
    }

    // PATCH /api/users/me/preferences or PATCH /api/users/preferences
    if (pathKey === 'me/preferences' || pathKey === 'preferences') {
      if (req.method !== 'PATCH') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);
      const patch = await readJsonBody(req, updatePreferencesSchema);
      const updated = await runtime.repo.updatePreferences(auth.user.id, patch);

      sendJson(res, 200, {
        preferences: {
          theme: updated.theme,
          language: updated.language,
          notificationsEnabled: updated.notificationsEnabled,
          soundEnabled: updated.soundEnabled,
          batterySaver: updated.batterySaver,
          hideBalances: updated.hideBalances,
          updatedAt: updated.updatedAt,
        },
      });
      return;
    }

    // GET /api/users/me/balance
    if (pathKey === 'me/balance') {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      if (!runtime.repo.getBalance) {
        throw new NotFoundError('FEATURE_UNAVAILABLE', 'Balance queries are not enabled.');
      }
      const balance = await runtime.repo.getBalance(auth.user.id);
      sendJson(res, 200, { balance });
      return;
    }

    // POST /api/users/me/transfers
    if (pathKey === 'me/transfers') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      if (!runtime.repo.transferMilev) {
        throw new NotFoundError('FEATURE_UNAVAILABLE', 'Transfers are not enabled on this store.');
      }

      const { recipient, amount, idempotencyKey } = await readJsonBody(req, transferBodySchema);
      const result = await runtime.repo.transferMilev(
        auth.user.id,
        recipient,
        amount,
        idempotencyKey
      );
      sendJson(res, 200, result);
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'User endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
