import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate.js';
import { NotFoundError } from '../../utils/errors.js';
const applyReferralSchema = z
    .object({
    referralCode: z.string().trim().min(3).max(32),
})
    .strict();
export function createReferralsRouter(deps) {
    const router = Router();
    const verifiedEmailMiddleware = deps.requireVerifiedEmail ?? ((_req, _res, next) => next());
    router.get('/me', deps.requireAuth, async (req, res, next) => {
        try {
            if (!deps.repo.getReferralSummary) {
                throw new NotFoundError('FEATURE_UNAVAILABLE', 'Referrals are not enabled on this store.');
            }
            const summary = await deps.repo.getReferralSummary(req.auth.user.id);
            res.status(200).json({ summary });
        }
        catch (err) {
            next(err);
        }
    });
    router.post('/apply', deps.requireAuth, verifiedEmailMiddleware, deps.requireCsrf, validateBody(applyReferralSchema), async (req, res, next) => {
        try {
            if (!deps.repo.applyReferralCode) {
                throw new NotFoundError('FEATURE_UNAVAILABLE', 'Referrals are not enabled on this store.');
            }
            const { referralCode } = req.body;
            const result = await deps.repo.applyReferralCode(req.auth.user.id, referralCode);
            res.status(200).json(result);
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
