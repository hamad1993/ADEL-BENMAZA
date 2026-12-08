import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate.js';
export const updatePreferencesSchema = z
    .object({
    theme: z.enum(['auto', 'dark', 'light']).optional(),
    language: z.enum(['en', 'fr', 'ar']).optional(),
    notificationsEnabled: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
    batterySaver: z.boolean().optional(),
    hideBalances: z.boolean().optional(),
})
    .strict()
    .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one preference field must be provided.',
});
export function createPreferencesRouter(deps) {
    const router = Router();
    const updateHandler = async (req, res, next) => {
        try {
            const userId = req.auth.user.id;
            const patch = req.body;
            const updated = await deps.repo.updatePreferences(userId, patch);
            res.status(200).json({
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
        }
        catch (err) {
            next(err);
        }
    };
    router.patch('/me/preferences', deps.requireAuth, deps.requireCsrf, validateBody(updatePreferencesSchema), updateHandler);
    router.patch('/preferences', deps.requireAuth, deps.requireCsrf, validateBody(updatePreferencesSchema), updateHandler);
    return router;
}
