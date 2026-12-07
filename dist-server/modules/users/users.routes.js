import { Router } from 'express';
export function createUsersRouter(deps) {
    const router = Router();
    router.get('/me', deps.requireAuth, async (req, res, next) => {
        try {
            const user = req.auth.user;
            const [preferences, rewardProgress, activity] = await Promise.all([
                deps.repo.getPreferences(user.id),
                deps.repo.getRewardProgress(user.id),
                deps.repo.listActivityForUser(user.id, 100),
            ]);
            res.status(200).json({
                user: {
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
                },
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
                },
            });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
