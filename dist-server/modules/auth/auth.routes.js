import { Router } from 'express';
import { logger } from '../../utils/logger.js';
export function toPublicUser(user) {
    return {
        id: user.id,
        firebaseUid: user.firebaseUid,
        email: user.email,
        emailVerified: user.emailVerified,
        authProvider: user.authProvider ?? 'password',
        photoUrl: user.photoUrl,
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
                emailVerified,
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
    router.get('/me', deps.requireAuth, async (req, res, next) => {
        try {
            const { user, authType, emailVerified } = req.auth;
            const preferences = await deps.repo.getPreferences(user.id);
            res.status(200).json({
                verificationMode: 'server_verified',
                authMethod: authType,
                emailVerified,
                user: toPublicUser(user),
                preferences: {
                    theme: preferences.theme,
                    language: preferences.language,
                    notificationsEnabled: preferences.notificationsEnabled,
                    soundEnabled: preferences.soundEnabled,
                    batterySaver: preferences.batterySaver,
                    hideBalances: preferences.hideBalances,
                },
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.post('/logout', deps.requireAuth, async (req, res, next) => {
        try {
            const { user, authType } = req.auth;
            logger.info('Session logged out', { userId: user.id, authType });
            res.status(200).json({ ok: true });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
