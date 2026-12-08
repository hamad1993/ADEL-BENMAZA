import { z } from 'zod';
import { toPublicUser } from '../../backend/src/modules/auth/auth.routes.js';
import {
  clearSessionCookie,
  deriveSessionCsrfToken,
  generateSessionTokens,
  hashIpAddress,
  setSessionCookie,
} from '../../backend/src/security/session.js';
import { verifyTelegramInitData } from '../../backend/src/security/telegramAuth.js';
import {
  BadRequestError,
  MethodNotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../backend/src/utils/errors.js';
import {
  assertCookieCsrfIfApplicable,
  assertVerifiedEmail,
  authenticateServerlessRequest,
} from '../_lib/auth.js';
import { getServerlessRuntime } from '../_lib/firebase.js';
import {
  applyCorsAndPreflight,
  applySecurityHeaders,
  getClientIp,
  getRouteSegments,
  readJsonBody,
  sendError,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../_lib/http.js';

const telegramAuthBodySchema = z.object({
  initData: z.string().trim().min(1).max(8192),
});

const linkLegacyBodySchema = z
  .object({
    recoveryCode: z.string().trim().min(4).max(128).optional(),
    telegramInitData: z.string().trim().min(1).max(8192).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.recoveryCode || data.telegramInitData), {
    message: 'Either recoveryCode or telegramInitData is required.',
  });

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
        emailVerified: auth.emailVerified ?? auth.user.emailVerified ?? true,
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
      const csrfToken =
        auth.authType === 'cookie_session' && auth.session
          ? deriveSessionCsrfToken(auth.session.tokenHash, runtime.config.sessionSecret)
          : null;

      sendJson(res, 200, {
        verificationMode: 'server_verified',
        authMethod: auth.authType,
        emailVerified: auth.emailVerified ?? auth.user.emailVerified ?? true,
        user: toPublicUser(auth.user),
        preferences: {
          theme: preferences.theme,
          language: preferences.language,
          notificationsEnabled: preferences.notificationsEnabled,
          soundEnabled: preferences.soundEnabled,
          batterySaver: preferences.batterySaver,
          hideBalances: preferences.hideBalances,
        },
        csrfToken,
      });
      return;
    }

    if (action === 'logout') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);
      if (auth.authType === 'cookie_session' && auth.session) {
        await runtime.repo.revokeSession(auth.session.id);
      }
      clearSessionCookie(
        req as never,
        res as never,
        runtime.config.nodeEnv === 'production'
      );

      sendJson(res, 200, { ok: true });
      return;
    }

    if (action === 'link-legacy') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      const auth = await authenticateServerlessRequest(req, runtime);
      assertVerifiedEmail(auth);
      assertCookieCsrfIfApplicable(req, auth, runtime.config.sessionSecret);

      if (!runtime.repo.linkLegacyTelegramAccount) {
        throw new NotFoundError(
          'FEATURE_UNAVAILABLE',
          'Legacy account linking is not enabled on this store.'
        );
      }

      const body = await readJsonBody(req, linkLegacyBodySchema);
      let verifiedTelegramUserId: number | undefined;

      if (body.telegramInitData) {
        if (!runtime.config.telegramBotToken) {
          throw new ServiceUnavailableError(
            'TELEGRAM_AUTH_UNCONFIGURED',
            'Telegram verification is not configured on this server; please use a legacy recovery code.'
          );
        }
        const verified = verifyTelegramInitData(body.telegramInitData, {
          botToken: runtime.config.telegramBotToken,
          maxAgeSeconds: runtime.config.initDataMaxAgeSeconds,
        });
        verifiedTelegramUserId = verified.user.id;
      }

      if (!body.recoveryCode && !verifiedTelegramUserId) {
        throw new BadRequestError(
          'INVALID_LEGACY_LINK_INPUT',
          'A legacy recovery code or verified Telegram proof is required.'
        );
      }

      const result = await runtime.repo.linkLegacyTelegramAccount(auth.user.id, {
        recoveryCode: body.recoveryCode,
        verifiedTelegramUserId,
      });

      sendJson(res, 200, {
        linked: result.linked,
        alreadyLinked: result.alreadyLinked,
        user: toPublicUser(result.user),
        preferences: {
          theme: result.preferences.theme,
          language: result.preferences.language,
          notificationsEnabled: result.preferences.notificationsEnabled,
          soundEnabled: result.preferences.soundEnabled,
          batterySaver: result.preferences.batterySaver,
          hideBalances: result.preferences.hideBalances,
          updatedAt: result.preferences.updatedAt,
        },
        milevBalance: result.milevBalance,
      });
      return;
    }

    if (action === 'telegram') {
      if (req.method !== 'POST') {
        throw new MethodNotAllowedError('METHOD_NOT_ALLOWED', 'Method not allowed.');
      }
      if (!runtime.config.telegramBotToken) {
        throw new ServiceUnavailableError(
          'TELEGRAM_AUTH_UNCONFIGURED',
          'Telegram bot token is not configured on the server.'
        );
      }

      const { initData } = await readJsonBody(req, telegramAuthBodySchema);
      const verified = verifyTelegramInitData(initData, {
        botToken: runtime.config.telegramBotToken,
        maxAgeSeconds: runtime.config.initDataMaxAgeSeconds,
      });

      const { user, preferences } = await runtime.repo.upsertTelegramUser({
        telegramUserId: verified.user.id,
        username: verified.user.username ?? null,
        firstName: verified.user.first_name,
        lastName: verified.user.last_name ?? null,
        languageCode: verified.user.language_code ?? null,
        isPremium: Boolean(verified.user.is_premium),
      });

      const tokens = generateSessionTokens(
        runtime.config.sessionSecret,
        runtime.config.sessionTtlHours
      );
      const userAgent =
        typeof req.headers['user-agent'] === 'string'
          ? req.headers['user-agent'].slice(0, 256)
          : null;

      await runtime.repo.createSession({
        userId: user.id,
        tokenHash: tokens.sessionTokenHash,
        csrfTokenHash: tokens.csrfTokenHash,
        userAgent,
        ipHash: hashIpAddress(getClientIp(req)),
        expiresAt: tokens.expiresAt,
      });

      setSessionCookie(
        req as never,
        res as never,
        tokens.rawSessionToken,
        tokens.expiresAt,
        runtime.config.nodeEnv === 'production'
      );

      sendJson(res, 200, {
        verificationMode: 'server_verified',
        user: toPublicUser(user),
        preferences: {
          theme: preferences.theme,
          language: preferences.language,
          notificationsEnabled: preferences.notificationsEnabled,
          soundEnabled: preferences.soundEnabled,
          batterySaver: preferences.batterySaver,
          hideBalances: preferences.hideBalances,
        },
        csrfToken: tokens.rawCsrfToken,
      });
      return;
    }

    throw new NotFoundError('ENDPOINT_NOT_FOUND', 'Auth endpoint not found.');
  } catch (err) {
    sendError(req, res, err);
  }
}
