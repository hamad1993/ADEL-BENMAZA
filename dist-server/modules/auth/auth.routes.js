import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate.js';
import { clearSessionCookie, deriveSessionCsrfToken, generateSessionTokens, hashIpAddress, setSessionCookie, } from '../../security/session.js';
import { verifyTelegramInitData } from '../../security/telegramAuth.js';
import { BadRequestError, NotFoundError, ServiceUnavailableError } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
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
export function toPublicUser(user) {
    return {
        id: user.id,
        firebaseUid: user.firebaseUid ?? null,
        telegramUserId: user.telegramUserId,
        email: user.email ?? null,
        emailVerified: user.emailVerified ?? null,
        authProvider: user.authProvider ?? (user.telegramUserId ? 'telegram_legacy' : 'password'),
        photoUrl: user.photoUrl ?? null,
        legacyLinkedAt: user.legacyLinkedAt ?? null,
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
    const verifiedEmailMiddleware = deps.requireVerifiedEmail ?? ((_req, _res, next) => next());
    const handleSessionSync = async (req, res, next) => {
        try {
            const { user, authType, emailVerified } = req.auth;
            const [preferences, rewardProgress, balance, referralSummary] = await Promise.all([
                deps.repo.getPreferences(user.id),
                deps.repo.getRewardProgress(user.id),
                deps.repo.getBalance ? deps.repo.getBalance(user.id) : Promise.resolve(null),
                deps.repo.getReferralSummary ? deps.repo.getReferralSummary(user.id) : Promise.resolve(null),
            ]);
            res.status(200).json({
                verificationMode: 'server_verified',
                authMethod: authType,
                emailVerified: emailVerified ?? user.emailVerified ?? true,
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
                    ...(balance ? { milevBalance: balance.milevBalance } : {}),
                    ...(referralSummary ? { referralCode: referralSummary.referralCode } : {}),
                },
            });
        }
        catch (err) {
            next(err);
        }
    };
    router.post('/session', deps.authRateLimit, deps.requireAuth, handleSessionSync);
    router.get('/session', deps.requireAuth, handleSessionSync);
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
    router.post('/link-legacy', deps.authRateLimit, deps.requireAuth, verifiedEmailMiddleware, deps.requireCsrf, validateBody(linkLegacyBodySchema), async (req, res, next) => {
        try {
            if (!deps.repo.linkLegacyTelegramAccount) {
                throw new NotFoundError('FEATURE_UNAVAILABLE', 'Legacy account linking is not enabled on this store.');
            }
            const { recoveryCode, telegramInitData } = req.body;
            let verifiedTelegramUserId;
            if (telegramInitData) {
                if (!deps.config.telegramBotToken) {
                    throw new ServiceUnavailableError('TELEGRAM_AUTH_UNCONFIGURED', 'Telegram verification is not configured on this server; please use a legacy recovery code.');
                }
                const verified = verifyTelegramInitData(telegramInitData, {
                    botToken: deps.config.telegramBotToken,
                    maxAgeSeconds: deps.config.initDataMaxAgeSeconds,
                });
                verifiedTelegramUserId = verified.user.id;
            }
            if (!recoveryCode && !verifiedTelegramUserId) {
                throw new BadRequestError('INVALID_LEGACY_LINK_INPUT', 'A legacy recovery code or verified Telegram proof is required.');
            }
            const result = await deps.repo.linkLegacyTelegramAccount(req.auth.user.id, {
                recoveryCode,
                verifiedTelegramUserId,
            });
            res.status(200).json({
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
        }
        catch (err) {
            next(err);
        }
    });
    router.get('/me', deps.requireAuth, async (req, res, next) => {
        try {
            const { user, session, authType, emailVerified } = req.auth;
            const preferences = await deps.repo.getPreferences(user.id);
            const csrfToken = authType === 'cookie_session' && session
                ? deriveSessionCsrfToken(session.tokenHash, deps.config.sessionSecret)
                : null;
            res.status(200).json({
                verificationMode: 'server_verified',
                authMethod: authType,
                emailVerified: emailVerified ?? user.emailVerified ?? true,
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
            const { session, user, authType } = req.auth;
            if (authType === 'cookie_session' && session) {
                await deps.repo.revokeSession(session.id);
            }
            clearSessionCookie(req, res, deps.config.nodeEnv === 'production');
            logger.info('Session logged out', { userId: user.id, authType });
            res.status(200).json({ ok: true });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
