import { toPublicUser } from '../../backend/src/modules/auth/auth.routes.js';
import { MethodNotAllowedError, NotFoundError } from '../../backend/src/utils/errors.js';
import { authenticateServerlessRequest } from '../_lib/auth.js';
import { getServerlessRuntime } from '../_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  getRouteSegments,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/http.js';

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

    const segments = getRouteSegments(req, '/api/auth');
    const action = segments[0] ?? '';

    if (segments.length !== 1) {
      throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Auth endpoint not found.');
    }

    if (action === 'session') {
      if (req.method !== 'POST' && req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      const [preferences, rewardProgress, balance, referralSummary] = await Promise.all([
        runtime.repo.getPreferences(auth.user.id),
        runtime.repo.getRewardProgress(auth.user.id),
        runtime.repo.getBalance ? runtime.repo.getBalance(auth.user.id) : Promise.resolve(null),
        runtime.repo.getReferralSummary
          ? runtime.repo.getReferralSummary(auth.user.id)
          : Promise.resolve(null),
      ]);

      sendJson(res, 200, {
        verificationMode: 'server_verified',
        authMethod: auth.authType,
        emailVerified: auth.emailVerified,
        user: toPublicUser(auth.user),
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
          ...(balance ? { milevBalance: balance.milevBalance } : {}),
          ...(referralSummary ? { referralCode: referralSummary.referralCode } : {}),
        },
      });
      return;
    }

    if (action === 'me') {
      if (req.method !== 'GET') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      const preferences = await runtime.repo.getPreferences(auth.user.id);

      sendJson(res, 200, {
        verificationMode: 'server_verified',
        authMethod: auth.authType,
        emailVerified: auth.emailVerified,
        user: toPublicUser(auth.user),
        preferences: {
          theme: preferences.theme,
          language: preferences.language,
          notificationsEnabled: preferences.notificationsEnabled,
          soundEnabled: preferences.soundEnabled,
          batterySaver: preferences.batterySaver,
          hideBalances: preferences.hideBalances,
        },
      });
      return;
    }

    if (action === 'logout') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      await authenticateServerlessRequest(req, runtime);
      sendJson(res, 200, { ok: true });
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Auth endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
