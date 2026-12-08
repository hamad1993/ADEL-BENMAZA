import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate.js';
import { NotFoundError } from '../../utils/errors.js';
const transferBodySchema = z
    .object({
    recipient: z.string().trim().min(2).max(128),
    amount: z.number().finite().positive().max(1_000_000),
    idempotencyKey: z.string().trim().min(4).max(128),
})
    .strict();
export function createUsersRouter(deps) {
    const router = Router();
    const csrfMiddleware = deps.requireCsrf ?? ((_req, _res, next) => next());
    router.get('/me', deps.requireAuth, async (req, res, next) => {
        try {
            const user = req.auth.user;
            const [preferences, rewardProgress, activity, balance, referralSummary] = await Promise.all([
                deps.repo.getPreferences(user.id),
                deps.repo.getRewardProgress(user.id),
                deps.repo.listActivityForUser(user.id, 100),
                deps.repo.getBalance ? deps.repo.getBalance(user.id) : Promise.resolve(null),
                deps.repo.getReferralSummary ? deps.repo.getReferralSummary(user.id) : Promise.resolve(null),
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
                    ...(balance ? { milevBalance: balance.milevBalance } : {}),
                    ...(referralSummary ? { referralCode: referralSummary.referralCode } : {}),
                },
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.get('/me/balance', deps.requireAuth, async (req, res, next) => {
        try {
            if (!deps.repo.getBalance) {
                throw new NotFoundError('FEATURE_UNAVAILABLE', 'Balance queries are not enabled.');
            }
            const balance = await deps.repo.getBalance(req.auth.user.id);
            res.status(200).json({ balance });
        }
        catch (err) {
            next(err);
        }
    });
    router.post('/me/transfers', deps.requireAuth, csrfMiddleware, validateBody(transferBodySchema), async (req, res, next) => {
        try {
            if (!deps.repo.transferMilev) {
                throw new NotFoundError('FEATURE_UNAVAILABLE', 'Transfers are not enabled on this store.');
            }
            const { recipient, amount, idempotencyKey } = req.body;
            const result = await deps.repo.transferMilev(req.auth.user.id, recipient, amount, idempotencyKey);
            res.status(200).json(result);
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
