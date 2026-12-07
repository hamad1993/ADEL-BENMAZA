import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate.js';
import { clearSessionCookie, deriveSessionCsrfToken, generateSessionTokens, hashIpAddress, setSessionCookie, } from '../../security/session.js';
import { verifyTelegramInitData } from '../../security/telegramAuth.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
const telegramAuthBodySchema = z.object({
    initData: z.string().trim().min(1).max(8192),
});
function toPublicUser(user) {
    return {
        id: user.id,
        telegramUserId: user.telegramUserId,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        languageCode: user.languageCode,
        isPremium: user.isPremium,
        role: user.role,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
    };
}
export function createAuthRouter(deps) {
    const router = Router();
    router.post('/telegram', deps.authRateLimit, validateBody(telegramAuthBodySchema), async (req, res, next) => {
        try {
            if (!deps.config.telegramBotToken) {
                throw new ServiceUnavailableError('TELEGRAM_AUTH_UNCONFIGURED', 'Telegram bot token is not configured on the server.');
            }
            const { initData } = req.body;
            const verified = verifyTelegramInitData(initData, {
                botToken: deps.config.telegramBotToken,
                maxAgeSeconds: deps.config.initDataMaxAgeSeconds,
            });
            const { user, preferences, isNewUser } = await deps.repo.upsertTelegramUser({
                telegramUserId: verified.user.id,
                username: verified.user.username ?? null,
                firstName: verified.user.first_name,
                lastName: verified.user.last_name ?? null,
                languageCode: verified.user.language_code ?? null,
                isPremium: Boolean(verified.user.is_premium),
            });
            const tokens = generateSessionTokens(deps.config.sessionSecret, deps.config.sessionTtlHours);
            const userAgent = typeof req.headers['user-agent'] === 'string'
                ? req.headers['user-agent'].slice(0, 256)
                : null;
            await deps.repo.createSession({
                userId: user.id,
                tokenHash: tokens.sessionTokenHash,
                csrfTokenHash: tokens.csrfTokenHash,
                userAgent,
                ipHash: hashIpAddress(req.ip),
                expiresAt: tokens.expiresAt,
            });
            setSessionCookie(req, res, tokens.rawSessionToken, tokens.expiresAt, deps.config.nodeEnv === 'production');
            logger.info('Telegram session established', {
                userId: user.id,
                isNewUser,
                storage: deps.repo.kind,
            });
            res.status(200).json({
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
        }
        catch (err) {
            next(err);
        }
    });
    router.get('/me', deps.requireAuth, async (req, res, next) => {
        try {
            const { user, session } = req.auth;
            const preferences = await deps.repo.getPreferences(user.id);
            const csrfToken = deriveSessionCsrfToken(session.tokenHash, deps.config.sessionSecret);
            res.status(200).json({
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
                csrfToken,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.post('/logout', deps.requireAuth, deps.requireCsrf, async (req, res, next) => {
        try {
            const { session, user } = req.auth;
            await deps.repo.revokeSession(session.id);
            clearSessionCookie(req, res, deps.config.nodeEnv === 'production');
            logger.info('Session logged out', { userId: user.id });
            res.status(200).json({ ok: true });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
